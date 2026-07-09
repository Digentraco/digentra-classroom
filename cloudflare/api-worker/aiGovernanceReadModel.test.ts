import { describe, expect, it, vi } from "vitest";
import {
  createAiGovernanceReadModel,
  type AiGovernanceReadModelDependencies
} from "./aiGovernanceReadModel";
import type { PostgresClientLike, PostgresQueryResult } from "./postgresTransaction";

type QueryCall = {
  text: string;
  values?: readonly unknown[];
};

type TestConfig = {
  sessionTokenAudience: string;
};

type TestAuthority = {
  userId: string;
};

const tenantExternalKey = "tenant_northview";
const tenantUuid = "11111111-1111-1111-1111-111111111111";
const connectionString = "postgres://user:secret@db.example/digentra";
const now = new Date("2026-07-09T12:00:00.000Z");

function request() {
  return new Request("https://api.digentra.example/api/enterprise/ai/governance", {
    headers: {
      authorization: "Bearer session"
    }
  });
}

function queryKind(text: string): string {
  if (text === "BEGIN" || text === "COMMIT" || text === "ROLLBACK") {
    return text;
  }

  if (text === "SELECT set_config('app.tenant_id', $1, true)") {
    return "set_config";
  }

  if (text.includes("metadata ? 'aiSafetyEvaluationId'")) {
    return "ai_safety_evaluations";
  }

  if (text.includes("FROM enterprise_policy_decisions decisions")) {
    return "ai_policy_decisions";
  }

  if (text.includes("FROM enterprise_ai_provider_credentials credentials")) {
    return "ai_provider_credentials";
  }

  if (
    text.includes("FROM enterprise_operational_records") &&
    text.includes("record_type = ANY($2::text[])")
  ) {
    return "ai_operations_evidence";
  }

  if (
    text.includes("FROM enterprise_ai_generation_jobs jobs") &&
    text.includes("LIMIT 2000")
  ) {
    return "ai_provider_observability_jobs";
  }

  if (text.includes("FROM enterprise_ai_model_configs configs")) {
    return "ai_model_configs";
  }

  return "unknown";
}

type FakeClientOptions = {
  failOnKind?: string;
  failRollback?: boolean;
  rows?: Partial<Record<string, PostgresQueryResult["rows"]>>;
};

function createFakeClient(events: string[], options: FakeClientOptions = {}) {
  const queries: QueryCall[] = [];

  const client: PostgresClientLike & { queries: QueryCall[] } = {
    queries,
    async connect() {
      events.push("connect");
    },
    async end() {
      events.push("end");
    },
    async query(text: string, values?: readonly unknown[]): Promise<PostgresQueryResult> {
      const kind = queryKind(text);
      events.push(`query:${kind}`);
      queries.push({ text, values });

      if (kind === "ROLLBACK" && options.failRollback) {
        throw new Error(`rollback failure for ${connectionString}`);
      }

      if (kind === options.failOnKind) {
        throw new Error(`simulated failure for ${connectionString}`);
      }

      if (kind === "BEGIN" || kind === "COMMIT" || kind === "ROLLBACK" || kind === "set_config") {
        return { rows: [] };
      }

      return { rows: options.rows?.[kind] ?? [] };
    }
  };

  return client;
}

function createModel(options: FakeClientOptions = {}) {
  const events: string[] = [];
  const client = createFakeClient(events, options);
  const dependencies: AiGovernanceReadModelDependencies<TestConfig, TestAuthority> = {
    aiJobFromRow: vi.fn((row, tenantId) => ({ job: row, tenantId })),
    aiModelConfigFromRow: vi.fn((row, tenantId) => ({ config: row, tenantId })),
    aiModelConfigsReadModelSql: "SELECT configs.id FROM enterprise_ai_model_configs configs",
    aiOperationsEvidenceFromRow: vi.fn(async (row, tenantId) => ({
      evidence: row,
      tenantId
    })),
    aiOperationsEvidenceRecordTypeByCategory: {
      ai_evaluation_regression: "ai_evaluation_regression_evidence",
      ai_provider_failover: "ai_provider_failover_evidence",
      ai_provider_observability: "ai_provider_observability_evidence"
    },
    aiOperationsEvidenceRecordTypes: [
      "ai_evaluation_regression_evidence",
      "ai_provider_failover_evidence",
      "ai_provider_observability_evidence"
    ],
    aiOperationsEvidenceRowFromQueryRow: vi.fn((row) => ({ evidenceRow: row })),
    aiProviderCredentialFromRow: vi.fn(async (row, tenantId) => ({
      credential: row,
      tenantId
    })),
    aiSafetyEvaluationFromRow: vi.fn((row, tenantId) => ({
      evaluation: row,
      tenantId
    })),
    aiSafetyEvaluationRowFromQueryRow: vi.fn((row) => ({ safetyRow: row })),
    authorizeWorkerSessionForRoute: vi.fn(async ({ permission }) => {
      events.push(`authorize:${permission}`);
      return {
        userId: "user_admin"
      };
    }),
    buildAiEvaluationRegressionReport: vi.fn((evaluations, tenantId) => ({
      evaluations,
      report: "regression",
      tenantId
    })),
    buildAiOperationsEvidenceExport: vi.fn((input) => ({
      evidence: input.evidence,
      filters: input.filters,
      profile: input.profile
    })),
    buildAiProviderObservabilityReport: vi.fn((input) => ({
      input,
      report: "observability"
    })),
    buildAiSafetyEvaluationSummary: vi.fn((evaluations, tenantId) => ({
      evaluations,
      summary: "ai_safety",
      tenantId
    })),
    policyDecisionFromQueryRow: vi.fn((row, tenantId) => ({
      policyDecision: row,
      tenantId
    })),
    requiredSessionProof: vi.fn(() => "session-proof"),
    serviceName: "digentra-classroom-api",
    tenantExternalKeyToUuid: vi.fn(async () => tenantUuid)
  };

  const model = createAiGovernanceReadModel(dependencies);
  const input = {
    audience: "digentra-classroom-api",
    config: { sessionTokenAudience: "digentra-classroom-api" },
    connectionString,
    createPostgresClient: vi.fn(() => client),
    now,
    request: request(),
    tenantExternalKey
  };

  return { client, dependencies, events, input, model };
}

describe("aiGovernanceReadModel", () => {
  it("reads AI safety evaluation summary with tenant RLS before approval.review authorization", async () => {
    const { client, dependencies, events, input, model } = createModel({
      rows: {
        ai_safety_evaluations: [{ external_key: "ai_eval_001" }]
      }
    });

    await expect(model.readAiSafetyEvaluationSummaryFromPostgres(input)).resolves.toMatchObject({
      summary: "ai_safety",
      tenantId: tenantExternalKey
    });

    expect(events).toEqual([
      "connect",
      "query:BEGIN",
      "query:set_config",
      "authorize:approval.review",
      "query:ai_safety_evaluations",
      "query:COMMIT",
      "end"
    ]);
    expect(client.queries[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [tenantUuid]
    });
    expect(dependencies.requiredSessionProof).toHaveBeenCalledWith(input.request);
    expect(dependencies.tenantExternalKeyToUuid).toHaveBeenCalledWith(
      "enterprise_tenant",
      tenantExternalKey
    );
    expect(dependencies.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({
        permission: "approval.review",
        sessionProof: "session-proof",
        tenantExternalKey,
        tenantUuid
      })
    );
    expect(client.queries.find((call) => queryKind(call.text) === "ai_safety_evaluations")?.values).toEqual([
      tenantUuid
    ]);
    expect(dependencies.buildAiSafetyEvaluationSummary).toHaveBeenCalledWith(
      [
        {
          evaluation: { safetyRow: { external_key: "ai_eval_001" } },
          tenantId: tenantExternalKey
        }
      ],
      tenantExternalKey
    );
  });

  it("reads AI regression report with security.manage and shared safety evaluation projection", async () => {
    const { dependencies, events, input, model } = createModel({
      rows: {
        ai_safety_evaluations: [{ external_key: "ai_eval_002" }]
      }
    });

    await expect(model.readAiEvaluationRegressionReportFromPostgres(input)).resolves.toMatchObject({
      report: "regression",
      tenantId: tenantExternalKey
    });

    expect(events).toEqual([
      "connect",
      "query:BEGIN",
      "query:set_config",
      "authorize:security.manage",
      "query:ai_safety_evaluations",
      "query:COMMIT",
      "end"
    ]);
    expect(dependencies.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "security.manage" })
    );
    expect(dependencies.buildAiEvaluationRegressionReport).toHaveBeenCalledWith(
      [
        {
          evaluation: { safetyRow: { external_key: "ai_eval_002" } },
          tenantId: tenantExternalKey
        }
      ],
      tenantExternalKey
    );
  });

  it("reads AI policy decisions with security.manage and bounded limit", async () => {
    const { client, dependencies, events, input, model } = createModel({
      rows: {
        ai_policy_decisions: [{ external_key: "ai_policy_001" }]
      }
    });

    await expect(
      model.readAiPolicyDecisionsFromPostgres({
        ...input,
        limit: 25
      })
    ).resolves.toEqual([
      {
        policyDecision: { external_key: "ai_policy_001" },
        tenantId: tenantExternalKey
      }
    ]);

    expect(events).toEqual([
      "connect",
      "query:BEGIN",
      "query:set_config",
      "authorize:security.manage",
      "query:ai_policy_decisions",
      "query:COMMIT",
      "end"
    ]);
    expect(client.queries.find((call) => queryKind(call.text) === "ai_policy_decisions")?.values).toEqual([
      tenantUuid,
      25
    ]);
    expect(dependencies.policyDecisionFromQueryRow).toHaveBeenCalledWith(
      { external_key: "ai_policy_001" },
      tenantExternalKey
    );
  });

  it("reads AI provider credentials with security.manage and redacted credential projection", async () => {
    const { client, dependencies, events, input, model } = createModel({
      rows: {
        ai_provider_credentials: [{ id: "cred_001", secret_ref: "kms://secret" }]
      }
    });

    await expect(model.readAiProviderCredentialsFromPostgres(input)).resolves.toEqual([
      {
        credential: { id: "cred_001", secret_ref: "kms://secret" },
        tenantId: tenantExternalKey
      }
    ]);

    expect(events).toEqual([
      "connect",
      "query:BEGIN",
      "query:set_config",
      "authorize:security.manage",
      "query:ai_provider_credentials",
      "query:COMMIT",
      "end"
    ]);
    expect(client.queries.find((call) => queryKind(call.text) === "ai_provider_credentials")?.values).toEqual([
      tenantUuid
    ]);
    expect(dependencies.aiProviderCredentialFromRow).toHaveBeenCalledWith(
      { id: "cred_001", secret_ref: "kms://secret" },
      tenantExternalKey
    );
  });

  it("reads AI operations evidence with bounded filters and export profile", async () => {
    const { client, dependencies, events, input, model } = createModel({
      rows: {
        ai_operations_evidence: [{ external_key: "ai_ops_001" }]
      }
    });
    const filters = {
      category: "ai_provider_failover" as const,
      exportProfile: "incident_review" as const,
      limit: 250,
      releaseGate: "verify:enterprise:production-release",
      status: "failed"
    };

    await expect(
      model.readAiOperationsEvidenceFromPostgres({
        ...input,
        filters
      })
    ).resolves.toMatchObject({
      evidence: [
        {
          evidence: { evidenceRow: { external_key: "ai_ops_001" } },
          tenantId: tenantExternalKey
        }
      ],
      exportBundle: {
        profile: "incident_review"
      }
    });

    expect(events).toEqual([
      "connect",
      "query:BEGIN",
      "query:set_config",
      "authorize:security.manage",
      "query:ai_operations_evidence",
      "query:COMMIT",
      "end"
    ]);
    expect(client.queries.find((call) => queryKind(call.text) === "ai_operations_evidence")?.values).toEqual([
      tenantUuid,
      ["ai_provider_failover_evidence"],
      "failed",
      "verify:enterprise:production-release",
      100
    ]);
    expect(dependencies.buildAiOperationsEvidenceExport).toHaveBeenCalledWith({
      evidence: [
        {
          evidence: { evidenceRow: { external_key: "ai_ops_001" } },
          tenantId: tenantExternalKey
        }
      ],
      filters,
      profile: "incident_review"
    });
  });

  it("reads AI provider observability with jobs/config projections and deterministic window", async () => {
    const { client, dependencies, events, input, model } = createModel({
      rows: {
        ai_model_configs: [{ id: "model_config_001" }],
        ai_provider_observability_jobs: [{ id: "ai_job_001" }]
      }
    });

    await expect(
      model.readAiProviderObservabilityFromPostgres({
        ...input,
        windowHours: 6
      })
    ).resolves.toMatchObject({
      report: "observability"
    });

    expect(events).toEqual([
      "connect",
      "query:BEGIN",
      "query:set_config",
      "authorize:security.manage",
      "query:ai_provider_observability_jobs",
      "query:ai_model_configs",
      "query:COMMIT",
      "end"
    ]);
    expect(client.queries.find((call) => queryKind(call.text) === "ai_provider_observability_jobs")?.values).toEqual([
      tenantUuid,
      6
    ]);
    expect(client.queries.find((call) => queryKind(call.text) === "ai_model_configs")?.values).toEqual([
      tenantUuid,
      null,
      null
    ]);
    expect(dependencies.buildAiProviderObservabilityReport).toHaveBeenCalledWith({
      jobs: [{ job: { id: "ai_job_001" }, tenantId: tenantExternalKey }],
      modelConfigs: [{ config: { id: "model_config_001" }, tenantId: tenantExternalKey }],
      periodEnd: "2026-07-09T12:00:00.000Z",
      periodStart: "2026-07-09T06:00:00.000Z",
      windowHours: 6
    });
  });

  it("rolls back database failures without logging the connection string", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { client, input, model } = createModel({
      failOnKind: "ai_operations_evidence",
      failRollback: true
    });

    await expect(
      model.readAiOperationsEvidenceFromPostgres({
        ...input,
        filters: {}
      })
    ).rejects.toThrow("simulated failure");

    expect(client.queries.map((call) => queryKind(call.text))).toContain("ROLLBACK");
    expect(errorSpy.mock.calls.flat().join("\n")).toContain(
      "ai_operations_evidence_read_model_rollback_failed"
    );
    expect(errorSpy.mock.calls.flat().join("\n")).not.toContain(connectionString);
    errorSpy.mockRestore();
  });
});
