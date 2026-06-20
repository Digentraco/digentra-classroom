import type {
  Assignment,
  AuditAction,
  AuditLogEntry,
  EnterpriseRole,
  EnterpriseSnapshot,
  PolicyDecision,
  StudentAccount
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import { validateReadStudentAssignmentsInput } from "./enterpriseLearningValidation";
import type { PolicyContext } from "./enterprisePolicyDecision";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

export interface StudentAssignmentsActor {
  id: string;
  organizationUnitId?: string;
  roles: EnterpriseRole[];
  tenantId: string;
}

export interface StudentAssignmentsWorkflowDependencies<
  Actor extends StudentAssignmentsActor
> {
  applyPolicyDecision: (
    action: "student.access",
    actor: Actor,
    context: PolicyContext
  ) => Promise<PolicyDecision>;
  assertPolicyAllowed: (decision: PolicyDecision, statusCode?: number) => void;
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  isActiveStudentAccount: (student: StudentAccount) => boolean;
  loadState: () => Promise<EnterpriseStateFile>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

function isTenantWideStudentAssignmentActor(actor: StudentAssignmentsActor): boolean {
  return actor.roles.some((role) => ["owner", "school_admin", "curriculum_lead"].includes(role));
}

function assertStudentAssignmentReadScope(input: {
  actor: StudentAssignmentsActor;
  snapshot: EnterpriseSnapshot;
  student: StudentAccount;
}): void {
  const classroom = input.snapshot.classrooms.find(
    (item) => item.id === input.student.classroomId
  );

  if (input.actor.roles.includes("student") && input.actor.id !== input.student.id) {
    throw new EnterpriseRepositoryError(403, "Students can only read their own assignments.");
  }

  if (
    !input.actor.roles.includes("student") &&
    !isTenantWideStudentAssignmentActor(input.actor) &&
    classroom?.teacherId !== input.actor.id &&
    input.actor.organizationUnitId !== input.student.organizationUnitId
  ) {
    throw new EnterpriseRepositoryError(
      403,
      "Actor cannot read assignments outside their classroom or organization scope."
    );
  }
}

function visibleAssignmentsForStudent(
  snapshot: EnterpriseSnapshot,
  student: StudentAccount
): Assignment[] {
  return snapshot.assignments.filter(
    (assignment) => assignment.classroomId === student.classroomId && assignment.studentVisible
  );
}

export async function runStudentAssignmentsReadWorkflow<
  Actor extends StudentAssignmentsActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: StudentAssignmentsWorkflowDependencies<Actor>;
  studentId: string;
}): Promise<Assignment[]> {
  const request = validateReadStudentAssignmentsInput({
    studentId: input.studentId
  });
  const currentState = await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState.snapshot;
  const student = baselineSnapshot.students.find((item) => item.id === request.studentId);

  if (!student) {
    throw new EnterpriseRepositoryError(404, "Student account was not found.");
  }

  input.dependencies.assertTenantScoped(input.actor, student.tenantId);

  if (!input.dependencies.isActiveStudentAccount(student)) {
    throw new EnterpriseRepositoryError(403, "Student account is not active.");
  }

  assertStudentAssignmentReadScope({
    actor: input.actor,
    snapshot: baselineSnapshot,
    student
  });

  const decision = await input.dependencies.applyPolicyDecision("student.access", input.actor, {
    entityType: "student",
    entityId: student.id,
    organizationUnitId: student.organizationUnitId,
    classroomId: student.classroomId
  });
  input.dependencies.assertPolicyAllowed(decision, 403);

  let readableAssignments: Assignment[] | undefined;
  await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          assignments: input.baseSnapshot.assignments,
          classrooms: input.baseSnapshot.classrooms,
          students: input.baseSnapshot.students
        }
      : stateToUpdate.snapshot;
    const liveStudent = liveSnapshot.students.find((item) => item.id === request.studentId);

    if (!liveStudent) {
      throw new EnterpriseRepositoryError(404, "Student account was not found.");
    }

    input.dependencies.assertTenantScoped(input.actor, liveStudent.tenantId);

    if (!input.dependencies.isActiveStudentAccount(liveStudent)) {
      throw new EnterpriseRepositoryError(403, "Student account is not active.");
    }

    assertStudentAssignmentReadScope({
      actor: input.actor,
      snapshot: liveSnapshot,
      student: liveStudent
    });
    readableAssignments = visibleAssignmentsForStudent(liveSnapshot, liveStudent);

    return {
      ...stateToUpdate,
      snapshot: liveSnapshot,
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "student.assignments.read",
          "student",
          request.studentId,
          {
            classroomId: liveStudent.classroomId,
            organizationUnitId: liveStudent.organizationUnitId || null,
            policyDecisionId: decision.id
          }
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  if (!readableAssignments) {
    throw new EnterpriseRepositoryError(500, "Student assignments were not read.");
  }

  return readableAssignments;
}
