import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AdminNotification,
  ApprovalRequest,
  EnterpriseSnapshot,
  ReviewTask,
  ReviewTaskQueueSummary
} from "../../src/features/enterprise/types";

export interface ReviewTaskCompleter {
  id: string;
  name: string;
}

export function reviewTaskSlaHours(approval: ApprovalRequest): number {
  if (approval.requestType === "session_policy_exception") {
    return 4;
  }

  return approval.requestType === "template_version" ? 24 : 48;
}

export function reviewTaskDueAt(approval: ApprovalRequest): string {
  const submittedAt = new Date(approval.submittedAt).getTime();
  const baseTime = Number.isFinite(submittedAt) ? submittedAt : Date.now();

  return new Date(baseTime + reviewTaskSlaHours(approval) * 60 * 60 * 1000).toISOString();
}

export function reviewTaskStatusWithSla(
  task: ReviewTask,
  referenceTime = Date.now()
): ReviewTask["status"] {
  if (task.status === "completed" || task.status === "blocked") {
    return task.status;
  }

  const dueTime = new Date(task.dueAt).getTime();
  if (Number.isFinite(dueTime) && dueTime < referenceTime) {
    return "overdue";
  }

  return task.status === "overdue" ? "open" : task.status;
}

export function reviewTaskPriorityForApproval(
  approval: ApprovalRequest,
  dueAt: string,
  referenceTime = Date.now()
): ReviewTask["priority"] {
  const dueTime = new Date(dueAt).getTime();
  const remainingHours = Number.isFinite(dueTime)
    ? (dueTime - referenceTime) / (60 * 60 * 1000)
    : 999;
  const riskCount = approval.riskFlags.length;

  if (
    remainingHours <= 0 ||
    approval.requestType === "template_version" ||
    approval.requestType === "session_policy_exception"
  ) {
    return "urgent";
  }

  if (remainingHours <= 12 || riskCount >= 2) {
    return "high";
  }

  return riskCount ? "normal" : "low";
}

export function reviewNotificationSeverity(
  priority: ReviewTask["priority"]
): AdminNotification["severity"] {
  if (priority === "urgent") {
    return "critical";
  }

  return priority === "high" ? "warning" : "info";
}

export function buildReviewTaskForApproval(
  approval: ApprovalRequest,
  tenantId = enterpriseSnapshot.tenant.id,
  id = `task_review_${approval.id}`,
  notificationId = `notification_review_${approval.id}`
): ReviewTask {
  const dueAt = reviewTaskDueAt(approval);
  const priority = reviewTaskPriorityForApproval(approval, dueAt);

  return {
    id,
    tenantId: approval.tenantId ?? tenantId,
    approvalId: approval.id,
    approvalRequestType: approval.requestType ?? "resource",
    title:
      approval.requestType === "template_version"
        ? `Review ${approval.templateTitle ?? approval.title} v${approval.templateVersion ?? "?"}`
        : approval.requestType === "session_policy_exception"
          ? `Review session policy exception for ${approval.title}`
          : `Review ${approval.title}`,
    taskType:
      approval.requestType === "template_version"
        ? "template_version_approval"
        : approval.requestType === "session_policy_exception"
          ? "session_policy_exception_approval"
          : "resource_approval",
    status: "open",
    priority,
    assignedRole: approval.requestType === "session_policy_exception" ? "owner" : "curriculum_lead",
    organizationUnitId: approval.organizationUnitId,
    organizationUnitName: approval.organizationUnitName,
    dueAt,
    createdAt: approval.submittedAt || new Date().toISOString(),
    sourceTemplateId: approval.templateId,
    sourceTemplateVersion: approval.templateVersion,
    sourceTemplateVersionId: approval.templateVersionId,
    notificationId,
    slaHours: reviewTaskSlaHours(approval),
    escalationNote:
      approval.requestType === "session_policy_exception"
        ? "Session policy exception requires owner review, mobile recovery, and expiry evidence."
        : priority === "urgent"
        ? "SLA is under pressure; assign a curriculum reviewer before the due time."
        : undefined
  };
}

export function buildReviewNotificationForTask(
  task: ReviewTask,
  approval: ApprovalRequest
): AdminNotification {
  return {
    id: task.notificationId ?? `notification_review_${approval.id}`,
    tenantId: task.tenantId ?? approval.tenantId ?? enterpriseSnapshot.tenant.id,
    category: approval.requestType === "session_policy_exception" ? "security" : "review_queue",
    severity: reviewNotificationSeverity(task.priority),
    status: "unread",
    title:
      task.priority === "urgent"
        ? approval.requestType === "session_policy_exception"
          ? "Session policy exception needs owner review"
          : "Curriculum review SLA needs attention"
        : "Curriculum review queued",
    message: `${approval.title} is waiting for ${
      approval.requestType === "template_version"
        ? "template version"
        : approval.requestType === "session_policy_exception"
          ? "session policy exception"
          : "resource"
    } review.`,
    entityType: "review_task",
    entityId: task.id,
    createdAt: task.createdAt
  };
}

export function createReviewTaskArtifacts(
  approval: ApprovalRequest,
  tenantId = enterpriseSnapshot.tenant.id
): { task: ReviewTask; notification: AdminNotification } {
  const task = buildReviewTaskForApproval(approval, tenantId);

  return {
    task,
    notification: buildReviewNotificationForTask(task, approval)
  };
}

export function normalizeReviewTasks(
  tasks: ReviewTask[] | undefined,
  approvals: ApprovalRequest[],
  tenantId = enterpriseSnapshot.tenant.id
): ReviewTask[] {
  const approvalById = new Map(approvals.map((approval) => [approval.id, approval]));
  const referenceTime = Date.now();
  const seenApprovalIds = new Set<string>();
  const normalizedTasks = (tasks ?? enterpriseSnapshot.reviewTasks).map((task) => {
    const approval = approvalById.get(task.approvalId);
    const dueAt = task.dueAt || (approval ? reviewTaskDueAt(approval) : new Date().toISOString());
    const nextStatus =
      approval && approval.status !== "pending" && task.status !== "completed" && task.status !== "blocked"
        ? "completed"
        : reviewTaskStatusWithSla(
            {
              ...task,
              dueAt
            },
            referenceTime
          );

    seenApprovalIds.add(task.approvalId);

    return {
      ...task,
      tenantId: task.tenantId ?? tenantId,
      approvalRequestType: task.approvalRequestType ?? approval?.requestType ?? "resource",
      taskType:
        task.taskType ??
        (approval?.requestType === "template_version"
          ? "template_version_approval"
          : approval?.requestType === "session_policy_exception"
            ? "session_policy_exception_approval"
          : "resource_approval"),
      status: nextStatus,
      priority: task.priority ?? (approval ? reviewTaskPriorityForApproval(approval, dueAt) : "normal"),
      assignedRole:
        task.assignedRole ??
        (approval?.requestType === "session_policy_exception" ? "owner" : "curriculum_lead"),
      organizationUnitId: task.organizationUnitId ?? approval?.organizationUnitId,
      organizationUnitName: task.organizationUnitName ?? approval?.organizationUnitName,
      dueAt,
      createdAt: task.createdAt || approval?.submittedAt || new Date().toISOString(),
      completedAt:
        nextStatus === "completed" ? task.completedAt ?? new Date().toISOString() : task.completedAt,
      sourceTemplateId: task.sourceTemplateId ?? approval?.templateId,
      sourceTemplateVersion: task.sourceTemplateVersion ?? approval?.templateVersion,
      sourceTemplateVersionId: task.sourceTemplateVersionId ?? approval?.templateVersionId,
      slaHours: task.slaHours ?? (approval ? reviewTaskSlaHours(approval) : 48)
    };
  });
  const backfilledTasks = approvals
    .filter((approval) => approval.status === "pending" && !seenApprovalIds.has(approval.id))
    .map((approval) => buildReviewTaskForApproval(approval, tenantId));

  return [...backfilledTasks, ...normalizedTasks].sort((a, b) => {
    const statusRank: Record<ReviewTask["status"], number> = {
      overdue: 0,
      open: 1,
      in_progress: 2,
      blocked: 3,
      completed: 4
    };
    const rankDiff = statusRank[a.status] - statusRank[b.status];

    if (rankDiff !== 0) {
      return rankDiff;
    }

    return new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime();
  });
}

export function completeReviewTasksForApproval(
  tasks: ReviewTask[],
  approvalId: string,
  actor: ReviewTaskCompleter,
  completedAt = new Date().toISOString()
): { tasks: ReviewTask[]; completedTasks: ReviewTask[] } {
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
      completedById: actor.id,
      completedByName: actor.name
    };

    completedTasks.push(completedTask);
    return completedTask;
  });

  return { tasks: nextTasks, completedTasks };
}

export function buildReviewTaskQueueSummary(snapshot: EnterpriseSnapshot): ReviewTaskQueueSummary {
  const generatedAt = new Date().toISOString();
  const now = new Date(generatedAt).getTime();
  const tasks = normalizeReviewTasks(snapshot.reviewTasks, snapshot.approvals, snapshot.tenant.id);
  const activeTasks = tasks.filter((task) => !["completed", "blocked"].includes(task.status));
  const totalHoursOpen = activeTasks.reduce((total, task) => {
    const createdAt = new Date(task.createdAt).getTime();
    return total + (Number.isFinite(createdAt) ? Math.max(0, now - createdAt) : 0) / (60 * 60 * 1000);
  }, 0);

  return {
    tenantId: snapshot.tenant.id,
    generatedAt,
    open: tasks.filter((task) => task.status === "open").length,
    inProgress: tasks.filter((task) => task.status === "in_progress").length,
    overdue: tasks.filter((task) => task.status === "overdue").length,
    urgent: tasks.filter((task) => task.priority === "urgent" && task.status !== "completed").length,
    completed: tasks.filter((task) => task.status === "completed").length,
    averageHoursOpen: activeTasks.length ? Math.round(totalHoursOpen / activeTasks.length) : 0,
    tasks
  };
}
