import { describe, expect, it, vi } from "vitest";
import {
  createUserAccessControlWriteModel,
  type EnterpriseRole,
  type EnterpriseSession,
  type UserAccessControlWriteModelDependencies
} from "./userAccessControlWriteModel";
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
const userUuid = "22222222-2222-2222-2222-222222222222";
const userExternalKey = "user_001";

function activeSession(overrides: Partial<EnterpriseSession> = {}): EnterpriseSession {
  return {
    createdAt: now.toISOString(),
    deviceName: "Chrome on macOS",
    deviceTrustLevel: "trusted",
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
  activeSessionRows?: Record<string, unknown>[];
  affectedAssignmentRows?: Record<string, unknown>[];
  deprovisionUpdateRow?: Record<string, unknown> | null;
  existingSessionRow?: Record<string, unknown> | null;
  insertedRoleRows?: Record<string, unknown>[];
  revokeUpdateRow?: Record<string, unknown> | null;
  rolePermissionRow?: Record<string, unknown> | null;
  sessionsRevokeRows?: Record<string, unknown>[];
  userAccountRow?: Record<string, unknown> | null;
  userRoleRows?: Record<string, unknown>[];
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
      queries.push({ text, values });

      if (text === "BEGIN" || text === "COMMIT" || text === "ROLLBACK") {
        return { rows: [] };
      }

      if (text === "SELECT set_config('app.tenant_id', $1, true)") {
        return { rows: [] };
      }

      if (text.includes("record_type = 'role_permission'") && text.includes("FOR UPDATE")) {
        return {
          rows:
            options.rolePermissionRow === undefined
              ? [
                  {
                    external_key: "teacher",
                    payload: {
                      description: "Standard teacher role.",
                      label: "Teacher",
                      permissions: ["resource.generate"],
                      role: "teacher"
                    },
                    payload_integrity_version: null,
                    payload_sha256: null,
                    record_type: "role_permission"
                  }
                ]
              : options.rolePermissionRow
                ? [options.rolePermissionRow]
                : []
        };
      }

      if (text.includes("users.metadata,") && text.includes("users.created_at,")) {
        return {
          rows:
            options.userAccountRow === undefined
              ? [
                  {
                    created_at: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString(),
                    metadata: {},
                    organization_unit_external_key: null,
                    roles: ["teacher"],
                    user_email: "ada@northview.edu",
                    user_external_key: "teacher_001",
                    user_name: "Ada Lovelace",
                    user_status: "active",
                    user_type: "staff",
                    user_uuid: "44444444-4444-4444-4444-444444444444"
                  }
                ]
              : options.userAccountRow
                ? [options.userAccountRow]
                : []
        };
      }

      if (text.includes("organizations.name AS organization_unit_name")) {
        return {
          rows:
            options.userAccountRow === undefined
              ? [
                  {
                    organization_unit_external_key: null,
                    organization_unit_name: null,
                    user_email: "ada@northview.edu",
                    user_external_key: userExternalKey,
                    user_name: "Ada Lovelace",
                    user_status: "active",
                    user_type: "staff",
                    user_uuid: userUuid
                  }
                ]
              : options.userAccountRow
                ? [options.userAccountRow]
                : []
        };
      }

      if (text.includes("FROM enterprise_user_roles") && text.includes("FOR UPDATE") && !text.includes("array_agg")) {
        return { rows: options.userRoleRows ?? [{ role: "teacher" }] };
      }

      if (text.includes("inserted_roles")) {
        return {
          rows:
            options.insertedRoleRows === undefined
              ? ((values?.[4] as string[] | undefined)?.map((role) => ({ role })) ?? [])
              : options.insertedRoleRows
        };
      }

      if (text.includes("DELETE FROM enterprise_user_roles")) {
        return { rows: [] };
      }

      if (text.includes("FROM enterprise_assignments assignments")) {
        return { rows: options.affectedAssignmentRows ?? [] };
      }

      if (text.includes("FOR UPDATE OF sessions") && text.includes("sessions.user_id = $2::uuid")) {
        return { rows: options.activeSessionRows ?? [] };
      }

      if (text.includes("UPDATE enterprise_users") && text.includes("deprovisioned")) {
        return {
          rows:
            options.deprovisionUpdateRow === undefined
              ? [
                  {
                    deprovisioned_at: values?.[2],
                    external_key: values?.[1],
                    metadata: values?.[3],
                    status: "deprovisioned"
                  }
                ]
              : options.deprovisionUpdateRow
                ? [options.deprovisionUpdateRow]
                : []
        };
      }

      if (text.includes("SET status = 'revoked'") && text.includes("sessions.external_key = ANY")) {
        return { rows: options.sessionsRevokeRows ?? [] };
      }

      if (text.includes("FOR UPDATE OF sessions") && text.includes("sessions.external_key = $2")) {
        return {
          rows:
            options.existingSessionRow === undefined
              ? [
                  {
                    device_name: "Chrome",
                    external_key: "session_001",
                    roles: ["teacher"],
                    status: "active",
                    user_email: "ada@northview.edu",
                    user_external_key: "teacher_001",
                    user_name: "Ada Lovelace"
                  }
                ]
              : options.existingSessionRow
                ? [options.existingSessionRow]
                : []
        };
      }

      if (text.includes("SET status = 'revoked'") && text.includes("sessions.external_key = $2")) {
        return {
          rows:
            options.revokeUpdateRow === undefined
              ? [
                  {
                    device_name: "Chrome",
                    external_key: "session_001",
                    revoked_at: values?.[2],
                    roles: ["teacher"],
                    status: "revoked",
                    user_email: "ada@northview.edu",
                    user_external_key: "teacher_001",
                    user_name: "Ada Lovelace"
                  }
                ]
              : options.revokeUpdateRow
                ? [options.revokeUpdateRow]
                : []
        };
      }

      throw new Error(`unexpected query: ${text}`);
    }
  };
}

function createHarness(
  overrides: Partial<UserAccessControlWriteModelDependencies<TestConfig>> = {}
) {
  const appendAuditLogEntry = vi.fn(async () => undefined);
  const authorizeWorkerSessionForRoute = vi.fn(async () => ({
    expiresAt: now.toISOString(),
    externalKey: "session_proof_001",
    roles: ["security.manage"],
    userExternalKey,
    userName: "Ada Lovelace",
    userUuid
  }));
  const assertOperationalRecordPayloadDigest = vi.fn(async () => undefined);
  const enterpriseSessionFromRow = vi.fn((row: unknown) => {
    const r = row as Record<string, unknown>;

    return activeSession({
      deviceName: (r.device_name as string) ?? "Chrome on macOS",
      id: (r.external_key as string) ?? "session_001",
      revokedAt: r.revoked_at as string | undefined,
      roles: (r.roles as EnterpriseRole[]) ?? ["teacher"],
      status: (r.status as EnterpriseSession["status"]) ?? "active",
      userId: (r.user_external_key as string) ?? "teacher_001",
      userName: (r.user_name as string) ?? "Ada Lovelace"
    });
  });
  const enterpriseSessionRolesFromValue = vi.fn(
    (value: unknown): EnterpriseRole[] =>
      Array.isArray(value) && value.length ? (value as EnterpriseRole[]) : ["teacher"]
  );
  const isEnterprisePermission = vi.fn((value: string) =>
    ["resource.generate", "security.manage", "roster.manage"].includes(value)
  );
  const isEnterpriseRole = (value: string): value is EnterpriseRole =>
    ["owner", "school_admin", "curriculum_lead", "teacher", "student", "reviewer"].includes(value);
  const normalizeRolePermissions = vi.fn((permissions: string[]) => Array.from(new Set(permissions)));
  const normalizeStaffRoles = vi.fn((roles: EnterpriseRole[], allowOwner: boolean) => {
    const normalized = Array.from(new Set(roles)).filter((role) => role !== "student");

    if (!normalized.length) {
      throw new TestAuthorizationError(400, "invalid_request_body");
    }

    if (!allowOwner && normalized.includes("owner")) {
      throw new TestAuthorizationError(409, "owner_role_not_assignable");
    }

    return normalized;
  });
  const timestampMs = vi.fn((value: unknown) => {
    if (typeof value === "string") {
      const parsed = Date.parse(value);

      return Number.isFinite(parsed) ? parsed : undefined;
    }

    return undefined;
  });
  const upsertOperationalRecord = vi.fn(async () => undefined);
  const userRoleFromRow = vi.fn((row: { role?: unknown }) => (row.role as EnterpriseRole) ?? "teacher");
  const workerAdminNotificationRecordWrite = vi.fn(
    (input: { notification: { id: string }; occurredAt: string }) => ({
      externalKey: input.notification.id,
      occurredAt: input.occurredAt,
      orderIndex: 0,
      payload: {},
      recordType: "admin_notification"
    })
  );
  const dependencies: UserAccessControlWriteModelDependencies<TestConfig> = {
    appendAuditLogEntry,
    assertOperationalRecordPayloadDigest,
    authorizeWorkerSessionForRoute,
    createAuthorizationError(status, code) {
      return new TestAuthorizationError(status, code);
    },
    enterpriseSessionForRevokeSql:
      "SELECT * FROM enterprise_sessions FOR UPDATE OF sessions -- for-revoke sessions.external_key = $2",
    enterpriseSessionFromRow,
    enterpriseSessionRolesFromValue,
    isEnterprisePermission,
    isEnterpriseRole,
    normalizeRolePermissions,
    normalizeStaffRoles,
    requiredSessionProof: vi.fn(() => "session_proof_001"),
    serviceName: "digentra-classroom-api-test",
    tenantExternalKeyToUuid: vi.fn(async () => tenantUuid),
    timestampMs,
    upsertOperationalRecord,
    userDeprovisionSessionsRevokeSql:
      "UPDATE enterprise_sessions sessions SET status = 'revoked' WHERE sessions.external_key = ANY($2::text[])",
    userDeprovisionUpdateSql: "UPDATE enterprise_users SET status = 'deprovisioned' WHERE external_key = $2",
    userRoleFromRow,
    userRolesDeleteSql: "DELETE FROM enterprise_user_roles WHERE tenant_id = $1 AND user_id = $2",
    userRolesInsertSql:
      "WITH inserted_roles AS (INSERT INTO enterprise_user_roles (role) SELECT unnest($5::text[]) RETURNING role) SELECT role FROM inserted_roles",
    workerAdminNotificationRecordWrite,
    ...overrides
  };

  return {
    appendAuditLogEntry,
    authorizeWorkerSessionForRoute,
    dependencies,
    enterpriseSessionFromRow,
    ...createUserAccessControlWriteModel(dependencies)
  };
}

function baseInput<T extends Record<string, unknown>>(overrides: T) {
  return {
    audience: "digentra-classroom-api",
    config: { sessionTokenAudience: "digentra-classroom-api" },
    connectionString: "postgres://user:secret-password@host/db",
    createPostgresClient: vi.fn(),
    now,
    request: new Request("https://worker.test/api/enterprise/access-control", { method: "PATCH" }),
    requestId: "req_001",
    tenantExternalKey,
    ...overrides
  };
}

describe("updateUserRolesInPostgres", () => {
  it("sets the tenant RLS GUC as the first statement after BEGIN", async () => {
    const client = createFakeClient();
    const { updateUserRolesInPostgres } = createHarness();

    await updateUserRolesInPostgres({
      ...baseInput({ requestBody: { roles: ["teacher"] }, userId: userExternalKey }),
      createPostgresClient: () => client
    });

    expect(client.queries[0]?.text).toBe("BEGIN");
    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with security.manage before reading the staff account", async () => {
    const client = createFakeClient();
    const { authorizeWorkerSessionForRoute, updateUserRolesInPostgres } = createHarness();

    await updateUserRolesInPostgres({
      ...baseInput({ requestBody: { roles: ["teacher"] }, userId: userExternalKey }),
      createPostgresClient: () => client
    });

    expect(authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "security.manage", tenantUuid })
    );
  });

  it("rejects with 404 when the staff account does not exist", async () => {
    const client = createFakeClient({ userAccountRow: null });
    const { updateUserRolesInPostgres } = createHarness();

    await expect(
      updateUserRolesInPostgres({
        ...baseInput({ requestBody: { roles: ["teacher"] }, userId: userExternalKey }),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "staff_account_not_found", status: 404 });
  });

  it("rejects with 404 when the account is a student, not staff", async () => {
    const client = createFakeClient({
      userAccountRow: {
        organization_unit_external_key: null,
        organization_unit_name: null,
        user_email: null,
        user_external_key: "student_001",
        user_name: "A Student",
        user_status: "active",
        user_type: "student",
        user_uuid: userUuid
      }
    });
    const { updateUserRolesInPostgres } = createHarness();

    await expect(
      updateUserRolesInPostgres({
        ...baseInput({ requestBody: { roles: ["teacher"] }, userId: "student_001" }),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "staff_account_not_found", status: 404 });
  });

  it("rejects with 409 when the tenant owner's role set no longer includes owner", async () => {
    const client = createFakeClient({ userRoleRows: [{ role: "owner" }] });
    const { updateUserRolesInPostgres } = createHarness();

    await expect(
      updateUserRolesInPostgres({
        ...baseInput({ requestBody: { roles: ["teacher"] }, userId: userExternalKey }),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "tenant_owner_role_required", status: 409 });
  });

  it("rejects with 409 when the persisted roles do not match the requested roles", async () => {
    const client = createFakeClient({ insertedRoleRows: [{ role: "teacher" }, { role: "curriculum_lead" }] });
    const { updateUserRolesInPostgres } = createHarness();

    await expect(
      updateUserRolesInPostgres({
        ...baseInput({ requestBody: { roles: ["teacher"] }, userId: userExternalKey }),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "user_roles_not_persisted", status: 409 });
  });

  it("records an rbac.user_roles.updated audit entry and returns the updated account on success", async () => {
    const client = createFakeClient();
    const { appendAuditLogEntry, updateUserRolesInPostgres } = createHarness();

    const result = await updateUserRolesInPostgres({
      ...baseInput({ requestBody: { roles: ["teacher"] }, userId: userExternalKey }),
      createPostgresClient: () => client
    });

    expect(result.roles).toEqual(["teacher"]);
    expect(result).not.toHaveProperty("userUuid");
    expect(appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "rbac.user_roles.updated" })
    );
  });

  it("rolls back the transaction when the roles delete throws", async () => {
    const client = createFakeClient();
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text.includes("DELETE FROM enterprise_user_roles")) {
        client.queries.push({ text, values });
        throw new Error("roles_delete_failed");
      }

      return innerQuery(text, values);
    };
    const { updateUserRolesInPostgres } = createHarness();

    await expect(
      updateUserRolesInPostgres({
        ...baseInput({ requestBody: { roles: ["teacher"] }, userId: userExternalKey }),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("roles_delete_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the roles insert throws", async () => {
    const client = createFakeClient();
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text.includes("inserted_roles")) {
        client.queries.push({ text, values });
        throw new Error("roles_insert_failed");
      }

      return innerQuery(text, values);
    };
    const { updateUserRolesInPostgres } = createHarness();

    await expect(
      updateUserRolesInPostgres({
        ...baseInput({ requestBody: { roles: ["teacher"] }, userId: userExternalKey }),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("roles_insert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when appending the audit entry throws", async () => {
    const client = createFakeClient();
    const { dependencies, updateUserRolesInPostgres } = createHarness();
    (dependencies.appendAuditLogEntry as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("audit_append_failed")
    );

    await expect(
      updateUserRolesInPostgres({
        ...baseInput({ requestBody: { roles: ["teacher"] }, userId: userExternalKey }),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("audit_append_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("never includes the connection string in a thrown error message", async () => {
    const client = createFakeClient({ userAccountRow: null });
    const { updateUserRolesInPostgres } = createHarness();
    const secretConnectionString = "postgres://user:super-secret-password@host/db";

    try {
      await updateUserRolesInPostgres({
        ...baseInput({
          connectionString: secretConnectionString,
          requestBody: { roles: ["teacher"] },
          userId: userExternalKey
        }),
        createPostgresClient: () => client
      });
      throw new Error("expected updateUserRolesInPostgres to reject");
    } catch (error) {
      expect(String((error as Error).message)).not.toContain("super-secret-password");
    }
  });
});

describe("deprovisionEnterpriseUserInPostgres", () => {
  it("sets the tenant RLS GUC as the first statement after BEGIN", async () => {
    const client = createFakeClient();
    const { deprovisionEnterpriseUserInPostgres } = createHarness();

    await deprovisionEnterpriseUserInPostgres({
      ...baseInput({ requestBody: { reason: "Left the school.", userType: "teacher" }, userId: "teacher_001" }),
      createPostgresClient: () => client
    });

    expect(client.queries[0]?.text).toBe("BEGIN");
    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
  });

  it("rejects with 404 when the target account does not exist", async () => {
    const client = createFakeClient({ userAccountRow: null });
    const { deprovisionEnterpriseUserInPostgres } = createHarness();

    await expect(
      deprovisionEnterpriseUserInPostgres({
        ...baseInput({ requestBody: { reason: "Left the school.", userType: "teacher" }, userId: "teacher_001" }),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "user_deprovision_target_not_found", status: 404 });
  });

  it("rejects with 409 when the actor tries to deprovision themselves", async () => {
    const client = createFakeClient({
      userAccountRow: {
        created_at: new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000).toISOString(),
        metadata: {},
        organization_unit_external_key: null,
        roles: ["teacher"],
        user_email: "ada@northview.edu",
        user_external_key: userExternalKey,
        user_name: "Ada Lovelace",
        user_status: "active",
        user_type: "staff",
        user_uuid: userUuid
      }
    });
    const { deprovisionEnterpriseUserInPostgres } = createHarness();

    await expect(
      deprovisionEnterpriseUserInPostgres({
        ...baseInput({
          requestBody: { reason: "Left the school.", userType: "teacher" },
          userId: userExternalKey
        }),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "user_deprovision_self_blocked", status: 409 });
  });

  it("rejects with 409 when the target is already deprovisioned", async () => {
    const client = createFakeClient({
      userAccountRow: {
        created_at: new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000).toISOString(),
        metadata: {},
        organization_unit_external_key: null,
        roles: ["teacher"],
        user_email: "ada@northview.edu",
        user_external_key: "teacher_001",
        user_name: "Ada Lovelace",
        user_status: "deprovisioned",
        user_type: "staff",
        user_uuid: "33333333-3333-3333-3333-333333333333"
      }
    });
    const { deprovisionEnterpriseUserInPostgres } = createHarness();

    await expect(
      deprovisionEnterpriseUserInPostgres({
        ...baseInput({ requestBody: { reason: "Left the school.", userType: "teacher" }, userId: "teacher_001" }),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "user_already_deprovisioned", status: 409 });
  });

  it("revokes active sessions and records a session.revoked audit entry per session", async () => {
    const client = createFakeClient({
      activeSessionRows: [
        {
          device_name: "Chrome",
          external_key: "session_001",
          roles: ["teacher"],
          user_email: "ada@northview.edu",
          user_external_key: "teacher_001",
          user_name: "Ada Lovelace"
        }
      ],
      sessionsRevokeRows: [
        {
          device_name: "Chrome",
          external_key: "session_001",
          roles: ["teacher"],
          user_email: "ada@northview.edu",
          user_external_key: "teacher_001",
          user_name: "Ada Lovelace"
        }
      ]
    });
    const { appendAuditLogEntry, deprovisionEnterpriseUserInPostgres } = createHarness();

    const result = await deprovisionEnterpriseUserInPostgres({
      ...baseInput({ requestBody: { reason: "Left the school.", userType: "teacher" }, userId: "teacher_001" }),
      createPostgresClient: () => client
    });

    expect(result.revokedSessionIds).toEqual(["session_001"]);
    expect(appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "session.revoked", entityId: "session_001" })
    );
    expect(appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "teacher.deprovisioned" })
    );
  });

  it("rejects with 409 when not all active sessions could be revoked", async () => {
    const client = createFakeClient({
      activeSessionRows: [
        {
          device_name: "Chrome",
          external_key: "session_001",
          roles: ["teacher"],
          user_email: "ada@northview.edu",
          user_external_key: "teacher_001",
          user_name: "Ada Lovelace"
        }
      ],
      sessionsRevokeRows: []
    });
    const { deprovisionEnterpriseUserInPostgres } = createHarness();

    await expect(
      deprovisionEnterpriseUserInPostgres({
        ...baseInput({ requestBody: { reason: "Left the school.", userType: "teacher" }, userId: "teacher_001" }),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "deprovision_sessions_not_revoked", status: 409 });
  });

  it("rolls back the transaction when the deprovision update throws", async () => {
    const client = createFakeClient();
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text.includes("UPDATE enterprise_users") && text.includes("deprovisioned")) {
        client.queries.push({ text, values });
        throw new Error("deprovision_update_failed");
      }

      return innerQuery(text, values);
    };
    const { deprovisionEnterpriseUserInPostgres } = createHarness();

    await expect(
      deprovisionEnterpriseUserInPostgres({
        ...baseInput({ requestBody: { reason: "Left the school.", userType: "teacher" }, userId: "teacher_001" }),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("deprovision_update_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the session-revoke update throws", async () => {
    const client = createFakeClient({
      activeSessionRows: [
        {
          device_name: "Chrome",
          external_key: "session_001",
          roles: ["teacher"],
          user_email: "ada@northview.edu",
          user_external_key: "teacher_001",
          user_name: "Ada Lovelace"
        }
      ]
    });
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text.includes("SET status = 'revoked'") && text.includes("sessions.external_key = ANY")) {
        client.queries.push({ text, values });
        throw new Error("session_revoke_failed");
      }

      return innerQuery(text, values);
    };
    const { deprovisionEnterpriseUserInPostgres } = createHarness();

    await expect(
      deprovisionEnterpriseUserInPostgres({
        ...baseInput({ requestBody: { reason: "Left the school.", userType: "teacher" }, userId: "teacher_001" }),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("session_revoke_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when appending the deprovisioned audit entry throws", async () => {
    const client = createFakeClient();
    const { deprovisionEnterpriseUserInPostgres, dependencies } = createHarness();
    (dependencies.appendAuditLogEntry as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("audit_append_failed")
    );

    await expect(
      deprovisionEnterpriseUserInPostgres({
        ...baseInput({ requestBody: { reason: "Left the school.", userType: "teacher" }, userId: "teacher_001" }),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("audit_append_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the deprovision notification upsert throws", async () => {
    const client = createFakeClient();
    const { deprovisionEnterpriseUserInPostgres, dependencies } = createHarness();
    (dependencies.upsertOperationalRecord as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("notification_upsert_failed")
    );

    await expect(
      deprovisionEnterpriseUserInPostgres({
        ...baseInput({ requestBody: { reason: "Left the school.", userType: "teacher" }, userId: "teacher_001" }),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("notification_upsert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when appending a per-session session.revoked audit entry throws", async () => {
    const client = createFakeClient({
      activeSessionRows: [
        {
          device_name: "Chrome",
          external_key: "session_001",
          roles: ["teacher"],
          user_email: "ada@northview.edu",
          user_external_key: "teacher_001",
          user_name: "Ada Lovelace"
        }
      ],
      sessionsRevokeRows: [
        {
          device_name: "Chrome",
          external_key: "session_001",
          roles: ["teacher"],
          user_email: "ada@northview.edu",
          user_external_key: "teacher_001",
          user_name: "Ada Lovelace"
        }
      ]
    });
    const { deprovisionEnterpriseUserInPostgres, dependencies } = createHarness();
    (dependencies.appendAuditLogEntry as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("session_revoked_audit_append_failed"));

    await expect(
      deprovisionEnterpriseUserInPostgres({
        ...baseInput({ requestBody: { reason: "Left the school.", userType: "teacher" }, userId: "teacher_001" }),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("session_revoked_audit_append_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("never includes the connection string in a thrown error message", async () => {
    const client = createFakeClient({ userAccountRow: null });
    const { deprovisionEnterpriseUserInPostgres } = createHarness();
    const secretConnectionString = "postgres://user:super-secret-password@host/db";

    try {
      await deprovisionEnterpriseUserInPostgres({
        ...baseInput({
          connectionString: secretConnectionString,
          requestBody: { reason: "Left the school.", userType: "teacher" },
          userId: "teacher_001"
        }),
        createPostgresClient: () => client
      });
      throw new Error("expected deprovisionEnterpriseUserInPostgres to reject");
    } catch (error) {
      expect(String((error as Error).message)).not.toContain("super-secret-password");
    }
  });
});

describe("updateRolePermissionsInPostgres", () => {
  it("sets the tenant RLS GUC as the first statement after BEGIN", async () => {
    const client = createFakeClient();
    const { updateRolePermissionsInPostgres } = createHarness();

    await updateRolePermissionsInPostgres({
      ...baseInput({ requestBody: { permissions: ["resource.generate"] }, role: "teacher" }),
      createPostgresClient: () => client
    });

    expect(client.queries[0]?.text).toBe("BEGIN");
    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
  });

  it("rejects with 409 when the role is owner", async () => {
    const client = createFakeClient();
    const { updateRolePermissionsInPostgres } = createHarness();

    await expect(
      updateRolePermissionsInPostgres({
        ...baseInput({ requestBody: { permissions: ["resource.generate"] }, role: "owner" }),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "role_permissions_locked", status: 409 });
  });

  it("rejects with 404 when the role permission record does not exist", async () => {
    const client = createFakeClient({ rolePermissionRow: null });
    const { updateRolePermissionsInPostgres } = createHarness();

    await expect(
      updateRolePermissionsInPostgres({
        ...baseInput({ requestBody: { permissions: ["resource.generate"] }, role: "teacher" }),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "role_permissions_not_found", status: 404 });
  });

  it("rejects with 409 when the existing role permission record is locked", async () => {
    const client = createFakeClient({
      rolePermissionRow: {
        external_key: "teacher",
        payload: {
          description: "Standard teacher role.",
          label: "Teacher",
          locked: true,
          permissions: ["resource.generate"],
          role: "teacher"
        },
        payload_integrity_version: null,
        payload_sha256: null,
        record_type: "role_permission"
      }
    });
    const { updateRolePermissionsInPostgres } = createHarness();

    await expect(
      updateRolePermissionsInPostgres({
        ...baseInput({ requestBody: { permissions: ["resource.generate"] }, role: "teacher" }),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "role_permissions_locked", status: 409 });
  });

  it("records an rbac.role_permissions.updated audit entry and returns the updated record on success", async () => {
    const client = createFakeClient();
    const { appendAuditLogEntry, updateRolePermissionsInPostgres } = createHarness();

    const result = await updateRolePermissionsInPostgres({
      ...baseInput({ requestBody: { permissions: ["resource.generate", "roster.manage"] }, role: "teacher" }),
      createPostgresClient: () => client
    });

    expect(result.permissions).toEqual(["resource.generate", "roster.manage"]);
    expect(appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "rbac.role_permissions.updated" })
    );
  });

  it("rolls back the transaction when the operational record upsert throws", async () => {
    const client = createFakeClient();
    const { dependencies, updateRolePermissionsInPostgres } = createHarness();
    (dependencies.upsertOperationalRecord as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("upsert_failed")
    );

    await expect(
      updateRolePermissionsInPostgres({
        ...baseInput({ requestBody: { permissions: ["resource.generate"] }, role: "teacher" }),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("upsert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when appending the audit entry throws", async () => {
    const client = createFakeClient();
    const { dependencies, updateRolePermissionsInPostgres } = createHarness();
    (dependencies.appendAuditLogEntry as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("audit_append_failed")
    );

    await expect(
      updateRolePermissionsInPostgres({
        ...baseInput({ requestBody: { permissions: ["resource.generate"] }, role: "teacher" }),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("audit_append_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("never includes the connection string in a thrown error message", async () => {
    const client = createFakeClient({ rolePermissionRow: null });
    const { updateRolePermissionsInPostgres } = createHarness();
    const secretConnectionString = "postgres://user:super-secret-password@host/db";

    try {
      await updateRolePermissionsInPostgres({
        ...baseInput({
          connectionString: secretConnectionString,
          requestBody: { permissions: ["resource.generate"] },
          role: "teacher"
        }),
        createPostgresClient: () => client
      });
      throw new Error("expected updateRolePermissionsInPostgres to reject");
    } catch (error) {
      expect(String((error as Error).message)).not.toContain("super-secret-password");
    }
  });
});

describe("revokeEnterpriseSessionInPostgres", () => {
  it("sets the tenant RLS GUC as the first statement after BEGIN", async () => {
    const client = createFakeClient();
    const { revokeEnterpriseSessionInPostgres } = createHarness();

    await revokeEnterpriseSessionInPostgres({
      ...baseInput({ sessionId: "session_001" }),
      createPostgresClient: () => client
    });

    expect(client.queries[0]?.text).toBe("BEGIN");
    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
  });

  it("rejects with 404 when the session does not exist", async () => {
    const client = createFakeClient({ existingSessionRow: null });
    const { revokeEnterpriseSessionInPostgres } = createHarness();

    await expect(
      revokeEnterpriseSessionInPostgres({
        ...baseInput({ sessionId: "session_001" }),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "session_not_found", status: 404 });
  });

  it("rejects with 409 when the session is not active", async () => {
    const client = createFakeClient({
      existingSessionRow: {
        device_name: "Chrome",
        external_key: "session_001",
        roles: ["teacher"],
        status: "revoked",
        user_email: "ada@northview.edu",
        user_external_key: "teacher_001",
        user_name: "Ada Lovelace"
      }
    });
    const { revokeEnterpriseSessionInPostgres } = createHarness();

    await expect(
      revokeEnterpriseSessionInPostgres({
        ...baseInput({ sessionId: "session_001" }),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "session_not_revocable", status: 409 });
  });

  it("rejects with 409 when the update does not persist a revoked status", async () => {
    const client = createFakeClient({ revokeUpdateRow: null });
    const { revokeEnterpriseSessionInPostgres } = createHarness();

    await expect(
      revokeEnterpriseSessionInPostgres({
        ...baseInput({ sessionId: "session_001" }),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "session_not_revocable", status: 409 });
  });

  it("records a session.revoked audit entry and returns the revoked session on success", async () => {
    const client = createFakeClient();
    const { appendAuditLogEntry, revokeEnterpriseSessionInPostgres } = createHarness();

    const result = await revokeEnterpriseSessionInPostgres({
      ...baseInput({ sessionId: "session_001" }),
      createPostgresClient: () => client
    });

    expect(result.status).toBe("revoked");
    expect(appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "session.revoked", entityId: "session_001" })
    );
  });

  it("rolls back the transaction when the revoke update throws", async () => {
    const client = createFakeClient();
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text.includes("SET status = 'revoked'") && text.includes("sessions.external_key = $2")) {
        client.queries.push({ text, values });
        throw new Error("revoke_update_failed");
      }

      return innerQuery(text, values);
    };
    const { revokeEnterpriseSessionInPostgres } = createHarness();

    await expect(
      revokeEnterpriseSessionInPostgres({
        ...baseInput({ sessionId: "session_001" }),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("revoke_update_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when appending the audit entry throws", async () => {
    const client = createFakeClient();
    const { dependencies, revokeEnterpriseSessionInPostgres } = createHarness();
    (dependencies.appendAuditLogEntry as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("audit_append_failed")
    );

    await expect(
      revokeEnterpriseSessionInPostgres({
        ...baseInput({ sessionId: "session_001" }),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("audit_append_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("never includes the connection string in a thrown error message", async () => {
    const client = createFakeClient({ existingSessionRow: null });
    const { revokeEnterpriseSessionInPostgres } = createHarness();
    const secretConnectionString = "postgres://user:super-secret-password@host/db";

    try {
      await revokeEnterpriseSessionInPostgres({
        ...baseInput({ connectionString: secretConnectionString, sessionId: "session_001" }),
        createPostgresClient: () => client
      });
      throw new Error("expected revokeEnterpriseSessionInPostgres to reject");
    } catch (error) {
      expect(String((error as Error).message)).not.toContain("super-secret-password");
    }
  });
});

describe("createUserAccessControlWriteModel", () => {
  it("builds the write model purely from injected dependencies with no external module state", () => {
    const dependencies: UserAccessControlWriteModelDependencies<TestConfig> = {
      appendAuditLogEntry: vi.fn(),
      assertOperationalRecordPayloadDigest: vi.fn(),
      authorizeWorkerSessionForRoute: vi.fn(),
      createAuthorizationError: (status, code) => new TestAuthorizationError(status, code),
      enterpriseSessionForRevokeSql: "SELECT 1",
      enterpriseSessionFromRow: vi.fn(),
      enterpriseSessionRolesFromValue: vi.fn(),
      isEnterprisePermission: vi.fn(),
      isEnterpriseRole: (value: string): value is EnterpriseRole => value === "teacher",
      normalizeRolePermissions: vi.fn(),
      normalizeStaffRoles: vi.fn(),
      requiredSessionProof: vi.fn(),
      serviceName: "isolated-test-service",
      tenantExternalKeyToUuid: vi.fn(),
      timestampMs: vi.fn(),
      upsertOperationalRecord: vi.fn(),
      userDeprovisionSessionsRevokeSql: "SELECT 1",
      userDeprovisionUpdateSql: "SELECT 1",
      userRoleFromRow: vi.fn(),
      userRolesDeleteSql: "SELECT 1",
      userRolesInsertSql: "SELECT 1",
      workerAdminNotificationRecordWrite: vi.fn()
    };

    expect(() => createUserAccessControlWriteModel(dependencies)).not.toThrow();
  });
});
