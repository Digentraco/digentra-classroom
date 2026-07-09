import { describe, expect, it, vi } from "vitest";
import {
  auditEntryFromRow,
  auditHashPayload,
  createAuditReadModel,
  type AuditLogRow,
  type AuditReadModelDependencies
} from "./auditReadModel";
import { sha256Hex } from "./cryptoPrimitives";
import type { PostgresClientLike, PostgresQueryResult } from "./postgresTransaction";

type QueryCall = {
  text: string;
  values?: readonly unknown[];
};

type TestConfig = {
  sessionTokenAudience: string;
};

const tenantExternalKey = "tenant_northview";
const tenantUuid = "11111111-1111-1111-1111-111111111111";
const connectionString = "postgres://user:secret@db.example/digentra";
const now = new Date("2026-07-09T12:00:00.000Z");

function request() {
  return new Request("https://api.digentra.example/api/enterprise/audit-log", {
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

  if (text.includes("FROM enterprise_audit_log audit")) {
    return "audit_log";
  }

  return "unknown";
}

type FakeClientOptions = {
  auditRows?: PostgresQueryResult["rows"];
  failOnKind?: string;
  failRollback?: boolean;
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

      if (kind === "audit_log") {
        return { rows: options.auditRows ?? [] };
      }

      return { rows: [] };
    }
  };

  return client;
}

function createModel(options: FakeClientOptions = {}) {
  const events: string[] = [];
  const client = createFakeClient(events, options);
  const dependencies: AuditReadModelDependencies<TestConfig> = {
    authorizeWorkerSessionForRoute: vi.fn(async () => {
      events.push("authorize:audit.read");
      return {};
    }),
    requiredSessionProof: vi.fn(() => "session-proof"),
    serviceName: "digentra-classroom-api",
    tenantExternalKeyToUuid: vi.fn(async () => tenantUuid)
  };

  const model = createAuditReadModel(dependencies);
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

function auditRow(overrides: Partial<AuditLogRow> = {}): AuditLogRow {
  return {
    action: "enterprise.read",
    actor_external_key: "user_admin",
    actor_name: "Ada Admin",
    actor_roles: ["teacher", "unknown_role", "owner"],
    created_at: "2026-07-09T11:00:00.000Z",
    entity_id: "entity_001",
    entity_type: "enterprise",
    external_key: "audit_001",
    hash: "pending",
    ip_address: "203.0.113.10",
    metadata: {
      zeta: "last",
      nested: { ignored: true },
      alpha: true,
      count: 3,
      nullable: null
    },
    previous_hash: "GENESIS",
    request_id: "req_001",
    tenant_external_key: tenantExternalKey,
    user_agent: "Vitest",
    ...overrides
  } as AuditLogRow;
}

async function sealAuditRow(row: AuditLogRow, previousHash: string): Promise<AuditLogRow> {
  const entry = auditEntryFromRow(
    {
      ...row,
      hash: null,
      previous_hash: previousHash
    },
    tenantExternalKey
  );

  return {
    ...row,
    hash: await sha256Hex(JSON.stringify(auditHashPayload(entry, previousHash))),
    previous_hash: previousHash
  };
}

async function sealedAuditRowsNewestFirst(): Promise<AuditLogRow[]> {
  const oldest = await sealAuditRow(
    auditRow({
      created_at: "2026-07-09T10:00:00.000Z",
      external_key: "audit_oldest",
      request_id: "req_oldest"
    }),
    "GENESIS"
  );
  const newest = await sealAuditRow(
    auditRow({
      created_at: "2026-07-09T11:00:00.000Z",
      external_key: "audit_newest",
      request_id: "req_newest"
    }),
    newestPreviousHash(oldest)
  );

  return [newest, oldest];
}

function newestPreviousHash(row: AuditLogRow): string {
  if (!row.hash) {
    throw new Error("missing sealed hash");
  }

  return row.hash;
}

describe("auditReadModel", () => {
  it("reads audit log with tenant RLS before authorization and projection", async () => {
    const sealedRow = await sealAuditRow(auditRow(), "GENESIS");
    const { client, dependencies, events, input, model } = createModel({
      auditRows: [sealedRow]
    });

    const entries = await model.readAuditLogFromPostgres(input);

    expect(events.slice(0, 5)).toEqual([
      "connect",
      "query:BEGIN",
      "query:set_config",
      "authorize:audit.read",
      "query:audit_log"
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
        permission: "audit.read",
        sessionProof: "session-proof",
        tenantExternalKey,
        tenantUuid
      })
    );
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      actorId: "user_admin",
      actorName: "Ada Admin",
      actorRoles: ["teacher", "owner"],
      id: "audit_001",
      tenantId: tenantExternalKey
    });
    expect(Object.keys(entries[0]?.metadata ?? {})).toEqual([
      "alpha",
      "count",
      "nullable",
      "zeta"
    ]);
  });

  it("returns a valid integrity report for a sealed hash chain", async () => {
    const rows = await sealedAuditRowsNewestFirst();
    const { input, model } = createModel({ auditRows: rows });

    const report = await model.readAuditLogIntegrityFromPostgres(input);

    expect(report).toMatchObject({
      checkedAt: expect.any(String),
      latestHash: rows[0]?.hash,
      sealedEntries: 2,
      totalEntries: 2,
      valid: true
    });
  });

  it("fails closed when an audit row belongs to another tenant", async () => {
    const sealedRow = await sealAuditRow(
      auditRow({
        tenant_external_key: "tenant_other"
      }),
      "GENESIS"
    );
    const { input, model } = createModel({ auditRows: [sealedRow] });

    await expect(model.readAuditLogFromPostgres(input)).rejects.toThrow(
      "audit_log_read_model_tenant_mismatch"
    );
  });

  it("reports the first invalid audit hash chain entry", async () => {
    const rows = await sealedAuditRowsNewestFirst();
    const tamperedRows = [
      {
        ...rows[0],
        previous_hash: "tampered_previous_hash"
      },
      rows[1]
    ];
    const { input, model } = createModel({ auditRows: tamperedRows });

    await expect(model.readAuditLogIntegrityFromPostgres(input)).resolves.toMatchObject({
      firstInvalidEntryId: "audit_newest",
      firstInvalidReason: "Audit entry previous hash does not match the chain.",
      sealedEntries: 1,
      totalEntries: 2,
      valid: false
    });
  });

  it("rolls back database failures without logging the connection string", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { client, input, model } = createModel({
      failOnKind: "audit_log",
      failRollback: true
    });

    await expect(model.readAuditLogFromPostgres(input)).rejects.toThrow("simulated failure");

    expect(client.queries.map((call) => queryKind(call.text))).toContain("ROLLBACK");
    expect(errorSpy.mock.calls.flat().join("\n")).toContain(
      "audit_log_read_model_rollback_failed"
    );
    expect(errorSpy.mock.calls.flat().join("\n")).not.toContain(connectionString);
    errorSpy.mockRestore();
  });
});
