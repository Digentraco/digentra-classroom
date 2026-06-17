import { randomUUID } from "crypto";
import type {
  AuditAction,
  AuditLogEntry,
  ClassroomGroup,
  CreateClassroomInput,
  EnterpriseSnapshot,
  TeacherSeat
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

export interface ClassroomGroupMutationActor {
  id: string;
  tenantId: string;
}

export interface ClassroomGroupCreationWorkflowDependencies<
  Actor extends ClassroomGroupMutationActor
> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  classroomGroupIdFactory?: () => string;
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
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

function defaultClassroomGroupId(): string {
  return `class_${Date.now()}_${randomUUID().slice(0, 8)}`;
}

function findTeacherSeatOrThrow(
  snapshot: EnterpriseSnapshot,
  teacherId: string
): TeacherSeat {
  const teacher = snapshot.teachers.find((item) => item.id === teacherId);

  if (!teacher) {
    throw new EnterpriseRepositoryError(404, "Teacher seat was not found.");
  }

  return teacher;
}

export function buildClassroomGroup(input: {
  id: string;
  organizationUnitId?: string;
  request: CreateClassroomInput;
  tenantId: string;
}): ClassroomGroup {
  return {
    id: input.id,
    tenantId: input.tenantId,
    name: input.request.name.trim(),
    gradeLevel: input.request.gradeLevel,
    organizationUnitId: input.organizationUnitId,
    teacherId: input.request.teacherId,
    studentCount: input.request.studentCount ?? 0,
    subjectFocus: input.request.subjectFocus
  };
}

export function classroomCreatedAuditMetadata(input: {
  classroom: ClassroomGroup;
  organizationUnitId?: string;
}): Record<string, null | string> {
  return {
    teacherId: input.classroom.teacherId,
    gradeLevel: input.classroom.gradeLevel,
    organizationUnitId: input.organizationUnitId || null
  };
}

export async function runClassroomGroupCreationWorkflow<
  Actor extends ClassroomGroupMutationActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: ClassroomGroupCreationWorkflowDependencies<Actor>;
  request: CreateClassroomInput;
}): Promise<EnterpriseSnapshot> {
  const currentState = await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState.snapshot;
  const teacher = findTeacherSeatOrThrow(baselineSnapshot, input.request.teacherId);

  input.dependencies.assertTenantScoped(input.actor, teacher.tenantId);
  input.dependencies.resolveOrganizationUnitId(
    baselineSnapshot,
    input.request.organizationUnitId || teacher.organizationUnitId
  );

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          classrooms: input.baseSnapshot.classrooms,
          organizationUnits: input.baseSnapshot.organizationUnits,
          teachers: input.baseSnapshot.teachers,
          tenant: input.baseSnapshot.tenant
        }
      : stateToUpdate.snapshot;
    const liveTeacher = findTeacherSeatOrThrow(
      liveSnapshot,
      input.request.teacherId
    );

    input.dependencies.assertTenantScoped(input.actor, liveTeacher.tenantId);

    const liveOrganizationUnitId = input.dependencies.resolveOrganizationUnitId(
      liveSnapshot,
      input.request.organizationUnitId || liveTeacher.organizationUnitId
    );
    const classroom = buildClassroomGroup({
      id: input.dependencies.classroomGroupIdFactory?.() ?? defaultClassroomGroupId(),
      organizationUnitId: liveOrganizationUnitId,
      request: input.request,
      tenantId: input.actor.tenantId
    });

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        classrooms: [classroom, ...liveSnapshot.classrooms]
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "classroom.created",
          "classroom",
          classroom.id,
          classroomCreatedAuditMetadata({
            classroom,
            organizationUnitId: liveOrganizationUnitId
          })
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}
