import { describe, expect, it, vi } from "vitest";
import {
  createTrustReadinessReadModel,
  type TrustReadinessReadModelDependencies
} from "./trustReadinessReadModel";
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

type TestTenantProfile = {
  name: string;
  tenantId: string;
};

type TestCounts = {
  activeTeachers: number;
};

const tenantExternalKey = "tenant_northview";
const tenantUuid = "11111111-1111-1111-1111-111111111111";
const connectionString = "postgres://user:secret@db.example/digentra";
const now = new Date("2026-07-09T12:00:00.000Z");

function request() {
  return new Request("https://api.digentra.example/api/enterprise/procurement-readiness", {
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

  if (text.includes("SELECT external_key, name, settings")) {
    return "tenant_profile";
  }

  if (text.includes("active_teachers")) {
    return "identity_counts";
  }

  if (text.includes("ORDER BY record_type ASC")) {
    return "procurement_operational";
  }

  if (text.includes("enterprise_organization_units unit")) {
    return "organization_units";
  }

  if (text.includes("SELECT settings") && text.includes("FROM enterprise_tenants")) {
    return "launch_policy";
  }

  if (text.includes("record_type = 'launch_work_order'")) {
    return "launch_work_orders";
  }

  if (text.includes("record_type = 'sso_claim_mapping'")) {
    return "sso_mappings";
  }

  if (text.includes("active_staff_sessions")) {
    return "active_staff_sessions";
  }

  if (text.includes("blocked_session_attempts")) {
    return "sso_audit_signals";
  }

  if (text.includes("FROM enterprise_audit_log audit")) {
    return "audit_log";
  }

  if (text.includes("payload_integrity_version") && text.includes("record_type = ANY")) {
    return "idp_directory";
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
  const dependencies: TrustReadinessReadModelDependencies<
    TestConfig,
    TestAuthority,
    TestTenantProfile,
    TestCounts,
    Record<string, unknown>,
    Record<string, unknown>,
    Record<string, unknown>,
    Record<string, unknown>,
    Record<string, unknown>,
    Record<string, unknown>,
    Record<string, unknown>,
    Record<string, unknown>,
    Record<string, unknown>,
    Record<string, unknown>,
    Record<string, unknown>,
    Record<string, unknown>
  > = {
    authorizeWorkerSessionForRoute: vi.fn(async ({ permission }) => {
      events.push(`authorize:${permission}`);
      return { userId: "user_admin" };
    }),
    buildEnterpriseIncidentQueueSummary: vi.fn(() => ({ incidentQueue: true })),
    buildEnterpriseTrustEvidencePacketFromPostgres: vi.fn(() => ({ trustEvidence: true })),
    buildIdpDirectoryReadinessSummaryFromPostgres: vi.fn(async () => ({ idp: true })),
    buildLaunchWorkOrderQueueSummary: vi.fn(() => ({ launchWorkOrders: true })),
    buildProcurementReadinessPacket: vi.fn(() => ({ procurement: true })),
    buildSsoReadinessSummaryFromPostgres: vi.fn(() => ({ sso: true })),
    enterpriseIncidentFromRow: vi.fn((row) => ({ incident: row })),
    enterpriseIncidentRowFromQueryRow: vi.fn((row) => ({ incidentRow: row })),
    launchOperationsPolicyFromRow: vi.fn((row) => ({ policy: row })),
    launchOperationsPolicyReadModelSql: "SELECT settings\nFROM enterprise_tenants",
    launchWorkOrderFromRow: vi.fn((row) => ({ workOrder: row })),
    launchWorkOrderOrganizationUnitsSql:
      "SELECT unit.external_key FROM enterprise_organization_units unit",
    launchWorkOrderQueueReadModelSql:
      "SELECT external_key FROM enterprise_operational_records WHERE record_type = 'launch_work_order'",
    launchWorkOrderRowFromQueryRow: vi.fn((row) => ({ workOrderRow: row })),
    procurementOperationalCountsFromRows: vi.fn(() => ({ activeTeachers: 2 })),
    procurementTenantProfileFromRow: vi.fn(() => ({
      name: "Northview",
      tenantId: tenantExternalKey
    })),
    requiredSessionProof: vi.fn(() => "session-proof"),
    serviceName: "digentra-classroom-api",
    tenantExternalKeyToUuid: vi.fn(async () => tenantUuid),
    workerOrganizationUnitFromRow: vi.fn((row) => ({ organizationUnit: row }))
  };

  const model = createTrustReadinessReadModel(dependencies);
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

describe("trustReadinessReadModel", () => {
  it("reads procurement readiness with tenant RLS before authorization and trust projections", async () => {
    const { client, dependencies, events, input, model } = createModel({
      rows: {
        identity_counts: [{ active_teachers: 2 }],
        launch_policy: [{ settings: {} }],
        organization_units: [{ external_key: "district_001" }]
      }
    });

    const packet = await model.readProcurementReadinessFromPostgres(input);

    expect(packet).toEqual({ procurement: true });
    expect(events.slice(0, 5)).toEqual([
      "connect",
      "query:BEGIN",
      "query:set_config",
      "authorize:enterprise.read",
      "query:tenant_profile"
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
        permission: "enterprise.read",
        sessionProof: "session-proof",
        tenantExternalKey,
        tenantUuid
      })
    );
    expect(client.queries.find((call) => queryKind(call.text) === "procurement_operational")?.values).toEqual([
      tenantUuid,
      expect.arrayContaining(["service_health_check", "sso_claim_mapping", "idp_directory_sync_run"])
    ]);
    expect(dependencies.buildLaunchWorkOrderQueueSummary).toHaveBeenCalledWith(
      expect.objectContaining({
        authority: { userId: "user_admin" },
        tenantExternalKey
      })
    );
    expect(dependencies.buildProcurementReadinessPacket).toHaveBeenCalledWith(
      expect.objectContaining({
        counts: { activeTeachers: 2 },
        tenantExternalKey,
        tenantProfile: {
          name: "Northview",
          tenantId: tenantExternalKey
        }
      })
    );
  });

  it("reads SSO readiness with enterprise.read and bounded SSO sources", async () => {
    const { client, dependencies, input, model } = createModel({
      rows: {
        active_staff_sessions: [{ active_staff_sessions: 3 }],
        sso_audit_signals: [{ blocked_session_attempts: 1 }],
        sso_mappings: [{ external_key: "mapping_admin", payload: { status: "enabled" } }]
      }
    });

    await expect(model.readSsoReadinessFromPostgres(input)).resolves.toEqual({ sso: true });

    expect(dependencies.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "enterprise.read" })
    );
    expect(client.queries.map((call) => queryKind(call.text))).toEqual([
      "BEGIN",
      "set_config",
      "tenant_profile",
      "sso_mappings",
      "active_staff_sessions",
      "sso_audit_signals",
      "COMMIT"
    ]);
    expect(dependencies.buildSsoReadinessSummaryFromPostgres).toHaveBeenCalledWith(
      expect.objectContaining({
        activeStaffSessions: 3,
        mappingRows: [{ external_key: "mapping_admin", payload: { status: "enabled" } }],
        tenantExternalKey
      })
    );
  });

  it("reads IdP directory readiness with bounded record types", async () => {
    const { client, dependencies, input, model } = createModel({
      rows: {
        idp_directory: [{ external_key: "run_001", record_type: "idp_directory_sync_run" }]
      }
    });

    await expect(model.readIdpDirectoryReadinessFromPostgres(input)).resolves.toEqual({
      idp: true
    });

    expect(dependencies.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "enterprise.read" })
    );
    expect(client.queries.find((call) => queryKind(call.text) === "idp_directory")?.values).toEqual([
      tenantUuid,
      ["idp_directory_sync_job", "idp_directory_sync_run", "idp_directory_event"]
    ]);
    expect(dependencies.buildIdpDirectoryReadinessSummaryFromPostgres).toHaveBeenCalledWith({
      rows: [{ external_key: "run_001", record_type: "idp_directory_sync_run" }],
      tenantExternalKey
    });
  });

  it("reads trust evidence with reports.export authority", async () => {
    const { dependencies, events, input, model } = createModel();

    await expect(model.readTrustEvidenceFromPostgres(input)).resolves.toEqual({
      trustEvidence: true
    });

    expect(events).toContain("authorize:reports.export");
    expect(dependencies.buildEnterpriseTrustEvidencePacketFromPostgres).toHaveBeenCalledWith(
      expect.objectContaining({
        counts: { activeTeachers: 2 },
        tenantExternalKey
      })
    );
  });

  it("rolls back database failures without logging the connection string", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { client, input, model } = createModel({
      failOnKind: "procurement_operational",
      failRollback: true
    });

    await expect(model.readProcurementReadinessFromPostgres(input)).rejects.toThrow(
      "simulated failure"
    );

    expect(client.queries.map((call) => queryKind(call.text))).toContain("ROLLBACK");
    expect(errorSpy.mock.calls.flat().join("\n")).toContain(
      "procurement_readiness_read_model_rollback_failed"
    );
    expect(errorSpy.mock.calls.flat().join("\n")).not.toContain(connectionString);
    errorSpy.mockRestore();
  });
});
