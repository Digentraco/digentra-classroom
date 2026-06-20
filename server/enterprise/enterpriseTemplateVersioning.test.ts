import { describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  ApprovalRequest,
  AuditLogEntry,
  EnterpriseSnapshot,
  TemplateLineageReport,
  TemplateLibraryItem
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  applyTemplateVersionCreationStatePatch,
  applyTemplateVersionRollbackSnapshotPatch,
  applyTemplateVersionCreationSnapshotPatch,
  buildTemplateVersionRollbackArtifacts,
  buildTemplateVersionCreationArtifacts,
  buildTemplateVersionCreationAuditPayloads,
  captureTemplateVersion,
  runTemplateVersionCreationWorkflow,
  runTemplateVersionRollbackWorkflow,
  templateVersionRollbackAuditMetadata,
  type TemplateVersionRollbackWorkflowDependencies,
  templateVersionId
} from "./enterpriseTemplateVersioning";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function template(overrides: Partial<TemplateLibraryItem> = {}): TemplateLibraryItem {
  return {
    ...clone(enterpriseSnapshot.templates[0]),
    approved: true,
    changeSummary: "Published template version.",
    currentVersionApprovalId: "approval_v2",
    currentVersionApprovalStatus: "approved",
    currentVersionId: "template_unit_v2",
    governanceStatus: "school_safe",
    id: "template_unit",
    lifecycleStatus: "published",
    tags: ["science", "rubric ready"],
    tenantId: enterpriseSnapshot.tenant.id,
    title: "Water Cycle Pack",
    version: 2,
    versionHistory: [
      {
        ...clone(enterpriseSnapshot.templates[0]),
        approved: true,
        changeSummary: "Initial publication.",
        createdAt: "2026-06-14T00:00:00.000Z",
        id: "template_unit_v1",
        templateId: "template_unit",
        version: 1
      }
    ],
    ...overrides
  } as TemplateLibraryItem;
}

function reviewTaskArtifacts(approval: ApprovalRequest) {
  return {
    notification: {
      category: "review_queue",
      createdAt: approval.submittedAt,
      entityId: `task_${approval.id}`,
      entityType: "review_task",
      id: `notification_${approval.id}`,
      message: "Template version review queued.",
      severity: "critical",
      status: "unread",
      tenantId: approval.tenantId ?? enterpriseSnapshot.tenant.id,
      title: "Review queued"
    },
    task: {
      approvalId: approval.id,
      approvalRequestType: "template_version",
      assignedRole: "curriculum_lead",
      createdAt: approval.submittedAt,
      dueAt: "2026-06-16T12:00:00.000Z",
      id: `task_${approval.id}`,
      priority: "urgent",
      slaHours: 24,
      status: "open",
      taskType: "template_version_approval",
      tenantId: approval.tenantId,
      title: `Review ${approval.title}`
    }
  } as const;
}

describe("enterprise template versioning", () => {
  it("captures template snapshots with deterministic version ids", () => {
    const snapshot = captureTemplateVersion(template(), {
      actor: {
        id: "admin_unit",
        name: "Aylin Demir",
        tenantId: enterpriseSnapshot.tenant.id
      },
      changeSummary: " Snapshot before v3. ",
      now: "2026-06-15T12:00:00.000Z"
    });

    expect(templateVersionId("template_unit", 3)).toBe("template_unit_v3");
    expect(snapshot).toMatchObject({
      approved: true,
      changeSummary: "Snapshot before v3.",
      createdById: "admin_unit",
      createdByName: "Aylin Demir",
      id: "template_unit_v2",
      standardIds: expect.any(Array),
      templateId: "template_unit",
      version: 2
    });
  });

  it("builds pending version review artifacts and audit metadata", () => {
    const sourceTemplate = template();
    const artifacts = buildTemplateVersionCreationArtifacts({
      actor: {
        id: "admin_unit",
        name: "Aylin Demir",
        tenantId: enterpriseSnapshot.tenant.id
      },
      approvalId: "approval_tplver_unit",
      createInput: {
        changeSummary: " Add condensation practice. ",
        governanceNote: " Needs curriculum lead review. ",
        id: "template_unit",
        reviewDueAt: "2026-07-01T00:00:00.000Z",
        tags: [" science ", " rubric ready "],
        title: " Water Cycle Review Pack "
      },
      now: "2026-06-15T12:00:00.000Z",
      reviewTaskArtifactsFactory: reviewTaskArtifacts,
      template: sourceTemplate
    });
    const snapshot = {
      ...clone(enterpriseSnapshot),
      adminNotifications: [],
      approvals: [],
      reviewTasks: [],
      templates: [sourceTemplate]
    } as EnterpriseSnapshot;
    const patched = applyTemplateVersionCreationSnapshotPatch({
      approval: artifacts.approval,
      nextTemplate: artifacts.nextTemplate,
      reviewTaskArtifacts: artifacts.reviewTaskArtifacts,
      snapshot,
      templateId: sourceTemplate.id
    });
    const auditPayloads = buildTemplateVersionCreationAuditPayloads({
      approval: artifacts.approval,
      currentVersionId: artifacts.currentVersionId,
      nextTemplate: artifacts.nextTemplate,
      nextVersion: artifacts.nextVersion,
      previousTemplate: sourceTemplate,
      previousVersion: artifacts.previousVersion,
      reviewTaskArtifacts: artifacts.reviewTaskArtifacts
    });

    expect(artifacts.approval).toMatchObject({
      id: "approval_tplver_unit",
      requestType: "template_version",
      reviewerNote: "Needs curriculum lead review.",
      templateId: "template_unit",
      templateVersion: 3,
      templateVersionId: "template_unit_v3",
      title: "Water Cycle Review Pack v3 Template Review"
    });
    expect(artifacts.approval.riskFlags).toContain("Rubric and standards alignment attached");
    expect(artifacts.nextTemplate).toMatchObject({
      approved: false,
      changeSummary: "Add condensation practice.",
      currentVersionApprovalId: "approval_tplver_unit",
      currentVersionApprovalStatus: "pending",
      currentVersionId: "template_unit_v3",
      governanceNote: "Needs curriculum lead review.",
      governanceStatus: "needs_review",
      lifecycleStatus: "needs_review",
      tags: ["science", "rubric ready"],
      title: "Water Cycle Review Pack",
      version: 3
    });
    expect(artifacts.nextTemplate.versionHistory?.map((version) => version.version)).toEqual([2, 1]);
    expect(patched.approvals[0].id).toBe("approval_tplver_unit");
    expect(patched.reviewTasks[0].id).toBe("task_approval_tplver_unit");
    expect(patched.adminNotifications[0].id).toBe("notification_approval_tplver_unit");
    expect(patched.templates[0].currentVersionId).toBe("template_unit_v3");
    expect(auditPayloads).toEqual({
      approvalSubmittedMetadata: {
        organizationUnitId: sourceTemplate.organizationUnitId ?? null,
        requestType: "template_version",
        templateId: "template_unit",
        templateVersion: 3,
        templateVersionId: "template_unit_v3"
      },
      reviewTaskCreatedMetadata: {
        approvalId: "approval_tplver_unit",
        dueAt: "2026-06-16T12:00:00.000Z",
        priority: "urgent",
        requestType: "template_version"
      },
      templateVersionCreatedMetadata: {
        approvalId: "approval_tplver_unit",
        currentVersionId: "template_unit_v3",
        fromVersion: 2,
        previousVersionId: "template_unit_v2",
        toVersion: 3
      }
    });
    const auditEntries: AuditLogEntry[] = [
      {
        id: "audit_review_task",
        actorId: "admin_unit",
        actorName: "Aylin Demir",
        actorRoles: ["curriculum_lead"],
        action: "review.task.created",
        entityType: "review_task",
        entityId: artifacts.reviewTaskArtifacts.task.id,
        createdAt: "2026-06-15T12:00:00.000Z",
        metadata: auditPayloads.reviewTaskCreatedMetadata
      },
      {
        id: "audit_approval",
        actorId: "admin_unit",
        actorName: "Aylin Demir",
        actorRoles: ["curriculum_lead"],
        action: "approval.submitted",
        entityType: "approval",
        entityId: artifacts.approval.id,
        createdAt: "2026-06-15T12:00:00.000Z",
        metadata: auditPayloads.approvalSubmittedMetadata
      }
    ];
    const patchedState = applyTemplateVersionCreationStatePatch({
      auditEntries,
      creation: artifacts,
      state: {
        schemaVersion: 1,
        updatedAt: "2026-06-15T12:00:00.000Z",
        snapshot,
        auditLog: []
      },
      templateId: sourceTemplate.id
    });

    expect(patchedState.auditLog).toEqual(auditEntries);
    expect(patchedState.snapshot.approvals[0].id).toBe("approval_tplver_unit");
    expect(patchedState.snapshot.templates[0].currentVersionId).toBe("template_unit_v3");
  });

  it("builds rollback artifacts from a historical template version", () => {
    const sourceTemplate = template({
      versionHistory: [
        {
          ...clone(enterpriseSnapshot.templates[0]),
          approved: true,
          changeSummary: "Initial publication.",
          createdAt: "2026-06-14T00:00:00.000Z",
          id: "template_unit_v1",
          standardIds: ["std_one", "std_two", "std_one"],
          tags: ["original"],
          templateId: "template_unit",
          title: "Original Water Cycle Pack",
          version: 1
        },
        {
          ...clone(enterpriseSnapshot.templates[0]),
          approved: true,
          changeSummary: "Published template version.",
          createdAt: "2026-06-15T00:00:00.000Z",
          id: "template_unit_v2",
          templateId: "template_unit",
          version: 2
        }
      ]
    });
    const rollbackTarget = sourceTemplate.versionHistory?.[0];

    if (!rollbackTarget) {
      throw new Error("Expected rollback target fixture.");
    }

    const artifacts = buildTemplateVersionRollbackArtifacts({
      actor: {
        id: "admin_unit",
        name: "Aylin Demir",
        tenantId: enterpriseSnapshot.tenant.id
      },
      now: "2026-06-16T12:00:00.000Z",
      rollbackInput: {
        id: sourceTemplate.id,
        rollbackNote: " Restore original classroom-safe version. ",
        versionId: rollbackTarget.id
      },
      rollbackTarget,
      template: sourceTemplate
    });
    const patched = applyTemplateVersionRollbackSnapshotPatch({
      nextTemplate: artifacts.nextTemplate,
      snapshot: {
        ...clone(enterpriseSnapshot),
        templates: [sourceTemplate]
      } as EnterpriseSnapshot,
      templateId: sourceTemplate.id
    });

    expect(artifacts.nextTemplate).toMatchObject({
      approved: true,
      changeSummary: "Restore original classroom-safe version.",
      currentVersionId: "template_unit_v3",
      governanceNote: "Restore original classroom-safe version.",
      rollbackOfVersionId: "template_unit_v1",
      tags: ["original"],
      title: "Original Water Cycle Pack",
      version: 3,
      versionCreatedById: "admin_unit",
      versionCreatedByName: "Aylin Demir"
    });
    expect(artifacts.nextTemplate.standardIds).toEqual(["std_one", "std_two"]);
    expect(artifacts.nextTemplate.versionHistory?.map((version) => version.version)).toEqual([2, 1]);
    expect(patched.templates[0]).toBe(artifacts.nextTemplate);
    expect(
      templateVersionRollbackAuditMetadata({
        nextVersion: artifacts.nextVersion,
        previousTemplate: sourceTemplate,
        previousVersion: artifacts.previousVersion,
        rollbackTarget
      })
    ).toEqual({
      fromVersion: 2,
      previousVersionId: "template_unit_v2",
      rollbackTargetVersion: 1,
      rollbackTargetVersionId: "template_unit_v1",
      toVersion: 3
    });
  });

  it("runs template version creation workflow with audit and lineage dependencies", async () => {
    const sourceTemplate = template();
    let state: EnterpriseStateFile = {
      schemaVersion: 1,
      updatedAt: "2026-06-15T12:00:00.000Z",
      snapshot: {
        ...clone(enterpriseSnapshot),
        adminNotifications: [],
        approvals: [],
        reviewTasks: [],
        templates: [sourceTemplate]
      } as EnterpriseSnapshot,
      auditLog: []
    };
    const actor = {
      id: "admin_unit",
      name: "Aylin Demir",
      tenantId: enterpriseSnapshot.tenant.id
    };
    const result = await runTemplateVersionCreationWorkflow({
      actor,
      request: {
        changeSummary: " Add updated answer key. ",
        governanceNote: " Needs reviewer.",
        id: sourceTemplate.id,
        title: " Updated Water Cycle Pack "
      },
      dependencies: {
        assertTenantScoped: () => undefined,
        buildTemplateLineageReport: (_state, savedTemplate) => ({
          tenantId: enterpriseSnapshot.tenant.id,
          generatedAt: "2026-06-15T12:00:00.000Z",
          template: savedTemplate,
          versions: [],
          assignments: [],
          totalAssignments: 0,
          rollbackAvailable: Boolean(savedTemplate.versionHistory?.length)
        }) as TemplateLineageReport,
        createAuditLogEntry: (_actor, action, entityType, entityId, metadata) => ({
          id: `audit_${action}`,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: ["curriculum_lead"],
          action,
          entityType,
          entityId,
          createdAt: "2026-06-15T12:00:00.000Z",
          metadata
        }),
        createReviewTaskArtifacts: reviewTaskArtifacts,
        isTemplateVisibleToActor: () => true,
        loadState: async () => state,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      }
    });

    expect(result.template).toMatchObject({
      approved: false,
      changeSummary: "Add updated answer key.",
      currentVersionApprovalStatus: "pending",
      governanceStatus: "needs_review",
      lifecycleStatus: "needs_review",
      title: "Updated Water Cycle Pack",
      version: 3
    });
    expect(result.approval).toBeDefined();
    const approval = result.approval!;
    expect(approval).toMatchObject({
      requestType: "template_version",
      templateId: sourceTemplate.id,
      templateVersion: 3
    });
    expect(result.lineage).toMatchObject({
      template: {
        version: 3
      },
      rollbackAvailable: true,
      tenantId: enterpriseSnapshot.tenant.id
    });
    expect(state.auditLog.map((entry) => entry.action)).toEqual([
      "review.task.created",
      "approval.submitted",
      "template.version.created"
    ]);
    expect(state.snapshot.approvals[0].id).toBe(approval.id);
    expect(state.snapshot.reviewTasks[0].approvalId).toBe(approval.id);
  });

  it("rejects malformed template version creation input before state access", async () => {
    const actor = {
      id: "admin_unit",
      name: "Aylin Demir",
      tenantId: enterpriseSnapshot.tenant.id
    };
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid template version input");
    });
    const updateState = vi.fn(async () => {
      throw new Error("updateState should not run for invalid template version input");
    });
    const assertTenantScoped = vi.fn();

    await expect(
      runTemplateVersionCreationWorkflow({
        actor,
        dependencies: {
          assertTenantScoped,
          buildTemplateLineageReport: () => {
            throw new Error("lineage should not run for invalid template version input");
          },
          createAuditLogEntry: () => {
            throw new Error("audit should not run for invalid template version input");
          },
          createReviewTaskArtifacts: reviewTaskArtifacts,
          isTemplateVisibleToActor: () => true,
          loadState,
          updateState
        },
        request: {
          changeSummary: "",
          id: "template with spaces",
          unexpectedClientField: true
        } as never
      })
    ).rejects.toThrow("Enterprise template version creation input is invalid");

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(assertTenantScoped).not.toHaveBeenCalled();
  });

  it("creates template versions from the authoritative snapshot when file state is stale", async () => {
    const staleTemplate = template();
    const authoritativeTemplate = template({
      currentVersionId: "template_unit_v5",
      version: 5,
      versionHistory: [
        {
          ...clone(enterpriseSnapshot.templates[0]),
          approved: true,
          changeSummary: "Fourth publication.",
          createdAt: "2026-06-15T00:00:00.000Z",
          id: "template_unit_v4",
          templateId: "template_unit",
          title: "Water Cycle Pack v4",
          version: 4
        },
        ...(staleTemplate.versionHistory ?? [])
      ]
    });
    let state: EnterpriseStateFile = {
      schemaVersion: 1,
      updatedAt: "2026-06-15T12:00:00.000Z",
      snapshot: {
        ...clone(enterpriseSnapshot),
        adminNotifications: [],
        approvals: [],
        reviewTasks: [],
        templates: [staleTemplate]
      } as EnterpriseSnapshot,
      auditLog: []
    };
    const baseSnapshot = {
      ...state.snapshot,
      templates: [authoritativeTemplate]
    } as EnterpriseSnapshot;
    const actor = {
      id: "admin_unit",
      name: "Aylin Demir",
      tenantId: enterpriseSnapshot.tenant.id
    };

    const result = await runTemplateVersionCreationWorkflow({
      actor,
      baseSnapshot,
      request: {
        changeSummary: "Create authoritative v6.",
        id: authoritativeTemplate.id,
        title: "Water Cycle Pack v6"
      },
      dependencies: {
        assertTenantScoped: () => undefined,
        buildTemplateLineageReport: (_state, savedTemplate) => ({
          tenantId: enterpriseSnapshot.tenant.id,
          generatedAt: "2026-06-15T12:00:00.000Z",
          template: savedTemplate,
          versions: [],
          assignments: [],
          totalAssignments: 0,
          rollbackAvailable: Boolean(savedTemplate.versionHistory?.length)
        }) as TemplateLineageReport,
        createAuditLogEntry: (_actor, action, entityType, entityId, metadata) => ({
          id: `audit_${action}`,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: ["curriculum_lead"],
          action,
          entityType,
          entityId,
          createdAt: "2026-06-15T12:00:00.000Z",
          metadata
        }),
        createReviewTaskArtifacts: reviewTaskArtifacts,
        isTemplateVisibleToActor: () => true,
        loadState: async () => state,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      }
    });

    expect(result.template).toMatchObject({
      currentVersionId: "template_unit_v6",
      title: "Water Cycle Pack v6",
      version: 6
    });
    expect(result.approval).toMatchObject({
      templateVersion: 6,
      templateVersionId: "template_unit_v6"
    });
    expect(state.snapshot.templates[0]).toMatchObject({
      currentVersionId: "template_unit_v6",
      version: 6
    });
    expect(state.auditLog.find((entry) => entry.action === "template.version.created")).toMatchObject({
      metadata: {
        fromVersion: 5,
        toVersion: 6
      }
    });
  });

  it("runs template version rollback workflow with live state audit and lineage", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-16T12:00:00.000Z"));
    const sourceTemplate = template();
    let state: EnterpriseStateFile = {
      schemaVersion: 1,
      updatedAt: "2026-06-16T12:00:00.000Z",
      snapshot: {
        ...clone(enterpriseSnapshot),
        templates: [sourceTemplate]
      } as EnterpriseSnapshot,
      auditLog: []
    };
    const actor = {
      id: "admin_unit",
      name: "Aylin Demir",
      tenantId: enterpriseSnapshot.tenant.id
    };
    const dependencies: TemplateVersionRollbackWorkflowDependencies<typeof actor> = {
      assertTenantScoped: () => undefined,
      buildTemplateLineageReport: (_state, savedTemplate) => ({
        tenantId: enterpriseSnapshot.tenant.id,
        generatedAt: "2026-06-16T12:00:00.000Z",
        template: savedTemplate,
        versions: [],
        assignments: [],
        totalAssignments: 0,
        rollbackAvailable: Boolean(savedTemplate.versionHistory?.length)
      }) as TemplateLineageReport,
      createAuditLogEntry: (_actor, action, entityType, entityId, metadata) => ({
        id: `audit_${action}`,
        actorId: actor.id,
        actorName: actor.name,
        actorRoles: ["curriculum_lead"],
        action,
        entityType,
        entityId,
        createdAt: "2026-06-16T12:00:00.000Z",
        metadata
      }),
      isTemplateVisibleToActor: () => true,
      loadState: async () => state,
      updateState: async (mutator) => {
        state = mutator(state);
        return state;
      }
    };

    const result = await runTemplateVersionRollbackWorkflow({
      actor,
      dependencies,
      request: {
        id: sourceTemplate.id,
        rollbackNote: "Restore initial version.",
        versionId: "template_unit_v1"
      }
    });

    expect(result.template).toMatchObject({
      changeSummary: "Restore initial version.",
      currentVersionId: "template_unit_v3",
      rollbackOfVersionId: "template_unit_v1",
      version: 3
    });
    expect(result.lineage).toMatchObject({
      rollbackAvailable: true,
      template: {
        version: 3
      }
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "template.version.rollback",
      entityId: sourceTemplate.id,
      metadata: {
        fromVersion: 2,
        previousVersionId: "template_unit_v2",
        rollbackTargetVersion: 1,
        rollbackTargetVersionId: "template_unit_v1",
        toVersion: 3
      }
    });
    vi.useRealTimers();
  });

  it("rejects malformed template rollback input before state access", async () => {
    const actor = {
      id: "admin_unit",
      name: "Aylin Demir",
      tenantId: enterpriseSnapshot.tenant.id
    };
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid template rollback input");
    });
    const updateState = vi.fn(async () => {
      throw new Error("updateState should not run for invalid template rollback input");
    });
    const assertTenantScoped = vi.fn();

    await expect(
      runTemplateVersionRollbackWorkflow({
        actor,
        dependencies: {
          assertTenantScoped,
          buildTemplateLineageReport: () => {
            throw new Error("lineage should not run for invalid template rollback input");
          },
          createAuditLogEntry: () => {
            throw new Error("audit should not run for invalid template rollback input");
          },
          isTemplateVisibleToActor: () => true,
          loadState,
          updateState
        },
        request: {
          id: "template_unit",
          rollbackNote: "Restore\x00bad",
          versionId: "template version with spaces"
        } as never
      })
    ).rejects.toThrow("Enterprise template rollback input is invalid");

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(assertTenantScoped).not.toHaveBeenCalled();
  });

  it("rolls back template versions from the authoritative snapshot when file state lacks history", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-16T12:00:00.000Z"));
    const staleTemplate = template({ versionHistory: [] });
    const rollbackTarget = {
      ...clone(enterpriseSnapshot.templates[0]),
      approved: true,
      changeSummary: "Fourth publication.",
      createdAt: "2026-06-15T00:00:00.000Z",
      id: "template_unit_v4",
      templateId: "template_unit",
      title: "Water Cycle Pack v4",
      version: 4
    };
    const authoritativeTemplate = template({
      currentVersionId: "template_unit_v5",
      version: 5,
      versionHistory: [
        rollbackTarget,
        ...(template().versionHistory ?? [])
      ]
    });
    let state: EnterpriseStateFile = {
      schemaVersion: 1,
      updatedAt: "2026-06-16T12:00:00.000Z",
      snapshot: {
        ...clone(enterpriseSnapshot),
        templates: [staleTemplate]
      } as EnterpriseSnapshot,
      auditLog: []
    };
    const baseSnapshot = {
      ...state.snapshot,
      templates: [authoritativeTemplate]
    } as EnterpriseSnapshot;
    const actor = {
      id: "admin_unit",
      name: "Aylin Demir",
      tenantId: enterpriseSnapshot.tenant.id
    };

    const result = await runTemplateVersionRollbackWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: () => undefined,
        buildTemplateLineageReport: (_state, savedTemplate) => ({
          tenantId: enterpriseSnapshot.tenant.id,
          generatedAt: "2026-06-16T12:00:00.000Z",
          template: savedTemplate,
          versions: [],
          assignments: [],
          totalAssignments: 0,
          rollbackAvailable: Boolean(savedTemplate.versionHistory?.length)
        }) as TemplateLineageReport,
        createAuditLogEntry: (_actor, action, entityType, entityId, metadata) => ({
          id: `audit_${action}`,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: ["curriculum_lead"],
          action,
          entityType,
          entityId,
          createdAt: "2026-06-16T12:00:00.000Z",
          metadata
        }),
        isTemplateVisibleToActor: () => true,
        loadState: async () => state,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        id: authoritativeTemplate.id,
        rollbackNote: "Restore authoritative version.",
        versionId: "template_unit_v4"
      }
    });

    expect(result.template).toMatchObject({
      currentVersionId: "template_unit_v6",
      rollbackOfVersionId: "template_unit_v4",
      title: "Water Cycle Pack v4",
      version: 6
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "template.version.rollback",
      metadata: {
        fromVersion: 5,
        rollbackTargetVersion: 4,
        toVersion: 6
      }
    });
    vi.useRealTimers();
  });

  it("rechecks rollback target against live state before writing", async () => {
    const sourceTemplate = template();
    let state: EnterpriseStateFile = {
      schemaVersion: 1,
      updatedAt: "2026-06-16T12:00:00.000Z",
      snapshot: {
        ...clone(enterpriseSnapshot),
        templates: [sourceTemplate]
      } as EnterpriseSnapshot,
      auditLog: []
    };
    const actor = {
      id: "admin_unit",
      name: "Aylin Demir",
      tenantId: enterpriseSnapshot.tenant.id
    };
    const createAuditLogEntry = vi.fn(
      (_actor, action, entityType, entityId, metadata): AuditLogEntry => ({
        id: `audit_${action}`,
        actorId: actor.id,
        actorName: actor.name,
        actorRoles: ["curriculum_lead"],
        action,
        entityType,
        entityId,
        createdAt: "2026-06-16T12:00:00.000Z",
        metadata
      })
    );
    const dependencies: TemplateVersionRollbackWorkflowDependencies<typeof actor> = {
      assertTenantScoped: () => undefined,
      buildTemplateLineageReport: (_state, savedTemplate) => ({
        tenantId: enterpriseSnapshot.tenant.id,
        generatedAt: "2026-06-16T12:00:00.000Z",
        template: savedTemplate,
        versions: [],
        assignments: [],
        totalAssignments: 0,
        rollbackAvailable: Boolean(savedTemplate.versionHistory?.length)
      }) as TemplateLineageReport,
      createAuditLogEntry,
      isTemplateVisibleToActor: () => true,
      loadState: async () => state,
      updateState: async (mutator) => {
        state = {
          ...state,
          snapshot: {
            ...state.snapshot,
            templates: [
              {
                ...sourceTemplate,
                versionHistory: []
              }
            ]
          }
        };
        state = mutator(state);
        return state;
      }
    };

    await expect(
      runTemplateVersionRollbackWorkflow({
        actor,
        dependencies,
        request: {
          id: sourceTemplate.id,
          versionId: "template_unit_v1"
        }
      })
    ).rejects.toThrow("Template version was not found.");
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });
});
