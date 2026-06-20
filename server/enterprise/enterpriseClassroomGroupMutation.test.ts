import { afterEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditLogEntry,
  ClassroomGroup,
  CreateClassroomInput,
  EnterpriseSnapshot,
  OrganizationUnit,
  TeacherSeat
} from "../../src/features/enterprise/types";
import { resolveOrganizationUnitId } from "./enterpriseSnapshotScope";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  buildClassroomGroup,
  classroomCreatedAuditMetadata,
  runClassroomGroupCreationWorkflow,
  type ClassroomGroupMutationActor
} from "./enterpriseClassroomGroupMutation";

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
    status: "active",
    tenantId: "tenant_unit",
    ...overrides
  };
}

function snapshot(overrides: Partial<EnterpriseSnapshot> = {}): EnterpriseSnapshot {
  return {
    ...clone(enterpriseSnapshot),
    classrooms: [],
    organizationUnits: [
      organizationUnit(),
      organizationUnit({
        id: "unit_alt",
        name: "Alt School"
      })
    ],
    teachers: [teacher()],
    tenant: {
      ...enterpriseSnapshot.tenant,
      id: "tenant_unit"
    },
    ...overrides
  };
}

function actor(): ClassroomGroupMutationActor {
  return {
    id: "admin_unit",
    name: "Admin Unit",
    tenantId: "tenant_unit"
  };
}

function request(overrides: Partial<CreateClassroomInput> = {}): CreateClassroomInput {
  return {
    gradeLevel: "Grade 4",
    name: " Water Cycle Lab ",
    subjectFocus: ["science"],
    teacherId: "teacher_unit",
    ...overrides
  };
}

function auditEntry(
  auditActor: ClassroomGroupMutationActor,
  action: AuditLogEntry["action"],
  entityType: AuditLogEntry["entityType"],
  entityId?: string,
  metadata?: AuditLogEntry["metadata"]
): AuditLogEntry {
  return {
    action,
    actorId: auditActor.id,
    actorName: "Admin Unit",
    actorRoles: ["school_admin"],
    createdAt: now,
    entityId,
    entityType,
    id: `audit_${action}_${entityId ?? "none"}`,
    metadata,
    tenantId: auditActor.tenantId
  };
}

describe("enterprise classroom group mutation", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("builds classroom groups and audit metadata", () => {
    const classroom = buildClassroomGroup({
      id: "class_new",
      organizationUnitId: "unit_school",
      request: request({ studentCount: 12 }),
      tenantId: "tenant_unit"
    });

    expect(classroom).toEqual({
      gradeLevel: "Grade 4",
      id: "class_new",
      name: "Water Cycle Lab",
      organizationUnitId: "unit_school",
      studentCount: 12,
      subjectFocus: ["science"],
      teacherId: "teacher_unit",
      tenantId: "tenant_unit"
    } satisfies ClassroomGroup);
    expect(
      classroomCreatedAuditMetadata({
        classroom,
        organizationUnitId: "unit_school"
      })
    ).toEqual({
      gradeLevel: "Grade 4",
      organizationUnitId: "unit_school",
      teacherId: "teacher_unit"
    });
  });

  it("creates classrooms through injected enterprise dependencies", async () => {
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot(),
      updatedAt: now
    };

    const result = await runClassroomGroupCreationWorkflow({
      actor: actor(),
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        classroomGroupIdFactory: () => "class_new",
        createAuditLogEntry: auditEntry,
        loadState: async () => state,
        resolveOrganizationUnitId,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: request()
    });

    expect(result.classrooms[0]).toMatchObject({
      id: "class_new",
      name: "Water Cycle Lab",
      organizationUnitId: "unit_school",
      studentCount: 0,
      teacherId: "teacher_unit"
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "classroom.created",
      entityId: "class_new",
      entityType: "classroom",
      metadata: {
        gradeLevel: "Grade 4",
        organizationUnitId: "unit_school",
        teacherId: "teacher_unit"
      }
    });
  });

  it("rejects malformed classroom input before state access", async () => {
    const state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot(),
      updatedAt: now
    };
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid classroom input");
    });
    const updateState = vi.fn(async (mutator: (stateToUpdate: EnterpriseStateFile) => EnterpriseStateFile) =>
      mutator(state)
    );
    const createAuditLogEntry = vi.fn();

    await expect(
      runClassroomGroupCreationWorkflow({
        actor: actor(),
        dependencies: {
          assertTenantScoped: vi.fn(),
          classroomGroupIdFactory: () => "class_invalid",
          createAuditLogEntry,
          loadState,
          resolveOrganizationUnitId,
          updateState
        },
        request: {
          gradeLevel: "Grade 4",
          name: "Water Cycle Lab",
          subjectFocus: ["math"],
          teacherId: "teacher_unit",
          tenantId: "tenant_spoof"
        } as never
      })
    ).rejects.toMatchObject({ status: 400 });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects malformed classroom actors before state access", async () => {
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
    const createAuditLogEntry = vi.fn();

    await expect(
      runClassroomGroupCreationWorkflow({
        actor: {
          id: "admin_unit",
          name: "Admin\u0000Unit",
          tenantId: "tenant_unit"
        },
        dependencies: {
          assertTenantScoped: vi.fn(),
          classroomGroupIdFactory: () => "class_invalid_actor",
          createAuditLogEntry,
          loadState,
          resolveOrganizationUnitId,
          updateState
        },
        request: request()
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise classroom group actor is invalid"),
      status: 400
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant base snapshots before classroom state access", async () => {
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
    const createAuditLogEntry = vi.fn();

    await expect(
      runClassroomGroupCreationWorkflow({
        actor: actor(),
        baseSnapshot: snapshot({
          tenant: {
            ...enterpriseSnapshot.tenant,
            id: "tenant_other"
          }
        }),
        dependencies: {
          assertTenantScoped: vi.fn(),
          classroomGroupIdFactory: () => "class_cross_tenant",
          createAuditLogEntry,
          loadState,
          resolveOrganizationUnitId,
          updateState
        },
        request: request()
      })
    ).rejects.toMatchObject({
      message: "Classroom group base snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("uses authoritative base snapshot when file state is stale during classroom creation", async () => {
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot({
        classrooms: [],
        organizationUnits: [],
        teachers: []
      }),
      updatedAt: now
    };

    const result = await runClassroomGroupCreationWorkflow({
      actor: actor(),
      baseSnapshot: snapshot(),
      dependencies: {
        assertTenantScoped: () => undefined,
        classroomGroupIdFactory: () => "class_authoritative",
        createAuditLogEntry: auditEntry,
        loadState: async () => state,
        resolveOrganizationUnitId,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: request()
    });

    expect(result.classrooms[0]).toMatchObject({
      id: "class_authoritative",
      organizationUnitId: "unit_school",
      teacherId: "teacher_unit"
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "classroom.created",
      entityId: "class_authoritative"
    });
  });

  it("rejects cross-tenant live snapshots before classroom audit persistence", async () => {
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot(),
      updatedAt: now
    };
    let firstWrite = true;
    const createAuditLogEntry = vi.fn(auditEntry);

    await expect(
      runClassroomGroupCreationWorkflow({
        actor: actor(),
        dependencies: {
          assertTenantScoped: vi.fn(),
          classroomGroupIdFactory: () => "class_cross_live",
          createAuditLogEntry,
          loadState: async () => state,
          resolveOrganizationUnitId,
          updateState: async (mutator) => {
            if (firstWrite) {
              firstWrite = false;
              state = {
                ...state,
                snapshot: snapshot({
                  tenant: {
                    ...enterpriseSnapshot.tenant,
                    id: "tenant_other"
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
      message: "Classroom group live snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(state.auditLog).toHaveLength(0);
  });

  it("rejects cross-tenant persisted production classroom snapshots", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");
    const baseSnapshot = snapshot();
    const loadState = vi.fn(async () => {
      throw new Error("Production classroom creation must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production classroom creation must not mutate JSON state.");
    });
    const createAuditLogEntry = vi.fn(auditEntry);
    const persistClassroomGroupCreationToPostgres = vi.fn(async (input: {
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
      runClassroomGroupCreationWorkflow({
        actor: actor(),
        baseSnapshot,
        dependencies: {
          assertTenantScoped: vi.fn(),
          classroomGroupIdFactory: () => "class_cross_persisted",
          createAuditLogEntry,
          loadState,
          persistClassroomGroupCreationToPostgres,
          resolveOrganizationUnitId,
          updateState
        },
        request: request()
      })
    ).rejects.toMatchObject({
      message: "Persisted classroom group snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).toHaveBeenCalledTimes(1);
    expect(persistClassroomGroupCreationToPostgres).toHaveBeenCalledTimes(1);
  });

  it("rejects classroom writes when the live teacher disappears", async () => {
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot(),
      updatedAt: now
    };
    let firstWrite = true;

    await expect(
      runClassroomGroupCreationWorkflow({
        actor: actor(),
        dependencies: {
          assertTenantScoped: () => undefined,
          classroomGroupIdFactory: () => "class_new",
          createAuditLogEntry: auditEntry,
          loadState: async () => state,
          resolveOrganizationUnitId,
          updateState: async (mutator) => {
            if (firstWrite) {
              firstWrite = false;
              state = {
                ...state,
                snapshot: {
                  ...state.snapshot,
                  teachers: []
                }
              };
            }

            state = mutator(state);
            return state;
          }
        },
        request: request()
      })
    ).rejects.toThrow("Teacher seat was not found.");

    expect(state.snapshot.classrooms).toHaveLength(0);
    expect(state.auditLog).toHaveLength(0);
  });

  it("uses the live teacher organization fallback during writes", async () => {
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot(),
      updatedAt: now
    };
    let firstWrite = true;

    const result = await runClassroomGroupCreationWorkflow({
      actor: actor(),
      dependencies: {
        assertTenantScoped: () => undefined,
        classroomGroupIdFactory: () => "class_new",
        createAuditLogEntry: auditEntry,
        loadState: async () => state,
        resolveOrganizationUnitId,
        updateState: async (mutator) => {
          if (firstWrite) {
            firstWrite = false;
            state = {
              ...state,
              snapshot: {
                ...state.snapshot,
                teachers: state.snapshot.teachers.map((item) =>
                  item.id === "teacher_unit"
                    ? { ...item, organizationUnitId: "unit_alt" }
                    : item
                )
              }
            };
          }

          state = mutator(state);
          return state;
        }
      },
      request: request()
    });

    expect(result.classrooms[0]).toMatchObject({
      id: "class_new",
      organizationUnitId: "unit_alt"
    });
    expect(state.auditLog[0].metadata).toMatchObject({
      organizationUnitId: "unit_alt"
    });
  });
});
