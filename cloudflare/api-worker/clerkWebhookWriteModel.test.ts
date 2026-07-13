import { describe, expect, it, vi } from "vitest";
import {
  createClerkWebhookPostgresWriteModel,
  type ClerkWebhookPostgresWriteModelDependencies,
  type ClerkWebhookPostgresWriteModelInput
} from "./clerkWebhookWriteModel";
import type { PostgresClientLike, PostgresQueryResult } from "./postgresTransaction";
import type { WorkerClerkWebhookEvent } from "./clerkWebhookPrimitives";

type QueryCall = {
  text: string;
  values?: readonly unknown[];
};

type FakeOutboxEvent = {
  eventType: string;
  id: string;
  payload: Record<string, unknown>;
};

class TestAuthorizationError extends Error {
  constructor(
    public readonly status: 403 | 404 | 409 | 429 | 503,
    public readonly code: string
  ) {
    super(code);
    this.name = "TestAuthorizationError";
  }
}

const now = new Date("2024-01-01T00:00:00.000Z");
const tenantUuid = "11111111-1111-1111-1111-111111111111";

function clerkEvent(overrides: Partial<WorkerClerkWebhookEvent> = {}): WorkerClerkWebhookEvent {
  return {
    data: {
      id: "orgmem_123",
      organization_id: "org_456"
    },
    object: "organization_membership",
    type: "organizationMembership.created",
    ...overrides
  };
}

function processInput(
  overrides: Partial<ClerkWebhookPostgresWriteModelInput> = {}
): ClerkWebhookPostgresWriteModelInput {
  return {
    connectionString: "postgres://user:secret-password@host/db",
    createPostgresClient: vi.fn(),
    event: clerkEvent(),
    headers: new Headers({
      "content-type": "application/json",
      "svix-id": "msg_clerk_webhook_001",
      "svix-timestamp": "1700000000"
    }),
    rawBody: JSON.stringify({ data: { id: "orgmem_123" }, type: "organizationMembership.created" }),
    rateLimitConfig: {
      workerAppRateLimitMax: 100,
      workerAppRateLimitStore: "postgres",
      workerAppRateLimitWindowMs: 60_000
    },
    request: new Request("https://worker.test/api/enterprise/clerk/webhook"),
    svixId: "msg_clerk_webhook_001",
    tenantExternalKey: "tenant_northview",
    ...overrides
  };
}

type FakeClientOptions = {
  insertRow?: Record<string, unknown> | null;
  onQuery?(call: QueryCall): void;
  replaySelectRow?: Record<string, unknown> | null;
  replayResetRow?: Record<string, unknown> | null;
  statusUpdateRow?: Record<string, unknown> | null;
  throwOn?: {
    insert?: Error;
    replayReset?: Error;
    replaySelect?: Error;
    statusUpdate?: Error;
  };
};

function baseEventRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    error_message: null,
    event_type: "organizationMembership.created",
    external_event_id: "msg_clerk_webhook_001",
    headers: { redacted: true },
    id: "webhook_event_001",
    payload: { redacted: true },
    processed_at: null,
    provider_key: "clerk",
    received_at: now.toISOString(),
    status: "received",
    tenant_external_key: "tenant_northview",
    ...overrides
  };
}

function createFakeClient(
  options: FakeClientOptions = {}
): PostgresClientLike & { queries: QueryCall[] } {
  const queries: QueryCall[] = [];

  return {
    queries,
    async connect() {
      return undefined;
    },
    async end() {
      return undefined;
    },
    async query(text: string, values?: readonly unknown[]): Promise<PostgresQueryResult> {
      const call = { text, values };
      queries.push(call);
      options.onQuery?.(call);

      if (text === "BEGIN" || text === "COMMIT" || text === "ROLLBACK") {
        return { rows: [] };
      }

      if (text === "SELECT set_config('app.tenant_id', $1, true)") {
        return { rows: [] };
      }

      if (text.includes("INSERT INTO enterprise_webhook_events")) {
        if (options.throwOn?.insert) {
          throw options.throwOn.insert;
        }

        return {
          rows:
            options.insertRow === undefined
              ? [baseEventRow()]
              : options.insertRow
                ? [options.insertRow]
                : []
        };
      }

      if (
        text.includes("FROM enterprise_webhook_events events") &&
        text.includes("JOIN enterprise_tenants")
      ) {
        if (options.throwOn?.replaySelect) {
          throw options.throwOn.replaySelect;
        }

        return { rows: options.replaySelectRow ? [options.replaySelectRow] : [] };
      }

      if (
        text.includes("UPDATE enterprise_webhook_events events") &&
        text.includes("event_type = $3")
      ) {
        if (options.throwOn?.replayReset) {
          throw options.throwOn.replayReset;
        }

        return { rows: options.replayResetRow ? [options.replayResetRow] : [] };
      }

      if (
        text.includes("UPDATE enterprise_webhook_events events") &&
        text.includes("SET status = $2")
      ) {
        if (options.throwOn?.statusUpdate) {
          throw options.throwOn.statusUpdate;
        }

        return {
          rows:
            options.statusUpdateRow === undefined
              ? [baseEventRow({ processed_at: now.toISOString(), status: "processed" })]
              : options.statusUpdateRow
                ? [options.statusUpdateRow]
                : []
        };
      }

      throw new Error(`unexpected query: ${text}`);
    }
  };
}

function createHarness(
  overrides: Partial<ClerkWebhookPostgresWriteModelDependencies<FakeOutboxEvent>> = {}
) {
  const enqueueOutboxEvent = vi.fn(async (input) => ({
    eventType: input.eventType,
    id: "outbox_event_clerk_webhook_001",
    payload: input.payload
  }));
  const enforceRateLimit = vi.fn(async () => undefined);
  const dependencies: ClerkWebhookPostgresWriteModelDependencies<FakeOutboxEvent> = {
    createAuthorizationError(status, code) {
      return new TestAuthorizationError(status, code);
    },
    enqueueOutboxEvent,
    enforceRateLimit,
    serviceName: "digentra-classroom-api-test",
    tenantExternalKeyToUuid: vi.fn(async () => tenantUuid),
    ...overrides
  };

  return {
    dependencies,
    enforceRateLimit,
    enqueueOutboxEvent,
    processClerkWebhookInPostgres: createClerkWebhookPostgresWriteModel(dependencies)
  };
}

describe("Clerk webhook Postgres write model", () => {
  it("sets the tenant RLS GUC before any other statement", async () => {
    const client = createFakeClient();
    const { processClerkWebhookInPostgres } = createHarness();

    await processClerkWebhookInPostgres(processInput({ createPostgresClient: () => client }));

    expect(client.queries[0]?.text).toBe("BEGIN");
    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("rate-limits the signed Clerk delivery after tenant GUC and before replay registration", async () => {
    const events: string[] = [];
    const client = createFakeClient({
      onQuery(call) {
        events.push(`query:${call.text.split("\n")[0]}`);
      }
    });
    const enforceRateLimit = vi.fn(async () => {
      events.push("rate-limit");
    });
    const harness = createHarness(
      { enforceRateLimit } as unknown as Partial<
        ClerkWebhookPostgresWriteModelDependencies<FakeOutboxEvent>
      >
    );
    const input = processInput({ createPostgresClient: () => client });

    await harness.processClerkWebhookInPostgres(input);

    expect(enforceRateLimit).toHaveBeenCalledWith({
      client,
      config: input.rateLimitConfig,
      now: expect.any(Date),
      operation: "clerk-webhook",
      request: input.request,
      tenantExternalKey: "tenant_northview"
    });
    expect(events.slice(0, 4)).toEqual([
      "query:BEGIN",
      "query:SELECT set_config('app.tenant_id', $1, true)",
      "rate-limit",
      "query:"
    ]);
  });

  it("rolls back before Clerk replay, outbox, or status writes when rate limiting denies", async () => {
    const client = createFakeClient();
    const rateLimitError = new TestAuthorizationError(429, "worker_rate_limit_exceeded");
    const harness = createHarness(
      {
        enforceRateLimit: vi.fn(async () => {
          throw rateLimitError;
        })
      } as unknown as Partial<ClerkWebhookPostgresWriteModelDependencies<FakeOutboxEvent>>
    );

    await expect(
      harness.processClerkWebhookInPostgres(
        processInput({ createPostgresClient: () => client })
      )
    ).rejects.toBe(rateLimitError);
    expect(client.queries.map((call) => call.text)).toEqual([
      "BEGIN",
      "SELECT set_config('app.tenant_id', $1, true)",
      "ROLLBACK"
    ]);
    expect(harness.enqueueOutboxEvent).not.toHaveBeenCalled();
  });

  it("processes a new webhook: insert, outbox enqueue, status update, in order", async () => {
    const client = createFakeClient();
    const { enqueueOutboxEvent, processClerkWebhookInPostgres } = createHarness();

    const result = await processClerkWebhookInPostgres(
      processInput({ createPostgresClient: () => client })
    );

    const statementOrder = client.queries.map(
      (call) => call.text.split("\n")[0]?.trim() || call.text
    );
    expect(statementOrder[0]).toBe("BEGIN");
    expect(statementOrder[2]).toContain("INSERT INTO enterprise_webhook_events");
    expect(statementOrder[3]).toContain("UPDATE enterprise_webhook_events events");
    expect(statementOrder[4]).toBe("COMMIT");

    expect(enqueueOutboxEvent).toHaveBeenCalledTimes(1);
    expect(enqueueOutboxEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        aggregateId: "webhook_event_001",
        aggregateType: "clerk_webhook_event",
        eventType: "clerk.webhook.organizationMembership.created",
        tenantExternalKey: "tenant_northview",
        tenantUuid
      })
    );
    expect(result.mediaAssets).toEqual([]);
    expect(result.outboxEvents).toHaveLength(1);
    expect(result.webhookEvent.status).toBe("processed");
  });

  it("short-circuits on replay of an already-processed event: no outbox enqueue, no status update", async () => {
    const client = createFakeClient({
      insertRow: null,
      replaySelectRow: baseEventRow({
        processed_at: now.toISOString(),
        status: "processed"
      })
    });
    const { enqueueOutboxEvent, processClerkWebhookInPostgres } = createHarness();

    const result = await processClerkWebhookInPostgres(
      processInput({ createPostgresClient: () => client })
    );

    expect(enqueueOutboxEvent).not.toHaveBeenCalled();
    expect(result.outboxEvents).toEqual([]);
    expect(result.webhookEvent.status).toBe("processed");
    const statusUpdateCalls = client.queries.filter((call) =>
      call.text.includes("SET status = $2")
    );
    expect(statusUpdateCalls).toHaveLength(0);
  });

  it("short-circuits on replay of an ignored event the same way as a processed event", async () => {
    const client = createFakeClient({
      insertRow: null,
      replaySelectRow: baseEventRow({
        processed_at: now.toISOString(),
        status: "ignored"
      })
    });
    const { enqueueOutboxEvent, processClerkWebhookInPostgres } = createHarness();

    const result = await processClerkWebhookInPostgres(
      processInput({ createPostgresClient: () => client })
    );

    expect(enqueueOutboxEvent).not.toHaveBeenCalled();
    expect(result.webhookEvent.status).toBe("ignored");
  });

  it("rejects replay across tenants with 403 before any further statement", async () => {
    const client = createFakeClient({
      insertRow: null,
      replaySelectRow: baseEventRow({ tenant_external_key: "tenant_other" })
    });
    const { enqueueOutboxEvent, processClerkWebhookInPostgres } = createHarness();

    await expect(
      processClerkWebhookInPostgres(processInput({ createPostgresClient: () => client }))
    ).rejects.toMatchObject({ code: "clerk_webhook_replay_cross_tenant", status: 403 });
    expect(enqueueOutboxEvent).not.toHaveBeenCalled();
  });

  it("rejects an unavailable replay with 409 when neither insert nor select returns a row", async () => {
    const client = createFakeClient({ insertRow: null, replaySelectRow: null });
    const { processClerkWebhookInPostgres } = createHarness();

    await expect(
      processClerkWebhookInPostgres(processInput({ createPostgresClient: () => client }))
    ).rejects.toMatchObject({ code: "clerk_webhook_replay_unavailable", status: 409 });
  });

  it("resets a non-terminal existing event and continues to outbox enqueue", async () => {
    const client = createFakeClient({
      insertRow: null,
      replaySelectRow: baseEventRow({ status: "received" }),
      replayResetRow: baseEventRow({ status: "received" })
    });
    const { enqueueOutboxEvent, processClerkWebhookInPostgres } = createHarness();

    const result = await processClerkWebhookInPostgres(
      processInput({ createPostgresClient: () => client })
    );

    expect(enqueueOutboxEvent).toHaveBeenCalledTimes(1);
    expect(result.webhookEvent.status).toBe("processed");
  });

  it("rejects with 409 when the replay reset returns no row", async () => {
    const client = createFakeClient({
      insertRow: null,
      replaySelectRow: baseEventRow({
        error_message: "prior_delivery_attempt_failed",
        processed_at: now.toISOString(),
        status: "failed"
      }),
      replayResetRow: null
    });
    const { processClerkWebhookInPostgres } = createHarness();

    await expect(
      processClerkWebhookInPostgres(processInput({ createPostgresClient: () => client }))
    ).rejects.toMatchObject({ code: "clerk_webhook_replay_reset_failed", status: 409 });
  });

  it("rejects with 404 when the status update returns no row", async () => {
    const client = createFakeClient({ statusUpdateRow: null });
    const { processClerkWebhookInPostgres } = createHarness();

    await expect(
      processClerkWebhookInPostgres(processInput({ createPostgresClient: () => client }))
    ).rejects.toMatchObject({ code: "clerk_webhook_event_not_found", status: 404 });
  });

  it("rolls back the transaction when the webhook insert throws", async () => {
    const client = createFakeClient({
      throwOn: { insert: new Error("webhook_insert_failed") }
    });
    const { processClerkWebhookInPostgres } = createHarness();

    await expect(
      processClerkWebhookInPostgres(processInput({ createPostgresClient: () => client }))
    ).rejects.toThrow("webhook_insert_failed");

    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the replay reset throws", async () => {
    const client = createFakeClient({
      insertRow: null,
      replaySelectRow: baseEventRow({ status: "received" }),
      throwOn: { replayReset: new Error("replay_reset_failed") }
    });
    const { processClerkWebhookInPostgres } = createHarness();

    await expect(
      processClerkWebhookInPostgres(processInput({ createPostgresClient: () => client }))
    ).rejects.toThrow("replay_reset_failed");

    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when outbox enqueue fails, and never runs the status update", async () => {
    const client = createFakeClient();
    const { processClerkWebhookInPostgres } = createHarness({
      enqueueOutboxEvent: vi.fn(async () => {
        throw new Error("outbox_enqueue_failed");
      })
    });

    await expect(
      processClerkWebhookInPostgres(processInput({ createPostgresClient: () => client }))
    ).rejects.toThrow("outbox_enqueue_failed");

    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
    const statusUpdateCalls = client.queries.filter((call) =>
      call.text.includes("SET status = $2")
    );
    expect(statusUpdateCalls).toHaveLength(0);
  });

  it("rolls back the transaction when the status update throws", async () => {
    const client = createFakeClient({
      throwOn: { statusUpdate: new Error("status_update_failed") }
    });
    const { processClerkWebhookInPostgres } = createHarness();

    await expect(
      processClerkWebhookInPostgres(processInput({ createPostgresClient: () => client }))
    ).rejects.toThrow("status_update_failed");

    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("persists sanitized headers and payload, not the raw request data", async () => {
    const client = createFakeClient();
    const { processClerkWebhookInPostgres } = createHarness();

    await processClerkWebhookInPostgres(
      processInput({
        createPostgresClient: () => client,
        headers: new Headers({
          authorization: "Bearer super-secret-token",
          "content-type": "application/json",
          "svix-id": "msg_clerk_webhook_001"
        })
      })
    );

    const insertCall = client.queries.find((call) =>
      call.text.includes("INSERT INTO enterprise_webhook_events")
    );
    const insertedHeaders = insertCall?.values?.[3] as Record<string, unknown>;
    const insertedPayload = insertCall?.values?.[4] as Record<string, unknown>;
    expect(insertedHeaders).not.toHaveProperty("authorization");
    expect(insertedHeaders.redacted).toBe(true);
    expect(insertedPayload.redacted).toBe(true);
    expect(insertedPayload).not.toHaveProperty("rawBody");
  });

  it("never includes the connection string in a thrown error message", async () => {
    const client = createFakeClient({ statusUpdateRow: null });
    const { processClerkWebhookInPostgres } = createHarness();
    const secretConnectionString = "postgres://user:super-secret-password@host/db";

    try {
      await processClerkWebhookInPostgres(
        processInput({
          connectionString: secretConnectionString,
          createPostgresClient: () => client
        })
      );
      throw new Error("expected processClerkWebhookInPostgres to reject");
    } catch (error) {
      expect(String((error as Error).message)).not.toContain("super-secret-password");
    }
  });

  it("builds the write model purely from injected dependencies with no external module state", () => {
    const dependencies: ClerkWebhookPostgresWriteModelDependencies<FakeOutboxEvent> = {
      createAuthorizationError: (status, code) => new TestAuthorizationError(status, code),
      enqueueOutboxEvent: vi.fn(),
      enforceRateLimit: vi.fn(),
      serviceName: "isolated-test-service",
      tenantExternalKeyToUuid: vi.fn()
    };

    expect(() => createClerkWebhookPostgresWriteModel(dependencies)).not.toThrow();
  });
});
