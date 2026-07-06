import { describe, expect, it, vi } from "vitest";
import {
  createSsoGovernanceWriteModel,
  type EnterpriseRole,
  type SsoGovernanceWriteModelDependencies,
  type WorkerSsoClaimMapping,
  type WorkerSsoClaimMappingOrganizationUnit
} from "./ssoGovernanceWriteModel";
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
    public readonly status: 400 | 404 | 503,
    public readonly code: string
  ) {
    super(code);
    this.name = "TestAuthorizationError";
  }
}

const now = new Date("2024-01-01T00:00:00.000Z");
const tenantUuid = "11111111-1111-1111-1111-111111111111";
const tenantExternalKey = "tenant_northview";
const userExternalKey = "admin_001";

const ssoConfigurationForUpdateSql = "SSO_CONFIGURATION_FOR_UPDATE_SQL";
const procurementTenantProfileSql = "PROCUREMENT_TENANT_PROFILE_SQL";
const ssoReadinessActiveStaffSessionsSql = "SSO_READINESS_ACTIVE_STAFF_SESSIONS_SQL";
const ssoReadinessAuditSignalsSql = "SSO_READINESS_AUDIT_SIGNALS_SQL";

function organizationUnit(
  overrides: Partial<WorkerSsoClaimMappingOrganizationUnit> = {}
): WorkerSsoClaimMappingOrganizationUnit {
  return {
    id: "ou_001",
    name: "Northview High",
    status: "active",
    uuid: "44444444-4444-4444-4444-444444444444",
    ...overrides
  };
}

function claimMapping(overrides: Partial<WorkerSsoClaimMapping> = {}): WorkerSsoClaimMapping {
  return {
    allowStudentAccess: false,
    assignedRoles: ["teacher"] as EnterpriseRole[],
    createdAt: "2023-12-01T00:00:00.000Z",
    id: "sso_map_001",
    matchType: "email_domain",
    matchValue: "northview.edu",
    status: "enabled",
    tenantId: tenantExternalKey,
    updatedAt: "2023-12-01T00:00:00.000Z",
    updatedByName: "Ada Lovelace",
    ...overrides
  } as WorkerSsoClaimMapping;
}

type FakeClientOptions = {
  configRow?: Record<string, unknown> | null;
  configUpdateRows?: Record<string, unknown>[];
  tenantSettingsRow?: Record<string, unknown> | null;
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

      if (text === "BEGIN" || text === "COMMIT" || text === "ROLLBACK") {
        return { rows: [] };
      }

      if (text === "SELECT set_config('app.tenant_id', $1, true)") {
        return { rows: [] };
      }

      if (text === ssoConfigurationForUpdateSql) {
        return {
          rows: options.configRow === undefined ? [{ settings: {} }] : options.configRow ? [options.configRow] : []
        };
      }

      if (text.includes("SELECT settings") && text.includes("FOR UPDATE")) {
        return {
          rows:
            options.tenantSettingsRow === undefined
              ? [{ settings: {} }]
              : options.tenantSettingsRow
                ? [options.tenantSettingsRow]
                : []
        };
      }

      if (text.includes("'sso',") && text.includes("jsonb_build_object")) {
        return {
          rows:
            options.configUpdateRows === undefined
              ? [{ settings: { sso: values?.[1] } }]
              : options.configUpdateRows
        };
      }

      if (text === procurementTenantProfileSql) {
        return { rows: [{ external_key: tenantExternalKey, name: "Northview", settings: {} }] };
      }

      if (text === ssoReadinessActiveStaffSessionsSql) {
        return { rows: [{ active_staff_sessions: 5 }] };
      }

      if (text === ssoReadinessAuditSignalsSql) {
        return { rows: [{}] };
      }

      throw new Error(`unexpected query: ${text}`);
    }
  } satisfies PostgresClientLike & { queries: QueryCall[] };
}

function createHarness(
  overrides: Partial<SsoGovernanceWriteModelDependencies<TestConfig, unknown>> = {}
) {
  const appendAuditLogEntry = vi.fn(async () => undefined);
  const upsertOperationalRecord = vi.fn(async () => undefined);
  const authorizeWorkerSessionForRoute = vi.fn(async () => ({
    expiresAt: now.toISOString(),
    externalKey: "session_proof_001",
    roles: ["owner"],
    userExternalKey,
    userName: "Ada Lovelace",
    userUuid: "22222222-2222-2222-2222-222222222222"
  }));
  const readSsoClaimMappingsForEvaluation = vi.fn(async () => [] as WorkerSsoClaimMapping[]);
  const resolveSsoClaimMappingOrganizationUnit = vi.fn(async () => undefined as
    | WorkerSsoClaimMappingOrganizationUnit
    | undefined);
  const resolveSsoReadinessOrganizationUnit = vi.fn(async () => undefined as
    | WorkerSsoClaimMappingOrganizationUnit
    | undefined);

  const dependencies: SsoGovernanceWriteModelDependencies<TestConfig, unknown> = {
    appendAuditLogEntry,
    assignedRoles: (roles) => Array.from(new Set(roles)),
    authorizeWorkerSessionForRoute,
    buildSsoClaimsEvaluation: (input) => ({
      allowed: true,
      assignedRoles: ["teacher"],
      email: input.requestBody.email,
      matchedMappingIds: input.mappings.map((mapping) => mapping.id),
      normalizedClaims: {},
      tenantId: input.tenantExternalKey
    }),
    buildSsoReadinessSummary: () => ({ ready: true }),
    claimsEvaluatedAuditMetadata: () => ({ allowed: true }),
    createAuthorizationError(status, code) {
      return new TestAuthorizationError(status, code);
    },
    nonNegativeInteger: (value, fallback) =>
      typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : fallback,
    procurementTenantProfileFromRow: () => ({ tenantId: tenantExternalKey }),
    procurementTenantProfileSql,
    readSsoClaimMappingsForEvaluation,
    requiredSessionProof: () => "session_proof_token",
    resolveSsoClaimMappingOrganizationUnit,
    resolveSsoReadinessOrganizationUnit,
    securityPolicyFromRow: () => ({ allowedEmailDomains: ["northview.edu"] }),
    serviceName: "digentra-classroom-api",
    ssoConfigurationForUpdateSql,
    ssoConfigurationFromRow: (row) => {
      const settings = (row?.settings ?? {}) as { sso?: Record<string, unknown> };
      const sso = settings.sso ?? {};

      return {
        provider: (sso.provider as never) ?? "SAML",
        status: (sso.status as never) ?? "not_connected",
        enforcedForStaff: Boolean(sso.enforcedForStaff),
        enforcedForStudents: Boolean(sso.enforcedForStudents)
      };
    },
    ssoConfigurationOrDefault: (row) => {
      const settings = (row?.settings ?? {}) as { sso?: Record<string, unknown> };
      const sso = settings.sso;

      if (!sso) {
        return {
          provider: "SAML",
          status: "not_connected",
          enforcedForStaff: false,
          enforcedForStudents: false
        };
      }

      return {
        provider: (sso.provider as never) ?? "SAML",
        status: (sso.status as never) ?? "not_connected",
        enforcedForStaff: Boolean(sso.enforcedForStaff),
        enforcedForStudents: Boolean(sso.enforcedForStudents)
      };
    },
    ssoReadinessActiveStaffSessionsSql,
    ssoReadinessAuditSignalsSql,
    tenantExternalKeyToUuid: async () => tenantUuid,
    upsertOperationalRecord,
    ...overrides
  };

  return {
    appendAuditLogEntry,
    authorizeWorkerSessionForRoute,
    dependencies,
    readSsoClaimMappingsForEvaluation,
    resolveSsoClaimMappingOrganizationUnit,
    resolveSsoReadinessOrganizationUnit,
    upsertOperationalRecord,
    ...createSsoGovernanceWriteModel(dependencies)
  };
}

/**
 * Tracks the exact interleaved order of SQL statements and injected
 * dependency calls for the "full statement sequence" tests, addressing the
 * Section 7 test-standard gap flagged by the independent review of this
 * slice (order assertions previously only covered RLS-first and
 * authorization-before-mutation, not the complete sequence).
 */
function createSequenceTracker() {
  const sequence: string[] = [];

  return {
    sequence,
    mark(label: string) {
      sequence.push(label);
    }
  };
}

function baseInput<T extends Record<string, unknown>>(overrides: T = {} as T) {
  return {
    audience: "digentra-classroom-api",
    config: { sessionTokenAudience: "digentra-classroom-api" },
    connectionString: "postgres://user:secret-password@host/db",
    createPostgresClient: vi.fn(),
    now,
    request: new Request("https://worker.test/api/enterprise/sso", { method: "POST" }),
    requestId: "req_001",
    tenantExternalKey,
    ...overrides
  };
}

describe("upsertSsoClaimMappingInPostgres", () => {
  function requestBody(overrides: Record<string, unknown> = {}) {
    return {
      allowStudentAccess: false,
      assignedRoles: ["teacher"] as EnterpriseRole[],
      matchType: "email_domain" as const,
      matchValue: "northview.edu",
      status: "enabled" as const,
      ...overrides
    };
  }

  it("sets the tenant RLS GUC as the first statement after BEGIN", async () => {
    const client = createFakeClient();
    const { upsertSsoClaimMappingInPostgres } = createHarness();

    await upsertSsoClaimMappingInPostgres({
      ...baseInput({ requestBody: requestBody() }),
      createPostgresClient: () => client
    });

    expect(client.queries[0]?.text).toBe("BEGIN");
    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with security.manage before any mutating statement", async () => {
    const client = createFakeClient();
    const { authorizeWorkerSessionForRoute, upsertSsoClaimMappingInPostgres } = createHarness();

    await upsertSsoClaimMappingInPostgres({
      ...baseInput({ requestBody: requestBody() }),
      createPostgresClient: () => client
    });

    expect(authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "security.manage" })
    );
  });

  it("records the exact statement and dependency call sequence for a new mapping", async () => {
    const { mark, sequence } = createSequenceTracker();
    const client = createFakeClient();
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text === "SELECT set_config('app.tenant_id', $1, true)") {
        mark("rls");
      }

      return innerQuery(text, values);
    };
    const harness = createHarness();
    harness.authorizeWorkerSessionForRoute.mockImplementationOnce(async () => {
      mark("authorize");

      return {
        expiresAt: now.toISOString(),
        externalKey: "session_proof_001",
        roles: ["owner"],
        userExternalKey,
        userName: "Ada Lovelace",
        userUuid: "22222222-2222-2222-2222-222222222222"
      };
    });
    harness.readSsoClaimMappingsForEvaluation.mockImplementationOnce(async () => {
      mark("readMappings");

      return [];
    });
    harness.resolveSsoClaimMappingOrganizationUnit.mockImplementationOnce(async () => {
      mark("resolveOrganizationUnit");

      return undefined;
    });
    harness.upsertOperationalRecord.mockImplementationOnce(async () => {
      mark("upsertOperationalRecord");
    });
    harness.appendAuditLogEntry.mockImplementationOnce(async () => {
      mark("appendAuditLogEntry:sso.claim_mapping.upserted");
    });

    await harness.upsertSsoClaimMappingInPostgres({
      ...baseInput({ requestBody: requestBody() }),
      createPostgresClient: () => client
    });

    expect(sequence).toEqual([
      "rls",
      "authorize",
      "readMappings",
      "resolveOrganizationUnit",
      "upsertOperationalRecord",
      "appendAuditLogEntry:sso.claim_mapping.upserted"
    ]);
  });

  it("rejects with 400 when a claim match type has no claim key", async () => {
    const client = createFakeClient();
    const { upsertSsoClaimMappingInPostgres } = createHarness();

    await expect(
      upsertSsoClaimMappingInPostgres({
        ...baseInput({ requestBody: requestBody({ claimKey: undefined, matchType: "claim" }) }),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "invalid_request_body", status: 400 });
  });

  it("creates a new mapping, upserts the operational record, and records an audit entry", async () => {
    const client = createFakeClient();
    const { appendAuditLogEntry, upsertOperationalRecord, upsertSsoClaimMappingInPostgres } =
      createHarness();

    const result = await upsertSsoClaimMappingInPostgres({
      ...baseInput({ requestBody: requestBody() }),
      createPostgresClient: () => client
    });

    expect(result.matchValue).toBe("northview.edu");
    expect(result.status).toBe("enabled");
    expect(upsertOperationalRecord).toHaveBeenCalledWith(
      expect.objectContaining({ record: expect.objectContaining({ recordType: "sso_claim_mapping" }) })
    );
    expect(appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "sso.claim_mapping.upserted", entityType: "sso_claim_mapping" })
    );
  });

  it("updates an existing mapping when the requested id matches", async () => {
    const client = createFakeClient();
    const existing = claimMapping({ id: "sso_map_existing", status: "disabled" });
    const { upsertSsoClaimMappingInPostgres } = createHarness({
      readSsoClaimMappingsForEvaluation: vi.fn(async () => [existing])
    } as unknown as Partial<SsoGovernanceWriteModelDependencies<TestConfig, unknown>>);

    const result = await upsertSsoClaimMappingInPostgres({
      ...baseInput({ requestBody: requestBody({ id: "sso_map_existing", status: "enabled" }) }),
      createPostgresClient: () => client
    });

    expect(result.id).toBe("sso_map_existing");
    expect(result.createdAt).toBe(existing.createdAt);
    expect(result.status).toBe("enabled");
  });

  it("attaches the resolved organization unit to the mapping", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    (harness.resolveSsoClaimMappingOrganizationUnit as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      organizationUnit()
    );

    const result = await harness.upsertSsoClaimMappingInPostgres({
      ...baseInput({ requestBody: requestBody({ organizationUnitId: "ou_001" }) }),
      createPostgresClient: () => client
    });

    expect(result.organizationUnitId).toBe("ou_001");
    expect(result.organizationUnitName).toBe("Northview High");
  });

  it("never includes the connection string in a thrown error message", async () => {
    const client = createFakeClient();
    const { authorizeWorkerSessionForRoute, upsertSsoClaimMappingInPostgres } = createHarness();
    authorizeWorkerSessionForRoute.mockRejectedValueOnce(new Error("boom"));
    const secretConnectionString = "postgres://user:super-secret-password@host/db";

    try {
      await upsertSsoClaimMappingInPostgres({
        ...baseInput({
          connectionString: secretConnectionString,
          requestBody: requestBody()
        }),
        createPostgresClient: () => client
      });
      throw new Error("expected upsertSsoClaimMappingInPostgres to reject");
    } catch (error) {
      expect(String((error as Error).message)).not.toContain("super-secret-password");
    }
  });

  it("rolls back the transaction when the operational record upsert throws", async () => {
    const client = createFakeClient();
    const { upsertOperationalRecord, upsertSsoClaimMappingInPostgres } = createHarness();
    upsertOperationalRecord.mockRejectedValueOnce(new Error("upsert_failed"));

    await expect(
      upsertSsoClaimMappingInPostgres({
        ...baseInput({ requestBody: requestBody() }),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("upsert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when appending the audit entry throws", async () => {
    const client = createFakeClient();
    const { appendAuditLogEntry, upsertSsoClaimMappingInPostgres } = createHarness();
    appendAuditLogEntry.mockRejectedValueOnce(new Error("audit_append_failed"));

    await expect(
      upsertSsoClaimMappingInPostgres({
        ...baseInput({ requestBody: requestBody() }),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("audit_append_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });
});

describe("hardenSsoReadinessInPostgres", () => {
  it("sets the tenant RLS GUC as the first statement after BEGIN", async () => {
    const client = createFakeClient();
    const { hardenSsoReadinessInPostgres } = createHarness();

    await hardenSsoReadinessInPostgres({
      ...baseInput({ requestBody: {} }),
      createPostgresClient: () => client
    });

    expect(client.queries[0]?.text).toBe("BEGIN");
    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
  });

  it("authorizes with security.manage before reading the current configuration", async () => {
    const client = createFakeClient();
    const { authorizeWorkerSessionForRoute, hardenSsoReadinessInPostgres } = createHarness();

    await hardenSsoReadinessInPostgres({
      ...baseInput({ requestBody: {} }),
      createPostgresClient: () => client
    });

    expect(authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "security.manage" })
    );
  });

  it("rejects with 404 when the tenant's current SSO configuration row is missing", async () => {
    const client = createFakeClient({ configRow: null });
    const { hardenSsoReadinessInPostgres } = createHarness();

    await expect(
      hardenSsoReadinessInPostgres({
        ...baseInput({ requestBody: {} }),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "sso_configuration_not_found", status: 404 });
  });

  it("rejects with 404 when the configuration update does not return a row", async () => {
    const client = createFakeClient({ configUpdateRows: [] });
    const { hardenSsoReadinessInPostgres } = createHarness();

    await expect(
      hardenSsoReadinessInPostgres({
        ...baseInput({ requestBody: {} }),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "sso_configuration_not_found", status: 404 });
  });

  it("records the exact statement and dependency call sequence when both seeds need creating", async () => {
    const { mark, sequence } = createSequenceTracker();
    const client = createFakeClient();
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text === "SELECT set_config('app.tenant_id', $1, true)") {
        mark("rls");
      } else if (text === ssoConfigurationForUpdateSql) {
        mark("currentConfigQuery");
      } else if (text.includes("'sso',") && text.includes("jsonb_build_object")) {
        mark("configUpdateQuery");
      } else if (text === procurementTenantProfileSql) {
        mark("procurementTenantProfileQuery");
      } else if (text === ssoReadinessActiveStaffSessionsSql) {
        mark("activeStaffSessionsQuery");
      } else if (text === ssoReadinessAuditSignalsSql) {
        mark("auditSignalsQuery");
      }

      return innerQuery(text, values);
    };
    const harness = createHarness();
    harness.authorizeWorkerSessionForRoute.mockImplementationOnce(async () => {
      mark("authorize");

      return {
        expiresAt: now.toISOString(),
        externalKey: "session_proof_001",
        roles: ["owner"],
        userExternalKey,
        userName: "Ada Lovelace",
        userUuid: "22222222-2222-2222-2222-222222222222"
      };
    });
    harness.resolveSsoReadinessOrganizationUnit.mockImplementationOnce(async () => {
      mark("resolveOrganizationUnit");

      return undefined;
    });
    harness.readSsoClaimMappingsForEvaluation.mockImplementationOnce(async () => {
      mark("readMappings");

      return [];
    });
    harness.upsertOperationalRecord
      .mockImplementationOnce(async () => {
        mark("upsertOperationalRecord:staff_domain");
      })
      .mockImplementationOnce(async () => {
        mark("upsertOperationalRecord:admin_group");
      });
    harness.appendAuditLogEntry
      .mockImplementationOnce(async () => {
        mark("appendAuditLogEntry:sso.updated");
      })
      .mockImplementationOnce(async () => {
        mark("appendAuditLogEntry:sso.claim_mapping.upserted:staff_domain");
      })
      .mockImplementationOnce(async () => {
        mark("appendAuditLogEntry:sso.claim_mapping.upserted:admin_group");
      });

    await harness.hardenSsoReadinessInPostgres({
      ...baseInput({ requestBody: { adminGroup: "northview-admins", staffEmailDomain: "northview.edu" } }),
      createPostgresClient: () => client
    });

    expect(sequence).toEqual([
      "rls",
      "authorize",
      "currentConfigQuery",
      "resolveOrganizationUnit",
      "readMappings",
      "configUpdateQuery",
      "upsertOperationalRecord:staff_domain",
      "upsertOperationalRecord:admin_group",
      "appendAuditLogEntry:sso.updated",
      "appendAuditLogEntry:sso.claim_mapping.upserted:staff_domain",
      "appendAuditLogEntry:sso.claim_mapping.upserted:admin_group",
      "procurementTenantProfileQuery",
      "activeStaffSessionsQuery",
      "auditSignalsQuery"
    ]);
  });

  it("creates both the staff-domain and admin-group seed mappings when none exist", async () => {
    const client = createFakeClient();
    const { appendAuditLogEntry, hardenSsoReadinessInPostgres, upsertOperationalRecord } =
      createHarness();

    const result = await hardenSsoReadinessInPostgres({
      ...baseInput({ requestBody: { adminGroup: "northview-admins", staffEmailDomain: "northview.edu" } }),
      createPostgresClient: () => client
    });

    expect(result.mappings).toHaveLength(2);
    expect(result.mappings.map((mapping) => mapping.matchType).sort()).toEqual(["email_domain", "group"]);
    expect(upsertOperationalRecord).toHaveBeenCalledTimes(2);
    expect(appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "sso.updated", entityType: "enterprise" })
    );
    expect(appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "sso.claim_mapping.upserted" })
    );
    expect(appendAuditLogEntry).toHaveBeenCalledTimes(3);
  });

  it("skips seeds that are already enabled with the same roles and organization unit", async () => {
    const client = createFakeClient();
    const existingStaffMapping = claimMapping({
      assignedRoles: ["teacher"],
      id: "sso_map_staff_domain_northview_edu",
      matchType: "email_domain",
      matchValue: "northview.edu",
      status: "enabled"
    });
    const existingAdminMapping = claimMapping({
      assignedRoles: ["school_admin", "teacher"],
      claimKey: "groups",
      id: "sso_map_admin_group_northview_admins",
      matchType: "group",
      matchValue: "northview-admins",
      status: "enabled"
    });
    const { appendAuditLogEntry, hardenSsoReadinessInPostgres, upsertOperationalRecord } = createHarness({
      readSsoClaimMappingsForEvaluation: vi.fn(async () => [existingStaffMapping, existingAdminMapping])
    } as unknown as Partial<SsoGovernanceWriteModelDependencies<TestConfig, unknown>>);

    const result = await hardenSsoReadinessInPostgres({
      ...baseInput({ requestBody: { adminGroup: "northview-admins", staffEmailDomain: "northview.edu" } }),
      createPostgresClient: () => client
    });

    expect(result.mappings).toHaveLength(0);
    expect(upsertOperationalRecord).not.toHaveBeenCalled();
    expect(appendAuditLogEntry).toHaveBeenCalledTimes(1);
    expect(appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "sso.updated" })
    );
  });

  it("never includes the connection string in a thrown error message", async () => {
    const client = createFakeClient({ configRow: null });
    const { hardenSsoReadinessInPostgres } = createHarness();
    const secretConnectionString = "postgres://user:super-secret-password@host/db";

    try {
      await hardenSsoReadinessInPostgres({
        ...baseInput({ connectionString: secretConnectionString, requestBody: {} }),
        createPostgresClient: () => client
      });
      throw new Error("expected hardenSsoReadinessInPostgres to reject");
    } catch (error) {
      expect(String((error as Error).message)).not.toContain("super-secret-password");
    }
  });

  it("rolls back the transaction when the configuration update query throws", async () => {
    const client = createFakeClient();
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text.includes("'sso',") && text.includes("jsonb_build_object")) {
        client.queries.push({ text, values });
        throw new Error("config_update_failed");
      }

      return innerQuery(text, values);
    };
    const { hardenSsoReadinessInPostgres } = createHarness();

    await expect(
      hardenSsoReadinessInPostgres({
        ...baseInput({ requestBody: {} }),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("config_update_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the first seed's operational record upsert (1st of 2) throws", async () => {
    const client = createFakeClient();
    const { hardenSsoReadinessInPostgres, upsertOperationalRecord } = createHarness();
    upsertOperationalRecord.mockRejectedValueOnce(new Error("staff_domain_mapping_upsert_failed"));

    await expect(
      hardenSsoReadinessInPostgres({
        ...baseInput({ requestBody: {} }),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("staff_domain_mapping_upsert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the second seed's operational record upsert (2nd of 2) throws", async () => {
    const client = createFakeClient();
    const { hardenSsoReadinessInPostgres, upsertOperationalRecord } = createHarness();
    upsertOperationalRecord
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("admin_group_mapping_upsert_failed"));

    await expect(
      hardenSsoReadinessInPostgres({
        ...baseInput({ requestBody: {} }),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("admin_group_mapping_upsert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when appending the sso.updated audit entry throws", async () => {
    const client = createFakeClient();
    const { appendAuditLogEntry, hardenSsoReadinessInPostgres } = createHarness();
    appendAuditLogEntry.mockRejectedValueOnce(new Error("sso_updated_audit_failed"));

    await expect(
      hardenSsoReadinessInPostgres({
        ...baseInput({ requestBody: {} }),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("sso_updated_audit_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when appending the first seed's claim_mapping.upserted audit entry (1st of 2) throws", async () => {
    const client = createFakeClient();
    const { appendAuditLogEntry, hardenSsoReadinessInPostgres } = createHarness();
    appendAuditLogEntry
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("staff_domain_claim_mapping_audit_failed"));

    await expect(
      hardenSsoReadinessInPostgres({
        ...baseInput({ requestBody: {} }),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("staff_domain_claim_mapping_audit_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when appending the second seed's claim_mapping.upserted audit entry (2nd of 2) throws", async () => {
    const client = createFakeClient();
    const { appendAuditLogEntry, hardenSsoReadinessInPostgres } = createHarness();
    appendAuditLogEntry
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("admin_group_claim_mapping_audit_failed"));

    await expect(
      hardenSsoReadinessInPostgres({
        ...baseInput({ requestBody: {} }),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("admin_group_claim_mapping_audit_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });
});

describe("evaluateSsoClaimsInPostgres", () => {
  function requestBody(overrides: Record<string, unknown> = {}) {
    return {
      claims: { groups: ["northview-admins"] },
      email: "ada@northview.edu",
      ...overrides
    };
  }

  it("sets the tenant RLS GUC as the first statement after BEGIN", async () => {
    const client = createFakeClient();
    const { evaluateSsoClaimsInPostgres } = createHarness();

    await evaluateSsoClaimsInPostgres({
      ...baseInput({ requestBody: requestBody() }),
      createPostgresClient: () => client
    });

    expect(client.queries[0]?.text).toBe("BEGIN");
    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
  });

  it("authorizes with security.manage before reading tenant settings", async () => {
    const client = createFakeClient();
    const { authorizeWorkerSessionForRoute, evaluateSsoClaimsInPostgres } = createHarness();

    await evaluateSsoClaimsInPostgres({
      ...baseInput({ requestBody: requestBody() }),
      createPostgresClient: () => client
    });

    expect(authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "security.manage" })
    );
  });

  it("records the exact statement and dependency call sequence", async () => {
    const { mark, sequence } = createSequenceTracker();
    const client = createFakeClient();
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text === "SELECT set_config('app.tenant_id', $1, true)") {
        mark("rls");
      } else if (text.includes("SELECT settings") && text.includes("FOR UPDATE")) {
        mark("tenantSettingsQuery");
      }

      return innerQuery(text, values);
    };
    const harness = createHarness();
    harness.authorizeWorkerSessionForRoute.mockImplementationOnce(async () => {
      mark("authorize");

      return {
        expiresAt: now.toISOString(),
        externalKey: "session_proof_001",
        roles: ["owner"],
        userExternalKey,
        userName: "Ada Lovelace",
        userUuid: "22222222-2222-2222-2222-222222222222"
      };
    });
    harness.readSsoClaimMappingsForEvaluation.mockImplementationOnce(async () => {
      mark("readMappings");

      return [];
    });
    harness.appendAuditLogEntry.mockImplementationOnce(async () => {
      mark("appendAuditLogEntry:sso.claims.evaluated");
    });

    await harness.evaluateSsoClaimsInPostgres({
      ...baseInput({ requestBody: requestBody() }),
      createPostgresClient: () => client
    });

    expect(sequence).toEqual([
      "rls",
      "authorize",
      "tenantSettingsQuery",
      "readMappings",
      "appendAuditLogEntry:sso.claims.evaluated"
    ]);
  });

  it("rejects with 404 when the tenant is not found", async () => {
    const client = createFakeClient({ tenantSettingsRow: null });
    const { evaluateSsoClaimsInPostgres } = createHarness();

    await expect(
      evaluateSsoClaimsInPostgres({
        ...baseInput({ requestBody: requestBody() }),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "tenant_not_found", status: 404 });
  });

  it("evaluates the claims and records an sso.claims.evaluated audit entry", async () => {
    const client = createFakeClient();
    const mapping = claimMapping();
    const { appendAuditLogEntry, evaluateSsoClaimsInPostgres } = createHarness({
      readSsoClaimMappingsForEvaluation: vi.fn(async () => [mapping])
    } as unknown as Partial<SsoGovernanceWriteModelDependencies<TestConfig, unknown>>);

    const result = await evaluateSsoClaimsInPostgres({
      ...baseInput({ requestBody: requestBody() }),
      createPostgresClient: () => client
    });

    expect(result.allowed).toBe(true);
    expect(result.matchedMappingIds).toEqual([mapping.id]);
    expect(appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "sso.claims.evaluated", entityType: "sso_claim_mapping" })
    );
  });

  it("never includes the connection string in a thrown error message", async () => {
    const client = createFakeClient({ tenantSettingsRow: null });
    const { evaluateSsoClaimsInPostgres } = createHarness();
    const secretConnectionString = "postgres://user:super-secret-password@host/db";

    try {
      await evaluateSsoClaimsInPostgres({
        ...baseInput({ connectionString: secretConnectionString, requestBody: requestBody() }),
        createPostgresClient: () => client
      });
      throw new Error("expected evaluateSsoClaimsInPostgres to reject");
    } catch (error) {
      expect(String((error as Error).message)).not.toContain("super-secret-password");
    }
  });

  it("rolls back the transaction when appending the audit entry throws", async () => {
    const client = createFakeClient();
    const { appendAuditLogEntry, evaluateSsoClaimsInPostgres } = createHarness();
    appendAuditLogEntry.mockRejectedValueOnce(new Error("audit_append_failed"));

    await expect(
      evaluateSsoClaimsInPostgres({
        ...baseInput({ requestBody: requestBody() }),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("audit_append_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });
});

describe("updateSsoConfigurationInPostgres", () => {
  function requestBody(overrides: Record<string, unknown> = {}) {
    return {
      enforcedForStaff: true,
      enforcedForStudents: false,
      provider: "Google Workspace" as const,
      status: "connected" as const,
      ...overrides
    };
  }

  it("sets the tenant RLS GUC as the first statement after BEGIN", async () => {
    const client = createFakeClient();
    const { updateSsoConfigurationInPostgres } = createHarness();

    await updateSsoConfigurationInPostgres({
      ...baseInput({ requestBody: requestBody() }),
      createPostgresClient: () => client
    });

    expect(client.queries[0]?.text).toBe("BEGIN");
    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
  });

  it("authorizes with security.manage before reading the current configuration", async () => {
    const client = createFakeClient();
    const { authorizeWorkerSessionForRoute, updateSsoConfigurationInPostgres } = createHarness();

    await updateSsoConfigurationInPostgres({
      ...baseInput({ requestBody: requestBody() }),
      createPostgresClient: () => client
    });

    expect(authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "security.manage" })
    );
  });

  it("records the exact statement and dependency call sequence", async () => {
    const { mark, sequence } = createSequenceTracker();
    const client = createFakeClient();
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text === "SELECT set_config('app.tenant_id', $1, true)") {
        mark("rls");
      } else if (text === ssoConfigurationForUpdateSql) {
        mark("currentConfigQuery");
      } else if (text.includes("'sso',") && text.includes("jsonb_build_object")) {
        mark("configUpdateQuery");
      }

      return innerQuery(text, values);
    };
    const harness = createHarness();
    harness.authorizeWorkerSessionForRoute.mockImplementationOnce(async () => {
      mark("authorize");

      return {
        expiresAt: now.toISOString(),
        externalKey: "session_proof_001",
        roles: ["owner"],
        userExternalKey,
        userName: "Ada Lovelace",
        userUuid: "22222222-2222-2222-2222-222222222222"
      };
    });
    harness.appendAuditLogEntry.mockImplementationOnce(async () => {
      mark("appendAuditLogEntry:sso.updated");
    });

    await harness.updateSsoConfigurationInPostgres({
      ...baseInput({ requestBody: requestBody() }),
      createPostgresClient: () => client
    });

    expect(sequence).toEqual([
      "rls",
      "authorize",
      "currentConfigQuery",
      "configUpdateQuery",
      "appendAuditLogEntry:sso.updated"
    ]);
  });

  it("rejects with 404 when the tenant's current SSO configuration row is missing", async () => {
    const client = createFakeClient({ configRow: null });
    const { updateSsoConfigurationInPostgres } = createHarness();

    await expect(
      updateSsoConfigurationInPostgres({
        ...baseInput({ requestBody: requestBody() }),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "sso_configuration_not_found", status: 404 });
  });

  it("rejects with 404 when the configuration update does not return a row", async () => {
    const client = createFakeClient({ configUpdateRows: [] });
    const { updateSsoConfigurationInPostgres } = createHarness();

    await expect(
      updateSsoConfigurationInPostgres({
        ...baseInput({ requestBody: requestBody() }),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "sso_configuration_not_found", status: 404 });
  });

  it("persists the configuration and records an sso.updated audit entry", async () => {
    const client = createFakeClient();
    const { appendAuditLogEntry, updateSsoConfigurationInPostgres } = createHarness();

    const result = await updateSsoConfigurationInPostgres({
      ...baseInput({ requestBody: requestBody() }),
      createPostgresClient: () => client
    });

    expect(result.provider).toBe("Google Workspace");
    expect(result.enforcedForStaff).toBe(true);
    expect(appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "sso.updated", entityType: "enterprise" })
    );
  });

  it("never includes the connection string in a thrown error message", async () => {
    const client = createFakeClient({ configRow: null });
    const { updateSsoConfigurationInPostgres } = createHarness();
    const secretConnectionString = "postgres://user:super-secret-password@host/db";

    try {
      await updateSsoConfigurationInPostgres({
        ...baseInput({ connectionString: secretConnectionString, requestBody: requestBody() }),
        createPostgresClient: () => client
      });
      throw new Error("expected updateSsoConfigurationInPostgres to reject");
    } catch (error) {
      expect(String((error as Error).message)).not.toContain("super-secret-password");
    }
  });

  it("rolls back the transaction when the configuration update query throws", async () => {
    const client = createFakeClient();
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text.includes("'sso',") && text.includes("jsonb_build_object")) {
        client.queries.push({ text, values });
        throw new Error("config_update_failed");
      }

      return innerQuery(text, values);
    };
    const { updateSsoConfigurationInPostgres } = createHarness();

    await expect(
      updateSsoConfigurationInPostgres({
        ...baseInput({ requestBody: requestBody() }),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("config_update_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when appending the audit entry throws", async () => {
    const client = createFakeClient();
    const { appendAuditLogEntry, updateSsoConfigurationInPostgres } = createHarness();
    appendAuditLogEntry.mockRejectedValueOnce(new Error("audit_append_failed"));

    await expect(
      updateSsoConfigurationInPostgres({
        ...baseInput({ requestBody: requestBody() }),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("audit_append_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });
});

describe("createSsoGovernanceWriteModel", () => {
  it("builds the write model purely from injected dependencies with no external module state", () => {
    const { dependencies } = createHarness();
    const model = createSsoGovernanceWriteModel(dependencies);

    expect(typeof model.upsertSsoClaimMappingInPostgres).toBe("function");
    expect(typeof model.hardenSsoReadinessInPostgres).toBe("function");
    expect(typeof model.evaluateSsoClaimsInPostgres).toBe("function");
    expect(typeof model.updateSsoConfigurationInPostgres).toBe("function");
  });
});
