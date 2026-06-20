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
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  validateCreateClassroomInput,
  validateTenantAdminActor
} from "./enterpriseTenantAdminValidation";

export interface ClassroomGroupMutationActor {
  id: string;
  name: string;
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
  persistClassroomGroupCreationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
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

function shouldUsePostgresAuthoritativeClassroomGroupPersistence(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertClassroomGroupPersistenceAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  persistClassroomGroupCreationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeClassroomGroupPersistence()) {
    return false;
  }

  if (!input.baseSnapshot || !input.persistClassroomGroupCreationToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative classroom group creation requires a PostgreSQL-backed base snapshot and persistence dependency."
    );
  }

  return true;
}

function validateClassroomGroupMutationActor<Actor extends ClassroomGroupMutationActor>(
  actor: Actor
): Actor {
  const validatedActor = validateTenantAdminActor(
    actor,
    "Enterprise classroom group actor is invalid"
  );

  return {
    ...actor,
    id: validatedActor.id,
    name: validatedActor.name,
    tenantId: validatedActor.tenantId
  };
}

function assertClassroomGroupSnapshotTenantScoped(input: {
  actor: ClassroomGroupMutationActor;
  label: string;
  snapshot: EnterpriseSnapshot;
}): void {
  if (input.snapshot.tenant.id !== input.actor.tenantId) {
    throw new EnterpriseRepositoryError(
      403,
      `${input.label} is not scoped to the acting tenant.`
    );
  }
}

function assertClassroomGroupRecordTenantScoped(input: {
  actor: ClassroomGroupMutationActor;
  classroom: ClassroomGroup;
  label: string;
  tenantId: string;
}): void {
  if ((input.classroom.tenantId ?? input.tenantId) !== input.actor.tenantId) {
    throw new EnterpriseRepositoryError(
      403,
      `${input.label} is not scoped to the acting tenant.`
    );
  }
}

export async function runClassroomGroupCreationWorkflow<
  Actor extends ClassroomGroupMutationActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: ClassroomGroupCreationWorkflowDependencies<Actor>;
  request: CreateClassroomInput;
}): Promise<EnterpriseSnapshot> {
  const request = validateCreateClassroomInput(input.request);
  const actor = validateClassroomGroupMutationActor(input.actor);
  const usePostgresAuthoritativePersistence = assertClassroomGroupPersistenceAuthority({
    baseSnapshot: input.baseSnapshot,
    persistClassroomGroupCreationToPostgres:
      input.dependencies.persistClassroomGroupCreationToPostgres
  });

  if (input.baseSnapshot) {
    assertClassroomGroupSnapshotTenantScoped({
      actor,
      label: "Classroom group base snapshot",
      snapshot: input.baseSnapshot
    });
  }

  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;

  assertClassroomGroupSnapshotTenantScoped({
    actor,
    label: "Classroom group baseline snapshot",
    snapshot: baselineSnapshot
  });

  const teacher = findTeacherSeatOrThrow(baselineSnapshot, request.teacherId);

  input.dependencies.assertTenantScoped(
    actor,
    teacher.tenantId ?? baselineSnapshot.tenant.id
  );
  input.dependencies.resolveOrganizationUnitId(
    baselineSnapshot,
    request.organizationUnitId || teacher.organizationUnitId
  );

  if (usePostgresAuthoritativePersistence) {
    const organizationUnitId = input.dependencies.resolveOrganizationUnitId(
      baselineSnapshot,
      request.organizationUnitId || teacher.organizationUnitId
    );
    const classroom = buildClassroomGroup({
      id: input.dependencies.classroomGroupIdFactory?.() ?? defaultClassroomGroupId(),
      organizationUnitId,
      request,
      tenantId: actor.tenantId
    });
    const auditLog = [
      input.dependencies.createAuditLogEntry(
        actor,
        "classroom.created",
        "classroom",
        classroom.id,
        classroomCreatedAuditMetadata({
          classroom,
          organizationUnitId
        })
      )
    ];
    const persistedSnapshot =
      await input.dependencies.persistClassroomGroupCreationToPostgres!({
        auditLog,
        snapshot: {
          ...baselineSnapshot,
          classrooms: [classroom, ...baselineSnapshot.classrooms]
        }
      });
    const persistedClassroom = persistedSnapshot.classrooms.find(
      (item) => item.id === classroom.id
    );

    if (!persistedClassroom) {
      throw new EnterpriseRepositoryError(500, "Classroom group was not persisted.");
    }

    input.dependencies.assertTenantScoped(
      actor,
      persistedClassroom.tenantId ?? persistedSnapshot.tenant.id
    );
    assertClassroomGroupSnapshotTenantScoped({
      actor,
      label: "Persisted classroom group snapshot",
      snapshot: persistedSnapshot
    });
    assertClassroomGroupRecordTenantScoped({
      actor,
      classroom: persistedClassroom,
      label: "Persisted classroom group",
      tenantId: persistedSnapshot.tenant.id
    });

    return persistedSnapshot;
  }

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

    assertClassroomGroupSnapshotTenantScoped({
      actor,
      label: "Classroom group live snapshot",
      snapshot: liveSnapshot
    });

    const liveTeacher = findTeacherSeatOrThrow(
      liveSnapshot,
      request.teacherId
    );

    input.dependencies.assertTenantScoped(
      actor,
      liveTeacher.tenantId ?? liveSnapshot.tenant.id
    );

    const liveOrganizationUnitId = input.dependencies.resolveOrganizationUnitId(
      liveSnapshot,
      request.organizationUnitId || liveTeacher.organizationUnitId
    );
    const classroom = buildClassroomGroup({
      id: input.dependencies.classroomGroupIdFactory?.() ?? defaultClassroomGroupId(),
      organizationUnitId: liveOrganizationUnitId,
      request,
      tenantId: actor.tenantId
    });

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        classrooms: [classroom, ...liveSnapshot.classrooms]
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          actor,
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
