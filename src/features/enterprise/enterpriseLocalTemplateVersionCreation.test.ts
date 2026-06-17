import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import { runLocalTemplateVersionCreation } from "./enterpriseLocalTemplateVersionCreation";
import {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-16T12:00:00.000Z";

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

describe("enterprise local template version creation", () => {
  it("creates a governed template version with approval, review task, notification, and lineage", () => {
    const result = runLocalTemplateVersionCreation({
      input: {
        id: "template_001",
        title: "The Water Cycle Worksheet Template - Revision",
        governanceNote: "Add extended vocabulary support before next assignment window.",
        tags: ["worksheet", "science", "rubric ready", "revision"],
        reviewDueAt: "2026-07-01T00:00:00.000Z",
        changeSummary: "Expanded vocabulary and teacher guidance."
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });
    const template = result.snapshot.templates.find((item) => item.id === "template_001");
    const approval = result.snapshot.approvals[0];
    const reviewTask = result.snapshot.reviewTasks.find((item) => item.approvalId === approval.id);
    const notification = result.snapshot.adminNotifications.find(
      (item) => item.entityType === "review_task" && item.entityId === reviewTask?.id
    );

    expect(result.template).toBe(template);
    expect(template).toMatchObject({
      title: "The Water Cycle Worksheet Template - Revision",
      version: 2,
      currentVersionId: "template_001_v2",
      currentVersionApprovalId: approval.id,
      currentVersionApprovalStatus: "pending",
      lifecycleStatus: "needs_review",
      governanceStatus: "needs_review",
      approved: false,
      governanceNote: "Add extended vocabulary support before next assignment window.",
      tags: ["worksheet", "science", "rubric ready", "revision"],
      reviewDueAt: "2026-07-01T00:00:00.000Z",
      changeSummary: "Expanded vocabulary and teacher guidance.",
      versionCreatedAt: now,
      versionCreatedById: enterpriseSnapshot.user.id,
      versionCreatedByName: enterpriseSnapshot.user.name
    });
    expect(template?.versionHistory?.map((version) => version.version)).toEqual([1, 0]);
    expect(template?.versionHistory?.[0]).toMatchObject({
      id: "tmplver_water_cycle_v1",
      version: 1,
      changeSummary: "Rubric-ready template metadata approved for assignment pipeline.",
      createdAt: now,
      createdById: enterpriseSnapshot.user.id,
      createdByName: enterpriseSnapshot.user.name
    });
    expect(approval).toMatchObject({
      requestType: "template_version",
      title: "The Water Cycle Worksheet Template - Revision v2 Template Review",
      requesterId: enterpriseSnapshot.user.id,
      status: "pending",
      templateId: "template_001",
      templateVersion: 2,
      templateVersionId: "template_001_v2",
      riskFlags: [
        "Template version requires curriculum governance review",
        "Rubric and standards alignment attached"
      ]
    });
    expect(result.approval).toStrictEqual(approval);
    expect(reviewTask).toMatchObject({
      approvalId: approval.id,
      approvalRequestType: "template_version",
      sourceTemplateId: "template_001",
      sourceTemplateVersion: 2,
      sourceTemplateVersionId: "template_001_v2"
    });
    expect(notification).toMatchObject({
      category: "review_queue",
      entityType: "review_task",
      entityId: reviewTask?.id
    });
    expect(result.auditLog.map((entry) => entry.action).slice(0, 3)).toEqual([
      "review.task.created",
      "approval.submitted",
      "template.version.created"
    ]);
    expect(result.auditLog[2]).toMatchObject({
      entityType: "template",
      entityId: "template_001",
      metadata: {
        fromVersion: 1,
        toVersion: 2,
        previousVersionId: "tmplver_water_cycle_v1",
        currentVersionId: "template_001_v2",
        approvalId: approval.id
      }
    });
    expect(result.lineage.template.id).toBe("template_001");
    expect(result.lineage.versions.map((version) => version.version)).toEqual([2, 1, 0]);
  });

  it("falls back to existing title, tags, review date, and governance copy when optional fields are absent", () => {
    const result = runLocalTemplateVersionCreation({
      input: {
        id: "template_002",
        changeSummary: "Clarified exit-ticket instructions."
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.template).toMatchObject({
      title: "Exit Ticket - 3 Questions",
      version: 2,
      currentVersionId: "template_002_v2",
      lifecycleStatus: "needs_review",
      governanceStatus: "needs_review",
      governanceNote: "New template version is pending curriculum governance review.",
      tags: ["exit ticket", "district", "quick check"],
      reviewDueAt: "2026-12-01T00:00:00.000Z",
      changeSummary: "Clarified exit-ticket instructions."
    });
    expect(result.approval).toMatchObject({
      title: "Exit Ticket - 3 Questions v2 Template Review",
      reviewerNote: "Review this template version before it can be assigned again.",
      riskFlags: ["Template version requires curriculum governance review"]
    });
  });

  it("rejects missing and archived templates", () => {
    expect(() =>
      runLocalTemplateVersionCreation({
        input: {
          id: "missing_template",
          changeSummary: "No-op"
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("Template was not found.");

    const archivedSnapshot = snapshot();
    archivedSnapshot.templates = archivedSnapshot.templates.map((template) =>
      template.id === "template_003"
        ? {
            ...template,
            lifecycleStatus: "archived"
          }
        : template
    );

    expect(() =>
      runLocalTemplateVersionCreation({
        input: {
          id: "template_003",
          changeSummary: "Attempt archived edit."
        },
        snapshot: archivedSnapshot,
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow(EnterpriseApiError);
    expect(() =>
      runLocalTemplateVersionCreation({
        input: {
          id: "template_003",
          changeSummary: "Attempt archived edit."
        },
        snapshot: archivedSnapshot,
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("Archived templates cannot receive new versions.");
  });
});
