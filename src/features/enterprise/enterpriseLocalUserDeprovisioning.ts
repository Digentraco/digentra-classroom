import { EnterpriseApiError } from "./enterpriseApiErrors";
import { recomputeApprovalQueue } from "./enterpriseLocalLaunchReadiness";
import {
  AuditLogEntry,
  DeprovisionEnterpriseUserInput,
  DeprovisionEnterpriseUserResult,
  EnterpriseSnapshot
} from "./types";

export interface RunLocalEnterpriseUserDeprovisioningInput {
  input: DeprovisionEnterpriseUserInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalEnterpriseUserDeprovisioningResult extends DeprovisionEnterpriseUserResult {
  auditLog: AuditLogEntry[];
}

export function runLocalEnterpriseUserDeprovisioning({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  createAuditLogEntry
}: RunLocalEnterpriseUserDeprovisioningInput): RunLocalEnterpriseUserDeprovisioningResult {
  const reason = input.reason.trim();

  if (!reason) {
    throw new EnterpriseApiError("Deprovision reason is required.");
  }

  const activeSessions = snapshot.sessions.filter(
    (session) => session.userId === input.userId && session.status === "active"
  );
  const revokedSessionIds = activeSessions.map((session) => session.id);

  if (input.userType === "teacher") {
    const teacher = snapshot.teachers.find((item) => item.id === input.userId);

    if (!teacher) {
      throw new EnterpriseApiError("Teacher seat was not found.");
    }

    if (teacher.status === "deprovisioned") {
      throw new EnterpriseApiError("Teacher seat is already deprovisioned.");
    }

    const classroomIds = snapshot.classrooms
      .filter((classroom) => classroom.teacherId === teacher.id)
      .map((classroom) => classroom.id);
    const affectedAssignmentIds = snapshot.assignments
      .filter((assignment) => classroomIds.includes(assignment.classroomId) && assignment.status !== "closed")
      .map((assignment) => assignment.id);
    const notification: EnterpriseSnapshot["adminNotifications"][number] = {
      id: `local_notification_deprovision_${Date.now()}`,
      tenantId: snapshot.tenant.id,
      category: "security",
      severity: affectedAssignmentIds.length ? "warning" : "info",
      status: "unread",
      title: "Teacher deprovisioned",
      message: `${teacher.name} was deprovisioned. ${revokedSessionIds.length} active session(s) were revoked.`,
      entityType: "teacher",
      entityId: teacher.id,
      createdAt: now
    };
    const nextSnapshot = recomputeApprovalQueue({
      ...snapshot,
      teachers: snapshot.teachers.map((item) =>
        item.id === teacher.id
          ? {
              ...item,
              status: "deprovisioned" as const,
              deprovisionedAt: now,
              deprovisionedByName: snapshot.user.name,
              deprovisionReason: reason
            }
          : item
      ),
      sessions: snapshot.sessions.map((session) =>
        session.userId === teacher.id && session.status === "active"
          ? {
              ...session,
              status: "revoked" as const,
              revokedAt: now
            }
          : session
      ),
      adminNotifications: [notification, ...snapshot.adminNotifications]
    });

    return {
      snapshot: nextSnapshot,
      auditLog: [
        createAuditLogEntry("teacher.deprovisioned", "teacher", teacher.id, {
          reason,
          revokedSessionCount: revokedSessionIds.length,
          affectedAssignmentCount: affectedAssignmentIds.length,
          notificationId: notification.id
        }),
        ...activeSessions.map((session) =>
          createAuditLogEntry("session.revoked", "session", session.id, {
            userId: teacher.id,
            source: "deprovisioning"
          })
        ),
        ...auditLog
      ],
      userId: teacher.id,
      userType: "teacher",
      revokedSessionIds,
      affectedAssignmentIds,
      notificationId: notification.id
    };
  }

  const student = snapshot.students.find((item) => item.id === input.userId);

  if (!student) {
    throw new EnterpriseApiError("Student account was not found.");
  }

  if (student.status === "deprovisioned") {
    throw new EnterpriseApiError("Student account is already deprovisioned.");
  }

  const affectedAssignmentIds = snapshot.assignments
    .filter(
      (assignment) =>
        assignment.classroomId === student.classroomId &&
        assignment.studentVisible &&
        assignment.status !== "closed"
    )
    .map((assignment) => assignment.id);
  const notification: EnterpriseSnapshot["adminNotifications"][number] = {
    id: `local_notification_deprovision_${Date.now()}`,
    tenantId: snapshot.tenant.id,
    category: "security",
    severity: "info",
    status: "unread",
    title: "Student deprovisioned",
    message: `${student.name} was deprovisioned. Assignment access is now blocked.`,
    entityType: "student",
    entityId: student.id,
    createdAt: now
  };
  const nextSnapshot = recomputeApprovalQueue({
    ...snapshot,
    students: snapshot.students.map((item) =>
      item.id === student.id
        ? {
            ...item,
            status: "deprovisioned" as const,
            activeAssignments: 0,
            deprovisionedAt: now,
            deprovisionedByName: snapshot.user.name,
            deprovisionReason: reason
          }
        : item
    ),
    classrooms: snapshot.classrooms.map((classroom) =>
      classroom.id === student.classroomId
        ? {
            ...classroom,
            studentCount: Math.max(0, classroom.studentCount - 1)
          }
        : classroom
    ),
    sessions: snapshot.sessions.map((session) =>
      session.userId === student.id && session.status === "active"
        ? {
            ...session,
            status: "revoked" as const,
            revokedAt: now
          }
        : session
    ),
    adminNotifications: [notification, ...snapshot.adminNotifications]
  });

  return {
    snapshot: nextSnapshot,
    auditLog: [
      createAuditLogEntry("student.deprovisioned", "student", student.id, {
        reason,
        classroomId: student.classroomId,
        revokedSessionCount: revokedSessionIds.length,
        affectedAssignmentCount: affectedAssignmentIds.length,
        notificationId: notification.id
      }),
      ...activeSessions.map((session) =>
        createAuditLogEntry("session.revoked", "session", session.id, {
          userId: student.id,
          source: "deprovisioning"
        })
      ),
      ...auditLog
    ],
    userId: student.id,
    userType: "student",
    revokedSessionIds,
    affectedAssignmentIds,
    notificationId: notification.id
  };
}
