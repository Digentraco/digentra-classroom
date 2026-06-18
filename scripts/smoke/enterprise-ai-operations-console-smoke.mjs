import http from "node:http";
import { Client } from "pg";
import {
  assert,
  printSmokeResult,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

const outboxWebhookSecret = "northview-ai-outbox-ops-smoke-secret-2026";

function hasPostgresOperationsConfig() {
  return process.env.ENTERPRISE_STATE_BACKEND === "postgres" && Boolean(process.env.DATABASE_URL);
}

async function startOutboxReceiver() {
  const received = [];
  const server = http.createServer((requestMessage, response) => {
    let body = "";

    requestMessage.on("data", (chunk) => {
      body += chunk.toString();
    });
    requestMessage.on("end", () => {
      received.push({
        body: body ? JSON.parse(body) : {},
        headers: requestMessage.headers
      });
      response.writeHead(204);
      response.end();
    });
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  const address = server.address();
  assert(typeof address === "object" && address, "Outbox receiver did not expose a port.");

  return {
    close: () => server.close(),
    received,
    url: `http://127.0.0.1:${address.port}/ai-outbox`
  };
}

async function seedOutboxEvents() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: false
  });
  await client.connect();

  try {
    await client.query("BEGIN");
    const tenant = await client.query(
      "SELECT id FROM enterprise_tenants WHERE external_key = $1 LIMIT 1",
      ["tenant_northview"]
    );
    const tenantId = tenant.rows[0]?.id;
    assert(tenantId, "Tenant tenant_northview was not found in PostgreSQL.");
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);

    const marker = `ai_ops_${Date.now()}`;
    const pending = await client.query(
      `
        INSERT INTO enterprise_outbox_events (
          tenant_id, aggregate_type, aggregate_id, event_type, payload,
          status, attempts, available_at
        )
        VALUES ($1, 'ai_generation_job', NULL, $2, $3, 'pending', 0, '1970-01-01T00:00:00Z'::timestamptz)
        RETURNING id
      `,
      [
        tenantId,
        `smoke.ai.operations.dispatch.${marker}`,
        {
          marker,
          smoke: "enterprise-ai-operations-console"
        }
      ]
    );
    const failed = await client.query(
      `
        INSERT INTO enterprise_outbox_events (
          tenant_id, aggregate_type, aggregate_id, event_type, payload,
          status, attempts, available_at, processed_at, last_attempted_at, last_error
        )
        VALUES ($1, 'ai_generation_job', NULL, $2, $3, 'failed', 3, now(), now(), now(), $4)
        RETURNING id
      `,
      [
        tenantId,
        `smoke.ai.operations.retry.${marker}`,
        {
          marker,
          smoke: "enterprise-ai-operations-console"
        },
        "Smoke forced dead-letter before operator retry."
      ]
    );
    await client.query("COMMIT");

    return {
      failedEventId: failed.rows[0].id,
      marker,
      pendingEventId: pending.rows[0].id
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    await client.end();
  }
}

async function main() {
  const shouldAssertPostgresOperations = hasPostgresOperationsConfig();

  if (!shouldAssertPostgresOperations) {
    printSmokeResult({
      aiOperationsConsole: "skipped_without_postgres_env"
    });
    return;
  }

  const receiver = await startOutboxReceiver();
  const api = await startEnterpriseApi({
    env: {
      DATABASE_SSL: process.env.DATABASE_SSL ?? "false",
      DATABASE_URL: process.env.DATABASE_URL,
      ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET: outboxWebhookSecret,
      ENTERPRISE_AI_OUTBOX_WEBHOOK_URL: receiver.url,
      ENTERPRISE_STATE_BACKEND: "postgres"
    },
    label: "enterprise-ai-operations-console-smoke"
  });

  try {
    const seeded = await seedOutboxEvents();

    const jobs = await request(api.baseUrl, "/api/enterprise/ai/jobs?limit=10", {
      requestPrefix: "ai_operations_smoke"
    });
    assert(jobs.status === 200, `AI jobs expected 200, got ${jobs.status}.`);

    const mediaAssets = await request(api.baseUrl, "/api/enterprise/ai/media-assets?limit=10", {
      requestPrefix: "ai_operations_smoke"
    });
    assert(mediaAssets.status === 200, `Media assets expected 200, got ${mediaAssets.status}.`);

    const outbox = await request(api.baseUrl, "/api/enterprise/ai/outbox-events?limit=50", {
      requestPrefix: "ai_operations_smoke"
    });
    assert(outbox.status === 200, `Outbox events expected 200, got ${outbox.status}.`);
    assert(
      outbox.payload.outboxEvents.some((event) => event.id === seeded.pendingEventId),
      "AI operations outbox list did not include the seeded pending event."
    );

    const evidence = await request(
      api.baseUrl,
      "/api/enterprise/ai/operations-evidence?exportProfile=procurement&limit=10",
      {
        requestPrefix: "ai_operations_smoke"
      }
    );
    assert(evidence.status === 200, `AI operations evidence expected 200, got ${evidence.status}.`);
    assert(Array.isArray(evidence.payload.result?.evidence), "AI operations evidence did not return a list.");
    assert(
      evidence.payload.result?.exportBundle?.profile === "procurement",
      "AI operations evidence did not include the requested procurement export bundle."
    );

    const dispatch = await request(api.baseUrl, "/api/enterprise/ai/outbox-events/dispatch", {
      method: "POST",
      body: {
        limit: 1,
        maxAttempts: 5
      },
      requestPrefix: "ai_operations_smoke"
    });
    assert(dispatch.status === 202, `Outbox dispatch expected 202, got ${dispatch.status}.`);
    assert(dispatch.payload.result?.sent === 1, "Outbox dispatch did not send one event.");
    assert(receiver.received.length === 1, "Outbox receiver did not receive the dispatched event.");
    assert(
      receiver.received[0].body.eventId === seeded.pendingEventId,
      "Outbox receiver got a different event than the seeded pending event."
    );
    assert(
      typeof receiver.received[0].headers["x-digentra-outbox-signature"] === "string",
      "Outbox dispatch did not include a signed delivery header."
    );

    const retry = await request(
      api.baseUrl,
      `/api/enterprise/ai/outbox-events/${encodeURIComponent(seeded.failedEventId)}/retry`,
      {
        method: "POST",
        body: {},
        requestPrefix: "ai_operations_smoke"
      }
    );
    assert(retry.status === 200, `Outbox retry expected 200, got ${retry.status}.`);
    assert(retry.payload.outboxEvent?.status === "pending", "Retry did not move failed event to pending.");
    assert(retry.payload.outboxEvent?.attempts === 0, "Retry did not reset the event attempt budget.");
    assert(
      retry.payload.outboxEvent?.lastError === "Smoke forced dead-letter before operator retry.",
      "Retry did not preserve the previous dead-letter diagnostic."
    );

    printSmokeResult({
      aiOperationsConsole: "verified",
      dispatchedEventId: seeded.pendingEventId,
      retriedEventId: seeded.failedEventId,
      receivedDeliveries: receiver.received.length
    });
  } finally {
    stopEnterpriseApi(api.serverProcess);
    receiver.close();
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
