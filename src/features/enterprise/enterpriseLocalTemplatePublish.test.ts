import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { runLocalTemplatePublish } from "./enterpriseLocalTemplatePublish";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  ApprovalRequest,
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-16T22:00:00.000Z";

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

function approvedResourceApproval(overrides: Partial<ApprovalRequest> = {}): ApprovalRequest {
  return {
    id: "approval_publish_template",
    tenantId: enterpriseSnapshot.tenant.id,
    requestType: "resource",
    title: "Water Cycle Resource Approval",
    requesterName: enterpriseSnapshot.user.name,
    resourceType: "worksheet",
    subject: "science",
    status: "approved",
    submittedAt: "2026-06-15T10:00:00.000Z",
    organizationUnitId: "org_school_northview_elementary",
    organizationUnitName: "Northview Elementary",
    riskFlags: [],
    resource: structuredClone(enterpriseSnapshot.templates[0].resource!),
    ...overrides
  };
}

describe("enterprise local template publish", () => {
  it("publishes approved resource approvals into reusable template library entries", () => {
    const baseSnapshot = snapshot();
    baseSnapshot.approvals = [approvedResourceApproval(), ...baseSnapshot.approvals];

    const result = runLocalTemplatePublish({
      input: {
        approvalId: "approval_publish_template",
        title: "Published Water Cycle Template",
        gradeBand: "Grade 4",
        visibility: "school"
      },
      snapshot: baseSnapshot,
      auditLog: [],
      now,
      templateId: "template_published_water_cycle",
      createAuditLogEntry: auditEntry
    });
    const template = result.snapshot.templates[0];

    expect(template).toMatchObject({
      id: "template_published_water_cycle",
      tenantId: enterpriseSnapshot.tenant.id,
      title: "Published Water Cycle Template",
      version: 1,
      currentVersionId: "template_published_water_cycle_v1",
      resourceType: "worksheet",
      subject: "science",
      gradeBand: "Grade 4",
      visibility: "school",
      lifecycleStatus: "published",
      governanceStatus: "school_safe",
      organizationUnitId: "org_school_northview_elementary",
      organizationUnitName: "Northview Elementary",
      approved: true,
      sourceApprovalId: "approval_publish_template",
      currentVersionApprovalStatus: "approved",
      approvedVersionId: "template_published_water_cycle_v1",
      approvedVersion: 1,
      sourceResourceId: enterpriseSnapshot.templates[0].resource?.id,
      usageCount: 0,
      tags: ["worksheet", "science", "Grade 4"],
      provenanceSummary: `Approved through review workflow and published by ${enterpriseSnapshot.user.name}.`,
      reviewDueAt: "2026-12-13T22:00:00.000Z",
      standardIds: [],
      versionHistory: [],
      changeSummary: "Initial approved template publication.",
      versionCreatedAt: now,
      versionCreatedById: enterpriseSnapshot.user.id,
      versionCreatedByName: enterpriseSnapshot.user.name,
      createdAt: now,
      createdById: enterpriseSnapshot.user.id,
      createdByName: enterpriseSnapshot.user.name
    });
    expect(template.resource).toStrictEqual(enterpriseSnapshot.templates[0].resource);
    expect(result.auditLog[0]).toMatchObject({
      action: "template.published",
      entityType: "template",
      entityId: "template_published_water_cycle",
      metadata: {
        approvalId: "approval_publish_template",
        visibility: "school",
        organizationUnitId: "org_school_northview_elementary",
        resourceId: enterpriseSnapshot.templates[0].resource?.id
      }
    });
  });

  it("falls back to district organization unit for district templates", () => {
    const baseSnapshot = snapshot();
    baseSnapshot.approvals = [
      approvedResourceApproval({
        id: "approval_district_template",
        organizationUnitId: undefined,
        organizationUnitName: undefined
      }),
      ...baseSnapshot.approvals
    ];

    const result = runLocalTemplatePublish({
      input: {
        approvalId: "approval_district_template",
        title: "District Water Cycle Template",
        gradeBand: "Grade 4",
        visibility: "district"
      },
      snapshot: baseSnapshot,
      auditLog: [],
      now,
      templateId: "template_district_water_cycle",
      createAuditLogEntry: auditEntry
    });

    expect(result.snapshot.templates[0]).toMatchObject({
      organizationUnitId: "org_district_northview",
      organizationUnitName: "Northview District",
      visibility: "district"
    });
  });

  it("rejects approvals that are missing, not approved, resource-less, or policy-blocked", () => {
    expect(() =>
      runLocalTemplatePublish({
        input: {
          approvalId: "missing_approval",
          title: "Missing",
          gradeBand: "Grade 4",
          visibility: "school"
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("Only approved resources with attachments can be published.");

    const pendingSnapshot = snapshot();
    pendingSnapshot.approvals = [
      approvedResourceApproval({
        id: "approval_pending_template",
        status: "pending"
      }),
      ...pendingSnapshot.approvals
    ];

    expect(() =>
      runLocalTemplatePublish({
        input: {
          approvalId: "approval_pending_template",
          title: "Pending",
          gradeBand: "Grade 4",
          visibility: "school"
        },
        snapshot: pendingSnapshot,
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow(EnterpriseApiError);

    const blockedSnapshot = snapshot();
    blockedSnapshot.approvals = [approvedResourceApproval(), ...blockedSnapshot.approvals];
    blockedSnapshot.policyViolations = [
      {
        id: "violation_template_publish",
        tenantId: enterpriseSnapshot.tenant.id,
        decisionId: "decision_template_publish",
        action: "template.publish",
        severity: "critical",
        status: "open",
        actorId: enterpriseSnapshot.user.id,
        actorName: enterpriseSnapshot.user.name,
        entityType: "approval",
        entityId: "approval_publish_template",
        reasons: ["Template publishing is blocked until approval evidence is reviewed."],
        createdAt: now
      }
    ];

    expect(() =>
      runLocalTemplatePublish({
        input: {
          approvalId: "approval_publish_template",
          title: "Blocked",
          gradeBand: "Grade 4",
          visibility: "school"
        },
        snapshot: blockedSnapshot,
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("Compliance gate blocked template publish:");
  });
});
