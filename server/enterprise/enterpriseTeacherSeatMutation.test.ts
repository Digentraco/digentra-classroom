import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditLogEntry,
  CreateTeacherSeatInput,
  EnterpriseSnapshot,
  OrganizationUnit,
  TeacherSeat
} from "../../src/features/enterprise/types";
import { resolveOrganizationUnitId } from "./enterpriseSnapshotScope";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  buildTeacherSeatInvitation,
  runTeacherSeatInvitationWorkflow,
  teacherInvitedAuditMetadata,
  type TeacherSeatMutationActor
} from "./enterpriseTeacherSeatMutation";

const now = "2026-06-15T12:00:00.000Z";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function organizationUnit(
  overrides: Partial<OrganizationUnit> = {}
): OrganizationUnit {
  return {
    ...clone(enterpriseSnapshot.organizationUnits[0]),
    id: "unit_school",
    name: "Unit School",
    status: "active",
    teacherSeatLimit: 10,
    tenantId: "tenant_unit",
    ...overrides
  };
}

function teacher(overrides: Partial<TeacherSeat> = {}): TeacherSeat {
  return {
    email: "teacher@school.example",
    id: "teacher_unit",
    lastActiveAt: now,
    name: "Unit Teacher",
    organizationUnitId: "unit_school",
    resourcesCreated: 0,
    roles: ["teacher"],
    status: "invited",
    tenantId: "tenant_unit",
    ...overrides
  };
}

function snapshot(overrides: Partial<EnterpriseSnapshot> = {}): EnterpriseSnapshot {
  return {
    ...clone(enterpriseSnapshot),
    invitations: [],
    organizationUnits: [organizationUnit()],
    students: [],
    teachers: [],
    tenant: {
      ...enterpriseSnapshot.tenant,
      id: "tenant_unit",
      name: "Unit Tenant",
      seatLimit: 10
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

function actor(): TeacherSeatMutationActor {
  return {
    id: "admin_unit",
    name: "Admin Unit",
    tenantId: "tenant_unit"
  };
}

function request(overrides: Partial<CreateTeacherSeatInput> = {}): CreateTeacherSeatInput {
  return {
    email: " New.Teacher@School.EXAMPLE ",
    name: " New Teacher ",
    organizationUnitId: "unit_school",
    roles: ["teacher"],
    ...overrides
  };
}

function auditEntry(
  auditActor: TeacherSeatMutationActor,
  action: AuditLogEntry["action"],
  entityType: AuditLogEntry["entityType"],
  entityId?: string,
  metadata?: AuditLogEntry["metadata"]
): AuditLogEntry {
  return {
    action,
    actorId: auditActor.id,
    actorName: auditActor.name,
    actorRoles: ["school_admin"],
    createdAt: now,
    entityId,
    entityType,
    id: `audit_${action}_${entityId ?? "none"}`,
    metadata,
    tenantId: auditActor.tenantId
  };
}

describe("enterprise teacher seat mutation", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(now));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("builds normalized invited teacher seats and audit metadata", () => {
    const input = request({
      email: " ADA@School.EXAMPLE ",
      name: " Ada Teacher ",
      roles: ["teacher", "teacher"]
    });
    const invited = buildTeacherSeatInvitation({
      id: "teacher_new",
      organizationUnitId: "unit_school",
      request: input,
      tenantId: "tenant_unit"
    });

    expect(invited).toMatchObject({
      email: "ada@school.example",
      lastActiveAt: now,
      name: "Ada Teacher",
      organizationUnitId: "unit_school",
      roles: ["teacher"],
      status: "invited",
      tenantId: "tenant_unit"
    });
    expect(
      teacherInvitedAuditMetadata({
        organizationUnitId: "unit_school",
        request: input,
        teacher: invited
      })
    ).toEqual({
      email: "ada@school.example",
      organizationUnitId: "unit_school",
      roles: "teacher,teacher"
    });
  });

  it("invites teacher seats through injected enterprise dependencies", async () => {
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot(),
      updatedAt: now
    };
    const capacityChecks: { organizationUnitId?: string; seats: number }[] = [];

    const result = await runTeacherSeatInvitationWorkflow({
      actor: actor(),
      dependencies: {
        assertStaffSeatCapacity: async (_snapshot, _actor, seats, organizationUnitId) => {
          capacityChecks.push({ organizationUnitId, seats });
        },
        createAuditLogEntry: auditEntry,
        loadState: async () => state,
        resolveOrganizationUnitId,
        teacherSeatIdFactory: () => "teacher_new",
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: request()
    });

    expect(capacityChecks).toEqual([{ organizationUnitId: "unit_school", seats: 1 }]);
    expect(result.teachers[0]).toMatchObject({
      id: "teacher_new",
      email: "new.teacher@school.example",
      name: "New Teacher",
      organizationUnitId: "unit_school",
      status: "invited"
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "teacher.invited",
      entityId: "teacher_new",
      entityType: "teacher",
      metadata: {
        email: "new.teacher@school.example",
        organizationUnitId: "unit_school",
        roles: "teacher"
      }
    });
  });

  it("rejects malformed teacher invite input before state access", async () => {
    const state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot(),
      updatedAt: now
    };
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid teacher invite input");
    });
    const updateState = vi.fn(async (mutator: (stateToUpdate: EnterpriseStateFile) => EnterpriseStateFile) =>
      mutator(state)
    );
    const assertStaffSeatCapacity = vi.fn(async () => undefined);
    const createAuditLogEntry = vi.fn();

    await expect(
      runTeacherSeatInvitationWorkflow({
        actor: actor(),
        dependencies: {
          assertStaffSeatCapacity,
          createAuditLogEntry,
          loadState,
          resolveOrganizationUnitId,
          teacherSeatIdFactory: () => "teacher_invalid",
          updateState
        },
        request: {
          email: "not-an-email",
          name: "Invalid Teacher",
          roles: ["teacher"],
          tenantId: "tenant_spoof"
        } as never
      })
    ).rejects.toMatchObject({ status: 400 });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(assertStaffSeatCapacity).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects malformed teacher invite actors before state access", async () => {
    const state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot(),
      updatedAt: now
    };
    const loadState = vi.fn(async () => state);
    const updateState = vi.fn(async (mutator: (stateToUpdate: EnterpriseStateFile) => EnterpriseStateFile) =>
      mutator(state)
    );
    const assertStaffSeatCapacity = vi.fn(async () => undefined);
    const createAuditLogEntry = vi.fn();

    await expect(
      runTeacherSeatInvitationWorkflow({
        actor: {
          id: "admin_unit",
          name: "Admin\u0000Unit",
          tenantId: "tenant_unit"
        },
        dependencies: {
          assertStaffSeatCapacity,
          createAuditLogEntry,
          loadState,
          resolveOrganizationUnitId,
          teacherSeatIdFactory: () => "teacher_invalid_actor",
          updateState
        },
        request: request()
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise teacher seat actor is invalid"),
      status: 400
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(assertStaffSeatCapacity).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant base snapshots before teacher invite state access", async () => {
    const state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot(),
      updatedAt: now
    };
    const loadState = vi.fn(async () => state);
    const updateState = vi.fn(async (mutator: (stateToUpdate: EnterpriseStateFile) => EnterpriseStateFile) =>
      mutator(state)
    );
    const assertStaffSeatCapacity = vi.fn(async () => undefined);
    const createAuditLogEntry = vi.fn();

    await expect(
      runTeacherSeatInvitationWorkflow({
        actor: actor(),
        baseSnapshot: snapshot({
          tenant: {
            ...enterpriseSnapshot.tenant,
            id: "tenant_other",
            name: "Other Tenant",
            seatLimit: 10
          }
        }),
        dependencies: {
          assertStaffSeatCapacity,
          createAuditLogEntry,
          loadState,
          resolveOrganizationUnitId,
          teacherSeatIdFactory: () => "teacher_cross_tenant",
          updateState
        },
        request: request()
      })
    ).rejects.toMatchObject({
      message: "Teacher seat base snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(assertStaffSeatCapacity).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("uses authoritative base snapshot when file state is stale during teacher invites", async () => {
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot({
        invitations: [],
        organizationUnits: [],
        students: [],
        teachers: []
      }),
      updatedAt: now
    };

    const result = await runTeacherSeatInvitationWorkflow({
      actor: actor(),
      baseSnapshot: snapshot(),
      dependencies: {
        assertStaffSeatCapacity: async () => undefined,
        createAuditLogEntry: auditEntry,
        loadState: async () => state,
        resolveOrganizationUnitId,
        teacherSeatIdFactory: () => "teacher_authoritative",
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: request()
    });

    expect(result.teachers[0]).toMatchObject({
      id: "teacher_authoritative",
      email: "new.teacher@school.example",
      organizationUnitId: "unit_school"
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "teacher.invited",
      entityId: "teacher_authoritative"
    });
  });

  it("rejects cross-tenant live snapshots before teacher invite audit persistence", async () => {
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot(),
      updatedAt: now
    };
    let firstWrite = true;
    const assertStaffSeatCapacity = vi.fn(async () => undefined);
    const createAuditLogEntry = vi.fn(auditEntry);

    await expect(
      runTeacherSeatInvitationWorkflow({
        actor: actor(),
        dependencies: {
          assertStaffSeatCapacity,
          createAuditLogEntry,
          loadState: async () => state,
          resolveOrganizationUnitId,
          teacherSeatIdFactory: () => "teacher_cross_live",
          updateState: async (mutator) => {
            if (firstWrite) {
              firstWrite = false;
              state = {
                ...state,
                snapshot: snapshot({
                  tenant: {
                    ...enterpriseSnapshot.tenant,
                    id: "tenant_other",
                    name: "Other Tenant",
                    seatLimit: 10
                  }
                })
              };
            }

            state = mutator(state);
            return state;
          }
        },
        request: request()
      })
    ).rejects.toMatchObject({
      message: "Teacher seat live snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(assertStaffSeatCapacity).toHaveBeenCalledTimes(1);
    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(state.auditLog).toHaveLength(0);
  });

  it("rejects cross-tenant persisted production teacher invite snapshots", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");
    const baseSnapshot = snapshot();
    const loadState = vi.fn(async () => {
      throw new Error("Production teacher invites must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production teacher invites must not mutate JSON state.");
    });
    const assertStaffSeatCapacity = vi.fn(async () => undefined);
    const createAuditLogEntry = vi.fn(auditEntry);
    const persistTeacherSeatInvitationToPostgres = vi.fn(async (input: {
      auditLog: AuditLogEntry[];
      snapshot: EnterpriseSnapshot;
    }): Promise<EnterpriseSnapshot> => ({
      ...input.snapshot,
      tenant: {
        ...input.snapshot.tenant,
        id: "tenant_other"
      }
    }));

    await expect(
      runTeacherSeatInvitationWorkflow({
        actor: actor(),
        baseSnapshot,
        dependencies: {
          assertStaffSeatCapacity,
          createAuditLogEntry,
          loadState,
          persistTeacherSeatInvitationToPostgres,
          resolveOrganizationUnitId,
          teacherSeatIdFactory: () => "teacher_cross_persisted",
          updateState
        },
        request: request()
      })
    ).rejects.toMatchObject({
      message: "Persisted teacher seat snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(assertStaffSeatCapacity).toHaveBeenCalledTimes(1);
    expect(createAuditLogEntry).toHaveBeenCalledTimes(1);
    expect(persistTeacherSeatInvitationToPostgres).toHaveBeenCalledTimes(1);
  });

  it("rejects invite writes when a duplicate teacher appears in live state", async () => {
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot(),
      updatedAt: now
    };
    let firstWrite = true;

    await expect(
      runTeacherSeatInvitationWorkflow({
        actor: actor(),
        dependencies: {
          assertStaffSeatCapacity: async () => undefined,
          createAuditLogEntry: auditEntry,
          loadState: async () => state,
          resolveOrganizationUnitId,
          teacherSeatIdFactory: () => "teacher_new",
          updateState: async (mutator) => {
            if (firstWrite) {
              firstWrite = false;
              state = {
                ...state,
                snapshot: {
                  ...state.snapshot,
                  teachers: [
                    teacher({
                      email: "new.teacher@school.example",
                      id: "teacher_existing"
                    })
                  ]
                }
              };
            }

            state = mutator(state);
            return state;
          }
        },
        request: request()
      })
    ).rejects.toThrow("A teacher seat with this email already exists.");

    expect(state.snapshot.teachers).toHaveLength(1);
    expect(state.snapshot.teachers[0].id).toBe("teacher_existing");
    expect(state.auditLog).toHaveLength(0);
  });

  it("rejects invite writes when live staff capacity is exhausted", async () => {
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot({
        tenant: {
          ...enterpriseSnapshot.tenant,
          id: "tenant_unit",
          name: "Unit Tenant",
          seatLimit: 2
        }
      }),
      updatedAt: now
    };
    let firstWrite = true;

    await expect(
      runTeacherSeatInvitationWorkflow({
        actor: actor(),
        dependencies: {
          assertStaffSeatCapacity: async () => undefined,
          createAuditLogEntry: auditEntry,
          loadState: async () => state,
          resolveOrganizationUnitId,
          teacherSeatIdFactory: () => "teacher_new",
          updateState: async (mutator) => {
            if (firstWrite) {
              firstWrite = false;
              state = {
                ...state,
                snapshot: {
                  ...state.snapshot,
                  teachers: [
                    teacher({
                      email: "other.teacher@school.example",
                      id: "teacher_other"
                    })
                  ]
                }
              };
            }

            state = mutator(state);
            return state;
          }
        },
        request: request()
      })
    ).rejects.toThrow(
      "Teacher seat limit reached for Unit Tenant. Increase the tenant seat limit before inviting more staff."
    );

    expect(state.snapshot.teachers).toHaveLength(1);
    expect(state.snapshot.teachers[0].id).toBe("teacher_other");
    expect(state.auditLog).toHaveLength(0);
  });
});
