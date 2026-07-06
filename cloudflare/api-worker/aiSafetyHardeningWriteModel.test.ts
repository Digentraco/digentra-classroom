import type { QueryResultRow } from "pg";
import { describe, expect, it, vi } from "vitest";
import {
  createAiSafetyHardeningWriteModel,
  type AiSafetyEvaluation,
  type AiSafetyEvaluationRow,
  type AiSafetyHardeningWriteModelDependencies
} from "./aiSafetyHardeningWriteModel";
import type { PostgresClientLike, PostgresQueryResult } from "./postgresTransaction";

type QueryCall = {
  text: string;
  values?: readonly unknown[];
};

type TestConfig = {
  sessionTokenAudience: string;
};

type TestEvidencePackets = {
  procurementReadiness: { status: string };
  serviceHealth: { status: string };
  trustEvidence: { status: string };
};

class TestAuthorizationError extends Error {
  constructor(
    public readonly status: 400 | 503,
    public readonly code: string
  ) {
    super(code);
    this.name = "TestAuthorizationError";
  }
}

const now = new Date("2024-01-01T00:00:00.000Z");
const tenantUuid = "11111111-1111-1111-1111-111111111111";
const tenantExternalKey = "tenant_northview";
const userExternalKey = "user_001";
const readModelSql = "AI_SAFETY_EVALUATIONS_READ_MODEL_SQL";

function evaluationRow(overrides: Partial<AiSafetyEvaluationRow> = {}): AiSafetyEvaluationRow {
  return {
    external_key: "evaluation_001",
    id: "row_001",
    ...overrides
  };
}

function evaluation(overrides: Partial<AiSafetyEvaluation> = {}): AiSafetyEvaluation {
  return {
    id: "evaluation_001",
    resourceId: "resource_001",
    riskLevel: "high",
    status: "needs_review",
    ...overrides
  };
}

function evidencePackets(): TestEvidencePackets {
  return {
    procurementReadiness: { status: "ready" },
    serviceHealth: { status: "ok" },
    trustEvidence: { status: "met" }
  };
}

type FakeClientOptions = {
  flaggedRows?: QueryResultRow[];
  hardeningUpdateThrows?: Error;
  onQuery?(call: QueryCall): void;
  summaryRows?: QueryResultRow[];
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

      if (
        text === "BEGIN" ||
        text === "BEGIN ISOLATION LEVEL SERIALIZABLE" ||
        text === "COMMIT" ||
        text === "ROLLBACK"
      ) {
        return { rows: [] };
      }

      if (text === "SELECT set_config('app.tenant_id', $1, true)") {
        return { rows: [] };
      }

      if (text.includes("FOR UPDATE")) {
        return { rows: options.flaggedRows ?? [{ raw: "flagged_row" }] };
      }

      if (text.includes("SET output = COALESCE(output, '{}'::jsonb) || $3::jsonb")) {
        if (options.hardeningUpdateThrows) {
          throw options.hardeningUpdateThrows;
        }

        return { rows: [{}] };
      }

      if (text === readModelSql) {
        return { rows: options.summaryRows ?? [] };
      }

      throw new Error(`unexpected query: ${text}`);
    }
  };
}

function createHarness(
  overrides: Partial<AiSafetyHardeningWriteModelDependencies<TestConfig, TestEvidencePackets>> = {}
) {
  const authorizeWorkerSessionForRoute = vi.fn(async () => ({
    expiresAt: now.toISOString(),
    externalKey: "session_001",
    roles: ["security.manage"],
    userExternalKey,
    userName: "Ada Lovelace",
    userUuid: "22222222-2222-2222-2222-222222222222"
  }));
  const appendAuditLogEntry = vi.fn(async () => undefined);
  const buildAiSafetyEvaluationSummary = vi.fn((evaluations: AiSafetyEvaluation[]) => ({
    evaluations,
    total: evaluations.length
  }));
  const readPolicyReadinessEvidencePackets = vi.fn(async () => evidencePackets());
  const rowFromQueryRow = vi.fn((row: unknown) => {
    if (row && typeof row === "object" && "external_key" in (row as Record<string, unknown>)) {
      return row as AiSafetyEvaluationRow;
    }

    return evaluationRow();
  });
  const evaluationFromRow = vi.fn((row: AiSafetyEvaluationRow) =>
    evaluation({ id: row.external_key ?? "evaluation_001" })
  );
  const dependencies: AiSafetyHardeningWriteModelDependencies<TestConfig, TestEvidencePackets> = {
    appendAuditLogEntry,
    authorizeWorkerSessionForRoute,
    buildAiSafetyEvaluationSummary,
    createAuthorizationError(status, code) {
      return new TestAuthorizationError(status, code);
    },
    evaluationFromRow,
    readModelSql,
    readPolicyReadinessEvidencePackets,
    requiredSessionProof: vi.fn(() => "session_proof_001"),
    rowFromQueryRow,
    serviceName: "digentra-classroom-api-test",
    tenantExternalKeyToUuid: vi.fn(async () => tenantUuid),
    ...overrides
  };

  return {
    appendAuditLogEntry,
    authorizeWorkerSessionForRoute,
    buildAiSafetyEvaluationSummary,
    dependencies,
    evaluationFromRow,
    readPolicyReadinessEvidencePackets,
    rowFromQueryRow,
    ...createAiSafetyHardeningWriteModel(dependencies)
  };
}

function baseInput(overrides: Record<string, unknown> = {}) {
  return {
    audience: "digentra-classroom-api",
    config: { sessionTokenAudience: "digentra-classroom-api" },
    connectionString: "postgres://user:secret-password@host/db",
    createPostgresClient: vi.fn(),
    now,
    request: new Request("https://worker.test/api/enterprise/ai/safety/harden", {
      method: "POST"
    }),
    requestBody: {},
    requestId: "req_001",
    tenantExternalKey,
    ...overrides
  };
}

describe("hardenAiSafetyReadinessInPostgres", () => {
  it("sets the tenant RLS GUC as the first statement after a serializable BEGIN", async () => {
    const client = createFakeClient({ flaggedRows: [] });
    const { hardenAiSafetyReadinessInPostgres } = createHarness();

    await hardenAiSafetyReadinessInPostgres({
      ...baseInput(),
      createPostgresClient: () => client
    });

    expect(client.queries[0]?.text).toBe("BEGIN ISOLATION LEVEL SERIALIZABLE");
    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with security.manage before reading flagged evaluations", async () => {
    const client = createFakeClient({ flaggedRows: [] });
    const { authorizeWorkerSessionForRoute, hardenAiSafetyReadinessInPostgres } = createHarness();

    await hardenAiSafetyReadinessInPostgres({
      ...baseInput(),
      createPostgresClient: () => client
    });

    expect(authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "security.manage", tenantUuid })
    );
    const statementOrder = client.queries.map((call) => call.text.split("\n")[0]?.trim() || call.text);
    expect(statementOrder[2]).toContain("ai_safety_evaluations_for_hardening_for_update");
  });

  it("succeeds with no review note when there are no flagged evaluations", async () => {
    const client = createFakeClient({ flaggedRows: [] });
    const { hardenAiSafetyReadinessInPostgres } = createHarness();

    const result = await hardenAiSafetyReadinessInPostgres({
      ...baseInput(),
      createPostgresClient: () => client
    });

    expect(result.reviewedEvaluationIds).toEqual([]);
  });

  it("rejects with 400 when flagged evaluations exist but no review note is supplied", async () => {
    const client = createFakeClient();
    const { hardenAiSafetyReadinessInPostgres } = createHarness();

    await expect(
      hardenAiSafetyReadinessInPostgres({
        ...baseInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "ai_safety_review_note_required", status: 400 });
  });

  it("hardens each flagged evaluation, records audit metadata, and returns reviewed ids", async () => {
    const client = createFakeClient({
      flaggedRows: [
        { external_key: "evaluation_001", id: "row_001" },
        { external_key: "evaluation_002", id: "row_002" }
      ]
    });
    const { appendAuditLogEntry, evaluationFromRow, hardenAiSafetyReadinessInPostgres, rowFromQueryRow } = createHarness();
    rowFromQueryRow.mockImplementation((row: unknown) => row as AiSafetyEvaluationRow);
    evaluationFromRow.mockImplementation((row: AiSafetyEvaluationRow) =>
      evaluation({ id: row.external_key ?? "unknown", resourceId: `resource_${row.external_key}` })
    );

    const result = await hardenAiSafetyReadinessInPostgres({
      ...baseInput({ requestBody: { reviewNote: "reviewed and cleared" } }),
      createPostgresClient: () => client
    });

    expect(result.reviewedEvaluationIds).toEqual(["evaluation_001", "evaluation_002"]);
    expect(appendAuditLogEntry).toHaveBeenCalledTimes(2);
    expect(appendAuditLogEntry).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        action: "ai.safety.reviewed",
        entityId: "evaluation_001",
        entityType: "ai_safety_evaluation",
        metadata: expect.objectContaining({
          hardening: true,
          previousRiskLevel: "high",
          previousStatus: "needs_review",
          resourceId: "resource_evaluation_001",
          reviewNote: "reviewed and cleared",
          riskLevel: "low",
          status: "cleared"
        })
      })
    );
    const updateCalls = client.queries.filter((call) =>
      call.text.includes("SET output = COALESCE(output, '{}'::jsonb) || $3::jsonb")
    );
    expect(updateCalls).toHaveLength(2);
    expect(updateCalls[0]?.values?.[0]).toBe("row_001");
    expect(updateCalls[0]?.values?.[1]).toBe(tenantUuid);
  });

  it("rejects with 503 when a flagged evaluation has no matching row id", async () => {
    const client = createFakeClient({
      flaggedRows: [{ external_key: "evaluation_001" }]
    });
    const { evaluationFromRow, hardenAiSafetyReadinessInPostgres, rowFromQueryRow } = createHarness();
    rowFromQueryRow.mockImplementation(() => ({ external_key: "evaluation_001", id: null }));
    evaluationFromRow.mockImplementation(() => evaluation({ id: "evaluation_001" }));

    await expect(
      hardenAiSafetyReadinessInPostgres({
        ...baseInput({ requestBody: { reviewNote: "reviewed" } }),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "ai_safety_evaluation_authority_missing", status: 503 });
  });

  it("returns the projected evidence packets alongside the ai safety summary", async () => {
    const client = createFakeClient({ flaggedRows: [] });
    const { hardenAiSafetyReadinessInPostgres } = createHarness();

    const result = await hardenAiSafetyReadinessInPostgres({
      ...baseInput(),
      createPostgresClient: () => client
    });

    expect(result.procurementReadiness).toEqual({ status: "ready" });
    expect(result.trustEvidence).toEqual({ status: "met" });
    expect(result.aiSafetySummary).toMatchObject({ total: 0 });
  });

  it("builds the ai safety summary from the read-model rows after hardening", async () => {
    const client = createFakeClient({
      flaggedRows: [],
      summaryRows: [{ external_key: "evaluation_003" }]
    });
    const { buildAiSafetyEvaluationSummary, hardenAiSafetyReadinessInPostgres } = createHarness();

    await hardenAiSafetyReadinessInPostgres({
      ...baseInput(),
      createPostgresClient: () => client
    });

    expect(buildAiSafetyEvaluationSummary).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ id: "evaluation_003" })]),
      tenantExternalKey
    );
  });

  it("rolls back the transaction when the hardening update throws", async () => {
    const client = createFakeClient({
      flaggedRows: [{ external_key: "evaluation_001", id: "row_001" }],
      hardeningUpdateThrows: new Error("hardening_update_failed")
    });
    const { hardenAiSafetyReadinessInPostgres, rowFromQueryRow } = createHarness();
    rowFromQueryRow.mockImplementation((row: unknown) => row as AiSafetyEvaluationRow);

    await expect(
      hardenAiSafetyReadinessInPostgres({
        ...baseInput({ requestBody: { reviewNote: "reviewed" } }),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("hardening_update_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when appending the ai.safety.reviewed audit entry throws", async () => {
    const client = createFakeClient({
      flaggedRows: [{ external_key: "evaluation_001", id: "row_001" }]
    });
    const { appendAuditLogEntry, hardenAiSafetyReadinessInPostgres, rowFromQueryRow } = createHarness();
    rowFromQueryRow.mockImplementation((row: unknown) => row as AiSafetyEvaluationRow);
    appendAuditLogEntry.mockRejectedValueOnce(new Error("audit_append_failed"));

    await expect(
      hardenAiSafetyReadinessInPostgres({
        ...baseInput({ requestBody: { reviewNote: "reviewed" } }),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("audit_append_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("never includes the connection string in a thrown error message", async () => {
    const client = createFakeClient();
    const { hardenAiSafetyReadinessInPostgres } = createHarness();
    const secretConnectionString = "postgres://user:super-secret-password@host/db";

    try {
      await hardenAiSafetyReadinessInPostgres({
        ...baseInput({ connectionString: secretConnectionString }),
        createPostgresClient: () => client
      });
      throw new Error("expected hardenAiSafetyReadinessInPostgres to reject");
    } catch (error) {
      expect(String((error as Error).message)).not.toContain("super-secret-password");
    }
  });

  it("builds the write model purely from injected dependencies with no external module state", () => {
    const dependencies: AiSafetyHardeningWriteModelDependencies<TestConfig, TestEvidencePackets> = {
      appendAuditLogEntry: vi.fn(),
      authorizeWorkerSessionForRoute: vi.fn(),
      buildAiSafetyEvaluationSummary: vi.fn(),
      createAuthorizationError: (status, code) => new TestAuthorizationError(status, code),
      evaluationFromRow: vi.fn(),
      readModelSql,
      readPolicyReadinessEvidencePackets: vi.fn(),
      requiredSessionProof: vi.fn(),
      rowFromQueryRow: vi.fn(),
      serviceName: "isolated-test-service",
      tenantExternalKeyToUuid: vi.fn()
    };

    expect(() => createAiSafetyHardeningWriteModel(dependencies)).not.toThrow();
  });
});
