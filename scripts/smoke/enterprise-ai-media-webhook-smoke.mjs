import { Buffer } from "node:buffer";
import { createHmac } from "node:crypto";
import { Client } from "pg";
import {
  assert,
  printSmokeResult,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";
import { postgresClientConfig } from "./postgres-client-config.mjs";
import { legacyTenantId, readTenantWithRlsContext } from "./postgres-tenant-context.mjs";

const webhookSecret = "northview-fal-webhook-smoke-secret-2026";

function hasPostgresLedgerConfig() {
  return process.env.ENTERPRISE_STATE_BACKEND === "postgres" && Boolean(process.env.DATABASE_URL);
}

function canonicalJson(value) {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }

  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .filter((key) => value[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
      .join(",")}}`;
  }

  return JSON.stringify(value);
}

function signWebhook({ body, timestamp }) {
  return `sha256=${createHmac("sha256", webhookSecret)
    .update(`${timestamp}.${canonicalJson(body)}`)
    .digest("hex")}`;
}

async function seedFalJob({ externalRequestId }) {
  const client = new Client(postgresClientConfig());
  await client.connect();

  try {
    await client.query("BEGIN");
    const tenant = await readTenantWithRlsContext(client, "tenant_northview");
    const tenantId = tenant?.id;
    assert(tenantId, "Tenant tenant_northview was not found in PostgreSQL.");
    const user = await client.query(
      "SELECT id FROM enterprise_users WHERE tenant_id = $1 AND external_key = $2 LIMIT 1",
      [tenantId, "user_001"]
    );
    const userId = user.rows[0]?.id;
    assert(userId, "User user_001 was not found in PostgreSQL.");

    await client.query(
      `
        INSERT INTO enterprise_ai_providers (provider_key, display_name, status, base_url, config)
        VALUES ('fal', 'fal.ai', 'sandbox', 'https://fal.ai', '{"secretEnv":"FAL_KEY","recommendedMode":"queue"}'::jsonb)
        ON CONFLICT (provider_key) DO NOTHING
      `
    );
    const inserted = await client.query(
      `
        INSERT INTO enterprise_ai_generation_jobs (
          tenant_id, requested_by_user_id, provider_key, model_id, status,
          external_request_id, input, metadata
        )
        VALUES ($1, $2, 'fal', 'fal-ai/nano-banana-2', 'running', $3, $4, $5)
        RETURNING id
      `,
      [
        tenantId,
        userId,
        externalRequestId,
        { prompt: "A classroom water cycle poster for smoke testing." },
        {
          modality: "image",
          providerMode: "queue",
          smoke: "enterprise-ai-media-webhook"
        }
      ]
    );
    await client.query("COMMIT");

    return inserted.rows[0].id;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    await client.end();
  }
}

function assertNoUnsafeFalWebhookPersistence(value, unsafeValues, label) {
  const serialized = JSON.stringify(value ?? {});
  const leakedValue = unsafeValues.find((unsafe) => serialized.includes(unsafe));

  assert(!leakedValue, `${label} persisted unsafe fal webhook value: ${leakedValue}`);
}

async function assertFalWebhookPersistenceRedaction({ externalEventId, jobId, unsafeValues }) {
  const client = new Client(postgresClientConfig());
  await client.connect();

  try {
    await client.query("SELECT set_config('app.tenant_id', $1, false)", [
      legacyTenantId("tenant_northview")
    ]);
    const job = await client.query(
      `
        SELECT output, metadata
        FROM enterprise_ai_generation_jobs
        WHERE id = $1
        LIMIT 1
      `,
      [jobId]
    );
    const webhook = await client.query(
      `
        SELECT headers, payload
        FROM enterprise_webhook_events
        WHERE provider_key = 'fal' AND external_event_id = $1
        LIMIT 1
      `,
      [externalEventId]
    );
    const mediaAssets = await client.query(
      `
        SELECT metadata
        FROM enterprise_media_assets
        WHERE generation_job_id = $1
      `,
      [jobId]
    );

    assert(job.rows.length === 1, "Seeded fal job was not found for persistence redaction check.");
    assert(webhook.rows.length === 1, "fal webhook ledger was not found for persistence redaction check.");
    assert(mediaAssets.rows.length >= 1, "fal media assets were not found for persistence redaction check.");
    assert(job.rows[0].metadata?.providerWebhook?.redacted === true, "fal job metadata was not marked redacted.");
    assert(!("providerRawWebhook" in (job.rows[0].metadata ?? {})), "fal job metadata kept providerRawWebhook.");
    assert(webhook.rows[0].payload?.redacted === true, "fal webhook payload was not marked redacted.");
    assert(webhook.rows[0].headers?.redacted === true, "fal webhook headers were not marked redacted.");

    assertNoUnsafeFalWebhookPersistence(job.rows[0].output, unsafeValues, "fal job output");
    assertNoUnsafeFalWebhookPersistence(job.rows[0].metadata, unsafeValues, "fal job metadata");
    assertNoUnsafeFalWebhookPersistence(webhook.rows[0].headers, unsafeValues, "fal webhook headers");
    assertNoUnsafeFalWebhookPersistence(webhook.rows[0].payload, unsafeValues, "fal webhook payload");
    for (const mediaAsset of mediaAssets.rows) {
      assertNoUnsafeFalWebhookPersistence(mediaAsset.metadata, unsafeValues, "fal media asset metadata");
    }
  } finally {
    await client.end();
  }
}

async function main() {
  const shouldAssertPostgresLedger = hasPostgresLedgerConfig();
  const api = await startEnterpriseApi({
    env: shouldAssertPostgresLedger
      ? {
          DATABASE_SSL: process.env.DATABASE_SSL ?? "false",
          DATABASE_URL: process.env.DATABASE_URL,
          ENTERPRISE_STATE_BACKEND: "postgres",
          FAL_WEBHOOK_SECRET: webhookSecret
        }
      : undefined,
    label: "enterprise-ai-media-webhook-smoke"
  });

  try {
    if (!shouldAssertPostgresLedger) {
      printSmokeResult({
        postgresMediaWebhook: "skipped_without_postgres_env"
      });
      return;
    }

    const externalRequestId = `fal_smoke_${Date.now()}`;
    const externalEventId = `evt_${externalRequestId}`;
    const inlineImageBytes = Buffer.from("raw fal webhook smoke image bytes").toString("base64");
    const unsafeWebhookValues = [
      inlineImageBytes,
      "asset-user",
      "asset-pass",
      "raw-smoke-token",
      "raw-smoke-webhook-signature",
      "fal-smoke-api-key",
      "fal-smoke-secret",
      "student private smoke image prompt",
      "student private smoke input prompt",
      "student private smoke log",
      "student private smoke top-level prompt",
      "api_key",
      "authorization",
      "b64_json",
      "logs",
      "prompt",
      "secret",
      "x-digentra-ai-signature"
    ];
    const seededJobId = await seedFalJob({ externalRequestId });
    const body = {
      eventId: externalEventId,
      eventType: "queue.completed",
      requestId: externalRequestId,
      status: "completed",
      costCents: 12.5,
      latencyMs: 2048,
      data: {
        api_key: "fal-smoke-api-key",
        images: [
          {
            b64_json: inlineImageBytes,
            contentType: "image/png",
            byteSize: 24576,
            prompt: "student private smoke image prompt",
            url: `https://asset-user:asset-pass@cdn.example.digentra.local/${externalRequestId}.png?token=raw-smoke-token#frag`
          }
        ],
        input: {
          prompt: "student private smoke input prompt"
        },
        logs: [{ message: "student private smoke log" }],
        prompt: "student private smoke top-level prompt",
        secret: "fal-smoke-secret"
      }
    };
    const timestamp = new Date().toISOString();
    const signature = signWebhook({ body, timestamp });

    const webhook = await request(api.baseUrl, "/api/enterprise/ai/webhooks/fal", {
      method: "POST",
      body,
      headers: {
        authorization: "Bearer raw-smoke-token",
        "x-digentra-ai-signature": signature,
        "x-digentra-ai-timestamp": timestamp
      },
      requestPrefix: "ai_media_webhook_smoke"
    });
    assert(webhook.status === 202, `Signed fal webhook expected 202, got ${webhook.status}.`);
    assert(webhook.payload.result?.webhookEvent?.status === "processed", "Webhook event was not processed.");
    assert(webhook.payload.result?.job?.id === seededJobId, "Webhook did not resolve the seeded AI job.");
    assert(webhook.payload.result?.job?.status === "succeeded", "Webhook did not complete the AI job.");
    assert(webhook.payload.result?.mediaAssets?.length === 1, "Webhook did not create a media asset.");
    assert(
      webhook.payload.result?.outboxEvents?.some((event) => event.eventType === "ai.media_asset.available"),
      "Webhook did not enqueue a media asset outbox event."
    );

    const mediaAssets = await request(api.baseUrl, "/api/enterprise/ai/media-assets?limit=20", {
      requestPrefix: "ai_media_webhook_smoke"
    });
    assert(mediaAssets.status === 200, `Media assets expected 200, got ${mediaAssets.status}.`);
    const mediaAsset = mediaAssets.payload.mediaAssets.find(
      (asset) => asset.generationJobId === seededJobId
    );
    assert(mediaAsset?.status === "available", "Media asset read model did not include the available asset.");
    assert(mediaAsset.contentType === "image/png", "Media asset content type was not persisted.");
    await assertFalWebhookPersistenceRedaction({
      externalEventId,
      jobId: seededJobId,
      unsafeValues: unsafeWebhookValues
    });

    const outbox = await request(api.baseUrl, "/api/enterprise/ai/outbox-events?status=pending&limit=20", {
      requestPrefix: "ai_media_webhook_smoke"
    });
    assert(outbox.status === 200, `Outbox events expected 200, got ${outbox.status}.`);
    assert(
      outbox.payload.outboxEvents.some(
        (event) =>
          event.eventType === "ai.generation.succeeded" &&
          event.payload?.externalRequestId === externalRequestId
      ),
      "Outbox read model did not include the AI generation completion event."
    );

    const rejected = await request(api.baseUrl, "/api/enterprise/ai/webhooks/fal", {
      method: "POST",
      body,
      headers: {
        "x-digentra-ai-signature": `sha256=${"0".repeat(64)}`,
        "x-digentra-ai-timestamp": new Date().toISOString()
      },
      requestPrefix: "ai_media_webhook_smoke"
    });
    assert(rejected.status === 401, `Invalid fal webhook expected 401, got ${rejected.status}.`);

    printSmokeResult({
      jobId: seededJobId,
      mediaAssetId: mediaAsset.id,
      outboxEvents: webhook.payload.result.outboxEvents.length,
      postgresMediaWebhook: "verified",
      webhookEventId: webhook.payload.result.webhookEvent.id
    });
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
