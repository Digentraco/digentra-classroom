import { randomUUID } from "crypto";
import type {
  AdminNotification,
  AuditAction,
  AuditLogEntry,
  DeprovisionEnterpriseUserInput,
  DeprovisionEnterpriseUserResult,
  EnterpriseSnapshot,
  StudentAccount,
  TeacherSeat
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import { validateDeprovisionEnterpriseUserInput } from "./enterpriseIdentityAccessValidation";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

interface DeprovisionActor {
  id: string;
  name: string;
  tenantId: string;
}

type DeprovisionTarget =
  | {
      teacher: TeacherSeat;
      userId: string;
      userType: "teacher";
    }
  | {
      student: StudentAccount;
      userId: string;
      userType: "student";
    };

export interface EnterpriseUserDeprovisioningPreparation {
  affectedAssignmentIds: string[];
  notification: AdminNotification;
  reason: string;
  revokedSessionIds: string[];
  target: DeprovisionTarget;
  targetTenantId?: string;
  now: string;
}

export interface EnterpriseUserDeprovisioningWorkflowDependencies<
  Actor extends DeprovisionActor
> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  loadState: () => Promise<EnterpriseStateFile>;
  now?: () => string;
  persistEnterpriseUserDeprovisioningToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

function shouldUsePostgresAuthoritativeDeprovisioningPersistence(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertEnterpriseUserDeprovisioningPersistenceAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  persistEnterpriseUserDeprovisioningToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeDeprovisioningPersistence()) {
    return false;
  }

  if (!input.baseSnapshot) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative user deprovisioning requires a PostgreSQL-backed base snapshot."
    );
  }

  if (!input.persistEnterpriseUserDeprovisioningToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative user deprovisioning persistence is required before deprovisioning enterprise users in production."
    );
  }

  return true;
}

function assertEnterpriseUserDeprovisioningSnapshotTenantScoped<Actor extends DeprovisionActor>(
  actor: Actor,
  snapshot: EnterpriseSnapshot
): void {
  if (snapshot.tenant.id !== actor.tenantId) {
    throw new EnterpriseRepositoryError(
      403,
      "User deprovisioning snapshot is not scoped to the actor tenant."
    );
  }
}

export function prepareEnterpriseUserDeprovisioning(input: {
  actor: DeprovisionActor;
  mutation: DeprovisionEnterpriseUserInput;
  now?: string;
  snapshot: EnterpriseSnapshot;
}): EnterpriseUserDeprovisioningPreparation {
  const reason = input.mutation.reason.trim();

  if (!reason) {
    throw new EnterpriseRepositoryError(400, "Deprovision reason is required.");
  }

  if (input.mutation.userId === input.snapshot.user.id || input.mutation.userId === input.actor.id) {
    throw new EnterpriseRepositoryError(409, "Admins cannot deprovision themselves.");
  }

  const now = input.now ?? new Date().toISOString();
  const activeSessions = input.snapshot.sessions.filter(
    (session) => session.userId === input.mutation.userId && session.status === "active"
  );
  const revokedSessionIds = activeSessions.map((session) => session.id);

  if (input.mutation.userType === "teacher") {
    const teacher = input.snapshot.teachers.find((item) => item.id === input.mutation.userId);

    if (!teacher) {
      throw new EnterpriseRepositoryError(404, "Teacher seat was not found.");
    }

    if (teacher.status === "deprovisioned") {
      throw new EnterpriseRepositoryError(409, "Teacher seat is already deprovisioned.");
    }

    const classroomIds = input.snapshot.classrooms
      .filter((classroom) => classroom.teacherId === teacher.id)
      .map((classroom) => classroom.id);
    const affectedAssignmentIds = input.snapshot.assignments
      .filter((assignment) => classroomIds.includes(assignment.classroomId) && assignment.status !== "closed")
      .map((assignment) => assignment.id);
    const notification = deprovisionNotification({
      actor: input.actor,
      affectedAssignmentIds,
      entityId: teacher.id,
      entityType: "teacher",
      message: `${teacher.name} was deprovisioned. ${revokedSessionIds.length} active session(s) were revoked; ${affectedAssignmentIds.length} open assignment(s) may need ownership review.`,
      now,
      revokedSessionIds,
      severity: affectedAssignmentIds.length ? "warning" : "info",
      title: "Teacher deprovisioned"
    });

    return {
      affectedAssignmentIds,
      notification,
      now,
      reason,
      revokedSessionIds,
      target: {
        teacher,
        userId: teacher.id,
        userType: "teacher"
      },
      targetTenantId: teacher.tenantId
    };
  }

  const student = input.snapshot.students.find((item) => item.id === input.mutation.userId);

  if (!student) {
    throw new EnterpriseRepositoryError(404, "Student account was not found.");
  }

  if (student.status === "deprovisioned") {
    throw new EnterpriseRepositoryError(409, "Student account is already deprovisioned.");
  }

  const affectedAssignmentIds = input.snapshot.assignments
    .filter(
      (assignment) =>
        assignment.classroomId === student.classroomId &&
        assignment.studentVisible &&
        assignment.status !== "closed"
    )
    .map((assignment) => assignment.id);
  const notification = deprovisionNotification({
    actor: input.actor,
    affectedAssignmentIds,
    entityId: student.id,
    entityType: "student",
    message: `${student.name} was deprovisioned. ${revokedSessionIds.length} active session(s) were revoked and student assignment access is now blocked.`,
    now,
    revokedSessionIds,
    severity: "info",
    title: "Student deprovisioned"
  });

  return {
    affectedAssignmentIds,
    notification,
    now,
    reason,
    revokedSessionIds,
    target: {
      student,
      userId: student.id,
      userType: "student"
    },
    targetTenantId: student.tenantId
  };
}

export function applyEnterpriseUserDeprovisioning(
  snapshot: EnterpriseSnapshot,
  preparation: EnterpriseUserDeprovisioningPreparation,
  actor: DeprovisionActor
): EnterpriseSnapshot {
  if (preparation.target.userType === "teacher") {
    const target = preparation.target;

    return {
      ...snapshot,
      teachers: snapshot.teachers.map((item) =>
        item.id === target.teacher.id
          ? {
              ...item,
              status: "deprovisioned",
              deprovisionedAt: preparation.now,
              deprovisionedByName: actor.name,
              deprovisionReason: preparation.reason
            }
          : item
      ),
      sessions: revokeActiveSessions(snapshot, target.teacher.id, preparation.now),
      adminNotifications: [preparation.notification, ...snapshot.adminNotifications]
    };
  }
  const target = preparation.target;

  return {
    ...snapshot,
    students: snapshot.students.map((item) =>
      item.id === target.student.id
        ? {
            ...item,
            status: "deprovisioned",
            deprovisionedAt: preparation.now,
            deprovisionedByName: actor.name,
            deprovisionReason: preparation.reason,
            activeAssignments: 0
          }
        : item
    ),
    classrooms: snapshot.classrooms.map((classroom) =>
      classroom.id === target.student.classroomId
        ? {
            ...classroom,
            studentCount: Math.max(0, classroom.studentCount - 1)
          }
        : classroom
    ),
    sessions: revokeActiveSessions(snapshot, target.student.id, preparation.now),
    adminNotifications: [preparation.notification, ...snapshot.adminNotifications]
  };
}

export function deprovisionedAuditMetadata(
  preparation: EnterpriseUserDeprovisioningPreparation
): Record<string, number | string> {
  return {
    reason: preparation.reason,
    ...(preparation.target.userType === "student"
      ? { classroomId: preparation.target.student.classroomId }
      : {}),
    revokedSessionCount: preparation.revokedSessionIds.length,
    affectedAssignmentCount: preparation.affectedAssignmentIds.length,
    notificationId: preparation.notification.id
  };
}

export function sessionRevokedByDeprovisioningAuditMetadata(input: {
  session: EnterpriseSnapshot["sessions"][number];
  userId: string;
}): Record<string, string> {
  return {
    userId: input.userId,
    deviceName: input.session.deviceName,
    source: "deprovisioning"
  };
}

function buildEnterpriseUserDeprovisioningAuditEntries<Actor extends DeprovisionActor>(
  input: {
    actor: Actor;
    activeSessions: EnterpriseSnapshot["sessions"];
    createAuditLogEntry: EnterpriseUserDeprovisioningWorkflowDependencies<Actor>["createAuditLogEntry"];
    preparation: EnterpriseUserDeprovisioningPreparation;
  }
): AuditLogEntry[] {
  const auditAction =
    input.preparation.target.userType === "teacher"
      ? "teacher.deprovisioned"
      : "student.deprovisioned";

  return [
    input.createAuditLogEntry(
      input.actor,
      auditAction,
      input.preparation.target.userType,
      input.preparation.target.userId,
      deprovisionedAuditMetadata(input.preparation)
    ),
    ...input.activeSessions.map((session) =>
      input.createAuditLogEntry(
        input.actor,
        "session.revoked",
        "session",
        session.id,
        sessionRevokedByDeprovisioningAuditMetadata({
          session,
          userId: input.preparation.target.userId
        })
      )
    )
  ];
}

export async function runEnterpriseUserDeprovisioningWorkflow<
  Actor extends DeprovisionActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: EnterpriseUserDeprovisioningWorkflowDependencies<Actor>;
  request: DeprovisionEnterpriseUserInput;
}): Promise<DeprovisionEnterpriseUserResult> {
  const request = validateDeprovisionEnterpriseUserInput(input.request);
  const now = input.dependencies.now?.() ?? new Date().toISOString();
  if (input.baseSnapshot) {
    assertEnterpriseUserDeprovisioningSnapshotTenantScoped(
      input.actor,
      input.baseSnapshot
    );
  }
  const usePostgresAuthoritativePersistence =
    assertEnterpriseUserDeprovisioningPersistenceAuthority({
      baseSnapshot: input.baseSnapshot,
      persistEnterpriseUserDeprovisioningToPostgres:
        input.dependencies.persistEnterpriseUserDeprovisioningToPostgres
    });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  assertEnterpriseUserDeprovisioningSnapshotTenantScoped(input.actor, baselineSnapshot);
  const initialPreparation = prepareEnterpriseUserDeprovisioning({
    actor: input.actor,
    mutation: request,
    now,
    snapshot: baselineSnapshot
  });

  input.dependencies.assertTenantScoped(
    input.actor,
    initialPreparation.targetTenantId ?? baselineSnapshot.tenant.id
  );
  if (usePostgresAuthoritativePersistence) {
    const activeSessions = baselineSnapshot.sessions.filter(
      (session) =>
        session.userId === initialPreparation.target.userId && session.status === "active"
    );
    const patchedSnapshot = applyEnterpriseUserDeprovisioning(
      baselineSnapshot,
      initialPreparation,
      input.actor
    );
    assertEnterpriseUserDeprovisioningSnapshotTenantScoped(input.actor, patchedSnapshot);

    const persistedSnapshot =
      await input.dependencies.persistEnterpriseUserDeprovisioningToPostgres!({
        auditLog: buildEnterpriseUserDeprovisioningAuditEntries({
          actor: input.actor,
          activeSessions,
          createAuditLogEntry: input.dependencies.createAuditLogEntry,
          preparation: initialPreparation
        }),
        snapshot: patchedSnapshot
      });
    assertEnterpriseUserDeprovisioningSnapshotTenantScoped(input.actor, persistedSnapshot);

    return {
      snapshot: persistedSnapshot,
      userId: initialPreparation.target.userId,
      userType: initialPreparation.target.userType,
      revokedSessionIds: initialPreparation.revokedSessionIds,
      affectedAssignmentIds: initialPreparation.affectedAssignmentIds,
      notificationId: initialPreparation.notification.id
    };
  }

  let appliedPreparation = initialPreparation;
  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          adminNotifications: input.baseSnapshot.adminNotifications,
          assignments: input.baseSnapshot.assignments,
          classrooms: input.baseSnapshot.classrooms,
          sessions: input.baseSnapshot.sessions,
          students: input.baseSnapshot.students,
          teachers: input.baseSnapshot.teachers,
          tenant: input.baseSnapshot.tenant,
          user: input.baseSnapshot.user
        }
      : stateToUpdate.snapshot;
    assertEnterpriseUserDeprovisioningSnapshotTenantScoped(input.actor, liveSnapshot);
    const livePreparation = prepareEnterpriseUserDeprovisioning({
      actor: input.actor,
      mutation: request,
      now,
      snapshot: liveSnapshot
    });
    const activeSessions = liveSnapshot.sessions.filter(
      (session) =>
        session.userId === livePreparation.target.userId && session.status === "active"
    );

    input.dependencies.assertTenantScoped(
      input.actor,
      livePreparation.targetTenantId ?? liveSnapshot.tenant.id
    );
    appliedPreparation = livePreparation;

    return {
      ...stateToUpdate,
      snapshot: applyEnterpriseUserDeprovisioning(
        liveSnapshot,
        livePreparation,
        input.actor
      ),
      auditLog: [
        ...buildEnterpriseUserDeprovisioningAuditEntries({
          actor: input.actor,
          activeSessions,
          createAuditLogEntry: input.dependencies.createAuditLogEntry,
          preparation: livePreparation
        }),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return {
    snapshot: state.snapshot,
    userId: appliedPreparation.target.userId,
    userType: appliedPreparation.target.userType,
    revokedSessionIds: appliedPreparation.revokedSessionIds,
    affectedAssignmentIds: appliedPreparation.affectedAssignmentIds,
    notificationId: appliedPreparation.notification.id
  };
}

function revokeActiveSessions(
  snapshot: EnterpriseSnapshot,
  userId: string,
  revokedAt: string
): EnterpriseSnapshot["sessions"] {
  return snapshot.sessions.map((session) =>
    session.userId === userId && session.status === "active"
      ? {
          ...session,
          status: "revoked",
          revokedAt
        }
      : session
  );
}

function deprovisionNotification(input: {
  actor: DeprovisionActor;
  affectedAssignmentIds: string[];
  entityId: string;
  entityType: "teacher" | "student";
  message: string;
  now: string;
  revokedSessionIds: string[];
  severity: AdminNotification["severity"];
  title: string;
}): AdminNotification {
  return {
    id: `notification_deprovision_${Date.now()}_${randomUUID().slice(0, 8)}`,
    tenantId: input.actor.tenantId,
    category: "security",
    severity: input.severity,
    status: "unread",
    title: input.title,
    message: input.message,
    entityType: input.entityType,
    entityId: input.entityId,
    createdAt: input.now
  };
}
