import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  hydrateEnterpriseTemplateGovernanceMutationResult,
  hydrateEnterpriseTemplateMutationResult,
  hydrateEnterpriseTemplateVersionMutationResult
} from "./enterpriseTemplateGovernanceMutationResult";
import type { EnterpriseSnapshot } from "./types";

function cloneSnapshot(): EnterpriseSnapshot {
  return structuredClone(enterpriseSnapshot);
}

describe("hydrate enterprise template governance mutation result", () => {
  it("keeps full mutation snapshots authoritative when the API returns one", () => {
    const previousSnapshot = cloneSnapshot();
    const template = {
      ...previousSnapshot.templates[0],
      governanceStatus: "needs_review" as const
    };
    const snapshot = {
      ...cloneSnapshot(),
      templates: [template]
    };

    expect(
      hydrateEnterpriseTemplateGovernanceMutationResult(previousSnapshot, {
        snapshot,
        template
      })
    ).toBe(snapshot);
  });

  it("hydrates snapshot-less Worker template governance mutation results", () => {
    const previousSnapshot = cloneSnapshot();
    const existingTemplate = previousSnapshot.templates[0];
    const template = {
      ...existingTemplate,
      governanceNote: "District review completed.",
      governanceStatus: "school_safe" as const,
      tags: ["science", "district"],
      version: existingTemplate.version + 1
    };

    const hydrated = hydrateEnterpriseTemplateGovernanceMutationResult(previousSnapshot, {
      template
    });

    expect(hydrated.templates.find((candidate) => candidate.id === template.id)).toEqual(template);
    expect(hydrated.templates.length).toBe(previousSnapshot.templates.length);
    expect(hydrated.tenant).toBe(previousSnapshot.tenant);
    expect(hydrated.user).toBe(previousSnapshot.user);
  });

  it("hydrates snapshot-less Worker template use mutation results", () => {
    const previousSnapshot = cloneSnapshot();
    const existingTemplate = previousSnapshot.templates[0];
    const template = {
      ...existingTemplate,
      lastUsedAt: "2026-06-28T04:00:00.000Z",
      lastUsedByName: "Northview Teacher",
      usageCount: existingTemplate.usageCount + 1
    };

    const hydrated = hydrateEnterpriseTemplateMutationResult(previousSnapshot, {
      template
    });

    expect(hydrated.templates.find((candidate) => candidate.id === template.id)).toEqual(template);
    expect(hydrated.templates.length).toBe(previousSnapshot.templates.length);
    expect(hydrated.tenant).toBe(previousSnapshot.tenant);
    expect(hydrated.user).toBe(previousSnapshot.user);
  });

  it("rejects malformed or secret-bearing Worker template governance payloads", () => {
    const previousSnapshot = cloneSnapshot();
    const existingTemplate = previousSnapshot.templates[0];

    expect(() =>
      hydrateEnterpriseTemplateGovernanceMutationResult(previousSnapshot, {
        template: {
          ...existingTemplate,
          connectionString: "postgres://secret"
        } as never
      })
    ).toThrow("Invalid enterprise template governance mutation result.");

    expect(() =>
      hydrateEnterpriseTemplateGovernanceMutationResult(previousSnapshot, {
        template: {
          ...existingTemplate,
          resource: {
            id: "resource_secret",
            sessionToken: "dst1.secret"
          }
        } as never
      })
    ).toThrow("Invalid enterprise template governance mutation result.");
  });

  it("hydrates snapshot-less Worker template version mutation results", () => {
    const previousSnapshot = cloneSnapshot();
    const existingTemplate = previousSnapshot.templates[0];
    const createdAt = "2026-06-28T04:20:00.000Z";
    const template = {
      ...existingTemplate,
      approved: false,
      changeSummary: "Adds the district rubric alignment.",
      currentVersionApprovalId: "approval_tplver_001",
      currentVersionApprovalStatus: "pending" as const,
      currentVersionId: `${existingTemplate.id}_v${existingTemplate.version + 1}`,
      governanceStatus: "needs_review" as const,
      lifecycleStatus: "needs_review" as const,
      version: existingTemplate.version + 1,
      versionCreatedAt: createdAt,
      versionCreatedById: previousSnapshot.user.id,
      versionCreatedByName: previousSnapshot.user.name,
      versionHistory: [
        {
          approved: existingTemplate.approved,
          changeSummary: existingTemplate.changeSummary ?? "Previous version.",
          createdAt,
          governanceStatus: existingTemplate.governanceStatus,
          gradeBand: existingTemplate.gradeBand,
          id: existingTemplate.currentVersionId ?? `${existingTemplate.id}_v${existingTemplate.version}`,
          lifecycleStatus: existingTemplate.lifecycleStatus,
          resourceType: existingTemplate.resourceType,
          subject: existingTemplate.subject,
          tags: existingTemplate.tags,
          templateId: existingTemplate.id,
          tenantId: previousSnapshot.tenant.id,
          title: existingTemplate.title,
          version: existingTemplate.version,
          visibility: existingTemplate.visibility
        }
      ]
    };
    const approval = {
      id: "approval_tplver_001",
      requestType: "template_version" as const,
      requesterId: previousSnapshot.user.id,
      requesterName: previousSnapshot.user.name,
      resourceType: template.resourceType,
      riskFlags: ["Template version requires curriculum governance review"],
      status: "pending" as const,
      subject: template.subject,
      submittedAt: createdAt,
      templateId: template.id,
      templateTitle: template.title,
      templateVersion: template.version,
      templateVersionId: template.currentVersionId,
      tenantId: previousSnapshot.tenant.id,
      title: `${template.title} v${template.version} Template Review`
    };
    const reviewTask = {
      approvalId: approval.id,
      approvalRequestType: "template_version" as const,
      assignedRole: "curriculum_lead" as const,
      createdAt,
      dueAt: "2026-06-29T04:20:00.000Z",
      id: "task_review_approval_tplver_001",
      priority: "urgent" as const,
      slaHours: 24,
      sourceTemplateId: template.id,
      sourceTemplateVersion: template.version,
      sourceTemplateVersionId: template.currentVersionId,
      status: "open" as const,
      taskType: "template_version_approval" as const,
      tenantId: previousSnapshot.tenant.id,
      title: `Review ${template.title} v${template.version}`
    };
    const adminNotification = {
      category: "review_queue" as const,
      createdAt,
      entityId: reviewTask.id,
      entityType: "review_task" as const,
      id: "notification_review_approval_tplver_001",
      message: "Template version review is waiting.",
      severity: "critical" as const,
      status: "unread" as const,
      tenantId: previousSnapshot.tenant.id,
      title: "Curriculum review SLA needs attention"
    };
    const lineage = {
      assignments: [],
      generatedAt: createdAt,
      rollbackAvailable: true,
      template,
      tenantId: previousSnapshot.tenant.id,
      totalAssignments: 0,
      versions: template.versionHistory
    };

    const hydrated = hydrateEnterpriseTemplateVersionMutationResult(previousSnapshot, {
      adminNotification,
      approval,
      lineage,
      reviewTask,
      template
    });

    expect(hydrated.template).toEqual(template);
    expect(hydrated.approval).toEqual(approval);
    expect(hydrated.lineage.template).toEqual(template);
    expect(hydrated.snapshot.templates.find((candidate) => candidate.id === template.id)).toEqual(template);
    expect(hydrated.snapshot.approvals[0]).toEqual(approval);
    expect(hydrated.snapshot.reviewTasks[0]).toEqual(reviewTask);
    expect(hydrated.snapshot.adminNotifications[0]).toEqual(adminNotification);
    expect(hydrated.snapshot.tenant).toBe(previousSnapshot.tenant);
    expect(hydrated.snapshot.user).toBe(previousSnapshot.user);
  });

  it("rejects secret-bearing Worker template version mutation payloads", () => {
    const previousSnapshot = cloneSnapshot();
    const template = {
      ...previousSnapshot.templates[0],
      version: previousSnapshot.templates[0].version + 1
    };

    expect(() =>
      hydrateEnterpriseTemplateVersionMutationResult(previousSnapshot, {
        approval: {
          id: "approval_tplver_001",
          requestType: "template_version",
          requesterName: previousSnapshot.user.name,
          resourceType: template.resourceType,
          riskFlags: [],
          status: "pending",
          subject: template.subject,
          submittedAt: "2026-06-28T04:20:00.000Z",
          title: "Secret-bearing approval",
          webhookSecret: "should-not-render"
        } as never,
        lineage: {
          assignments: [],
          generatedAt: "2026-06-28T04:20:00.000Z",
          rollbackAvailable: true,
          template,
          tenantId: previousSnapshot.tenant.id,
          totalAssignments: 0,
          versions: []
        },
        template
      })
    ).toThrow("Invalid enterprise template version mutation result.");
  });
});
