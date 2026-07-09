import { describe, expect, it, vi } from "vitest";
import {
  createAiJobsMediaReadModel,
  type AiJobsMediaReadModelDependencies
} from "./aiJobsMediaReadModel";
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

class TestAuthorizationError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string
  ) {
    super(code);
  }
}

const tenantExternalKey = "tenant_northview";
const tenantUuid = "11111111-1111-1111-1111-111111111111";
const connectionString = "postgres://user:secret@db.example/digentra";
const now = new Date("2026-07-09T13:00:00.000Z");

function request() {
  return new Request("https://api.digentra.example/api/enterprise/ai/jobs", {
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

  if (
    text.includes("FROM enterprise_ai_generation_jobs jobs") &&
    text.includes("ORDER BY jobs.created_at DESC, jobs.id DESC")
  ) {
    return "ai_generation_jobs";
  }

  if (
    text.includes("FROM enterprise_ai_generation_jobs jobs") &&
    text.includes("jobs.id::text = $2")
  ) {
    return "ai_generation_job";
  }

  if (
    text.includes("FROM enterprise_media_assets assets") &&
    text.includes("ORDER BY assets.created_at DESC, assets.id DESC")
  ) {
    return "ai_media_assets";
  }

  if (
    text.includes("FROM enterprise_media_assets assets") &&
    text.includes("assets.id::text = $2")
  ) {
    return "ai_media_asset";
  }

  if (text.includes("FROM enterprise_outbox_events events")) {
    return "ai_outbox_events";
  }

  if (text.includes("FROM enterprise_ai_budget_ledger")) {
    return "ai_budget_usage";
  }

  if (
    text.includes("FROM enterprise_ai_model_configs") &&
    text.includes("SELECT cost_policy")
  ) {
    return "ai_budget_limit";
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
  const dependencies: AiJobsMediaReadModelDependencies<TestConfig, TestAuthority> = {
    aiJobFromRow: vi.fn((row, tenantId) => ({ job: row, tenantId })),
    aiModelConfigFromRow: vi.fn((row, tenantId) => ({ config: row, tenantId })),
    aiOutboxEventFromRow: vi.fn((row, tenantId) => ({ outboxEvent: row, tenantId })),
    buildAiBudgetSummary: vi.fn((input) => ({
      budget: input
    })),
    createAuthorizationError(status, code) {
      return new TestAuthorizationError(status, code);
    },
    currentAiBudgetPeriod: vi.fn(() => ({
      end: "2026-08-01",
      start: "2026-07-01"
    })),
    mediaAssetFromRow: vi.fn((row, tenantId) => ({
      ...row,
      tenantId
    })),
    authorizeWorkerSessionForRoute: vi.fn(async ({ permission }) => {
      events.push(`authorize:${permission}`);
      return {
        userId: "user_teacher"
      };
    }),
    requiredSessionProof: vi.fn(() => "session-proof"),
    serviceName: "digentra-classroom-api",
    tenantExternalKeyToUuid: vi.fn(async () => tenantUuid)
  };

  const model = createAiJobsMediaReadModel(dependencies);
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

describe("aiJobsMediaReadModel", () => {
  it("reads AI generation jobs with tenant RLS before resource.generate authorization", async () => {
    const { client, dependencies, events, input, model } = createModel({
      rows: {
        ai_generation_jobs: [{ id: "ai_job_001" }]
      }
    });

    await expect(
      model.readAiGenerationJobsFromPostgres({
        ...input,
        limit: 2
      })
    ).resolves.toEqual([
      {
        job: { id: "ai_job_001" },
        tenantId: tenantExternalKey
      }
    ]);

    expect(events).toEqual([
      "connect",
      "query:BEGIN",
      "query:set_config",
      "authorize:resource.generate",
      "query:ai_generation_jobs",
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
    expect(client.queries.find((call) => queryKind(call.text) === "ai_generation_jobs")?.values).toEqual([
      tenantUuid,
      2
    ]);
  });

  it("throws delegated not_found errors for missing AI generation jobs", async () => {
    const { dependencies, events, input, model } = createModel();

    await expect(
      model.readAiGenerationJobFromPostgres({
        ...input,
        jobId: "ai_job_missing"
      })
    ).rejects.toMatchObject({
      code: "not_found",
      status: 404
    });

    expect(events).toEqual([
      "connect",
      "query:BEGIN",
      "query:set_config",
      "authorize:resource.generate",
      "query:ai_generation_job",
      "query:ROLLBACK",
      "end"
    ]);
    expect(dependencies.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "resource.generate" })
    );
  });

  it("reads available media assets for access and blocks unavailable assets", async () => {
    const { client, events, input, model } = createModel({
      rows: {
        ai_media_asset: [{ id: "media_asset_001", status: "available" }],
        ai_media_assets: [{ id: "media_asset_001", status: "available" }]
      }
    });

    await expect(
      model.readAiMediaAssetsFromPostgres({
        ...input,
        limit: 5
      })
    ).resolves.toEqual([
      {
        id: "media_asset_001",
        status: "available",
        tenantId: tenantExternalKey
      }
    ]);
    await expect(
      model.readAiMediaAssetForAccessFromPostgres({
        ...input,
        mediaAssetId: "media_asset_001"
      })
    ).resolves.toMatchObject({
      id: "media_asset_001",
      status: "available"
    });

    expect(events.filter((event) => event === "authorize:resource.generate")).toHaveLength(2);
    expect(client.queries.find((call) => queryKind(call.text) === "ai_media_assets")?.values).toEqual([
      tenantUuid,
      5
    ]);
    expect(client.queries.find((call) => queryKind(call.text) === "ai_media_asset")?.values).toEqual([
      tenantUuid,
      "media_asset_001"
    ]);
  });

  it("rejects unavailable media asset access with the delegated conflict error", async () => {
    const { input, model } = createModel({
      rows: {
        ai_media_asset: [{ id: "media_asset_processing", status: "processing" }]
      }
    });

    await expect(
      model.readAiMediaAssetForAccessFromPostgres({
        ...input,
        mediaAssetId: "media_asset_processing"
      })
    ).rejects.toMatchObject({
      code: "ai_media_asset_not_available",
      status: 409
    });
  });

  it("reads AI outbox events with security.manage and a bounded limit", async () => {
    const { client, events, input, model } = createModel({
      rows: {
        ai_outbox_events: [{ id: "outbox_event_001" }]
      }
    });

    await expect(
      model.readAiOutboxEventsFromPostgres({
        ...input,
        filters: {
          limit: 1000,
          status: "pending"
        }
      })
    ).resolves.toEqual([
      {
        outboxEvent: { id: "outbox_event_001" },
        tenantId: tenantExternalKey
      }
    ]);

    expect(events).toEqual([
      "connect",
      "query:BEGIN",
      "query:set_config",
      "authorize:security.manage",
      "query:ai_outbox_events",
      "query:COMMIT",
      "end"
    ]);
    expect(client.queries.find((call) => queryKind(call.text) === "ai_outbox_events")?.values).toEqual([
      tenantUuid,
      "pending",
      100
    ]);
  });

  it("reads AI budget summaries with security.manage and delegated budget period", async () => {
    const { client, dependencies, events, input, model } = createModel({
      rows: {
        ai_budget_limit: [{ cost_policy: { monthlyBudgetCents: 1000 } }],
        ai_budget_usage: [{ reserved_cents: "20", used_cents: "40" }]
      }
    });

    await expect(model.readAiBudgetFromPostgres(input)).resolves.toMatchObject({
      budget: {
        period: {
          end: "2026-08-01",
          start: "2026-07-01"
        }
      }
    });

    expect(events).toEqual([
      "connect",
      "query:BEGIN",
      "query:set_config",
      "authorize:security.manage",
      "query:ai_budget_usage",
      "query:ai_budget_limit",
      "query:COMMIT",
      "end"
    ]);
    expect(dependencies.currentAiBudgetPeriod).toHaveBeenCalledWith();
    expect(client.queries.find((call) => queryKind(call.text) === "ai_budget_usage")?.values).toEqual([
      tenantUuid,
      "2026-07-01",
      "2026-08-01"
    ]);
    expect(dependencies.buildAiBudgetSummary).toHaveBeenCalledWith({
      costPolicyRows: [{ cost_policy: { monthlyBudgetCents: 1000 } }],
      period: {
        end: "2026-08-01",
        start: "2026-07-01"
      },
      usageRows: [{ reserved_cents: "20", used_cents: "40" }]
    });
  });

  it("reads AI model configs with enterprise.read and explicit provider/modality filters", async () => {
    const { client, events, input, model } = createModel({
      rows: {
        ai_model_configs: [{ id: "model_config_google_text" }]
      }
    });

    await expect(
      model.readAiModelConfigsFromPostgres({
        ...input,
        modality: "text",
        providerKey: "google"
      })
    ).resolves.toEqual([
      {
        config: { id: "model_config_google_text" },
        tenantId: tenantExternalKey
      }
    ]);

    expect(events).toEqual([
      "connect",
      "query:BEGIN",
      "query:set_config",
      "authorize:enterprise.read",
      "query:ai_model_configs",
      "query:COMMIT",
      "end"
    ]);
    expect(client.queries.find((call) => queryKind(call.text) === "ai_model_configs")?.values).toEqual([
      tenantUuid,
      "google",
      "text"
    ]);
  });

  it("rolls back database failures without logging the connection string", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { client, input, model } = createModel({
      failOnKind: "ai_outbox_events",
      failRollback: true
    });

    await expect(
      model.readAiOutboxEventsFromPostgres({
        ...input,
        filters: {}
      })
    ).rejects.toThrow("simulated failure");

    expect(client.queries.map((call) => queryKind(call.text))).toContain("ROLLBACK");
    expect(errorSpy.mock.calls.flat().join("\n")).toContain(
      "ai_outbox_events_read_model_rollback_failed"
    );
    expect(errorSpy.mock.calls.flat().join("\n")).not.toContain(connectionString);
    errorSpy.mockRestore();
  });
});
