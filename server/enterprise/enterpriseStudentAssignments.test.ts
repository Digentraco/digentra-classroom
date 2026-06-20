import { describe, expect, it, vi } from "vitest";
import type {
  Assignment,
  AuditLogEntry,
  ClassroomGroup,
  EnterpriseSnapshot,
  PolicyDecision,
  StudentAccount
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  runStudentAssignmentsReadWorkflow,
  type StudentAssignmentsActor,
  type StudentAssignmentsWorkflowDependencies
} from "./enterpriseStudentAssignments";

function student(overrides: Partial<StudentAccount> = {}): StudentAccount {
  return {
    activeAssignments: 2,
    classroomId: "classroom_unit",
    gradeLevel: "Grade 4",
    id: "student_unit",
    name: "Student Unit",
    organizationUnitId: "school_unit",
    status: "active",
    tenantId: "tenant_unit",
    ...overrides
  };
}

function classroom(overrides: Partial<ClassroomGroup> = {}): ClassroomGroup {
  return {
    gradeLevel: "Grade 4",
    id: "classroom_unit",
    name: "Classroom Unit",
    organizationUnitId: "school_unit",
    studentCount: 20,
    subjectFocus: ["science"],
    teacherId: "teacher_unit",
    tenantId: "tenant_unit",
    ...overrides
  };
}

function assignment(overrides: Partial<Assignment> = {}): Assignment {
  return {
    classroomId: "classroom_unit",
    deliveryReadiness: {
      approvalReady: true,
      blockers: [],
      dueDateReady: true,
      lmsReady: true,
      recommendedActions: [],
      resourceReady: true,
      status: "ready",
      studentVisible: true,
      warnings: []
    },
    deliveryStatus: "delivered",
    dueAt: "2026-06-20T00:00:00.000Z",
    id: "assignment_unit",
    resourceType: "worksheet",
    status: "assigned",
    studentCompletionRate: 0,
    studentVisible: true,
    tenantId: "tenant_unit",
    title: "Visible Assignment",
    ...overrides
  };
}

function decision(overrides: Partial<PolicyDecision> = {}): PolicyDecision {
  return {
    action: "student.access",
    actorId: "teacher_unit",
    actorName: "Teacher Unit",
    allowed: true,
    createdAt: "2026-06-15T12:00:00.000Z",
    effect: "allow",
    entityId: "student_unit",
    entityType: "student",
    id: "policy_decision_unit",
    reasons: [],
    requiresApproval: false,
    ruleIds: ["policy_student_access_toggle"],
    tenantId: "tenant_unit",
    ...overrides
  };
}

function stateFile(overrides: Partial<EnterpriseSnapshot> = {}): EnterpriseStateFile {
  return {
    auditLog: [],
    schemaVersion: 1,
    snapshot: {
      assignments: [
        assignment(),
        assignment({
          id: "assignment_hidden",
          studentVisible: false,
          title: "Hidden Assignment"
        }),
        assignment({
          classroomId: "other_classroom",
          id: "assignment_other",
          title: "Other Classroom"
        })
      ],
      classrooms: [classroom()],
      students: [student()],
      tenant: {
        id: "tenant_unit"
      },
      ...overrides
    } as EnterpriseSnapshot,
    updatedAt: "2026-06-15T12:00:00.000Z"
  };
}

function actor(overrides: Partial<StudentAssignmentsActor> = {}): StudentAssignmentsActor {
  return {
    id: "teacher_unit",
    organizationUnitId: "school_unit",
    roles: ["teacher"],
    tenantId: "tenant_unit",
    ...overrides
  };
}

function dependencies(
  stateRef: { state: EnterpriseStateFile },
  overrides: Partial<StudentAssignmentsWorkflowDependencies<StudentAssignmentsActor>> = {}
): StudentAssignmentsWorkflowDependencies<StudentAssignmentsActor> {
  return {
    applyPolicyDecision: vi.fn(async () => decision()),
    assertPolicyAllowed: vi.fn((policyDecision) => {
      if (!policyDecision.allowed) {
        throw new Error("Policy blocked");
      }
    }),
    assertTenantScoped: vi.fn((scopedActor, tenantId) => {
      expect(scopedActor.tenantId).toBe(tenantId);
    }),
    createAuditLogEntry: vi.fn(
      (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
        action,
        actorId: auditActor.id,
        actorName: "Teacher Unit",
        actorRoles: auditActor.roles,
        createdAt: "2026-06-15T12:00:00.000Z",
        entityId,
        entityType,
        id: "audit_student_assignments_read",
        metadata,
        tenantId: auditActor.tenantId
      })
    ),
    isActiveStudentAccount: (account) => account.status === "active",
    loadState: async () => stateRef.state,
    updateState: async (mutator) => {
      stateRef.state = mutator(stateRef.state);
      return stateRef.state;
    },
    ...overrides
  };
}

describe("enterprise student assignments read workflow", () => {
  it("rejects malformed student assignment read input before state access", async () => {
    const stateRef = { state: stateFile() };
    const workflowDependencies = dependencies(stateRef, {
      applyPolicyDecision: vi.fn(),
      assertPolicyAllowed: vi.fn(),
      assertTenantScoped: vi.fn(),
      createAuditLogEntry: vi.fn(),
      loadState: vi.fn(async () => {
        throw new Error("loadState should not run for invalid student assignment read input");
      }),
      updateState: vi.fn()
    });

    await expect(
      runStudentAssignmentsReadWorkflow({
        actor: actor(),
        dependencies: workflowDependencies,
        studentId: "../student_escape\u0000"
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise student assignments read input is invalid"),
      status: 400
    });

    expect(workflowDependencies.loadState).not.toHaveBeenCalled();
    expect(workflowDependencies.applyPolicyDecision).not.toHaveBeenCalled();
    expect(workflowDependencies.assertPolicyAllowed).not.toHaveBeenCalled();
    expect(workflowDependencies.assertTenantScoped).not.toHaveBeenCalled();
    expect(workflowDependencies.updateState).not.toHaveBeenCalled();
    expect(workflowDependencies.createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("returns visible student assignments and records scoped audit evidence", async () => {
    const stateRef = { state: stateFile() };
    const workflowDependencies = dependencies(stateRef);

    const result = await runStudentAssignmentsReadWorkflow({
      actor: actor(),
      dependencies: workflowDependencies,
      studentId: "student_unit"
    });

    expect(result.map((item) => item.id)).toEqual(["assignment_unit"]);
    expect(workflowDependencies.applyPolicyDecision).toHaveBeenCalledWith(
      "student.access",
      expect.objectContaining({ id: "teacher_unit" }),
      {
        classroomId: "classroom_unit",
        entityId: "student_unit",
        entityType: "student",
        organizationUnitId: "school_unit"
      }
    );
    expect(stateRef.state.auditLog[0]).toMatchObject({
      action: "student.assignments.read",
      entityId: "student_unit",
      metadata: {
        classroomId: "classroom_unit",
        organizationUnitId: "school_unit",
        policyDecisionId: "policy_decision_unit"
      }
    });
  });

  it("uses authoritative base snapshot when file state is stale during reads", async () => {
    const staleStateRef = {
      state: stateFile({
        assignments: [],
        classrooms: [],
        students: []
      })
    };
    const workflowDependencies = dependencies(staleStateRef);

    const result = await runStudentAssignmentsReadWorkflow({
      actor: actor(),
      baseSnapshot: stateFile().snapshot,
      dependencies: workflowDependencies,
      studentId: "student_unit"
    });

    expect(result.map((item) => item.id)).toEqual(["assignment_unit"]);
    expect(staleStateRef.state.auditLog[0]).toMatchObject({
      action: "student.assignments.read",
      entityId: "student_unit"
    });
    expect(staleStateRef.state.snapshot.students[0]).toMatchObject({
      id: "student_unit"
    });
  });

  it("rejects students reading another student's assignments", async () => {
    const stateRef = { state: stateFile() };

    await expect(
      runStudentAssignmentsReadWorkflow({
        actor: actor({
          id: "student_other",
          organizationUnitId: undefined,
          roles: ["student"]
        }),
        dependencies: dependencies(stateRef),
        studentId: "student_unit"
      })
    ).rejects.toThrow("Students can only read their own assignments.");
  });

  it("rechecks live classroom scope before writing read audit", async () => {
    const stateRef = { state: stateFile() };
    const createAuditLogEntry = vi.fn(
      (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
        action,
        actorId: auditActor.id,
        actorName: "Teacher Unit",
        actorRoles: auditActor.roles,
        createdAt: "2026-06-15T12:00:00.000Z",
        entityId,
        entityType,
        id: "audit_student_assignments_read",
        metadata,
        tenantId: auditActor.tenantId
      })
    );
    const workflowDependencies = dependencies(stateRef, {
      createAuditLogEntry,
      updateState: async (mutator) => {
        stateRef.state = {
          ...stateRef.state,
          snapshot: {
            ...stateRef.state.snapshot,
            classrooms: [
              classroom({
                teacherId: "teacher_other"
              })
            ]
          }
        };
        stateRef.state = mutator(stateRef.state);
        return stateRef.state;
      }
    });

    await expect(
      runStudentAssignmentsReadWorkflow({
        actor: actor({
          organizationUnitId: undefined
        }),
        dependencies: workflowDependencies,
        studentId: "student_unit"
      })
    ).rejects.toThrow("Actor cannot read assignments outside their classroom or organization scope.");
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });
});
