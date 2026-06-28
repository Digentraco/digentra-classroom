import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  hydrateEnterpriseTemplateAssignmentMutationResult,
  hydrateEnterpriseTemplateGovernanceMutationResult,
  hydrateEnterpriseTemplateMutationResult,
  hydrateEnterpriseTemplateRollbackMutationResult,
  hydrateEnterpriseTemplateVersionMutationResult
} from "./enterpriseTemplateGovernanceMutationResult";
import type { Assignment, EnterpriseSnapshot } from "./types";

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

  it("prepends snapshot-less Worker template publish mutation results", () => {
    const previousSnapshot = cloneSnapshot();
    const template = {
      ...previousSnapshot.templates[0],
      approved: true,
      approvedVersion: 1,
      approvedVersionId: "template_worker_publish_v1",
      currentVersionApprovalId: "approval_template_publish_001",
      currentVersionApprovalStatus: "approved" as const,
      currentVersionId: "template_worker_publish_v1",
      id: "template_worker_publish",
      sourceApprovalId: "approval_template_publish_001",
      title: "Worker published template",
      usageCount: 0,
      version: 1
    };

    const hydrated = hydrateEnterpriseTemplateMutationResult(previousSnapshot, {
      template
    });

    expect(hydrated.templates[0]).toEqual(template);
    expect(hydrated.templates.length).toBe(previousSnapshot.templates.length + 1);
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

  it("hydrates snapshot-less Worker template rollback mutation results without approval artifacts", () => {
    const previousSnapshot = cloneSnapshot();
    const existingTemplate = previousSnapshot.templates[0];
    const rolledBackAt = "2026-06-28T05:00:00.000Z";
    const rollbackTarget = {
      approved: true,
      changeSummary: "Initial publication.",
      createdAt: "2026-06-20T09:00:00.000Z",
      governanceStatus: "school_safe" as const,
      gradeBand: existingTemplate.gradeBand,
      id: `${existingTemplate.id}_v1`,
      lifecycleStatus: "published" as const,
      resourceType: existingTemplate.resourceType,
      subject: existingTemplate.subject,
      tags: existingTemplate.tags,
      templateId: existingTemplate.id,
      tenantId: previousSnapshot.tenant.id,
      title: existingTemplate.title,
      version: 1,
      visibility: existingTemplate.visibility
    };
    const template = {
      ...existingTemplate,
      approved: true,
      changeSummary: "Restore approved baseline.",
      currentVersionId: `${existingTemplate.id}_v${existingTemplate.version + 1}`,
      governanceNote: "Restore approved baseline.",
      governanceStatus: "school_safe" as const,
      lifecycleStatus: "published" as const,
      rollbackOfVersionId: rollbackTarget.id,
      version: existingTemplate.version + 1,
      versionCreatedAt: rolledBackAt,
      versionCreatedById: previousSnapshot.user.id,
      versionCreatedByName: previousSnapshot.user.name,
      versionHistory: [
        {
          approved: existingTemplate.approved,
          changeSummary: existingTemplate.changeSummary ?? "Previous version.",
          createdAt: rolledBackAt,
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
        },
        rollbackTarget
      ]
    };
    const lineage = {
      assignments: [],
      generatedAt: rolledBackAt,
      rollbackAvailable: true,
      template,
      tenantId: previousSnapshot.tenant.id,
      totalAssignments: 0,
      versions: [
        {
          ...rollbackTarget,
          id: template.currentVersionId,
          version: template.version
        },
        ...template.versionHistory
      ]
    };

    const hydrated = hydrateEnterpriseTemplateRollbackMutationResult(previousSnapshot, {
      lineage,
      template
    });

    expect(hydrated.template).toEqual(template);
    expect(hydrated.approval).toBeUndefined();
    expect(hydrated.lineage.template).toEqual(template);
    expect(hydrated.snapshot.templates.find((candidate) => candidate.id === template.id)).toEqual(template);
    expect(hydrated.snapshot.approvals).toBe(previousSnapshot.approvals);
    expect(hydrated.snapshot.reviewTasks).toBe(previousSnapshot.reviewTasks);
    expect(hydrated.snapshot.adminNotifications).toBe(previousSnapshot.adminNotifications);
  });

  it("rejects secret-bearing Worker template rollback mutation payloads", () => {
    const previousSnapshot = cloneSnapshot();
    const template = {
      ...previousSnapshot.templates[0],
      version: previousSnapshot.templates[0].version + 1
    };

    expect(() =>
      hydrateEnterpriseTemplateRollbackMutationResult(previousSnapshot, {
        lineage: {
          assignments: [],
          generatedAt: "2026-06-28T05:00:00.000Z",
          rollbackAvailable: true,
          template,
          tenantId: previousSnapshot.tenant.id,
          totalAssignments: 0,
          versions: []
        },
        template: {
          ...template,
          sessionToken: "dst1.secret"
        } as never
      })
    ).toThrow("Invalid enterprise template rollback mutation result.");
  });

  it("keeps full template assignment mutation snapshots authoritative when the API returns one", () => {
    const previousSnapshot = cloneSnapshot();
    const assignment = {
      ...previousSnapshot.assignments[0],
      id: "assign_worker_snapshot_authority",
      title: "Worker snapshot authoritative assignment"
    };
    const template = {
      ...previousSnapshot.templates[0],
      lastAssignedAt: "2026-06-28T06:00:00.000Z",
      usageCount: previousSnapshot.templates[0].usageCount + 1
    };
    const snapshot = {
      ...cloneSnapshot(),
      assignments: [assignment],
      templates: [template]
    };

    const hydrated = hydrateEnterpriseTemplateAssignmentMutationResult(previousSnapshot, {
      assignment,
      blockers: [],
      snapshot,
      status: "created",
      template,
      warnings: []
    });

    expect(hydrated.snapshot).toBe(snapshot);
    expect(hydrated.assignment).toBe(assignment);
    expect(hydrated.template).toBe(template);
  });

  it("hydrates snapshot-less Worker template assignment mutation results", () => {
    const previousSnapshot = cloneSnapshot();
    const existingAssignment = previousSnapshot.assignments[0];
    const existingTemplate = previousSnapshot.templates[0];
    const assignedAt = "2026-06-28T06:15:00.000Z";
    const assignment: Assignment = {
      ...existingAssignment,
      id: "assign_worker_template_assignment",
      classroomId: previousSnapshot.classrooms[0].id,
      deliveryReadiness: {
        approvalReady: true,
        blockers: [],
        dueDateReady: true,
        lmsReady: true,
        recommendedActions: [],
        resourceReady: true,
        status: "delivered",
        studentVisible: true,
        warnings: []
      },
      deliveryStatus: "delivered",
      dueAt: "2026-07-20T09:00:00.000Z",
      lmsSyncStatus: "synced",
      sourceTemplateId: existingTemplate.id,
      sourceTemplateVersion: existingTemplate.version,
      sourceTemplateVersionId: existingTemplate.currentVersionId,
      status: "assigned",
      studentVisible: true,
      title: "Worker assignment hydration"
    };
    const template = {
      ...existingTemplate,
      lastAssignedAt: assignedAt,
      lastAssignedByName: previousSnapshot.user.name,
      lastAssignedClassroomId: assignment.classroomId,
      usageCount: existingTemplate.usageCount + 1
    };

    const hydrated = hydrateEnterpriseTemplateAssignmentMutationResult(previousSnapshot, {
      assignment,
      blockers: [],
      status: "created",
      template,
      warnings: ["LMS sync was queued for background confirmation."]
    });

    expect(hydrated.assignment).toEqual(assignment);
    expect(hydrated.template).toEqual(template);
    expect(hydrated.status).toBe("created");
    expect(hydrated.blockers).toEqual([]);
    expect(hydrated.warnings).toEqual(["LMS sync was queued for background confirmation."]);
    expect(hydrated.snapshot.assignments[0]).toEqual(assignment);
    expect(hydrated.snapshot.assignments.filter((item) => item.id === assignment.id)).toHaveLength(1);
    expect(hydrated.snapshot.templates.find((candidate) => candidate.id === template.id)).toEqual(template);
    expect(hydrated.snapshot.tenant).toBe(previousSnapshot.tenant);
    expect(hydrated.snapshot.user).toBe(previousSnapshot.user);
  });

  it("rejects malformed or secret-bearing Worker template assignment payloads", () => {
    const previousSnapshot = cloneSnapshot();
    const assignment = {
      ...previousSnapshot.assignments[0],
      id: "assign_worker_template_assignment"
    };
    const template = previousSnapshot.templates[0];

    expect(() =>
      hydrateEnterpriseTemplateAssignmentMutationResult(previousSnapshot, {
        assignment: {
          ...assignment,
          connectionString: "postgres://secret"
        } as never,
        blockers: [],
        status: "created",
        template,
        warnings: []
      })
    ).toThrow("Invalid enterprise template assignment mutation result.");

    expect(() =>
      hydrateEnterpriseTemplateAssignmentMutationResult(previousSnapshot, {
        assignment: {
          ...assignment,
          deliveryReadiness: {
            ...assignment.deliveryReadiness,
            sessionToken: "dst1.secret"
          }
        } as never,
        blockers: [],
        status: "created",
        template,
        warnings: []
      })
    ).toThrow("Invalid enterprise template assignment mutation result.");

    expect(() =>
      hydrateEnterpriseTemplateAssignmentMutationResult(previousSnapshot, {
        assignment,
        blockers: [],
        status: "created",
        template: {
          ...template,
          webhookSecret: "should-not-render"
        } as never,
        warnings: []
      })
    ).toThrow("Invalid enterprise template assignment mutation result.");
  });
});
