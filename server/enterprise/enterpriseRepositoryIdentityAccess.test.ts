import { afterEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseRole,
  EnterpriseSession,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import { enterpriseSessionTokenHash } from "./enterpriseSessionTokens";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function ssoSnapshot(): EnterpriseSnapshot {
  const snapshot = clone(enterpriseSnapshot);
  const organizationUnitId = snapshot.organizationUnits[0]?.id;

  return {
    ...snapshot,
    sessions: [],
    sso: {
      ...snapshot.sso,
      status: "connected"
    },
    ssoClaimMappings: [
      {
        assignedRoles: ["teacher"],
        claimKey: "role",
        createdAt: "2026-06-20T00:00:00.000Z",
        id: "sso_map_repo_postgres",
        matchType: "claim",
        matchValue: "teacher",
        organizationUnitId,
        organizationUnitName: "Northview",
        status: "enabled",
        tenantId: snapshot.tenant.id,
        updatedAt: "2026-06-20T00:00:00.000Z",
        updatedByName: "Repository Test"
      }
    ],
    teachers: []
  };
}

function sessionRevocationSnapshot(): EnterpriseSnapshot {
  const snapshot = clone(enterpriseSnapshot);

  return {
    ...snapshot,
    sessions: [
      {
        createdAt: "2026-06-20T00:00:00.000Z",
        deviceName: "Managed Mac",
        expiresAt: "2026-06-21T00:00:00.000Z",
        id: "session_repo_revoke",
        ipAddress: "127.0.0.1",
        lastSeenAt: "2026-06-20T00:00:00.000Z",
        roles: ["teacher"],
        status: "active",
        tenantId: snapshot.tenant.id,
        userEmail: "teacher@northview.edu",
        userId: "user_001",
        userName: "Northview Teacher"
      }
    ]
  };
}

function invitationSnapshot(): EnterpriseSnapshot {
  const snapshot = clone(enterpriseSnapshot);

  return {
    ...snapshot,
    invitations: [
      {
        createdAt: "2026-06-20T00:00:00.000Z",
        email: "pending.teacher@northview.edu",
        expiresAt: "2026-06-27T00:00:00.000Z",
        id: "invite_repo_revoke",
        invitedById: "user_001",
        invitedByName: "Northview Admin",
        name: "Pending Teacher",
        organizationUnitId: snapshot.organizationUnits[0]?.id,
        roles: ["teacher"],
        status: "pending",
        tenantId: snapshot.tenant.id,
        tokenPreview: "INVITE1"
      }
    ],
    teachers: []
  };
}

function demoSessionSnapshot(): EnterpriseSnapshot {
  const snapshot = clone(enterpriseSnapshot);
  const teacher = snapshot.teachers[0]!;

  return {
    ...snapshot,
    sessions: [],
    teachers: [
      {
        ...teacher,
        status: "active"
      }
    ]
  };
}

function deprovisionSnapshot(): EnterpriseSnapshot {
  const snapshot = clone(enterpriseSnapshot);
  const teacher = snapshot.teachers.find((item) => item.status === "active")!;

  return {
    ...snapshot,
    sessions: [
      {
        createdAt: "2026-06-20T00:00:00.000Z",
        deviceName: "Managed Mac",
        expiresAt: "2026-06-21T00:00:00.000Z",
        id: "session_repo_deprovision",
        ipAddress: "127.0.0.1",
        lastSeenAt: "2026-06-20T00:00:00.000Z",
        roles: teacher.roles,
        status: "active",
        tenantId: snapshot.tenant.id,
        userEmail: teacher.email,
        userId: teacher.id,
        userName: teacher.name
      }
    ],
    teachers: [teacher]
  };
}

describe("enterprise repository identity access PostgreSQL authority", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.resetModules();
    vi.restoreAllMocks();
  });

  it("writes production SSO sessions through PostgreSQL identity authority without JSON mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = ssoSnapshot();
    const transactionClient = { query: vi.fn() };
    const withPostgresTransaction = vi.fn(async (callback) =>
      callback(transactionClient)
    );
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("Production SSO session creation must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production SSO session creation must not update JSON state.");
    });
    const mirrorEnterpriseIdentityStateToPostgres = vi.fn(
      async (
        _snapshot: EnterpriseSnapshot,
        _auditLog: AuditLogEntry[],
        _client: unknown,
        _options?: { sessionTokenHashes?: Map<string, string> }
      ) => undefined
    );
    const maybeMirrorEnterpriseIdentityResultToPostgres = vi.fn(async () => {
      throw new Error("Production SSO session creation must not use JSON mirror fallback.");
    });

    vi.doMock("../db/pool", async (importOriginal) => {
      const original = await importOriginal<typeof import("../db/pool")>();

      return {
        ...original,
        withPostgresTransaction
      };
    });
    vi.doMock("./enterpriseRepositoryKernel", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseRepositoryKernel")>();

      return {
        ...original,
        assertStaffSeatCapacity: vi.fn(async () => undefined),
        createAuditLogEntry: (
          actor: {
            id: string;
            name: string;
            roles: AuditLogEntry["actorRoles"];
            requestId?: string;
            tenantId: string;
          },
          action: AuditLogEntry["action"],
          entityType: AuditLogEntry["entityType"],
          entityId?: string,
          metadata?: AuditLogEntry["metadata"]
        ): AuditLogEntry => ({
          action,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: actor.roles,
          createdAt: "2026-06-20T00:00:00.000Z",
          entityId,
          entityType,
          id: `audit_repo_${action}`,
          metadata,
          requestId: actor.requestId,
          tenantId: actor.tenantId
        }),
        createSessionRecord: (
          context: { tenantId: string; ipAddress?: string },
          subject: { email?: string; id: string; name: string; roles: EnterpriseSession["roles"] },
          deviceName: string
        ): EnterpriseSession => ({
          createdAt: "2026-06-20T00:00:00.000Z",
          deviceName,
          expiresAt: "2026-06-21T00:00:00.000Z",
          id: "session_repo_postgres",
          ipAddress: context.ipAddress ?? "127.0.0.1",
          lastSeenAt: "2026-06-20T00:00:00.000Z",
          roles: subject.roles,
          status: "active",
          tenantId: context.tenantId,
          userEmail: subject.email,
          userId: subject.id,
          userName: subject.name
        }),
        loadState,
        updateState
      };
    });
    vi.doMock("./enterprisePostgresIdentityWrites", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresIdentityWrites")>();

      return {
        ...original,
        mirrorEnterpriseIdentityStateToPostgres,
        maybeMirrorEnterpriseIdentityResultToPostgres
      };
    });

    const { createEnterpriseSsoSession } = await import("./enterpriseRepositoryIdentityAccess");
    const auth = await createEnterpriseSsoSession(
      {
        claims: {
          role: "teacher"
        },
        deviceName: "Managed Mac",
        email: "New.Teacher@Northview.edu",
        name: "New Teacher"
      },
      {
        ipAddress: "127.0.0.1",
        requestId: "req_repo_postgres",
        tenantId: baseSnapshot.tenant.id,
        userAgent: "vitest"
      },
      baseSnapshot
    );

    expect(auth.session.id).toBe("session_repo_postgres");
    expect(auth.sessionToken).toMatch(/^dst1\./);
    expect(withPostgresTransaction).toHaveBeenCalledTimes(1);
    expect(mirrorEnterpriseIdentityStateToPostgres).toHaveBeenCalledWith(
      expect.objectContaining({
        sessions: [expect.objectContaining({ id: "session_repo_postgres" })],
        tenant: expect.objectContaining({ id: baseSnapshot.tenant.id })
      }),
      expect.arrayContaining([
        expect.objectContaining({ action: "session.created" }),
        expect.objectContaining({ action: "sso.claims.evaluated" })
      ]),
      transactionClient,
      expect.objectContaining({
        sessionTokenHashes: expect.any(Map)
      })
    );
    const ssoMirrorOptions = mirrorEnterpriseIdentityStateToPostgres.mock.calls[0]?.[3];
    expect(ssoMirrorOptions?.sessionTokenHashes?.get("session_repo_postgres")).toBe(
      enterpriseSessionTokenHash(auth.sessionToken!)
    );
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(maybeMirrorEnterpriseIdentityResultToPostgres).not.toHaveBeenCalled();
  });

  it("writes production session revocation through PostgreSQL identity authority without JSON mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = sessionRevocationSnapshot();
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("Production session revocation must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production session revocation must not update JSON state.");
    });
    const mirrorEnterpriseIdentityStateToPostgres = vi.fn(
      async (
        _snapshot: EnterpriseSnapshot,
        _auditLog: AuditLogEntry[],
        _client?: unknown,
        _options?: { sessionTokenHashes?: Map<string, string> }
      ) => undefined
    );
    const maybeMirrorEnterpriseIdentitySnapshotToPostgres = vi.fn(async () => {
      throw new Error("Production session revocation must not use JSON mirror fallback.");
    });

    vi.doMock("./enterpriseRepositoryKernel", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseRepositoryKernel")>();

      return {
        ...original,
        assertTenantScoped: (
          actor: { tenantId: string },
          tenantId?: string
        ) => {
          if (actor.tenantId !== tenantId) {
            throw new Error("Tenant mismatch");
          }
        },
        createAuditLogEntry: (
          actor: {
            id: string;
            name: string;
            roles: AuditLogEntry["actorRoles"];
            requestId?: string;
            tenantId: string;
          },
          action: AuditLogEntry["action"],
          entityType: AuditLogEntry["entityType"],
          entityId?: string,
          metadata?: AuditLogEntry["metadata"]
        ): AuditLogEntry => ({
          action,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: actor.roles,
          createdAt: "2026-06-20T00:00:00.000Z",
          entityId,
          entityType,
          id: `audit_repo_${action}`,
          metadata,
          requestId: actor.requestId,
          tenantId: actor.tenantId
        }),
        loadState,
        updateState
      };
    });
    vi.doMock("./enterprisePostgresIdentityWrites", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresIdentityWrites")>();

      return {
        ...original,
        mirrorEnterpriseIdentityStateToPostgres,
        maybeMirrorEnterpriseIdentitySnapshotToPostgres
      };
    });

    const { revokeEnterpriseSession } = await import("./enterpriseRepositoryIdentityAccess");
    const snapshot = await revokeEnterpriseSession(
      "session_repo_revoke",
      {
        id: "user_001",
        name: "Northview Admin",
        roles: ["school_admin"],
        tenantId: baseSnapshot.tenant.id
      },
      baseSnapshot
    );

    expect(snapshot.sessions[0]).toMatchObject({
      id: "session_repo_revoke",
      status: "revoked"
    });
    expect(mirrorEnterpriseIdentityStateToPostgres).toHaveBeenCalledWith(
      expect.objectContaining({
        sessions: [
          expect.objectContaining({
            id: "session_repo_revoke",
            status: "revoked"
          })
        ],
        tenant: expect.objectContaining({ id: baseSnapshot.tenant.id })
      }),
      [
        expect.objectContaining({
          action: "session.revoked",
          entityId: "session_repo_revoke"
        })
      ]
    );
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(maybeMirrorEnterpriseIdentitySnapshotToPostgres).not.toHaveBeenCalled();
  });

  it("writes production invitation creation and revocation through PostgreSQL identity authority without JSON mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = invitationSnapshot();
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("Production invitation mutation must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production invitation mutation must not update JSON state.");
    });
    const mirrorEnterpriseIdentityStateToPostgres = vi.fn(
      async (
        _snapshot: EnterpriseSnapshot,
        _auditLog: AuditLogEntry[],
        _client?: unknown,
        _options?: { sessionTokenHashes?: Map<string, string> }
      ) => undefined
    );
    const maybeMirrorEnterpriseIdentitySnapshotToPostgres = vi.fn(async () => {
      throw new Error("Production invitation mutation must not use JSON mirror fallback.");
    });

    vi.doMock("./enterpriseRepositoryKernel", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseRepositoryKernel")>();

      return {
        ...original,
        assertStaffSeatCapacity: vi.fn(async () => undefined),
        assertTenantScoped: (
          actor: { tenantId: string },
          tenantId?: string
        ) => {
          if (actor.tenantId !== tenantId) {
            throw new Error("Tenant mismatch");
          }
        },
        createAuditLogEntry: (
          actor: {
            id: string;
            name: string;
            roles: AuditLogEntry["actorRoles"];
            requestId?: string;
            tenantId: string;
          },
          action: AuditLogEntry["action"],
          entityType: AuditLogEntry["entityType"],
          entityId?: string,
          metadata?: AuditLogEntry["metadata"]
        ): AuditLogEntry => ({
          action,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: actor.roles,
          createdAt: "2026-06-20T00:00:00.000Z",
          entityId,
          entityType,
          id: `audit_repo_${action}_${entityId}`,
          metadata,
          requestId: actor.requestId,
          tenantId: actor.tenantId
        }),
        loadState,
        updateState
      };
    });
    vi.doMock("./enterprisePostgresIdentityWrites", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresIdentityWrites")>();

      return {
        ...original,
        mirrorEnterpriseIdentityStateToPostgres,
        maybeMirrorEnterpriseIdentitySnapshotToPostgres
      };
    });

    const {
      createEnterpriseInvitation,
      revokeEnterpriseInvitation
    } = await import("./enterpriseRepositoryIdentityAccess");
    const actor = {
      id: "user_001",
      name: "Northview Admin",
      roles: ["school_admin"] as EnterpriseRole[],
      tenantId: baseSnapshot.tenant.id
    };
    const createdSnapshot = await createEnterpriseInvitation(
      {
        email: "new.teacher@northview.edu",
        expiresInDays: 7,
        name: "New Teacher",
        organizationUnitId: baseSnapshot.organizationUnits[0]?.id,
        roles: ["teacher"]
      },
      actor,
      {
        ...baseSnapshot,
        invitations: [],
        teachers: []
      }
    );
    const revokedSnapshot = await revokeEnterpriseInvitation(
      "invite_repo_revoke",
      actor,
      baseSnapshot
    );

    expect(createdSnapshot.invitations[0]).toMatchObject({
      email: "new.teacher@northview.edu",
      status: "pending"
    });
    expect(revokedSnapshot.invitations[0]).toMatchObject({
      id: "invite_repo_revoke",
      status: "revoked"
    });
    expect(mirrorEnterpriseIdentityStateToPostgres).toHaveBeenCalledTimes(2);
    expect(mirrorEnterpriseIdentityStateToPostgres).toHaveBeenCalledWith(
      expect.objectContaining({
        invitations: [
          expect.objectContaining({
            email: "new.teacher@northview.edu",
            status: "pending"
          })
        ],
        tenant: expect.objectContaining({ id: baseSnapshot.tenant.id })
      }),
      [
        expect.objectContaining({
          action: "invitation.created"
        })
      ]
    );
    expect(mirrorEnterpriseIdentityStateToPostgres).toHaveBeenCalledWith(
      expect.objectContaining({
        invitations: [
          expect.objectContaining({
            id: "invite_repo_revoke",
            status: "revoked"
          })
        ],
        tenant: expect.objectContaining({ id: baseSnapshot.tenant.id })
      }),
      [
        expect.objectContaining({
          action: "invitation.revoked",
          entityId: "invite_repo_revoke"
        })
      ]
    );
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(maybeMirrorEnterpriseIdentitySnapshotToPostgres).not.toHaveBeenCalled();
  });

  it("writes production invitation acceptance through PostgreSQL identity authority without JSON mutation", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-20T12:00:00.000Z"));
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = invitationSnapshot();
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("Production invitation acceptance must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production invitation acceptance must not update JSON state.");
    });
    const mirrorEnterpriseIdentityStateToPostgres = vi.fn(
      async (
        _snapshot: EnterpriseSnapshot,
        _auditLog: AuditLogEntry[],
        _client?: unknown,
        _options?: { sessionTokenHashes?: Map<string, string> }
      ) => undefined
    );
    const maybeMirrorEnterpriseIdentityResultToPostgres = vi.fn(async () => {
      throw new Error("Production invitation acceptance must not use JSON mirror fallback.");
    });

    vi.doMock("./enterpriseRepositoryKernel", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseRepositoryKernel")>();

      return {
        ...original,
        actorFromSessionSubject: (
          context: { ipAddress?: string; requestId?: string; tenantId: string; userAgent?: string },
          subject: {
            email?: string;
            id: string;
            name: string;
            organizationUnitId?: string;
            roles: EnterpriseRole[];
          },
          sessionId?: string
        ) => ({
          email: subject.email,
          id: subject.id,
          ipAddress: context.ipAddress,
          name: subject.name,
          organizationUnitId: subject.organizationUnitId,
          requestId: context.requestId,
          roles: subject.roles,
          sessionId,
          tenantId: context.tenantId,
          userAgent: context.userAgent
        }),
        createAuditLogEntry: (
          actor: {
            id: string;
            name: string;
            roles: AuditLogEntry["actorRoles"];
            requestId?: string;
            tenantId: string;
          },
          action: AuditLogEntry["action"],
          entityType: AuditLogEntry["entityType"],
          entityId?: string,
          metadata?: AuditLogEntry["metadata"]
        ): AuditLogEntry => ({
          action,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: actor.roles,
          createdAt: "2026-06-20T00:00:00.000Z",
          entityId,
          entityType,
          id: `audit_repo_${action}_${entityId}`,
          metadata,
          requestId: actor.requestId,
          tenantId: actor.tenantId
        }),
        createSessionRecord: (
          context: { ipAddress?: string; tenantId: string },
          subject: { email?: string; id: string; name: string; roles: EnterpriseSession["roles"] },
          deviceName: string
        ): EnterpriseSession => ({
          createdAt: "2026-06-20T00:00:00.000Z",
          deviceName,
          expiresAt: "2026-06-21T00:00:00.000Z",
          id: "session_repo_invitation_accept",
          ipAddress: context.ipAddress ?? "127.0.0.1",
          lastSeenAt: "2026-06-20T00:00:00.000Z",
          roles: subject.roles,
          status: "active",
          tenantId: context.tenantId,
          userEmail: subject.email,
          userId: subject.id,
          userName: subject.name
        }),
        loadState,
        recordBlockedSessionAttempt: vi.fn(async () => undefined),
        sessionPolicyBlockReason: vi.fn(() => undefined),
        updateState
      };
    });
    vi.doMock("./enterprisePostgresIdentityWrites", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresIdentityWrites")>();

      return {
        ...original,
        mirrorEnterpriseIdentityStateToPostgres,
        maybeMirrorEnterpriseIdentityResultToPostgres
      };
    });

    const { acceptEnterpriseInvitation } =
      await import("./enterpriseRepositoryIdentityAccess");
    const auth = await acceptEnterpriseInvitation(
      {
        acceptanceCode: "INVITE1",
        deviceName: "Managed Mac",
        invitationId: "invite_repo_revoke"
      },
      {
        ipAddress: "127.0.0.1",
        requestId: "req_repo_invitation_accept",
        tenantId: baseSnapshot.tenant.id,
        userAgent: "vitest"
      },
      baseSnapshot
    );

    expect(auth.session.id).toBe("session_repo_invitation_accept");
    expect(auth.sessionToken).toMatch(/^dst1\./);
    expect(mirrorEnterpriseIdentityStateToPostgres).toHaveBeenCalledTimes(1);
    const [persistedSnapshot, auditLog, , invitationMirrorOptions] =
      mirrorEnterpriseIdentityStateToPostgres.mock.calls[0]!;
    expect(persistedSnapshot.tenant.id).toBe(baseSnapshot.tenant.id);
    expect(persistedSnapshot.invitations).toEqual([
      expect.objectContaining({
        id: "invite_repo_revoke",
        status: "accepted"
      })
    ]);
    expect(persistedSnapshot.sessions).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: "session_repo_invitation_accept"
      })
    ]));
    expect(auditLog).toEqual([
      expect.objectContaining({
        action: "session.created",
        entityId: "session_repo_invitation_accept"
      }),
      expect.objectContaining({
        action: "invitation.accepted",
        entityId: "invite_repo_revoke"
      })
    ]);
    expect(invitationMirrorOptions?.sessionTokenHashes?.get("session_repo_invitation_accept")).toBe(
      enterpriseSessionTokenHash(auth.sessionToken!)
    );
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(maybeMirrorEnterpriseIdentityResultToPostgres).not.toHaveBeenCalled();
  });

  it("blocks production demo session creation before JSON state or mirror fallback", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = demoSessionSnapshot();
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("Production demo session creation must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production demo session creation must not update JSON state.");
    });
    const maybeMirrorEnterpriseIdentityResultToPostgres = vi.fn(async () => {
      throw new Error("Production demo session creation must not use JSON mirror fallback.");
    });

    vi.doMock("./enterpriseRepositoryKernel", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseRepositoryKernel")>();

      return {
        ...original,
        loadState,
        updateState
      };
    });
    vi.doMock("./enterprisePostgresIdentityWrites", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresIdentityWrites")>();

      return {
        ...original,
        maybeMirrorEnterpriseIdentityResultToPostgres
      };
    });

    const { createEnterpriseDemoSession } =
      await import("./enterpriseRepositoryIdentityAccess");

    await expect(
      createEnterpriseDemoSession(
        {
          deviceName: "Managed Mac",
          userId: baseSnapshot.teachers[0]!.id
        },
        {
          ipAddress: "127.0.0.1",
          requestId: "req_repo_demo_prod",
          tenantId: baseSnapshot.tenant.id,
          userAgent: "vitest"
        },
        baseSnapshot
      )
    ).rejects.toMatchObject({
      status: 403,
      message: "Demo session creation is disabled."
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(maybeMirrorEnterpriseIdentityResultToPostgres).not.toHaveBeenCalled();
  });

  it("writes production user deprovisioning through PostgreSQL identity and operational authority without JSON mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = deprovisionSnapshot();
    const targetTeacher = baseSnapshot.teachers[0]!;
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("Production user deprovisioning must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production user deprovisioning must not update JSON state.");
    });
    const mirrorEnterpriseIdentityStateToPostgres = vi.fn(
      async (
        _snapshot: EnterpriseSnapshot,
        _auditLog: AuditLogEntry[],
        _client?: unknown,
        _options?: { sessionTokenHashes?: Map<string, string> }
      ) => undefined
    );
    const mirrorEnterpriseOperationalStateToPostgres = vi.fn(
      async (
        _snapshot: EnterpriseSnapshot,
        _auditLog: AuditLogEntry[],
        _client?: unknown
      ) => ({
        collections: 0,
        records: 0,
        singletons: 0
      })
    );
    const maybeMirrorEnterpriseOperationalResultToPostgres = vi.fn(async () => {
      throw new Error("Production user deprovisioning must not use operational mirror fallback.");
    });
    const transactionClient = { query: vi.fn() };
    const withPostgresTransaction = vi.fn(async (callback) =>
      callback(transactionClient)
    );

    vi.doMock("../db/pool", async (importOriginal) => {
      const original = await importOriginal<typeof import("../db/pool")>();

      return {
        ...original,
        withPostgresTransaction
      };
    });
    vi.doMock("./enterpriseRepositoryKernel", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseRepositoryKernel")>();

      return {
        ...original,
        assertTenantScoped: (
          actor: { tenantId: string },
          tenantId?: string
        ) => {
          if (actor.tenantId !== tenantId) {
            throw new Error("Tenant mismatch");
          }
        },
        createAuditLogEntry: (
          actor: {
            id: string;
            name: string;
            roles: AuditLogEntry["actorRoles"];
            requestId?: string;
            tenantId: string;
          },
          action: AuditLogEntry["action"],
          entityType: AuditLogEntry["entityType"],
          entityId?: string,
          metadata?: AuditLogEntry["metadata"]
        ): AuditLogEntry => ({
          action,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: actor.roles,
          createdAt: "2026-06-20T00:00:00.000Z",
          entityId,
          entityType,
          id: `audit_repo_${action}_${entityId}`,
          metadata,
          requestId: actor.requestId,
          tenantId: actor.tenantId
        }),
        loadState,
        updateState
      };
    });
    vi.doMock("./enterprisePostgresIdentityWrites", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresIdentityWrites")>();

      return {
        ...original,
        mirrorEnterpriseIdentityStateToPostgres
      };
    });
    vi.doMock("./enterprisePostgresOperationalRecords", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresOperationalRecords")>();

      return {
        ...original,
        maybeMirrorEnterpriseOperationalResultToPostgres,
        mirrorEnterpriseOperationalStateToPostgres
      };
    });

    const { deprovisionEnterpriseUser } =
      await import("./enterpriseRepositoryIdentityAccess");
    const result = await deprovisionEnterpriseUser(
      {
        reason: "Teacher left the district.",
        userId: targetTeacher.id,
        userType: "teacher"
      },
      {
        id: baseSnapshot.user.id,
        name: baseSnapshot.user.name,
        roles: ["school_admin"] as EnterpriseRole[],
        tenantId: baseSnapshot.tenant.id
      },
      baseSnapshot
    );

    expect(result.revokedSessionIds).toEqual(["session_repo_deprovision"]);
    expect(result.snapshot.teachers[0]).toMatchObject({
      id: targetTeacher.id,
      status: "deprovisioned"
    });
    expect(withPostgresTransaction).toHaveBeenCalledTimes(1);
    expect(mirrorEnterpriseIdentityStateToPostgres).toHaveBeenCalledWith(
      expect.objectContaining({
        teachers: [
          expect.objectContaining({
            id: targetTeacher.id,
            status: "deprovisioned"
          })
        ],
        tenant: expect.objectContaining({ id: baseSnapshot.tenant.id })
      }),
      [
        expect.objectContaining({
          action: "teacher.deprovisioned",
          entityId: targetTeacher.id
        }),
        expect.objectContaining({
          action: "session.revoked",
          entityId: "session_repo_deprovision"
        })
      ],
      transactionClient
    );
    expect(mirrorEnterpriseOperationalStateToPostgres).toHaveBeenCalledTimes(1);
    const [operationalSnapshot, operationalAuditLog, operationalClient] =
      mirrorEnterpriseOperationalStateToPostgres.mock.calls[0]!;
    expect(operationalSnapshot.tenant.id).toBe(baseSnapshot.tenant.id);
    expect(operationalSnapshot.adminNotifications).toEqual(expect.arrayContaining([
      expect.objectContaining({
        entityId: targetTeacher.id,
        title: "Teacher deprovisioned"
      })
    ]));
    expect(operationalAuditLog).toEqual([
      expect.objectContaining({
        action: "teacher.deprovisioned",
        entityId: targetTeacher.id
      }),
      expect.objectContaining({
        action: "session.revoked",
        entityId: "session_repo_deprovision"
      })
    ]);
    expect(operationalClient).toBe(transactionClient);
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(maybeMirrorEnterpriseOperationalResultToPostgres).not.toHaveBeenCalled();
  });
});
