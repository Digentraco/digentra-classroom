import { describe, expect, it, vi } from "vitest";
import {
  createCurriculumWriteModel,
  type CurriculumWriteModelDependencies,
  type WorkerCurriculumStandard,
  type WorkerCurriculumStandardInput
} from "./curriculumWriteModel";
import type { PostgresClientLike, PostgresQueryResult } from "./postgresTransaction";
import { sha256Hex } from "./cryptoPrimitives";

type QueryCall = {
  text: string;
  values?: readonly unknown[];
};

type TestConfig = {
  sessionTokenAudience: string;
};

class TestAuthorizationError extends Error {
  constructor(
    public readonly status: 400 | 401 | 403 | 404 | 409 | 503,
    public readonly code: string
  ) {
    super(code);
    this.name = "TestAuthorizationError";
  }
}

const now = new Date("2024-01-01T00:00:00.000Z");
const tenantUuid = "11111111-1111-1111-1111-111111111111";
const tenantExternalKey = "tenant_northview";
const userExternalKey = "teacher_001";

const curriculumStandardForUpdateSql = `
SELECT records.external_key, records.record_type, records.status, records.title,
  records.payload, records.payload_sha256, records.payload_integrity_version,
  records.updated_at
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'curriculum_standard'
  AND records.external_key = $2
  AND records.deleted_at IS NULL
FOR UPDATE
`;

const curriculumStandardDuplicateCodeForUpdateSql = `
SELECT records.external_key, records.record_type, records.payload,
  records.payload_sha256, records.payload_integrity_version
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'curriculum_standard'
  AND upper(records.payload->>'code') = $2
  AND records.external_key <> $3
  AND records.deleted_at IS NULL
FOR UPDATE
`;

function authority(overrides: Record<string, unknown> = {}) {
  return {
    expiresAt: now.toISOString(),
    externalKey: "session_proof_001",
    organizationUnitId: "ou_001",
    organizationUnitName: "Northview High",
    roles: ["curriculum_lead"],
    userExternalKey,
    userName: "Ada Lovelace",
    userUuid: "22222222-2222-2222-2222-222222222222",
    ...overrides
  };
}

function standardInput(overrides: Partial<WorkerCurriculumStandardInput> = {}): WorkerCurriculumStandardInput {
  return {
    code: "math.5.oa.1",
    description: "Write and interpret numerical expressions.",
    gradeBand: "5",
    subject: "Mathematics",
    ...overrides
  };
}

function standard(overrides: Partial<WorkerCurriculumStandard> = {}): WorkerCurriculumStandard {
  return {
    code: "MATH.5.OA.1",
    description: "Write and interpret numerical expressions.",
    gradeBand: "5",
    id: "std_0123456789abcdef0123456789abcdef",
    subject: "Mathematics",
    tenantId: tenantExternalKey,
    ...overrides
  };
}

function standardRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    external_key: "std_0123456789abcdef0123456789abcdef",
    payload: { code: "MATH.5.OA.1" },
    payload_integrity_version: "v1",
    payload_sha256: "digest",
    record_type: "curriculum_standard",
    ...overrides
  };
}

type FakeClientOptions = {
  duplicateRows?: Record<string, unknown>[];
  standardRow?: Record<string, unknown> | null;
  throwOn?: {
    duplicateQuery?: boolean;
    standardQuery?: boolean;
  };
};

function createFakeClient(options: FakeClientOptions = {}) {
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
      queries.push({ text, values });

      if (text === "BEGIN" || text === "BEGIN ISOLATION LEVEL SERIALIZABLE" || text === "COMMIT" || text === "ROLLBACK") {
        return { rows: [] };
      }

      if (text === "SELECT set_config('app.tenant_id', $1, true)") {
        return { rows: [] };
      }

      if (text === curriculumStandardForUpdateSql) {
        if (options.throwOn?.standardQuery) {
          throw new Error("standard_query_failed");
        }

        return {
          rows: options.standardRow === undefined
            ? [standardRow()]
            : options.standardRow
              ? [options.standardRow]
              : []
        };
      }

      if (text === curriculumStandardDuplicateCodeForUpdateSql) {
        if (options.throwOn?.duplicateQuery) {
          throw new Error("duplicate_query_failed");
        }

        return { rows: options.duplicateRows ?? [] };
      }

      throw new Error(`unexpected query: ${text}`);
    }
  } satisfies PostgresClientLike & { queries: QueryCall[] };
}

function createHarness(overrides: Partial<CurriculumWriteModelDependencies<TestConfig>> = {}) {
  const appendAuditLogEntry = vi.fn(async () => undefined);
  const upsertOperationalRecord = vi.fn(async () => undefined);
  const authorizeWorkerSessionForRoute = vi.fn(async () => authority());
  const curriculumStandardFromRow = vi.fn(
    async (row: Record<string, unknown>, tenantKey: string) =>
      standard({
        code: ((row.payload as Record<string, unknown> | undefined)?.code as string) ?? "MATH.5.OA.1",
        id: (row.external_key as string) ?? "std_0123456789abcdef0123456789abcdef",
        tenantId: tenantKey
      })
  );
  const normalizeCurriculumStandardCode = vi.fn((code: string) => code.trim().toUpperCase());

  const dependencies: CurriculumWriteModelDependencies<TestConfig> = {
    appendAuditLogEntry,
    authorizeWorkerSessionForRoute,
    createAuthorizationError(status, code) {
      return new TestAuthorizationError(status, code);
    },
    curriculumStandardFromRow,
    normalizeCurriculumStandardCode,
    requiredSessionProof: () => "session_proof_001",
    serviceName: "curriculum-write-model-test",
    tenantExternalKeyToUuid: async () => tenantUuid,
    upsertOperationalRecord,
    ...overrides
  };

  return dependencies as CurriculumWriteModelDependencies<TestConfig> & {
    appendAuditLogEntry: typeof appendAuditLogEntry;
    authorizeWorkerSessionForRoute: typeof authorizeWorkerSessionForRoute;
    curriculumStandardFromRow: typeof curriculumStandardFromRow;
    normalizeCurriculumStandardCode: typeof normalizeCurriculumStandardCode;
    upsertOperationalRecord: typeof upsertOperationalRecord;
  };
}

function baseInput<T extends Record<string, unknown>>(overrides: T = {} as T) {
  return {
    audience: "digentra-classroom-api",
    config: { sessionTokenAudience: "digentra-classroom-api" },
    connectionString: "postgres://user:secret-password@host/db",
    createPostgresClient: vi.fn(),
    now,
    request: new Request("https://worker.test/api/enterprise/curriculum-standards", { method: "POST" }),
    requestId: "req_001",
    tenantExternalKey,
    ...overrides
  };
}

async function expectedStandardId(input: {
  code: string;
  now: Date;
  requestId: string;
  tenantExternalKey: string;
}): Promise<string> {
  const standardHash = await sha256Hex([
    input.tenantExternalKey,
    input.code,
    input.requestId,
    input.now.toISOString()
  ].join(":"));

  return `std_${standardHash.slice(0, 32)}`;
}

function createSequenceTracker() {
  const sequence: string[] = [];

  return {
    sequence,
    mark(label: string) {
      sequence.push(label);
    }
  };
}

describe("createCurriculumStandardInPostgres", () => {
  it("runs RLS set_config as the first query", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createCurriculumWriteModel(harness);

    await model.createCurriculumStandardInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: standardInput() })
    );

    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with curriculum.manage before any mutating statement", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createCurriculumWriteModel(harness);

    await model.createCurriculumStandardInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: standardInput() })
    );

    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "curriculum.manage" })
    );
  });

  it("creates a curriculum standard with a normalized code and one audit entry", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createCurriculumWriteModel(harness);

    const result = await model.createCurriculumStandardInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: standardInput({ code: "  math.5.oa.1  " }) })
    );

    expect(result.code).toBe("MATH.5.OA.1");
    expect(result.id).toMatch(/^std_[0-9a-f]{32}$/);
    expect(result.tenantId).toBe(tenantExternalKey);
    expect(harness.upsertOperationalRecord).toHaveBeenCalledTimes(1);
    expect(harness.upsertOperationalRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        record: expect.objectContaining({ recordType: "curriculum_standard", title: "MATH.5.OA.1" })
      })
    );
    expect(harness.appendAuditLogEntry).toHaveBeenCalledTimes(1);
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "curriculum.standard.created" })
    );
    expect(client.queries.map((query) => query.text)).toContain("COMMIT");
  });

  it("derives a deterministic id from tenant, code, request id, and now", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createCurriculumWriteModel(harness);

    const first = await model.createCurriculumStandardInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: standardInput() })
    );
    const secondClient = createFakeClient();
    const second = await model.createCurriculumStandardInPostgres(
      baseInput({ createPostgresClient: () => secondClient, requestBody: standardInput() })
    );

    expect(first.id).toBe(second.id);
  });

  it("trims free-text fields and preserves optional strand", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createCurriculumWriteModel(harness);

    const result = await model.createCurriculumStandardInPostgres(
      baseInput({
        createPostgresClient: () => client,
        requestBody: standardInput({
          description: "  Write and interpret numerical expressions.  ",
          gradeBand: "  5  ",
          strand: "  Operations and Algebraic Thinking  "
        })
      })
    );

    expect(result.description).toBe("Write and interpret numerical expressions.");
    expect(result.gradeBand).toBe("5");
    expect(result.strand).toBe("Operations and Algebraic Thinking");
  });

  it("rejects with curriculum_standard_code_exists when a duplicate code is found, and rolls back", async () => {
    const client = createFakeClient({
      duplicateRows: [{ external_key: "std_other", payload: { code: "MATH.5.OA.1" } }]
    });
    const harness = createHarness();
    const model = createCurriculumWriteModel(harness);

    await expect(
      model.createCurriculumStandardInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: standardInput() })
      )
    ).rejects.toMatchObject({ status: 409, code: "curriculum_standard_code_exists" });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("does not reject when the only duplicate-code row is the standard's own id", async () => {
    const selfId = await expectedStandardId({
      code: "math.5.oa.1",
      now,
      requestId: "req_001",
      tenantExternalKey
    });
    const client = createFakeClient({
      duplicateRows: [{ external_key: selfId, payload: { code: "MATH.5.OA.1" } }]
    });
    const harness = createHarness({
      curriculumStandardFromRow: vi.fn(async () => standard({ id: selfId }))
    });
    const model = createCurriculumWriteModel(harness);

    await expect(
      model.createCurriculumStandardInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: standardInput() })
      )
    ).resolves.toBeDefined();
  });

  it("never leaks the connection string when authorization fails", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        throw new TestAuthorizationError(401, "session_invalid");
      })
    });
    const model = createCurriculumWriteModel(harness);

    await expect(
      model.createCurriculumStandardInPostgres(
        baseInput({
          connectionString: "postgres://user:super-secret-password@host/db",
          createPostgresClient: () => client,
          requestBody: standardInput()
        })
      )
    ).rejects.toSatisfy((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      return !message.includes("super-secret-password");
    });
  });

  it("rolls back when authorization fails", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        throw new TestAuthorizationError(401, "session_invalid");
      })
    });
    const model = createCurriculumWriteModel(harness);

    await expect(
      model.createCurriculumStandardInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: standardInput() })
      )
    ).rejects.toThrow();
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the duplicate-code query fails", async () => {
    const client = createFakeClient({ throwOn: { duplicateQuery: true } });
    const harness = createHarness();
    const model = createCurriculumWriteModel(harness);

    await expect(
      model.createCurriculumStandardInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: standardInput() })
      )
    ).rejects.toThrow("duplicate_query_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when curriculumStandardFromRow throws while checking duplicates", async () => {
    const client = createFakeClient({
      duplicateRows: [{ external_key: "std_other", payload: { code: "MATH.5.OA.1" } }]
    });
    const harness = createHarness({
      curriculumStandardFromRow: vi.fn(async () => {
        throw new Error("duplicate_mapping_failed");
      })
    });
    const model = createCurriculumWriteModel(harness);

    await expect(
      model.createCurriculumStandardInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: standardInput() })
      )
    ).rejects.toThrow("duplicate_mapping_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when normalizeCurriculumStandardCode throws during initial code normalization (1st call)", async () => {
    const client = createFakeClient();
    const normalizeCurriculumStandardCode = vi.fn(() => {
      throw new Error("normalize_code_failed");
    });
    const harness = createHarness({ normalizeCurriculumStandardCode });
    const model = createCurriculumWriteModel(harness);

    await expect(
      model.createCurriculumStandardInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: standardInput() })
      )
    ).rejects.toThrow("normalize_code_failed");
    expect(harness.normalizeCurriculumStandardCode).toHaveBeenCalledTimes(1);
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when normalizeCurriculumStandardCode throws during duplicate-code comparison (2nd call)", async () => {
    const client = createFakeClient({
      duplicateRows: [{ external_key: "std_other", payload: { code: "MATH.5.OA.1" } }]
    });
    const normalizeCurriculumStandardCode = vi.fn();
    normalizeCurriculumStandardCode
      .mockImplementationOnce((code: string) => code.trim().toUpperCase())
      .mockImplementationOnce(() => {
        throw new Error("duplicate_normalize_code_failed");
      });
    const harness = createHarness({ normalizeCurriculumStandardCode });
    const model = createCurriculumWriteModel(harness);

    await expect(
      model.createCurriculumStandardInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: standardInput() })
      )
    ).rejects.toThrow("duplicate_normalize_code_failed");
    expect(harness.normalizeCurriculumStandardCode).toHaveBeenCalledTimes(2);
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the operational record upsert throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      upsertOperationalRecord: vi.fn(async () => {
        throw new Error("upsert_operational_record_failed");
      })
    });
    const model = createCurriculumWriteModel(harness);

    await expect(
      model.createCurriculumStandardInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: standardInput() })
      )
    ).rejects.toThrow("upsert_operational_record_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when appendAuditLogEntry throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      appendAuditLogEntry: vi.fn(async () => {
        throw new Error("append_audit_log_failed");
      })
    });
    const model = createCurriculumWriteModel(harness);

    await expect(
      model.createCurriculumStandardInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: standardInput() })
      )
    ).rejects.toThrow("append_audit_log_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when tenantExternalKeyToUuid throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      tenantExternalKeyToUuid: vi.fn(async () => {
        throw new Error("tenant_lookup_failed");
      })
    });
    const model = createCurriculumWriteModel(harness);

    await expect(
      model.createCurriculumStandardInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: standardInput() })
      )
    ).rejects.toThrow("tenant_lookup_failed");
    expect(client.queries).toHaveLength(0);
  });

  it("propagates requiredSessionProof failures before opening a transaction", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      requiredSessionProof: vi.fn(() => {
        throw new TestAuthorizationError(401, "session_proof_missing");
      })
    });
    const model = createCurriculumWriteModel(harness);

    await expect(
      model.createCurriculumStandardInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: standardInput() })
      )
    ).rejects.toMatchObject({ status: 401, code: "session_proof_missing" });
    expect(client.queries).toHaveLength(0);
  });

  it("stamps the operational record write using injected now indirectly via the id hash, not wall-clock time", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createCurriculumWriteModel(harness);
    const fixedNow = new Date("2030-06-15T12:00:00.000Z");

    const withFixedNow = await model.createCurriculumStandardInPostgres(
      baseInput({ createPostgresClient: () => client, now: fixedNow, requestBody: standardInput() })
    );
    const otherClient = createFakeClient();
    const withDefaultNow = await model.createCurriculumStandardInPostgres(
      baseInput({ createPostgresClient: () => otherClient, requestBody: standardInput() })
    );

    expect(withFixedNow.id).not.toBe(withDefaultNow.id);
  });

  it("runs the full sequence of queries and dependency calls in the exact expected order", async () => {
    const tracker = createSequenceTracker();
    const client = createFakeClient();
    const trackedClient: PostgresClientLike & { queries: QueryCall[] } = {
      ...client,
      async query(text: string, values?: readonly unknown[]) {
        tracker.mark(`query:${text.slice(0, 60)}`);
        return client.query(text, values);
      }
    };
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        tracker.mark("authorizeWorkerSessionForRoute");
        return authority();
      }),
      upsertOperationalRecord: vi.fn(async () => {
        tracker.mark("upsertOperationalRecord");
      }),
      appendAuditLogEntry: vi.fn(async () => {
        tracker.mark("appendAuditLogEntry");
      })
    });
    const model = createCurriculumWriteModel(harness);

    await model.createCurriculumStandardInPostgres(
      baseInput({ createPostgresClient: () => trackedClient, requestBody: standardInput() })
    );

    expect(tracker.sequence).toEqual([
      "query:BEGIN",
      "query:SELECT set_config('app.tenant_id', $1, true)",
      "authorizeWorkerSessionForRoute",
      "query:\nSELECT records.external_key, records.record_type, records.p",
      "upsertOperationalRecord",
      "appendAuditLogEntry",
      "query:COMMIT"
    ]);
  });
});

describe("updateCurriculumStandardInPostgres", () => {
  it("runs RLS set_config as the first query", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createCurriculumWriteModel(harness);

    await model.updateCurriculumStandardInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: standardInput(), standardId: "std_0123456789abcdef0123456789abcdef" })
    );

    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with curriculum.manage before any mutating statement", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createCurriculumWriteModel(harness);

    await model.updateCurriculumStandardInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: standardInput(), standardId: "std_0123456789abcdef0123456789abcdef" })
    );

    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "curriculum.manage" })
    );
  });

  it("updates a curriculum standard and appends one audit entry", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createCurriculumWriteModel(harness);

    const result = await model.updateCurriculumStandardInPostgres(
      baseInput({
        createPostgresClient: () => client,
        requestBody: standardInput({ description: "Updated description." }),
        standardId: "std_0123456789abcdef0123456789abcdef"
      })
    );

    expect(result.description).toBe("Updated description.");
    expect(result.id).toBe("std_0123456789abcdef0123456789abcdef");
    expect(harness.upsertOperationalRecord).toHaveBeenCalledTimes(1);
    expect(harness.appendAuditLogEntry).toHaveBeenCalledTimes(1);
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "curriculum.standard.updated" })
    );
    expect(client.queries.map((query) => query.text)).toContain("COMMIT");
  });

  it("preserves the existing tenantId when updating", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      curriculumStandardFromRow: vi.fn(async () => standard({ tenantId: tenantExternalKey }))
    });
    const model = createCurriculumWriteModel(harness);

    const result = await model.updateCurriculumStandardInPostgres(
      baseInput({
        createPostgresClient: () => client,
        requestBody: standardInput(),
        standardId: "std_0123456789abcdef0123456789abcdef"
      })
    );

    expect(result.tenantId).toBe(tenantExternalKey);
  });

  it("rejects with curriculum_standard_not_found when no row is returned, and rolls back", async () => {
    const client = createFakeClient({ standardRow: null });
    const harness = createHarness();
    const model = createCurriculumWriteModel(harness);

    await expect(
      model.updateCurriculumStandardInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: standardInput(), standardId: "std_missing" })
      )
    ).rejects.toMatchObject({ status: 404, code: "curriculum_standard_not_found" });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("cross-tenant standard ids resolve to curriculum_standard_not_found because the SQL is tenant-scoped", async () => {
    const client = createFakeClient({ standardRow: null });
    const harness = createHarness();
    const model = createCurriculumWriteModel(harness);

    await expect(
      model.updateCurriculumStandardInPostgres(
        baseInput({
          createPostgresClient: () => client,
          requestBody: standardInput(),
          standardId: "std_from_other_tenant",
          tenantExternalKey: "tenant_other"
        })
      )
    ).rejects.toMatchObject({ status: 404, code: "curriculum_standard_not_found" });
    expect(client.queries[2]?.values).toEqual([tenantUuid, "std_from_other_tenant"]);
  });

  it("rejects with invalid_curriculum_standard_authority when the mapped standard's id does not match the path, and rolls back", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      curriculumStandardFromRow: vi.fn(async () => standard({ id: "std_different" }))
    });
    const model = createCurriculumWriteModel(harness);

    await expect(
      model.updateCurriculumStandardInPostgres(
        baseInput({
          createPostgresClient: () => client,
          requestBody: standardInput(),
          standardId: "std_0123456789abcdef0123456789abcdef"
        })
      )
    ).rejects.toThrow("invalid_curriculum_standard_authority");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rejects with invalid_curriculum_standard_authority when the mapped standard belongs to a different tenant, and rolls back", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      curriculumStandardFromRow: vi.fn(async () => standard({ tenantId: "tenant_other" }))
    });
    const model = createCurriculumWriteModel(harness);

    await expect(
      model.updateCurriculumStandardInPostgres(
        baseInput({
          createPostgresClient: () => client,
          requestBody: standardInput(),
          standardId: "std_0123456789abcdef0123456789abcdef"
        })
      )
    ).rejects.toThrow("invalid_curriculum_standard_authority");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rejects with curriculum_standard_code_exists when a duplicate code is found, and rolls back", async () => {
    const client = createFakeClient({
      duplicateRows: [{ external_key: "std_other", payload: { code: "MATH.5.OA.1" } }]
    });
    const harness = createHarness();
    const model = createCurriculumWriteModel(harness);

    await expect(
      model.updateCurriculumStandardInPostgres(
        baseInput({
          createPostgresClient: () => client,
          requestBody: standardInput({ code: "MATH.5.OA.1" }),
          standardId: "std_0123456789abcdef0123456789abcdef"
        })
      )
    ).rejects.toMatchObject({ status: 409, code: "curriculum_standard_code_exists" });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("does not reject when the only duplicate-code row is the standard being edited", async () => {
    const client = createFakeClient({
      duplicateRows: [{ external_key: "std_0123456789abcdef0123456789abcdef", payload: { code: "MATH.5.OA.1" } }]
    });
    const harness = createHarness();
    const model = createCurriculumWriteModel(harness);

    await expect(
      model.updateCurriculumStandardInPostgres(
        baseInput({
          createPostgresClient: () => client,
          requestBody: standardInput(),
          standardId: "std_0123456789abcdef0123456789abcdef"
        })
      )
    ).resolves.toBeDefined();
  });

  it("never leaks the connection string when authorization fails", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        throw new TestAuthorizationError(401, "session_invalid");
      })
    });
    const model = createCurriculumWriteModel(harness);

    await expect(
      model.updateCurriculumStandardInPostgres(
        baseInput({
          connectionString: "postgres://user:super-secret-password@host/db",
          createPostgresClient: () => client,
          requestBody: standardInput(),
          standardId: "std_0123456789abcdef0123456789abcdef"
        })
      )
    ).rejects.toSatisfy((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      return !message.includes("super-secret-password");
    });
  });

  it("rolls back when authorization fails", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        throw new TestAuthorizationError(401, "session_invalid");
      })
    });
    const model = createCurriculumWriteModel(harness);

    await expect(
      model.updateCurriculumStandardInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: standardInput(), standardId: "std_0123456789abcdef0123456789abcdef" })
      )
    ).rejects.toThrow();
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the standard-lookup query fails", async () => {
    const client = createFakeClient({ throwOn: { standardQuery: true } });
    const harness = createHarness();
    const model = createCurriculumWriteModel(harness);

    await expect(
      model.updateCurriculumStandardInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: standardInput(), standardId: "std_0123456789abcdef0123456789abcdef" })
      )
    ).rejects.toThrow("standard_query_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when curriculumStandardFromRow throws while mapping the existing standard (1st call)", async () => {
    const client = createFakeClient();
    const curriculumStandardFromRow = vi.fn(async () => {
      throw new Error("existing_standard_mapping_failed");
    });
    const harness = createHarness({ curriculumStandardFromRow });
    const model = createCurriculumWriteModel(harness);

    await expect(
      model.updateCurriculumStandardInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: standardInput(), standardId: "std_0123456789abcdef0123456789abcdef" })
      )
    ).rejects.toThrow("existing_standard_mapping_failed");
    expect(harness.curriculumStandardFromRow).toHaveBeenCalledTimes(1);
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the duplicate-code query fails", async () => {
    const client = createFakeClient({ throwOn: { duplicateQuery: true } });
    const harness = createHarness();
    const model = createCurriculumWriteModel(harness);

    await expect(
      model.updateCurriculumStandardInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: standardInput(), standardId: "std_0123456789abcdef0123456789abcdef" })
      )
    ).rejects.toThrow("duplicate_query_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when curriculumStandardFromRow throws while checking duplicates (2nd call)", async () => {
    const client = createFakeClient({
      duplicateRows: [{ external_key: "std_other", payload: { code: "MATH.5.OA.1" } }]
    });
    const curriculumStandardFromRow = vi.fn();
    curriculumStandardFromRow
      .mockImplementationOnce(async () => standard({ id: "std_0123456789abcdef0123456789abcdef" }))
      .mockImplementationOnce(async () => {
        throw new Error("duplicate_mapping_failed");
      });
    const harness = createHarness({ curriculumStandardFromRow });
    const model = createCurriculumWriteModel(harness);

    await expect(
      model.updateCurriculumStandardInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: standardInput(), standardId: "std_0123456789abcdef0123456789abcdef" })
      )
    ).rejects.toThrow("duplicate_mapping_failed");
    expect(harness.curriculumStandardFromRow).toHaveBeenCalledTimes(2);
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when normalizeCurriculumStandardCode throws during the final code normalization (no duplicates, 1st and only call)", async () => {
    const client = createFakeClient();
    const normalizeCurriculumStandardCode = vi.fn(() => {
      throw new Error("normalize_code_failed");
    });
    const harness = createHarness({ normalizeCurriculumStandardCode });
    const model = createCurriculumWriteModel(harness);

    await expect(
      model.updateCurriculumStandardInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: standardInput(), standardId: "std_0123456789abcdef0123456789abcdef" })
      )
    ).rejects.toThrow("normalize_code_failed");
    expect(harness.normalizeCurriculumStandardCode).toHaveBeenCalledTimes(1);
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when normalizeCurriculumStandardCode throws during duplicate-code comparison (1st call, before the final normalization)", async () => {
    const client = createFakeClient({
      duplicateRows: [{ external_key: "std_other", payload: { code: "MATH.5.OA.1" } }]
    });
    const normalizeCurriculumStandardCode = vi.fn(() => {
      throw new Error("duplicate_normalize_code_failed");
    });
    const harness = createHarness({ normalizeCurriculumStandardCode });
    const model = createCurriculumWriteModel(harness);

    await expect(
      model.updateCurriculumStandardInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: standardInput(), standardId: "std_0123456789abcdef0123456789abcdef" })
      )
    ).rejects.toThrow("duplicate_normalize_code_failed");
    expect(harness.normalizeCurriculumStandardCode).toHaveBeenCalledTimes(1);
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the operational record upsert throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      upsertOperationalRecord: vi.fn(async () => {
        throw new Error("upsert_operational_record_failed");
      })
    });
    const model = createCurriculumWriteModel(harness);

    await expect(
      model.updateCurriculumStandardInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: standardInput(), standardId: "std_0123456789abcdef0123456789abcdef" })
      )
    ).rejects.toThrow("upsert_operational_record_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when appendAuditLogEntry throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      appendAuditLogEntry: vi.fn(async () => {
        throw new Error("append_audit_log_failed");
      })
    });
    const model = createCurriculumWriteModel(harness);

    await expect(
      model.updateCurriculumStandardInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: standardInput(), standardId: "std_0123456789abcdef0123456789abcdef" })
      )
    ).rejects.toThrow("append_audit_log_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when tenantExternalKeyToUuid throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      tenantExternalKeyToUuid: vi.fn(async () => {
        throw new Error("tenant_lookup_failed");
      })
    });
    const model = createCurriculumWriteModel(harness);

    await expect(
      model.updateCurriculumStandardInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: standardInput(), standardId: "std_0123456789abcdef0123456789abcdef" })
      )
    ).rejects.toThrow("tenant_lookup_failed");
    expect(client.queries).toHaveLength(0);
  });

  it("propagates requiredSessionProof failures before opening a transaction", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      requiredSessionProof: vi.fn(() => {
        throw new TestAuthorizationError(401, "session_proof_missing");
      })
    });
    const model = createCurriculumWriteModel(harness);

    await expect(
      model.updateCurriculumStandardInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: standardInput(), standardId: "std_0123456789abcdef0123456789abcdef" })
      )
    ).rejects.toMatchObject({ status: 401, code: "session_proof_missing" });
    expect(client.queries).toHaveLength(0);
  });

  it("runs the full sequence of queries and dependency calls in the exact expected order", async () => {
    const tracker = createSequenceTracker();
    const client = createFakeClient({
      duplicateRows: [{ external_key: "std_other", payload: { code: "SCI.5.PS.1" } }]
    });
    const trackedClient: PostgresClientLike & { queries: QueryCall[] } = {
      ...client,
      async query(text: string, values?: readonly unknown[]) {
        tracker.mark(`query:${text.slice(0, 60)}`);
        return client.query(text, values);
      }
    };
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        tracker.mark("authorizeWorkerSessionForRoute");
        return authority();
      }),
      curriculumStandardFromRow: vi.fn(async (row: Record<string, unknown>) => {
        tracker.mark("curriculumStandardFromRow");
        return standard({
          code: ((row.payload as Record<string, unknown> | undefined)?.code as string) ?? "MATH.5.OA.1",
          id: (row.external_key as string) ?? "std_0123456789abcdef0123456789abcdef"
        });
      }),
      normalizeCurriculumStandardCode: vi.fn((code: string) => {
        tracker.mark("normalizeCurriculumStandardCode");
        return code.trim().toUpperCase();
      }),
      upsertOperationalRecord: vi.fn(async () => {
        tracker.mark("upsertOperationalRecord");
      }),
      appendAuditLogEntry: vi.fn(async () => {
        tracker.mark("appendAuditLogEntry");
      })
    });
    const model = createCurriculumWriteModel(harness);

    await model.updateCurriculumStandardInPostgres(
      baseInput({
        createPostgresClient: () => trackedClient,
        requestBody: standardInput(),
        standardId: "std_0123456789abcdef0123456789abcdef"
      })
    );

    expect(tracker.sequence).toEqual([
      "query:BEGIN",
      "query:SELECT set_config('app.tenant_id', $1, true)",
      "authorizeWorkerSessionForRoute",
      "query:\nSELECT records.external_key, records.record_type, records.s",
      "curriculumStandardFromRow",
      "query:\nSELECT records.external_key, records.record_type, records.p",
      "curriculumStandardFromRow",
      "normalizeCurriculumStandardCode",
      "normalizeCurriculumStandardCode",
      "upsertOperationalRecord",
      "appendAuditLogEntry",
      "query:COMMIT"
    ]);
  });
});
