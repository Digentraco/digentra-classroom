import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ApprovalRequest,
  EnterpriseSnapshot,
  ReviewTask
} from "../../src/features/enterprise/types";
import {
  buildReviewTaskForApproval,
  buildReviewTaskQueueSummary,
  completeReviewTasksForApproval,
  createReviewTaskArtifacts,
  normalizeReviewTasks,
  reviewNotificationSeverity,
  reviewTaskDueAt,
  reviewTaskPriorityForApproval,
  reviewTaskSlaHours,
  reviewTaskStatusWithSla
} from "./enterpriseReviewTasks";

const now = new Date("2026-06-14T12:00:00.000Z");

function approval(overrides: Partial<ApprovalRequest>): ApprovalRequest {
  return {
    id: "approval_unit",
    requesterName: "Teacher One",
    requestType: "resource",
    resourceType: "worksheet",
    riskFlags: [],
    status: "pending",
    subject: "science",
    submittedAt: "2026-06-14T00:00:00.000Z",
    tenantId: "tenant_unit",
    title: "Water cycle worksheet",
    ...overrides
  };
}

function task(overrides: Partial<ReviewTask>): ReviewTask {
  return {
    approvalId: "approval_unit",
    approvalRequestType: "resource",
    assignedRole: "curriculum_lead",
    createdAt: "2026-06-14T00:00:00.000Z",
    dueAt: "2026-06-16T00:00:00.000Z",
    id: "task_unit",
    priority: "low",
    slaHours: 48,
    status: "open",
    taskType: "resource_approval",
    tenantId: "tenant_unit",
    title: "Review Water cycle worksheet",
    ...overrides
  };
}

function snapshot(input: {
  approvals: ApprovalRequest[];
  reviewTasks: ReviewTask[];
}): EnterpriseSnapshot {
  return {
    approvals: input.approvals,
    reviewTasks: input.reviewTasks,
    tenant: { id: "tenant_unit" }
  } as EnterpriseSnapshot;
}

describe("enterprise review tasks", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("calculates SLA due dates and priority from approval risk", () => {
    const resourceApproval = approval({});
    const templateApproval = approval({
      requestType: "template_version",
      templateTitle: "District fractions pack",
      templateVersion: 3
    });

    expect(reviewTaskSlaHours(resourceApproval)).toBe(48);
    expect(reviewTaskSlaHours(templateApproval)).toBe(24);
    expect(reviewTaskDueAt(resourceApproval)).toBe("2026-06-16T00:00:00.000Z");
    expect(reviewTaskDueAt(approval({ submittedAt: "not-a-date" }))).toBe("2026-06-16T12:00:00.000Z");
    expect(reviewTaskPriorityForApproval(templateApproval, reviewTaskDueAt(templateApproval))).toBe("urgent");
    expect(reviewTaskPriorityForApproval(approval({ riskFlags: ["pii", "copyright"] }), "2026-06-16T00:00:00.000Z")).toBe("high");
    expect(reviewTaskPriorityForApproval(approval({ riskFlags: ["copyright"] }), "2026-06-16T00:00:00.000Z")).toBe("normal");
    expect(reviewTaskPriorityForApproval(resourceApproval, "2026-06-14T11:00:00.000Z")).toBe("urgent");
  });

  it("builds review task artifacts and notification severity", () => {
    const templateApproval = approval({
      id: "approval_template",
      requestType: "template_version",
      templateId: "template_1",
      templateTitle: "District fractions pack",
      templateVersion: 3,
      templateVersionId: "template_version_3",
      tenantId: undefined
    });
    const artifacts = createReviewTaskArtifacts(templateApproval, "tenant_override");
    const taskForApproval = buildReviewTaskForApproval(templateApproval, "tenant_override");

    expect(taskForApproval).toMatchObject({
      approvalId: "approval_template",
      priority: "urgent",
      slaHours: 24,
      sourceTemplateId: "template_1",
      sourceTemplateVersion: 3,
      sourceTemplateVersionId: "template_version_3",
      taskType: "template_version_approval",
      tenantId: "tenant_override",
      title: "Review District fractions pack v3"
    });
    expect(artifacts.notification).toMatchObject({
      category: "review_queue",
      entityId: artifacts.task.id,
      entityType: "review_task",
      severity: "critical",
      status: "unread",
      title: "Curriculum review SLA needs attention"
    });
    expect(reviewNotificationSeverity("high")).toBe("warning");
    expect(reviewNotificationSeverity("normal")).toBe("info");
  });

  it("routes session policy exception reviews to owner security notification", () => {
    const sessionApproval = approval({
      id: "approval_session_policy",
      requestType: "session_policy_exception",
      title: "Privileged device exception"
    });
    const artifacts = createReviewTaskArtifacts(sessionApproval, "tenant_override");

    expect(artifacts.task).toMatchObject({
      approvalId: "approval_session_policy",
      assignedRole: "owner",
      priority: "urgent",
      slaHours: 4,
      taskType: "session_policy_exception_approval"
    });
    expect(artifacts.task.escalationNote).toContain("mobile recovery");
    expect(artifacts.notification).toMatchObject({
      category: "security",
      severity: "critical",
      title: "Session policy exception needs owner review"
    });
  });

  it("normalizes review tasks, backfills pending approvals, and completes non-pending approvals", () => {
    const pending = approval({ id: "approval_pending", submittedAt: "2026-06-14T06:00:00.000Z" });
    const approved = approval({ id: "approval_approved", status: "approved" });
    const normalized = normalizeReviewTasks(
      [
        task({
          approvalId: "approval_approved",
          completedAt: undefined,
          dueAt: "2026-06-13T00:00:00.000Z",
          id: "task_approved",
          status: "open"
        }),
        task({
          approvalId: "approval_overdue",
          dueAt: "2026-06-13T00:00:00.000Z",
          id: "task_overdue",
          status: "open",
          tenantId: undefined
        })
      ],
      [pending, approved],
      "tenant_normalized"
    );

    expect(normalized.map((item) => item.id)).toEqual([
      "task_overdue",
      "task_review_approval_pending",
      "task_approved"
    ]);
    expect(normalized[0]).toMatchObject({
      status: "overdue",
      tenantId: "tenant_normalized"
    });
    expect(normalized[1]).toMatchObject({
      approvalId: "approval_pending",
      dueAt: "2026-06-16T06:00:00.000Z",
      status: "open"
    });
    expect(normalized[2]).toMatchObject({
      completedAt: now.toISOString(),
      status: "completed"
    });
  });

  it("preserves terminal statuses and completes active tasks for an approval", () => {
    expect(reviewTaskStatusWithSla(task({ status: "blocked" }))).toBe("blocked");
    expect(reviewTaskStatusWithSla(task({ dueAt: "2026-06-13T00:00:00.000Z" }))).toBe("overdue");
    expect(reviewTaskStatusWithSla(task({ dueAt: "2026-06-16T00:00:00.000Z", status: "overdue" }))).toBe("open");

    const completion = completeReviewTasksForApproval(
      [
        task({ approvalId: "approval_unit", id: "task_open", status: "open" }),
        task({ approvalId: "approval_unit", id: "task_blocked", status: "blocked" }),
        task({ approvalId: "other_approval", id: "task_other", status: "open" })
      ],
      "approval_unit",
      { id: "actor_1", name: "Aylin Demir" },
      "2026-06-14T13:00:00.000Z"
    );

    expect(completion.completedTasks).toHaveLength(1);
    expect(completion.completedTasks[0]).toMatchObject({
      completedAt: "2026-06-14T13:00:00.000Z",
      completedById: "actor_1",
      completedByName: "Aylin Demir",
      id: "task_open",
      status: "completed"
    });
    expect(completion.tasks.find((item) => item.id === "task_blocked")?.status).toBe("blocked");
  });

  it("summarizes review queue counts and average active hours", () => {
    const summary = buildReviewTaskQueueSummary(
      snapshot({
        approvals: [],
        reviewTasks: [
          task({
            createdAt: "2026-06-14T00:00:00.000Z",
            dueAt: "2026-06-13T00:00:00.000Z",
            id: "task_overdue",
            priority: "urgent",
            status: "open"
          }),
          task({
            createdAt: "2026-06-14T06:00:00.000Z",
            id: "task_in_progress",
            priority: "high",
            status: "in_progress"
          }),
          task({
            id: "task_completed",
            status: "completed"
          })
        ]
      })
    );

    expect(summary).toMatchObject({
      averageHoursOpen: 9,
      completed: 1,
      inProgress: 1,
      open: 0,
      overdue: 1,
      tenantId: "tenant_unit",
      urgent: 1
    });
    expect(summary.tasks.map((item) => item.id)).toEqual([
      "task_overdue",
      "task_in_progress",
      "task_completed"
    ]);
  });
});
