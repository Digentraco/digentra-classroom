import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AcceptEnterpriseInvitationInput,
  AuditAction,
  AuditLogEntry,
  CreateEnterpriseInvitationInput,
  EnterpriseInvitation,
  EnterpriseSession,
  EnterpriseSnapshot,
  TeacherSeat
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  applyEnterpriseInvitationCreationSnapshotPatch,
  applyExpiredInvitationAcceptance,
  applyInvitationAcceptance,
  applyInvitationAcceptanceStatePatch,
  runEnterpriseInvitationCreationWorkflow,
  buildEnterpriseInvitationCreationArtifacts,
  buildAcceptedInvitationTeacher,
  buildInvitationAcceptanceArtifacts,
  enterpriseInvitationCreatedAuditMetadata,
  isInvitationAcceptancePreflightBlock,
  invitationAcceptedAuditMetadata,
  invitationAcceptanceSubject,
  invitationSessionCreatedAuditMetadata,
  preflightInvitationAcceptance,
  runEnterpriseInvitationRevocationWorkflow,
  runInvitationAcceptanceWorkflow
} from "./enterpriseInvitationAcceptance";
import { invitationAcceptanceCodeHash } from "./enterpriseInvitationCode";

const invitationAcceptanceCode = "00112233445566778899AABBCCDDEEFF";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function invitation(overrides: Partial<EnterpriseInvitation> = {}): EnterpriseInvitation {
  return {
    createdAt: "2026-06-14T00:00:00.000Z",
    email: "teacher@northview.edu",
    expiresAt: "2026-06-20T00:00:00.000Z",
    id: "invite_unit",
    invitedById: "admin_unit",
    invitedByName: "Aylin Demir",
    name: "Invited Teacher",
    organizationUnitId: "school_unit",
    roles: ["teacher"],
    status: "pending",
    tenantId: enterpriseSnapshot.tenant.id,
    tokenPreview: invitationAcceptanceCodeHash(invitationAcceptanceCode),
    ...overrides
  };
}

function teacher(overrides: Partial<TeacherSeat> = {}): TeacherSeat {
  return {
    email: "teacher@northview.edu",
    id: "teacher_unit",
    lastActiveAt: "2026-06-01T00:00:00.000Z",
    name: "Old Teacher",
    organizationUnitId: "old_school",
    resourcesCreated: 4,
    roles: ["teacher"],
    status: "invited",
    tenantId: enterpriseSnapshot.tenant.id,
    ...overrides
  };
}

function session(overrides: Partial<EnterpriseSession> = {}): EnterpriseSession {
  return {
    createdAt: "2026-06-15T12:00:00.000Z",
    deviceName: "Managed Mac",
    expiresAt: "2026-06-16T12:00:00.000Z",
    id: "session_unit",
    ipAddress: "127.0.0.1",
    lastSeenAt: "2026-06-15T12:00:00.000Z",
    roles: ["teacher"],
    status: "active",
    tenantId: enterpriseSnapshot.tenant.id,
    userEmail: "teacher@northview.edu",
    userId: "teacher_unit",
    userName: "Invited Teacher",
    ...overrides
  };
}

function snapshotWithTenant(
  snapshot: EnterpriseSnapshot,
  tenantId: string
): EnterpriseSnapshot {
  return {
    ...snapshot,
    tenant: {
      ...snapshot.tenant,
      id: tenantId
    }
  };
}

function assertTenantScoped(
  scopedActor: { tenantId: string },
  tenantId?: string
): void {
  if (tenantId !== scopedActor.tenantId) {
    throw new Error("Tenant mismatch");
  }
}

describe("enterprise invitation acceptance", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-15T12:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("revokes invitations from live state and audits live metadata", async () => {
    const actor = {
      id: "admin_unit",
      name: "Aylin Demir",
      organizationUnitId: "school_unit",
      tenantId: enterpriseSnapshot.tenant.id
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...clone(enterpriseSnapshot),
        invitations: [invitation()]
      } as EnterpriseSnapshot,
      updatedAt: "2026-06-15T12:00:00.000Z"
    };
    let firstWrite = true;

    const result = await runEnterpriseInvitationRevocationWorkflow({
      actor,
      dependencies: {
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
          actorRoles: ["school_admin"],
          createdAt: "2026-06-15T12:00:00.000Z",
          entityId,
          entityType,
          id: `audit_${action}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState: async () => state,
        updateState: async (mutator) => {
          if (firstWrite) {
            firstWrite = false;
            state = {
              ...state,
              snapshot: {
                ...state.snapshot,
                invitations: [
                  {
                    ...state.snapshot.invitations[0],
                    email: "live.teacher@northview.edu"
                  }
                ]
              }
            };
          }

          state = mutator(state);
          return state;
        }
      },
      invitationId: "invite_unit"
    });

    expect(result.invitations[0]).toMatchObject({
      email: "live.teacher@northview.edu",
      revokedByName: "Aylin Demir",
      status: "revoked"
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "invitation.revoked",
      metadata: {
        email: "live.teacher@northview.edu"
      }
    });
  });

  it("rejects invitation revocation when live status is no longer pending", async () => {
    const actor = {
      id: "admin_unit",
      name: "Aylin Demir",
      organizationUnitId: "school_unit",
      tenantId: enterpriseSnapshot.tenant.id
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...clone(enterpriseSnapshot),
        invitations: [invitation()]
      } as EnterpriseSnapshot,
      updatedAt: "2026-06-15T12:00:00.000Z"
    };
    let firstWrite = true;

    await expect(
      runEnterpriseInvitationRevocationWorkflow({
        actor,
        dependencies: {
          assertTenantScoped: () => undefined,
          createAuditLogEntry: vi.fn(),
          loadState: async () => state,
          updateState: async (mutator) => {
            if (firstWrite) {
              firstWrite = false;
              state = {
                ...state,
                snapshot: {
                  ...state.snapshot,
                  invitations: [
                    {
                      ...state.snapshot.invitations[0],
                      status: "accepted"
                    }
                  ]
                }
              };
            }

            state = mutator(state);
            return state;
          }
        },
        invitationId: "invite_unit"
      })
    ).rejects.toThrow("Only pending invitations can be revoked.");

    expect(state.snapshot.invitations[0]).toMatchObject({
      status: "accepted"
    });
    expect(state.auditLog).toHaveLength(0);
  });

  it("persists production invitation revocation through PostgreSQL authority without file mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const actor = {
      id: "admin_unit",
      name: "Aylin Demir",
      organizationUnitId: "school_unit",
      tenantId: enterpriseSnapshot.tenant.id
    };
    const baseSnapshot = {
      ...clone(enterpriseSnapshot),
      invitations: [invitation()]
    } as EnterpriseSnapshot;
    const loadState = vi.fn(async () => {
      throw new Error("Production invitation revocation must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production invitation revocation must not update JSON state.");
    });
    const persistEnterpriseInvitationMutationToPostgres = vi.fn(
      async ({ snapshot }) => snapshot
    );

    const result = await runEnterpriseInvitationRevocationWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped,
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
          actorRoles: ["school_admin"],
          createdAt: "2026-06-20T00:00:00.000Z",
          entityId,
          entityType,
          id: `audit_${action}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState,
        persistEnterpriseInvitationMutationToPostgres,
        updateState
      },
      invitationId: "invite_unit"
    });

    expect(result.invitations[0]).toMatchObject({
      id: "invite_unit",
      status: "revoked",
      revokedByName: "Aylin Demir"
    });
    expect(persistEnterpriseInvitationMutationToPostgres).toHaveBeenCalledWith({
      auditLog: [
        expect.objectContaining({
          action: "invitation.revoked",
          entityId: "invite_unit",
          tenantId: enterpriseSnapshot.tenant.id
        })
      ],
      snapshot: expect.objectContaining({
        invitations: [
          expect.objectContaining({
            id: "invite_unit",
            status: "revoked"
          })
        ],
        tenant: expect.objectContaining({
          id: enterpriseSnapshot.tenant.id
        })
      })
    });
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("builds invitation creation artifacts and patches existing teacher seats", () => {
    const existingTeacher = teacher({
      deprovisionReason: "Left district",
      deprovisionedAt: "2026-06-01T00:00:00.000Z",
      deprovisionedByName: "Old Admin",
      status: "deprovisioned"
    });
    const artifacts = buildEnterpriseInvitationCreationArtifacts({
      actor: {
        id: "admin_unit",
        name: "Aylin Demir",
        tenantId: enterpriseSnapshot.tenant.id
      },
      codeFactory: () => "CODE1234",
      email: "teacher@northview.edu",
      existingTeacher,
      input: {
        email: "teacher@northview.edu",
        expiresInDays: 7,
        name: " Reinvited Teacher ",
        roles: ["teacher"],
        organizationUnitId: "school_unit"
      },
      invitationIdFactory: () => "invite_created",
      now: "2026-06-15T12:00:00.000Z",
      organizationUnitId: "school_unit",
      roles: ["teacher"]
    });
    const patched = applyEnterpriseInvitationCreationSnapshotPatch({
      existingTeacher,
      invitation: artifacts.invitation,
      invitedTeacher: artifacts.invitedTeacher,
      snapshot: {
        ...clone(enterpriseSnapshot),
        invitations: [],
        teachers: [existingTeacher]
      } as EnterpriseSnapshot
    });

    expect(artifacts.invitation).toMatchObject({
      createdAt: "2026-06-15T12:00:00.000Z",
      email: "teacher@northview.edu",
      expiresAt: "2026-06-22T12:00:00.000Z",
      id: "invite_created",
      name: "Reinvited Teacher",
      organizationUnitId: "school_unit",
      status: "pending",
      tokenPreview: "CODE1234"
    });
    expect(artifacts.invitedTeacher).toMatchObject({
      deprovisionReason: undefined,
      deprovisionedAt: undefined,
      deprovisionedByName: undefined,
      id: "teacher_unit",
      lastActiveAt: "2026-06-15T12:00:00.000Z",
      name: "Reinvited Teacher",
      status: "invited"
    });
    expect(patched.invitations[0].id).toBe("invite_created");
    expect(patched.teachers[0].status).toBe("invited");
    expect(enterpriseInvitationCreatedAuditMetadata({ invitation: artifacts.invitation })).toEqual({
      email: "teacher@northview.edu",
      expiresAt: "2026-06-22T12:00:00.000Z",
      organizationUnitId: "school_unit",
      roles: "teacher"
    });
  });

  it("runs invitation creation workflow with capacity, audit, and locked-state persistence", async () => {
    const actor = {
      id: "admin_unit",
      name: "Aylin Demir",
      organizationUnitId: "school_unit",
      tenantId: enterpriseSnapshot.tenant.id
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...clone(enterpriseSnapshot),
        invitations: [],
        teachers: []
      } as EnterpriseSnapshot,
      updatedAt: "2026-06-15T12:00:00.000Z"
    };
    const createAuditLogEntry = vi.fn(
      (
        auditActor: typeof actor,
        action: AuditAction,
        entityType: AuditLogEntry["entityType"],
        entityId?: string,
        metadata?: AuditLogEntry["metadata"]
      ): AuditLogEntry => ({
        action,
        actorId: auditActor.id,
        actorName: auditActor.name,
        actorRoles: ["school_admin"],
        createdAt: "2026-06-15T12:00:00.000Z",
        entityId,
        entityType,
        id: "audit_invitation_created",
        metadata,
        tenantId: auditActor.tenantId
      })
    );
    const assertStaffSeatCapacity = vi.fn(async () => undefined);

    const result = await runEnterpriseInvitationCreationWorkflow({
      actor,
      dependencies: {
        assertStaffSeatCapacity,
        assertTenantScoped: vi.fn(),
        codeFactory: () => "CODE1234",
        createAuditLogEntry,
        invitationIdFactory: () => "invite_workflow",
        isBillableSeatStatus: (status) => status === "active" || status === "invited",
        loadState: async () => state,
        resolveOrganizationUnitId: (_snapshot, organizationUnitId) => organizationUnitId,
        teacherIdFactory: () => "teacher_workflow",
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        email: " New.Teacher@northview.edu ",
        expiresInDays: 7,
        name: " New Teacher ",
        organizationUnitId: "school_unit",
        roles: ["teacher", "teacher"]
      }
    });

    expect(assertStaffSeatCapacity).toHaveBeenCalledWith(
      expect.any(Object),
      actor,
      1,
      "school_unit"
    );
    expect(result.invitations[0]).toMatchObject({
      email: "new.teacher@northview.edu",
      id: "invite_workflow",
      organizationUnitId: "school_unit",
      roles: ["teacher"],
      tokenPreview: "CODE1234"
    });
    expect(result.teachers[0]).toMatchObject({
      email: "new.teacher@northview.edu",
      id: "teacher_workflow",
      name: "New Teacher",
      status: "invited"
    });
    expect(createAuditLogEntry).toHaveBeenCalledWith(
      actor,
      "invitation.created",
      "invitation",
      "invite_workflow",
      {
        email: "new.teacher@northview.edu",
        expiresAt: expect.any(String),
        organizationUnitId: "school_unit",
        roles: "teacher"
      }
    );
  });

  it("rejects malformed invitation creation input before state access", async () => {
    const actor = {
      id: "admin_unit",
      name: "Aylin Demir",
      organizationUnitId: "school_unit",
      tenantId: enterpriseSnapshot.tenant.id
    };
    const loadState = vi.fn(async () => {
      throw new Error("Invalid invitation creation input must not load state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Invalid invitation creation input must not update state.");
    });
    const createAuditLogEntry = vi.fn();
    const assertStaffSeatCapacity = vi.fn(async () => undefined);
    const resolveOrganizationUnitId = vi.fn();

    await expect(
      runEnterpriseInvitationCreationWorkflow({
        actor,
        dependencies: {
          assertStaffSeatCapacity,
          assertTenantScoped: vi.fn(),
          createAuditLogEntry,
          isBillableSeatStatus: () => true,
          loadState,
          resolveOrganizationUnitId,
          updateState
        },
        request: {
          email: "not an email",
          expiresInDays: 365,
          name: "Teacher\u0000Name",
          organizationUnitId: "../bad",
          roles: ["owner"],
          tenantId: "attacker_tenant"
        } as unknown as CreateEnterpriseInvitationInput
      })
    ).rejects.toThrow("Enterprise invitation creation input is invalid");

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(assertStaffSeatCapacity).not.toHaveBeenCalled();
    expect(resolveOrganizationUnitId).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant invitation creation base snapshots before state access", async () => {
    const actor = {
      id: "admin_unit",
      name: "Aylin Demir",
      organizationUnitId: "school_unit",
      tenantId: enterpriseSnapshot.tenant.id
    };
    const loadState = vi.fn(async () => {
      throw new Error("Cross-tenant invitation creation must not load state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Cross-tenant invitation creation must not update state.");
    });
    const createAuditLogEntry = vi.fn();
    const assertStaffSeatCapacity = vi.fn(async () => undefined);
    const resolveOrganizationUnitId = vi.fn();

    await expect(
      runEnterpriseInvitationCreationWorkflow({
        actor,
        baseSnapshot: snapshotWithTenant(
          {
            ...clone(enterpriseSnapshot),
            invitations: [],
            teachers: []
          } as EnterpriseSnapshot,
          "tenant_escape"
        ),
        dependencies: {
          assertStaffSeatCapacity,
          assertTenantScoped,
          createAuditLogEntry,
          isBillableSeatStatus: () => true,
          loadState,
          resolveOrganizationUnitId,
          updateState
        },
        request: {
          email: "teacher@northview.edu",
          expiresInDays: 7,
          name: "Teacher",
          organizationUnitId: "school_unit",
          roles: ["teacher"]
        }
      })
    ).rejects.toThrow("Tenant mismatch");

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(assertStaffSeatCapacity).not.toHaveBeenCalled();
    expect(resolveOrganizationUnitId).not.toHaveBeenCalled();
  });

  it("creates invitations from the authoritative base snapshot when file state is stale", async () => {
    const actor = {
      id: "admin_unit",
      name: "Aylin Demir",
      organizationUnitId: "school_unit",
      tenantId: enterpriseSnapshot.tenant.id
    };
    const baseSnapshot = {
      ...clone(enterpriseSnapshot),
      invitations: [],
      teachers: []
    } as EnterpriseSnapshot;
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...clone(enterpriseSnapshot),
        invitations: [invitation({ email: "new.teacher@northview.edu" })],
        teachers: [
          teacher({
            email: "new.teacher@northview.edu",
            status: "active"
          })
        ]
      } as EnterpriseSnapshot,
      updatedAt: "2026-06-15T12:00:00.000Z"
    };

    const result = await runEnterpriseInvitationCreationWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        assertStaffSeatCapacity: async (snapshotForCapacity, _actor, projectedSeats, unitId) => {
          expect(snapshotForCapacity).toBe(baseSnapshot);
          expect(projectedSeats).toBe(1);
          expect(unitId).toBe("school_unit");
        },
        assertTenantScoped: vi.fn(),
        codeFactory: () => "CODEBASE",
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
          actorRoles: ["school_admin"],
          createdAt: "2026-06-15T12:00:00.000Z",
          entityId,
          entityType,
          id: "audit_base_invitation_created",
          metadata,
          tenantId: auditActor.tenantId
        }),
        invitationIdFactory: () => "invite_base",
        isBillableSeatStatus: (status) => status === "active" || status === "invited",
        loadState: async () => state,
        resolveOrganizationUnitId: (snapshotForResolve, organizationUnitId) => {
          expect(snapshotForResolve).toBe(baseSnapshot);
          return organizationUnitId;
        },
        teacherIdFactory: () => "teacher_base",
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        email: " New.Teacher@northview.edu ",
        expiresInDays: 7,
        name: "Base Snapshot Teacher",
        organizationUnitId: "school_unit",
        roles: ["teacher"]
      }
    });

    expect(result.invitations[0]).toMatchObject({
      email: "new.teacher@northview.edu",
      id: "invite_base",
      status: "pending"
    });
    expect(result.teachers[0]).toMatchObject({
      email: "new.teacher@northview.edu",
      id: "teacher_base",
      status: "invited"
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "invitation.created",
      entityId: "invite_base"
    });
  });

  it("persists production invitation creation through PostgreSQL authority without file mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const actor = {
      id: "admin_unit",
      name: "Aylin Demir",
      organizationUnitId: "school_unit",
      tenantId: enterpriseSnapshot.tenant.id
    };
    const baseSnapshot = {
      ...clone(enterpriseSnapshot),
      invitations: [],
      teachers: []
    } as EnterpriseSnapshot;
    const loadState = vi.fn(async () => {
      throw new Error("Production invitation creation must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production invitation creation must not update JSON state.");
    });
    const persistEnterpriseInvitationMutationToPostgres = vi.fn(
      async ({ snapshot }) => snapshot
    );
    const createAuditLogEntry = vi.fn(
      (
        auditActor: typeof actor,
        action: AuditAction,
        entityType: AuditLogEntry["entityType"],
        entityId?: string,
        metadata?: AuditLogEntry["metadata"]
      ): AuditLogEntry => ({
        action,
        actorId: auditActor.id,
        actorName: auditActor.name,
        actorRoles: ["school_admin"],
        createdAt: "2026-06-20T00:00:00.000Z",
        entityId,
        entityType,
        id: `audit_${action}`,
        metadata,
        tenantId: auditActor.tenantId
      })
    );

    const result = await runEnterpriseInvitationCreationWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        assertStaffSeatCapacity: vi.fn(async () => undefined),
        assertTenantScoped,
        codeFactory: () => "CODEPG",
        createAuditLogEntry,
        invitationIdFactory: () => "invite_pg_create",
        isBillableSeatStatus: (status) => status === "active" || status === "invited",
        loadState,
        persistEnterpriseInvitationMutationToPostgres,
        resolveOrganizationUnitId: (_snapshot, organizationUnitId) => organizationUnitId,
        teacherIdFactory: () => "teacher_pg_create",
        updateState
      },
      request: {
        email: "pg.teacher@northview.edu",
        expiresInDays: 7,
        name: "Postgres Teacher",
        organizationUnitId: "school_unit",
        roles: ["teacher"]
      }
    });

    expect(result.invitations[0]).toMatchObject({
      id: "invite_pg_create",
      status: "pending"
    });
    expect(persistEnterpriseInvitationMutationToPostgres).toHaveBeenCalledWith({
      auditLog: [
        expect.objectContaining({
          action: "invitation.created",
          entityId: "invite_pg_create",
          tenantId: enterpriseSnapshot.tenant.id
        })
      ],
      snapshot: expect.objectContaining({
        invitations: [
          expect.objectContaining({
            id: "invite_pg_create",
            status: "pending"
          })
        ],
        tenant: expect.objectContaining({
          id: enterpriseSnapshot.tenant.id
        })
      })
    });
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("requires a PostgreSQL-backed base snapshot for production invitation mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const loadState = vi.fn(async () => {
      throw new Error("Production invitation creation must not load JSON state.");
    });
    const updateState = vi.fn();

    await expect(
      runEnterpriseInvitationCreationWorkflow({
        actor: {
          id: "admin_unit",
          name: "Aylin Demir",
          organizationUnitId: "school_unit",
          tenantId: enterpriseSnapshot.tenant.id
        },
        dependencies: {
          assertStaffSeatCapacity: vi.fn(async () => undefined),
          assertTenantScoped,
          createAuditLogEntry: vi.fn(),
          isBillableSeatStatus: () => true,
          loadState,
          persistEnterpriseInvitationMutationToPostgres: vi.fn(),
          resolveOrganizationUnitId: vi.fn(),
          updateState
        },
        request: {
          email: "pg.teacher@northview.edu",
          expiresInDays: 7,
          name: "Postgres Teacher",
          organizationUnitId: "school_unit",
          roles: ["teacher"]
        }
      })
    ).rejects.toMatchObject({
      status: 503,
      message:
        "PostgreSQL-authoritative invitation mutation requires a PostgreSQL-backed base snapshot."
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant invitation creation live snapshots before audit persistence", async () => {
    const actor = {
      id: "admin_unit",
      name: "Aylin Demir",
      organizationUnitId: "school_unit",
      tenantId: enterpriseSnapshot.tenant.id
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...clone(enterpriseSnapshot),
        invitations: [],
        teachers: []
      } as EnterpriseSnapshot,
      updatedAt: "2026-06-15T12:00:00.000Z"
    };
    const createAuditLogEntry = vi.fn();

    await expect(
      runEnterpriseInvitationCreationWorkflow({
        actor,
        dependencies: {
          assertStaffSeatCapacity: vi.fn(async () => undefined),
          assertTenantScoped,
          codeFactory: () => "CODELIVE",
          createAuditLogEntry,
          invitationIdFactory: () => "invite_cross_live",
          isBillableSeatStatus: () => false,
          loadState: async () => state,
          resolveOrganizationUnitId: (_snapshot, organizationUnitId) => organizationUnitId,
          teacherIdFactory: () => "teacher_cross_live",
          updateState: async (mutator) => {
            state = {
              ...state,
              snapshot: snapshotWithTenant(state.snapshot, "tenant_escape")
            };
            state = mutator(state);
            return state;
          }
        },
        request: {
          email: "teacher@northview.edu",
          expiresInDays: 7,
          name: "Teacher",
          organizationUnitId: "school_unit",
          roles: ["teacher"]
        }
      })
    ).rejects.toThrow("Tenant mismatch");

    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(state.auditLog).toHaveLength(0);
  });

  it("preflights invitation acceptance and marks expired invitations", () => {
    const expiredInvitation = invitation({
      expiresAt: "2026-06-01T00:00:00.000Z"
    });
    const snapshot = {
      ...clone(enterpriseSnapshot),
      invitations: [expiredInvitation],
      teachers: [teacher({ email: "TEACHER@northview.edu" })]
    } as EnterpriseSnapshot;
    const preflight = preflightInvitationAcceptance({
      acceptance: {
        acceptanceCode: invitationAcceptanceCode,
        deviceName: "Managed Mac",
        invitationId: expiredInvitation.id
      },
      contextTenantId: enterpriseSnapshot.tenant.id,
      nowMs: new Date("2026-06-15T00:00:00.000Z").getTime(),
      snapshot
    });

    expect(isInvitationAcceptancePreflightBlock(preflight)).toBe(true);
    expect(preflight).toMatchObject({
      expiredInvitationId: "invite_unit",
      message: "Invitation has expired.",
      statusCode: 409
    });

    const patched = applyExpiredInvitationAcceptance(snapshot, "invite_unit");
    expect(patched.invitations[0].status).toBe("expired");
    expect(snapshot.invitations[0].status).toBe("pending");
  });

  it("returns the invitation and existing teacher for valid acceptance codes", () => {
    const snapshot = {
      ...clone(enterpriseSnapshot),
      invitations: [invitation()],
      teachers: [teacher({ email: "TEACHER@northview.edu" })]
    } as EnterpriseSnapshot;
    const preflight = preflightInvitationAcceptance({
      acceptance: {
        acceptanceCode: ` ${invitationAcceptanceCode} `,
        deviceName: "Managed Mac",
        invitationId: "invite_unit"
      },
      contextTenantId: enterpriseSnapshot.tenant.id,
      nowMs: new Date("2026-06-15T00:00:00.000Z").getTime(),
      snapshot
    });

    expect(isInvitationAcceptancePreflightBlock(preflight)).toBe(false);
    expect(preflight).toMatchObject({
      currentTeacher: {
        id: "teacher_unit"
      },
      invitation: {
        id: "invite_unit"
      }
    });
  });

  it("accepts a case-normalized code against a persisted SHA-256 invitation authority", () => {
    const snapshot = {
      ...clone(enterpriseSnapshot),
      invitations: [
        invitation({
          tokenPreview: invitationAcceptanceCodeHash(
            "00112233445566778899AABBCCDDEEFF"
          )
        })
      ],
      teachers: [teacher({ email: "TEACHER@northview.edu" })]
    } as EnterpriseSnapshot;

    const preflight = preflightInvitationAcceptance({
      acceptance: {
        acceptanceCode: "00112233445566778899aabbccddeeff",
        deviceName: "Managed Mac",
        invitationId: "invite_unit"
      },
      contextTenantId: enterpriseSnapshot.tenant.id,
      nowMs: new Date("2026-06-15T00:00:00.000Z").getTime(),
      snapshot
    });

    expect(isInvitationAcceptancePreflightBlock(preflight)).toBe(false);
  });

  it("fails invitation acceptance closed when a client-safe snapshot lacks credential authority", () => {
    const authorityMissingInvitation = invitation();
    delete (authorityMissingInvitation as Partial<EnterpriseInvitation>).tokenPreview;
    const snapshot = {
      ...clone(enterpriseSnapshot),
      invitations: [authorityMissingInvitation],
      teachers: [teacher({ email: "TEACHER@northview.edu" })]
    } as EnterpriseSnapshot;

    expect(preflightInvitationAcceptance({
      acceptance: {
        acceptanceCode: invitationAcceptanceCode,
        deviceName: "Managed Mac",
        invitationId: "invite_unit"
      },
      contextTenantId: enterpriseSnapshot.tenant.id,
      nowMs: new Date("2026-06-15T00:00:00.000Z").getTime(),
      snapshot
    })).toMatchObject({
      message: "Invitation code is invalid.",
      statusCode: 403
    });
  });

  it("generates a 128-bit invitation code when no deterministic test factory is supplied", () => {
    const artifacts = buildEnterpriseInvitationCreationArtifacts({
      actor: {
        id: "admin_unit",
        name: "Aylin Demir",
        tenantId: enterpriseSnapshot.tenant.id
      },
      email: "teacher@northview.edu",
      input: {
        email: "teacher@northview.edu",
        expiresInDays: 7,
        roles: ["teacher"]
      },
      invitationIdFactory: () => "invite_random_code",
      now: "2026-06-15T12:00:00.000Z",
      roles: ["teacher"],
      teacherIdFactory: () => "teacher_random_code"
    });

    expect(artifacts.invitation.tokenPreview).toMatch(/^[A-F0-9]{32}$/);
  });

  it("reactivates invited teachers and builds the session subject", () => {
    const accepted = buildAcceptedInvitationTeacher({
      contextTenantId: enterpriseSnapshot.tenant.id,
      currentTeacher: teacher({
        deprovisionReason: "Old removal",
        deprovisionedAt: "2026-06-01T00:00:00.000Z",
        deprovisionedByName: "Old Admin",
        status: "deprovisioned"
      }),
      invitation: invitation(),
      now: "2026-06-15T12:00:00.000Z"
    });

    expect(accepted).toMatchObject({
      deprovisionReason: undefined,
      deprovisionedAt: undefined,
      deprovisionedByName: undefined,
      id: "teacher_unit",
      lastActiveAt: "2026-06-15T12:00:00.000Z",
      name: "Invited Teacher",
      organizationUnitId: "school_unit",
      status: "active"
    });
    expect(invitationAcceptanceSubject(accepted)).toEqual({
      email: "teacher@northview.edu",
      id: "teacher_unit",
      name: "Invited Teacher",
      organizationUnitId: "school_unit",
      roles: ["teacher"]
    });
    expect(
      buildInvitationAcceptanceArtifacts({
        contextTenantId: enterpriseSnapshot.tenant.id,
        currentTeacher: accepted,
        invitation: invitation({ name: "Final Teacher" }),
        now: "2026-06-15T12:00:00.000Z"
      })
    ).toMatchObject({
      acceptedTeacher: {
        name: "Final Teacher",
        status: "active"
      },
      subject: {
        email: "teacher@northview.edu",
        name: "Final Teacher"
      }
    });
  });

  it("applies invitation acceptance snapshot patches and audit payloads", () => {
    const acceptedTeacher = buildAcceptedInvitationTeacher({
      contextTenantId: enterpriseSnapshot.tenant.id,
      invitation: invitation({ email: "new.teacher@northview.edu", name: undefined }),
      now: "2026-06-15T12:00:00.000Z",
      teacherIdFactory: () => "teacher_new"
    });
    const acceptedSession = session({
      userEmail: acceptedTeacher.email,
      userId: acceptedTeacher.id,
      userName: acceptedTeacher.name
    });
    const snapshot = applyInvitationAcceptance({
      acceptedAt: "2026-06-15T12:00:00.000Z",
      acceptedTeacher,
      invitationId: "invite_unit",
      session: acceptedSession,
      snapshot: {
        ...clone(enterpriseSnapshot),
        invitations: [invitation({ email: acceptedTeacher.email, name: undefined })],
        sessions: [],
        teachers: []
      } as EnterpriseSnapshot
    });
    const auditEntry: AuditLogEntry = {
      action: "invitation.accepted",
      actorId: acceptedTeacher.id,
      actorName: acceptedTeacher.name,
      actorRoles: acceptedTeacher.roles,
      createdAt: "2026-06-15T12:00:00.000Z",
      entityId: "invite_unit",
      entityType: "invitation",
      id: "audit_invitation_accepted",
      metadata: {
        teacherId: acceptedTeacher.id
      },
      tenantId: enterpriseSnapshot.tenant.id
    };
    const state = applyInvitationAcceptanceStatePatch({
      acceptedAt: "2026-06-15T12:00:00.000Z",
      acceptedTeacher,
      auditEntries: [auditEntry],
      invitationId: "invite_unit",
      session: acceptedSession,
      state: {
        auditLog: [],
        schemaVersion: 1,
        snapshot: {
          ...clone(enterpriseSnapshot),
          invitations: [invitation({ email: acceptedTeacher.email, name: undefined })],
          sessions: [],
          teachers: []
        } as EnterpriseSnapshot,
        updatedAt: "2026-06-15T12:00:00.000Z"
      }
    });

    expect(acceptedTeacher).toMatchObject({
      email: "new.teacher@northview.edu",
      id: "teacher_new",
      name: "new.teacher",
      status: "active"
    });
    expect(snapshot.invitations[0]).toMatchObject({
      acceptedAt: "2026-06-15T12:00:00.000Z",
      acceptedByUserId: "teacher_new",
      status: "accepted"
    });
    expect(snapshot.teachers[0].id).toBe("teacher_new");
    expect(snapshot.sessions[0].id).toBe("session_unit");
    expect(state.auditLog[0]).toBe(auditEntry);
    expect(state.snapshot.invitations[0].status).toBe("accepted");
    expect(state.snapshot.sessions[0].id).toBe("session_unit");
    expect(
      invitationSessionCreatedAuditMetadata({
        deviceName: "Managed Mac",
        teacherId: "teacher_new"
      })
    ).toEqual({
      deviceName: "Managed Mac",
      userId: "teacher_new"
    });
    expect(
      invitationAcceptedAuditMetadata({
        invitation: invitation({ email: acceptedTeacher.email }),
        teacherId: "teacher_new"
      })
    ).toEqual({
      email: "new.teacher@northview.edu",
      teacherId: "teacher_new"
    });
  });

  it("runs the invitation acceptance workflow with session and audit dependencies", async () => {
    const acceptedInvitation = invitation();
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...clone(enterpriseSnapshot),
        invitations: [acceptedInvitation],
        sessions: [],
        teachers: [teacher()]
      } as EnterpriseSnapshot,
      updatedAt: "2026-06-15T12:00:00.000Z"
    };
    const result = await runInvitationAcceptanceWorkflow({
      acceptance: {
        acceptanceCode: invitationAcceptanceCode,
        deviceName: "Managed Mac",
        invitationId: acceptedInvitation.id
      },
      context: {
        tenantId: enterpriseSnapshot.tenant.id,
        requestId: "req_unit",
        ipAddress: "127.0.0.1",
        userAgent: "vitest"
      },
      dependencies: {
        actorFromSessionSubject: (context, subject, sessionId) => ({
          id: subject.id,
          tenantId: context.tenantId,
          name: subject.name,
          email: subject.email,
          roles: subject.roles,
          organizationUnitId: subject.organizationUnitId,
          sessionId,
          requestId: context.requestId,
          ipAddress: context.ipAddress,
          userAgent: context.userAgent
        }),
        createAuditLogEntry: (actor, action, entityType, entityId, metadata) => ({
          id: `audit_${action}`,
          tenantId: actor.tenantId,
          requestId: actor.requestId,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: actor.roles,
          action,
          entityType,
          entityId,
          createdAt: "2026-06-15T12:00:00.000Z",
          metadata
        }),
        createSessionRecord: (_context, subject, deviceName) =>
          session({
            deviceName,
            id: "session_acceptance_workflow",
            roles: subject.roles,
            userEmail: subject.email,
            userId: subject.id,
            userName: subject.name
          }),
        loadState: async () => state,
        recordBlockedSessionAttempt: async () => {
          throw new Error("Should not block successful invitation acceptance.");
        },
        sessionPolicyBlockReason: () => undefined,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      }
    });

    expect(result.session).toMatchObject({
      id: "session_acceptance_workflow",
      userId: "teacher_unit",
      userName: "Invited Teacher"
    });
    expect(result.snapshot.invitations[0]).toMatchObject({
      acceptedByUserId: "teacher_unit",
      status: "accepted"
    });
    expect(result.snapshot.sessions[0].id).toBe("session_acceptance_workflow");
    expect(result.snapshot.teachers[0]).toMatchObject({
      id: "teacher_unit",
      name: "Invited Teacher",
      status: "active"
    });
    expect(state.auditLog.map((entry) => entry.action)).toEqual([
      "session.created",
      "invitation.accepted"
    ]);
  });

  it("persists production invitation acceptance through PostgreSQL authority without file mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const acceptedInvitation = invitation();
    const baseSnapshot = {
      ...clone(enterpriseSnapshot),
      invitations: [acceptedInvitation],
      sessions: [],
      teachers: [teacher()]
    } as EnterpriseSnapshot;
    const loadState = vi.fn(async () => {
      throw new Error("Production invitation acceptance must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production invitation acceptance must not update JSON state.");
    });
    const persistEnterpriseInvitationMutationToPostgres = vi.fn(
      async ({ snapshot }) => snapshot
    );

    const result = await runInvitationAcceptanceWorkflow({
      acceptance: {
        acceptanceCode: invitationAcceptanceCode,
        deviceName: "Managed Mac",
        invitationId: acceptedInvitation.id
      },
      baseSnapshot,
      context: {
        tenantId: enterpriseSnapshot.tenant.id,
        requestId: "req_pg_acceptance",
        ipAddress: "127.0.0.1",
        userAgent: "vitest"
      },
      dependencies: {
        actorFromSessionSubject: (context, subject, sessionId) => ({
          id: subject.id,
          tenantId: context.tenantId,
          name: subject.name,
          email: subject.email,
          roles: subject.roles,
          organizationUnitId: subject.organizationUnitId,
          sessionId,
          requestId: context.requestId,
          ipAddress: context.ipAddress,
          userAgent: context.userAgent
        }),
        createAuditLogEntry: (actor, action, entityType, entityId, metadata) => ({
          id: `audit_pg_${action}`,
          tenantId: actor.tenantId,
          requestId: actor.requestId,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: actor.roles,
          action,
          entityType,
          entityId,
          createdAt: "2026-06-20T00:00:00.000Z",
          metadata
        }),
        createSessionRecord: (_context, subject, deviceName) =>
          session({
            deviceName,
            id: "session_pg_acceptance",
            roles: subject.roles,
            userEmail: subject.email,
            userId: subject.id,
            userName: subject.name
          }),
        loadState,
        persistEnterpriseInvitationMutationToPostgres,
        recordBlockedSessionAttempt: async () => {
          throw new Error("Production invitation acceptance should not block.");
        },
        sessionPolicyBlockReason: () => undefined,
        updateState
      }
    });

    expect(result.session.id).toBe("session_pg_acceptance");
    expect(result.snapshot.invitations[0]).toMatchObject({
      acceptedByUserId: "teacher_unit",
      status: "accepted"
    });
    expect(persistEnterpriseInvitationMutationToPostgres).toHaveBeenCalledWith({
      auditLog: [
        expect.objectContaining({
          action: "session.created",
          entityId: "session_pg_acceptance",
          tenantId: enterpriseSnapshot.tenant.id
        }),
        expect.objectContaining({
          action: "invitation.accepted",
          entityId: acceptedInvitation.id,
          tenantId: enterpriseSnapshot.tenant.id
        })
      ],
      snapshot: expect.objectContaining({
        invitations: [
          expect.objectContaining({
            id: acceptedInvitation.id,
            status: "accepted"
          })
        ],
        sessions: [
          expect.objectContaining({
            id: "session_pg_acceptance"
          })
        ],
        tenant: expect.objectContaining({
          id: enterpriseSnapshot.tenant.id
        })
      })
    });
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("requires a PostgreSQL-backed base snapshot for production invitation acceptance", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const loadState = vi.fn(async () => {
      throw new Error("Production invitation acceptance must not load JSON state.");
    });
    const updateState = vi.fn();

    await expect(
      runInvitationAcceptanceWorkflow({
        acceptance: {
          acceptanceCode: invitationAcceptanceCode,
          deviceName: "Managed Mac",
          invitationId: "invite_unit"
        },
        context: {
          tenantId: enterpriseSnapshot.tenant.id
        },
        dependencies: {
          actorFromSessionSubject: vi.fn(),
          createAuditLogEntry: vi.fn(),
          createSessionRecord: vi.fn(),
          loadState,
          persistEnterpriseInvitationMutationToPostgres: vi.fn(),
          recordBlockedSessionAttempt: vi.fn(async () => undefined),
          sessionPolicyBlockReason: vi.fn(),
          updateState
        }
      })
    ).rejects.toMatchObject({
      status: 503,
      message:
        "PostgreSQL-authoritative invitation mutation requires a PostgreSQL-backed base snapshot."
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("persists expired production invitation acceptance through PostgreSQL authority before rejecting", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const expiredInvitation = invitation({
      expiresAt: "2026-06-01T00:00:00.000Z"
    });
    const baseSnapshot = {
      ...clone(enterpriseSnapshot),
      invitations: [expiredInvitation],
      sessions: [],
      teachers: [teacher()]
    } as EnterpriseSnapshot;
    const loadState = vi.fn(async () => {
      throw new Error("Expired production invitation acceptance must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Expired production invitation acceptance must not update JSON state.");
    });
    const persistEnterpriseInvitationMutationToPostgres = vi.fn(
      async ({ snapshot }) => snapshot
    );

    await expect(
      runInvitationAcceptanceWorkflow({
        acceptance: {
          acceptanceCode: invitationAcceptanceCode,
          deviceName: "Managed Mac",
          invitationId: expiredInvitation.id
        },
        baseSnapshot,
        context: {
          tenantId: enterpriseSnapshot.tenant.id
        },
        dependencies: {
          actorFromSessionSubject: vi.fn(),
          createAuditLogEntry: vi.fn(),
          createSessionRecord: vi.fn(),
          loadState,
          persistEnterpriseInvitationMutationToPostgres,
          recordBlockedSessionAttempt: vi.fn(async () => undefined),
          sessionPolicyBlockReason: vi.fn(),
          updateState
        }
      })
    ).rejects.toMatchObject({
      status: 409,
      message: "Invitation has expired."
    });

    expect(persistEnterpriseInvitationMutationToPostgres).toHaveBeenCalledWith({
      auditLog: [],
      snapshot: expect.objectContaining({
        invitations: [
          expect.objectContaining({
            id: expiredInvitation.id,
            status: "expired"
          })
        ],
        tenant: expect.objectContaining({
          id: enterpriseSnapshot.tenant.id
        })
      })
    });
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("rejects malformed invitation acceptance input before state access", async () => {
    const loadState = vi.fn(async () => {
      throw new Error("Invalid invitation acceptance input must not load state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Invalid invitation acceptance input must not update state.");
    });
    const createAuditLogEntry = vi.fn();
    const recordBlockedSessionAttempt = vi.fn(async () => undefined);

    await expect(
      runInvitationAcceptanceWorkflow({
        acceptance: {
          acceptanceCode: "bad code!",
          deviceName: "Managed\u0000Mac",
          invitationId: "../bad",
          tenantId: "attacker_tenant"
        } as unknown as AcceptEnterpriseInvitationInput,
        context: {
          tenantId: enterpriseSnapshot.tenant.id
        },
        dependencies: {
          actorFromSessionSubject: vi.fn(),
          createAuditLogEntry,
          createSessionRecord: vi.fn(),
          loadState,
          recordBlockedSessionAttempt,
          sessionPolicyBlockReason: vi.fn(),
          updateState
        }
      })
    ).rejects.toThrow("Enterprise invitation acceptance input is invalid");

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(recordBlockedSessionAttempt).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant invitation acceptance base snapshots before state access", async () => {
    const loadState = vi.fn(async () => {
      throw new Error("Cross-tenant invitation acceptance must not load state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Cross-tenant invitation acceptance must not update state.");
    });
    const createAuditLogEntry = vi.fn();
    const createSessionRecord = vi.fn();

    await expect(
      runInvitationAcceptanceWorkflow({
        acceptance: {
          acceptanceCode: invitationAcceptanceCode,
          deviceName: "Managed Mac",
          invitationId: "invite_unit"
        },
        baseSnapshot: snapshotWithTenant(
          {
            ...clone(enterpriseSnapshot),
            invitations: [invitation()],
            sessions: [],
            teachers: [teacher()]
          } as EnterpriseSnapshot,
          "tenant_escape"
        ),
        context: {
          tenantId: enterpriseSnapshot.tenant.id
        },
        dependencies: {
          actorFromSessionSubject: vi.fn(),
          createAuditLogEntry,
          createSessionRecord,
          loadState,
          recordBlockedSessionAttempt: vi.fn(async () => undefined),
          sessionPolicyBlockReason: vi.fn(),
          updateState
        }
      })
    ).rejects.toThrow("Invitation acceptance snapshot is not scoped to the request tenant.");

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createSessionRecord).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("accepts invitations from the authoritative base snapshot when file state is stale", async () => {
    const acceptedInvitation = invitation();
    const baseSnapshot = {
      ...clone(enterpriseSnapshot),
      invitations: [acceptedInvitation],
      sessions: [],
      teachers: [teacher()]
    } as EnterpriseSnapshot;
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...clone(enterpriseSnapshot),
        invitations: [],
        sessions: [],
        teachers: []
      } as EnterpriseSnapshot,
      updatedAt: "2026-06-15T12:00:00.000Z"
    };

    const result = await runInvitationAcceptanceWorkflow({
      acceptance: {
        acceptanceCode: invitationAcceptanceCode,
        deviceName: "Managed Mac",
        invitationId: acceptedInvitation.id
      },
      baseSnapshot,
      context: {
        tenantId: enterpriseSnapshot.tenant.id,
        requestId: "req_base_acceptance",
        ipAddress: "127.0.0.1",
        userAgent: "vitest"
      },
      dependencies: {
        actorFromSessionSubject: (context, subject, sessionId) => ({
          id: subject.id,
          tenantId: context.tenantId,
          name: subject.name,
          email: subject.email,
          roles: subject.roles,
          organizationUnitId: subject.organizationUnitId,
          sessionId,
          requestId: context.requestId,
          ipAddress: context.ipAddress,
          userAgent: context.userAgent
        }),
        createAuditLogEntry: (actor, action, entityType, entityId, metadata) => ({
          id: `audit_base_${action}`,
          tenantId: actor.tenantId,
          requestId: actor.requestId,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: actor.roles,
          action,
          entityType,
          entityId,
          createdAt: "2026-06-15T12:00:00.000Z",
          metadata
        }),
        createSessionRecord: (_context, subject, deviceName) =>
          session({
            deviceName,
            id: "session_base_acceptance",
            roles: subject.roles,
            userEmail: subject.email,
            userId: subject.id,
            userName: subject.name
          }),
        loadState: async () => state,
        recordBlockedSessionAttempt: async () => {
          throw new Error("Base snapshot invitation acceptance should not block.");
        },
        sessionPolicyBlockReason: (snapshotForPolicy) => {
          expect(snapshotForPolicy).toBe(baseSnapshot);
          return undefined;
        },
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      }
    });

    expect(result.session).toMatchObject({
      id: "session_base_acceptance",
      userId: "teacher_unit"
    });
    expect(result.snapshot.invitations[0]).toMatchObject({
      acceptedByUserId: "teacher_unit",
      status: "accepted"
    });
    expect(result.snapshot.sessions[0].id).toBe("session_base_acceptance");
    expect(result.snapshot.teachers[0]).toMatchObject({
      id: "teacher_unit",
      status: "active"
    });
  });

  it("rejects cross-tenant invitation acceptance subjects before session creation", async () => {
    const acceptedInvitation = invitation();
    const state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...clone(enterpriseSnapshot),
        invitations: [acceptedInvitation],
        sessions: [],
        teachers: [
          teacher({
            email: acceptedInvitation.email,
            tenantId: "tenant_escape"
          })
        ]
      } as EnterpriseSnapshot,
      updatedAt: "2026-06-15T12:00:00.000Z"
    };
    const createSessionRecord = vi.fn();
    const updateState = vi.fn(async () => {
      throw new Error("Cross-tenant invitation subject must not update state.");
    });

    await expect(
      runInvitationAcceptanceWorkflow({
        acceptance: {
          acceptanceCode: invitationAcceptanceCode,
          deviceName: "Managed Mac",
          invitationId: acceptedInvitation.id
        },
        context: {
          tenantId: enterpriseSnapshot.tenant.id
        },
        dependencies: {
          actorFromSessionSubject: vi.fn(),
          createAuditLogEntry: vi.fn(),
          createSessionRecord,
          loadState: async () => state,
          recordBlockedSessionAttempt: vi.fn(async () => undefined),
          sessionPolicyBlockReason: vi.fn(),
          updateState
        }
      })
    ).rejects.toThrow("Invitation subject is not scoped to the request tenant.");

    expect(createSessionRecord).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(state.auditLog).toHaveLength(0);
  });

  it("rejects cross-tenant invitation acceptance sessions before persistence", async () => {
    const acceptedInvitation = invitation();
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...clone(enterpriseSnapshot),
        invitations: [acceptedInvitation],
        sessions: [],
        teachers: [teacher()]
      } as EnterpriseSnapshot,
      updatedAt: "2026-06-15T12:00:00.000Z"
    };
    const updateState = vi.fn(async (mutator) => {
      state = mutator(state);
      return state;
    });
    const createAuditLogEntry = vi.fn();

    await expect(
      runInvitationAcceptanceWorkflow({
        acceptance: {
          acceptanceCode: invitationAcceptanceCode,
          deviceName: "Managed Mac",
          invitationId: acceptedInvitation.id
        },
        context: {
          tenantId: enterpriseSnapshot.tenant.id
        },
        dependencies: {
          actorFromSessionSubject: (context, subject, sessionId) => ({
            id: subject.id,
            tenantId: context.tenantId,
            name: subject.name,
            roles: subject.roles,
            sessionId
          }),
          createAuditLogEntry,
          createSessionRecord: (_context, subject, deviceName) =>
            session({
              deviceName,
              roles: subject.roles,
              tenantId: "tenant_escape",
              userEmail: subject.email,
              userId: subject.id,
              userName: subject.name
            }),
          loadState: async () => state,
          recordBlockedSessionAttempt: vi.fn(async () => undefined),
          sessionPolicyBlockReason: vi.fn(),
          updateState
        }
      })
    ).rejects.toThrow("Invitation session is not scoped to the request tenant.");

    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(state.auditLog).toHaveLength(0);
  });

  it("rejects cross-tenant invitation acceptance live snapshots before audit persistence", async () => {
    const acceptedInvitation = invitation();
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...clone(enterpriseSnapshot),
        invitations: [acceptedInvitation],
        sessions: [],
        teachers: [teacher()]
      } as EnterpriseSnapshot,
      updatedAt: "2026-06-15T12:00:00.000Z"
    };
    const createAuditLogEntry = vi.fn();

    await expect(
      runInvitationAcceptanceWorkflow({
        acceptance: {
          acceptanceCode: invitationAcceptanceCode,
          deviceName: "Managed Mac",
          invitationId: acceptedInvitation.id
        },
        context: {
          tenantId: enterpriseSnapshot.tenant.id
        },
        dependencies: {
          actorFromSessionSubject: (context, subject, sessionId) => ({
            id: subject.id,
            tenantId: context.tenantId,
            name: subject.name,
            roles: subject.roles,
            sessionId
          }),
          createAuditLogEntry,
          createSessionRecord: (_context, subject, deviceName) =>
            session({
              deviceName,
              roles: subject.roles,
              userEmail: subject.email,
              userId: subject.id,
              userName: subject.name
            }),
          loadState: async () => state,
          recordBlockedSessionAttempt: vi.fn(async () => undefined),
          sessionPolicyBlockReason: vi.fn(),
          updateState: async (mutator) => {
            state = {
              ...state,
              snapshot: snapshotWithTenant(state.snapshot, "tenant_escape")
            };
            state = mutator(state);
            return state;
          }
        }
      })
    ).rejects.toThrow("Invitation acceptance snapshot is not scoped to the request tenant.");

    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(state.auditLog).toHaveLength(0);
  });

  it("revokes invitations from the authoritative base snapshot when file state is stale", async () => {
    const actor = {
      id: "admin_unit",
      name: "Aylin Demir",
      organizationUnitId: "school_unit",
      tenantId: enterpriseSnapshot.tenant.id
    };
    const baseSnapshot = {
      ...clone(enterpriseSnapshot),
      invitations: [invitation()]
    } as EnterpriseSnapshot;
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...clone(enterpriseSnapshot),
        invitations: []
      } as EnterpriseSnapshot,
      updatedAt: "2026-06-15T12:00:00.000Z"
    };

    const result = await runEnterpriseInvitationRevocationWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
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
          actorRoles: ["school_admin"],
          createdAt: "2026-06-15T12:00:00.000Z",
          entityId,
          entityType,
          id: "audit_base_invitation_revoked",
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState: async () => state,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      invitationId: "invite_unit"
    });

    expect(result.invitations[0]).toMatchObject({
      id: "invite_unit",
      revokedByName: "Aylin Demir",
      status: "revoked"
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "invitation.revoked",
      entityId: "invite_unit"
    });
  });

  it("rejects malformed invitation revocation ids before state access", async () => {
    const actor = {
      id: "admin_unit",
      name: "Aylin Demir",
      organizationUnitId: "school_unit",
      tenantId: enterpriseSnapshot.tenant.id
    };
    const loadState = vi.fn(async () => {
      throw new Error("Invalid invitation revocation input must not load state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Invalid invitation revocation input must not update state.");
    });
    const createAuditLogEntry = vi.fn();

    await expect(
      runEnterpriseInvitationRevocationWorkflow({
        actor,
        dependencies: {
          assertTenantScoped: vi.fn(),
          createAuditLogEntry,
          loadState,
          updateState
        },
        invitationId: "../invite"
      })
    ).rejects.toThrow("Enterprise invitation id input is invalid");

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant invitation revocation base snapshots before state access", async () => {
    const actor = {
      id: "admin_unit",
      name: "Aylin Demir",
      organizationUnitId: "school_unit",
      tenantId: enterpriseSnapshot.tenant.id
    };
    const loadState = vi.fn(async () => {
      throw new Error("Cross-tenant invitation revocation must not load state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Cross-tenant invitation revocation must not update state.");
    });
    const createAuditLogEntry = vi.fn();

    await expect(
      runEnterpriseInvitationRevocationWorkflow({
        actor,
        baseSnapshot: snapshotWithTenant(
          {
            ...clone(enterpriseSnapshot),
            invitations: [invitation()]
          } as EnterpriseSnapshot,
          "tenant_escape"
        ),
        dependencies: {
          assertTenantScoped,
          createAuditLogEntry,
          loadState,
          updateState
        },
        invitationId: "invite_unit"
      })
    ).rejects.toThrow("Tenant mismatch");

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });
});
