import { describe, expect, it } from "vitest";
import { runLocalApprovalStatusUpdate } from "./enterpriseLocalApprovalStatus";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  ApprovalRequest,
  AuditLogEntry,
  EnterpriseSnapshot,
  ReviewTask
} from "./types";

const now = "2026-06-16T17:00:00.000Z";

function snapshot(): EnterpriseSnapshot {
  return structuredClone(enterpriseSnapshot);
}

function auditEntry(
  action: AuditLogEntry["action"],
  entityType: AuditLogEntry["entityType"],
  entityId?: string,
  metadata?: AuditLogEntry["metadata"]
): AuditLogEntry {
  return {
    id: `audit_${action}_${entityId ?? "none"}`,
    tenantId: enterpriseSnapshot.tenant.id,
    actorId: enterpriseSnapshot.user.id,
    actorName: enterpriseSnapshot.user.name,
    actorRoles: enterpriseSnapshot.user.roles,
    action,
    entityType,
    entityId,
    createdAt: now,
    metadata
  };
}

describe("enterprise local approval status updates", () => {
  it("completes review tasks and resolves their notifications when approval leaves pending", () => {
    const result = runLocalApprovalStatusUpdate({
      id: "approval_001",
      status: "approved",
      snapshot: snapshot(),
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });
    const approval = result.snapshot.approvals.find((item) => item.id === "approval_001");
    const task = result.snapshot.reviewTasks.find((item) => item.id === "task_review_approval_001");
    const notification = result.snapshot.adminNotifications.find((item) => item.id === "notification_review_approval_001");

    expect(approval).toMatchObject({
      id: "approval_001",
      status: "approved"
    });
    expect(task).toMatchObject({
      status: "completed",
      completedAt: now,
      completedById: enterpriseSnapshot.user.id,
      completedByName: enterpriseSnapshot.user.name
    });
    expect(notification).toMatchObject({
      status: "resolved",
      readAt: now,
      resolvedAt: now
    });
    expect(result.auditLog.map((entry) => entry.action).slice(0, 2)).toEqual([
      "review.task.completed",
      "approval.status.updated"
    ]);
    expect(result.auditLog[0]).toMatchObject({
      entityType: "review_task",
      entityId: "task_review_approval_001",
      metadata: {
        approvalId: "approval_001",
        approvalStatus: "approved",
        completedAt: now
      }
    });
  });

  it("keeps review tasks open when status remains pending", () => {
    const result = runLocalApprovalStatusUpdate({
      id: "approval_001",
      status: "pending",
      snapshot: snapshot(),
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });
    const task = result.snapshot.reviewTasks.find((item) => item.id === "task_review_approval_001");

    expect(task?.status).not.toBe("completed");
    expect(task?.completedAt).toBeUndefined();
    expect(result.auditLog.map((entry) => entry.action).slice(0, 1)).toEqual([
      "approval.status.updated"
    ]);
  });

  it("syncs template version governance when a template approval is approved", () => {
    const baseSnapshot = snapshot();
    const approval: ApprovalRequest = {
      id: "approval_template_v2",
      tenantId: enterpriseSnapshot.tenant.id,
      requestType: "template_version",
      title: "Water Cycle Template v2 Review",
      requesterName: enterpriseSnapshot.user.name,
      resourceType: "worksheet",
      subject: "science",
      status: "pending",
      submittedAt: "2026-06-15T10:00:00.000Z",
      riskFlags: ["Template version requires curriculum governance review"],
      templateId: "template_001",
      templateTitle: "The Water Cycle Worksheet Template",
      templateVersion: 2,
      templateVersionId: "template_001_v2"
    };
    const reviewTask: ReviewTask = {
      id: "task_template_v2",
      tenantId: enterpriseSnapshot.tenant.id,
      approvalId: approval.id,
      approvalRequestType: "template_version",
      title: "Review Water Cycle Template v2",
      taskType: "template_version_approval",
      status: "open",
      priority: "high",
      assignedRole: "curriculum_lead",
      dueAt: "2026-06-17T10:00:00.000Z",
      createdAt: "2026-06-15T10:00:00.000Z",
      sourceTemplateId: "template_001",
      sourceTemplateVersion: 2,
      sourceTemplateVersionId: "template_001_v2",
      slaHours: 48
    };
    baseSnapshot.approvals = [approval, ...baseSnapshot.approvals];
    baseSnapshot.reviewTasks = [reviewTask, ...baseSnapshot.reviewTasks];
    baseSnapshot.templates = baseSnapshot.templates.map((template) =>
      template.id === "template_001"
        ? {
            ...template,
            version: 2,
            currentVersionId: "template_001_v2",
            currentVersionApprovalId: approval.id,
            currentVersionApprovalStatus: "pending",
            lifecycleStatus: "needs_review",
            governanceStatus: "needs_review",
            approved: false,
            approvedVersionId: "tmplver_water_cycle_v1",
            approvedVersion: 1
          }
        : template
    );

    const result = runLocalApprovalStatusUpdate({
      id: approval.id,
      status: "approved",
      snapshot: baseSnapshot,
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });
    const template = result.snapshot.templates.find((item) => item.id === "template_001");

    expect(template).toMatchObject({
      currentVersionApprovalId: approval.id,
      currentVersionApprovalStatus: "approved",
      lifecycleStatus: "published",
      governanceStatus: "school_safe",
      approved: true,
      approvedVersionId: "template_001_v2",
      approvedVersion: 2,
      governanceNote: "Template version approved through curriculum review."
    });
    expect(result.auditLog.find((entry) => entry.action === "approval.status.updated")).toMatchObject({
      entityType: "approval",
      entityId: approval.id,
      metadata: {
        status: "approved",
        requestType: "template_version",
        templateId: "template_001",
        templateVersion: 2,
        templateVersionId: "template_001_v2"
      }
    });
  });
});
