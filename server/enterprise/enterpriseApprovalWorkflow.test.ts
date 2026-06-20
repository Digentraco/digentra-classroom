import { afterEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  ApprovalRequest,
  AuditLogEntry,
  EnterpriseSnapshot,
  PolicyDecision,
  ReviewTask,
  TemplateLibraryItem
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import type {
  GeneratedResource,
  ResourceGovernanceMetadata
} from "../../src/features/resource-generation/types";
import {
  applyApprovalStatusUpdate,
  applyApprovalSubmissionStatePatch,
  approvalSubmittedAuditMetadata,
  approvalStatusAuditMetadata,
  assertApprovalStatusTransitionAllowed,
  buildApprovalSubmissionArtifacts,
  runApprovalSubmissionWorkflow,
  runApprovalStatusUpdateWorkflow,
  reviewTaskCreatedAuditMetadata,
  reviewTaskCompletedAuditMetadata
} from "./enterpriseApprovalWorkflow";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function resource(overrides: Partial<GeneratedResource> = {}): GeneratedResource {
  return {
    createdAt: "2026-06-14T00:00:00.000Z",
    gradeLevel: "Grade 4",
    id: "resource_unit",
    input: {
      colorMode: "black_white",
      detailLevel: "standard",
      difficulty: "easy",
      gradeLevel: "Grade 4",
      includeAnswerKey: true,
      questionCount: 10,
      resourceType: "worksheet",
      subject: "science",
      topic: "The water cycle",
      visualStyle: "clean"
    },
    questions: [],
    resourceType: "Worksheet",
    sections: [],
    subject: "Science",
    title: "Water Cycle",
    vocabulary: [],
    ...overrides
  } as GeneratedResource;
}

function governance(
  overrides: Partial<ResourceGovernanceMetadata> = {}
): ResourceGovernanceMetadata {
  return {
    checkedAt: "2026-06-14T00:00:00.000Z",
    copyrightNotice: "No copyrighted source text was reproduced.",
    evaluationId: "eval_unit",
    flags: [],
    modelProvider: "openai",
    provenance: {
      inputFingerprint: "fingerprint_unit",
      promptPolicyVersion: "digentra-resource-policy-2026-06",
      source: "structured_prompt"
    },
    riskLevel: "low",
    safetyNotice: "Teacher review required before classroom use.",
    status: "cleared",
    teacherReviewRequired: false,
    ...overrides
  };
}

function approval(overrides: Partial<ApprovalRequest> = {}): ApprovalRequest {
  return {
    ...clone(enterpriseSnapshot.approvals[0]),
    id: "approval_unit",
    status: "pending",
    tenantId: enterpriseSnapshot.tenant.id,
    ...overrides
  };
}

function template(overrides: Partial<TemplateLibraryItem> = {}): TemplateLibraryItem {
  return {
    ...clone(enterpriseSnapshot.templates[0]),
    id: "template_unit",
    currentVersionApprovalId: "approval_unit",
    currentVersionId: "template_unit_v2",
    governanceStatus: "needs_review",
    lifecycleStatus: "needs_review",
    version: 2,
    ...overrides
  };
}

function reviewTask(overrides: Partial<ReviewTask> = {}): ReviewTask {
  return {
    approvalId: "approval_unit",
    approvalRequestType: "resource",
    assignedRole: "curriculum_lead",
    createdAt: "2026-06-14T00:00:00.000Z",
    dueAt: "2026-06-16T00:00:00.000Z",
    id: "review_task_unit",
    notificationId: "notification_review_unit",
    priority: "normal",
    slaHours: 48,
    status: "completed",
    taskType: "resource_approval",
    tenantId: enterpriseSnapshot.tenant.id,
    title: "Review resource",
    ...overrides
  };
}

describe("enterprise approval workflow", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("builds approval submission artifacts and applies state patches", () => {
    const artifacts = buildApprovalSubmissionArtifacts({
      actor: {
        id: "teacher_unit",
        name: "Teacher Unit",
        tenantId: enterpriseSnapshot.tenant.id
      },
      approvalIdFactory: () => "approval_submit_unit",
      input: {
        organizationUnitId: "org_unit",
        requestType: "resource",
        resource: resource(),
        resourceType: "worksheet",
        riskFlags: [],
        subject: "science",
        title: " Water Cycle Review "
      },
      now: "2026-06-15T12:00:00.000Z",
      organizationUnitId: "org_unit",
      organizationUnitName: "Unit School",
      riskFlags: ["Teacher submitted for curriculum review"]
    });
    const reviewAudit: AuditLogEntry = {
      action: "review.task.created",
      actorId: "teacher_unit",
      actorName: "Teacher Unit",
      actorRoles: ["teacher"],
      createdAt: "2026-06-15T12:00:00.000Z",
      entityId: artifacts.task.id,
      entityType: "review_task",
      id: "audit_review_task",
      metadata: reviewTaskCreatedAuditMetadata({
        approval: artifacts.approval,
        task: artifacts.task
      }),
      tenantId: enterpriseSnapshot.tenant.id
    };
    const approvalAudit: AuditLogEntry = {
      action: "approval.submitted",
      actorId: "teacher_unit",
      actorName: "Teacher Unit",
      actorRoles: ["teacher"],
      createdAt: "2026-06-15T12:00:00.000Z",
      entityId: artifacts.approval.id,
      entityType: "approval",
      id: "audit_approval_submitted",
      metadata: approvalSubmittedAuditMetadata({
        approval: artifacts.approval
      }),
      tenantId: enterpriseSnapshot.tenant.id
    };
    const state = applyApprovalSubmissionStatePatch({
      approval: artifacts.approval,
      auditEntries: [reviewAudit, approvalAudit],
      notification: artifacts.notification,
      state: {
        auditLog: [],
        schemaVersion: 1,
        snapshot: {
          ...clone(enterpriseSnapshot),
          adminNotifications: [],
          approvals: [],
          reviewTasks: []
        },
        updatedAt: "2026-06-15T12:00:00.000Z"
      },
      task: artifacts.task
    });

    expect(artifacts.approval).toMatchObject({
      id: "approval_submit_unit",
      organizationUnitId: "org_unit",
      requestType: "resource",
      riskFlags: ["Teacher submitted for curriculum review"],
      status: "pending",
      title: "Water Cycle Review"
    });
    expect(artifacts.task).toMatchObject({
      approvalId: "approval_submit_unit",
      approvalRequestType: "resource",
      status: "open"
    });
    expect(artifacts.notification).toMatchObject({
      entityId: artifacts.task.id,
      entityType: "review_task",
      status: "unread"
    });
    expect(state.snapshot.approvals[0]).toBe(artifacts.approval);
    expect(state.snapshot.reviewTasks[0]).toBe(artifacts.task);
    expect(state.snapshot.adminNotifications[0]).toBe(artifacts.notification);
    expect(state.auditLog).toEqual([reviewAudit, approvalAudit]);
    expect(approvalSubmittedAuditMetadata({ approval: artifacts.approval })).toMatchObject({
      organizationUnitId: "org_unit",
      requestType: "resource",
      resourceId: "resource_unit"
    });
  });

  it("runs approval submission workflow with policy, safety flags, review task, and audit", async () => {
    const actor = {
      id: "teacher_unit",
      name: "Teacher Unit",
      roles: ["teacher" as const],
      tenantId: enterpriseSnapshot.tenant.id
    };
    const decision: PolicyDecision = {
      action: "resource.share",
      actorId: actor.id,
      actorName: actor.name,
      allowed: true,
      createdAt: "2026-06-15T12:00:00.000Z",
      effect: "allow",
      entityId: "resource_unit",
      entityType: "resource",
      id: "decision_resource_share",
      reasons: [],
      requiresApproval: false,
      ruleIds: [],
      tenantId: actor.tenantId
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...clone(enterpriseSnapshot),
        adminNotifications: [],
        approvals: [],
        reviewTasks: []
      },
      updatedAt: "2026-06-15T12:00:00.000Z"
    };

    const result = await runApprovalSubmissionWorkflow({
      actor,
      dependencies: {
        applyPolicyDecision: async (action, policyActor, context) => {
          expect(action).toBe("resource.share");
          expect(policyActor).toBe(actor);
          expect(context).toMatchObject({
            entityId: "resource_unit",
            entityType: "resource",
            organizationUnitId: "org_unit",
            resourceId: "resource_unit",
            resourceSafetyRiskLevel: "low",
            resourceSafetyStatus: "cleared"
          });
          return decision;
        },
        approvalIdFactory: () => "approval_workflow",
        createAuditLogEntry: (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: auditActor.roles,
          createdAt: "2026-06-15T12:00:00.000Z",
          entityId,
          entityType,
          id: `audit_${action}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState: async () => state,
        organizationUnitNameFor: () => "Unit School",
        resolveScopedOrganizationUnitId: () => "org_unit",
        resourceSafetyReviewFlags: () => ["AI safety cleared with teacher review."],
        resourceSafetyRiskForPolicy: () => "low",
        resourceSafetyStatusForPolicy: () => "cleared",
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        organizationUnitId: "org_unit",
        requestType: "resource",
        resource: resource({ governance: governance() }),
        resourceType: "worksheet",
        riskFlags: [],
        subject: "science",
        title: " Water Cycle Review "
      }
    });

    expect(result.approvals[0]).toMatchObject({
      id: "approval_workflow",
      organizationUnitId: "org_unit",
      organizationUnitName: "Unit School",
      riskFlags: [
        "Teacher submitted for curriculum review",
        "AI safety cleared with teacher review."
      ],
      status: "pending",
      title: "Water Cycle Review"
    });
    expect(result.reviewTasks[0]).toMatchObject({
      approvalId: "approval_workflow",
      status: "open"
    });
    expect(result.adminNotifications[0]).toMatchObject({
      entityId: result.reviewTasks[0].id,
      entityType: "review_task",
      status: "unread"
    });
    expect(state.auditLog.map((entry) => entry.action)).toEqual([
      "review.task.created",
      "approval.submitted"
    ]);
  });

  it("rejects malformed approval submission input before state access", async () => {
    const actor = {
      id: "teacher_unit",
      name: "Teacher Unit",
      roles: ["teacher" as const],
      tenantId: enterpriseSnapshot.tenant.id
    };
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid approval submission input");
    });
    const updateState = vi.fn(async () => {
      throw new Error("updateState should not run for invalid approval submission input");
    });
    const applyPolicyDecision = vi.fn(async () => {
      throw new Error("policy should not run for invalid approval submission input");
    });

    await expect(
      runApprovalSubmissionWorkflow({
        actor,
        dependencies: {
          applyPolicyDecision,
          approvalIdFactory: () => "approval_invalid",
          createAuditLogEntry: () => {
            throw new Error("audit should not run for invalid approval submission input");
          },
          loadState,
          organizationUnitNameFor: () => "Unit School",
          resolveScopedOrganizationUnitId: () => "org_unit",
          resourceSafetyReviewFlags: () => [],
          resourceSafetyRiskForPolicy: () => "low",
          resourceSafetyStatusForPolicy: () => "cleared",
          updateState
        },
        request: {
          organizationUnitId: "org_unit",
          requestType: "resource",
          resource: resource({ id: "resource with spaces" }),
          resourceType: "worksheet",
          riskFlags: [],
          subject: "science",
          title: "Invalid Approval Review",
          untrustedClientField: true
        } as never
      })
    ).rejects.toThrow("Enterprise approval submission input is invalid");

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(applyPolicyDecision).not.toHaveBeenCalled();
  });

  it("submits approvals onto the authoritative snapshot when file state is stale", async () => {
    const actor = {
      id: "teacher_unit",
      name: "Teacher Unit",
      organizationUnitId: "school_unit",
      roles: ["teacher" as const],
      tenantId: enterpriseSnapshot.tenant.id
    };
    const existingApproval = approval({
      id: "approval_authoritative_existing",
      status: "approved"
    });
    const staleApproval = approval({
      id: "approval_stale_file",
      status: "rejected"
    });
    const existingTask = reviewTask({
      approvalId: existingApproval.id,
      id: "review_task_existing",
      status: "completed"
    });
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...clone(enterpriseSnapshot),
        adminNotifications: [],
        approvals: [staleApproval],
        reviewTasks: []
      },
      updatedAt: "2026-06-15T12:00:00.000Z"
    };
    const baseSnapshot = {
      ...state.snapshot,
      adminNotifications: [
        {
          id: "notification_existing",
          createdAt: "2026-06-14T00:00:00.000Z",
          entityId: existingTask.id,
          entityType: "review_task",
          message: "Existing review task.",
          severity: "info",
          status: "resolved",
          tenantId: enterpriseSnapshot.tenant.id,
          title: "Existing review"
        }
      ],
      approvals: [existingApproval],
      organizationUnits: [
        {
          id: "school_unit",
          name: "Northview Unit School",
          tenantId: enterpriseSnapshot.tenant.id
        }
      ],
      reviewTasks: [existingTask]
    } as unknown as EnterpriseSnapshot;

    const result = await runApprovalSubmissionWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        applyPolicyDecision: async (_action, _policyActor, context) => {
          expect(context).toMatchObject({
            organizationUnitId: "school_unit",
            resourceId: "resource_unit"
          });

          return {
            action: "resource.share",
            actorId: actor.id,
            actorName: actor.name,
            allowed: true,
            createdAt: "2026-06-15T12:00:00.000Z",
            effect: "allow",
            entityId: "resource_unit",
            entityType: "resource",
            id: "decision_resource_share_authoritative",
            reasons: [],
            requiresApproval: false,
            ruleIds: [],
            tenantId: actor.tenantId
          };
        },
        approvalIdFactory: () => "approval_authoritative_submission",
        createAuditLogEntry: (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: auditActor.roles,
          createdAt: "2026-06-15T12:00:00.000Z",
          entityId,
          entityType,
          id: `audit_${action}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState: async () => state,
        organizationUnitNameFor: (snapshotToSearch, organizationUnitId) =>
          snapshotToSearch.organizationUnits.find((unit) => unit.id === organizationUnitId)?.name,
        resolveScopedOrganizationUnitId: (snapshotToSearch, _actor, organizationUnitId) => {
          expect(snapshotToSearch.approvals[0].id).toBe(existingApproval.id);
          return organizationUnitId;
        },
        resourceSafetyReviewFlags: () => ["AI safety cleared with teacher review."],
        resourceSafetyRiskForPolicy: () => "low",
        resourceSafetyStatusForPolicy: () => "cleared",
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        organizationUnitId: "school_unit",
        requestType: "resource",
        resource: resource({ governance: governance() }),
        resourceType: "worksheet",
        riskFlags: [],
        subject: "science",
        title: "Authoritative Approval Review"
      }
    });

    expect(result.approvals.map((item) => item.id)).toEqual([
      "approval_authoritative_submission",
      "approval_authoritative_existing"
    ]);
    expect(result.reviewTasks.map((item) => item.approvalId)).toEqual([
      "approval_authoritative_submission",
      "approval_authoritative_existing"
    ]);
    expect(result.adminNotifications[1]).toMatchObject({
      id: "notification_existing"
    });
    expect(result.approvals[0]).toMatchObject({
      organizationUnitId: "school_unit",
      organizationUnitName: "Northview Unit School"
    });
    expect(state.snapshot.approvals.some((item) => item.id === "approval_stale_file")).toBe(false);
  });

  it("persists production approval submissions through PostgreSQL authority without file state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const actor = {
      id: "teacher_unit",
      name: "Teacher Unit",
      organizationUnitId: "school_unit",
      roles: ["teacher" as const],
      tenantId: enterpriseSnapshot.tenant.id
    };
    const baseSnapshot = {
      ...clone(enterpriseSnapshot),
      adminNotifications: [],
      approvals: [],
      organizationUnits: [
        {
          id: "school_unit",
          name: "Northview Unit School",
          tenantId: enterpriseSnapshot.tenant.id
        }
      ],
      reviewTasks: []
    } as unknown as EnterpriseSnapshot;
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("Production approval submission must not load JSON state.");
    });
    const updateState = vi.fn(
      async (
        _mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
      ): Promise<EnterpriseStateFile> => {
        throw new Error("Production approval submission must not mutate JSON state.");
      }
    );
    const persistApprovalSubmissionToPostgres = vi.fn(
      async ({
        auditLog,
        snapshot
      }: {
        auditLog: AuditLogEntry[];
        snapshot: EnterpriseSnapshot;
      }): Promise<EnterpriseSnapshot> => {
        expect(auditLog.map((entry) => entry.action)).toEqual([
          "review.task.created",
          "approval.submitted"
        ]);
        expect(snapshot.approvals[0]).toMatchObject({
          id: "approval_submission_prod",
          organizationUnitId: "school_unit",
          status: "pending"
        });
        expect(snapshot.reviewTasks[0]).toMatchObject({
          approvalId: "approval_submission_prod",
          status: "open"
        });
        expect(snapshot.adminNotifications[0]).toMatchObject({
          entityType: "review_task",
          status: "unread"
        });
        return snapshot;
      }
    );

    const result = await runApprovalSubmissionWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        applyPolicyDecision: vi.fn(async () => ({ allowed: true } as PolicyDecision)),
        approvalIdFactory: () => "approval_submission_prod",
        createAuditLogEntry: (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: auditActor.roles,
          createdAt: "2026-06-15T12:00:00.000Z",
          entityId,
          entityType,
          id: `audit_${action}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState,
        organizationUnitNameFor: (snapshotToSearch, organizationUnitId) =>
          snapshotToSearch.organizationUnits.find((unit) => unit.id === organizationUnitId)?.name,
        persistApprovalSubmissionToPostgres,
        resolveScopedOrganizationUnitId: () => "school_unit",
        resourceSafetyReviewFlags: () => [ "AI safety cleared with teacher review." ],
        resourceSafetyRiskForPolicy: () => "low",
        resourceSafetyStatusForPolicy: () => "cleared",
        updateState
      },
      request: {
        organizationUnitId: "school_unit",
        requestType: "resource",
        resource: resource({ governance: governance() }),
        resourceType: "worksheet",
        riskFlags: [],
        subject: "science",
        title: "Production Approval Review"
      }
    });

    expect(result.approvals[0]).toMatchObject({
      id: "approval_submission_prod",
      organizationUnitName: "Northview Unit School"
    });
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(persistApprovalSubmissionToPostgres).toHaveBeenCalledTimes(1);
  });

  it("requires PostgreSQL authority before production approval submission state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const actor = {
      id: "teacher_unit",
      name: "Teacher Unit",
      roles: ["teacher" as const],
      tenantId: enterpriseSnapshot.tenant.id
    };
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("Production approval submission must not load JSON state.");
    });
    const updateState = vi.fn(
      async (
        _mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
      ): Promise<EnterpriseStateFile> => {
        throw new Error("Production approval submission must not mutate JSON state.");
      }
    );
    const applyPolicyDecision = vi.fn();
    const createAuditLogEntry = vi.fn();

    await expect(
      runApprovalSubmissionWorkflow({
        actor,
        dependencies: {
          applyPolicyDecision,
          approvalIdFactory: () => "approval_submission_prod",
          createAuditLogEntry,
          loadState,
          organizationUnitNameFor: () => "Unit School",
          resolveScopedOrganizationUnitId: () => "school_unit",
          resourceSafetyReviewFlags: () => [],
          resourceSafetyRiskForPolicy: () => "low",
          resourceSafetyStatusForPolicy: () => "cleared",
          updateState
        },
        request: {
          organizationUnitId: "school_unit",
          requestType: "resource",
          resource: resource({ governance: governance() }),
          resourceType: "worksheet",
          riskFlags: [],
          subject: "science",
          title: "Production Approval Review"
        }
      })
    ).rejects.toMatchObject({
      message:
        "PostgreSQL-authoritative approval submission requires a PostgreSQL-backed base snapshot and persistence dependency.",
      status: 503
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(applyPolicyDecision).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("blocks approval when AI safety governance blocked the resource", () => {
    expect(() =>
      assertApprovalStatusTransitionAllowed(
        approval({
          resource: resource({
            governance: governance({ status: "blocked" })
          })
        }),
        "approved"
      )
    ).toThrow("AI safety blocked this resource. Revise it before approval.");
  });

  it("syncs approved template versions and resolves completed review notifications", () => {
    const existingApproval = approval({
      requestType: "template_version",
      templateId: "template_unit",
      templateVersion: 2,
      templateVersionId: "template_unit_v2"
    });
    const completedTask = reviewTask();
    const snapshot = {
      ...clone(enterpriseSnapshot),
      adminNotifications: [
        {
          category: "review_queue",
          createdAt: "2026-06-14T00:00:00.000Z",
          entityId: completedTask.id,
          entityType: "review_task",
          id: "notification_review_unit",
          message: "Review needed.",
          severity: "info",
          status: "unread",
          tenantId: enterpriseSnapshot.tenant.id,
          title: "Review"
        }
      ],
      approvals: [existingApproval],
      reviewTasks: [completedTask],
      templates: [template()]
    } as EnterpriseSnapshot;

    const applied = applyApprovalStatusUpdate({
      approval: existingApproval,
      completedAt: "2026-06-15T12:00:00.000Z",
      reviewCompletion: {
        completedTasks: [completedTask],
        tasks: [{ ...completedTask, status: "completed" }]
      },
      snapshot,
      status: "approved"
    });

    expect(applied.snapshot.approvals[0].status).toBe("approved");
    expect(applied.snapshot.templates[0]).toMatchObject({
      approved: true,
      approvedVersion: 2,
      approvedVersionId: "template_unit_v2",
      currentVersionApprovalId: "approval_unit",
      currentVersionApprovalStatus: "approved",
      governanceNote: "Template version approved through curriculum review.",
      governanceStatus: "school_safe",
      lifecycleStatus: "published"
    });
    expect(applied.snapshot.adminNotifications[0]).toMatchObject({
      readAt: "2026-06-15T12:00:00.000Z",
      resolvedAt: "2026-06-15T12:00:00.000Z",
      status: "resolved"
    });
    expect(approvalStatusAuditMetadata(existingApproval, "approved")).toEqual({
      requestType: "template_version",
      status: "approved",
      templateId: "template_unit",
      templateVersion: 2,
      templateVersionId: "template_unit_v2"
    });
    expect(
      reviewTaskCompletedAuditMetadata({
        approvalId: "approval_unit",
        completedAt: "2026-06-15T12:00:00.000Z",
        status: "approved"
      })
    ).toEqual({
      approvalId: "approval_unit",
      approvalStatus: "approved",
      completedAt: "2026-06-15T12:00:00.000Z"
    });
  });

  it("runs approval status updates with review task completion and audit evidence", async () => {
    const actor = {
      id: "reviewer_unit",
      name: "Reviewer Unit",
      roles: ["curriculum_lead" as const],
      tenantId: enterpriseSnapshot.tenant.id
    };
    const existingApproval = approval();
    const existingTask = reviewTask({ status: "open" });
    let scopedTenantId: string | undefined;
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...clone(enterpriseSnapshot),
        adminNotifications: [],
        approvals: [existingApproval],
        reviewTasks: [existingTask],
        templates: []
      },
      updatedAt: "2026-06-15T12:00:00.000Z"
    };

    const result = await runApprovalStatusUpdateWorkflow({
      actor,
      approvalId: existingApproval.id,
      dependencies: {
        assertTenantScoped: (_actor, tenantId) => {
          scopedTenantId = tenantId;
        },
        createAuditLogEntry: (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: auditActor.roles,
          createdAt: "2026-06-15T12:00:00.000Z",
          entityId,
          entityType,
          id: `audit_${action}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState: async () => state,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      status: "approved"
    });

    expect(scopedTenantId).toBe(enterpriseSnapshot.tenant.id);
    expect(result.approvals[0].status).toBe("approved");
    expect(result.reviewTasks[0]).toMatchObject({
      completedById: actor.id,
      completedByName: actor.name,
      status: "completed"
    });
    expect(state.auditLog.map((entry) => entry.action)).toEqual([
      "review.task.completed",
      "approval.status.updated"
    ]);
    expect(state.auditLog[1]).toMatchObject({
      entityId: existingApproval.id,
      entityType: "approval",
      metadata: {
        requestType: "resource",
        status: "approved"
      }
    });
  });

  it("rejects malformed approval status input before state access", async () => {
    const actor = {
      id: "reviewer_unit",
      name: "Reviewer Unit",
      roles: ["curriculum_lead" as const],
      tenantId: enterpriseSnapshot.tenant.id
    };
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid approval status input");
    });
    const updateState = vi.fn(async () => {
      throw new Error("updateState should not run for invalid approval status input");
    });
    const assertTenantScoped = vi.fn();

    await expect(
      runApprovalStatusUpdateWorkflow({
        actor,
        approvalId: "approval with spaces",
        dependencies: {
          assertTenantScoped,
          createAuditLogEntry: () => {
            throw new Error("audit should not run for invalid approval status input");
          },
          loadState,
          updateState
        },
        status: "owner_approved" as never
      })
    ).rejects.toThrow("Enterprise approval status input is invalid");

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(assertTenantScoped).not.toHaveBeenCalled();
  });

  it("updates approval status from the authoritative snapshot when file state is stale", async () => {
    const actor = {
      id: "reviewer_unit",
      name: "Reviewer Unit",
      roles: ["curriculum_lead" as const],
      tenantId: enterpriseSnapshot.tenant.id
    };
    const staleApproval = approval({
      requestType: "template_version",
      resource: resource({ governance: governance({ status: "blocked" }) }),
      templateId: "template_unit",
      templateVersion: 2,
      templateVersionId: "template_unit_v2"
    });
    const authoritativeApproval = approval({
      requestType: "template_version",
      resource: resource({ governance: governance({ status: "cleared" }) }),
      templateId: "template_unit",
      templateVersion: 2,
      templateVersionId: "template_unit_v2"
    });
    const authoritativeTemplate = template({
      approved: false,
      currentVersionApprovalId: authoritativeApproval.id,
      currentVersionApprovalStatus: "pending",
      currentVersionId: "template_unit_v2",
      lifecycleStatus: "needs_review",
      version: 2
    });
    const authoritativeTask = reviewTask({
      approvalId: authoritativeApproval.id,
      status: "open"
    });
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...clone(enterpriseSnapshot),
        adminNotifications: [],
        approvals: [staleApproval],
        reviewTasks: [],
        templates: [
          template({
            approved: true,
            currentVersionApprovalId: "approval_old",
            currentVersionApprovalStatus: "approved",
            currentVersionId: "template_unit_v1",
            lifecycleStatus: "published",
            version: 1
          })
        ]
      },
      updatedAt: "2026-06-15T12:00:00.000Z"
    };
    const baseSnapshot = {
      ...state.snapshot,
      approvals: [authoritativeApproval],
      reviewTasks: [authoritativeTask],
      templates: [authoritativeTemplate]
    } as EnterpriseSnapshot;

    const result = await runApprovalStatusUpdateWorkflow({
      actor,
      approvalId: authoritativeApproval.id,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: () => undefined,
        createAuditLogEntry: (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: auditActor.roles,
          createdAt: "2026-06-15T12:00:00.000Z",
          entityId,
          entityType,
          id: `audit_${action}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState: async () => state,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      status: "approved"
    });

    expect(result.approvals[0]).toMatchObject({
      id: authoritativeApproval.id,
      status: "approved"
    });
    expect(result.reviewTasks[0]).toMatchObject({
      approvalId: authoritativeApproval.id,
      completedById: actor.id,
      status: "completed"
    });
    expect(result.templates[0]).toMatchObject({
      approved: true,
      approvedVersion: 2,
      approvedVersionId: "template_unit_v2",
      currentVersionApprovalId: authoritativeApproval.id,
      currentVersionApprovalStatus: "approved",
      lifecycleStatus: "published",
      version: 2
    });
    expect(state.snapshot.approvals[0].resource?.governance?.status).toBe("cleared");
    expect(state.auditLog.map((entry) => entry.action)).toEqual([
      "review.task.completed",
      "approval.status.updated"
    ]);
  });

  it("persists production approval status updates through PostgreSQL authority without file mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const actor = {
      id: "reviewer_unit",
      name: "Reviewer Unit",
      roles: ["curriculum_lead" as const],
      tenantId: enterpriseSnapshot.tenant.id
    };
    const pendingApproval = approval({
      resource: resource({ governance: governance({ status: "cleared" }) })
    });
    const baseSnapshot = {
      ...clone(enterpriseSnapshot),
      approvals: [pendingApproval],
      reviewTasks: [reviewTask({ approvalId: pendingApproval.id, status: "open" })]
    } as EnterpriseSnapshot;
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("Production approval status update must not load JSON state.");
    });
    const updateState = vi.fn(
      async (
        _mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
      ): Promise<EnterpriseStateFile> => {
        throw new Error("Production approval status update must not mutate JSON state.");
      }
    );
    const persistApprovalStatusUpdateToPostgres = vi.fn(
      async ({
        auditLog,
        snapshot
      }: {
        auditLog: AuditLogEntry[];
        snapshot: EnterpriseSnapshot;
      }): Promise<EnterpriseSnapshot> => {
        expect(auditLog.map((entry) => entry.action)).toEqual([
          "review.task.completed",
          "approval.status.updated"
        ]);
        expect(snapshot.approvals[0]).toMatchObject({
          id: pendingApproval.id,
          status: "approved"
        });
        expect(snapshot.reviewTasks[0]).toMatchObject({
          approvalId: pendingApproval.id,
          status: "completed"
        });
        return snapshot;
      }
    );

    const result = await runApprovalStatusUpdateWorkflow({
      actor,
      approvalId: pendingApproval.id,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: vi.fn((scopedActor, tenantId) => {
          expect(scopedActor).toBe(actor);
          expect(tenantId).toBe(enterpriseSnapshot.tenant.id);
        }),
        createAuditLogEntry: (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: auditActor.roles,
          createdAt: "2026-06-15T12:00:00.000Z",
          entityId,
          entityType,
          id: `audit_${action}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState,
        persistApprovalStatusUpdateToPostgres,
        updateState
      },
      status: "approved"
    });

    expect(result.approvals[0]).toMatchObject({
      id: pendingApproval.id,
      status: "approved"
    });
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(persistApprovalStatusUpdateToPostgres).toHaveBeenCalledTimes(1);
  });

  it("requires PostgreSQL authority before production approval status state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const actor = {
      id: "reviewer_unit",
      name: "Reviewer Unit",
      roles: ["curriculum_lead" as const],
      tenantId: enterpriseSnapshot.tenant.id
    };
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("Production approval status update must not load JSON state.");
    });
    const updateState = vi.fn(
      async (
        _mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
      ): Promise<EnterpriseStateFile> => {
        throw new Error("Production approval status update must not mutate JSON state.");
      }
    );
    const assertTenantScoped = vi.fn();
    const createAuditLogEntry = vi.fn();

    await expect(
      runApprovalStatusUpdateWorkflow({
        actor,
        approvalId: "approval_unit",
        dependencies: {
          assertTenantScoped,
          createAuditLogEntry,
          loadState,
          updateState
        },
        status: "approved"
      })
    ).rejects.toMatchObject({
      message:
        "PostgreSQL-authoritative approval status update requires a PostgreSQL-backed base snapshot and persistence dependency.",
      status: 503
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rechecks live approval state during status updates before writing", async () => {
    const actor = {
      id: "reviewer_unit",
      name: "Reviewer Unit",
      roles: ["curriculum_lead" as const],
      tenantId: enterpriseSnapshot.tenant.id
    };
    const staleApproval = approval({
      resource: resource({ governance: governance({ status: "cleared" }) })
    });
    const liveApproval = approval({
      resource: resource({ governance: governance({ status: "blocked" }) })
    });
    const staleState: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...clone(enterpriseSnapshot),
        approvals: [staleApproval],
        reviewTasks: [reviewTask({ status: "open" })]
      },
      updatedAt: "2026-06-15T12:00:00.000Z"
    };
    const liveState: EnterpriseStateFile = {
      ...staleState,
      snapshot: {
        ...staleState.snapshot,
        approvals: [liveApproval]
      }
    };

    await expect(
      runApprovalStatusUpdateWorkflow({
        actor,
        approvalId: staleApproval.id,
        dependencies: {
          assertTenantScoped: () => undefined,
          createAuditLogEntry: (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
            action,
            actorId: auditActor.id,
            actorName: auditActor.name,
            actorRoles: auditActor.roles,
            createdAt: "2026-06-15T12:00:00.000Z",
            entityId,
            entityType,
            id: `audit_${action}`,
            metadata,
            tenantId: auditActor.tenantId
          }),
          loadState: async () => staleState,
          updateState: async (mutator) => mutator(liveState)
        },
        status: "approved"
      })
    ).rejects.toThrow("AI safety blocked this resource. Revise it before approval.");
  });
});
