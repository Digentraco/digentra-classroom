import { randomUUID } from "crypto";
import type {
  AuditAction,
  AuditLogEntry,
  CreateTeacherSeatInput,
  EnterpriseSnapshot,
  TeacherSeat
} from "../../src/features/enterprise/types";
import { staffSeatCapacityViolation } from "./enterpriseCapacityLimits";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import { computePlanUsage } from "./enterprisePlanUsage";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import { normalizeStaffRoles } from "./enterpriseStaffRoleNormalization";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  validateCreateTeacherSeatInput,
  validateTenantAdminActor
} from "./enterpriseTenantAdminValidation";

export interface TeacherSeatMutationActor {
  id: string;
  name: string;
  tenantId: string;
}

export interface TeacherSeatInvitationWorkflowDependencies<
  Actor extends TeacherSeatMutationActor
> {
  assertStaffSeatCapacity: (
    snapshot: EnterpriseSnapshot,
    actor: Actor,
    projectedAdditionalSeats: number,
    organizationUnitId?: string
  ) => Promise<void>;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  loadState: () => Promise<EnterpriseStateFile>;
  persistTeacherSeatInvitationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  resolveOrganizationUnitId: (
    snapshot: EnterpriseSnapshot,
    organizationUnitId?: string
  ) => string | undefined;
  teacherSeatIdFactory?: () => string;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

function defaultTeacherSeatId(): string {
  return `teacher_${Date.now()}_${randomUUID().slice(0, 8)}`;
}

function normalizedTeacherEmail(email: string): string {
  return email.trim().toLowerCase();
}

function findTeacherSeatByEmail(
  snapshot: EnterpriseSnapshot,
  email: string
): TeacherSeat | undefined {
  const normalizedEmail = normalizedTeacherEmail(email);

  return snapshot.teachers.find(
    (teacher) => teacher.email.toLowerCase() === normalizedEmail
  );
}

function assertTeacherEmailAvailable(
  snapshot: EnterpriseSnapshot,
  email: string
): void {
  if (findTeacherSeatByEmail(snapshot, email)) {
    throw new EnterpriseRepositoryError(409, "A teacher seat with this email already exists.");
  }
}

function assertLiveTeacherSeatCapacity(input: {
  organizationUnitId?: string;
  snapshot: EnterpriseSnapshot;
}): void {
  const usage = computePlanUsage(input.snapshot);
  const violation = staffSeatCapacityViolation({
    tenantName: input.snapshot.tenant.name,
    usage,
    projectedAdditionalSeats: 1,
    organizationUnitId: input.organizationUnitId
  });

  if (violation) {
    throw new EnterpriseRepositoryError(409, violation.message);
  }
}

export function buildTeacherSeatInvitation(input: {
  id: string;
  organizationUnitId?: string;
  request: CreateTeacherSeatInput;
  tenantId: string;
}): TeacherSeat {
  return {
    id: input.id,
    tenantId: input.tenantId,
    name: input.request.name.trim(),
    email: normalizedTeacherEmail(input.request.email),
    organizationUnitId: input.organizationUnitId,
    roles: normalizeStaffRoles(input.request.roles, false),
    status: "invited",
    resourcesCreated: 0,
    lastActiveAt: new Date().toISOString()
  };
}

export function teacherInvitedAuditMetadata(input: {
  organizationUnitId?: string;
  request: CreateTeacherSeatInput;
  teacher: TeacherSeat;
}): Record<string, null | string> {
  return {
    email: input.teacher.email,
    organizationUnitId: input.organizationUnitId || null,
    roles: input.request.roles.join(",")
  };
}

function shouldUsePostgresAuthoritativeTeacherSeatPersistence(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertTeacherSeatPersistenceAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  persistTeacherSeatInvitationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeTeacherSeatPersistence()) {
    return false;
  }

  if (!input.baseSnapshot || !input.persistTeacherSeatInvitationToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative teacher seat invitation requires a PostgreSQL-backed base snapshot and persistence dependency."
    );
  }

  return true;
}

function validateTeacherSeatMutationActor<Actor extends TeacherSeatMutationActor>(
  actor: Actor
): Actor {
  const validatedActor = validateTenantAdminActor(
    actor,
    "Enterprise teacher seat actor is invalid"
  );

  return {
    ...actor,
    id: validatedActor.id,
    name: validatedActor.name,
    tenantId: validatedActor.tenantId
  };
}

function assertTeacherSeatSnapshotTenantScoped(input: {
  actor: TeacherSeatMutationActor;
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

function assertTeacherSeatRecordTenantScoped(input: {
  actor: TeacherSeatMutationActor;
  label: string;
  teacher: TeacherSeat;
  tenantId: string;
}): void {
  if ((input.teacher.tenantId ?? input.tenantId) !== input.actor.tenantId) {
    throw new EnterpriseRepositoryError(
      403,
      `${input.label} is not scoped to the acting tenant.`
    );
  }
}

export async function runTeacherSeatInvitationWorkflow<
  Actor extends TeacherSeatMutationActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: TeacherSeatInvitationWorkflowDependencies<Actor>;
  request: CreateTeacherSeatInput;
}): Promise<EnterpriseSnapshot> {
  const request = validateCreateTeacherSeatInput(input.request);
  const actor = validateTeacherSeatMutationActor(input.actor);
  const usePostgresAuthoritativePersistence = assertTeacherSeatPersistenceAuthority({
    baseSnapshot: input.baseSnapshot,
    persistTeacherSeatInvitationToPostgres:
      input.dependencies.persistTeacherSeatInvitationToPostgres
  });

  if (input.baseSnapshot) {
    assertTeacherSeatSnapshotTenantScoped({
      actor,
      label: "Teacher seat base snapshot",
      snapshot: input.baseSnapshot
    });
  }

  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;

  assertTeacherSeatSnapshotTenantScoped({
    actor,
    label: "Teacher seat baseline snapshot",
    snapshot: baselineSnapshot
  });

  assertTeacherEmailAvailable(baselineSnapshot, request.email);

  const organizationUnitId = input.dependencies.resolveOrganizationUnitId(
    baselineSnapshot,
    request.organizationUnitId
  );

  await input.dependencies.assertStaffSeatCapacity(
    baselineSnapshot,
    actor,
    1,
    organizationUnitId
  );

  if (usePostgresAuthoritativePersistence) {
    assertLiveTeacherSeatCapacity({
      organizationUnitId,
      snapshot: baselineSnapshot
    });
    const teacher = buildTeacherSeatInvitation({
      id: input.dependencies.teacherSeatIdFactory?.() ?? defaultTeacherSeatId(),
      organizationUnitId,
      request,
      tenantId: actor.tenantId
    });
    const auditLog = [
      input.dependencies.createAuditLogEntry(
        actor,
        "teacher.invited",
        "teacher",
        teacher.id,
        teacherInvitedAuditMetadata({
          request,
          organizationUnitId,
          teacher
        })
      )
    ];
    const persistedSnapshot =
      await input.dependencies.persistTeacherSeatInvitationToPostgres!({
        auditLog,
        snapshot: {
          ...baselineSnapshot,
          teachers: [teacher, ...baselineSnapshot.teachers]
        }
      });
    const persistedTeacher = persistedSnapshot.teachers.find(
      (item) => item.id === teacher.id
    );

    if (!persistedTeacher) {
      throw new EnterpriseRepositoryError(500, "Teacher seat invitation was not persisted.");
    }

    assertTeacherSeatSnapshotTenantScoped({
      actor,
      label: "Persisted teacher seat snapshot",
      snapshot: persistedSnapshot
    });
    assertTeacherSeatRecordTenantScoped({
      actor,
      label: "Persisted teacher seat invitation",
      teacher: persistedTeacher,
      tenantId: persistedSnapshot.tenant.id
    });

    return persistedSnapshot;
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          invitations: input.baseSnapshot.invitations,
          organizationUnits: input.baseSnapshot.organizationUnits,
          students: input.baseSnapshot.students,
          teachers: input.baseSnapshot.teachers,
          tenant: input.baseSnapshot.tenant,
          user: input.baseSnapshot.user
        }
      : stateToUpdate.snapshot;

    assertTeacherSeatSnapshotTenantScoped({
      actor,
      label: "Teacher seat live snapshot",
      snapshot: liveSnapshot
    });

    assertTeacherEmailAvailable(liveSnapshot, request.email);

    const liveOrganizationUnitId = input.dependencies.resolveOrganizationUnitId(
      liveSnapshot,
      request.organizationUnitId
    );

    assertLiveTeacherSeatCapacity({
      organizationUnitId: liveOrganizationUnitId,
      snapshot: liveSnapshot
    });

    const teacher = buildTeacherSeatInvitation({
      id: input.dependencies.teacherSeatIdFactory?.() ?? defaultTeacherSeatId(),
      organizationUnitId: liveOrganizationUnitId,
      request,
      tenantId: actor.tenantId
    });

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        teachers: [teacher, ...liveSnapshot.teachers]
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          actor,
          "teacher.invited",
          "teacher",
          teacher.id,
          teacherInvitedAuditMetadata({
            request,
            organizationUnitId: liveOrganizationUnitId,
            teacher
          })
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}
