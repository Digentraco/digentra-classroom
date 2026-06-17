import { describe, expect, it } from "vitest";
import { runLocalApprovalRequestCreation } from "./enterpriseLocalApprovalRequestCreation";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-17T01:00:00.000Z";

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

describe("enterprise local approval request creation", () => {
  it("creates approval requests with review tasks, notifications, and audit evidence", () => {
    const resource = structuredClone(enterpriseSnapshot.templates[0].resource!);
    const result = runLocalApprovalRequestCreation({
      input: {
        title: "  Water Cycle Review  ",
        resourceType: "worksheet",
        subject: "science",
        riskFlags: [],
        resource,
        reviewerNote: "  Please check vocabulary alignment.  "
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      approvalId: "approval_created_water_cycle",
      createAuditLogEntry: auditEntry
    });
    const reviewTask = result.snapshot.reviewTasks.find(
      (task) => task.approvalId === "approval_created_water_cycle"
    );

    expect(result.approval).toMatchObject({
      id: "approval_created_water_cycle",
      tenantId: enterpriseSnapshot.tenant.id,
      requestType: "resource",
      title: "Water Cycle Review",
      requesterId: enterpriseSnapshot.user.id,
      requesterName: enterpriseSnapshot.user.name,
      resourceType: "worksheet",
      subject: "science",
      status: "pending",
      submittedAt: now,
      organizationUnitId: "org_school_northview_elementary",
      organizationUnitName: "Northview Elementary",
      riskFlags: ["Teacher submitted for curriculum review"],
      resource,
      reviewerNote: "Please check vocabulary alignment."
    });
    expect(result.snapshot.approvals[0]).toEqual(result.approval);
    expect(reviewTask).toMatchObject({
      approvalId: "approval_created_water_cycle",
      approvalRequestType: "resource",
      title: "Review Water Cycle Review",
      organizationUnitId: "org_school_northview_elementary",
      organizationUnitName: "Northview Elementary"
    });
    expect(result.snapshot.adminNotifications[0]).toMatchObject({
      category: "review_queue",
      entityType: "review_task",
      entityId: reviewTask?.id
    });
    expect(result.auditLog[0]).toMatchObject({
      action: "review.task.created",
      entityType: "review_task",
      entityId: reviewTask?.id,
      metadata: {
        approvalId: "approval_created_water_cycle",
        requestType: "resource",
        dueAt: reviewTask?.dueAt,
        priority: reviewTask?.priority
      }
    });
    expect(result.auditLog[1]).toMatchObject({
      action: "approval.submitted",
      entityType: "approval",
      entityId: "approval_created_water_cycle",
      metadata: {
        resourceId: resource.id,
        resourceType: "worksheet",
        subject: "science",
        organizationUnitId: "org_school_northview_elementary",
        requestType: "resource",
        templateId: null,
        templateVersion: null,
        templateVersionId: null
      }
    });
  });

  it("preserves explicit risk flags, organization unit, and template version lineage", () => {
    const resource = structuredClone(enterpriseSnapshot.templates[0].resource!);
    const result = runLocalApprovalRequestCreation({
      input: {
        requestType: "template_version",
        title: "Template Version Review",
        resourceType: "worksheet",
        subject: "science",
        riskFlags: ["Version update", "Rubric changed"],
        resource,
        organizationUnitId: "org_school_northview_middle",
        templateId: "template_water_cycle",
        templateTitle: "Water Cycle Template",
        templateVersion: 2,
        templateVersionId: "template_water_cycle_v2"
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      approvalId: "approval_template_version",
      createAuditLogEntry: auditEntry
    });

    expect(result.approval).toMatchObject({
      requestType: "template_version",
      organizationUnitId: "org_school_northview_middle",
      organizationUnitName: "Northview Middle School",
      riskFlags: ["Version update", "Rubric changed"],
      templateId: "template_water_cycle",
      templateTitle: "Water Cycle Template",
      templateVersion: 2,
      templateVersionId: "template_water_cycle_v2"
    });
    expect(result.auditLog[1]).toMatchObject({
      metadata: {
        requestType: "template_version",
        templateId: "template_water_cycle",
        templateVersion: 2,
        templateVersionId: "template_water_cycle_v2"
      }
    });
  });
});
