import { afterEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditAction,
  AuditLogEntry,
  ClassroomGroup,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  buildStudentAccount,
  runStudentAccountCreationWorkflow,
  studentCreatedAuditMetadata
} from "./enterpriseStudentAccountMutation";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function classroom(overrides: Partial<ClassroomGroup> = {}): ClassroomGroup {
  return {
    id: "class_unit",
    tenantId: "tenant_unit",
    name: "Unit Classroom",
    gradeLevel: "Grade 4",
    organizationUnitId: "unit_district",
    teacherId: "teacher_unit",
    studentCount: 0,
    subjectFocus: ["science"],
    ...overrides
  };
}

function snapshotFixture(overrides: Partial<EnterpriseSnapshot> = {}): EnterpriseSnapshot {
  return {
    ...clone(enterpriseSnapshot),
    tenant: {
      ...enterpriseSnapshot.tenant,
      id: "tenant_unit",
      studentLimit: 10
    },
    organizationUnits: [
      {
        ...enterpriseSnapshot.organizationUnits[0],
        id: "unit_district",
        studentLimit: 10
      }
    ],
    classrooms: [classroom()],
    students: [],
    assignments: [
      {
        ...enterpriseSnapshot.assignments[0],
        id: "assignment_class",
        classroomId: "class_unit"
      },
      {
        ...enterpriseSnapshot.assignments[0],
        id: "assignment_other",
        classroomId: "class_other"
      }
    ],
    ...overrides
  };
}

function stateFile(snapshot: EnterpriseSnapshot): EnterpriseStateFile {
  return {
    schemaVersion: 1,
    updatedAt: "2026-06-15T00:00:00.000Z",
    snapshot,
    auditLog: []
  };
}

function actor() {
  return { id: "user_owner", name: "Owner", tenantId: "tenant_unit" };
}

function auditEntry(input: {
  action: AuditAction;
  actor: { id: string; name: string; tenantId: string };
  entityId?: string;
  entityType: AuditLogEntry["entityType"];
  metadata?: AuditLogEntry["metadata"];
}): AuditLogEntry {
  return {
    action: input.action,
    actorId: input.actor.id,
    actorName: input.actor.name,
    actorRoles: ["owner"],
    createdAt: "2026-06-15T00:00:00.000Z",
    entityId: input.entityId,
    entityType: input.entityType,
    id: "audit_student",
    metadata: input.metadata,
    tenantId: input.actor.tenantId
  };
}

function workflowDependencies(stateRef: { state: EnterpriseStateFile }) {
  return {
    assertStudentCapacity: async () => undefined,
    assertTenantScoped: (
      actor: { tenantId: string },
      tenantId?: string
    ) => {
      if (tenantId && tenantId !== actor.tenantId) {
        throw new EnterpriseRepositoryError(403, "Actor cannot access this tenant.");
      }
    },
    createAuditLogEntry: (
      actor: { id: string; name: string; tenantId: string },
      action: AuditAction,
      entityType: AuditLogEntry["entityType"],
      entityId?: string,
      metadata?: AuditLogEntry["metadata"]
    ) =>
      auditEntry({
        action,
        actor,
        entityId,
        entityType,
        metadata
      }),
    loadState: async () => stateRef.state,
    resolveOrganizationUnitId: (_snapshot: EnterpriseSnapshot, organizationUnitId?: string) =>
      organizationUnitId,
    studentIdFactory: () => "student_new",
    updateState: async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) => {
      stateRef.state = mutator(stateRef.state);
      return stateRef.state;
    }
  };
}

describe("enterprise student account mutation", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("builds student accounts with trimmed names and live assignment counts", () => {
    const snapshot = snapshotFixture();
    const student = buildStudentAccount({
      id: "student_unit",
      request: {
        classroomId: "class_unit",
        gradeLevel: "Grade 4",
        name: "  Ada Lovelace  "
      },
      organizationUnitId: "unit_district",
      snapshot,
      tenantId: "tenant_unit"
    });

    expect(student).toMatchObject({
      activeAssignments: 1,
      classroomId: "class_unit",
      gradeLevel: "Grade 4",
      name: "Ada Lovelace",
      organizationUnitId: "unit_district",
      status: "active",
      tenantId: "tenant_unit"
    });
    expect(studentCreatedAuditMetadata({
      request: {
        classroomId: "class_unit",
        gradeLevel: "Grade 4",
        name: "Ada Lovelace"
      },
      organizationUnitId: "unit_district"
    })).toEqual({
      classroomId: "class_unit",
      gradeLevel: "Grade 4",
      organizationUnitId: "unit_district"
    });
  });

  it("creates a student, increments the classroom count, and writes audit evidence", async () => {
    const stateRef = { state: stateFile(snapshotFixture()) };

    const snapshot = await runStudentAccountCreationWorkflow({
      actor: actor(),
      dependencies: workflowDependencies(stateRef),
      request: {
        classroomId: "class_unit",
        gradeLevel: "Grade 4",
        name: "  Ada Lovelace  "
      }
    });

    expect(snapshot.students[0]).toMatchObject({
      id: "student_new",
      activeAssignments: 1,
      name: "Ada Lovelace",
      organizationUnitId: "unit_district"
    });
    expect(snapshot.classrooms[0]).toMatchObject({
      id: "class_unit",
      studentCount: 1
    });
    expect(stateRef.state.auditLog[0]).toMatchObject({
      action: "student.created",
      entityId: "student_new",
      entityType: "student",
      metadata: {
        classroomId: "class_unit",
        gradeLevel: "Grade 4",
        organizationUnitId: "unit_district"
      }
    });
  });

  it("rejects malformed student account input before state access", async () => {
    const stateRef = { state: stateFile(snapshotFixture()) };
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid student account input");
    });
    const updateState = vi.fn(async (mutator: (stateToUpdate: EnterpriseStateFile) => EnterpriseStateFile) => {
      stateRef.state = mutator(stateRef.state);
      return stateRef.state;
    });
    const createAuditLogEntry = vi.fn();

    await expect(runStudentAccountCreationWorkflow({
      actor: actor(),
      dependencies: {
        ...workflowDependencies(stateRef),
        createAuditLogEntry,
        loadState,
        updateState
      },
      request: {
        classroomId: "class_unit",
        gradeLevel: "Grade 4",
        name: "Bad\u0000Name",
        tenantId: "tenant_spoof"
      } as never
    })).rejects.toMatchObject({ status: 400 });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects malformed student account actors before state access", async () => {
    const stateRef = { state: stateFile(snapshotFixture()) };
    const loadState = vi.fn(async () => stateRef.state);
    const updateState = vi.fn(async (mutator: (stateToUpdate: EnterpriseStateFile) => EnterpriseStateFile) => {
      stateRef.state = mutator(stateRef.state);
      return stateRef.state;
    });
    const assertStudentCapacity = vi.fn(async () => undefined);
    const createAuditLogEntry = vi.fn();

    await expect(runStudentAccountCreationWorkflow({
      actor: { id: "user_owner", name: "Owner\u0000", tenantId: "tenant_unit" },
      dependencies: {
        ...workflowDependencies(stateRef),
        assertStudentCapacity,
        createAuditLogEntry,
        loadState,
        updateState
      },
      request: {
        classroomId: "class_unit",
        gradeLevel: "Grade 4",
        name: "Ada Lovelace"
      }
    })).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise student account actor is invalid"),
      status: 400
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(assertStudentCapacity).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant base snapshots before student account state access", async () => {
    const stateRef = { state: stateFile(snapshotFixture()) };
    const loadState = vi.fn(async () => stateRef.state);
    const updateState = vi.fn(async (mutator: (stateToUpdate: EnterpriseStateFile) => EnterpriseStateFile) => {
      stateRef.state = mutator(stateRef.state);
      return stateRef.state;
    });
    const assertStudentCapacity = vi.fn(async () => undefined);
    const createAuditLogEntry = vi.fn();

    await expect(runStudentAccountCreationWorkflow({
      actor: actor(),
      baseSnapshot: snapshotFixture({
        tenant: {
          ...enterpriseSnapshot.tenant,
          id: "tenant_other",
          studentLimit: 10
        }
      }),
      dependencies: {
        ...workflowDependencies(stateRef),
        assertStudentCapacity,
        createAuditLogEntry,
        loadState,
        updateState
      },
      request: {
        classroomId: "class_unit",
        gradeLevel: "Grade 4",
        name: "Ada Lovelace"
      }
    })).rejects.toMatchObject({
      message: "Student account base snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(assertStudentCapacity).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("uses authoritative base snapshot when file state is stale during student creation", async () => {
    const stateRef = {
      state: stateFile(
        snapshotFixture({
          assignments: [],
          classrooms: [],
          organizationUnits: [],
          students: []
        })
      )
    };

    const snapshot = await runStudentAccountCreationWorkflow({
      actor: actor(),
      baseSnapshot: snapshotFixture(),
      dependencies: workflowDependencies(stateRef),
      request: {
        classroomId: "class_unit",
        gradeLevel: "Grade 4",
        name: "  Ada Lovelace  "
      }
    });

    expect(snapshot.students[0]).toMatchObject({
      id: "student_new",
      activeAssignments: 1,
      classroomId: "class_unit",
      organizationUnitId: "unit_district"
    });
    expect(snapshot.classrooms[0]).toMatchObject({
      id: "class_unit",
      studentCount: 1
    });
    expect(stateRef.state.auditLog[0]).toMatchObject({
      action: "student.created",
      entityId: "student_new"
    });
  });

  it("rejects creation when the classroom disappears before the locked write", async () => {
    const stateRef = { state: stateFile(snapshotFixture()) };
    const dependencies = {
      ...workflowDependencies(stateRef),
      updateState: async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) => {
        stateRef.state = {
          ...stateRef.state,
          snapshot: {
            ...stateRef.state.snapshot,
            classrooms: []
          }
        };
        stateRef.state = mutator(stateRef.state);
        return stateRef.state;
      }
    };

    await expect(runStudentAccountCreationWorkflow({
      actor: actor(),
      dependencies,
      request: {
        classroomId: "class_unit",
        gradeLevel: "Grade 4",
        name: "Ada Lovelace"
      }
    })).rejects.toMatchObject({
      status: 404
    });
    expect(stateRef.state.auditLog).toEqual([]);
  });

  it("blocks creation when live capacity is exhausted after preflight", async () => {
    const stateRef = { state: stateFile(snapshotFixture()) };
    const dependencies = {
      ...workflowDependencies(stateRef),
      updateState: async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) => {
        stateRef.state = {
          ...stateRef.state,
          snapshot: {
            ...stateRef.state.snapshot,
            tenant: {
              ...stateRef.state.snapshot.tenant,
              studentLimit: 0
            }
          }
        };
        stateRef.state = mutator(stateRef.state);
        return stateRef.state;
      }
    };

    await expect(runStudentAccountCreationWorkflow({
      actor: actor(),
      dependencies,
      request: {
        classroomId: "class_unit",
        gradeLevel: "Grade 4",
        name: "Ada Lovelace"
      }
    })).rejects.toMatchObject({
      status: 409
    });
    expect(stateRef.state.auditLog).toEqual([]);
  });

  it("rejects cross-tenant live snapshots before student account audit persistence", async () => {
    const stateRef = { state: stateFile(snapshotFixture()) };
    const assertStudentCapacity = vi.fn(async () => undefined);
    const createAuditLogEntry = vi.fn();
    const dependencies = {
      ...workflowDependencies(stateRef),
      assertStudentCapacity,
      createAuditLogEntry,
      updateState: async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) => {
        stateRef.state = stateFile(snapshotFixture({
          tenant: {
            ...enterpriseSnapshot.tenant,
            id: "tenant_other",
            studentLimit: 10
          }
        }));
        stateRef.state = mutator(stateRef.state);
        return stateRef.state;
      }
    };

    await expect(runStudentAccountCreationWorkflow({
      actor: actor(),
      dependencies,
      request: {
        classroomId: "class_unit",
        gradeLevel: "Grade 4",
        name: "Ada Lovelace"
      }
    })).rejects.toMatchObject({
      message: "Student account live snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(assertStudentCapacity).toHaveBeenCalledTimes(1);
    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(stateRef.state.auditLog).toEqual([]);
  });

  it("rejects cross-tenant persisted production student account snapshots", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");
    const stateRef = { state: stateFile(snapshotFixture()) };
    const loadState = vi.fn(async () => {
      throw new Error("Production student account creation must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production student account creation must not mutate JSON state.");
    });
    const assertStudentCapacity = vi.fn(async () => undefined);
    const createAuditLogEntry = vi.fn((
      auditActor: ReturnType<typeof actor>,
      action: AuditAction,
      entityType: AuditLogEntry["entityType"],
      entityId?: string,
      metadata?: AuditLogEntry["metadata"]
    ) =>
      auditEntry({
        action,
        actor: auditActor,
        entityId,
        entityType,
        metadata
      })
    );
    const persistStudentAccountCreationToPostgres = vi.fn(async (input: {
      auditLog: AuditLogEntry[];
      snapshot: EnterpriseSnapshot;
    }): Promise<EnterpriseSnapshot> => ({
      ...input.snapshot,
      tenant: {
        ...input.snapshot.tenant,
        id: "tenant_other"
      }
    }));

    await expect(runStudentAccountCreationWorkflow({
      actor: actor(),
      baseSnapshot: snapshotFixture(),
      dependencies: {
        ...workflowDependencies(stateRef),
        assertStudentCapacity,
        createAuditLogEntry,
        loadState,
        persistStudentAccountCreationToPostgres,
        updateState
      },
      request: {
        classroomId: "class_unit",
        gradeLevel: "Grade 4",
        name: "Ada Lovelace"
      }
    })).rejects.toMatchObject({
      message: "Persisted student account snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(assertStudentCapacity).toHaveBeenCalledTimes(1);
    expect(createAuditLogEntry).toHaveBeenCalledTimes(1);
    expect(persistStudentAccountCreationToPostgres).toHaveBeenCalledTimes(1);
  });

  it("rejects cross-tenant persisted production student records", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");
    const stateRef = { state: stateFile(snapshotFixture()) };
    const assertStudentCapacity = vi.fn(async () => undefined);
    const createAuditLogEntry = vi.fn((
      auditActor: ReturnType<typeof actor>,
      action: AuditAction,
      entityType: AuditLogEntry["entityType"],
      entityId?: string,
      metadata?: AuditLogEntry["metadata"]
    ) =>
      auditEntry({
        action,
        actor: auditActor,
        entityId,
        entityType,
        metadata
      })
    );
    const persistStudentAccountCreationToPostgres = vi.fn(async (input: {
      auditLog: AuditLogEntry[];
      snapshot: EnterpriseSnapshot;
    }): Promise<EnterpriseSnapshot> => ({
      ...input.snapshot,
      students: input.snapshot.students.map((student, index) =>
        index === 0 ? { ...student, tenantId: "tenant_other" } : student
      )
    }));

    await expect(runStudentAccountCreationWorkflow({
      actor: actor(),
      baseSnapshot: snapshotFixture(),
      dependencies: {
        ...workflowDependencies(stateRef),
        assertStudentCapacity,
        assertTenantScoped: vi.fn(),
        createAuditLogEntry,
        persistStudentAccountCreationToPostgres
      },
      request: {
        classroomId: "class_unit",
        gradeLevel: "Grade 4",
        name: "Ada Lovelace"
      }
    })).rejects.toMatchObject({
      message: "Persisted student account is not scoped to the acting tenant.",
      status: 403
    });

    expect(assertStudentCapacity).toHaveBeenCalledTimes(1);
    expect(createAuditLogEntry).toHaveBeenCalledTimes(1);
    expect(persistStudentAccountCreationToPostgres).toHaveBeenCalledTimes(1);
  });
});
