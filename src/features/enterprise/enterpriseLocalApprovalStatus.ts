import { recomputeApprovalQueue } from "./enterpriseLocalLaunchReadiness";
import {
  ApprovalStatus,
  AuditLogEntry,
  EnterpriseSnapshot,
  ReviewTask
} from "./types";

export interface CompleteLocalReviewTasksForApprovalInput {
  tasks: ReviewTask[];
  approvalId: string;
  completedAt: string;
  completedById: string;
  completedByName: string;
}

export interface CompleteLocalReviewTasksForApprovalResult {
  tasks: ReviewTask[];
  completedTasks: ReviewTask[];
  completedAt: string;
}

export interface RunLocalApprovalStatusUpdateInput {
  id: string;
  status: ApprovalStatus;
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

export interface RunLocalApprovalStatusUpdateResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
}

export function completeLocalReviewTasksForApproval({
  tasks,
  approvalId,
  completedAt,
  completedById,
  completedByName
}: CompleteLocalReviewTasksForApprovalInput): CompleteLocalReviewTasksForApprovalResult {
  const completedTasks: ReviewTask[] = [];
  const nextTasks = tasks.map((task) => {
    if (
      task.approvalId !== approvalId ||
      task.status === "completed" ||
      task.status === "blocked"
    ) {
      return task;
    }

    const completedTask = {
      ...task,
      status: "completed" as const,
      completedAt,
      completedById,
      completedByName
    };

    completedTasks.push(completedTask);
    return completedTask;
  });

  return { tasks: nextTasks, completedTasks, completedAt };
}

export function runLocalApprovalStatusUpdate({
  id,
  status,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  createAuditLogEntry
}: RunLocalApprovalStatusUpdateInput): RunLocalApprovalStatusUpdateResult {
  const existingApproval = snapshot.approvals.find((approval) => approval.id === id);
  const shouldSyncTemplate =
    existingApproval?.requestType === "template_version" &&
    Boolean(existingApproval.templateId && existingApproval.templateVersionId);
  const reviewCompletion =
    status === "pending"
      ? {
          tasks: snapshot.reviewTasks,
          completedTasks: [] as ReviewTask[],
          completedAt: now
        }
      : completeLocalReviewTasksForApproval({
          tasks: snapshot.reviewTasks,
          approvalId: id,
          completedAt: now,
          completedById: snapshot.user.id,
          completedByName: snapshot.user.name
        });
  const completedReviewTaskIds = new Set(
    reviewCompletion.completedTasks.map((task) => task.id)
  );
  const completedNotificationIds = new Set(
    reviewCompletion.completedTasks
      .map((task) => task.notificationId)
      .filter(Boolean) as string[]
  );
  const nextSnapshot = recomputeApprovalQueue({
    ...snapshot,
    approvals: snapshot.approvals.map((approval) =>
      approval.id === id ? { ...approval, status } : approval
    ),
    reviewTasks: reviewCompletion.tasks,
    adminNotifications: snapshot.adminNotifications.map((notification) =>
      completedNotificationIds.has(notification.id) ||
      (notification.entityType === "review_task" &&
        Boolean(notification.entityId && completedReviewTaskIds.has(notification.entityId)))
        ? {
            ...notification,
            status: "resolved" as const,
            readAt: notification.readAt ?? reviewCompletion.completedAt,
            resolvedAt: notification.resolvedAt ?? reviewCompletion.completedAt
          }
        : notification
    ),
    templates: shouldSyncTemplate
      ? snapshot.templates.map((template) => {
          if (
            template.id !== existingApproval?.templateId ||
            (template.currentVersionId !== existingApproval.templateVersionId &&
              template.currentVersionApprovalId !== existingApproval.id)
          ) {
            return template;
          }

          const approved = status === "approved";
          const rejected = status === "rejected";
          const changesRequested = status === "changes_requested";

          return {
            ...template,
            currentVersionApprovalId: existingApproval.id,
            currentVersionApprovalStatus: status,
            lifecycleStatus: approved ? "published" as const : "needs_review" as const,
            governanceStatus: approved
              ? "school_safe" as const
              : rejected
                ? "blocked" as const
                : "needs_review" as const,
            approved,
            approvedVersionId: approved ? template.currentVersionId : template.approvedVersionId,
            approvedVersion: approved ? template.version : template.approvedVersion,
            governanceNote: approved
              ? "Template version approved through curriculum review."
              : changesRequested
                ? "Curriculum reviewer requested changes for this template version."
                : rejected
                  ? "Template version rejected by curriculum review."
                  : template.governanceNote
          };
        })
      : snapshot.templates
  });
  const nextAuditLog = [
    ...reviewCompletion.completedTasks.map((task) =>
      createAuditLogEntry("review.task.completed", "review_task", task.id, {
        approvalId: id,
        approvalStatus: status,
        completedAt: reviewCompletion.completedAt
      })
    ),
    createAuditLogEntry("approval.status.updated", "approval", id, {
      status,
      requestType: existingApproval?.requestType ?? "resource",
      templateId: existingApproval?.templateId || null,
      templateVersion: existingApproval?.templateVersion ?? null,
      templateVersionId: existingApproval?.templateVersionId || null
    }),
    ...auditLog
  ];

  return {
    snapshot: nextSnapshot,
    auditLog: nextAuditLog
  };
}
