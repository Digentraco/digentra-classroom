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
import { normalizeStaffRoles } from "./enterpriseStaffRoleNormalization";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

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

export async function runTeacherSeatInvitationWorkflow<
  Actor extends TeacherSeatMutationActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: TeacherSeatInvitationWorkflowDependencies<Actor>;
  request: CreateTeacherSeatInput;
}): Promise<EnterpriseSnapshot> {
  const currentState = await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState.snapshot;
  assertTeacherEmailAvailable(baselineSnapshot, input.request.email);

  const organizationUnitId = input.dependencies.resolveOrganizationUnitId(
    baselineSnapshot,
    input.request.organizationUnitId
  );

  await input.dependencies.assertStaffSeatCapacity(
    baselineSnapshot,
    input.actor,
    1,
    organizationUnitId
  );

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

    assertTeacherEmailAvailable(liveSnapshot, input.request.email);

    const liveOrganizationUnitId = input.dependencies.resolveOrganizationUnitId(
      liveSnapshot,
      input.request.organizationUnitId
    );

    assertLiveTeacherSeatCapacity({
      organizationUnitId: liveOrganizationUnitId,
      snapshot: liveSnapshot
    });

    const teacher = buildTeacherSeatInvitation({
      id: input.dependencies.teacherSeatIdFactory?.() ?? defaultTeacherSeatId(),
      organizationUnitId: liveOrganizationUnitId,
      request: input.request,
      tenantId: input.actor.tenantId
    });

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        teachers: [teacher, ...liveSnapshot.teachers]
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "teacher.invited",
          "teacher",
          teacher.id,
          teacherInvitedAuditMetadata({
            request: input.request,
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
