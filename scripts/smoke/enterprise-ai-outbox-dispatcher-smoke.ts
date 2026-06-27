import {
  assert,
  printSmokeResult
} from "./enterprise-smoke-utils.mjs";
import { postgresClientConfig } from "./postgres-client-config.mjs";
import { Client } from "pg";
import { dispatchEnterpriseAiOutboxBatch } from "../../server/ai/aiOutboxDispatcher";
import { legacyIdToUuid } from "../../server/db/legacyIds";
import { migrateToLatest } from "../../server/db/migrate";
import {
  closePostgresPool,
  withPostgresTransaction
} from "../../server/db/pool";

interface SeededOutboxEvents {
  deadLetterEventId: string;
  retryEventId: string;
  successEventId: string;
  tenantExternalKey: string;
  tenantId: string;
}

interface OutboxEventState {
  attempts: number;
  event_type: string;
  id: string;
  last_error: string | null;
  processed_at: Date | string | null;
  status: "pending" | "processing" | "sent" | "failed";
}

const roleNamePattern = /^[A-Za-z_][A-Za-z0-9_]{0,62}$/;

function sqlIdentifier(value: string): string {
  if (!roleNamePattern.test(value)) {
    throw new Error("DB_OWNER_ROLE must be a valid PostgreSQL role identifier.");
  }

  return `"${value.replace(/"/g, '""')}"`;
}

function hasPostgresOutboxConfig() {
  return process.env.ENTERPRISE_STATE_BACKEND === "postgres" && Boolean(process.env.DATABASE_URL);
}

async function seedOutboxEvents(): Promise<SeededOutboxEvents> {
  const tenantExternalKey = `tenant_outbox_smoke_${Date.now()}`;
  const tenantId = legacyIdToUuid("enterprise_tenant", tenantExternalKey);
  const nowMarker = Date.now();

  return withPostgresTransaction(async (client) => {
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    await client.query(
      `
        INSERT INTO enterprise_tenants (
          id, external_key, name, status, plan, billing_status, region, settings
        )
        VALUES ($1, $2, 'Outbox dispatcher smoke tenant', 'implementation',
          'enterprise', 'trialing', 'us', $3)
      `,
      [
        tenantId,
        tenantExternalKey,
        {
          smoke: "enterprise-ai-outbox-dispatcher",
          nowMarker
        }
      ]
    );

    const insertEvent = async (eventType: string, attempts: number) => {
      const result = await client.query<{ id: string }>(
        `
          INSERT INTO enterprise_outbox_events (
            tenant_id, aggregate_type, aggregate_id, event_type, payload,
            status, attempts, available_at
          )
          VALUES ($1, 'ai_generation_job', NULL, $2, $3, 'pending', $4, now() - interval '1 second')
          RETURNING id
        `,
        [
          tenantId,
          eventType,
          {
            smoke: "enterprise-ai-outbox-dispatcher",
            nowMarker
          },
          attempts
        ]
      );

      return result.rows[0].id;
    };

    return {
      deadLetterEventId: await insertEvent("smoke.ai.outbox.dead_letter", 2),
      retryEventId: await insertEvent("smoke.ai.outbox.retry", 0),
      successEventId: await insertEvent("smoke.ai.outbox.success", 0),
      tenantExternalKey,
      tenantId
    };
  });
}

async function readOutboxStates(input: SeededOutboxEvents): Promise<OutboxEventState[]> {
  return withPostgresTransaction(async (client) => {
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [input.tenantId]);
    const result = await client.query<OutboxEventState>(
      `
        SELECT id, event_type, status, attempts, last_error, processed_at
        FROM enterprise_outbox_events
        WHERE id = ANY($1::uuid[])
        ORDER BY event_type ASC
      `,
      [[input.deadLetterEventId, input.retryEventId, input.successEventId]]
    );

    return result.rows;
  });
}

async function cleanupSeededOutboxEvents(input: SeededOutboxEvents): Promise<void> {
  const cleanupTenantRows = async (client: {
    query: (text: string, values?: unknown[]) => Promise<unknown>;
  }) => {
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [input.tenantId]);
    await client.query(
      `
        DELETE FROM enterprise_outbox_events
        WHERE tenant_id = $1
          AND id = ANY($2::uuid[])
          AND payload->>'smoke' = 'enterprise-ai-outbox-dispatcher'
      `,
      [
        input.tenantId,
        [input.deadLetterEventId, input.retryEventId, input.successEventId]
      ]
    );
    await client.query(
      `
        DELETE FROM enterprise_tenants
        WHERE id = $1
          AND external_key = $2
          AND settings->>'smoke' = 'enterprise-ai-outbox-dispatcher'
      `,
      [input.tenantId, input.tenantExternalKey]
    );
  };

  const migrationUrl = process.env.DATABASE_MIGRATION_URL?.trim();
  const ownerRole = process.env.DB_OWNER_ROLE?.trim();

  if (migrationUrl && ownerRole) {
    const client = new Client(postgresClientConfig(process.env, "DATABASE_MIGRATION_URL"));
    let roleSet = false;

    await client.connect();

    try {
      await client.query("BEGIN");
      await client.query(`SET ROLE ${sqlIdentifier(ownerRole)}`);
      roleSet = true;
      await cleanupTenantRows(client);
      await client.query("COMMIT");
      return;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      if (roleSet) {
        await client.query("RESET ROLE").catch(() => {});
      }
      await client.end();
    }
  }

  await withPostgresTransaction(async (client) => {
    await cleanupTenantRows(client);
  });
}

async function main() {
  if (!hasPostgresOutboxConfig()) {
    printSmokeResult({
      postgresOutboxDispatcher: "skipped_without_postgres_env"
    });
    return;
  }

  await migrateToLatest();

  let seeded: SeededOutboxEvents | undefined;

  try {
    seeded = await seedOutboxEvents();
    const deliveredEventIds: string[] = [];
    const result = await dispatchEnterpriseAiOutboxBatch({
      dispatchEvent: async (event) => {
        if (event.eventType === "smoke.ai.outbox.retry") {
          throw new Error("Transient destination outage.");
        }

        if (event.eventType === "smoke.ai.outbox.dead_letter") {
          throw new Error("Permanent destination outage.");
        }

        deliveredEventIds.push(event.id);
      },
      limit: 10,
      maxAttempts: 3,
      retryBaseDelaySeconds: 1,
      retryMaxDelaySeconds: 5,
      tenantExternalKey: seeded.tenantExternalKey
    });

    assert(result.claimed === 3, `Expected 3 outbox events to be claimed, got ${result.claimed}.`);
    assert(result.sent === 1, `Expected 1 sent outbox event, got ${result.sent}.`);
    assert(result.retrying === 1, `Expected 1 retrying outbox event, got ${result.retrying}.`);
    assert(result.failed === 1, `Expected 1 failed outbox event, got ${result.failed}.`);
    assert(deliveredEventIds.includes(seeded.successEventId), "Success outbox event was not delivered.");

    const states = await readOutboxStates(seeded);
    const byType = new Map(states.map((state) => [state.event_type, state]));
    const success = byType.get("smoke.ai.outbox.success");
    const retry = byType.get("smoke.ai.outbox.retry");
    const deadLetter = byType.get("smoke.ai.outbox.dead_letter");

    assert(success?.status === "sent", "Successful outbox event was not marked sent.");
    assert(success.attempts === 1, "Successful outbox event attempt count was not incremented.");
    assert(Boolean(success.processed_at), "Successful outbox event did not record processed_at.");
    assert(retry?.status === "pending", "Transient outbox event was not returned to pending.");
    assert(retry.attempts === 1, "Transient outbox event attempt count was not incremented.");
    assert(
      retry.last_error === "Transient destination outage.",
      "Transient outbox event did not retain the last dispatch error."
    );
    assert(deadLetter?.status === "failed", "Exhausted outbox event was not moved to failed.");
    assert(deadLetter.attempts === 3, "Exhausted outbox event did not reach max attempts.");
    assert(Boolean(deadLetter.processed_at), "Exhausted outbox event did not record processed_at.");
    assert(
      deadLetter.last_error === "Permanent destination outage.",
      "Exhausted outbox event did not retain the dead-letter error."
    );

    printSmokeResult({
      deadLetterEventId: seeded.deadLetterEventId,
      postgresOutboxDispatcher: "verified",
      retryEventId: seeded.retryEventId,
      sentEventId: seeded.successEventId
    });
  } finally {
    if (seeded) {
      await cleanupSeededOutboxEvents(seeded);
    }
    await closePostgresPool();
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  void closePostgresPool().finally(() => {
    process.exit(1);
  });
});
