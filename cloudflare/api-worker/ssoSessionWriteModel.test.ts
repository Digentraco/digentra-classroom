import { describe, expect, it, vi } from "vitest";
import {
  createSsoSessionWriteModel,
  type EnterpriseRole,
  type EnterpriseSession,
  type SsoSessionWriteModelDependencies,
  type WorkerInvitationExistingStaff,
  type WorkerSsoClaimsEvaluation
} from "./ssoSessionWriteModel";
import type { PostgresClientLike, PostgresQueryResult } from "./postgresTransaction";

type QueryCall = {
  text: string;
  values?: readonly unknown[];
};

class TestAuthorizationError extends Error {
  constructor(
    public readonly status: 403 | 404 | 409 | 429 | 503,
    public readonly code: string
  ) {
    super(code);
    this.name = "TestAuthorizationError";
  }
}

const now = new Date("2024-01-01T00:00:00.000Z");
const tenantUuid = "11111111-1111-1111-1111-111111111111";
const tenantExternalKey = "tenant_northview";
const emailLockSql = "EMAIL_LOCK_SQL";
const existingStaffForUpdateSql = "EXISTING_STAFF_FOR_UPDATE_SQL";
const planUsageSql = "PLAN_USAGE_SQL";
const userRolesDeleteSql = "USER_ROLES_DELETE_SQL";
const userRolesInsertSql = "USER_ROLES_INSERT_SQL";

function tenantRow(): Record<string, unknown> {
  return { external_key: tenantExternalKey, name: "Northview", settings: {} };
}

function allowedEvaluation(overrides: Partial<WorkerSsoClaimsEvaluation> = {}): WorkerSsoClaimsEvaluation {
  return {
    allowed: true,
    assignedRoles: ["teacher"],
    email: "teacher@northview.edu",
    matchedMappingIds: ["mapping_001"],
    normalizedClaims: {},
    tenantId: tenantExternalKey,
    ...overrides
  };
}

function existingStaff(overrides: Partial<WorkerInvitationExistingStaff> = {}): WorkerInvitationExistingStaff {
  return {
    createdAt: now.toISOString(),
    email: "teacher@northview.edu",
    externalKey: "teacher_001",
    metadata: {},
    name: "Ada Lovelace",
    roles: ["teacher"],
    status: "active",
    userUuid: "22222222-2222-2222-2222-222222222222",
    ...overrides
  };
}

function staffDbRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    created_at: now.toISOString(),
    email: "teacher@northview.edu",
    external_key: "teacher_001",
    metadata: {},
    name: "Ada Lovelace",
    status: "active",
    user_uuid: "22222222-2222-2222-2222-222222222222",
    ...overrides
  };
}

function staffFromDbRow(row: Record<string, unknown>): WorkerInvitationExistingStaff {
  return {
    createdAt: (row.created_at as string) ?? now.toISOString(),
    email: (row.email as string) ?? "",
    externalKey: (row.external_key as string) ?? "",
    metadata: (row.metadata as Record<string, unknown>) ?? {},
    name: (row.name as string) ?? "",
    roles: (row.roles as EnterpriseRole[]) ?? ["teacher"],
    status: (row.status as WorkerInvitationExistingStaff["status"]) ?? "active",
    userUuid: (row.user_uuid as string) ?? "22222222-2222-2222-2222-222222222222"
  };
}

function persistedSession(overrides: Partial<EnterpriseSession> = {}): EnterpriseSession {
  return {
    createdAt: now.toISOString(),
    deviceName: "Chrome on macOS",
    expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString(),
    id: "session_sso_001",
    ipAddress: "203.0.113.10",
    lastSeenAt: now.toISOString(),
    roles: ["teacher"],
    status: "active",
    tenantId: tenantExternalKey,
    userId: "teacher_001",
    userName: "Ada Lovelace",
    ...overrides
  };
}

type FakeClientOptions = {
  existingStaffRow?: Record<string, unknown> | null;
  onQuery?(call: QueryCall): void;
  planUsageRow?: Record<string, unknown> | null;
  recoverySessionRow?: Record<string, unknown> | null;
  rolesInsertThrows?: Error;
  sessionInsertRow?: Record<string, unknown> | null;
  staffUpsertRow?: Record<string, unknown> | null;
  tenantRow?: Record<string, unknown> | null;
};

function createFakeClient(
  options: FakeClientOptions = {}
): PostgresClientLike & { queries: QueryCall[] } {
  const queries: QueryCall[] = [];
  let staffExternalKeyUsed = "teacher_001";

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

      if (text === emailLockSql) {
        return { rows: [] };
      }

      if (text.includes("sso_session_tenant_profile_for_update")) {
        return { rows: options.tenantRow === undefined ? [tenantRow()] : options.tenantRow ? [options.tenantRow] : [] };
      }

      if (text === existingStaffForUpdateSql) {
        return { rows: options.existingStaffRow === undefined ? [] : options.existingStaffRow ? [options.existingStaffRow] : [] };
      }

      if (text === planUsageSql) {
        return { rows: options.planUsageRow === undefined ? [{ payload: {} }] : options.planUsageRow ? [options.planUsageRow] : [] };
      }

      if (text.includes("enterprise_sso_session_user_upsert")) {
        staffExternalKeyUsed = (values?.[3] as string) ?? staffExternalKeyUsed;

        if (options.staffUpsertRow !== undefined) {
          return { rows: options.staffUpsertRow ? [options.staffUpsertRow] : [] };
        }

        return {
          rows: [
            {
              created_at: values?.[7],
              email: values?.[4],
              external_key: values?.[3],
              metadata: values?.[6],
              name: values?.[5],
              status: "active",
              user_uuid: values?.[0]
            }
          ]
        };
      }

      if (text === userRolesDeleteSql) {
        return { rows: [] };
      }

      if (text === userRolesInsertSql) {
        if (options.rolesInsertThrows) {
          throw options.rolesInsertThrows;
        }

        return { rows: (values?.[4] as string[] | undefined)?.map((role) => ({ role })) ?? [] };
      }

      if (text.includes("enterprise_sso_credential_recovery_session_for_update")) {
        return {
          rows: options.recoverySessionRow ? [options.recoverySessionRow] : []
        };
      }

      if (text.includes("enterprise_sso_credential_recovery_token_update")) {
        return {
          rows: options.recoverySessionRow ? [options.recoverySessionRow] : []
        };
      }

      if (text.includes("enterprise_sso_session_insert")) {
        if (options.sessionInsertRow !== undefined) {
          return { rows: options.sessionInsertRow ? [options.sessionInsertRow] : [] };
        }

        return {
          rows: [
            {
              created_at: values?.[7],
              device_name: values?.[4],
              expires_at: values?.[8],
              external_key: values?.[3],
              ip_address: values?.[5],
              last_seen_at: values?.[7],
              status: "active",
              tenant_external_key: tenantExternalKey,
              user_email: "teacher@northview.edu",
              user_external_key: staffExternalKeyUsed,
              user_name: "Ada Lovelace"
            }
          ]
        };
      }

      throw new Error(`unexpected query: ${text}`);
    }
  };
}

function createHarness(overrides: Partial<SsoSessionWriteModelDependencies> = {}) {
  const appendAuditLogEntry = vi.fn(
    async (_input: Parameters<SsoSessionWriteModelDependencies["appendAuditLogEntry"]>[0]) => undefined
  );
  const assertInvitationEmailDomain = vi.fn();
  const assertInvitationSeatCapacity = vi.fn();
  const buildSsoClaimsEvaluation = vi.fn(() => allowedEvaluation());
  const claimsEvaluatedAuditMetadata = vi.fn(() => ({ allowed: true }));
  const claimWorkerIdempotencyKey = vi.fn(async () => ({
    leaseGeneration: "1",
    recordId: "33333333-3333-4333-8333-333333333333",
    status: "started" as const
  }));
  const completeWorkerIdempotencyKey = vi.fn(async () => undefined);
  const enterpriseSessionFromRow = vi.fn((row: unknown) => {
    if (!row) {
      return persistedSession();
    }

    const r = row as Record<string, unknown>;

    if ("id" in r) {
      return r as unknown as EnterpriseSession;
    }

    return persistedSession({
      createdAt: (r.created_at as string) ?? now.toISOString(),
      deviceName: (r.device_name as string) ?? "Chrome on macOS",
      expiresAt: (r.expires_at as string) ?? persistedSession().expiresAt,
      id: (r.external_key as string) ?? "session_sso_001",
      ipAddress: (r.ip_address as string) ?? "203.0.113.10",
      lastSeenAt: (r.last_seen_at as string) ?? now.toISOString(),
      status: (r.status as EnterpriseSession["status"]) ?? "active",
      tenantId: (r.tenant_external_key as string) ?? tenantExternalKey,
      userId: (r.user_external_key as string) ?? "teacher_001",
      userName: (r.user_name as string) ?? "Ada Lovelace"
    });
  });
  const existingStaffFromRow = vi.fn((row: unknown) => {
    if (!row) {
      return undefined;
    }

    return staffFromDbRow(row as Record<string, unknown>);
  });
  const enforceRateLimit = vi.fn(async () => undefined);
  const normalizeStaffRoles = vi.fn((roles: EnterpriseRole[]) => roles);
  const operationalRecordRowFromQueryRow = vi.fn((row: unknown) => row);
  const planUsageFromRow = vi.fn(async () => ({ ok: true }));
  const readSsoClaimMappingsForEvaluation = vi.fn(async () => []);
  const resolveSsoClaimMappingOrganizationUnit = vi.fn(async () => undefined);
  const securityPolicyFromRow = vi.fn(() => ({}));
  const tenantProfileFromRow = vi.fn(() => ({ ssoStatus: "connected" }));
  const userRoleFromRow = vi.fn((row: unknown) => (row as { role: EnterpriseRole }).role);
  const dependencies: SsoSessionWriteModelDependencies = {
    appendAuditLogEntry,
    assertInvitationEmailDomain,
    assertInvitationSeatCapacity,
    buildSsoClaimsEvaluation,
    claimWorkerIdempotencyKey,
    claimsEvaluatedAuditMetadata,
    completeWorkerIdempotencyKey,
    createAuthorizationError(status, code) {
      return new TestAuthorizationError(status, code);
    },
    emailLockSql,
    enterpriseSessionFromRow,
    existingStaffForUpdateSql,
    existingStaffFromRow,
    enforceRateLimit,
    normalizeStaffRoles,
    operationalRecordRowFromQueryRow,
    planUsageFromRow,
    planUsageSql,
    readSsoClaimMappingsForEvaluation,
    requestIpAddressForSession: vi.fn(() => "203.0.113.10"),
    requestUserAgentForAudit: vi.fn(() => "Chrome"),
    resolveSsoClaimMappingOrganizationUnit,
    securityPolicyFromRow,
    serviceName: "digentra-classroom-api-test",
    tenantExternalKeyToUuid: vi.fn(async () => tenantUuid),
    tenantProfileFromRow,
    userRoleFromRow,
    userRolesDeleteSql,
    userRolesInsertSql,
    workerEnterpriseRequestHash: vi.fn(async () => `sha256:${"0".repeat(64)}`),
    ...overrides
  };

  return {
    appendAuditLogEntry,
    assertInvitationEmailDomain,
    assertInvitationSeatCapacity,
    buildSsoClaimsEvaluation,
    dependencies,
    enforceRateLimit,
    existingStaffFromRow,
    resolveSsoClaimMappingOrganizationUnit,
    ...createSsoSessionWriteModel(dependencies)
  };
}

function baseInput(overrides: Record<string, unknown> = {}) {
  return {
    audience: "digentra-classroom-api",
    connectionString: "postgres://user:secret-password@host/db",
    credentialCustody: "browser-cookie" as const,
    createPostgresClient: vi.fn(),
    now,
    rateLimitConfig: {
      workerAppRateLimitMax: 100,
      workerAppRateLimitStore: "postgres" as const,
      workerAppRateLimitWindowMs: 60_000
    },
    request: new Request("https://worker.test/api/enterprise/sso/sessions", { method: "POST" }),
    requestBody: {
      claims: { email: "teacher@northview.edu" },
      deviceName: "Chrome on macOS",
      email: "teacher@northview.edu"
    },
    requestId: "req_001",
    recoveryEncryptionKey: "sso-session-recovery-key-that-is-at-least-32-characters",
    tenantExternalKey,
    verifiedIdentityProofDigest: `sha256:${"a".repeat(64)}`,
    ...overrides
  };
}

describe("createEnterpriseSsoSessionInPostgres", () => {
  it("sets the tenant RLS GUC as the first statement after BEGIN", async () => {
    const client = createFakeClient();
    const { createEnterpriseSsoSessionInPostgres } = createHarness();

    await createEnterpriseSsoSessionInPostgres({
      ...baseInput(),
      createPostgresClient: () => client
    });

    expect(client.queries[0]?.text).toBe("BEGIN");
    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("rate-limits the verified SSO bootstrap identity after tenant GUC and before write locks", async () => {
    const events: string[] = [];
    const client = createFakeClient({
      onQuery(call) {
        events.push(`query:${call.text}`);
      }
    });
    const enforceRateLimit = vi.fn(async () => {
      events.push("rate-limit");
    });
    const harness = createHarness(
      { enforceRateLimit } as unknown as Partial<SsoSessionWriteModelDependencies>
    );
    const input = baseInput();

    await harness.createEnterpriseSsoSessionInPostgres({
      ...input,
      createPostgresClient: () => client
    });

    expect(enforceRateLimit).toHaveBeenCalledWith({
      client,
      config: input.rateLimitConfig,
      now,
      operation: "sso-bootstrap",
      request: input.request,
      tenantExternalKey
    });
    expect(events.slice(0, 4)).toEqual([
      "query:BEGIN",
      "query:SELECT set_config('app.tenant_id', $1, true)",
      "rate-limit",
      `query:${emailLockSql}`
    ]);
  });

  it("rolls back before SSO locks, users, sessions, or audit when bootstrap rate limiting denies", async () => {
    const client = createFakeClient();
    const rateLimitError = new TestAuthorizationError(429, "worker_rate_limit_exceeded");
    const harness = createHarness(
      {
        enforceRateLimit: vi.fn(async () => {
          throw rateLimitError;
        })
      } as unknown as Partial<SsoSessionWriteModelDependencies>
    );

    await expect(
      harness.createEnterpriseSsoSessionInPostgres({
        ...baseInput(),
        createPostgresClient: () => client
      })
    ).rejects.toBe(rateLimitError);
    expect(client.queries.map((call) => call.text)).toEqual([
      "BEGIN",
      "SELECT set_config('app.tenant_id', $1, true)",
      "ROLLBACK"
    ]);
    expect(harness.appendAuditLogEntry).not.toHaveBeenCalled();
  });

  it("acquires the email lock before reading the tenant profile", async () => {
    const client = createFakeClient();
    const { createEnterpriseSsoSessionInPostgres } = createHarness();

    await createEnterpriseSsoSessionInPostgres({
      ...baseInput(),
      createPostgresClient: () => client
    });

    expect(client.queries[2]?.text).toBe(emailLockSql);
    expect(client.queries[2]?.values).toEqual([tenantExternalKey, "teacher@northview.edu"]);
  });

  it("rejects with 404 when the tenant is not found", async () => {
    const client = createFakeClient({ tenantRow: null });
    const { createEnterpriseSsoSessionInPostgres } = createHarness();

    await expect(
      createEnterpriseSsoSessionInPostgres({
        ...baseInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "tenant_not_found", status: 404 });
  });

  it("blocks and audits when the tenant's SSO provider is not connected", async () => {
    const client = createFakeClient();
    const { appendAuditLogEntry, createEnterpriseSsoSessionInPostgres, dependencies } = createHarness();
    (dependencies.tenantProfileFromRow as ReturnType<typeof vi.fn>).mockReturnValue({ ssoStatus: "not_connected" });

    await expect(
      createEnterpriseSsoSessionInPostgres({
        ...baseInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "sso_provider_not_connected", status: 409 });
    expect(appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "session.blocked", entityType: "session" })
    );
    expect(client.queries.at(-1)?.text).toBe("COMMIT");
  });

  it("asserts the invitation email domain after confirming SSO is connected", async () => {
    const client = createFakeClient();
    const { assertInvitationEmailDomain, createEnterpriseSsoSessionInPostgres } = createHarness();

    await createEnterpriseSsoSessionInPostgres({
      ...baseInput(),
      createPostgresClient: () => client
    });

    expect(assertInvitationEmailDomain).toHaveBeenCalledWith(
      expect.objectContaining({ email: "teacher@northview.edu" })
    );
  });

  it("blocks and audits when the claim mapping evaluation denies access", async () => {
    const client = createFakeClient();
    const { appendAuditLogEntry, buildSsoClaimsEvaluation, createEnterpriseSsoSessionInPostgres } = createHarness();
    buildSsoClaimsEvaluation.mockReturnValue(
      allowedEvaluation({ allowed: false, assignedRoles: [], blockReason: "No staff mapping." })
    );

    await expect(
      createEnterpriseSsoSessionInPostgres({
        ...baseInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "sso_claim_mapping_denied", status: 403 });
    expect(appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "session.blocked" })
    );
    expect(client.queries.at(-1)?.text).toBe("COMMIT");
  });

  it("blocks and audits when the matched staff record is deprovisioned", async () => {
    const client = createFakeClient({
      existingStaffRow: staffDbRow({ status: "deprovisioned" })
    });
    const { appendAuditLogEntry, createEnterpriseSsoSessionInPostgres } = createHarness();

    await expect(
      createEnterpriseSsoSessionInPostgres({
        ...baseInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "sso_staff_deprovisioned", status: 409 });
    expect(appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "session.blocked" })
    );
    expect(client.queries.at(-1)?.text).toBe("COMMIT");
  });

  it("resolves the organization unit from the evaluation when present", async () => {
    const client = createFakeClient();
    const { buildSsoClaimsEvaluation, createEnterpriseSsoSessionInPostgres, resolveSsoClaimMappingOrganizationUnit } = createHarness();
    buildSsoClaimsEvaluation.mockReturnValue(allowedEvaluation({ organizationUnitId: "ou_001" }));

    await createEnterpriseSsoSessionInPostgres({
      ...baseInput(),
      createPostgresClient: () => client
    });

    expect(resolveSsoClaimMappingOrganizationUnit).toHaveBeenCalledWith(
      expect.objectContaining({ organizationUnitId: "ou_001" })
    );
  });

  it("does not resolve an organization unit when none is requested", async () => {
    const client = createFakeClient();
    const { createEnterpriseSsoSessionInPostgres, resolveSsoClaimMappingOrganizationUnit } = createHarness();

    await createEnterpriseSsoSessionInPostgres({
      ...baseInput(),
      createPostgresClient: () => client
    });

    expect(resolveSsoClaimMappingOrganizationUnit).not.toHaveBeenCalled();
  });

  it("requires zero additional seats when the existing staff is active, invited, or suspended", async () => {
    const client = createFakeClient({ existingStaffRow: staffDbRow({ status: "active" }) });
    const { assertInvitationSeatCapacity, createEnterpriseSsoSessionInPostgres } = createHarness();

    await createEnterpriseSsoSessionInPostgres({
      ...baseInput(),
      createPostgresClient: () => client
    });

    expect(assertInvitationSeatCapacity).toHaveBeenCalledWith(
      expect.objectContaining({ additionalSeats: 0 })
    );
  });

  it("requires one additional seat for a brand new JIT-provisioned staff member", async () => {
    const client = createFakeClient();
    const { assertInvitationSeatCapacity, createEnterpriseSsoSessionInPostgres } = createHarness();

    await createEnterpriseSsoSessionInPostgres({
      ...baseInput(),
      createPostgresClient: () => client
    });

    expect(assertInvitationSeatCapacity).toHaveBeenCalledWith(
      expect.objectContaining({ additionalSeats: 1 })
    );
  });

  it("rejects with 503 when plan usage is missing", async () => {
    const client = createFakeClient({ planUsageRow: null });
    const { createEnterpriseSsoSessionInPostgres } = createHarness();

    await expect(
      createEnterpriseSsoSessionInPostgres({
        ...baseInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "plan_usage_authority_missing", status: 503 });
  });

  it("merges existing owner roles with newly assigned roles when persisting", async () => {
    const client = createFakeClient({ existingStaffRow: staffDbRow({ roles: ["owner"] }) });
    const { createEnterpriseSsoSessionInPostgres } = createHarness();

    await createEnterpriseSsoSessionInPostgres({
      ...baseInput(),
      createPostgresClient: () => client
    });

    const rolesInsertCall = client.queries.find((call) => call.text === userRolesInsertSql);
    expect(rolesInsertCall?.values?.[4]).toEqual(expect.arrayContaining(["owner", "teacher"]));
  });

  it("upserts the staff user with a JIT-generated external key when no existing staff is found", async () => {
    const client = createFakeClient();
    const { createEnterpriseSsoSessionInPostgres, existingStaffFromRow } = createHarness();
    existingStaffFromRow.mockReturnValueOnce(undefined).mockImplementation((row: unknown) => {
      if (row && typeof row === "object" && "externalKey" in (row as Record<string, unknown>)) {
        return row as unknown as WorkerInvitationExistingStaff;
      }

      return existingStaff({ externalKey: (row as { external_key?: string })?.external_key ?? "teacher_sso_generated" });
    });

    await createEnterpriseSsoSessionInPostgres({
      ...baseInput(),
      createPostgresClient: () => client
    });

    const upsertCall = client.queries.find((call) => call.text.includes("enterprise_sso_session_user_upsert"));
    expect(upsertCall?.values?.[3]).toMatch(/^teacher_sso_/);
  });

  it("rejects with 409 when the staff upsert does not return a matching persisted row", async () => {
    const client = createFakeClient();
    const { createEnterpriseSsoSessionInPostgres, existingStaffFromRow } = createHarness();
    existingStaffFromRow.mockImplementation((row: unknown) => {
      if (row && typeof row === "object" && "externalKey" in (row as Record<string, unknown>)) {
        return row as unknown as WorkerInvitationExistingStaff;
      }

      return undefined;
    });

    await expect(
      createEnterpriseSsoSessionInPostgres({
        ...baseInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "sso_session_staff_not_persisted", status: 409 });
  });

  it("rejects with 409 when the persisted roles do not match the roles requested", async () => {
    const client = createFakeClient();
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text === userRolesInsertSql) {
        return { rows: [{ role: "student" }] };
      }

      return createFakeClient().query(text, values);
    };
    const { createEnterpriseSsoSessionInPostgres } = createHarness();

    await expect(
      createEnterpriseSsoSessionInPostgres({
        ...baseInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "sso_session_roles_not_persisted", status: 409 });
  });

  it("rejects with 409 when the session insert returns no row", async () => {
    const client = createFakeClient({ sessionInsertRow: null });
    const { createEnterpriseSsoSessionInPostgres } = createHarness();

    await expect(
      createEnterpriseSsoSessionInPostgres({
        ...baseInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "sso_session_not_persisted", status: 409 });
  });

  it("returns the persisted session, session token, and sso evaluation on success", async () => {
    const client = createFakeClient();
    const { createEnterpriseSsoSessionInPostgres } = createHarness();

    const result = await createEnterpriseSsoSessionInPostgres({
      ...baseInput(),
      createPostgresClient: () => client
    });

    expect(result.session.id).toMatch(/^session_sso_/);
    expect(result.session.status).toBe("active");
    expect(result.sessionToken).toEqual(expect.any(String));
    expect(result.ssoEvaluation.allowed).toBe(true);
  });

  it("returns one immutable credential across a serialized retry without rotating token_hash", async () => {
    let completedRecovery: {
      recovery?: {
        ciphertext: string;
        expiresInSeconds: number;
        purpose: "sso_session_token";
      };
      responseBody: Record<string, unknown>;
      responseStatus: number;
    } | undefined;
    const claimWorkerIdempotencyKey = vi.fn(async () => completedRecovery
      ? {
          recordId: "33333333-3333-4333-8333-333333333333",
          recovery: {
            ciphertext: completedRecovery.recovery?.ciphertext ?? "",
            expiresAt: new Date(now.getTime() + 5 * 60_000).toISOString(),
            purpose: "sso_session_token" as const
          },
          responseBody: completedRecovery.responseBody,
          responseStatus: completedRecovery.responseStatus,
          status: "replayed" as const
        }
      : {
          leaseGeneration: "1",
          recordId: "33333333-3333-4333-8333-333333333333",
          status: "started" as const
        });
    const completeWorkerIdempotencyKey = vi.fn(async (input: {
      recovery?: {
        ciphertext: string;
        expiresInSeconds: number;
        purpose: "sso_session_token";
      };
      responseBody: Record<string, unknown>;
      responseStatus: number;
    }) => {
      completedRecovery = input;
    });
    const harness = createHarness({
      claimWorkerIdempotencyKey,
      completeWorkerIdempotencyKey,
      workerEnterpriseRequestHash: vi.fn(async (input: unknown) =>
        `sha256:${JSON.stringify(input).length.toString(16).padStart(64, "0")}`
      )
    } as unknown as Partial<SsoSessionWriteModelDependencies>);
    const firstClient = createFakeClient({ existingStaffRow: staffDbRow() });
    const first = await harness.createEnterpriseSsoSessionInPostgres({
      ...baseInput(),
      createPostgresClient: () => firstClient
    });
    const insertedTokenHash = firstClient.queries
      .find((query) => query.text.includes("enterprise_sso_session_insert"))
      ?.values?.[9];
    const recoverySessionRow = {
      created_at: now.toISOString(),
      device_name: "Chrome on macOS",
      expires_at: new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString(),
      external_key: first.session.id,
      ip_address: "203.0.113.10",
      last_seen_at: now.toISOString(),
      session_uuid: "66666666-6666-5666-8666-666666666666",
      status: "active",
      tenant_external_key: tenantExternalKey,
      token_hash: insertedTokenHash,
      user_email: "teacher@northview.edu",
      user_external_key: "teacher_001",
      user_name: "Ada Lovelace",
      user_agent: "Chrome"
    };
    const retryClient = createFakeClient({
      existingStaffRow: staffDbRow(),
      recoverySessionRow
    });
    const retry = await harness.createEnterpriseSsoSessionInPostgres({
      ...baseInput({ requestId: "req_retry_001" }),
      createPostgresClient: () => retryClient
    });

    expect(retry.session.id).toBe(first.session.id);
    expect(retry.sessionToken).toBe(first.sessionToken);
    expect(
      retryClient.queries.some((query) => query.text.includes("enterprise_sso_session_insert"))
    ).toBe(false);
    expect(
      retryClient.queries.some((query) => query.text.includes("credential_recovery_token_update"))
    ).toBe(false);
    expect(retryClient.queries.at(-1)?.text).toBe("COMMIT");
    expect(retryClient.queries.flatMap((query) => query.values ?? [])).not.toContain(
      retry.sessionToken
    );
    expect(
      harness.appendAuditLogEntry.mock.calls.map(
        (call) => (call[0] as { action: string }).action
      )
    ).toEqual([
      "session.created",
      "sso.claims.evaluated",
      "session.credential_recovered",
      "sso.claims.evaluated"
    ]);
  });

  it("returns the immutable credential when a parallel retry waits for the first transaction to commit", async () => {
    let completedRecovery: {
      recovery?: {
        ciphertext: string;
        expiresInSeconds: number;
        purpose: "sso_session_token";
      };
      responseBody: Record<string, unknown>;
      responseStatus: number;
    } | undefined;
    let releaseFirstCompletion: (() => void) | undefined;
    let resolveFirstCompletionReached: (() => void) | undefined;
    let resolveFirstCommit: (() => void) | undefined;
    let resolveSecondReachedEmailLock: (() => void) | undefined;
    const firstCompletionRelease = new Promise<void>((resolve) => {
      releaseFirstCompletion = resolve;
    });
    const firstCompletionReached = new Promise<void>((resolve) => {
      resolveFirstCompletionReached = resolve;
    });
    const firstCommit = new Promise<void>((resolve) => {
      resolveFirstCommit = resolve;
    });
    const secondReachedEmailLock = new Promise<void>((resolve) => {
      resolveSecondReachedEmailLock = resolve;
    });
    const claimWorkerIdempotencyKey = vi.fn(async () => {
      if (!completedRecovery) {
        return {
          leaseGeneration: "1",
          recordId: "33333333-3333-4333-8333-333333333333",
          status: "started" as const
        };
      }

      return {
        recordId: "33333333-3333-4333-8333-333333333333",
        recovery: {
          ciphertext: completedRecovery.recovery?.ciphertext ?? "",
          expiresAt: new Date(now.getTime() + 5 * 60_000).toISOString(),
          purpose: "sso_session_token" as const
        },
        responseBody: completedRecovery.responseBody,
        responseStatus: completedRecovery.responseStatus,
        status: "replayed" as const
      };
    });
    const completeWorkerIdempotencyKey = vi.fn(async (input: {
      recovery?: {
        ciphertext: string;
        expiresInSeconds: number;
        purpose: "sso_session_token";
      };
      responseBody: Record<string, unknown>;
      responseStatus: number;
    }) => {
      completedRecovery = input;
      resolveFirstCompletionReached?.();
      await firstCompletionRelease;
    });
    const harness = createHarness({
      claimWorkerIdempotencyKey,
      completeWorkerIdempotencyKey,
      workerEnterpriseRequestHash: vi.fn(async (input: unknown) =>
        `sha256:${JSON.stringify(input).length.toString(16).padStart(64, "0")}`
      )
    } as unknown as Partial<SsoSessionWriteModelDependencies>);
    const firstClient = createFakeClient({ existingStaffRow: staffDbRow() });
    const firstQuery = firstClient.query.bind(firstClient);
    firstClient.query = async (text: string, values?: readonly unknown[]) => {
      const result = await firstQuery(text, values);

      if (text === "COMMIT") {
        resolveFirstCommit?.();
      }

      return result;
    };
    const firstPending = harness.createEnterpriseSsoSessionInPostgres({
      ...baseInput(),
      createPostgresClient: () => firstClient
    });

    await firstCompletionReached;
    const insertedTokenHash = firstClient.queries
      .find((query) => query.text.includes("enterprise_sso_session_insert"))
      ?.values?.[9];
    const firstSessionId = firstClient.queries
      .find((query) => query.text.includes("enterprise_sso_session_insert"))
      ?.values?.[3];
    const secondClient = createFakeClient({
      existingStaffRow: staffDbRow(),
      recoverySessionRow: {
        created_at: now.toISOString(),
        device_name: "Chrome on macOS",
        expires_at: new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString(),
        external_key: firstSessionId,
        ip_address: "203.0.113.10",
        last_seen_at: now.toISOString(),
        session_uuid: "66666666-6666-5666-8666-666666666666",
        status: "active",
        tenant_external_key: tenantExternalKey,
        token_hash: insertedTokenHash,
        user_email: "teacher@northview.edu",
        user_external_key: "teacher_001",
        user_name: "Ada Lovelace",
        user_agent: "Chrome"
      }
    });
    const secondQuery = secondClient.query.bind(secondClient);
    secondClient.query = async (text: string, values?: readonly unknown[]) => {
      if (text === emailLockSql) {
        resolveSecondReachedEmailLock?.();
        await firstCommit;
      }

      return secondQuery(text, values);
    };
    const secondPending = harness.createEnterpriseSsoSessionInPostgres({
      ...baseInput({ requestId: "req_parallel_retry_001" }),
      createPostgresClient: () => secondClient
    });

    await secondReachedEmailLock;
    releaseFirstCompletion?.();

    const [first, second] = await Promise.all([firstPending, secondPending]);

    expect(first.sessionToken).toBe(second.sessionToken);
    expect(first.session.id).toBe(second.session.id);
    expect(claimWorkerIdempotencyKey).toHaveBeenCalledTimes(2);
    expect(
      secondClient.queries.some((query) => query.text.includes("enterprise_sso_session_insert"))
    ).toBe(false);
    expect(
      secondClient.queries.some((query) => query.text.includes("credential_recovery_token_update"))
    ).toBe(false);
    expect(firstClient.queries.at(-1)?.text).toBe("COMMIT");
    expect(secondClient.queries.at(-1)?.text).toBe("COMMIT");
  });

  it("records session.created and sso.claims.evaluated audit entries on success", async () => {
    const client = createFakeClient();
    const { appendAuditLogEntry, createEnterpriseSsoSessionInPostgres } = createHarness();

    await createEnterpriseSsoSessionInPostgres({
      ...baseInput(),
      createPostgresClient: () => client
    });

    const actions = appendAuditLogEntry.mock.calls.map(
      (call) => (call[0] as { action: string }).action
    );
    expect(actions).toEqual(["session.created", "sso.claims.evaluated"]);
  });

  it("rolls back the transaction when the roles insert throws", async () => {
    const client = createFakeClient({ rolesInsertThrows: new Error("roles_insert_failed") });
    const { createEnterpriseSsoSessionInPostgres } = createHarness();

    await expect(
      createEnterpriseSsoSessionInPostgres({
        ...baseInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("roles_insert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the staff upsert throws", async () => {
    const client = createFakeClient();
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text.includes("enterprise_sso_session_user_upsert")) {
        client.queries.push({ text, values });
        throw new Error("staff_upsert_failed");
      }

      return innerQuery(text, values);
    };
    const { createEnterpriseSsoSessionInPostgres } = createHarness();

    await expect(
      createEnterpriseSsoSessionInPostgres({
        ...baseInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("staff_upsert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the roles delete throws", async () => {
    const client = createFakeClient();
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text === userRolesDeleteSql) {
        client.queries.push({ text, values });
        throw new Error("roles_delete_failed");
      }

      return innerQuery(text, values);
    };
    const { createEnterpriseSsoSessionInPostgres } = createHarness();

    await expect(
      createEnterpriseSsoSessionInPostgres({
        ...baseInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("roles_delete_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the session insert throws", async () => {
    const client = createFakeClient();
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text.includes("enterprise_sso_session_insert")) {
        client.queries.push({ text, values });
        throw new Error("session_insert_failed");
      }

      return innerQuery(text, values);
    };
    const { createEnterpriseSsoSessionInPostgres } = createHarness();

    await expect(
      createEnterpriseSsoSessionInPostgres({
        ...baseInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("session_insert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when appending the session.created audit entry throws", async () => {
    const client = createFakeClient();
    const { createEnterpriseSsoSessionInPostgres, dependencies } = createHarness();
    (dependencies.appendAuditLogEntry as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("audit_append_failed")
    );

    await expect(
      createEnterpriseSsoSessionInPostgres({
        ...baseInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("audit_append_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back before commit when the issued SSO session credential is expired", async () => {
    const client = createFakeClient();
    const { createEnterpriseSsoSessionInPostgres } = createHarness({
      enterpriseSessionFromRow: vi.fn((row: unknown) => {
        const persisted = row as Record<string, unknown>;

        return persistedSession({
          expiresAt: now.toISOString(),
          id: persisted.external_key as string,
          userId: persisted.user_external_key as string
        });
      })
    });

    await expect(
      createEnterpriseSsoSessionInPostgres({
        ...baseInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("Enterprise session credential delivery invariant failed.");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("commits (does not roll back) and unwraps the original error for each blocked/audited SSO path", async () => {
    const scenarios: {
      code: string;
      setup(harness: ReturnType<typeof createHarness>): void;
      status: number;
    }[] = [
      {
        code: "sso_provider_not_connected",
        setup: (harness) => {
          (harness.dependencies.tenantProfileFromRow as ReturnType<typeof vi.fn>).mockReturnValue({
            ssoStatus: "not_connected"
          });
        },
        status: 409
      },
      {
        code: "sso_claim_mapping_denied",
        setup: (harness) => {
          harness.buildSsoClaimsEvaluation.mockReturnValue(
            allowedEvaluation({ allowed: false, assignedRoles: [], blockReason: "No staff mapping." })
          );
        },
        status: 403
      }
    ];

    for (const scenario of scenarios) {
      const client = createFakeClient();
      const harness = createHarness();
      scenario.setup(harness);

      const error = await harness
        .createEnterpriseSsoSessionInPostgres({
          ...baseInput(),
          createPostgresClient: () => client
        })
        .catch((caught: unknown) => caught);

      expect((error as Error).name).not.toBe("WorkerPostgresCommittedTransactionError");
      expect((error as { code: string }).code).toBe(scenario.code);
      expect((error as { status: number }).status).toBe(scenario.status);
      expect(client.queries.some((call) => call.text === "ROLLBACK")).toBe(false);
      expect(client.queries.at(-1)?.text).toBe("COMMIT");
    }
  });

  it("never includes the connection string in a thrown error message", async () => {
    const client = createFakeClient({ tenantRow: null });
    const { createEnterpriseSsoSessionInPostgres } = createHarness();
    const secretConnectionString = "postgres://user:super-secret-password@host/db";

    try {
      await createEnterpriseSsoSessionInPostgres({
        ...baseInput({ connectionString: secretConnectionString }),
        createPostgresClient: () => client
      });
      throw new Error("expected createEnterpriseSsoSessionInPostgres to reject");
    } catch (error) {
      expect(String((error as Error).message)).not.toContain("super-secret-password");
    }
  });

  it("builds the write model purely from injected dependencies with no external module state", () => {
    const dependencies: SsoSessionWriteModelDependencies = {
      appendAuditLogEntry: vi.fn(),
      assertInvitationEmailDomain: vi.fn(),
      assertInvitationSeatCapacity: vi.fn(),
      buildSsoClaimsEvaluation: vi.fn(),
      claimWorkerIdempotencyKey: vi.fn(),
      claimsEvaluatedAuditMetadata: vi.fn(),
      completeWorkerIdempotencyKey: vi.fn(),
      createAuthorizationError: (status, code) => new TestAuthorizationError(status, code),
      emailLockSql,
      enterpriseSessionFromRow: vi.fn(),
      existingStaffForUpdateSql,
      existingStaffFromRow: vi.fn(),
      enforceRateLimit: vi.fn(),
      normalizeStaffRoles: vi.fn(),
      operationalRecordRowFromQueryRow: vi.fn(),
      planUsageFromRow: vi.fn(),
      planUsageSql,
      readSsoClaimMappingsForEvaluation: vi.fn(),
      requestIpAddressForSession: vi.fn(),
      requestUserAgentForAudit: vi.fn(),
      resolveSsoClaimMappingOrganizationUnit: vi.fn(),
      securityPolicyFromRow: vi.fn(),
      serviceName: "isolated-test-service",
      tenantExternalKeyToUuid: vi.fn(),
      tenantProfileFromRow: vi.fn(),
      userRoleFromRow: vi.fn(),
      userRolesDeleteSql,
      userRolesInsertSql,
      workerEnterpriseRequestHash: vi.fn()
    };

    expect(() => createSsoSessionWriteModel(dependencies)).not.toThrow();
  });
});
