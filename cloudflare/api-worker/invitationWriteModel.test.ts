import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  enterpriseInvitationAcceptanceIdempotencyAdditionalData
} from "../../src/features/enterprise/enterpriseInvitationAcceptanceIdempotencyContract";
import {
  createInvitationWriteModel,
  type EnterpriseRole,
  type EnterpriseSession,
  type InvitationWriteModelDependencies,
  type WorkerInvitationExistingStaff,
  type WorkerInvitationOrganizationUnit
} from "./invitationWriteModel";
import type { PostgresClientLike, PostgresQueryResult } from "./postgresTransaction";
import { encryptWorkerSecret } from "./secretPrimitives";

type QueryCall = {
  text: string;
  values?: readonly unknown[];
};

type TestConfig = {
  sessionTokenAudience: string;
  workerAppRateLimitMax: number;
  workerAppRateLimitStore: "postgres";
  workerAppRateLimitWindowMs: number;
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
const userUuid = "22222222-2222-2222-2222-222222222222";
const userExternalKey = "user_001";
const emailLockSql = "EMAIL_LOCK_SQL";
const existingStaffForUpdateSql = "EXISTING_STAFF_FOR_UPDATE_SQL";
const invitationOrganizationUnitForUpdateSql = "INVITATION_ORGANIZATION_UNIT_FOR_UPDATE_SQL";
const planUsageSql = "PLAN_USAGE_SQL";
const tenantProfileSql = "TENANT_PROFILE_SQL";
const userRolesDeleteSql = "USER_ROLES_DELETE_SQL";
const userRolesInsertSql = "USER_ROLES_INSERT_SQL";

function invitationCodeDigest(code: string): string {
  return `sha256:${createHash("sha256")
    .update(code.trim().toUpperCase(), "utf8")
    .digest("hex")}`;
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
    userUuid: "33333333-3333-3333-3333-333333333333",
    ...overrides
  };
}

function organizationUnit(overrides: Partial<WorkerInvitationOrganizationUnit> = {}): WorkerInvitationOrganizationUnit {
  return {
    externalKey: "ou_001",
    name: "Northview High",
    status: "active",
    type: "school",
    uuid: "44444444-4444-4444-4444-444444444444",
    ...overrides
  };
}

function persistedSession(overrides: Partial<EnterpriseSession> = {}): EnterpriseSession {
  return {
    createdAt: now.toISOString(),
    deviceName: "Chrome on macOS",
    expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString(),
    id: "session_001",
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
  invitationCreateRow?: Record<string, unknown> | null;
  organizationUnitRow?: Record<string, unknown> | null;
  planUsageRow?: Record<string, unknown> | null;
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

      if (text === "BEGIN" || text === "COMMIT" || text === "ROLLBACK") {
        return { rows: [] };
      }

      if (text === "SELECT set_config('app.tenant_id', $1, true)") {
        return { rows: [] };
      }

      if (text === emailLockSql) {
        return { rows: [] };
      }

      if (text === tenantProfileSql) {
        return { rows: options.tenantRow === undefined ? [{ external_key: tenantExternalKey }] : options.tenantRow ? [options.tenantRow] : [] };
      }

      if (text === invitationOrganizationUnitForUpdateSql) {
        return { rows: options.organizationUnitRow === undefined ? [] : options.organizationUnitRow ? [options.organizationUnitRow] : [] };
      }

      if ((text.includes("lower(invitations.email::text) = $2") && text.includes("status = 'pending'"))) {
        return { rows: [] };
      }

      if (text === existingStaffForUpdateSql) {
        return { rows: options.existingStaffRow === undefined ? [] : options.existingStaffRow ? [options.existingStaffRow] : [] };
      }

      if (text === planUsageSql) {
        return { rows: options.planUsageRow === undefined ? [{ payload: {} }] : options.planUsageRow ? [options.planUsageRow] : [] };
      }

      if (text.includes("INSERT INTO enterprise_users") && text.includes("'invited'")) {
        return {
          rows:
            options.staffUpsertRow === undefined
              ? [
                  {
                    email: values?.[4],
                    external_key: values?.[3],
                    metadata: values?.[6],
                    name: values?.[5],
                    status: "invited"
                  }
                ]
              : options.staffUpsertRow
                ? [options.staffUpsertRow]
                : []
        };
      }

      if (text.includes("INSERT INTO enterprise_users") && text.includes("'active'")) {
        staffExternalKeyUsed = (values?.[3] as string) ?? staffExternalKeyUsed;

        return {
          rows:
            options.staffUpsertRow === undefined
              ? [
                  {
                    email: values?.[4],
                    external_key: values?.[3],
                    metadata: values?.[6],
                    name: values?.[5],
                    status: "active"
                  }
                ]
              : options.staffUpsertRow
                ? [options.staffUpsertRow]
                : []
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

      if (text.includes("INSERT INTO enterprise_invitations")) {
        return {
          rows:
            options.invitationCreateRow === undefined
              ? [
                  {
                    email: values?.[5],
                    expires_at: values?.[9],
                    external_key: values?.[4],
                    status: "pending",
                    token_preview: values?.[8]
                  }
                ]
              : options.invitationCreateRow
                ? [options.invitationCreateRow]
                : []
        };
      }

      if (text.includes("FOR UPDATE OF invitations")) {
        return { rows: [{ external_key: values?.[1], status: "pending" }] };
      }

      if (text.includes("enterprise_invitation_expire_update") || text.includes("status = 'expired'")) {
        return { rows: [{}] };
      }

      if (text.includes("enterprise_invitation_accept_update") || text.includes("status = 'accepted'")) {
        return {
          rows: [
            {
              accepted_at: values?.[3],
              accepted_by_external_key: staffExternalKeyUsed,
              external_key: values?.[1],
              status: "accepted"
            }
          ]
        };
      }

      if (text.includes("status = 'revoked'")) {
        return {
          rows: [
            {
              external_key: values?.[1],
              metadata: values?.[3],
              revoked_at: values?.[2],
              status: "revoked"
            }
          ]
        };
      }

      if (text.includes("enterprise_invitation_accept_session_insert") || text.includes("INSERT INTO enterprise_sessions")) {
        return {
          rows:
            options.sessionInsertRow === undefined
              ? [
                  {
                    created_at: values?.[7],
                    device_name: values?.[4],
                    expires_at: values?.[8],
                    external_key: values?.[3],
                    ip_address: values?.[5],
                    last_seen_at: values?.[7],
                    status: "active",
                    tenant_external_key: tenantExternalKey,
                    user_external_key: staffExternalKeyUsed
                  }
                ]
              : options.sessionInsertRow
                ? [options.sessionInsertRow]
                : []
        };
      }

      throw new Error(`unexpected query: ${text}`);
    }
  };
}

function createHarness(overrides: Partial<InvitationWriteModelDependencies<TestConfig>> = {}) {
  const appendAuditLogEntry = vi.fn(
    async (_input: Parameters<InvitationWriteModelDependencies<TestConfig>["appendAuditLogEntry"]>[0]) =>
      undefined
  );
  const assertInvitationEmailDomain = vi.fn();
  const assertInvitationOrganizationUnitAllowed = vi.fn(
    (input: { organizationUnit: WorkerInvitationOrganizationUnit | undefined }) => input.organizationUnit
  );
  const assertInvitationSeatCapacity = vi.fn();
  const authorizeWorkerSessionForRoute = vi.fn(async () => ({
    expiresAt: now.toISOString(),
    externalKey: "session_proof_001",
    roles: ["security.manage"],
    userExternalKey,
    userName: "Ada Lovelace",
    userUuid
  }));
  const enterpriseSessionFromRow = vi.fn((row: unknown) => {
    if (!row || typeof row !== "object") {
      return persistedSession();
    }

    const r = row as Record<string, unknown>;

    if ("id" in r) {
      return row as unknown as EnterpriseSession;
    }

    if ("external_key" in r) {
      return persistedSession({
        createdAt: (r.created_at as string) ?? now.toISOString(),
        deviceName: (r.device_name as string) ?? "Chrome on macOS",
        expiresAt: (r.expires_at as string) ?? persistedSession().expiresAt,
        id: (r.external_key as string) ?? "session_001",
        ipAddress: (r.ip_address as string) ?? "203.0.113.10",
        lastSeenAt: (r.last_seen_at as string) ?? now.toISOString(),
        status: (r.status as EnterpriseSession["status"]) ?? "active",
        tenantId: (r.tenant_external_key as string) ?? tenantExternalKey,
        userId: (r.user_external_key as string) ?? "teacher_001"
      });
    }

    return persistedSession();
  });
  const existingStaffFromRow = vi.fn((row: unknown) => {
    if (!row) {
      return undefined;
    }

    const r = row as Record<string, unknown>;

    if ("externalKey" in r) {
      return row as unknown as WorkerInvitationExistingStaff;
    }

    if ("external_key" in r) {
      return existingStaff({
        email: (r.email as string) ?? existingStaff().email,
        externalKey: (r.external_key as string) ?? existingStaff().externalKey,
        metadata: (r.metadata as Record<string, unknown>) ?? existingStaff().metadata,
        name: (r.name as string) ?? existingStaff().name,
        status: (r.status as WorkerInvitationExistingStaff["status"]) ?? existingStaff().status
      });
    }

    return existingStaff();
  });
  const invitationOrganizationUnitFromRow = vi.fn((row: unknown) => {
    if (!row) {
      return undefined;
    }

    return organizationUnit();
  });
  const invitationRoles = vi.fn((value: unknown): EnterpriseRole[] =>
    Array.isArray(value) && value.length ? (value as EnterpriseRole[]) : ["teacher"]
  );
  const invitationMetadata = vi.fn((value: unknown) =>
    value && typeof value === "object" ? (value as Record<string, unknown>) : {}
  );
  const invitationRowText = vi.fn((value: unknown, authorityName: string) => {
    if (typeof value === "string" && value.length) {
      return value;
    }

    if (authorityName === "invitation_external_key") {
      return "invite_001";
    }

    if (authorityName === "invitation_email") {
      return "teacher@northview.edu";
    }

    if (authorityName === "invitation_token_preview") {
      return invitationCodeDigest("00112233445566778899AABBCCDDEEFF");
    }

    return "invitation_row_text_value";
  });
  const invitationRowOptionalText = vi.fn((value: unknown) =>
    typeof value === "string" && value.length ? value : undefined
  );
  const invitationRowIso = vi.fn((value: unknown, authorityName: string) => {
    if (typeof value === "string") {
      const parsed = Date.parse(value);

      if (Number.isFinite(parsed)) {
        return new Date(parsed).toISOString();
      }
    }

    if (authorityName === "invitation_expires_at") {
      return new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();
    }

    return now.toISOString();
  });
  const invitationRowOptionalIso = vi.fn((value: unknown) => {
    if (typeof value === "string") {
      const parsed = Date.parse(value);

      if (Number.isFinite(parsed)) {
        return new Date(parsed).toISOString();
      }
    }

    return undefined;
  });
  const operationalRecordRowFromQueryRow = vi.fn((row: unknown) => row);
  const planUsageFromRow = vi.fn(async () => ({ ok: true }));
  const tenantProfileFromRow = vi.fn(() => ({ ssoEnforcedForStaff: false, ssoStatus: "connected" }));
  const timestampMs = vi.fn((value: unknown) => {
    if (typeof value === "string") {
      const parsed = Date.parse(value);

      return Number.isFinite(parsed) ? parsed : undefined;
    }

    return undefined;
  });
  const userRoleFromRow = vi.fn((row: unknown) => (row as { role: EnterpriseRole }).role);
  const enforceInvitationFailureRateLimit = vi.fn(async () => undefined);
  const enforceRateLimit = vi.fn(async () => undefined);
  const dependencies: InvitationWriteModelDependencies<TestConfig> = {
    appendAuditLogEntry,
    assertInvitationEmailDomain,
    assertInvitationOrganizationUnitAllowed,
    assertInvitationSeatCapacity,
    authorizeWorkerSessionForRoute,
    claimWorkerIdempotencyKey: vi.fn(async () => ({
      leaseGeneration: "1",
      recordId: "00000000-0000-4000-8000-000000000001",
      status: "started" as const
    })),
    completeWorkerIdempotencyKey: vi.fn(async () => undefined),
    failWorkerIdempotencyKey: vi.fn(async () => undefined),
    createAuthorizationError(status, code) {
      return new TestAuthorizationError(status, code);
    },
    emailLockSql,
    enterpriseSessionFromRow,
    enforceInvitationFailureRateLimit,
    enforceRateLimit,
    existingStaffForUpdateSql,
    existingStaffFromRow,
    generatedInvitedTeacherExternalKey: vi.fn((nowArg: Date) => `teacher_${nowArg.getTime()}_generated`),
    invitationMetadata,
    invitationOrganizationUnitForUpdateSql,
    invitationOrganizationUnitFromRow,
    invitationRoles,
    invitationRowIso,
    invitationRowOptionalIso,
    invitationRowOptionalText,
    invitationRowText,
    operationalRecordRowFromQueryRow,
    planUsageFromRow,
    planUsageSql,
    requestIpAddressForSession: vi.fn(() => "203.0.113.10"),
    requestUserAgentForAudit: vi.fn(() => "Chrome"),
    requiredSessionProof: vi.fn(() => "session_proof_001"),
    serviceName: "digentra-classroom-api-test",
    tenantExternalKeyToUuid: vi.fn(async () => tenantUuid),
    tenantProfileFromRow,
    tenantProfileSql,
    timestampMs,
    userRoleFromRow,
    userRolesDeleteSql,
    userRolesInsertSql,
    workerEnterpriseRequestHash: vi.fn(async () => "a".repeat(64)),
    workerIdempotencyKeyFromRequest: vi.fn((request: Request) => {
      const key = request.headers.get("Idempotency-Key")?.trim();

      if (!key) {
        throw new TestAuthorizationError(409, "idempotency_key_required");
      }

      return key;
    }),
    ...overrides
  };

  return {
    appendAuditLogEntry,
    assertInvitationEmailDomain,
    assertInvitationOrganizationUnitAllowed,
    assertInvitationSeatCapacity,
    authorizeWorkerSessionForRoute,
    dependencies,
    enforceInvitationFailureRateLimit,
    enforceRateLimit,
    existingStaffFromRow,
    invitationRowIso,
    invitationRowOptionalIso,
    invitationRowOptionalText,
    invitationRowText,
    tenantProfileFromRow,
    ...createInvitationWriteModel(dependencies)
  };
}

function createInput(overrides: Record<string, unknown> = {}) {
  return {
    audience: "digentra-classroom-api",
    config: {
      sessionTokenAudience: "digentra-classroom-api",
      workerAppRateLimitMax: 120,
      workerAppRateLimitStore: "postgres" as const,
      workerAppRateLimitWindowMs: 60_000
    },
    connectionString: "postgres://user:secret-password@host/db",
    createPostgresClient: vi.fn(),
    now,
    recoveryEncryptionKey: "k".repeat(48),
    request: new Request("https://worker.test/api/enterprise/invitations", {
      headers: { "Idempotency-Key": "invitation-create:unit:001" },
      method: "POST"
    }),
    requestBody: {
      email: "teacher@northview.edu",
      expiresInDays: 7,
      roles: ["teacher"] as EnterpriseRole[]
    },
    requestId: "req_001",
    tenantExternalKey,
    ...overrides
  };
}

function acceptInput(overrides: Record<string, unknown> = {}) {
  return {
    audience: "digentra-classroom-api",
    config: {
      sessionTokenAudience: "digentra-classroom-api",
      workerAppRateLimitMax: 120,
      workerAppRateLimitStore: "postgres" as const,
      workerAppRateLimitWindowMs: 60_000
    },
    connectionString: "postgres://user:secret-password@host/db",
    createPostgresClient: vi.fn(),
    now,
    recoveryEncryptionKey: "k".repeat(48),
    request: new Request("https://worker.test/api/enterprise/auth/accept-invitation", {
      headers: { "Idempotency-Key": "invitation-accept:worker:001" },
      method: "POST"
    }),
    requestBody: {
      acceptanceCode: "00112233445566778899AABBCCDDEEFF",
      deviceName: "Chrome on macOS",
      invitationId: "invite_001"
    },
    requestId: "req_001",
    tenantExternalKey,
    ...overrides
  };
}

function revokeInput(overrides: Record<string, unknown> = {}) {
  return {
    audience: "digentra-classroom-api",
    config: {
      sessionTokenAudience: "digentra-classroom-api",
      workerAppRateLimitMax: 120,
      workerAppRateLimitStore: "postgres" as const,
      workerAppRateLimitWindowMs: 60_000
    },
    connectionString: "postgres://user:secret-password@host/db",
    createPostgresClient: vi.fn(),
    invitationId: "invite_001",
    now,
    request: new Request("https://worker.test/api/enterprise/invitations/invite_001/revoke", { method: "POST" }),
    requestId: "req_001",
    tenantExternalKey,
    ...overrides
  };
}

describe("createEnterpriseInvitationInPostgres", () => {
  it("sets the tenant RLS GUC as the first statement after BEGIN", async () => {
    const client = createFakeClient();
    const { createEnterpriseInvitationInPostgres } = createHarness();

    await createEnterpriseInvitationInPostgres({
      ...createInput(),
      createPostgresClient: () => client
    });

    expect(client.queries[0]?.text).toBe("BEGIN");
    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with security.manage before acquiring the email lock", async () => {
    const client = createFakeClient();
    const { authorizeWorkerSessionForRoute, createEnterpriseInvitationInPostgres } = createHarness();

    await createEnterpriseInvitationInPostgres({
      ...createInput(),
      createPostgresClient: () => client
    });

    expect(authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "security.manage", tenantUuid })
    );
    expect(client.queries[2]?.text).toBe(emailLockSql);
  });

  it("requires an idempotency key after authorization and before business locks", async () => {
    const client = createFakeClient();
    const { appendAuditLogEntry, createEnterpriseInvitationInPostgres } = createHarness();

    await expect(
      createEnterpriseInvitationInPostgres({
        ...createInput({
          request: new Request("https://worker.test/api/enterprise/invitations", {
            method: "POST"
          })
        }),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "idempotency_key_required" });

    expect(client.queries.map((query) => query.text)).toEqual([
      "BEGIN",
      "SELECT set_config('app.tenant_id', $1, true)",
      "ROLLBACK"
    ]);
    expect(appendAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects with 503 when the tenant profile is missing", async () => {
    const client = createFakeClient({ tenantRow: null });
    const { createEnterpriseInvitationInPostgres } = createHarness();

    await expect(
      createEnterpriseInvitationInPostgres({
        ...createInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "tenant_profile_authority_missing", status: 503 });
  });

  it("rejects with 409 when a pending invitation for the email already exists", async () => {
    const client = createFakeClient();
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text.includes("status = 'pending'") && text.includes("lower(invitations.email::text)")) {
        return { rows: [{ status: "pending" }] };
      }

      return createFakeClient().query(text, values);
    };
    const { createEnterpriseInvitationInPostgres } = createHarness();

    await expect(
      createEnterpriseInvitationInPostgres({
        ...createInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "invitation_pending_duplicate", status: 409 });
  });

  it("rejects with 409 when the matched staff seat is already active", async () => {
    const client = createFakeClient({ existingStaffRow: { external_key: "teacher_001" } });
    const { createEnterpriseInvitationInPostgres, existingStaffFromRow } = createHarness();
    existingStaffFromRow.mockReturnValue(existingStaff({ status: "active" }));

    await expect(
      createEnterpriseInvitationInPostgres({
        ...createInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "staff_seat_already_active", status: 409 });
  });

  it("rejects with 503 when plan usage is missing", async () => {
    const client = createFakeClient({ planUsageRow: null });
    const { createEnterpriseInvitationInPostgres } = createHarness();

    await expect(
      createEnterpriseInvitationInPostgres({
        ...createInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "plan_usage_authority_missing", status: 503 });
  });

  it("requires zero additional seats for an already-invited staff member", async () => {
    const client = createFakeClient({ existingStaffRow: { external_key: "teacher_001" } });
    const { assertInvitationSeatCapacity, createEnterpriseInvitationInPostgres, existingStaffFromRow } = createHarness();
    existingStaffFromRow.mockReturnValue(existingStaff({ status: "invited" }));

    await createEnterpriseInvitationInPostgres({
      ...createInput(),
      createPostgresClient: () => client
    });

    expect(assertInvitationSeatCapacity).toHaveBeenCalledWith(
      expect.objectContaining({ additionalSeats: 0 })
    );
  });

  it("requires one additional seat for a brand new staff member", async () => {
    const client = createFakeClient();
    const { assertInvitationSeatCapacity, createEnterpriseInvitationInPostgres } = createHarness();

    await createEnterpriseInvitationInPostgres({
      ...createInput(),
      createPostgresClient: () => client
    });

    expect(assertInvitationSeatCapacity).toHaveBeenCalledWith(
      expect.objectContaining({ additionalSeats: 1 })
    );
  });

  it("rejects with 409 when the staff upsert does not return a matching invited row", async () => {
    const client = createFakeClient({ staffUpsertRow: { external_key: "wrong_key", status: "invited" } });
    const { createEnterpriseInvitationInPostgres } = createHarness();

    await expect(
      createEnterpriseInvitationInPostgres({
        ...createInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "invitation_staff_not_persisted", status: 409 });
  });

  it("rejects with 409 when the persisted roles do not match the requested roles", async () => {
    const client = createFakeClient();
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text === userRolesInsertSql) {
        return { rows: [{ role: "student" }] };
      }

      return createFakeClient().query(text, values);
    };
    const { createEnterpriseInvitationInPostgres } = createHarness();

    await expect(
      createEnterpriseInvitationInPostgres({
        ...createInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "invitation_staff_roles_not_persisted", status: 409 });
  });

  it("rolls back the transaction when the staff upsert throws", async () => {
    const client = createFakeClient();
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text.includes("INSERT INTO enterprise_users") && text.includes("'invited'")) {
        client.queries.push({ text, values });
        throw new Error("staff_upsert_failed");
      }

      return innerQuery(text, values);
    };
    const { createEnterpriseInvitationInPostgres } = createHarness();

    await expect(
      createEnterpriseInvitationInPostgres({
        ...createInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("staff_upsert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the invitation insert throws", async () => {
    const client = createFakeClient();
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text.includes("INSERT INTO enterprise_invitations")) {
        client.queries.push({ text, values });
        throw new Error("invitation_insert_failed");
      }

      if (text === userRolesInsertSql) {
        return { rows: [{ role: "teacher" }] };
      }

      return innerQuery(text, values);
    };
    const { createEnterpriseInvitationInPostgres } = createHarness();

    await expect(
      createEnterpriseInvitationInPostgres({
        ...createInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("invitation_insert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when appending the invitation.created audit entry throws", async () => {
    const client = createFakeClient();
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text === userRolesInsertSql) {
        client.queries.push({ text, values });
        return { rows: [{ role: "teacher" }] };
      }

      return innerQuery(text, values);
    };
    const { createEnterpriseInvitationInPostgres, dependencies } = createHarness();
    (dependencies.appendAuditLogEntry as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("audit_append_failed")
    );

    await expect(
      createEnterpriseInvitationInPostgres({
        ...createInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("audit_append_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("records an invitation.created audit entry and returns the persisted invitation on success", async () => {
    const client = createFakeClient();
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text === userRolesInsertSql) {
        return { rows: [{ role: "teacher" }] };
      }

      return createFakeClient().query(text, values);
    };
    const { appendAuditLogEntry, createEnterpriseInvitationInPostgres } = createHarness();

    const result = await createEnterpriseInvitationInPostgres({
      ...createInput(),
      createPostgresClient: () => client
    });

    expect(result.responseBody.result.invitation.email).toBe("teacher@northview.edu");
    expect(result.responseBody.result.invitation.status).toBe("pending");
    expect(result.responseBody.result.invitation).not.toHaveProperty("tokenPreview");
    expect(appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "invitation.created", entityType: "invitation" })
    );
  });

  it("returns a one-time 128-bit invitation code while persisting only its SHA-256 digest", async () => {
    const client = createFakeClient();
    const { createEnterpriseInvitationInPostgres } = createHarness();

    const result = await createEnterpriseInvitationInPostgres({
      ...createInput(),
      createPostgresClient: () => client
    });
    const insert = client.queries.find((query) =>
      query.text.includes("INSERT INTO enterprise_invitations")
    );

    expect(result.responseBody.result.acceptanceCode).toMatch(/^[A-F0-9]{32}$/);
    expect(insert?.values?.[8]).toMatch(/^sha256:[a-f0-9]{64}$/);
    expect(insert?.values?.[8]).not.toBe(result.responseBody.result.acceptanceCode);
    expect(JSON.stringify(client.queries)).not.toContain(result.responseBody.result.acceptanceCode);
  });

  it("replays the encrypted code only after matching the persisted invitation authority", async () => {
    const firstClient = createFakeClient();
    const firstHarness = createHarness();
    const created = await firstHarness.createEnterpriseInvitationInPostgres({
      ...createInput(),
      createPostgresClient: () => firstClient
    });
    const completion = vi.mocked(
      firstHarness.dependencies.completeWorkerIdempotencyKey
    ).mock.calls[0]?.[0];

    if (!completion?.recovery) {
      throw new Error("expected encrypted invitation recovery completion");
    }

    const publicInvitation = created.responseBody.result.invitation;
    const replayClient = createFakeClient();
    const replayQuery = replayClient.query.bind(replayClient);
    replayClient.query = async (text: string, values?: readonly unknown[]) => {
      if (text.includes("enterprise_invitation_accept_for_update")) {
        replayClient.queries.push({ text, values });
        return {
          rows: [
            {
              created_at: publicInvitation.createdAt,
              email: publicInvitation.email,
              expires_at: publicInvitation.expiresAt,
              external_key: publicInvitation.id,
              invited_by_external_key: publicInvitation.invitedById,
              invited_by_name: publicInvitation.invitedByName,
              metadata: {},
              roles: publicInvitation.roles,
              status: publicInvitation.status,
              token_preview: invitationCodeDigest(
                created.responseBody.result.acceptanceCode
              )
            }
          ]
        };
      }

      return replayQuery(text, values);
    };
    const replayHarness = createHarness({
      claimWorkerIdempotencyKey: vi.fn(async () => ({
        recordId: completion.recordId,
        recovery: {
          ciphertext: completion.recovery!.ciphertext,
          expiresAt: "2026-07-14T08:05:00.000Z",
          purpose: completion.recovery!.purpose
        },
        responseBody: completion.responseBody,
        responseStatus: completion.responseStatus,
        status: "replayed" as const
      }))
    });
    const replayed = await replayHarness.createEnterpriseInvitationInPostgres({
      ...createInput(),
      createPostgresClient: () => replayClient
    });

    expect(replayed).toEqual({ ...created, replayed: true });
    expect(replayClient.queries.some((query) => query.text === emailLockSql)).toBe(false);
    expect(replayClient.queries.some((query) =>
      query.text.includes("INSERT INTO enterprise_invitations")
    )).toBe(false);
    expect(replayHarness.appendAuditLogEntry).not.toHaveBeenCalled();
    expect(replayHarness.dependencies.completeWorkerIdempotencyKey).not.toHaveBeenCalled();
  });

  it("never includes the connection string in a thrown error message", async () => {
    const client = createFakeClient({ tenantRow: null });
    const { createEnterpriseInvitationInPostgres } = createHarness();
    const secretConnectionString = "postgres://user:super-secret-password@host/db";

    try {
      await createEnterpriseInvitationInPostgres({
        ...createInput({ connectionString: secretConnectionString }),
        createPostgresClient: () => client
      });
      throw new Error("expected createEnterpriseInvitationInPostgres to reject");
    } catch (error) {
      expect(String((error as Error).message)).not.toContain("super-secret-password");
    }
  });
});

describe("acceptEnterpriseInvitationInPostgres", () => {
  it("sets the tenant RLS GUC as the first statement after BEGIN", async () => {
    const client = createFakeClient();
    const { acceptEnterpriseInvitationInPostgres, invitationRowText } = createHarness();
    invitationRowText.mockReturnValue("ABCD1234");

    await acceptEnterpriseInvitationInPostgres({
      ...acceptInput(),
      createPostgresClient: () => client
    }).catch(() => undefined);

    expect(client.queries[0]?.text).toBe("BEGIN");
    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
  });

  it("rejects with 404 when the invitation is not found", async () => {
    const client = createFakeClient();
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text.includes("FOR UPDATE OF invitations") && text.includes("$2")) {
        return { rows: [] };
      }

      return createFakeClient().query(text, values);
    };
    const { acceptEnterpriseInvitationInPostgres } = createHarness();

    await expect(
      acceptEnterpriseInvitationInPostgres({
        ...acceptInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "invitation_not_found", status: 404 });
  });

  it("rejects with 409 when the invitation is not pending", async () => {
    const acceptedClient = createFakeClient();
    acceptedClient.query = async (text: string, values?: readonly unknown[]) => {
      if (text.includes("FOR UPDATE OF invitations") && text.includes("$2")) {
        return { rows: [{ status: "accepted" }] };
      }

      return createFakeClient().query(text, values);
    };
    const harness = createHarness();

    await expect(
      harness.acceptEnterpriseInvitationInPostgres({
        ...acceptInput(),
        createPostgresClient: () => acceptedClient
      })
    ).rejects.toMatchObject({ status: 409 });
  });

  it("replays the exact accepted session token after a lost response without credential reissue", async () => {
    const client = createFakeClient();
    const innerQuery = client.query.bind(client);
    const acceptedAt = new Date(now.getTime() - 60_000).toISOString();
    const sessionToken = `dst1.${"a".repeat(32)}.${"b".repeat(43)}`;
    const recordId = "00000000-0000-4000-8000-000000000031";
    const requestHash = "a".repeat(64);
    const recoveryCiphertext = await encryptWorkerSecret({
      additionalData: enterpriseInvitationAcceptanceIdempotencyAdditionalData({
        idempotencyKey: "invitation-accept:worker:001",
        invitationId: "invite_001",
        operationKey: "enterprise.invitations.accept",
        recordId,
        requestHash,
        requestMethod: "POST",
        requestPath: "/api/enterprise/auth/accept-invitation",
        sessionId: "session_recovery_001",
        tenantExternalKey
      }),
      encryptionKey: "k".repeat(48),
      secret: sessionToken
    });
    const recoverySessionRow = {
      created_at: acceptedAt,
      device_name: "Chrome on macOS",
      expires_at: new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString(),
      external_key: "session_recovery_001",
      ip_address: "203.0.113.10",
      last_seen_at: acceptedAt,
      session_uuid: "55555555-5555-5555-8555-555555555555",
      status: "active",
      tenant_external_key: tenantExternalKey,
      user_external_key: "teacher_001",
      user_name: "Ada Lovelace",
      user_agent: "Chrome"
    };
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text.includes("enterprise_invitation_accept_for_update")) {
        client.queries.push({ text, values });
        return {
          rows: [
            {
              accepted_at: acceptedAt,
              accepted_by_external_key: "teacher_001",
              created_at: new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString(),
              expires_at: new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString(),
              external_key: "invite_001",
              status: "accepted",
              token_preview: invitationCodeDigest("ABCD1234")
            }
          ]
        };
      }

      if (text.includes("enterprise_invitation_accept_replay_session_authority")) {
        client.queries.push({ text, values });
        return { rows: [recoverySessionRow] };
      }

      return innerQuery(text, values);
    };
    const { acceptEnterpriseInvitationInPostgres, appendAuditLogEntry, dependencies } = createHarness({
      claimWorkerIdempotencyKey: vi.fn(async () => ({
        recordId,
        recovery: {
          ciphertext: recoveryCiphertext,
          expiresAt: new Date(now.getTime() + 5 * 60_000).toISOString(),
          purpose: "invitation_session_token" as const
        },
        responseBody: {
          result: {
            invitationId: "invite_001",
            sessionId: "session_recovery_001"
          },
          success: true as const
        },
        responseStatus: 200,
        status: "replayed" as const
      }))
    });

    const recovered = await acceptEnterpriseInvitationInPostgres({
      ...acceptInput(),
      createPostgresClient: () => client
    });

    expect(recovered.invitation.status).toBe("accepted");
    expect(recovered.session.id).toBe("session_recovery_001");
    expect(recovered.sessionToken).toBe(sessionToken);
    expect(client.queries.at(-1)?.text).toBe("COMMIT");
    expect(
      client.queries.flatMap((query) => query.values ?? [])
    ).not.toContain(sessionToken);
    expect(client.queries.some((query) =>
      query.text.includes("credential_recovery_token_update")
    )).toBe(false);
    expect(appendAuditLogEntry).not.toHaveBeenCalledWith(
      expect.objectContaining({ action: "session.credential_reissued" })
    );
    expect(dependencies.completeWorkerIdempotencyKey).not.toHaveBeenCalled();
  });

  it("fails closed when a replayed credential has no live database-clock session authority", async () => {
    const client = createFakeClient();
    const innerQuery = client.query.bind(client);
    const sessionToken = `dst1.${"a".repeat(32)}.${"b".repeat(43)}`;
    const recordId = "00000000-0000-4000-8000-000000000032";
    const requestHash = "a".repeat(64);
    const recoveryCiphertext = await encryptWorkerSecret({
      additionalData: enterpriseInvitationAcceptanceIdempotencyAdditionalData({
        idempotencyKey: "invitation-accept:worker:001",
        invitationId: "invite_001",
        operationKey: "enterprise.invitations.accept",
        recordId,
        requestHash,
        requestMethod: "POST",
        requestPath: "/api/enterprise/auth/accept-invitation",
        sessionId: "session_recovery_001",
        tenantExternalKey
      }),
      encryptionKey: "k".repeat(48),
      secret: sessionToken
    });
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text.includes("enterprise_invitation_accept_for_update")) {
        client.queries.push({ text, values });
        return {
          rows: [
            {
              accepted_at: new Date(now.getTime() - 60_000).toISOString(),
              accepted_by_external_key: "teacher_001",
              created_at: new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString(),
              expires_at: new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString(),
              external_key: "invite_001",
              status: "accepted",
              token_preview: invitationCodeDigest("ABCD1234")
            }
          ]
        };
      }

      if (text.includes("enterprise_invitation_accept_replay_session_authority")) {
        client.queries.push({ text, values });
        return { rows: [] };
      }

      return innerQuery(text, values);
    };
    const { acceptEnterpriseInvitationInPostgres } = createHarness({
      claimWorkerIdempotencyKey: vi.fn(async () => ({
        recordId,
        recovery: {
          ciphertext: recoveryCiphertext,
          expiresAt: new Date(now.getTime() + 5 * 60_000).toISOString(),
          purpose: "invitation_session_token" as const
        },
        responseBody: {
          result: {
            invitationId: "invite_001",
            sessionId: "session_recovery_001"
          },
          success: true as const
        },
        responseStatus: 200,
        status: "replayed" as const
      }))
    });

    await expect(
      acceptEnterpriseInvitationInPostgres({
        ...acceptInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({
      code: "invitation_accept_replay_session_unavailable",
      status: 409
    });
    expect(
      client.queries.some((query) =>
        query.text.includes("sessions.expires_at > statement_timestamp()")
      )
    ).toBe(true);
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rejects with 403 when the acceptance code does not match", async () => {
    const client = createFakeClient();
    const {
      acceptEnterpriseInvitationInPostgres,
      dependencies,
      enforceInvitationFailureRateLimit,
      enforceRateLimit,
      invitationRowIso,
      invitationRowText
    } = createHarness();
    invitationRowText.mockImplementation((value: unknown, authorityName: string) =>
      authorityName === "invitation_token_preview"
        ? invitationCodeDigest("WXYZ9999")
        : "invitation_row_text_value"
    );
    invitationRowIso.mockImplementation((value: unknown, authorityName: string) =>
      authorityName === "invitation_expires_at"
        ? new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString()
        : now.toISOString()
    );

    await expect(
      acceptEnterpriseInvitationInPostgres({
        ...acceptInput({ requestBody: { acceptanceCode: "0000AAAA", deviceName: "Chrome", invitationId: "invite_001" } }),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "invitation_code_invalid", status: 403 });
    expect(enforceRateLimit).toHaveBeenCalledWith(
      expect.objectContaining({ operation: "invitation-accept" })
    );
    expect(enforceInvitationFailureRateLimit).toHaveBeenCalledWith(
      expect.objectContaining({
        invitationId: "invite_001",
        tenantExternalKey
      })
    );
    expect(dependencies.failWorkerIdempotencyKey).toHaveBeenCalledWith(
      expect.objectContaining({
        leaseGeneration: "1",
        recordId: "00000000-0000-4000-8000-000000000001",
        tenantUuid
      })
    );
    expect(client.queries.at(-1)?.text).toBe("COMMIT");
  });

  it("fails closed without consuming the invitation when the failure budget is unavailable", async () => {
    const client = createFakeClient();
    const failureLimiter = vi.fn(async () => {
      throw new TestAuthorizationError(503, "worker_rate_limit_unavailable");
    });
    const {
      acceptEnterpriseInvitationInPostgres,
      dependencies,
      invitationRowIso,
      invitationRowText
    } = createHarness({
      enforceInvitationFailureRateLimit: failureLimiter
    });
    invitationRowText.mockImplementation((value: unknown, authorityName: string) =>
      authorityName === "invitation_token_preview"
        ? invitationCodeDigest("WXYZ9999")
        : "invitation_row_text_value"
    );
    invitationRowIso.mockImplementation((value: unknown, authorityName: string) =>
      authorityName === "invitation_expires_at"
        ? new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString()
        : now.toISOString()
    );

    await expect(
      acceptEnterpriseInvitationInPostgres({
        ...acceptInput({
          requestBody: {
            acceptanceCode: "0000AAAA",
            deviceName: "Chrome",
            invitationId: "invite_001"
          }
        }),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({
      code: "worker_rate_limit_unavailable",
      status: 503
    });
    expect(failureLimiter).toHaveBeenCalledTimes(1);
    expect(dependencies.failWorkerIdempotencyKey).not.toHaveBeenCalled();
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
    expect(
      client.queries.some((query) =>
        query.text.includes("enterprise_invitation_accept_update")
      )
    ).toBe(false);
  });

  it("never includes the connection string in a thrown error message", async () => {
    const client = createFakeClient();
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text.includes("FOR UPDATE OF invitations") && text.includes("$2")) {
        return { rows: [] };
      }

      return createFakeClient().query(text, values);
    };
    const { acceptEnterpriseInvitationInPostgres } = createHarness();
    const secretConnectionString = "postgres://user:super-secret-password@host/db";

    try {
      await acceptEnterpriseInvitationInPostgres({
        ...acceptInput({ connectionString: secretConnectionString }),
        createPostgresClient: () => client
      });
      throw new Error("expected acceptEnterpriseInvitationInPostgres to reject");
    } catch (error) {
      expect(String((error as Error).message)).not.toContain("super-secret-password");
    }
  });

  it("expires the invitation, commits (does not roll back), and unwraps the 409 invitation_expired error", async () => {
    const client = createFakeClient();
    const {
      acceptEnterpriseInvitationInPostgres,
      dependencies,
      invitationRowIso
    } = createHarness();
    invitationRowIso.mockImplementation((value: unknown, authorityName: string) => {
      if (authorityName === "invitation_created_at") {
        return new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000).toISOString();
      }

      if (authorityName === "invitation_expires_at") {
        return new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
      }

      return now.toISOString();
    });

    const error = await acceptEnterpriseInvitationInPostgres({
      ...acceptInput(),
      createPostgresClient: () => client
    }).catch((caught: unknown) => caught);

    expect((error as Error).name).not.toBe("WorkerPostgresCommittedTransactionError");
    expect((error as { code: string }).code).toBe("invitation_expired");
    expect((error as { status: number }).status).toBe(409);
    expect(client.queries.some((call) => call.text === "ROLLBACK")).toBe(false);
    expect(client.queries.at(-1)?.text).toBe("COMMIT");
    expect(client.queries.some((call) => call.text.includes("status = 'expired'"))).toBe(true);
    expect(dependencies.failWorkerIdempotencyKey).toHaveBeenCalledWith(
      expect.objectContaining({
        leaseGeneration: "1",
        recordId: "00000000-0000-4000-8000-000000000001",
        tenantUuid
      })
    );
  });

  it("rolls back the transaction when the accept staff upsert throws", async () => {
    const client = createFakeClient();
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text.includes("INSERT INTO enterprise_users") && text.includes("'active'")) {
        client.queries.push({ text, values });
        throw new Error("accept_staff_upsert_failed");
      }

      return innerQuery(text, values);
    };
    const { acceptEnterpriseInvitationInPostgres } = createHarness();

    await expect(
      acceptEnterpriseInvitationInPostgres({
        ...acceptInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("accept_staff_upsert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the session insert throws", async () => {
    const client = createFakeClient();
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text.includes("enterprise_invitation_accept_session_insert")) {
        client.queries.push({ text, values });
        throw new Error("session_insert_failed");
      }

      return innerQuery(text, values);
    };
    const { acceptEnterpriseInvitationInPostgres } = createHarness();

    await expect(
      acceptEnterpriseInvitationInPostgres({
        ...acceptInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("session_insert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the accept update throws", async () => {
    const client = createFakeClient();
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text.includes("enterprise_invitation_accept_update")) {
        client.queries.push({ text, values });
        throw new Error("accept_update_failed");
      }

      return innerQuery(text, values);
    };
    const { acceptEnterpriseInvitationInPostgres } = createHarness();

    await expect(
      acceptEnterpriseInvitationInPostgres({
        ...acceptInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("accept_update_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when appending the session.created audit entry throws", async () => {
    const client = createFakeClient();
    const { acceptEnterpriseInvitationInPostgres, dependencies } = createHarness();
    (dependencies.appendAuditLogEntry as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("audit_append_failed")
    );

    await expect(
      acceptEnterpriseInvitationInPostgres({
        ...acceptInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("audit_append_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back before commit when the issued invitation session credential is expired", async () => {
    const client = createFakeClient();
    const { acceptEnterpriseInvitationInPostgres } = createHarness({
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
      acceptEnterpriseInvitationInPostgres({
        ...acceptInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("Enterprise session credential delivery invariant failed.");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });
});

describe("revokeEnterpriseInvitationInPostgres", () => {
  it("sets the tenant RLS GUC as the first statement after BEGIN", async () => {
    const client = createFakeClient();
    const { revokeEnterpriseInvitationInPostgres } = createHarness();

    await revokeEnterpriseInvitationInPostgres({
      ...revokeInput(),
      createPostgresClient: () => client
    });

    expect(client.queries[0]?.text).toBe("BEGIN");
    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
  });

  it("authorizes with security.manage before reading the existing invitation", async () => {
    const client = createFakeClient();
    const { authorizeWorkerSessionForRoute, revokeEnterpriseInvitationInPostgres } = createHarness();

    await revokeEnterpriseInvitationInPostgres({
      ...revokeInput(),
      createPostgresClient: () => client
    });

    expect(authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "security.manage", tenantUuid })
    );
  });

  it("rejects with 404 when the invitation is not found", async () => {
    const client = createFakeClient();
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text.includes("FOR UPDATE OF invitations") && text.includes("external_key = $2")) {
        return { rows: [] };
      }

      return createFakeClient().query(text, values);
    };
    const { revokeEnterpriseInvitationInPostgres } = createHarness();

    await expect(
      revokeEnterpriseInvitationInPostgres({
        ...revokeInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "invitation_not_found", status: 404 });
  });

  it("rejects with 409 when the invitation is not revocable (already revoked)", async () => {
    const revokedStatusClient = createFakeClient();
    revokedStatusClient.query = async (text: string, values?: readonly unknown[]) => {
      if (text.includes("FOR UPDATE OF invitations") && text.includes("external_key = $2")) {
        return { rows: [{ status: "revoked" }] };
      }

      return createFakeClient().query(text, values);
    };
    const { revokeEnterpriseInvitationInPostgres } = createHarness();

    await expect(
      revokeEnterpriseInvitationInPostgres({
        ...revokeInput(),
        createPostgresClient: () => revokedStatusClient
      })
    ).rejects.toMatchObject({ status: 409 });
  });

  it("records an invitation.revoked audit entry and returns the persisted invitation on success", async () => {
    const client = createFakeClient();
    const { appendAuditLogEntry, revokeEnterpriseInvitationInPostgres } = createHarness();

    const result = await revokeEnterpriseInvitationInPostgres({
      ...revokeInput(),
      createPostgresClient: () => client
    });

    expect(result.status).toBe("revoked");
    expect(appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "invitation.revoked", entityType: "invitation" })
    );
  });

  it("rolls back the transaction when appending the invitation.revoked audit entry throws", async () => {
    const client = createFakeClient();
    const { dependencies, revokeEnterpriseInvitationInPostgres } = createHarness();
    (dependencies.appendAuditLogEntry as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("audit_append_failed")
    );

    await expect(
      revokeEnterpriseInvitationInPostgres({
        ...revokeInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("audit_append_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the update query throws", async () => {
    const client = createFakeClient();
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text.includes("status = 'revoked'")) {
        client.queries.push({ text, values });
        throw new Error("revoke_update_failed");
      }

      return innerQuery(text, values);
    };
    const { revokeEnterpriseInvitationInPostgres } = createHarness();

    await expect(
      revokeEnterpriseInvitationInPostgres({
        ...revokeInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("revoke_update_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("never includes the connection string in a thrown error message", async () => {
    const client = createFakeClient();
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text.includes("FOR UPDATE OF invitations") && text.includes("external_key = $2")) {
        return { rows: [] };
      }

      return createFakeClient().query(text, values);
    };
    const { revokeEnterpriseInvitationInPostgres } = createHarness();
    const secretConnectionString = "postgres://user:super-secret-password@host/db";

    try {
      await revokeEnterpriseInvitationInPostgres({
        ...revokeInput({ connectionString: secretConnectionString }),
        createPostgresClient: () => client
      });
      throw new Error("expected revokeEnterpriseInvitationInPostgres to reject");
    } catch (error) {
      expect(String((error as Error).message)).not.toContain("super-secret-password");
    }
  });
});

describe("createInvitationWriteModel", () => {
  it("builds the write model purely from injected dependencies with no external module state", () => {
    const dependencies: InvitationWriteModelDependencies<TestConfig> = {
      appendAuditLogEntry: vi.fn(),
      assertInvitationEmailDomain: vi.fn(),
      assertInvitationOrganizationUnitAllowed: vi.fn(),
      assertInvitationSeatCapacity: vi.fn(),
      authorizeWorkerSessionForRoute: vi.fn(),
      claimWorkerIdempotencyKey: vi.fn(),
      completeWorkerIdempotencyKey: vi.fn(),
      failWorkerIdempotencyKey: vi.fn(),
      createAuthorizationError: (status, code) => new TestAuthorizationError(status, code),
      emailLockSql,
      enterpriseSessionFromRow: vi.fn(),
      enforceInvitationFailureRateLimit: vi.fn(),
      enforceRateLimit: vi.fn(),
      existingStaffForUpdateSql,
      existingStaffFromRow: vi.fn(),
      generatedInvitedTeacherExternalKey: vi.fn(),
      invitationMetadata: vi.fn(),
      invitationOrganizationUnitForUpdateSql,
      invitationOrganizationUnitFromRow: vi.fn(),
      invitationRoles: vi.fn(),
      invitationRowIso: vi.fn(),
      invitationRowOptionalIso: vi.fn(),
      invitationRowOptionalText: vi.fn(),
      invitationRowText: vi.fn(),
      operationalRecordRowFromQueryRow: vi.fn(),
      planUsageFromRow: vi.fn(),
      planUsageSql,
      requestIpAddressForSession: vi.fn(),
      requestUserAgentForAudit: vi.fn(),
      requiredSessionProof: vi.fn(),
      serviceName: "isolated-test-service",
      tenantExternalKeyToUuid: vi.fn(),
      tenantProfileFromRow: vi.fn(),
      tenantProfileSql,
      timestampMs: vi.fn(),
      userRoleFromRow: vi.fn(),
      userRolesDeleteSql,
      userRolesInsertSql,
      workerEnterpriseRequestHash: vi.fn(),
      workerIdempotencyKeyFromRequest: vi.fn()
    };

    expect(() => createInvitationWriteModel(dependencies)).not.toThrow();
  });
});
