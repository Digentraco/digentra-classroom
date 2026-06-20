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
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import { validateCreateStudentInput } from "./enterpriseTenantAdminValidation";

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
  persistStudentAccountCreationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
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

function shouldUsePostgresAuthoritativeStudentAccountPersistence(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertStudentAccountPersistenceAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  persistStudentAccountCreationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeStudentAccountPersistence()) {
    return false;
  }

  if (!input.baseSnapshot || !input.persistStudentAccountCreationToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative student account creation requires a PostgreSQL-backed base snapshot and persistence dependency."
    );
  }

  return true;
}

export async function runStudentAccountCreationWorkflow<
  Actor extends StudentAccountMutationActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: StudentAccountCreationWorkflowDependencies<Actor>;
  request: CreateStudentInput;
}): Promise<EnterpriseSnapshot> {
  const request = validateCreateStudentInput(input.request);
  const usePostgresAuthoritativePersistence = assertStudentAccountPersistenceAuthority({
    baseSnapshot: input.baseSnapshot,
    persistStudentAccountCreationToPostgres:
      input.dependencies.persistStudentAccountCreationToPostgres
  });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  const classroom = findClassroomOrThrow(baselineSnapshot, request.classroomId);

  input.dependencies.assertTenantScoped(
    input.actor,
    classroom.tenantId ?? baselineSnapshot.tenant.id
  );
  const organizationUnitId = input.dependencies.resolveOrganizationUnitId(
    baselineSnapshot,
    request.organizationUnitId || classroom.organizationUnitId
  );

  await input.dependencies.assertStudentCapacity(
    baselineSnapshot,
    input.actor,
    1,
    organizationUnitId
  );

  if (usePostgresAuthoritativePersistence) {
    assertLiveStudentCapacity({
      organizationUnitId,
      snapshot: baselineSnapshot
    });
    const student = buildStudentAccount({
      id: input.dependencies.studentIdFactory?.() ?? defaultStudentAccountId(),
      request,
      organizationUnitId,
      snapshot: baselineSnapshot,
      tenantId: input.actor.tenantId
    });
    const auditLog = [
      input.dependencies.createAuditLogEntry(
        input.actor,
        "student.created",
        "student",
        student.id,
        studentCreatedAuditMetadata({
          request,
          organizationUnitId
        })
      )
    ];
    const persistedSnapshot =
      await input.dependencies.persistStudentAccountCreationToPostgres!({
        auditLog,
        snapshot: {
          ...baselineSnapshot,
          students: [student, ...baselineSnapshot.students],
          classrooms: baselineSnapshot.classrooms.map((item) =>
            item.id === request.classroomId
              ? { ...item, studentCount: item.studentCount + 1 }
              : item
          )
        }
      });
    const persistedStudent = persistedSnapshot.students.find(
      (item) => item.id === student.id
    );

    if (!persistedStudent) {
      throw new EnterpriseRepositoryError(500, "Student account was not persisted.");
    }

    input.dependencies.assertTenantScoped(
      input.actor,
      persistedStudent.tenantId ?? persistedSnapshot.tenant.id
    );

    return persistedSnapshot;
  }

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
      request.classroomId
    );

    input.dependencies.assertTenantScoped(
      input.actor,
      liveClassroom.tenantId ?? liveSnapshot.tenant.id
    );
    const liveOrganizationUnitId = input.dependencies.resolveOrganizationUnitId(
      liveSnapshot,
      request.organizationUnitId || liveClassroom.organizationUnitId
    );
    assertLiveStudentCapacity({
      organizationUnitId: liveOrganizationUnitId,
      snapshot: liveSnapshot
    });

    const student = buildStudentAccount({
      id: input.dependencies.studentIdFactory?.() ?? defaultStudentAccountId(),
      request,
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
          item.id === request.classroomId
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
            request,
            organizationUnitId: liveOrganizationUnitId
          })
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}
