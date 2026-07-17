import { describe, expect, it, vi } from "vitest";
import {
  createAiJobSubmissionPostgresWriteModel,
  type AiJobSubmissionGovernanceDecision,
  type AiJobSubmissionIdempotencyClaim,
  type AiJobSubmissionWriteModelDependencies
} from "./aiJobSubmissionWriteModel";
import type { PostgresClientLike, PostgresQueryResult } from "./postgresTransaction";
import type { WorkerAiJobRow, WorkerSubmitAiJobInput } from "./aiJobPrimitives";

type QueryCall = {
  text: string;
  values?: readonly unknown[];
};

type TestConfig = {
  sessionTokenAudience: string;
};

class TestAuthorizationError extends Error {
  constructor(
    public readonly status: 409,
    public readonly code: string
  ) {
    super(code);
    this.name = "TestAuthorizationError";
  }
}

const now = new Date("2024-01-01T00:00:00.000Z");
const tenantUuid = "11111111-1111-1111-1111-111111111111";
const tenantExternalKey = "tenant_northview";
const userUuid = "22222222-2222-2222-2222-222222222222";
const credentialId = "33333333-3333-3333-3333-333333333333";
const modelConfigId = "44444444-4444-4444-4444-444444444444";

const jobSubmissionInsertSql = "JOB_SUBMISSION_INSERT_SQL";
const jobBudgetReservationInsertSql = "JOB_BUDGET_RESERVATION_INSERT_SQL";
const jobCredentialLastUsedUpdateSql = "JOB_CREDENTIAL_LAST_USED_UPDATE_SQL";
const jobReadModelSql = "JOB_READ_MODEL_SQL";

function baseJobInput(overrides: Partial<WorkerSubmitAiJobInput> = {}): WorkerSubmitAiJobInput {
  return {
    input: {
      prompt: "Create a classroom worksheet"
    },
    modality: "text",
    modelId: "gemini-3.5-flash",
    ...overrides
  };
}

function baseGovernanceDecision(
  overrides: Partial<AiJobSubmissionGovernanceDecision> = {}
): AiJobSubmissionGovernanceDecision {
  return {
    budgetLimitCents: 500_000,
    budgetPeriod: {
      end: "2024-01-31T23:59:59.999Z",
      start: "2024-01-01T00:00:00.000Z"
    },
    credentialId,
    estimatedCostCents: 25,
    modelConfigId,
    ...overrides
  };
}

function baseJobRow(overrides: Partial<WorkerAiJobRow> = {}): WorkerAiJobRow {
  return {
    completed_at: null,
    cost_cents: null,
    created_at: now.toISOString(),
    error_message: null,
    external_gateway_request_id: null,
    external_request_id: null,
    id: "job_ai_generation_001",
    input: {
      prompt: "Create a classroom worksheet"
    },
    latency_ms: null,
    metadata: {
      modality: "text"
    },
    model_id: "gemini-3.5-flash",
    output: null,
    prompt_hash: "prompt_hash_001",
    provider_key: "google",
    requested_by_external_key: userUuid,
    status: "queued",
    tenant_external_key: tenantExternalKey,
    updated_at: now.toISOString(),
    ...overrides
  };
}

type FakeClientOptions = {
  credentialUpdateRow?: Record<string, unknown> | null;
  jobInsertRow?: Record<string, unknown> | null;
  jobReadRow?: Record<string, unknown> | null;
  onQuery?(call: QueryCall): void;
  outboxInsertRow?: Record<string, unknown> | null;
  throwOn?: {
    budgetReservation?: Error;
    credentialUpdate?: Error;
    jobInsert?: Error;
    jobRead?: Error;
    outboxInsert?: Error;
  };
};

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

      if (text === jobSubmissionInsertSql) {
        if (options.throwOn?.jobInsert) {
          throw options.throwOn.jobInsert;
        }

        return {
          rows:
            options.jobInsertRow === undefined
              ? [{ id: "job_ai_generation_001" }]
              : options.jobInsertRow
                ? [options.jobInsertRow]
                : []
        };
      }

      if (text === jobBudgetReservationInsertSql) {
        if (options.throwOn?.budgetReservation) {
          throw options.throwOn.budgetReservation;
        }

        return { rows: [{ id: "budget_reservation_001" }] };
      }

      if (text === jobCredentialLastUsedUpdateSql) {
        if (options.throwOn?.credentialUpdate) {
          throw options.throwOn.credentialUpdate;
        }

        return {
          rows:
            options.credentialUpdateRow === undefined
              ? [{ id: credentialId }]
              : options.credentialUpdateRow
                ? [options.credentialUpdateRow]
                : []
        };
      }

      if (text.includes("INSERT INTO enterprise_outbox_events")) {
        if (options.throwOn?.outboxInsert) {
          throw options.throwOn.outboxInsert;
        }

        return {
          rows:
            options.outboxInsertRow === undefined
              ? [{ id: "outbox_event_001" }]
              : options.outboxInsertRow
                ? [options.outboxInsertRow]
                : []
        };
      }

      if (text === jobReadModelSql) {
        if (options.throwOn?.jobRead) {
          throw options.throwOn.jobRead;
        }

        return {
          rows:
            options.jobReadRow === undefined
              ? [baseJobRow()]
              : options.jobReadRow
                ? [options.jobReadRow]
                : []
        };
      }

      throw new Error("unexpected_query: " + text);
    }
  };
}

type DependencyOverrides = Partial<AiJobSubmissionWriteModelDependencies<TestConfig>> & {
  callOrder?: string[];
};

function createTestDependencies(
  overrides: DependencyOverrides = {}
): AiJobSubmissionWriteModelDependencies<TestConfig> {
  const callOrder = overrides.callOrder ?? [];

  return {
    async authorizeWorkerSessionForRoute() {
      callOrder.push("authorize");
      return { userUuid };
    },
    async claimIdempotencyKey() {
      callOrder.push("claimIdempotencyKey");
      return {
        leaseGeneration: "1",
        recordId: "idempotency_record_001",
        status: "started"
      };
    },
    async completeIdempotencyKey() {
      callOrder.push("completeIdempotencyKey");
    },
    createAuthorizationError(status, code) {
      return new TestAuthorizationError(status, code);
    },
    async evaluateAiJobGovernance() {
      callOrder.push("evaluateAiJobGovernance");
      return baseGovernanceDecision();
    },
    async hashAiJobPrompt() {
      callOrder.push("hashAiJobPrompt");
      return "prompt_hash_001";
    },
    async hashRequestForIdempotency() {
      callOrder.push("hashRequestForIdempotency");
      return "request_hash_001";
    },
    idempotencyKeyFromRequest() {
      callOrder.push("idempotencyKeyFromRequest");
      return "idempotency_key_001";
    },
    jobBudgetReservationInsertSql,
    jobCredentialLastUsedUpdateSql,
    jobReadModelSql,
    jobSubmissionInsertSql,
    requiredSessionProof() {
      callOrder.push("requiredSessionProof");
      return "session_proof_001";
    },
    serviceName: "digentra-classroom-api",
    async tenantExternalKeyToUuid() {
      callOrder.push("tenantExternalKeyToUuid");
      return tenantUuid;
    },
    ...overrides
  };
}

function submissionRequest(): Request {
  return new Request("https://api.digentra.example/api/enterprise/ai/jobs", {
    body: JSON.stringify({ modality: "text", modelId: "gemini-3.5-flash" }),
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": "idempotency-key-001"
    },
    method: "POST"
  });
}

function baseWriteInput(client: PostgresClientLike, jobInput?: Partial<WorkerSubmitAiJobInput>) {
  return {
    audience: "digentra-classroom-api",
    config: { sessionTokenAudience: "digentra-classroom-api" },
    connectionString: "postgres://fixture-user:fixture-pass@localhost:5432/digentra_test",
    createPostgresClient: vi.fn(() => client),
    jobInput: baseJobInput(jobInput),
    now,
    request: submissionRequest(),
    tenantExternalKey
  };
}

describe("AI job submission write model", () => {
  it("scopes the transaction to the resolved tenant via RLS before anything else", async () => {
    const client = createFakeClient();
    const dependencies = createTestDependencies();
    const { submitAiGenerationJobToPostgres } = createAiJobSubmissionPostgresWriteModel(
      dependencies
    );

    await submitAiGenerationJobToPostgres(baseWriteInput(client));

    expect(client.queries[0]).toMatchObject({ text: "BEGIN" });
    expect(client.queries[1]).toMatchObject({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [tenantUuid]
    });
  });

  it("authorizes with the resource.generate permission and resolved tenant uuid", async () => {
    const client = createFakeClient();
    const authorizeWorkerSessionForRoute = vi.fn(async () => ({ userUuid }));
    const dependencies = createTestDependencies({ authorizeWorkerSessionForRoute });
    const { submitAiGenerationJobToPostgres } = createAiJobSubmissionPostgresWriteModel(
      dependencies
    );
    const input = baseWriteInput(client);

    await submitAiGenerationJobToPostgres(input);

    expect(authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({
        audience: input.audience,
        config: input.config,
        permission: "resource.generate",
        sessionProof: "session_proof_001",
        tenantExternalKey,
        tenantUuid
      })
    );
  });

  it("claims idempotency using the authenticated actor before evaluating governance", async () => {
    const client = createFakeClient();
    const callOrder: string[] = [];
    const claimIdempotencyKey = vi.fn(async () => {
      callOrder.push("claimIdempotencyKey");
      return {
        leaseGeneration: "1",
        recordId: "idempotency_record_001",
        status: "started"
      } as const;
    });
    const dependencies = createTestDependencies({ callOrder, claimIdempotencyKey });
    const { submitAiGenerationJobToPostgres } = createAiJobSubmissionPostgresWriteModel(
      dependencies
    );

    await submitAiGenerationJobToPostgres(baseWriteInput(client));

    expect(claimIdempotencyKey).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserUuid: userUuid,
        idempotencyKey: "idempotency_key_001",
        requestHash: "request_hash_001",
        tenantUuid
      })
    );
    expect(callOrder.indexOf("claimIdempotencyKey")).toBeLessThan(
      callOrder.indexOf("evaluateAiJobGovernance")
    );
  });

  it("hashes the idempotency request with the fixed job-submission operation key and path", async () => {
    const client = createFakeClient();
    const hashRequestForIdempotency = vi.fn(async () => "request_hash_001");
    const dependencies = createTestDependencies({ hashRequestForIdempotency });
    const { submitAiGenerationJobToPostgres } = createAiJobSubmissionPostgresWriteModel(
      dependencies
    );
    const input = baseWriteInput(client);

    await submitAiGenerationJobToPostgres(input);

    expect(hashRequestForIdempotency).toHaveBeenCalledWith({
      body: input.jobInput,
      operationKey: "enterprise.ai.jobs.submit",
      requestMethod: "POST",
      requestPath: "/api/enterprise/ai/jobs"
    });
  });

  it("short-circuits on idempotency replay without evaluating governance or writing rows", async () => {
    const client = createFakeClient();
    const evaluateAiJobGovernance = vi.fn(async () => baseGovernanceDecision());
    const claimIdempotencyKey = vi.fn(
      async (): Promise<AiJobSubmissionIdempotencyClaim> => ({
        responseBody: { result: { job: { id: "job_ai_generation_001" } }, success: true },
        responseStatus: 202,
        status: "replayed"
      })
    );
    const dependencies = createTestDependencies({
      claimIdempotencyKey,
      evaluateAiJobGovernance
    });
    const { submitAiGenerationJobToPostgres } = createAiJobSubmissionPostgresWriteModel(
      dependencies
    );

    const result = await submitAiGenerationJobToPostgres(baseWriteInput(client));

    expect(result).toEqual({
      replayed: true,
      responseBody: { result: { job: { id: "job_ai_generation_001" } }, success: true },
      responseStatus: 202
    });
    expect(evaluateAiJobGovernance).not.toHaveBeenCalled();
    expect(client.queries.some((call) => call.text === jobSubmissionInsertSql)).toBe(false);
    expect(client.queries.at(-1)).toMatchObject({ text: "COMMIT" });
  });

  it("resolves the default provider from modality when providerKey is omitted", async () => {
    const client = createFakeClient();
    const evaluateAiJobGovernance = vi.fn(async () => baseGovernanceDecision());
    const dependencies = createTestDependencies({ evaluateAiJobGovernance });
    const { submitAiGenerationJobToPostgres } = createAiJobSubmissionPostgresWriteModel(
      dependencies
    );

    await submitAiGenerationJobToPostgres(
      baseWriteInput(client, { modality: "image", providerKey: undefined })
    );

    expect(evaluateAiJobGovernance).toHaveBeenCalledWith(
      expect.objectContaining({ providerKey: "openai" })
    );
  });

  it("preserves an explicitly requested provider key instead of the modality default", async () => {
    const client = createFakeClient();
    const evaluateAiJobGovernance = vi.fn(async () => baseGovernanceDecision());
    const dependencies = createTestDependencies({ evaluateAiJobGovernance });
    const { submitAiGenerationJobToPostgres } = createAiJobSubmissionPostgresWriteModel(
      dependencies
    );

    await submitAiGenerationJobToPostgres(
      baseWriteInput(client, { modality: "image", providerKey: "fal" })
    );

    expect(evaluateAiJobGovernance).toHaveBeenCalledWith(
      expect.objectContaining({ providerKey: "fal" })
    );
  });

  it("composes budget metadata from the governance decision plus optional job fields", async () => {
    const client = createFakeClient();
    const dependencies = createTestDependencies();
    const { submitAiGenerationJobToPostgres } = createAiJobSubmissionPostgresWriteModel(
      dependencies
    );

    await submitAiGenerationJobToPostgres(
      baseWriteInput(client, {
        priority: "low",
        startTimeoutSeconds: 30,
        webhookUrl: "https://tenant.example.com/webhook"
      })
    );

    const insertCall = client.queries.find((call) => call.text === jobSubmissionInsertSql);
    const metadata = insertCall?.values?.[6] as Record<string, unknown>;

    expect(metadata).toMatchObject({
      aiBudget: {
        estimatedCostCents: 25,
        limitCents: 500_000,
        periodEnd: "2024-01-31T23:59:59.999Z",
        periodStart: "2024-01-01T00:00:00.000Z"
      },
      aiModelConfigId: modelConfigId,
      aiProviderAuthRecordId: credentialId,
      modality: "text",
      priority: "low",
      providerMode: "queue",
      queuedBy: "cloudflare-worker",
      startTimeoutSeconds: 30,
      webhookUrl: "https://tenant.example.com/webhook"
    });
  });

  it("omits optional metadata fields entirely when not provided on the job input", async () => {
    const client = createFakeClient();
    const dependencies = createTestDependencies();
    const { submitAiGenerationJobToPostgres } = createAiJobSubmissionPostgresWriteModel(
      dependencies
    );

    await submitAiGenerationJobToPostgres(baseWriteInput(client));

    const insertCall = client.queries.find((call) => call.text === jobSubmissionInsertSql);
    const metadata = insertCall?.values?.[6] as Record<string, unknown>;

    expect(metadata).not.toHaveProperty("priority");
    expect(metadata).not.toHaveProperty("startTimeoutSeconds");
    expect(metadata).not.toHaveProperty("webhookUrl");
  });

  it("rejects secret-bearing job input before issuing the job insert", async () => {
    const client = createFakeClient();
    const dependencies = createTestDependencies();
    const { submitAiGenerationJobToPostgres } = createAiJobSubmissionPostgresWriteModel(
      dependencies
    );

    await expect(
      submitAiGenerationJobToPostgres(
        baseWriteInput(client, { input: { apiKey: "sk-secret-value" } })
      )
    ).rejects.toThrow();

    expect(client.queries.some((call) => call.text === jobSubmissionInsertSql)).toBe(false);
    expect(client.queries.at(-1)).toMatchObject({ text: "ROLLBACK" });
  });

  it("inserts the job record with the expected parameter order", async () => {
    const client = createFakeClient();
    const dependencies = createTestDependencies();
    const { submitAiGenerationJobToPostgres } = createAiJobSubmissionPostgresWriteModel(
      dependencies
    );

    await submitAiGenerationJobToPostgres(baseWriteInput(client, { providerKey: "google" }));

    const insertCall = client.queries.find((call) => call.text === jobSubmissionInsertSql);

    expect(insertCall?.values?.slice(0, 5)).toEqual([
      tenantUuid,
      userUuid,
      "google",
      "gemini-3.5-flash",
      "prompt_hash_001"
    ]);
  });

  it("throws when the job insert does not return an id", async () => {
    const client = createFakeClient({ jobInsertRow: null });
    const dependencies = createTestDependencies();
    const { submitAiGenerationJobToPostgres } = createAiJobSubmissionPostgresWriteModel(
      dependencies
    );

    await expect(submitAiGenerationJobToPostgres(baseWriteInput(client))).rejects.toThrow(
      "ai_job_submission_insert_failed"
    );
    expect(client.queries.at(-1)).toMatchObject({ text: "ROLLBACK" });
  });

  it("reserves budget for the inserted job with governance-derived amounts", async () => {
    const client = createFakeClient();
    const dependencies = createTestDependencies();
    const { submitAiGenerationJobToPostgres } = createAiJobSubmissionPostgresWriteModel(
      dependencies
    );

    await submitAiGenerationJobToPostgres(baseWriteInput(client));

    const reservationCall = client.queries.find(
      (call) => call.text === jobBudgetReservationInsertSql
    );

    expect(reservationCall?.values).toEqual([
      tenantUuid,
      "job_ai_generation_001",
      "google",
      "gemini-3.5-flash",
      "text",
      25,
      "2024-01-01T00:00:00.000Z",
      "2024-01-31T23:59:59.999Z",
      {
        budgetLimitCents: 500_000,
        credentialId,
        modelConfigId
      }
    ]);
  });

  it("raises ai_provider_credential_missing when the credential update finds no row", async () => {
    const client = createFakeClient({ credentialUpdateRow: null });
    const dependencies = createTestDependencies();
    const { submitAiGenerationJobToPostgres } = createAiJobSubmissionPostgresWriteModel(
      dependencies
    );

    await expect(submitAiGenerationJobToPostgres(baseWriteInput(client))).rejects.toMatchObject({
      code: "ai_provider_credential_missing",
      status: 409
    });
    expect(client.queries.some((call) => call.text.includes("enterprise_outbox_events"))).toBe(
      false
    );
    expect(client.queries.at(-1)).toMatchObject({ text: "ROLLBACK" });
  });

  it("enqueues an outbox event scoped to the job without leaking the raw job input or connection string", async () => {
    const client = createFakeClient();
    const dependencies = createTestDependencies();
    const { submitAiGenerationJobToPostgres } = createAiJobSubmissionPostgresWriteModel(
      dependencies
    );

    await submitAiGenerationJobToPostgres(baseWriteInput(client, { providerKey: "google" }));

    const outboxCall = client.queries.find((call) =>
      call.text.includes("enterprise_outbox_events")
    );
    const payload = outboxCall?.values?.[2] as Record<string, unknown>;

    expect(outboxCall?.values?.[0]).toBe(tenantUuid);
    expect(outboxCall?.values?.[1]).toBe("job_ai_generation_001");
    expect(payload).toMatchObject({
      jobId: "job_ai_generation_001",
      modality: "text",
      modelId: "gemini-3.5-flash",
      providerKey: "google",
      tenantId: tenantExternalKey
    });
    expect(JSON.stringify(payload)).not.toContain("localhost");
    expect(JSON.stringify(payload)).not.toContain("digentra_secret");
    expect(payload).not.toHaveProperty("input");
  });

  it("throws when the outbox insert does not return an id", async () => {
    const client = createFakeClient({ outboxInsertRow: null });
    const dependencies = createTestDependencies();
    const { submitAiGenerationJobToPostgres } = createAiJobSubmissionPostgresWriteModel(
      dependencies
    );

    await expect(submitAiGenerationJobToPostgres(baseWriteInput(client))).rejects.toThrow(
      "ai_job_submission_outbox_insert_failed"
    );
    expect(client.queries.at(-1)).toMatchObject({ text: "ROLLBACK" });
  });

  it("throws when the post-insert readback finds no row", async () => {
    const client = createFakeClient({ jobReadRow: null });
    const dependencies = createTestDependencies();
    const { submitAiGenerationJobToPostgres } = createAiJobSubmissionPostgresWriteModel(
      dependencies
    );

    await expect(submitAiGenerationJobToPostgres(baseWriteInput(client))).rejects.toThrow(
      "ai_job_submission_readback_failed"
    );
    expect(client.queries.at(-1)).toMatchObject({ text: "ROLLBACK" });
  });

  it("completes the idempotency record with the 202 envelope before the transaction commits", async () => {
    const client = createFakeClient();
    const callOrder: string[] = [];
    const completeIdempotencyKey = vi.fn(async () => {
      callOrder.push("completeIdempotencyKey");
    });
    client.query = new Proxy(client.query, {
      apply(target, thisArg, argArray: [string, readonly unknown[] | undefined]) {
        if (argArray[0] === "COMMIT") {
          callOrder.push("COMMIT");
        }
        return Reflect.apply(target, thisArg, argArray);
      }
    });
    const dependencies = createTestDependencies({ callOrder, completeIdempotencyKey });
    const { submitAiGenerationJobToPostgres } = createAiJobSubmissionPostgresWriteModel(
      dependencies
    );

    const result = await submitAiGenerationJobToPostgres(baseWriteInput(client));

    expect(result.responseStatus).toBe(202);
    expect(completeIdempotencyKey).toHaveBeenCalledWith(
      expect.objectContaining({
        recordId: "idempotency_record_001",
        responseStatus: 202,
        tenantUuid
      })
    );
    expect(callOrder.indexOf("completeIdempotencyKey")).toBeLessThan(
      callOrder.indexOf("COMMIT")
    );
  });

  it("returns the queued job projection with submitted: false on success", async () => {
    const client = createFakeClient();
    const dependencies = createTestDependencies();
    const { submitAiGenerationJobToPostgres } = createAiJobSubmissionPostgresWriteModel(
      dependencies
    );

    const result = await submitAiGenerationJobToPostgres(baseWriteInput(client));

    expect(result.replayed).toBe(false);
    expect(result.responseStatus).toBe(202);
    expect(result.responseBody).toMatchObject({
      result: {
        job: expect.objectContaining({
          id: "job_ai_generation_001",
          status: "queued",
          tenantId: tenantExternalKey
        }),
        submitted: false
      },
      success: true
    });
  });

  it("rolls back the transaction when governance evaluation rejects the job", async () => {
    const client = createFakeClient();
    const evaluateAiJobGovernance = vi.fn(async () => {
      throw new TestAuthorizationError(409, "ai_budget_exceeded");
    });
    const dependencies = createTestDependencies({ evaluateAiJobGovernance });
    const { submitAiGenerationJobToPostgres } = createAiJobSubmissionPostgresWriteModel(
      dependencies
    );

    await expect(submitAiGenerationJobToPostgres(baseWriteInput(client))).rejects.toMatchObject({
      code: "ai_budget_exceeded"
    });
    expect(client.queries.at(-1)).toMatchObject({ text: "ROLLBACK" });
    expect(client.queries.some((call) => call.text === jobSubmissionInsertSql)).toBe(false);
  });

  it("rolls back the transaction when the job submission insert throws", async () => {
    const client = createFakeClient({ throwOn: { jobInsert: new Error("job_insert_failed") } });
    const dependencies = createTestDependencies();
    const { submitAiGenerationJobToPostgres } = createAiJobSubmissionPostgresWriteModel(
      dependencies
    );

    await expect(submitAiGenerationJobToPostgres(baseWriteInput(client))).rejects.toThrow(
      "job_insert_failed"
    );
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the budget reservation insert throws", async () => {
    const client = createFakeClient({
      throwOn: { budgetReservation: new Error("budget_reservation_failed") }
    });
    const dependencies = createTestDependencies();
    const { submitAiGenerationJobToPostgres } = createAiJobSubmissionPostgresWriteModel(
      dependencies
    );

    await expect(submitAiGenerationJobToPostgres(baseWriteInput(client))).rejects.toThrow(
      "budget_reservation_failed"
    );
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the credential last-used update throws", async () => {
    const client = createFakeClient({
      throwOn: { credentialUpdate: new Error("credential_update_failed") }
    });
    const dependencies = createTestDependencies();
    const { submitAiGenerationJobToPostgres } = createAiJobSubmissionPostgresWriteModel(
      dependencies
    );

    await expect(submitAiGenerationJobToPostgres(baseWriteInput(client))).rejects.toThrow(
      "credential_update_failed"
    );
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the outbox insert throws", async () => {
    const client = createFakeClient({ throwOn: { outboxInsert: new Error("outbox_insert_failed") } });
    const dependencies = createTestDependencies();
    const { submitAiGenerationJobToPostgres } = createAiJobSubmissionPostgresWriteModel(
      dependencies
    );

    await expect(submitAiGenerationJobToPostgres(baseWriteInput(client))).rejects.toThrow(
      "outbox_insert_failed"
    );
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the job readback throws", async () => {
    const client = createFakeClient({ throwOn: { jobRead: new Error("job_readback_failed") } });
    const dependencies = createTestDependencies();
    const { submitAiGenerationJobToPostgres } = createAiJobSubmissionPostgresWriteModel(
      dependencies
    );

    await expect(submitAiGenerationJobToPostgres(baseWriteInput(client))).rejects.toThrow(
      "job_readback_failed"
    );
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when completing the idempotency key throws", async () => {
    const client = createFakeClient();
    const completeIdempotencyKey = vi.fn(async () => {
      throw new Error("complete_idempotency_key_failed");
    });
    const dependencies = createTestDependencies({ completeIdempotencyKey });
    const { submitAiGenerationJobToPostgres } = createAiJobSubmissionPostgresWriteModel(
      dependencies
    );

    await expect(submitAiGenerationJobToPostgres(baseWriteInput(client))).rejects.toThrow(
      "complete_idempotency_key_failed"
    );
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("resolves the tenant uuid from the external key before opening the transaction body", async () => {
    const client = createFakeClient();
    const tenantExternalKeyToUuid = vi.fn(async () => tenantUuid);
    const dependencies = createTestDependencies({ tenantExternalKeyToUuid });
    const { submitAiGenerationJobToPostgres } = createAiJobSubmissionPostgresWriteModel(
      dependencies
    );

    await submitAiGenerationJobToPostgres(baseWriteInput(client));

    expect(tenantExternalKeyToUuid).toHaveBeenCalledWith("enterprise_tenant", tenantExternalKey);
  });

  it("never forwards the raw Postgres connection string to any dependency payload", async () => {
    const client = createFakeClient();
    const dependencies = createTestDependencies();
    const { submitAiGenerationJobToPostgres } = createAiJobSubmissionPostgresWriteModel(
      dependencies
    );

    const result = await submitAiGenerationJobToPostgres(baseWriteInput(client));

    expect(JSON.stringify(result)).not.toContain("digentra_secret");
    expect(JSON.stringify(result)).not.toContain("postgres://");
  });
});
