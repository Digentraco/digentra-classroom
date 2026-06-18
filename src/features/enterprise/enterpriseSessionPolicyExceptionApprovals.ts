import {
  buildEnterpriseSessionRiskAssessment,
  type EnterpriseSessionRiskAssessment
} from "./enterpriseSessionSecurityPolicy";
import type {
  AdminNotification,
  AuditLogEntry,
  EnterpriseSnapshot,
  ReviewTask,
  SessionPolicyExceptionApproval,
  SessionPolicyExceptionApprovalStatus
} from "./types";

export interface EnterpriseSessionPolicyExceptionActor {
  id: string;
  name: string;
}

export interface BuildSessionPolicyExceptionApprovalInput {
  actor: EnterpriseSessionPolicyExceptionActor;
  id?: string;
  now?: string;
  reviewerNote?: string;
  sessionId: string;
  snapshot: EnterpriseSnapshot;
}

export interface ApplySessionPolicyExceptionApprovalInput
  extends BuildSessionPolicyExceptionApprovalInput {
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface ApplySessionPolicyExceptionApprovalStatusInput {
  actor: EnterpriseSessionPolicyExceptionActor;
  approvalId: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  now?: string;
  reviewerNote?: string;
  snapshot: EnterpriseSnapshot;
  status: Exclude<SessionPolicyExceptionApprovalStatus, "pending">;
}

export interface SessionPolicyExceptionApprovalArtifacts {
  approval: SessionPolicyExceptionApproval;
  notification: AdminNotification;
  task: ReviewTask;
}

export interface SessionPolicyExceptionApprovalApplication {
  approval: SessionPolicyExceptionApproval;
  auditLog: AuditLogEntry[];
  snapshot: EnterpriseSnapshot;
}

function dueHoursForRisk(assessment: EnterpriseSessionRiskAssessment) {
  if (assessment.riskLevel === "critical") {
    return 4;
  }

  if (assessment.riskLevel === "high") {
    return 12;
  }

  return 24;
}

function exceptionTtlHoursForRisk(input: {
  assessment: EnterpriseSessionRiskAssessment;
  privileged: boolean;
}) {
  if (input.privileged || input.assessment.riskLevel === "critical") {
    return 8;
  }

  if (input.assessment.riskLevel === "high") {
    return 24;
  }

  return 48;
}

function priorityForRisk(assessment: EnterpriseSessionRiskAssessment): ReviewTask["priority"] {
  if (assessment.riskLevel === "critical") {
    return "urgent";
  }

  return assessment.riskLevel === "high" ? "high" : "normal";
}

function severityForRisk(assessment: EnterpriseSessionRiskAssessment): AdminNotification["severity"] {
  return assessment.riskLevel === "critical" ? "critical" : "warning";
}

function isPrivilegedSession(assessment: EnterpriseSessionRiskAssessment, snapshot: EnterpriseSnapshot) {
  const session = snapshot.sessions.find((item) => item.id === assessment.sessionId);

  return Boolean(session?.roles.some((role) => role !== "student"));
}

export function activeSessionPolicyExceptionApprovalForSession(
  approvals: SessionPolicyExceptionApproval[],
  sessionId: string
) {
  return approvals.find(
    (approval) =>
      approval.sessionId === sessionId &&
      (approval.status === "pending" || approval.status === "approved")
  );
}

export function approvedSessionPolicyExceptionForSession(
  approvals: SessionPolicyExceptionApproval[] | undefined,
  sessionId: string
) {
  return (approvals ?? []).find(
    (approval) => approval.sessionId === sessionId && approval.status === "approved"
  );
}

export function buildSessionPolicyExceptionApprovalArtifacts({
  actor,
  id,
  now = new Date().toISOString(),
  reviewerNote,
  sessionId,
  snapshot
}: BuildSessionPolicyExceptionApprovalInput): SessionPolicyExceptionApprovalArtifacts {
  const session = snapshot.sessions.find((item) => item.id === sessionId);

  if (!session) {
    throw new Error("Session policy exception approval target was not found.");
  }

  const duplicate = activeSessionPolicyExceptionApprovalForSession(
    snapshot.sessionPolicyExceptionApprovals,
    sessionId
  );

  if (duplicate) {
    throw new Error("An active session policy exception approval already exists for this session.");
  }

  const assessment = buildEnterpriseSessionRiskAssessment(session, new Date(now).getTime());

  if (assessment.riskLevel === "low") {
    throw new Error("Session does not require a policy exception approval.");
  }

  if (assessment.reasonCodes.includes("expired_session")) {
    throw new Error("Expired sessions cannot be approved as policy exceptions.");
  }

  const approvalId = id ?? `session_policy_exception_${session.id}_${Date.now()}`;
  const dueAt = new Date(new Date(now).getTime() + dueHoursForRisk(assessment) * 60 * 60 * 1000).toISOString();
  const priority = priorityForRisk(assessment);
  const privileged = isPrivilegedSession(assessment, snapshot);
  const exceptionTtlHours = exceptionTtlHoursForRisk({
    assessment,
    privileged
  });
  const mobileRecoveryRequired =
    privileged ||
    assessment.riskLevel === "critical" ||
    assessment.reasonCodes.includes("reauth_due");
  const approval: SessionPolicyExceptionApproval = {
    id: approvalId,
    tenantId: snapshot.tenant.id,
    sessionId: session.id,
    userId: session.userId,
    userName: session.userName,
    deviceName: assessment.deviceName,
    ipAddress: session.ipAddress,
    riskLevel: assessment.riskLevel,
    riskScore: assessment.riskScore,
    reasonCodes: assessment.reasonCodes,
    recommendedAction: assessment.recommendedAction,
    exceptionTtlHours,
    privilegedSession: privileged,
    mobileRecoveryRequired,
    status: "pending",
    requestedById: actor.id,
    requestedByName: actor.name,
    createdAt: now,
    reviewDueAt: dueAt,
    reviewerNote: reviewerNote?.trim() || undefined
  };
  const task: ReviewTask = {
    id: `task_${approvalId}`,
    tenantId: snapshot.tenant.id,
    approvalId,
    approvalRequestType: "session_policy_exception",
    title: `${privileged ? "Privileged" : "Session"} policy exception review for ${session.userName}`,
    taskType: "session_policy_exception_approval",
    status: "open",
    priority,
    assignedRole: privileged ? "owner" : "school_admin",
    dueAt,
    createdAt: now,
    notificationId: `notification_${approvalId}`,
    slaHours: dueHoursForRisk(assessment),
    escalationNote:
      privileged
        ? "Privileged session anomaly requires owner review, mobile recovery, and short-lived exception expiry."
        : assessment.riskLevel === "critical"
        ? "Critical session risk requires security owner approval or session revocation."
        : "Review the device trust exception before the next access attestation."
  };
  const notification: AdminNotification = {
    id: `notification_${approvalId}`,
    tenantId: snapshot.tenant.id,
    category: "security",
    severity: severityForRisk(assessment),
    status: "unread",
    title: privileged
      ? "Privileged session anomaly requires approval"
      : "Session policy exception requires approval",
    message: privileged
      ? `${session.userName} has a privileged session anomaly; require owner approval, mobile recovery, and an ${exceptionTtlHours}-hour exception expiry review.`
      : `${session.userName} has ${assessment.reasonCodes.join(", ")} and needs a security owner approval decision before the ${exceptionTtlHours}-hour expiry window.`,
    entityType: "review_task",
    entityId: task.id,
    createdAt: now
  };

  return {
    approval,
    notification,
    task
  };
}

export function applySessionPolicyExceptionApproval({
  actor,
  createAuditLogEntry,
  ...input
}: ApplySessionPolicyExceptionApprovalInput): SessionPolicyExceptionApprovalApplication {
  const artifacts = buildSessionPolicyExceptionApprovalArtifacts({
    actor,
    ...input
  });

  return {
    approval: artifacts.approval,
    auditLog: [
      createAuditLogEntry("review.task.created", "review_task", artifacts.task.id, {
        approvalId: artifacts.approval.id,
        requestType: "session_policy_exception",
        dueAt: artifacts.task.dueAt,
        priority: artifacts.task.priority,
        assignedRole: artifacts.task.assignedRole,
        exceptionTtlHours: artifacts.approval.exceptionTtlHours,
        mobileRecoveryRequired: artifacts.approval.mobileRecoveryRequired,
        privilegedSession: artifacts.approval.privilegedSession
      }),
      createAuditLogEntry("session.policy_exception.requested", "session", artifacts.approval.sessionId, {
        approvalId: artifacts.approval.id,
        exceptionTtlHours: artifacts.approval.exceptionTtlHours,
        mobileRecoveryRequired: artifacts.approval.mobileRecoveryRequired,
        privilegedSession: artifacts.approval.privilegedSession,
        riskLevel: artifacts.approval.riskLevel,
        riskScore: artifacts.approval.riskScore,
        status: artifacts.approval.status
      })
    ],
    snapshot: {
      ...input.snapshot,
      sessionPolicyExceptionApprovals: [
        artifacts.approval,
        ...input.snapshot.sessionPolicyExceptionApprovals
      ],
      reviewTasks: [artifacts.task, ...input.snapshot.reviewTasks],
      adminNotifications: [artifacts.notification, ...input.snapshot.adminNotifications]
    }
  };
}

export function applySessionPolicyExceptionApprovalStatus({
  actor,
  approvalId,
  createAuditLogEntry,
  now = new Date().toISOString(),
  reviewerNote,
  snapshot,
  status
}: ApplySessionPolicyExceptionApprovalStatusInput): SessionPolicyExceptionApprovalApplication {
  const existingApproval = snapshot.sessionPolicyExceptionApprovals.find(
    (approval) => approval.id === approvalId
  );

  if (!existingApproval) {
    throw new Error("Session policy exception approval was not found.");
  }

  if (existingApproval.status !== "pending") {
    throw new Error("Session policy exception approval has already been reviewed.");
  }

  const completedTasks = new Set<string>();
  const completedNotificationIds = new Set<string>();
  const nextTasks = snapshot.reviewTasks.map((task) => {
    if (task.approvalId !== approvalId || task.status === "completed" || task.status === "blocked") {
      return task;
    }

    completedTasks.add(task.id);
    if (task.notificationId) {
      completedNotificationIds.add(task.notificationId);
    }

    return {
      ...task,
      status: "completed" as const,
      completedAt: now,
      completedById: actor.id,
      completedByName: actor.name
    };
  });
  const nextApproval: SessionPolicyExceptionApproval = {
    ...existingApproval,
    exceptionTtlHours: existingApproval.exceptionTtlHours ?? 8,
    mobileRecoveryRequired: existingApproval.mobileRecoveryRequired ?? true,
    privilegedSession: existingApproval.privilegedSession ?? false,
    status,
    exceptionExpiresAt:
      status === "approved"
        ? new Date(
            new Date(now).getTime() +
              (existingApproval.exceptionTtlHours ?? 8) * 60 * 60 * 1000
          ).toISOString()
        : existingApproval.exceptionExpiresAt,
    reviewedAt: now,
    reviewedById: actor.id,
    reviewedByName: actor.name,
    reviewerNote: reviewerNote?.trim() || existingApproval.reviewerNote
  };

  return {
    approval: nextApproval,
    auditLog: [
      createAuditLogEntry("review.task.completed", "review_task", `task_${approvalId}`, {
        approvalId,
        approvalStatus: status,
        completedAt: now,
        exceptionExpiresAt: nextApproval.exceptionExpiresAt ?? null,
        mobileRecoveryRequired: nextApproval.mobileRecoveryRequired
      }),
      createAuditLogEntry("session.policy_exception.reviewed", "session", nextApproval.sessionId, {
        approvalId,
        exceptionExpiresAt: nextApproval.exceptionExpiresAt ?? null,
        mobileRecoveryRequired: nextApproval.mobileRecoveryRequired,
        privilegedSession: nextApproval.privilegedSession,
        riskLevel: nextApproval.riskLevel,
        riskScore: nextApproval.riskScore,
        status
      })
    ],
    snapshot: {
      ...snapshot,
      sessionPolicyExceptionApprovals: snapshot.sessionPolicyExceptionApprovals.map((approval) =>
        approval.id === approvalId ? nextApproval : approval
      ),
      reviewTasks: nextTasks,
      adminNotifications: snapshot.adminNotifications.map((notification) =>
        completedNotificationIds.has(notification.id) ||
        (notification.entityType === "review_task" &&
          Boolean(notification.entityId && completedTasks.has(notification.entityId)))
          ? {
              ...notification,
              status: "resolved" as const,
              readAt: notification.readAt ?? now,
              resolvedAt: notification.resolvedAt ?? now
            }
          : notification
      )
    }
  };
}
