import { describe, expect, it, vi } from "vitest";
import {
  createAiMediaLifecycleWriteModel,
  type AiMediaLifecycleWriteModelDependencies
} from "./aiMediaLifecycleWriteModel";
import type { PostgresClientLike, PostgresQueryResult } from "./postgresTransaction";

type QueryCall = {
  text: string;
  values?: readonly unknown[];
};

type TestConfig = {
  sessionTokenAudience: string;
};

class TestAuthorizationError extends Error {
  constructor(
    public readonly status: 404 | 409,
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
const mediaAssetId = "media_001";
const aiMediaAssetReadModelSql = "AI_MEDIA_ASSET_READ_MODEL_SQL";

function mediaAssetRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    byte_size: 1024,
    checksum: "a".repeat(64),
    content_type: "image/png",
    created_at: now.toISOString(),
    created_by_external_key: null,
    deleted_at: null,
    generation_job_id: null,
    id: mediaAssetId,
    metadata: {},
    status: "available",
    storage_key: "fal/job_001/asset-0.png",
    storage_provider: "r2",
    tenant_external_key: tenantExternalKey,
    ...overrides
  };
}

type FakeClientOptions = {
  existingRow?: Record<string, unknown> | null;
  mutationRow?: Record<string, unknown> | null;
  outboxRow?: Record<string, unknown> | null;
  onQuery?(call: QueryCall): void;
  throwOn?: {
    mutation?: Error;
    outbox?: Error;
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

      if (text === aiMediaAssetReadModelSql) {
        return {
          rows: options.existingRow === undefined ? [mediaAssetRow()] : options.existingRow ? [options.existingRow] : []
        };
      }

      if (text.includes("status = 'quarantined'") || text.includes("status = 'deleted'")) {
        if (options.throwOn?.mutation) {
          throw options.throwOn.mutation;
        }

        const isQuarantine = text.includes("status = 'quarantined'");
        return {
          rows:
            options.mutationRow === undefined
              ? [
                  mediaAssetRow(
                    isQuarantine
                      ? { status: "quarantined" }
                      : { deleted_at: now.toISOString(), status: "deleted" }
                  )
                ]
              : options.mutationRow
                ? [options.mutationRow]
                : []
        };
      }

      if (text.includes("INSERT INTO enterprise_outbox_events")) {
        if (options.throwOn?.outbox) {
          throw options.throwOn.outbox;
        }

        return { rows: options.outboxRow === undefined ? [{ id: "outbox_001" }] : options.outboxRow ? [options.outboxRow] : [] };
      }

      throw new Error(`unexpected query: ${text}`);
    }
  };
}

function createHarness(overrides: Partial<AiMediaLifecycleWriteModelDependencies<TestConfig>> = {}) {
  const authorizeWorkerSessionForRoute = vi.fn(async () => ({ userExternalKey }));
  const dependencies: AiMediaLifecycleWriteModelDependencies<TestConfig> = {
    aiMediaAssetReadModelSql,
    authorizeWorkerSessionForRoute,
    createAuthorizationError(status, code) {
      return new TestAuthorizationError(status, code);
    },
    requiredSessionProof: vi.fn(() => "session_proof_001"),
    serviceName: "digentra-classroom-api-test",
    tenantExternalKeyToUuid: vi.fn(async () => tenantUuid),
    ...overrides
  };

  return {
    authorizeWorkerSessionForRoute,
    dependencies,
    ...createAiMediaLifecycleWriteModel(dependencies)
  };
}

function baseInput(overrides: Record<string, unknown> = {}) {
  return {
    action: "quarantine" as const,
    audience: "digentra-classroom-api",
    config: { sessionTokenAudience: "digentra-classroom-api" },
    connectionString: "postgres://user:secret-password@host/db",
    createPostgresClient: vi.fn(),
    lifecycle: {},
    mediaAssetId,
    now,
    request: new Request("https://worker.test/api/enterprise/ai/media-assets/media_001/quarantine", {
      method: "POST"
    }),
    tenantExternalKey,
    ...overrides
  };
}

describe("mutateAiMediaAssetLifecycleInPostgres", () => {
  it("sets the tenant RLS GUC as the first statement after BEGIN", async () => {
    const client = createFakeClient();
    const { mutateAiMediaAssetLifecycleInPostgres } = createHarness();

    await mutateAiMediaAssetLifecycleInPostgres({
      ...baseInput(),
      createPostgresClient: () => client
    });

    expect(client.queries[0]?.text).toBe("BEGIN");
    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with security.manage before reading the existing asset", async () => {
    const client = createFakeClient();
    const { authorizeWorkerSessionForRoute, mutateAiMediaAssetLifecycleInPostgres } = createHarness();

    await mutateAiMediaAssetLifecycleInPostgres({
      ...baseInput(),
      createPostgresClient: () => client
    });

    expect(authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "security.manage", tenantUuid })
    );
    const statementOrder = client.queries.map((call) => call.text.split("\n")[0]?.trim() || call.text);
    expect(statementOrder[2]).toBe(aiMediaAssetReadModelSql);
  });

  it("quarantines an available asset, records lifecycle metadata, and enqueues an outbox event", async () => {
    const client = createFakeClient();
    const { mutateAiMediaAssetLifecycleInPostgres } = createHarness();

    const result = await mutateAiMediaAssetLifecycleInPostgres({
      ...baseInput({ lifecycle: { reason: "policy violation" } }),
      createPostgresClient: () => client
    });

    expect(result.status).toBe("quarantined");
    const mutationCall = client.queries.find((call) => call.text.includes("status = 'quarantined'"));
    const metadataPatch = mutationCall?.values?.[2] as { lifecycle: Record<string, unknown> };
    expect(metadataPatch.lifecycle).toMatchObject({
      action: "quarantine",
      actorExternalKey: userExternalKey,
      reason: "policy violation"
    });
    const outboxCall = client.queries.find((call) => call.text.includes("INSERT INTO enterprise_outbox_events"));
    expect(outboxCall?.values?.[2]).toBe("ai.media_asset.quarantined");
  });

  it("deletes an available asset and enqueues the deleted outbox event", async () => {
    const client = createFakeClient();
    const { mutateAiMediaAssetLifecycleInPostgres } = createHarness();

    const result = await mutateAiMediaAssetLifecycleInPostgres({
      ...baseInput({ action: "delete" }),
      createPostgresClient: () => client
    });

    expect(result.status).toBe("deleted");
    const outboxCall = client.queries.find((call) => call.text.includes("INSERT INTO enterprise_outbox_events"));
    expect(outboxCall?.values?.[2]).toBe("ai.media_asset.deleted");
  });

  it("short-circuits delete with the existing asset when it is already deleted, without mutating or enqueueing", async () => {
    const client = createFakeClient({
      existingRow: mediaAssetRow({ deleted_at: now.toISOString(), status: "deleted" })
    });
    const { mutateAiMediaAssetLifecycleInPostgres } = createHarness();

    const result = await mutateAiMediaAssetLifecycleInPostgres({
      ...baseInput({ action: "delete" }),
      createPostgresClient: () => client
    });

    expect(result.status).toBe("deleted");
    const mutationCalls = client.queries.filter(
      (call) => call.text.includes("status = 'quarantined'") || call.text.includes("status = 'deleted'")
    );
    expect(mutationCalls).toHaveLength(0);
    const outboxCalls = client.queries.filter((call) => call.text.includes("INSERT INTO enterprise_outbox_events"));
    expect(outboxCalls).toHaveLength(0);
  });

  it("rejects quarantine of an already-deleted asset with 409", async () => {
    const client = createFakeClient({
      existingRow: mediaAssetRow({ deleted_at: now.toISOString(), status: "deleted" })
    });
    const { mutateAiMediaAssetLifecycleInPostgres } = createHarness();

    await expect(
      mutateAiMediaAssetLifecycleInPostgres({
        ...baseInput({ action: "quarantine" }),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "ai_media_asset_already_deleted", status: 409 });
  });

  it("rejects with 404 when the media asset does not exist", async () => {
    const client = createFakeClient({ existingRow: null });
    const { mutateAiMediaAssetLifecycleInPostgres } = createHarness();

    await expect(
      mutateAiMediaAssetLifecycleInPostgres({
        ...baseInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "ai_media_asset_not_found", status: 404 });
  });

  it("rejects with 404 when the mutation returns no row", async () => {
    const client = createFakeClient({ mutationRow: null });
    const { mutateAiMediaAssetLifecycleInPostgres } = createHarness();

    await expect(
      mutateAiMediaAssetLifecycleInPostgres({
        ...baseInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "ai_media_asset_not_found", status: 404 });
  });

  it("throws a plain error when the outbox insert returns no row", async () => {
    const client = createFakeClient({ outboxRow: null });
    const { mutateAiMediaAssetLifecycleInPostgres } = createHarness();

    await expect(
      mutateAiMediaAssetLifecycleInPostgres({
        ...baseInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("ai_media_asset_lifecycle_outbox_insert_failed");
  });

  it("rejects outbox payloads containing secret-shaped fields", async () => {
    const client = createFakeClient({
      mutationRow: mediaAssetRow({
        metadata: { apiKey: "sk-super-secret-value" },
        status: "quarantined"
      })
    });
    const { mutateAiMediaAssetLifecycleInPostgres } = createHarness();

    await expect(
      mutateAiMediaAssetLifecycleInPostgres({
        ...baseInput({ lifecycle: { reason: "sk-live-super-secret-leak" } }),
        createPostgresClient: () => client
      })
    ).rejects.toThrow();
  });

  it("rolls back the transaction when the mutation throws", async () => {
    const client = createFakeClient({ throwOn: { mutation: new Error("mutation_failed") } });
    const { mutateAiMediaAssetLifecycleInPostgres } = createHarness();

    await expect(
      mutateAiMediaAssetLifecycleInPostgres({
        ...baseInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("mutation_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the outbox insert throws", async () => {
    const client = createFakeClient({ throwOn: { outbox: new Error("outbox_failed") } });
    const { mutateAiMediaAssetLifecycleInPostgres } = createHarness();

    await expect(
      mutateAiMediaAssetLifecycleInPostgres({
        ...baseInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("outbox_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("never includes the connection string in a thrown error message", async () => {
    const client = createFakeClient({ existingRow: null });
    const { mutateAiMediaAssetLifecycleInPostgres } = createHarness();
    const secretConnectionString = "postgres://user:super-secret-password@host/db";

    try {
      await mutateAiMediaAssetLifecycleInPostgres({
        ...baseInput({ connectionString: secretConnectionString }),
        createPostgresClient: () => client
      });
      throw new Error("expected mutateAiMediaAssetLifecycleInPostgres to reject");
    } catch (error) {
      expect(String((error as Error).message)).not.toContain("super-secret-password");
    }
  });

  it("builds the write model purely from injected dependencies with no external module state", () => {
    const dependencies: AiMediaLifecycleWriteModelDependencies<TestConfig> = {
      aiMediaAssetReadModelSql,
      authorizeWorkerSessionForRoute: vi.fn(),
      createAuthorizationError: (status, code) => new TestAuthorizationError(status, code),
      requiredSessionProof: vi.fn(),
      serviceName: "isolated-test-service",
      tenantExternalKeyToUuid: vi.fn()
    };

    expect(() => createAiMediaLifecycleWriteModel(dependencies)).not.toThrow();
  });
});
