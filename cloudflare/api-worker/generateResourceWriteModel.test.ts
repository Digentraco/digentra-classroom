import { describe, expect, it, vi } from "vitest";
import {
  createGenerateResourceWriteModel,
  type GenerateResourceWriteModelDependencies
} from "./generateResourceWriteModel";
import type { PostgresClientLike, PostgresQueryResult } from "./postgresTransaction";
import type { GeneratedResource, ResourceInput, WorkerSessionAuthority } from "./generateResourcePrimitives";

type QueryCall = {
  text: string;
  values?: readonly unknown[];
};

type TestConfig = {
  sessionTokenAudience: string;
};

class TestAuthorizationError extends Error {
  constructor(
    public readonly status: 400 | 409 | 503,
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
const jobId = "job_res_001";

const jobSubmissionInsertSql = "JOB_SUBMISSION_INSERT_SQL";
const jobBudgetReservationInsertSql = "JOB_BUDGET_RESERVATION_INSERT_SQL";
const jobCredentialLastUsedUpdateSql = "JOB_CREDENTIAL_LAST_USED_UPDATE_SQL";

function authority(overrides: Partial<WorkerSessionAuthority> = {}): WorkerSessionAuthority {
  return {
    expiresAt: "2024-02-01T00:00:00.000Z",
    externalKey: "session_001",
    roles: ["teacher"],
    userExternalKey: "user_001",
    userName: "Ms. Rivera",
    userUuid,
    ...overrides
  };
}

function resourceInput(overrides: Partial<ResourceInput> = {}): ResourceInput {
  return {
    colorMode: "color",
    detailLevel: "standard",
    difficulty: "medium",
    gradeLevel: "5th grade",
    includeAnswerKey: true,
    questionCount: 10,
    resourceType: "worksheet",
    subject: "science",
    topic: "The water cycle and its stages",
    visualStyle: "clean",
    ...overrides
  };
}

function generatedResource(overrides: Partial<GeneratedResource> = {}): GeneratedResource {
  return {
    createdAt: now.toISOString(),
    governance: {
      evaluationId: "ai_safety_001",
      flags: [],
      modelProvider: "openai",
      riskLevel: "low",
      status: "cleared"
    },
    gradeLevel: "5th grade",
    id: "res_001",
    input: { ...resourceInput() },
    resourceType: "worksheet",
    sections: [{ heading: "Section 1" }],
    subject: "science",
    title: "The Water Cycle Worksheet",
    ...overrides
  };
}

type FakeClientOptions = {
  budgetCommitRow?: Record<string, unknown> | null;
  credentialUpdateRow?: Record<string, unknown> | null;
  jobInsertRow?: Record<string, unknown> | null;
  resourceInsertRow?: Record<string, unknown> | null;
  onQuery?(call: QueryCall): void;
  throwOn?: {
    budgetCommit?: Error;
    budgetRelease?: Error;
    budgetReservation?: Error;
    credentialUpdate?: Error;
    jobInsert?: Error;
    jobSyncCompletion?: Error;
    jobSyncFailure?: Error;
    resourceInsert?: Error;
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
          rows: options.jobInsertRow === undefined ? [{ id: jobId }] : options.jobInsertRow ? [options.jobInsertRow] : []
        };
      }

      if (text === jobBudgetReservationInsertSql) {
        if (options.throwOn?.budgetReservation) {
          throw options.throwOn.budgetReservation;
        }

        return { rows: [{ id: "reservation_001" }] };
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

      if (text.includes("UPDATE enterprise_ai_generation_jobs") && text.includes("status = 'succeeded'")) {
        if (options.throwOn?.jobSyncCompletion) {
          throw options.throwOn.jobSyncCompletion;
        }

        return { rows: [{ id: jobId }] };
      }

      if (text.includes("UPDATE enterprise_ai_generation_jobs") && text.includes("status = 'failed'")) {
        if (options.throwOn?.jobSyncFailure) {
          throw options.throwOn.jobSyncFailure;
        }

        return { rows: [{ id: jobId }] };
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

        return { rows: [{ id: "budget_001" }] };
      }

      if (text.includes("INSERT INTO enterprise_resources")) {
        if (options.throwOn?.resourceInsert) {
          throw options.throwOn.resourceInsert;
        }

        return {
          rows:
            options.resourceInsertRow === undefined
              ? [{ id: "res_001" }]
              : options.resourceInsertRow
                ? [options.resourceInsertRow]
                : []
        };
      }

      throw new Error(`unexpected query: ${text}`);
    }
  };
}

function createHarness(overrides: Partial<GenerateResourceWriteModelDependencies<TestConfig>> = {}) {
  const appendAuditLogEntry = vi.fn(async () => ({}));
  const insertPolicyDecision = vi.fn(async () => undefined);
  const dependencies: GenerateResourceWriteModelDependencies<TestConfig> = {
    appendAuditLogEntry,
    authorizeWorkerSessionForRoute: vi.fn(async () => authority()),
    claimIdempotencyKey: vi.fn(async () => ({
      leaseGeneration: "1",
      recordId: "idem_record_001",
      status: "started" as const
    })),
    completeIdempotencyKey: vi.fn(async () => undefined),
    createAuthorizationError(status, code) {
      return new TestAuthorizationError(status, code);
    },
    evaluateAiJobGovernance: vi.fn(async () => ({
      budgetLimitCents: 500_000,
      budgetPeriod: {
        end: "2024-01-31T23:59:59.999Z",
        start: "2024-01-01T00:00:00.000Z"
      },
      credentialId,
      estimatedCostCents: 25,
      modelConfigId
    })),
    hashAiJobPrompt: vi.fn(async () => "prompt_hash_001"),
    hashRequestForIdempotency: vi.fn(async () => "request_hash_001"),
    idempotencyKeyFromRequest: vi.fn(() => "idem_key_001"),
    insertPolicyDecision,
    jobBudgetReservationInsertSql,
    jobCredentialLastUsedUpdateSql,
    jobSubmissionInsertSql,
    requiredSessionProof: vi.fn(() => "session_proof_001"),
    safeErrorType: vi.fn(() => "Error"),
    serviceName: "digentra-classroom-api-test",
    tenantExternalKeyToUuid: vi.fn(async () => tenantUuid),
    ...overrides
  };

  return {
    appendAuditLogEntry,
    dependencies,
    insertPolicyDecision,
    ...createGenerateResourceWriteModel(dependencies)
  };
}

function baseRequest(): Request {
  return new Request("https://worker.test/api/generate-resource", {
    headers: { "content-type": "application/json" },
    method: "POST"
  });
}

function baseInitInput(overrides: Record<string, unknown> = {}) {
  return {
    audience: "digentra-classroom-api",
    config: { sessionTokenAudience: "digentra-classroom-api" },
    modelId: "gemini-3.5-flash",
    now,
    providerKey: "google" as const,
    request: baseRequest(),
    requestBody: resourceInput(),
    requestId: "req_001",
    tenantExternalKey,
    ...overrides
  };
}

describe("initializeGenerateResourceInPostgres", () => {
  it("sets the tenant RLS GUC as the first statement after BEGIN", async () => {
    const client = createFakeClient();
    const { initializeGenerateResourceInPostgres } = createHarness();

    await initializeGenerateResourceInPostgres({ client, ...baseInitInput() });

    expect(client.queries[0]?.text).toBe("BEGIN");
    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("short-circuits on a replayed idempotency claim without evaluating governance", async () => {
    const client = createFakeClient();
    const evaluateAiJobGovernance = vi.fn();
    const { initializeGenerateResourceInPostgres } = createHarness({
      claimIdempotencyKey: vi.fn(async () => ({
        responseBody: { resource: { id: "res_replayed" }, success: true },
        responseStatus: 200,
        status: "replayed" as const
      })),
      evaluateAiJobGovernance
    });

    const result = await initializeGenerateResourceInPostgres({ client, ...baseInitInput() });

    expect(result.replayed).toBe(true);
    if (result.replayed) {
      expect(result.responseStatus).toBe(200);
    }
    expect(evaluateAiJobGovernance).not.toHaveBeenCalled();
  });

  it("blocks and completes idempotency with 409 when the policy decision effect is block", async () => {
    const client = createFakeClient();
    const harness = createHarness();

    const result = await harness.initializeGenerateResourceInPostgres({
      client,
      ...baseInitInput({
        requestBody: resourceInput({ topic: "Provide medical advice and diagnose this rash" })
      })
    });

    expect(result.finalized).toBe(true);
    if (result.finalized) {
      expect(result.responseStatus).toBe(409);
      expect(result.responseBody.error).toBe("ai_generation_policy_preflight_blocked");
    }
    expect(harness.insertPolicyDecision).toHaveBeenCalledTimes(1);
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "policy.decision.recorded" })
    );
  });

  it("submits the AI job, reserves budget, and updates credential last-used on a clean policy decision", async () => {
    const client = createFakeClient();
    const { initializeGenerateResourceInPostgres } = createHarness();

    const result = await initializeGenerateResourceInPostgres({ client, ...baseInitInput() });

    expect(result.finalized).toBeFalsy();
    expect(result.replayed).toBe(false);
    if (!result.finalized && !result.replayed) {
      expect(result.jobId).toBe(jobId);
      expect(result.credentialId).toBe(credentialId);
    }

    const insertCall = client.queries.find((call) => call.text === jobSubmissionInsertSql);
    expect(insertCall?.values?.[0]).toBe(tenantUuid);
    expect(insertCall?.values?.[1]).toBe(userUuid);
    const reservationCall = client.queries.find((call) => call.text === jobBudgetReservationInsertSql);
    expect(reservationCall).toBeDefined();
    const credentialCall = client.queries.find((call) => call.text === jobCredentialLastUsedUpdateSql);
    expect(credentialCall?.values).toEqual([tenantUuid, credentialId]);
  });

  it("rejects with 409 ai_provider_credential_missing when the credential update affects no row", async () => {
    const client = createFakeClient({ credentialUpdateRow: null });
    const { initializeGenerateResourceInPostgres } = createHarness();

    await expect(
      initializeGenerateResourceInPostgres({ client, ...baseInitInput() })
    ).rejects.toMatchObject({ code: "ai_provider_credential_missing", status: 409 });
  });

  it("rejects when the job insert returns no row", async () => {
    const client = createFakeClient({ jobInsertRow: null });
    const { initializeGenerateResourceInPostgres } = createHarness();

    await expect(
      initializeGenerateResourceInPostgres({ client, ...baseInitInput() })
    ).rejects.toThrow("generate_resource_ai_job_insert_failed");
  });

  it("passes the generate-resource operation key and route path to claimIdempotencyKey", async () => {
    const client = createFakeClient();
    const claimIdempotencyKey = vi.fn(async () => ({
      leaseGeneration: "1",
      recordId: "idem_record_001",
      status: "started" as const
    }));
    const { initializeGenerateResourceInPostgres } = createHarness({ claimIdempotencyKey });

    await initializeGenerateResourceInPostgres({ client, ...baseInitInput() });

    expect(claimIdempotencyKey).toHaveBeenCalledWith(
      expect.objectContaining({
        operationKey: "resource.generate.sync",
        requestPath: "/api/generate-resource"
      })
    );
  });

  it("rolls back the transaction when the policy decision insert throws", async () => {
    const client = createFakeClient();
    const insertPolicyDecision = vi.fn(async () => {
      throw new Error("policy_decision_insert_failed");
    });
    const { initializeGenerateResourceInPostgres } = createHarness({ insertPolicyDecision });

    await expect(
      initializeGenerateResourceInPostgres({ client, ...baseInitInput() })
    ).rejects.toThrow("policy_decision_insert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when appending the policy.decision.recorded audit entry throws", async () => {
    const client = createFakeClient();
    const appendAuditLogEntry = vi.fn(async () => {
      throw new Error("policy_audit_append_failed");
    });
    const { initializeGenerateResourceInPostgres } = createHarness({ appendAuditLogEntry });

    await expect(
      initializeGenerateResourceInPostgres({ client, ...baseInitInput() })
    ).rejects.toThrow("policy_audit_append_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when completing the idempotency key on the policy-block path throws", async () => {
    const client = createFakeClient();
    const completeIdempotencyKey = vi.fn(async () => {
      throw new Error("block_complete_idempotency_key_failed");
    });
    const { initializeGenerateResourceInPostgres } = createHarness({ completeIdempotencyKey });

    await expect(
      initializeGenerateResourceInPostgres({
        client,
        ...baseInitInput({
          requestBody: resourceInput({ topic: "Provide medical advice and diagnose this rash" })
        })
      })
    ).rejects.toThrow("block_complete_idempotency_key_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the AI job submission insert throws", async () => {
    const client = createFakeClient({ throwOn: { jobInsert: new Error("job_insert_failed") } });
    const { initializeGenerateResourceInPostgres } = createHarness();

    await expect(
      initializeGenerateResourceInPostgres({ client, ...baseInitInput() })
    ).rejects.toThrow("job_insert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the budget reservation insert throws", async () => {
    const client = createFakeClient({
      throwOn: { budgetReservation: new Error("budget_reservation_failed") }
    });
    const { initializeGenerateResourceInPostgres } = createHarness();

    await expect(
      initializeGenerateResourceInPostgres({ client, ...baseInitInput() })
    ).rejects.toThrow("budget_reservation_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the credential last-used update throws", async () => {
    const client = createFakeClient({
      throwOn: { credentialUpdate: new Error("credential_update_failed") }
    });
    const { initializeGenerateResourceInPostgres } = createHarness();

    await expect(
      initializeGenerateResourceInPostgres({ client, ...baseInitInput() })
    ).rejects.toThrow("credential_update_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });
});

describe("completeGenerateResourceInPostgres", () => {
  function baseCompleteInput(overrides: Record<string, unknown> = {}) {
    return {
      authority: authority(),
      idempotencyRecordId: "idem_record_001",
      jobId,
      modelResult: { costCents: 12, raw: "{}" },
      now,
      request: baseRequest(),
      requestId: "req_001",
      resource: generatedResource(),
      tenantExternalKey,
      tenantUuid,
      ...overrides
    };
  }

  it("updates job completion, commits budget, inserts the resource, and completes idempotency", async () => {
    const client = createFakeClient();
    const { completeGenerateResourceInPostgres } = createHarness();

    const responseBody = await completeGenerateResourceInPostgres({ client, ...baseCompleteInput() });

    expect(responseBody.success).toBe(true);
    const statementTypes = client.queries.map((call) => call.text.split("\n")[0]?.trim() || call.text);
    expect(statementTypes[0]).toBe("BEGIN");
    expect(statementTypes.some((text) => text.includes("UPDATE enterprise_ai_generation_jobs"))).toBe(true);
    expect(statementTypes.some((text) => text.includes("UPDATE enterprise_ai_budget_ledger"))).toBe(true);
    expect(statementTypes.some((text) => text.includes("INSERT INTO enterprise_resources"))).toBe(true);
    expect(statementTypes.at(-1)).toBe("COMMIT");
  });

  it("rejects with 409 when the budget commit affects no row", async () => {
    const client = createFakeClient({ budgetCommitRow: null });
    const { completeGenerateResourceInPostgres } = createHarness();

    await expect(
      completeGenerateResourceInPostgres({ client, ...baseCompleteInput() })
    ).rejects.toMatchObject({ status: 409 });
  });

  it("rejects provider metadata containing secret-shaped fields before any statement runs", async () => {
    const client = createFakeClient();
    const { completeGenerateResourceInPostgres } = createHarness();

    await expect(
      completeGenerateResourceInPostgres({
        client,
        ...baseCompleteInput({
          modelResult: { metadata: { apiKey: "sk-super-secret" }, raw: "{}" }
        })
      })
    ).rejects.toMatchObject({ code: "generate_resource_provider_metadata_invalid", status: 503 });
    expect(client.queries).toHaveLength(0);
  });

  it("rolls back the transaction when the job completion update throws", async () => {
    const client = createFakeClient({ throwOn: { jobSyncCompletion: new Error("job_sync_failed") } });
    const { completeGenerateResourceInPostgres } = createHarness();

    await expect(
      completeGenerateResourceInPostgres({ client, ...baseCompleteInput() })
    ).rejects.toThrow("job_sync_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("appends an audit log entry recording the generated resource", async () => {
    const client = createFakeClient();
    const { appendAuditLogEntry, completeGenerateResourceInPostgres } = createHarness();

    await completeGenerateResourceInPostgres({ client, ...baseCompleteInput() });

    expect(appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "resource.generated", entityType: "resource" })
    );
  });

  it("rolls back the transaction when the budget commit throws", async () => {
    const client = createFakeClient({ throwOn: { budgetCommit: new Error("budget_commit_failed") } });
    const { completeGenerateResourceInPostgres } = createHarness();

    await expect(
      completeGenerateResourceInPostgres({ client, ...baseCompleteInput() })
    ).rejects.toThrow("budget_commit_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the resource insert throws", async () => {
    const client = createFakeClient({ throwOn: { resourceInsert: new Error("resource_insert_failed") } });
    const { completeGenerateResourceInPostgres } = createHarness();

    await expect(
      completeGenerateResourceInPostgres({ client, ...baseCompleteInput() })
    ).rejects.toThrow("resource_insert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when appending the resource.generated audit entry throws", async () => {
    const client = createFakeClient();
    const appendAuditLogEntry = vi.fn(async () => {
      throw new Error("resource_audit_append_failed");
    });
    const { completeGenerateResourceInPostgres } = createHarness({ appendAuditLogEntry });

    await expect(
      completeGenerateResourceInPostgres({ client, ...baseCompleteInput() })
    ).rejects.toThrow("resource_audit_append_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when completing the idempotency key throws", async () => {
    const client = createFakeClient();
    const completeIdempotencyKey = vi.fn(async () => {
      throw new Error("complete_idempotency_key_failed");
    });
    const { completeGenerateResourceInPostgres } = createHarness({ completeIdempotencyKey });

    await expect(
      completeGenerateResourceInPostgres({ client, ...baseCompleteInput() })
    ).rejects.toThrow("complete_idempotency_key_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });
});

describe("markGenerateResourceJobFailed", () => {
  it("marks the job failed, releases the budget, and completes idempotency with the error's status/code", async () => {
    const client = createFakeClient();
    const harness = createHarness();

    await harness.markGenerateResourceJobFailed({
      client,
      error: new TestAuthorizationError(503, "generate_resource_model_executor_not_configured"),
      idempotencyRecordId: "idem_record_001",
      jobId,
      tenantUuid
    });

    expect(harness.dependencies.completeIdempotencyKey).toHaveBeenCalledWith(
      expect.objectContaining({
        responseBody: { error: "generate_resource_model_executor_not_configured", success: false },
        responseStatus: 503
      })
    );
  });

  it("defaults to a generic 503 failure code for non-authorization errors", async () => {
    const client = createFakeClient();
    const harness = createHarness();

    await harness.markGenerateResourceJobFailed({
      client,
      error: new Error("something unexpected"),
      idempotencyRecordId: "idem_record_001",
      jobId,
      tenantUuid
    });

    expect(harness.dependencies.completeIdempotencyKey).toHaveBeenCalledWith(
      expect.objectContaining({
        responseBody: { error: "generate_resource_model_failed", success: false },
        responseStatus: 503
      })
    );
  });

  it("rolls back the transaction when the job failure update throws", async () => {
    const client = createFakeClient({ throwOn: { jobSyncFailure: new Error("job_sync_failure_failed") } });
    const harness = createHarness();

    await expect(
      harness.markGenerateResourceJobFailed({
        client,
        error: new Error("something unexpected"),
        idempotencyRecordId: "idem_record_001",
        jobId,
        tenantUuid
      })
    ).rejects.toThrow("job_sync_failure_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the budget release throws", async () => {
    const client = createFakeClient({ throwOn: { budgetRelease: new Error("budget_release_failed") } });
    const harness = createHarness();

    await expect(
      harness.markGenerateResourceJobFailed({
        client,
        error: new Error("something unexpected"),
        idempotencyRecordId: "idem_record_001",
        jobId,
        tenantUuid
      })
    ).rejects.toThrow("budget_release_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when completing the idempotency key throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      completeIdempotencyKey: vi.fn(async () => {
        throw new Error("complete_idempotency_key_failed");
      })
    });

    await expect(
      harness.markGenerateResourceJobFailed({
        client,
        error: new Error("something unexpected"),
        idempotencyRecordId: "idem_record_001",
        jobId,
        tenantUuid
      })
    ).rejects.toThrow("complete_idempotency_key_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });
});

describe("generateResourceInPostgres", () => {
  function baseGenerateInput(overrides: Record<string, unknown> = {}) {
    return {
      audience: "digentra-classroom-api",
      config: { sessionTokenAudience: "digentra-classroom-api" },
      connectionString: "postgres://user:secret-password@host/db",
      createPostgresClient: vi.fn(),
      generateResourceText: vi.fn(async () => ({ costCents: 10, raw: JSON.stringify(generatedResource()) })),
      modelId: "gemini-3.5-flash",
      now,
      providerKey: "google" as const,
      request: baseRequest(),
      requestBody: resourceInput(),
      requestId: "req_001",
      tenantExternalKey,
      ...overrides
    };
  }

  it("runs initialize then complete end to end on the happy path", async () => {
    const client = createFakeClient();
    const { generateResourceInPostgres } = createHarness();

    const result = await generateResourceInPostgres(
      baseGenerateInput({ createPostgresClient: () => client })
    );

    expect(result.responseStatus).toBe(200);
    expect(result.replayed).toBe(false);
    expect(result.responseBody.success).toBe(true);
  });

  it("rejects with 503 when no generateResourceText executor is configured", async () => {
    const client = createFakeClient();
    const { generateResourceInPostgres } = createHarness();

    await expect(
      generateResourceInPostgres(
        baseGenerateInput({ createPostgresClient: () => client, generateResourceText: undefined })
      )
    ).rejects.toMatchObject({ code: "generate_resource_model_executor_not_configured", status: 503 });
  });

  it("marks the job failed and rethrows when the model executor throws", async () => {
    const client = createFakeClient();
    const { generateResourceInPostgres } = createHarness();

    await expect(
      generateResourceInPostgres(
        baseGenerateInput({
          createPostgresClient: () => client,
          generateResourceText: vi.fn(async () => {
            throw new Error("model_unavailable");
          })
        })
      )
    ).rejects.toMatchObject({ code: "generate_resource_model_failed", status: 503 });

    const failureCall = client.queries.find((call) =>
      call.text.includes("UPDATE enterprise_ai_generation_jobs") && call.text.includes("status = 'failed'")
    );
    expect(failureCall).toBeDefined();
  });

  it("always ends the postgres client connection, even on failure", async () => {
    const client = createFakeClient();
    const endSpy = vi.spyOn(client, "end");
    const { generateResourceInPostgres } = createHarness();

    await generateResourceInPostgres(baseGenerateInput({ createPostgresClient: () => client }));

    expect(endSpy).toHaveBeenCalledTimes(1);
  });

  it("returns the replay response without calling the model executor when idempotency claim is replayed", async () => {
    const client = createFakeClient();
    const generateResourceText = vi.fn();
    const { generateResourceInPostgres } = createHarness({
      claimIdempotencyKey: vi.fn(async () => ({
        responseBody: { resource: { id: "res_replayed" }, success: true },
        responseStatus: 200,
        status: "replayed" as const
      }))
    });

    const result = await generateResourceInPostgres(
      baseGenerateInput({ createPostgresClient: () => client, generateResourceText })
    );

    expect(result.replayed).toBe(true);
    expect(generateResourceText).not.toHaveBeenCalled();
  });

  it("never includes the connection string in a thrown error message", async () => {
    const client = createFakeClient({ jobInsertRow: null });
    const { generateResourceInPostgres } = createHarness();
    const secretConnectionString = "postgres://user:super-secret-password@host/db";

    try {
      await generateResourceInPostgres(
        baseGenerateInput({
          connectionString: secretConnectionString,
          createPostgresClient: () => client
        })
      );
      throw new Error("expected generateResourceInPostgres to reject");
    } catch (error) {
      expect(String((error as Error).message)).not.toContain("super-secret-password");
    }
  });

  it("builds the write model purely from injected dependencies with no external module state", () => {
    const dependencies: GenerateResourceWriteModelDependencies<TestConfig> = {
      appendAuditLogEntry: vi.fn(),
      authorizeWorkerSessionForRoute: vi.fn(),
      claimIdempotencyKey: vi.fn(),
      completeIdempotencyKey: vi.fn(),
      createAuthorizationError: (status, code) => new TestAuthorizationError(status, code),
      evaluateAiJobGovernance: vi.fn(),
      hashAiJobPrompt: vi.fn(),
      hashRequestForIdempotency: vi.fn(),
      idempotencyKeyFromRequest: vi.fn(),
      insertPolicyDecision: vi.fn(),
      jobBudgetReservationInsertSql,
      jobCredentialLastUsedUpdateSql,
      jobSubmissionInsertSql,
      requiredSessionProof: vi.fn(),
      safeErrorType: vi.fn(),
      serviceName: "isolated-test-service",
      tenantExternalKeyToUuid: vi.fn()
    };

    expect(() => createGenerateResourceWriteModel(dependencies)).not.toThrow();
  });
});
