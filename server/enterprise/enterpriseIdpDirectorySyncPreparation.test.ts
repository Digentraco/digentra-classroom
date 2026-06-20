import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseSession,
  EnterpriseSnapshot,
  IdentityProviderDirectoryAdapter,
  OrganizationUnit,
  SsoClaimMapping,
  TeacherSeat
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  applyPreparedIdentityProviderDirectorySync,
  directoryClaimsFromUser,
  identityDirectoryIssueCounts,
  identityProviderDirectorySyncRunAuditMetadata,
  prepareIdentityProviderDirectorySync,
  runIdentityProviderDirectorySyncWorkflow,
  validateRunIdentityProviderDirectorySyncInput
} from "./enterpriseIdpDirectorySyncPreparation";

const now = new Date("2026-06-15T12:00:00.000Z");

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function organizationUnit(overrides: Partial<OrganizationUnit> = {}): OrganizationUnit {
  return {
    adminUserIds: [],
    createdAt: "2026-06-01T00:00:00.000Z",
    gradeBands: ["Grade 4"],
    id: "school_unit",
    name: "Unit School",
    status: "active",
    studentLimit: 400,
    teacherSeatLimit: 40,
    tenantId: "tenant_unit",
    type: "school",
    ...overrides
  };
}

function teacher(overrides: Partial<TeacherSeat> = {}): TeacherSeat {
  return {
    email: "teacher@school.example",
    id: "teacher_unit",
    lastActiveAt: "2026-06-01T00:00:00.000Z",
    name: "Unit Teacher",
    organizationUnitId: "school_unit",
    resourcesCreated: 0,
    roles: ["teacher"],
    status: "active",
    tenantId: "tenant_unit",
    ...overrides
  };
}

function session(overrides: Partial<EnterpriseSession> = {}): EnterpriseSession {
  return {
    createdAt: "2026-06-01T00:00:00.000Z",
    deviceName: "Unit Device",
    expiresAt: "2026-06-30T00:00:00.000Z",
    id: "session_unit",
    ipAddress: "127.0.0.1",
    lastSeenAt: "2026-06-14T00:00:00.000Z",
    roles: ["teacher"],
    status: "active",
    tenantId: "tenant_unit",
    userEmail: "teacher@school.example",
    userId: "teacher_unit",
    userName: "Unit Teacher",
    ...overrides
  };
}

function mapping(overrides: Partial<SsoClaimMapping> = {}): SsoClaimMapping {
  return {
    allowStudentAccess: false,
    assignedRoles: ["teacher"],
    claimKey: "groups",
    createdAt: "2026-06-01T00:00:00.000Z",
    id: "mapping_teachers",
    matchType: "group",
    matchValue: "Teachers",
    organizationUnitId: "school_unit",
    organizationUnitName: "Unit School",
    status: "enabled",
    tenantId: "tenant_unit",
    updatedAt: "2026-06-01T00:00:00.000Z",
    updatedByName: "System",
    ...overrides
  };
}

function snapshot(overrides: Partial<EnterpriseSnapshot> = {}): EnterpriseSnapshot {
  return {
    ...clone(enterpriseSnapshot),
    organizationUnits: [organizationUnit()],
    securityPolicy: {
      ...enterpriseSnapshot.securityPolicy,
      allowedEmailDomains: ["school.example"]
    },
    sessions: [],
    ssoClaimMappings: [mapping()],
    teachers: [],
    tenant: {
      ...enterpriseSnapshot.tenant,
      id: "tenant_unit"
    },
    user: {
      ...enterpriseSnapshot.user,
      email: "owner@school.example",
      id: "owner_unit",
      tenantId: "tenant_unit"
    },
    ...overrides
  };
}

const actor = {
  email: "actor@school.example",
  id: "actor_unit",
  name: "Sync Actor",
  tenantId: "tenant_unit"
};

const dependencies = {
  resolveOrganizationUnitId: (
    currentSnapshot: EnterpriseSnapshot,
    organizationUnitId?: string
  ): string | undefined =>
    organizationUnitId ?? currentSnapshot.organizationUnits[0]?.id
};

describe("enterprise IdP directory sync preparation", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("creates active staff from allowed directory users and marks apply runs as applied", () => {
    const prepared = prepareIdentityProviderDirectorySync(
      {
        mode: "apply",
        providerName: "Google Workspace",
        users: [
          {
            email: " New.Teacher@School.EXAMPLE ",
            groups: ["Teachers"],
            name: " New Teacher ",
            status: "active"
          }
        ]
      },
      actor,
      snapshot(),
      dependencies
    );

    expect(prepared.run).toMatchObject({
      appliedAt: now.toISOString(),
      createdAt: now.toISOString(),
      providerName: "Google Workspace",
      requestedById: "actor_unit",
      status: "completed",
      summary: {
        errors: 0,
        sessionsToRevoke: 0,
        skipped: 0,
        staffToCreate: 1,
        staffToDeprovision: 0,
        staffToUpdate: 0,
        usersSeen: 1,
        warnings: 0
      }
    });
    expect(prepared.teachersToUpsert[0]).toMatchObject({
      email: "new.teacher@school.example",
      lastActiveAt: now.toISOString(),
      name: "New Teacher",
      organizationUnitId: "school_unit",
      roles: ["teacher"],
      status: "active"
    });
  });

  it("blocks rows from disallowed email domains without upserting staff", () => {
    const prepared = prepareIdentityProviderDirectorySync(
      {
        mode: "dry_run",
        providerName: "Okta",
        users: [
          {
            email: "teacher@blocked.example",
            groups: ["Teachers"],
            status: "active"
          }
        ]
      },
      actor,
      snapshot(),
      dependencies
    );

    expect(prepared.run.status).toBe("blocked");
    expect(prepared.run.summary).toMatchObject({
      errors: 1,
      skipped: 1,
      staffToCreate: 0,
      warnings: 0
    });
    expect(prepared.run.issues).toEqual([
      {
        email: "teacher@blocked.example",
        level: "error",
        message: "Email domain is not allowed for this tenant.",
        rowIndex: 0
      }
    ]);
    expect(prepared.teachersToUpsert).toHaveLength(0);
  });

  it("deprovisions missing staff, protects the actor, and selects active sessions to revoke", () => {
    const missingTeacher = teacher({
      email: "missing@school.example",
      id: "teacher_missing",
      name: "Missing Teacher"
    });
    const actorTeacher = teacher({
      email: "actor@school.example",
      id: "teacher_actor",
      name: "Actor Teacher"
    });
    const prepared = prepareIdentityProviderDirectorySync(
      {
        deprovisionMissingUsers: true,
        mode: "apply",
        providerName: "Microsoft Entra",
        users: [
          {
            email: "teacher@school.example",
            groups: ["Teachers"],
            name: "Unit Teacher",
            status: "active"
          }
        ]
      },
      actor,
      snapshot({
        sessions: [
          session({
            id: "session_missing",
            userEmail: "missing@school.example",
            userId: "teacher_missing",
            userName: "Missing Teacher"
          })
        ],
        teachers: [
          teacher(),
          missingTeacher,
          actorTeacher
        ]
      }),
      dependencies
    );

    expect(Array.from(prepared.teacherIdsToDeprovision)).toEqual(["teacher_missing"]);
    expect(prepared.deprovisionReasons.get("teacher_missing")).toBe(
      "IdP directory sync did not include missing@school.example in the authoritative feed."
    );
    expect(prepared.sessionsToRevoke.map((item) => item.id)).toEqual(["session_missing"]);
    expect(prepared.run.summary).toMatchObject({
      sessionsToRevoke: 1,
      staffToDeprovision: 1,
      warnings: 1
    });
    expect(prepared.run.issues).toEqual([
      {
        email: "actor@school.example",
        level: "warning",
        message: "Missing-feed owner or actor was not deprovisioned.",
        rowIndex: -1
      }
    ]);
  });

  it("merges groups into SSO claims and counts issue levels", () => {
    expect(
      directoryClaimsFromUser({
        claims: {
          department: "Science"
        },
        email: "teacher@school.example",
        groups: ["Teachers"],
        status: "active"
      })
    ).toEqual({
      department: "Science",
      groups: ["Teachers"]
    });
    expect(
      identityDirectoryIssueCounts([
        { level: "warning", message: "Warn", rowIndex: 0 },
        { level: "error", message: "Error", rowIndex: 1 }
      ])
    ).toEqual({ warnings: 1, errors: 1 });
  });

  it("validates non-route IdP sync payloads with a strict boundary contract", () => {
    const validated = validateRunIdentityProviderDirectorySyncInput({
      mode: "dry_run",
      providerName: " Google Workspace ",
      users: [
        {
          email: " Teacher@School.EXAMPLE ",
          groups: [" Teachers "],
          status: "active"
        }
      ]
    });

    expect(validated).toMatchObject({
      mode: "dry_run",
      providerName: "Google Workspace",
      users: [
        {
          email: "Teacher@School.EXAMPLE",
          groups: ["Teachers"],
          status: "active"
        }
      ]
    });
  });

  it("rejects unknown non-route IdP sync fields before state access", async () => {
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid boundary payloads.");
    });
    const updateState = vi.fn();

    await expect(
      runIdentityProviderDirectorySyncWorkflow({
        actor,
        dependencies: {
          assertStaffSeatCapacity: vi.fn(),
          assertTenantScoped: vi.fn(),
          createAuditLogEntry: vi.fn(),
          identityProviderDirectoryAdapterFromName: vi.fn(),
          loadState,
          normalizeIdentityProviderDirectoryUsers: vi.fn(),
          resolveOrganizationUnitId: dependencies.resolveOrganizationUnitId,
          updateState
        },
        request: {
          mode: "dry_run",
          providerName: "Google Workspace",
          tenantId: "tenant_other",
          users: [
            {
              email: "teacher@school.example",
              groups: ["Teachers"],
              isAdmin: true,
              status: "active"
            }
          ]
        } as never
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Invalid identity provider directory sync input"),
      status: 400
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("applies prepared directory sync results and emits audit payloads", () => {
    const missingTeacher = teacher({
      email: "missing@school.example",
      id: "teacher_missing",
      name: "Missing Teacher"
    });
    const currentSnapshot = snapshot({
      adminNotifications: [],
      idpDirectorySyncRuns: [],
      sessions: [
        session({
          id: "session_missing",
          userEmail: "missing@school.example",
          userId: "teacher_missing",
          userName: "Missing Teacher"
        })
      ],
      teachers: [teacher(), missingTeacher]
    });
    const prepared = prepareIdentityProviderDirectorySync(
      {
        deprovisionMissingUsers: true,
        mode: "apply",
        providerName: "Microsoft Entra",
        users: [
          {
            email: "new.teacher@school.example",
            groups: ["Teachers"],
            name: "New Teacher",
            status: "active"
          }
        ]
      },
      actor,
      currentSnapshot,
      dependencies
    );
    const applied = applyPreparedIdentityProviderDirectorySync({
      actorName: actor.name,
      notification: {
        category: "security",
        createdAt: now.toISOString(),
        entityId: prepared.run.id,
        entityType: "idp_directory_sync",
        id: "notification_sync",
        message: "Sync completed",
        severity: "info",
        status: "unread",
        tenantId: actor.tenantId,
        title: "Sync"
      },
      prepared,
      shouldApply: true,
      snapshot: currentSnapshot
    });

    expect(applied.snapshot.idpDirectorySyncRuns[0].id).toBe(prepared.run.id);
    expect(applied.snapshot.adminNotifications[0].id).toBe("notification_sync");
    expect(applied.snapshot.teachers.map((item) => item.email)).toContain(
      "new.teacher@school.example"
    );
    expect(
      applied.snapshot.teachers.find((item) => item.id === "teacher_missing")
    ).toMatchObject({
      deprovisionedAt: now.toISOString(),
      deprovisionedByName: actor.name,
      status: "deprovisioned"
    });
    expect(applied.snapshot.sessions[0]).toMatchObject({
      revokedAt: now.toISOString(),
      status: "revoked"
    });
    expect(applied.deprovisionAudits).toEqual([
      {
        reason:
          "IdP directory sync did not include teacher@school.example in the authoritative feed.",
        revokedSessionCount: 0,
        syncRunId: prepared.run.id,
        teacherId: "teacher_unit"
      },
      {
        reason:
          "IdP directory sync did not include missing@school.example in the authoritative feed.",
        revokedSessionCount: 1,
        syncRunId: prepared.run.id,
        teacherId: "teacher_missing"
      }
    ]);
    expect(applied.revokedSessionAudits).toEqual([
      {
        deviceName: "Unit Device",
        sessionId: "session_missing",
        syncRunId: prepared.run.id,
        userId: "teacher_missing"
      }
    ]);
    expect(identityProviderDirectorySyncRunAuditMetadata(prepared.run)).toMatchObject({
      mode: "apply",
      providerName: "Microsoft Entra",
      sessionsToRevoke: 1,
      staffToCreate: 1,
      staffToDeprovision: 2,
      status: "completed"
    });
  });

  it("runs IdP directory sync through injected enterprise dependencies", async () => {
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot({
        adminNotifications: [],
        idpDirectorySyncRuns: [],
        teachers: []
      }),
      updatedAt: now.toISOString()
    };
    const capacityChecks: number[] = [];

    const result = await runIdentityProviderDirectorySyncWorkflow({
      actor,
      dependencies: {
        assertStaffSeatCapacity: async (_snapshot, _actor, projectedAdditionalSeats) => {
          capacityChecks.push(projectedAdditionalSeats);
        },
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        createAuditLogEntry: (
          auditActor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: ["owner"],
          createdAt: now.toISOString(),
          entityId,
          entityType,
          id: `audit_${action}_${entityId ?? "sync"}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        identityProviderDirectoryAdapterFromName: (): IdentityProviderDirectoryAdapter =>
          "google_workspace",
        loadState: async () => state,
        normalizeIdentityProviderDirectoryUsers: (_adapter, users) => users,
        resolveOrganizationUnitId: dependencies.resolveOrganizationUnitId,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        mode: "apply",
        providerName: "Google Workspace",
        users: [
          {
            email: "new.teacher@school.example",
            groups: ["Teachers"],
            name: "New Teacher",
            status: "active"
          }
        ]
      }
    });

    expect(capacityChecks).toEqual([1]);
    expect(result.syncRun).toMatchObject({
      mode: "apply",
      providerName: "Google Workspace",
      status: "completed",
      summary: {
        staffToCreate: 1
      }
    });
    expect(result.snapshot.idpDirectorySyncRuns[0].id).toBe(result.syncRun.id);
    expect(result.snapshot.teachers[0]).toMatchObject({
      email: "new.teacher@school.example",
      name: "New Teacher",
      status: "active"
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "idp.directory_sync.run",
      entityType: "idp_directory_sync",
      metadata: {
        staffToCreate: 1,
        status: "completed"
      }
    });
  });

  it("runs IdP directory sync from the authoritative base snapshot when file state is stale", async () => {
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot({
        adminNotifications: [],
        idpDirectorySyncRuns: [],
        securityPolicy: {
          ...enterpriseSnapshot.securityPolicy,
          allowedEmailDomains: ["stale.example"]
        },
        teachers: []
      }),
      updatedAt: now.toISOString()
    };
    const baseSnapshot = snapshot({
      adminNotifications: [],
      idpDirectorySyncRuns: [],
      teachers: []
    });

    const result = await runIdentityProviderDirectorySyncWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        assertStaffSeatCapacity: async (_snapshot, _actor, projectedAdditionalSeats) => {
          expect(projectedAdditionalSeats).toBe(1);
        },
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        createAuditLogEntry: (
          auditActor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: ["owner"],
          createdAt: now.toISOString(),
          entityId,
          entityType,
          id: `audit_${action}_${entityId ?? "sync"}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        identityProviderDirectoryAdapterFromName: (): IdentityProviderDirectoryAdapter =>
          "google_workspace",
        loadState: async () => state,
        normalizeIdentityProviderDirectoryUsers: (_adapter, users) => users,
        resolveOrganizationUnitId: dependencies.resolveOrganizationUnitId,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        mode: "apply",
        providerName: "Google Workspace",
        users: [
          {
            email: "new.teacher@school.example",
            groups: ["Teachers"],
            name: "New Teacher",
            status: "active"
          }
        ]
      }
    });

    expect(result.syncRun.status).toBe("completed");
    expect(result.snapshot.teachers[0]).toMatchObject({
      email: "new.teacher@school.example",
      status: "active"
    });
    expect(state.snapshot.securityPolicy.allowedEmailDomains).toEqual(["school.example"]);
    expect(state.auditLog[0]).toMatchObject({
      action: "idp.directory_sync.run",
      entityType: "idp_directory_sync"
    });
  });

  it("persists production IdP directory sync through PostgreSQL authority without file mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = snapshot({
      adminNotifications: [],
      idpDirectorySyncRuns: [],
      teachers: []
    });
    const capacityChecks: number[] = [];
    const loadState = vi.fn(async () => {
      throw new Error("Production IdP directory sync must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production IdP directory sync must not mutate JSON state.");
    });
    const persistIdentityProviderDirectorySyncToPostgres = vi.fn(async ({ snapshot }) => snapshot);

    const result = await runIdentityProviderDirectorySyncWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        assertStaffSeatCapacity: async (_snapshot, _actor, projectedAdditionalSeats) => {
          capacityChecks.push(projectedAdditionalSeats);
        },
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        createAuditLogEntry: (
          auditActor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: ["owner"],
          createdAt: now.toISOString(),
          entityId,
          entityType,
          id: `audit_${action}_${entityId ?? "sync"}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        identityProviderDirectoryAdapterFromName: (): IdentityProviderDirectoryAdapter =>
          "google_workspace",
        loadState,
        normalizeIdentityProviderDirectoryUsers: (_adapter, users) => users,
        persistIdentityProviderDirectorySyncToPostgres,
        resolveOrganizationUnitId: dependencies.resolveOrganizationUnitId,
        updateState
      },
      request: {
        mode: "apply",
        providerName: "Google Workspace",
        users: [
          {
            email: "new.teacher@school.example",
            groups: ["Teachers"],
            name: "New Teacher",
            status: "active"
          }
        ]
      }
    });

    expect(capacityChecks).toEqual([1]);
    expect(result.syncRun.status).toBe("completed");
    expect(result.snapshot.teachers[0]).toMatchObject({
      email: "new.teacher@school.example",
      status: "active"
    });
    expect(persistIdentityProviderDirectorySyncToPostgres).toHaveBeenCalledWith({
      auditLog: [
        expect.objectContaining({
          action: "idp.directory_sync.run",
          entityType: "idp_directory_sync"
        })
      ],
      snapshot: expect.objectContaining({
        tenant: expect.objectContaining({ id: actor.tenantId })
      })
    });
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("requires PostgreSQL authority before production IdP directory sync state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const loadState = vi.fn(async () => {
      throw new Error("Production IdP directory sync must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production IdP directory sync must not mutate JSON state.");
    });

    await expect(
      runIdentityProviderDirectorySyncWorkflow({
        actor,
        dependencies: {
          assertStaffSeatCapacity: vi.fn(),
          assertTenantScoped: vi.fn(),
          createAuditLogEntry: vi.fn(),
          identityProviderDirectoryAdapterFromName: vi.fn(),
          loadState,
          normalizeIdentityProviderDirectoryUsers: vi.fn(),
          resolveOrganizationUnitId: dependencies.resolveOrganizationUnitId,
          updateState
        },
        request: {
          mode: "dry_run",
          providerName: "Google Workspace",
          users: [
            {
              email: "new.teacher@school.example",
              groups: ["Teachers"],
              status: "active"
            }
          ]
        }
      })
    ).rejects.toMatchObject({
      status: 503,
      message:
        "PostgreSQL-authoritative IdP directory sync requires a PostgreSQL-backed base snapshot and persistence dependency."
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });
});
