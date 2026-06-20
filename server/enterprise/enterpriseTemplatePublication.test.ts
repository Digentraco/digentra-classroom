import { describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  ApprovalRequest,
  AuditLogEntry,
  EnterpriseSnapshot,
  PolicyDecision,
  PolicyViolation,
  PublishTemplateInput,
  TemplateLibraryItem
} from "../../src/features/enterprise/types";
import type { GeneratedResource } from "../../src/features/resource-generation/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  applyTemplatePublicationSnapshotPatch,
  applyTemplatePublicationStatePatch,
  assertTemplateApprovalPublishable,
  buildTemplateFromApproval,
  buildTemplatePublicationArtifacts,
  runTemplateApprovalPublicationWorkflow,
  templatePublishedAuditMetadata
} from "./enterpriseTemplatePublication";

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

function approval(overrides: Partial<ApprovalRequest> = {}): ApprovalRequest {
  return {
    id: "approval_unit",
    requesterName: "Teacher Reviewer",
    resource: resource(),
    resourceType: "worksheet",
    riskFlags: [],
    status: "approved",
    subject: "science",
    submittedAt: "2026-06-14T00:00:00.000Z",
    tenantId: enterpriseSnapshot.tenant.id,
    title: "Approval Unit",
    ...overrides
  };
}

describe("enterprise template publication", () => {
  it("guards approval publication eligibility", () => {
    expect(() =>
      assertTemplateApprovalPublishable({
        approval: approval({ status: "pending" })
      })
    ).toThrow("Only approved resources can be published.");
    expect(() =>
      assertTemplateApprovalPublishable({
        approval: approval({ resource: undefined })
      })
    ).toThrow("Approval has no attached resource to publish.");
    expect(() =>
      assertTemplateApprovalPublishable({
        approval: approval(),
        existingTemplate: { id: "template_existing" } as TemplateLibraryItem
      })
    ).toThrow("This approval has already been published to the template library.");
  });

  it("builds published templates and audit metadata from approved resources", () => {
    const publishableApproval = assertTemplateApprovalPublishable({
      approval: approval()
    });
    const template = buildTemplateFromApproval({
      actor: {
        id: "admin_unit",
        name: "Aylin Demir",
        tenantId: enterpriseSnapshot.tenant.id
      },
      approval: publishableApproval,
      now: "2026-06-15T12:00:00.000Z",
      organizationUnitId: "school_unit",
      organizationUnitName: "Unit School",
      publishInput: {
        approvalId: publishableApproval.id,
        gradeBand: " Grade 4 ",
        title: " Water Cycle Pack ",
        visibility: "school"
      },
      reviewDueAt: "2026-12-12T12:00:00.000Z",
      templateId: "template_unit",
      templateVersionId: "template_unit_v1"
    });
    const violation = { id: "violation_unit" } as PolicyViolation;

    expect(template).toMatchObject({
      approved: true,
      approvedVersion: 1,
      approvedVersionId: "template_unit_v1",
      changeSummary: "Initial approved template publication.",
      currentVersionId: "template_unit_v1",
      gradeBand: "Grade 4",
      governanceStatus: "school_safe",
      lifecycleStatus: "published",
      organizationUnitId: "school_unit",
      provenanceSummary: "Approved through review workflow and published by Aylin Demir.",
      sourceApprovalId: publishableApproval.id,
      sourceResourceId: "resource_unit",
      title: "Water Cycle Pack"
    });
    expect(
      templatePublishedAuditMetadata({
        approval: publishableApproval,
        complianceGateViolations: [violation],
        organizationUnitId: "school_unit",
        policyDecisionId: "decision_unit",
        publishInput: {
          approvalId: publishableApproval.id,
          gradeBand: "Grade 4",
          title: "Water Cycle Pack",
          visibility: "school"
        }
      })
    ).toEqual({
      approvalId: publishableApproval.id,
      complianceGateViolationIds: "violation_unit",
      organizationUnitId: "school_unit",
      policyDecisionId: "decision_unit",
      resourceId: "resource_unit",
      visibility: "school"
    });
  });

  it("builds publication artifacts and prepends templates into snapshots", () => {
    const publishableApproval = assertTemplateApprovalPublishable({
      approval: approval()
    });
    const artifacts = buildTemplatePublicationArtifacts({
      actor: {
        id: "admin_unit",
        name: "Aylin Demir",
        tenantId: enterpriseSnapshot.tenant.id
      },
      approval: publishableApproval,
      now: "2026-06-15T12:00:00.000Z",
      organizationUnitId: "district_unit",
      organizationUnitName: "District",
      publishInput: {
        approvalId: publishableApproval.id,
        gradeBand: "Grade 4",
        title: "Water Cycle Pack",
        visibility: "district"
      },
      reviewDueAtFactory: () => "2026-12-12T12:00:00.000Z",
      templateIdFactory: () => "template_publication",
      templateVersionIdFactory: (templateId, version) => `${templateId}_v${version}`
    });
    const patched = applyTemplatePublicationSnapshotPatch(
      {
        ...enterpriseSnapshot,
        templates: []
      } as EnterpriseSnapshot,
      artifacts.template
    );
    const auditEntry: AuditLogEntry = {
      action: "template.published",
      actorId: "admin_unit",
      actorName: "Aylin Demir",
      actorRoles: ["school_admin"],
      createdAt: "2026-06-15T12:00:00.000Z",
      entityId: artifacts.template.id,
      entityType: "template",
      id: "audit_template_published",
      metadata: {
        approvalId: publishableApproval.id
      },
      tenantId: enterpriseSnapshot.tenant.id
    };
    const state = applyTemplatePublicationStatePatch({
      auditEntries: [auditEntry],
      state: {
        auditLog: [],
        schemaVersion: 1,
        snapshot: {
          ...enterpriseSnapshot,
          templates: []
        } as EnterpriseSnapshot,
        updatedAt: "2026-06-15T12:00:00.000Z"
      },
      template: artifacts.template
    });

    expect(artifacts).toMatchObject({
      reviewDueAt: "2026-12-12T12:00:00.000Z",
      templateId: "template_publication",
      template: {
        currentVersionId: "template_publication_v1",
        organizationUnitId: "district_unit",
        sourceApprovalId: publishableApproval.id,
        visibility: "district"
      }
    });
    expect(patched.templates[0]).toBe(artifacts.template);
    expect(state.auditLog[0]).toBe(auditEntry);
    expect(state.snapshot.templates[0]).toBe(artifacts.template);
  });

  it("runs template approval publication through injected enterprise dependencies", async () => {
    const baseSnapshot = clone(enterpriseSnapshot);
    const schoolUnit = baseSnapshot.organizationUnits.find((unit) => unit.type === "school");
    const publishableApproval = approval({
      id: "approval_workflow",
      organizationUnitId: schoolUnit?.id
    });
    const actor = {
      id: "admin_workflow",
      name: "Aylin Demir",
      organizationUnitId: schoolUnit?.id,
      roles: ["school_admin" as const],
      tenantId: enterpriseSnapshot.tenant.id
    };
    const request: PublishTemplateInput = {
      approvalId: publishableApproval.id,
      gradeBand: "Grade 4",
      organizationUnitId: schoolUnit?.id,
      title: "Water Cycle Pack",
      visibility: "school"
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...baseSnapshot,
        approvals: [publishableApproval, ...baseSnapshot.approvals],
        templates: []
      },
      updatedAt: "2026-06-15T12:00:00.000Z"
    };
    const policyContexts: unknown[] = [];

    const snapshot = await runTemplateApprovalPublicationWorkflow({
      actor,
      dependencies: {
        applyPolicyDecision: async (action, policyActor, context): Promise<PolicyDecision> => {
          policyContexts.push({ action, context, policyActor });
          return {
            action,
            actorId: policyActor.id,
            actorName: policyActor.name,
            allowed: true,
            createdAt: "2026-06-15T12:00:00.000Z",
            effect: "allow",
            entityId: context.entityId,
            entityType: context.entityType,
            id: "policy_publish_workflow",
            reasons: [],
            requiresApproval: false,
            ruleIds: [],
            tenantId: policyActor.tenantId
          };
        },
        assertOperationalPolicyGateClear: (_snapshot, gateInput) => {
          expect(gateInput).toMatchObject({
            actions: ["template.publish"],
            entityId: publishableApproval.id,
            entityType: "approval",
            label: "template publish"
          });
          return [];
        },
        assertPolicyAllowed: (decision) => {
          expect(decision.allowed).toBe(true);
        },
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        createAuditLogEntry: (
          auditActor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: [...auditActor.roles],
          createdAt: "2026-06-15T12:00:00.000Z",
          entityId,
          entityType,
          id: "audit_publish_workflow",
          metadata,
          tenantId: auditActor.tenantId
        }),
        isTenantWideTemplateRole: () => false,
        loadState: async () => state,
        organizationUnitNameFor: (snapshotToSearch, organizationUnitId) =>
          snapshotToSearch.organizationUnits.find((unit) => unit.id === organizationUnitId)?.name,
        resolveOrganizationUnitId: () => {
          throw new Error("District organization resolution should not run for school publish.");
        },
        resolveScopedOrganizationUnitId: (_snapshot, scopedActor, organizationUnitId) => {
          expect(scopedActor.id).toBe(actor.id);
          return organizationUnitId;
        },
        resourceSafetyRiskForPolicy: () => "low",
        resourceSafetyStatusForPolicy: () => "cleared",
        templateVersionIdFactory: (templateId, version) => `${templateId}_v${version}`,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request
    });

    expect(policyContexts).toMatchObject([
      {
        action: "template.publish",
        context: {
          approvalStatus: "approved",
          entityId: publishableApproval.id,
          entityType: "approval",
          hasResource: true,
          organizationUnitId: schoolUnit?.id,
          resourceSafetyRiskLevel: "low",
          resourceSafetyStatus: "cleared"
        }
      }
    ]);
    expect(snapshot.templates[0]).toMatchObject({
      currentVersionId: expect.stringMatching(/^template_.*_v1$/),
      gradeBand: "Grade 4",
      organizationUnitId: schoolUnit?.id,
      organizationUnitName: schoolUnit?.name,
      sourceApprovalId: publishableApproval.id,
      title: "Water Cycle Pack",
      visibility: "school"
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "template.published",
      entityType: "template",
      metadata: {
        approvalId: publishableApproval.id,
        policyDecisionId: "policy_publish_workflow",
        visibility: "school"
      }
    });
  });

  it("rejects malformed template publication input before state access", async () => {
    const actor = {
      id: "admin_workflow",
      name: "Aylin Demir",
      organizationUnitId: "school_unit",
      roles: ["school_admin" as const],
      tenantId: enterpriseSnapshot.tenant.id
    };
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid template publication input");
    });
    const updateState = vi.fn(async () => {
      throw new Error("updateState should not run for invalid template publication input");
    });
    const applyPolicyDecision = vi.fn(async () => {
      throw new Error("policy should not run for invalid template publication input");
    });

    await expect(
      runTemplateApprovalPublicationWorkflow({
        actor,
        dependencies: {
          applyPolicyDecision,
          assertOperationalPolicyGateClear: () => {
            throw new Error("policy gate should not run for invalid template publication input");
          },
          assertPolicyAllowed: () => undefined,
          assertTenantScoped: () => undefined,
          createAuditLogEntry: () => {
            throw new Error("audit should not run for invalid template publication input");
          },
          isTenantWideTemplateRole: () => true,
          loadState,
          organizationUnitNameFor: () => undefined,
          resolveOrganizationUnitId: () => undefined,
          resolveScopedOrganizationUnitId: () => undefined,
          resourceSafetyRiskForPolicy: () => "low",
          resourceSafetyStatusForPolicy: () => "cleared",
          templateVersionIdFactory: (templateId, version) => `${templateId}_v${version}`,
          updateState
        },
        request: {
          approvalId: "approval with spaces",
          gradeBand: "Grade 4",
          title: "Water Cycle Pack",
          visibility: "public",
          unexpectedClientField: true
        } as never
      })
    ).rejects.toThrow("Enterprise template publication input is invalid");

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(applyPolicyDecision).not.toHaveBeenCalled();
  });

  it("publishes templates from the authoritative snapshot when file state is stale", async () => {
    const baseSnapshot = clone(enterpriseSnapshot);
    const schoolUnit = baseSnapshot.organizationUnits.find((unit) => unit.type === "school");
    const publishableApproval = approval({
      id: "approval_authoritative",
      organizationUnitId: schoolUnit?.id
    });
    const actor = {
      id: "admin_workflow",
      name: "Aylin Demir",
      organizationUnitId: schoolUnit?.id,
      roles: ["school_admin" as const],
      tenantId: enterpriseSnapshot.tenant.id
    };
    const request: PublishTemplateInput = {
      approvalId: publishableApproval.id,
      gradeBand: "Grade 4",
      organizationUnitId: schoolUnit?.id,
      title: "Water Cycle Pack",
      visibility: "school"
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...baseSnapshot,
        approvals: [],
        templates: []
      },
      updatedAt: "2026-06-15T12:00:00.000Z"
    };
    const authoritativeSnapshot = {
      ...state.snapshot,
      approvals: [publishableApproval],
      templates: []
    } as EnterpriseSnapshot;
    const policyContexts: unknown[] = [];
    const gateInputs: unknown[] = [];

    const snapshot = await runTemplateApprovalPublicationWorkflow({
      actor,
      baseSnapshot: authoritativeSnapshot,
      dependencies: {
        applyPolicyDecision: async (action, policyActor, context): Promise<PolicyDecision> => {
          policyContexts.push({ action, context, policyActor });
          return {
            action,
            actorId: policyActor.id,
            actorName: policyActor.name,
            allowed: true,
            createdAt: "2026-06-15T12:00:00.000Z",
            effect: "allow",
            entityId: context.entityId,
            entityType: context.entityType,
            id: "policy_publish_authoritative",
            reasons: [],
            requiresApproval: false,
            ruleIds: [],
            tenantId: policyActor.tenantId
          };
        },
        assertOperationalPolicyGateClear: (_snapshot, gateInput) => {
          gateInputs.push(gateInput);
          return [];
        },
        assertPolicyAllowed: (decision) => {
          expect(decision.allowed).toBe(true);
        },
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        createAuditLogEntry: (
          auditActor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: [...auditActor.roles],
          createdAt: "2026-06-15T12:00:00.000Z",
          entityId,
          entityType,
          id: "audit_publish_authoritative",
          metadata,
          tenantId: auditActor.tenantId
        }),
        isTenantWideTemplateRole: () => false,
        loadState: async () => state,
        organizationUnitNameFor: (snapshotToSearch, organizationUnitId) =>
          snapshotToSearch.organizationUnits.find((unit) => unit.id === organizationUnitId)?.name,
        resolveOrganizationUnitId: () => {
          throw new Error("District organization resolution should not run for school publish.");
        },
        resolveScopedOrganizationUnitId: (_snapshot, scopedActor, organizationUnitId) => {
          expect(scopedActor.id).toBe(actor.id);
          return organizationUnitId;
        },
        resourceSafetyRiskForPolicy: () => "low",
        resourceSafetyStatusForPolicy: () => "cleared",
        templateVersionIdFactory: (templateId, version) => `${templateId}_v${version}`,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request
    });

    expect(policyContexts).toMatchObject([
      {
        action: "template.publish",
        context: {
          approvalStatus: "approved",
          entityId: publishableApproval.id,
          entityType: "approval",
          hasResource: true,
          organizationUnitId: schoolUnit?.id
        }
      }
    ]);
    expect(gateInputs).toHaveLength(2);
    expect(snapshot.approvals[0].id).toBe(publishableApproval.id);
    expect(snapshot.templates[0]).toMatchObject({
      currentVersionId: expect.stringMatching(/^template_.*_v1$/),
      sourceApprovalId: publishableApproval.id,
      title: "Water Cycle Pack",
      visibility: "school"
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "template.published",
      metadata: {
        approvalId: publishableApproval.id,
        policyDecisionId: "policy_publish_authoritative",
        visibility: "school"
      }
    });
  });
});
