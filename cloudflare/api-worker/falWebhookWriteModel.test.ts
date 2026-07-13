import { describe, expect, it, vi } from "vitest";
import {
  createFalWebhookPostgresWriteModel,
  type FalWebhookWriteModelDependencies,
  type ProcessFalWebhookInput
} from "./falWebhookWriteModel";
import { createOutboxEnqueue } from "./outboxEnqueue";
import type { PostgresClientLike, PostgresQueryResult } from "./postgresTransaction";

type QueryCall = {
  text: string;
  values?: readonly unknown[];
};

class TestAuthorizationError extends Error {
  constructor(
    public readonly status: 400 | 403 | 404 | 409 | 429 | 503,
    public readonly code: string
  ) {
    super(code);
    this.name = "TestAuthorizationError";
  }
}

const now = new Date("2024-01-01T00:00:00.000Z");
const tenantUuid = "11111111-1111-1111-1111-111111111111";
const tenantExternalKey = "tenant_northview";
const jobReadModelSql = "SELECT * FROM fake_ai_generation_job_read_model WHERE tenant_id = $1 AND id = $2";

function webhookRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    error_message: null,
    event_type: "fal.queue.result",
    external_event_id: "evt_fal_001",
    headers: { redacted: true },
    id: "webhook_event_001",
    payload: { redacted: true },
    processed_at: null,
    provider_key: "fal",
    received_at: now.toISOString(),
    status: "received",
    tenant_external_key: tenantExternalKey,
    ...overrides
  };
}

function queuedJobRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    completed_at: null,
    cost_cents: null,
    created_at: now.toISOString(),
    error_message: null,
    external_gateway_request_id: null,
    external_request_id: "req_fal_001",
    id: "job_001",
    input: {},
    latency_ms: null,
    metadata: {},
    model_id: "fal-model-1",
    output: null,
    prompt_hash: "hash123",
    provider_key: "fal",
    requested_by_external_key: null,
    status: "queued",
    tenant_external_key: tenantExternalKey,
    updated_at: now.toISOString(),
    ...overrides
  };
}

function succeededJobRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return queuedJobRow({
    completed_at: now.toISOString(),
    cost_cents: 120,
    output: { text: "done" },
    status: "succeeded",
    ...overrides
  });
}

function mediaAssetRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    byte_size: 1024,
    checksum: "a".repeat(64),
    content_type: "image/png",
    created_at: now.toISOString(),
    created_by_external_key: null,
    deleted_at: null,
    generation_job_id: "job_001",
    id: "media_001",
    metadata: {},
    status: "available",
    storage_key: "fal/job_001/asset-0.png",
    storage_provider: "r2",
    tenant_external_key: tenantExternalKey,
    ...overrides
  };
}

function outboxRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    aggregate_id: "job_001",
    aggregate_type: "ai_generation_job",
    attempts: 0,
    available_at: now.toISOString(),
    created_at: now.toISOString(),
    event_type: "ai.generation.succeeded",
    id: "outbox_001",
    last_attempted_at: null,
    last_error: null,
    payload: { jobId: "job_001" },
    status: "pending",
    tenant_external_key: tenantExternalKey,
    ...overrides
  };
}

type FakeClientOptions = {
  budgetCommitRow?: Record<string, unknown> | null;
  budgetReleaseRow?: Record<string, unknown> | null;
  jobByExternalRequestRow?: Record<string, unknown> | null;
  jobReadModelRow?: Record<string, unknown> | null;
  jobUpdateRow?: Record<string, unknown> | null;
  mediaAssetRows?: Record<string, unknown>[];
  onQuery?(call: QueryCall): void;
  outboxRows?: Record<string, unknown>[];
  webhookInsertRow?: Record<string, unknown> | null;
  webhookReplayResetRow?: Record<string, unknown> | null;
  webhookReplaySelectRow?: Record<string, unknown> | null;
  webhookStatusUpdateRow?: Record<string, unknown> | null;
  throwOn?: {
    budgetCommit?: Error;
    budgetRelease?: Error;
    jobUpdate?: Error;
    mediaAssetUpsert?: Error;
    outboxInsert?: Error;
    webhookInsert?: Error;
    webhookReplayReset?: Error;
    webhookStatusUpdate?: Error;
  };
};

function createFakeClient(
  options: FakeClientOptions = {}
): PostgresClientLike & { queries: QueryCall[] } {
  const queries: QueryCall[] = [];
  let mediaAssetCallIndex = 0;
  let outboxCallIndex = 0;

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
        if (options.throwOn?.webhookInsert) {
          throw options.throwOn.webhookInsert;
        }

        return {
          rows:
            options.webhookInsertRow === undefined
              ? [webhookRow()]
              : options.webhookInsertRow
                ? [options.webhookInsertRow]
                : []
        };
      }

      if (
        text.includes("FROM enterprise_webhook_events events") &&
        text.includes("JOIN enterprise_tenants")
      ) {
        return { rows: options.webhookReplaySelectRow ? [options.webhookReplaySelectRow] : [] };
      }

      if (text.includes("UPDATE enterprise_webhook_events events") && text.includes("event_type = $3")) {
        if (options.throwOn?.webhookReplayReset) {
          throw options.throwOn.webhookReplayReset;
        }

        return { rows: options.webhookReplayResetRow ? [options.webhookReplayResetRow] : [] };
      }

      if (text.includes("UPDATE enterprise_webhook_events events") && text.includes("SET status = $2")) {
        if (options.throwOn?.webhookStatusUpdate) {
          throw options.throwOn.webhookStatusUpdate;
        }

        return {
          rows:
            options.webhookStatusUpdateRow === undefined
              ? [webhookRow({ processed_at: now.toISOString(), status: "processed" })]
              : options.webhookStatusUpdateRow
                ? [options.webhookStatusUpdateRow]
                : []
        };
      }

      if (
        text.includes("FROM enterprise_ai_generation_jobs jobs") &&
        text.includes("external_request_id = $2")
      ) {
        return {
          rows:
            options.jobByExternalRequestRow === undefined
              ? [queuedJobRow()]
              : options.jobByExternalRequestRow
                ? [options.jobByExternalRequestRow]
                : []
        };
      }

      if (text.includes("UPDATE enterprise_ai_generation_jobs")) {
        if (options.throwOn?.jobUpdate) {
          throw options.throwOn.jobUpdate;
        }

        return { rows: options.jobUpdateRow === undefined ? [{ id: "job_001" }] : options.jobUpdateRow ? [options.jobUpdateRow] : [] };
      }

      if (text.includes("UPDATE enterprise_ai_budget_ledger") && text.includes("status = 'committed'")) {
        if (options.throwOn?.budgetCommit) {
          throw options.throwOn.budgetCommit;
        }

        return { rows: options.budgetCommitRow === undefined ? [{ id: "budget_001" }] : options.budgetCommitRow ? [options.budgetCommitRow] : [] };
      }

      if (text.includes("UPDATE enterprise_ai_budget_ledger") && text.includes("status = 'released'")) {
        if (options.throwOn?.budgetRelease) {
          throw options.throwOn.budgetRelease;
        }

        return { rows: options.budgetReleaseRow === undefined ? [{ id: "budget_001" }] : options.budgetReleaseRow ? [options.budgetReleaseRow] : [] };
      }

      if (text === jobReadModelSql) {
        return {
          rows:
            options.jobReadModelRow === undefined
              ? [succeededJobRow()]
              : options.jobReadModelRow
                ? [options.jobReadModelRow]
                : []
        };
      }

      if (text.includes("INSERT INTO enterprise_media_assets")) {
        if (options.throwOn?.mediaAssetUpsert) {
          throw options.throwOn.mediaAssetUpsert;
        }

        const rows = options.mediaAssetRows ?? [mediaAssetRow()];
        const row = rows[mediaAssetCallIndex];
        mediaAssetCallIndex += 1;
        return { rows: row ? [row] : [] };
      }

      if (text.includes("INSERT INTO enterprise_outbox_events")) {
        if (options.throwOn?.outboxInsert) {
          throw options.throwOn.outboxInsert;
        }

        const rows = options.outboxRows ?? [outboxRow()];
        const row = rows[outboxCallIndex] ?? rows[rows.length - 1];
        outboxCallIndex += 1;
        return { rows: row ? [row] : [] };
      }

      throw new Error(`unexpected query: ${text}`);
    }
  };
}

function baseProcessInput(overrides: Partial<ProcessFalWebhookInput> = {}): ProcessFalWebhookInput {
  return {
    connectionString: "postgres://user:secret-password@host/db",
    createPostgresClient: vi.fn(),
    headers: { "content-type": "application/json" },
    payload: {
      data: { image: { url: "https://cdn.fal.ai/output/asset-0.png" } },
      event_id: "evt_fal_001",
      request_id: "req_fal_001",
      status: "succeeded"
    },
    rateLimitConfig: {
      workerAppRateLimitMax: 100,
      workerAppRateLimitStore: "postgres",
      workerAppRateLimitWindowMs: 60_000
    },
    request: new Request("https://worker.test/api/enterprise/ai/webhooks/fal"),
    tenantExternalKey,
    ...overrides
  };
}

function createHarness(overrides: Partial<FalWebhookWriteModelDependencies> = {}) {
  const createAuthorizationError = (
    status: 400 | 403 | 404 | 409 | 429 | 503,
    code: string
  ) => new TestAuthorizationError(status, code);
  const { enqueueFalAiOutboxEvent } = createOutboxEnqueue({
    createAuthorizationError
  });
  const enqueueFalAiOutboxEventSpy = vi.fn(enqueueFalAiOutboxEvent);
  const enforceRateLimit = vi.fn(async () => undefined);
  const dependencies: FalWebhookWriteModelDependencies = {
    createAuthorizationError,
    enqueueOutboxEvent: enqueueFalAiOutboxEventSpy,
    enforceRateLimit,
    jobReadModelSql,
    serviceName: "digentra-classroom-api-test",
    tenantExternalKeyToUuid: vi.fn(async () => tenantUuid),
    ...overrides
  };

  return {
    dependencies,
    enforceRateLimit,
    enqueueFalAiOutboxEvent: dependencies.enqueueOutboxEvent,
    ...createFalWebhookPostgresWriteModel(dependencies)
  };
}

describe("Fal webhook Postgres write model", () => {
  it("sets the tenant RLS GUC as the first statement after BEGIN", async () => {
    const client = createFakeClient();
    const { processFalAiWebhookInPostgres } = createHarness();

    await processFalAiWebhookInPostgres(baseProcessInput({ createPostgresClient: () => client }));

    expect(client.queries[0]?.text).toBe("BEGIN");
    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("rate-limits the signed fal delivery after tenant GUC and before replay registration", async () => {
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
      { enforceRateLimit } as unknown as Partial<FalWebhookWriteModelDependencies>
    );
    const input = baseProcessInput({ createPostgresClient: () => client });

    await harness.processFalAiWebhookInPostgres(input);

    expect(enforceRateLimit).toHaveBeenCalledWith({
      client,
      config: input.rateLimitConfig,
      now: expect.any(Date),
      operation: "fal-webhook",
      request: input.request,
      tenantExternalKey
    });
    expect(events.slice(0, 4)).toEqual([
      "query:BEGIN",
      "query:SELECT set_config('app.tenant_id', $1, true)",
      "rate-limit",
      "query:"
    ]);
  });

  it("rolls back before fal replay, job, budget, media, or outbox writes when rate limiting denies", async () => {
    const client = createFakeClient();
    const rateLimitError = new TestAuthorizationError(429, "worker_rate_limit_exceeded");
    const harness = createHarness(
      {
        enforceRateLimit: vi.fn(async () => {
          throw rateLimitError;
        })
      } as unknown as Partial<FalWebhookWriteModelDependencies>
    );

    await expect(
      harness.processFalAiWebhookInPostgres(
        baseProcessInput({ createPostgresClient: () => client })
      )
    ).rejects.toBe(rateLimitError);
    expect(client.queries.map((call) => call.text)).toEqual([
      "BEGIN",
      "SELECT set_config('app.tenant_id', $1, true)",
      "ROLLBACK"
    ]);
    expect(harness.enqueueFalAiOutboxEvent).not.toHaveBeenCalled();
  });

  it("processes a succeeded webhook: insert, job lookup, job update, budget commit, media upsert, two outbox events, status update", async () => {
    const client = createFakeClient({
      outboxRows: [
        outboxRow({ aggregate_type: "ai_generation_job", event_type: "ai.generation.succeeded", id: "outbox_001" }),
        outboxRow({ aggregate_id: "media_001", aggregate_type: "media_asset", event_type: "ai.media_asset.available", id: "outbox_002" })
      ]
    });
    const { processFalAiWebhookInPostgres } = createHarness();

    const result = await processFalAiWebhookInPostgres(
      baseProcessInput({ createPostgresClient: () => client })
    );

    const statementOrder = client.queries.map((call) => call.text.split("\n")[0]?.trim() || call.text);
    expect(statementOrder[0]).toBe("BEGIN");
    expect(statementOrder[2]).toContain("INSERT INTO enterprise_webhook_events");
    expect(statementOrder[3]).toContain("FROM enterprise_ai_generation_jobs jobs");
    expect(statementOrder[4]).toContain("UPDATE enterprise_ai_generation_jobs");
    expect(statementOrder[5]).toContain("UPDATE enterprise_ai_budget_ledger");
    expect(statementOrder[6]).toBe(jobReadModelSql);
    expect(statementOrder[7]).toContain("INSERT INTO enterprise_media_assets");
    expect(statementOrder[8]).toContain("INSERT INTO enterprise_outbox_events");
    expect(statementOrder[9]).toContain("INSERT INTO enterprise_outbox_events");
    expect(statementOrder[10]).toContain("UPDATE enterprise_webhook_events events");
    expect(statementOrder[11]).toBe("COMMIT");

    expect(result.mediaAssets).toHaveLength(1);
    expect(result.outboxEvents).toHaveLength(2);
    expect(result.webhookEvent.status).toBe("processed");
    expect(result.job?.id).toBe("job_001");
  });

  it("commits the AI budget reservation only when the provider status is succeeded", async () => {
    const client = createFakeClient();
    const { processFalAiWebhookInPostgres } = createHarness();

    await processFalAiWebhookInPostgres(baseProcessInput({ createPostgresClient: () => client }));

    const commitCalls = client.queries.filter((call) => call.text.includes("status = 'committed'"));
    const releaseCalls = client.queries.filter((call) => call.text.includes("status = 'released'"));
    expect(commitCalls).toHaveLength(1);
    expect(releaseCalls).toHaveLength(0);
  });

  it("releases the AI budget reservation and skips media upsert when the provider status is failed", async () => {
    const client = createFakeClient({
      jobUpdateRow: { id: "job_001" }
    });
    const { processFalAiWebhookInPostgres } = createHarness();

    const result = await processFalAiWebhookInPostgres(
      baseProcessInput({
        createPostgresClient: () => client,
        payload: {
          error: "provider timeout",
          event_id: "evt_fal_002",
          request_id: "req_fal_001",
          status: "failed"
        }
      })
    );

    const commitCalls = client.queries.filter((call) => call.text.includes("status = 'committed'"));
    const releaseCalls = client.queries.filter((call) => call.text.includes("status = 'released'"));
    expect(commitCalls).toHaveLength(0);
    expect(releaseCalls).toHaveLength(1);
    expect(result.mediaAssets).toEqual([]);
    const mediaAssetInsertCalls = client.queries.filter((call) =>
      call.text.includes("INSERT INTO enterprise_media_assets")
    );
    expect(mediaAssetInsertCalls).toHaveLength(0);
  });

  it("releases the AI budget reservation when the provider status is cancelled", async () => {
    const client = createFakeClient();
    const { processFalAiWebhookInPostgres } = createHarness();

    await processFalAiWebhookInPostgres(
      baseProcessInput({
        createPostgresClient: () => client,
        payload: { event_id: "evt_fal_003", request_id: "req_fal_001", status: "cancelled" }
      })
    );

    const releaseCalls = client.queries.filter((call) => call.text.includes("status = 'released'"));
    expect(releaseCalls).toHaveLength(1);
  });

  it("short-circuits on replay of an already-processed event: no job update, no outbox enqueue, no status update", async () => {
    const client = createFakeClient({
      webhookInsertRow: null,
      webhookReplaySelectRow: webhookRow({ processed_at: now.toISOString(), status: "processed" })
    });
    const { processFalAiWebhookInPostgres } = createHarness();

    const result = await processFalAiWebhookInPostgres(
      baseProcessInput({ createPostgresClient: () => client })
    );

    expect(result.mediaAssets).toEqual([]);
    expect(result.outboxEvents).toEqual([]);
    expect(result.webhookEvent.status).toBe("processed");
    const jobUpdateCalls = client.queries.filter((call) =>
      call.text.includes("UPDATE enterprise_ai_generation_jobs")
    );
    expect(jobUpdateCalls).toHaveLength(0);
  });

  it("short-circuits on replay of an ignored event the same way as a processed event", async () => {
    const client = createFakeClient({
      webhookInsertRow: null,
      webhookReplaySelectRow: webhookRow({ processed_at: now.toISOString(), status: "ignored" })
    });
    const { processFalAiWebhookInPostgres } = createHarness();

    const result = await processFalAiWebhookInPostgres(
      baseProcessInput({ createPostgresClient: () => client })
    );

    expect(result.webhookEvent.status).toBe("ignored");
  });

  it("rejects replay across tenants with 403 before any job lookup", async () => {
    const client = createFakeClient({
      webhookInsertRow: null,
      webhookReplaySelectRow: webhookRow({ tenant_external_key: "tenant_other" })
    });
    const { processFalAiWebhookInPostgres } = createHarness();

    await expect(
      processFalAiWebhookInPostgres(baseProcessInput({ createPostgresClient: () => client }))
    ).rejects.toMatchObject({ code: "fal_webhook_replay_cross_tenant", status: 403 });

    const jobLookupCalls = client.queries.filter((call) =>
      call.text.includes("FROM enterprise_ai_generation_jobs jobs")
    );
    expect(jobLookupCalls).toHaveLength(0);
  });

  it("rejects an unavailable replay with 409 when neither insert nor select returns a row", async () => {
    const client = createFakeClient({ webhookInsertRow: null, webhookReplaySelectRow: null });
    const { processFalAiWebhookInPostgres } = createHarness();

    await expect(
      processFalAiWebhookInPostgres(baseProcessInput({ createPostgresClient: () => client }))
    ).rejects.toMatchObject({ code: "fal_webhook_replay_unavailable", status: 409 });
  });

  it("resets a non-terminal existing event and continues processing", async () => {
    const client = createFakeClient({
      webhookInsertRow: null,
      webhookReplaySelectRow: webhookRow({ status: "received" }),
      webhookReplayResetRow: webhookRow({ status: "received" })
    });
    const { processFalAiWebhookInPostgres } = createHarness();

    const result = await processFalAiWebhookInPostgres(
      baseProcessInput({ createPostgresClient: () => client })
    );

    expect(result.webhookEvent.status).toBe("processed");
  });

  it("rejects with 409 when the replay reset returns no row", async () => {
    const client = createFakeClient({
      webhookInsertRow: null,
      webhookReplaySelectRow: webhookRow({
        error_message: "prior_delivery_attempt_failed",
        processed_at: now.toISOString(),
        status: "failed"
      }),
      webhookReplayResetRow: null
    });
    const { processFalAiWebhookInPostgres } = createHarness();

    await expect(
      processFalAiWebhookInPostgres(baseProcessInput({ createPostgresClient: () => client }))
    ).rejects.toMatchObject({ code: "fal_webhook_replay_reset_failed", status: 409 });
  });

  it("rejects with 400 when the payload has no request id", async () => {
    const client = createFakeClient();
    const { processFalAiWebhookInPostgres } = createHarness();

    await expect(
      processFalAiWebhookInPostgres(
        baseProcessInput({
          createPostgresClient: () => client,
          payload: { event_id: "evt_fal_no_request_id", status: "succeeded" }
        })
      )
    ).rejects.toMatchObject({ code: "fal_webhook_request_id_required", status: 400 });
  });

  it("rejects with 404 when the job cannot be found by external request id", async () => {
    const client = createFakeClient({ jobByExternalRequestRow: null });
    const { processFalAiWebhookInPostgres } = createHarness();

    await expect(
      processFalAiWebhookInPostgres(baseProcessInput({ createPostgresClient: () => client }))
    ).rejects.toMatchObject({ code: "fal_webhook_job_not_found", status: 404 });
  });

  it("rejects with 404 when the job update affects no row", async () => {
    const client = createFakeClient({ jobUpdateRow: null });
    const { processFalAiWebhookInPostgres } = createHarness();

    await expect(
      processFalAiWebhookInPostgres(baseProcessInput({ createPostgresClient: () => client }))
    ).rejects.toMatchObject({ code: "fal_webhook_job_not_found", status: 404 });
  });

  it("rejects with 404 when the completed-job readback returns no row", async () => {
    const client = createFakeClient({ jobReadModelRow: null });
    const { processFalAiWebhookInPostgres } = createHarness();

    await expect(
      processFalAiWebhookInPostgres(baseProcessInput({ createPostgresClient: () => client }))
    ).rejects.toMatchObject({ code: "fal_webhook_job_not_found", status: 404 });
  });

  it("rejects with 409 when the budget commit affects no row", async () => {
    const client = createFakeClient({ budgetCommitRow: null });
    const { processFalAiWebhookInPostgres } = createHarness();

    await expect(
      processFalAiWebhookInPostgres(baseProcessInput({ createPostgresClient: () => client }))
    ).rejects.toMatchObject({ code: "ai_budget_commit_exceeds_reserved_amount", status: 409 });
  });

  it("rejects with 409 when a media asset upsert affects no row", async () => {
    const client = createFakeClient({ mediaAssetRows: [] });
    const { processFalAiWebhookInPostgres } = createHarness();

    await expect(
      processFalAiWebhookInPostgres(baseProcessInput({ createPostgresClient: () => client }))
    ).rejects.toMatchObject({ code: "fal_webhook_media_asset_upsert_failed", status: 409 });
  });

  it("rejects with 409 when an outbox insert affects no row", async () => {
    const client = createFakeClient({ outboxRows: [] });
    const { processFalAiWebhookInPostgres } = createHarness();

    await expect(
      processFalAiWebhookInPostgres(baseProcessInput({ createPostgresClient: () => client }))
    ).rejects.toMatchObject({ code: "fal_webhook_outbox_insert_failed", status: 409 });
  });

  it("rejects with 404 when the final webhook status update returns no row", async () => {
    const client = createFakeClient({ webhookStatusUpdateRow: null });
    const { processFalAiWebhookInPostgres } = createHarness();

    await expect(
      processFalAiWebhookInPostgres(baseProcessInput({ createPostgresClient: () => client }))
    ).rejects.toMatchObject({ code: "fal_webhook_event_not_found", status: 404 });
  });

  it("rolls back the transaction when the webhook insert throws", async () => {
    const client = createFakeClient({ throwOn: { webhookInsert: new Error("webhook_insert_failed") } });
    const { processFalAiWebhookInPostgres } = createHarness();

    await expect(
      processFalAiWebhookInPostgres(baseProcessInput({ createPostgresClient: () => client }))
    ).rejects.toThrow("webhook_insert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the replay reset throws", async () => {
    const client = createFakeClient({
      throwOn: { webhookReplayReset: new Error("replay_reset_failed") },
      webhookInsertRow: null,
      webhookReplaySelectRow: webhookRow({ status: "received" })
    });
    const { processFalAiWebhookInPostgres } = createHarness();

    await expect(
      processFalAiWebhookInPostgres(baseProcessInput({ createPostgresClient: () => client }))
    ).rejects.toThrow("replay_reset_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the job update throws", async () => {
    const client = createFakeClient({ throwOn: { jobUpdate: new Error("job_update_failed") } });
    const { processFalAiWebhookInPostgres } = createHarness();

    await expect(
      processFalAiWebhookInPostgres(baseProcessInput({ createPostgresClient: () => client }))
    ).rejects.toThrow("job_update_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the budget commit throws", async () => {
    const client = createFakeClient({ throwOn: { budgetCommit: new Error("budget_commit_failed") } });
    const { processFalAiWebhookInPostgres } = createHarness();

    await expect(
      processFalAiWebhookInPostgres(
        baseProcessInput({ createPostgresClient: () => client, payload: { ...baseProcessInput().payload, status: "succeeded" } })
      )
    ).rejects.toThrow("budget_commit_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the budget release throws", async () => {
    const client = createFakeClient({ throwOn: { budgetRelease: new Error("budget_release_failed") } });
    const { processFalAiWebhookInPostgres } = createHarness();

    await expect(
      processFalAiWebhookInPostgres(
        baseProcessInput({
          createPostgresClient: () => client,
          payload: { ...baseProcessInput().payload, status: "failed" }
        })
      )
    ).rejects.toThrow("budget_release_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when an outbox insert throws", async () => {
    const client = createFakeClient({ throwOn: { outboxInsert: new Error("outbox_insert_failed") } });
    const { processFalAiWebhookInPostgres } = createHarness();

    await expect(
      processFalAiWebhookInPostgres(baseProcessInput({ createPostgresClient: () => client }))
    ).rejects.toThrow("outbox_insert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when a media asset upsert throws", async () => {
    const client = createFakeClient({
      throwOn: { mediaAssetUpsert: new Error("media_asset_upsert_failed") }
    });
    const { processFalAiWebhookInPostgres } = createHarness();

    await expect(
      processFalAiWebhookInPostgres(baseProcessInput({ createPostgresClient: () => client }))
    ).rejects.toThrow("media_asset_upsert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the final status update throws, after outbox events already committed to the transaction", async () => {
    const client = createFakeClient({
      throwOn: { webhookStatusUpdate: new Error("status_update_failed") }
    });
    const { processFalAiWebhookInPostgres } = createHarness();

    await expect(
      processFalAiWebhookInPostgres(baseProcessInput({ createPostgresClient: () => client }))
    ).rejects.toThrow("status_update_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("persists sanitized headers and payload, not raw request data", async () => {
    const client = createFakeClient();
    const { processFalAiWebhookInPostgres } = createHarness();

    await processFalAiWebhookInPostgres(
      baseProcessInput({
        createPostgresClient: () => client,
        headers: { authorization: "Bearer super-secret-token", "content-type": "application/json" }
      })
    );

    const insertCall = client.queries.find((call) =>
      call.text.includes("INSERT INTO enterprise_webhook_events")
    );
    const insertedHeaders = insertCall?.values?.[3] as Record<string, unknown>;
    expect(insertedHeaders).not.toHaveProperty("authorization");
    expect(insertedHeaders.redacted).toBe(true);
  });

  it("rejects outbox payloads carrying secret-shaped fields via enqueueFalAiOutboxEvent", async () => {
    const client = createFakeClient();
    const { enqueueFalAiOutboxEvent } = createHarness();

    await expect(
      enqueueFalAiOutboxEvent({
        aggregateType: "ai_generation_job",
        client,
        eventType: "ai.generation.updated",
        payload: { apiKey: "super-secret-key" },
        tenantExternalKey,
        tenantUuid
      })
    ).rejects.toThrow();
  });

  it("never includes the connection string in a thrown error message", async () => {
    const client = createFakeClient({ jobByExternalRequestRow: null });
    const { processFalAiWebhookInPostgres } = createHarness();
    const secretConnectionString = "postgres://user:super-secret-password@host/db";

    try {
      await processFalAiWebhookInPostgres(
        baseProcessInput({
          connectionString: secretConnectionString,
          createPostgresClient: () => client
        })
      );
      throw new Error("expected processFalAiWebhookInPostgres to reject");
    } catch (error) {
      expect(String((error as Error).message)).not.toContain("super-secret-password");
    }
  });

  it("resolves the tenant UUID via the injected tenantExternalKeyToUuid dependency", async () => {
    const client = createFakeClient();
    const tenantExternalKeyToUuid = vi.fn(async () => tenantUuid);
    const { processFalAiWebhookInPostgres } = createHarness({ tenantExternalKeyToUuid });

    await processFalAiWebhookInPostgres(baseProcessInput({ createPostgresClient: () => client }));

    expect(tenantExternalKeyToUuid).toHaveBeenCalledWith("enterprise_tenant", tenantExternalKey);
  });

  it("builds the write model purely from injected dependencies with no external module state", () => {
    const dependencies: FalWebhookWriteModelDependencies = {
      createAuthorizationError: (status, code) => new TestAuthorizationError(status, code),
      enqueueOutboxEvent: vi.fn(),
      enforceRateLimit: vi.fn(),
      jobReadModelSql,
      serviceName: "isolated-test-service",
      tenantExternalKeyToUuid: vi.fn()
    };

    expect(() => createFalWebhookPostgresWriteModel(dependencies)).not.toThrow();
  });
});
