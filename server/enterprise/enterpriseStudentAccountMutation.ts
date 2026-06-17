import { randomUUID } from "crypto";
import type {
  AuditAction,
  AuditLogEntry,
  ClassroomGroup,
  CreateStudentInput,
  EnterpriseSnapshot,
  StudentAccount
} from "../../src/features/enterprise/types";
import { studentCapacityViolation } from "./enterpriseCapacityLimits";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import { computePlanUsage } from "./enterprisePlanUsage";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

export interface StudentAccountMutationActor {
  id: string;
  tenantId: string;
}

export interface StudentAccountCreationWorkflowDependencies<
  Actor extends StudentAccountMutationActor
> {
  assertStudentCapacity: (
    snapshot: EnterpriseSnapshot,
    actor: Actor,
    projectedAdditionalStudents: number,
    organizationUnitId?: string
  ) => Promise<void>;
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  loadState: () => Promise<EnterpriseStateFile>;
  resolveOrganizationUnitId: (
    snapshot: EnterpriseSnapshot,
    organizationUnitId?: string
  ) => string | undefined;
  studentIdFactory?: () => string;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

function defaultStudentAccountId(): string {
  return `student_${Date.now()}_${randomUUID().slice(0, 8)}`;
}

function findClassroomOrThrow(
  snapshot: EnterpriseSnapshot,
  classroomId: string
): ClassroomGroup {
  const classroom = snapshot.classrooms.find((item) => item.id === classroomId);

  if (!classroom) {
    throw new EnterpriseRepositoryError(404, "Classroom group was not found.");
  }

  return classroom;
}

export function buildStudentAccount(input: {
  id: string;
  request: CreateStudentInput;
  organizationUnitId?: string;
  snapshot: EnterpriseSnapshot;
  tenantId: string;
}): StudentAccount {
  return {
    id: input.id,
    tenantId: input.tenantId,
    name: input.request.name.trim(),
    gradeLevel: input.request.gradeLevel,
    classroomId: input.request.classroomId,
    organizationUnitId: input.organizationUnitId,
    status: "active",
    activeAssignments: input.snapshot.assignments.filter(
      (assignment) => assignment.classroomId === input.request.classroomId
    ).length
  };
}

function assertLiveStudentCapacity(input: {
  organizationUnitId?: string;
  snapshot: EnterpriseSnapshot;
}): void {
  const usage = computePlanUsage(input.snapshot);
  const violation = studentCapacityViolation({
    tenantName: input.snapshot.tenant.name,
    usage,
    projectedAdditionalStudents: 1,
    organizationUnitId: input.organizationUnitId
  });

  if (violation) {
    throw new EnterpriseRepositoryError(409, violation.message);
  }
}

export function studentCreatedAuditMetadata(input: {
  request: CreateStudentInput;
  organizationUnitId?: string;
}): Record<string, null | string> {
  return {
    classroomId: input.request.classroomId,
    gradeLevel: input.request.gradeLevel,
    organizationUnitId: input.organizationUnitId || null
  };
}

export async function runStudentAccountCreationWorkflow<
  Actor extends StudentAccountMutationActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: StudentAccountCreationWorkflowDependencies<Actor>;
  request: CreateStudentInput;
}): Promise<EnterpriseSnapshot> {
  const currentState = await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState.snapshot;
  const classroom = findClassroomOrThrow(baselineSnapshot, input.request.classroomId);

  input.dependencies.assertTenantScoped(input.actor, classroom.tenantId);
  const organizationUnitId = input.dependencies.resolveOrganizationUnitId(
    baselineSnapshot,
    input.request.organizationUnitId || classroom.organizationUnitId
  );

  await input.dependencies.assertStudentCapacity(
    baselineSnapshot,
    input.actor,
    1,
    organizationUnitId
  );

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          assignments: input.baseSnapshot.assignments,
          classrooms: input.baseSnapshot.classrooms,
          organizationUnits: input.baseSnapshot.organizationUnits,
          students: input.baseSnapshot.students,
          tenant: input.baseSnapshot.tenant
        }
      : stateToUpdate.snapshot;
    const liveClassroom = findClassroomOrThrow(
      liveSnapshot,
      input.request.classroomId
    );

    input.dependencies.assertTenantScoped(input.actor, liveClassroom.tenantId);
    const liveOrganizationUnitId = input.dependencies.resolveOrganizationUnitId(
      liveSnapshot,
      input.request.organizationUnitId || liveClassroom.organizationUnitId
    );
    assertLiveStudentCapacity({
      organizationUnitId: liveOrganizationUnitId,
      snapshot: liveSnapshot
    });

    const student = buildStudentAccount({
      id: input.dependencies.studentIdFactory?.() ?? defaultStudentAccountId(),
      request: input.request,
      organizationUnitId: liveOrganizationUnitId,
      snapshot: liveSnapshot,
      tenantId: input.actor.tenantId
    });

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        students: [student, ...liveSnapshot.students],
        classrooms: liveSnapshot.classrooms.map((item) =>
          item.id === input.request.classroomId
            ? { ...item, studentCount: item.studentCount + 1 }
            : item
        )
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "student.created",
          "student",
          student.id,
          studentCreatedAuditMetadata({
            request: input.request,
            organizationUnitId: liveOrganizationUnitId
          })
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}
