import { describe, expect, it, vi } from "vitest";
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
    const actor = { id: "user_owner", name: "Owner", tenantId: "tenant_unit" };
    const stateRef = { state: stateFile(snapshotFixture()) };

    const snapshot = await runStudentAccountCreationWorkflow({
      actor,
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
    const actor = { id: "user_owner", name: "Owner", tenantId: "tenant_unit" };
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
      actor,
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

  it("uses authoritative base snapshot when file state is stale during student creation", async () => {
    const actor = { id: "user_owner", name: "Owner", tenantId: "tenant_unit" };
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
      actor,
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
    const actor = { id: "user_owner", name: "Owner", tenantId: "tenant_unit" };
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
      actor,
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
    const actor = { id: "user_owner", name: "Owner", tenantId: "tenant_unit" };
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
      actor,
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
});
