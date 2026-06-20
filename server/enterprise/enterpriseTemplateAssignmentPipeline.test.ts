import { describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AssignmentDeliveryReadiness,
  AuditLogEntry,
  EnterpriseSnapshot,
  PolicyDecision,
  TemplateAssignmentPipelineInput,
  LmsIntegration,
  TemplateLibraryItem
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  applyTemplateAssignmentReadiness,
  applyTemplateAssignmentSnapshotPatch,
  applyTemplateAssignmentStatePatch,
  assertTemplateAssignmentSourceReady,
  buildTemplateAssignmentAuditPayloads,
  buildTemplateAssignmentCreationPlan,
  buildTemplateAssignmentCreationArtifacts,
  buildTemplateAssignmentPipelineResult,
  buildTemplateAssignmentPipelineResultFromState,
  buildTemplateAssignmentRecord,
  copyTemplateResourceToAssignment,
  copyTemplateRubricToAssignment,
  prepareTemplateAssignmentPipeline,
  runTemplateAssignmentCreationWorkflow,
  templateAssignmentAuditDescriptors,
  templateAssignmentLmsExternalUrl
} from "./enterpriseTemplateAssignmentPipeline";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function template(overrides: Partial<TemplateLibraryItem> = {}): TemplateLibraryItem {
  return {
    ...clone(enterpriseSnapshot.templates[0]),
    ...overrides
  };
}

describe("enterprise template assignment pipeline", () => {
  it("validates template assignment source readiness before assignment creation", () => {
    const templateRecord = template();
    const classroom = enterpriseSnapshot.classrooms[0];

    expect(() => assertTemplateAssignmentSourceReady({ classroom })).toThrow(
      "Template was not found."
    );
    expect(() =>
      assertTemplateAssignmentSourceReady({
        classroom,
        template: templateRecord,
        templateVisible: false
      })
    ).toThrow("Template is not visible to this actor.");
    expect(() =>
      assertTemplateAssignmentSourceReady({
        classroom,
        template: template({
          lifecycleStatus: "needs_review"
        })
      })
    ).toThrow("Template must be published and school-safe before it can create assignments.");
    expect(() =>
      assertTemplateAssignmentSourceReady({
        classroom,
        template: template({
          resource: undefined
        })
      })
    ).toThrow("Template has no attached resource to assign.");
    expect(() =>
      assertTemplateAssignmentSourceReady({
        template: templateRecord
      })
    ).toThrow("Classroom group was not found.");
    expect(
      assertTemplateAssignmentSourceReady({
        classroom,
        template: templateRecord,
        templateVisible: true
      })
    ).toMatchObject({
      classroom: {
        id: classroom.id
      },
      template: {
        id: templateRecord.id,
        resource: templateRecord.resource
      }
    });
  });

  it("rejects template assignments that reference unknown curriculum standards", () => {
    expect(() =>
      prepareTemplateAssignmentPipeline({
        curriculumStandards: [],
        integrations: [],
        request: {
          attachRubric: true,
          classroomId: "classroom_001",
          dueAt: "2026-06-30T00:00:00.000Z",
          templateId: "template_001"
        },
        template: template({ standardIds: ["standard_missing"] })
      })
    ).toThrow("Template references unknown curriculum standard id(s): standard_missing.");
  });

  it("requires requested LMS integrations to exist and be connected", () => {
    const disconnectedIntegration: LmsIntegration = {
      description: "Disconnected LMS",
      id: "lms_disconnected",
      name: "Google Classroom",
      status: "needs_attention"
    };

    expect(() =>
      prepareTemplateAssignmentPipeline({
        curriculumStandards: enterpriseSnapshot.curriculumStandards,
        integrations: [],
        request: {
          attachRubric: false,
          classroomId: "classroom_001",
          dueAt: "2026-06-30T00:00:00.000Z",
          lmsIntegrationId: "lms_missing",
          syncToLms: true,
          templateId: "template_001"
        },
        template: template()
      })
    ).toThrow("Requested LMS integration was not found.");

    expect(() =>
      prepareTemplateAssignmentPipeline({
        curriculumStandards: enterpriseSnapshot.curriculumStandards,
        integrations: [disconnectedIntegration],
        request: {
          attachRubric: false,
          classroomId: "classroom_001",
          dueAt: "2026-06-30T00:00:00.000Z",
          lmsIntegrationId: disconnectedIntegration.id,
          syncToLms: true,
          templateId: "template_001"
        },
        template: template()
      })
    ).toThrow("LMS integration must be connected before template assignments can sync.");
  });

  it("returns warnings for optional rubric, standards, and unavailable LMS sync", () => {
    const preparation = prepareTemplateAssignmentPipeline({
      curriculumStandards: enterpriseSnapshot.curriculumStandards,
      integrations: [],
      request: {
        attachRubric: true,
        classroomId: "classroom_001",
        dueAt: "2026-06-30T00:00:00.000Z",
        syncToLms: true,
        templateId: "template_001"
      },
      template: template({
        rubric: undefined,
        standardIds: []
      })
    });

    expect(preparation.warnings).toEqual([
      "LMS sync was requested, but no connected LMS integration is available.",
      "Template assignment was created without a rubric because none is attached.",
      "Template has no curriculum standards attached."
    ]);
  });

  it("builds a template assignment record with LMS lineage", () => {
    const templateRecord = template();
    const classroom = enterpriseSnapshot.classrooms[0];
    const lmsIntegration = enterpriseSnapshot.integrations.find(
      (integration) => integration.status === "connected"
    );
    const assignment = buildTemplateAssignmentRecord({
      actor: { tenantId: enterpriseSnapshot.tenant.id },
      assignmentId: "assign_unit",
      classroom,
      input: {
        attachRubric: true,
        classroomId: classroom.id,
        dueAt: "2026-06-30T00:00:00.000Z",
        publishImmediately: true,
        syncToLms: true,
        templateId: templateRecord.id,
        title: "  Unit title  "
      },
      lmsExternalUrl: templateAssignmentLmsExternalUrl("assign_unit", lmsIntegration),
      lmsIntegration,
      lmsSyncedAt: "2026-06-14T00:00:00.000Z",
      now: "2026-06-14T00:00:00.000Z",
      policyDecisionId: "decision_unit",
      resource: {
        ...templateRecord.resource!,
        id: "resource_unit"
      },
      standardIds: templateRecord.standardIds ?? [],
      template: templateRecord,
      templateApprovalStatus: "approved",
      templateVersionId: "template_unit_v1"
    });

    expect(assignment).toMatchObject({
      approvalStatus: "approved",
      classroomId: classroom.id,
      deliveryStatus: "delivered",
      lmsExternalUrl: "https://classroom.example.digentra.local/assignments/assign_unit",
      lmsSyncStatus: "synced",
      policyDecisionId: "decision_unit",
      sourceTemplateId: templateRecord.id,
      sourceTemplateVersionId: "template_unit_v1",
      studentVisible: true,
      title: "Unit title"
    });

    expect(
      buildTemplateAssignmentAuditPayloads({
        assignment,
        assignmentId: assignment.id,
        classroom,
        lmsExternalUrl: assignment.lmsExternalUrl,
        lmsIntegration,
        policyDecisionId: "decision_unit",
        publishImmediately: true,
        resource: assignment.resource!,
        rubric: assignment.rubric,
        standardIds: templateRecord.standardIds ?? [],
        template: templateRecord,
        templateVersionId: "template_unit_v1"
      })
    ).toMatchObject({
      assignmentCreatedMetadata: {
        classroomId: classroom.id,
        deliveryStatus: "delivered",
        policyDecisionId: "decision_unit",
        resourceId: "resource_unit",
        templateId: templateRecord.id
      },
      lmsSyncedMetadata: {
        integrationId: lmsIntegration?.id,
        lmsExternalUrl: "https://classroom.example.digentra.local/assignments/assign_unit"
      },
      templateAssignmentCreatedMetadata: {
        assignmentId: assignment.id,
        publishImmediately: true,
        rubricAttached: false,
        standardCount: templateRecord.standardIds?.length,
        syncToLms: true,
        templateVersionId: "template_unit_v1"
      }
    });
  });

  it("builds assignment creation artifacts from template resources and readiness", () => {
    const templateRecord = template();
    const classroom = enterpriseSnapshot.classrooms[0];
    const lmsIntegration = enterpriseSnapshot.integrations.find(
      (integration) => integration.status === "connected"
    );
    const artifacts = buildTemplateAssignmentCreationArtifacts({
      actor: { tenantId: enterpriseSnapshot.tenant.id },
      assignmentId: "assign_unit",
      classroom,
      deliveryReadinessFactory: (assignment) => ({
        approvalReady: assignment.approvalStatus === "approved",
        blockers: [],
        dueDateReady: true,
        lmsReady: assignment.lmsSyncStatus === "synced",
        recommendedActions: [],
        resourceReady: Boolean(assignment.resource),
        status: "delivered",
        studentVisible: true,
        warnings: ["Ready for students"]
      }),
      lmsIntegration,
      now: "2026-06-14T00:00:00.000Z",
      pipelineWarnings: ["Template has no curriculum standards attached."],
      policyDecisionId: "decision_unit",
      request: {
        attachRubric: true,
        classroomId: classroom.id,
        dueAt: "2026-06-30T00:00:00.000Z",
        publishImmediately: true,
        syncToLms: true,
        templateId: templateRecord.id,
        title: "  Unit title  "
      },
      standardIds: templateRecord.standardIds ?? [],
      template: templateRecord,
      templateApprovalStatus: "approved",
      templateVersionId: "template_unit_v1"
    });

    expect(artifacts.assignmentWithReadiness).toMatchObject({
      deliveryStatus: "delivered",
      lmsExternalUrl: "https://classroom.example.digentra.local/assignments/assign_unit",
      policyDecisionId: "decision_unit",
      sourceTemplateVersionId: "template_unit_v1",
      studentVisible: true,
      title: "Unit title"
    });
    expect(artifacts.resource.id).toBe(`${templateRecord.resource!.id}_assignment_assign_unit`);
    expect(artifacts.rubric?.id).toBe("rubric_assign_unit");
    expect(artifacts.readinessApplication.resultWarnings).toEqual([
      "Template has no curriculum standards attached."
    ]);
    expect(artifacts.auditPayloads).toMatchObject({
      assignmentCreatedMetadata: {
        deliveryStatus: "delivered",
        policyDecisionId: "decision_unit",
        templateId: templateRecord.id
      },
      lmsSyncedMetadata: {
        integrationId: lmsIntegration?.id,
        lmsExternalUrl: "https://classroom.example.digentra.local/assignments/assign_unit"
      },
      templateAssignmentCreatedMetadata: {
        assignmentId: "assign_unit",
        publishImmediately: true,
        rubricAttached: true,
        syncToLms: true,
        templateVersionId: "template_unit_v1"
      }
    });
  });

  it("builds assignment creation plans and audit descriptors", () => {
    const templateRecord = template({ currentVersionId: undefined });
    const classroom = enterpriseSnapshot.classrooms[0];
    const plan = buildTemplateAssignmentCreationPlan({
      actor: { tenantId: enterpriseSnapshot.tenant.id },
      assignmentIdFactory: () => "assign_plan",
      classroom,
      deliveryReadinessFactory: (assignment) => ({
        approvalReady: assignment.approvalStatus === "approved",
        blockers: [],
        dueDateReady: true,
        lmsReady: assignment.lmsSyncStatus === "synced",
        recommendedActions: [],
        resourceReady: Boolean(assignment.resource),
        status: "ready",
        studentVisible: false,
        warnings: []
      }),
      now: "2026-06-14T00:00:00.000Z",
      pipelineWarnings: [],
      policyDecisionId: "decision_plan",
      request: {
        attachRubric: false,
        classroomId: classroom.id,
        dueAt: "2026-06-30T00:00:00.000Z",
        templateId: templateRecord.id
      },
      standardIds: templateRecord.standardIds ?? [],
      template: {
        ...templateRecord,
        resource: templateRecord.resource!
      },
      templateApprovalStatus: "approved",
      templateVersionIdFactory: (templateId, version) => `${templateId}_v${version}`
    });
    const descriptors = templateAssignmentAuditDescriptors({
      assignmentId: plan.assignmentId,
      artifacts: plan.artifacts,
      templateId: templateRecord.id
    });
    const auditEntry: AuditLogEntry = {
      action: descriptors[0].action,
      actorId: "teacher_unit",
      actorName: "Teacher Unit",
      actorRoles: ["teacher"],
      createdAt: "2026-06-14T00:00:00.000Z",
      entityId: descriptors[0].entityId,
      entityType: descriptors[0].entityType,
      id: "audit_template_assignment",
      metadata: descriptors[0].metadata,
      tenantId: enterpriseSnapshot.tenant.id
    };
    const state = applyTemplateAssignmentStatePatch({
      actorName: "Teacher Unit",
      assignment: plan.artifacts.assignmentWithReadiness,
      auditEntries: [auditEntry],
      classroomId: classroom.id,
      now: "2026-06-14T00:00:00.000Z",
      state: {
        auditLog: [],
        schemaVersion: 1,
        snapshot: clone(enterpriseSnapshot),
        updatedAt: "2026-06-14T00:00:00.000Z"
      },
      templateId: templateRecord.id
    });
    const result = buildTemplateAssignmentPipelineResultFromState({
      plan,
      state,
      template: templateRecord
    });

    expect(plan.assignmentId).toBe("assign_plan");
    expect(plan.artifacts.assignmentWithReadiness).toMatchObject({
      id: "assign_plan",
      policyDecisionId: "decision_plan",
      sourceTemplateVersionId: `${templateRecord.id}_v${templateRecord.version}`
    });
    expect(descriptors).toEqual([
      {
        action: "template.assignment.created",
        entityId: templateRecord.id,
        entityType: "template",
        metadata: plan.artifacts.auditPayloads.templateAssignmentCreatedMetadata
      },
      {
        action: "assignment.created",
        entityId: "assign_plan",
        entityType: "assignment",
        metadata: plan.artifacts.auditPayloads.assignmentCreatedMetadata
      }
    ]);
    expect(state.auditLog[0]).toBe(auditEntry);
    expect(state.snapshot.assignments[0].id).toBe("assign_plan");
    expect(result).toMatchObject({
      assignment: {
        id: "assign_plan"
      },
      status: "created"
    });
  });

  it("runs template assignment creation through injected enterprise dependencies", async () => {
    const baseSnapshot = clone(enterpriseSnapshot);
    const templateRecord = template({
      currentVersionId: "template_workflow_v3",
      id: "template_workflow",
      title: "Water Cycle Template",
      usageCount: 2
    });
    const classroom = baseSnapshot.classrooms[0];
    const actor = {
      id: "teacher_workflow",
      name: "Aylin Demir",
      roles: ["teacher"] as const,
      tenantId: enterpriseSnapshot.tenant.id
    };
    const request: TemplateAssignmentPipelineInput = {
      attachRubric: true,
      classroomId: classroom.id,
      dueAt: "2026-06-30T00:00:00.000Z",
      syncToLms: false,
      templateId: templateRecord.id,
      title: "  Water cycle practice  "
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...baseSnapshot,
        assignments: [],
        classrooms: [classroom, ...baseSnapshot.classrooms.slice(1)],
        templates: [templateRecord, ...baseSnapshot.templates.slice(1)]
      },
      updatedAt: "2026-06-14T00:00:00.000Z"
    };
    const policyContexts: unknown[] = [];
    const createAuditLogEntry = (
      auditActor: typeof actor,
      action: AuditLogEntry["action"],
      entityType: AuditLogEntry["entityType"],
      entityId?: string,
      metadata?: AuditLogEntry["metadata"]
    ): AuditLogEntry => ({
      action,
      actorId: auditActor.id,
      actorName: auditActor.name,
      actorRoles: [...auditActor.roles],
      createdAt: "2026-06-14T00:00:00.000Z",
      entityId,
      entityType,
      id: `audit_${action}`,
      metadata,
      tenantId: auditActor.tenantId
    });
    const readyDelivery = (studentVisible = false): AssignmentDeliveryReadiness => ({
      approvalReady: true,
      blockers: [],
      dueDateReady: true,
      lmsReady: true,
      recommendedActions: [],
      resourceReady: true,
      status: studentVisible ? "delivered" : "ready",
      studentVisible,
      warnings: []
    });

    const result = await runTemplateAssignmentCreationWorkflow({
      actor,
      dependencies: {
        applyPolicyDecision: async (action, policyActor, context): Promise<PolicyDecision> => {
          policyContexts.push({ action, context, policyActor });
          return {
            action,
            actorId: policyActor.id,
            actorName: policyActor.name,
            allowed: true,
            createdAt: "2026-06-14T00:00:00.000Z",
            effect: "allow",
            entityId: context.entityId,
            entityType: context.entityType,
            id: "policy_template_assignment",
            reasons: [],
            requiresApproval: false,
            ruleIds: [],
            tenantId: policyActor.tenantId
          };
        },
        assertPolicyAllowed: (decision) => {
          expect(decision.allowed).toBe(true);
        },
        assertTenantScoped: (scopedActor, tenantId) => {
          if (tenantId) {
            expect(tenantId).toBe(scopedActor.tenantId);
          }
        },
        computeAssignmentDeliveryReadiness: (_snapshot, assignment) =>
          readyDelivery(assignment.studentVisible),
        createAuditLogEntry,
        isTemplateVisibleToActor: () => true,
        loadState: async () => state,
        resourceSafetyRiskForPolicy: () => undefined,
        resourceSafetyStatusForPolicy: () => undefined,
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
        action: "assignment.create",
        context: {
          classroomId: classroom.id,
          entityId: templateRecord.id,
          entityType: "template",
          hasResource: true,
          resourceId: templateRecord.resource?.id
        }
      }
    ]);
    expect(result).toMatchObject({
      assignment: {
        approvalStatus: "approved",
        policyDecisionId: "policy_template_assignment",
        sourceTemplateId: templateRecord.id,
        sourceTemplateVersionId: "template_workflow_v3",
        title: "Water cycle practice"
      },
      status: "created",
      template: {
        id: templateRecord.id,
        lastAssignedByName: actor.name,
        lastAssignedClassroomId: classroom.id,
        usageCount: 3
      },
      warnings: []
    });
    expect(result.snapshot.assignments).toHaveLength(1);
    expect(state.auditLog.map((entry) => entry.action)).toEqual([
      "template.assignment.created",
      "assignment.created"
    ]);
  });

  it("rejects malformed template assignment input before state access", async () => {
    const actor = {
      id: "teacher_workflow",
      name: "Aylin Demir",
      roles: ["teacher"] as const,
      tenantId: enterpriseSnapshot.tenant.id
    };
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid template assignment input");
    });
    const updateState = vi.fn(async () => {
      throw new Error("updateState should not run for invalid template assignment input");
    });
    const applyPolicyDecision = vi.fn(async () => {
      throw new Error("policy should not run for invalid template assignment input");
    });
    const assertTenantScoped = vi.fn();

    await expect(
      runTemplateAssignmentCreationWorkflow({
        actor,
        dependencies: {
          applyPolicyDecision,
          assertPolicyAllowed: () => undefined,
          assertTenantScoped,
          computeAssignmentDeliveryReadiness: () => {
            throw new Error("readiness should not run for invalid template assignment input");
          },
          createAuditLogEntry: () => {
            throw new Error("audit should not run for invalid template assignment input");
          },
          isTemplateVisibleToActor: () => true,
          loadState,
          resourceSafetyRiskForPolicy: () => "low",
          resourceSafetyStatusForPolicy: () => "cleared",
          templateVersionIdFactory: (templateId, version) => `${templateId}_v${version}`,
          updateState
        },
        request: {
          attachRubric: true,
          classroomId: "classroom_unit",
          dueAt: "not-a-date",
          lmsIntegrationId: "lms_unit",
          publishImmediately: true,
          syncToLms: false,
          templateId: "template with spaces",
          unexpectedClientField: true
        } as never
      })
    ).rejects.toThrow("Enterprise template assignment input is invalid");

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(applyPolicyDecision).not.toHaveBeenCalled();
    expect(assertTenantScoped).not.toHaveBeenCalled();
  });

  it("creates template assignments from the authoritative snapshot when file state is stale", async () => {
    const seedSnapshot = clone(enterpriseSnapshot);
    const classroom = seedSnapshot.classrooms[0];
    const authoritativeTemplate = template({
      currentVersionId: "template_authoritative_v5",
      governanceStatus: "school_safe",
      id: "template_authoritative",
      lifecycleStatus: "published",
      title: "Authoritative Water Cycle Template",
      usageCount: 7,
      version: 5
    });
    const staleTemplate = template({
      governanceStatus: "blocked",
      id: authoritativeTemplate.id,
      lifecycleStatus: "needs_review",
      resource: undefined,
      usageCount: 1,
      version: 1
    });
    const actor = {
      id: "teacher_workflow",
      name: "Aylin Demir",
      roles: ["teacher"] as const,
      tenantId: enterpriseSnapshot.tenant.id
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...seedSnapshot,
        assignments: [],
        classrooms: [classroom, ...seedSnapshot.classrooms.slice(1)],
        templates: [staleTemplate]
      },
      updatedAt: "2026-06-14T00:00:00.000Z"
    };
    const baseSnapshot = {
      ...state.snapshot,
      assignments: [],
      templates: [authoritativeTemplate]
    } as EnterpriseSnapshot;
    const policyContexts: unknown[] = [];

    const result = await runTemplateAssignmentCreationWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        applyPolicyDecision: async (action, policyActor, context): Promise<PolicyDecision> => {
          policyContexts.push({ action, context, policyActor });
          return {
            action,
            actorId: policyActor.id,
            actorName: policyActor.name,
            allowed: true,
            createdAt: "2026-06-14T00:00:00.000Z",
            effect: "allow",
            entityId: context.entityId,
            entityType: context.entityType,
            id: "policy_template_assignment_authoritative",
            reasons: [],
            requiresApproval: false,
            ruleIds: [],
            tenantId: policyActor.tenantId
          };
        },
        assertPolicyAllowed: (decision) => {
          expect(decision.allowed).toBe(true);
        },
        assertTenantScoped: () => undefined,
        computeAssignmentDeliveryReadiness: (snapshotForReadiness, assignment) => {
          expect(snapshotForReadiness.templates[0]).toMatchObject({
            currentVersionId: "template_authoritative_v5",
            version: 5
          });

          return {
            approvalReady: true,
            blockers: [],
            dueDateReady: true,
            lmsReady: true,
            recommendedActions: [],
            resourceReady: true,
            status: assignment.studentVisible ? "delivered" : "ready",
            studentVisible: assignment.studentVisible,
            warnings: []
          };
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
          createdAt: "2026-06-14T00:00:00.000Z",
          entityId,
          entityType,
          id: `audit_${action}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        isTemplateVisibleToActor: () => true,
        loadState: async () => state,
        resourceSafetyRiskForPolicy: () => "low",
        resourceSafetyStatusForPolicy: () => "cleared",
        templateVersionIdFactory: (templateId, version) => `${templateId}_v${version}`,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        attachRubric: true,
        classroomId: classroom.id,
        dueAt: "2026-06-30T00:00:00.000Z",
        publishImmediately: true,
        syncToLms: false,
        templateId: authoritativeTemplate.id,
        title: "Authoritative assignment"
      }
    });

    expect(policyContexts).toMatchObject([
      {
        action: "assignment.create",
        context: {
          approvalStatus: "approved",
          entityId: authoritativeTemplate.id,
          entityType: "template",
          hasResource: true,
          resourceId: authoritativeTemplate.resource?.id
        }
      }
    ]);
    expect(result.assignment).toMatchObject({
      deliveryStatus: "delivered",
      sourceTemplateId: authoritativeTemplate.id,
      sourceTemplateVersion: 5,
      sourceTemplateVersionId: "template_authoritative_v5",
      studentVisible: true,
      title: "Authoritative assignment"
    });
    expect(result.template).toMatchObject({
      id: authoritativeTemplate.id,
      usageCount: 8,
      version: 5
    });
    expect(state.snapshot.templates[0]).toMatchObject({
      governanceStatus: "school_safe",
      usageCount: 8,
      version: 5
    });
    expect(state.auditLog.map((entry) => entry.action)).toEqual([
      "template.assignment.created",
      "assignment.created"
    ]);
  });

  it("copies template resource and rubric into assignment-scoped records", () => {
    const templateRecord = template();
    const now = "2026-06-14T00:00:00.000Z";
    const resource = copyTemplateResourceToAssignment(templateRecord, "assign_unit", now);
    const rubric = copyTemplateRubricToAssignment({
      assignmentId: "assign_unit",
      now,
      standardIds: templateRecord.standardIds ?? [],
      template: templateRecord,
      tenantId: enterpriseSnapshot.tenant.id
    });

    expect(resource).toMatchObject({
      createdAt: now,
      id: `${templateRecord.resource!.id}_assignment_assign_unit`
    });
    expect(templateRecord.resource!.id).not.toBe(resource.id);
    expect(rubric).toMatchObject({
      assignmentId: "assign_unit",
      id: "rubric_assign_unit",
      standardIds: templateRecord.standardIds,
      tenantId: enterpriseSnapshot.tenant.id
    });
    expect(templateRecord.rubric?.id).not.toBe(rubric?.id);
  });

  it("keeps blocked publish requests in review and preserves result warnings", () => {
    const templateRecord = template();
    const classroom = enterpriseSnapshot.classrooms[0];
    const now = "2026-06-14T00:00:00.000Z";
    const assignment = buildTemplateAssignmentRecord({
      actor: { tenantId: enterpriseSnapshot.tenant.id },
      assignmentId: "assign_blocked",
      classroom,
      input: {
        attachRubric: false,
        classroomId: classroom.id,
        dueAt: "2026-06-30T00:00:00.000Z",
        publishImmediately: true,
        templateId: templateRecord.id
      },
      now,
      policyDecisionId: "decision_blocked",
      resource: copyTemplateResourceToAssignment(templateRecord, "assign_blocked", now),
      standardIds: templateRecord.standardIds ?? [],
      template: templateRecord,
      templateApprovalStatus: "pending",
      templateVersionId: "template_unit_v1"
    });

    const readinessApplication = applyTemplateAssignmentReadiness({
      assignment,
      deliveryReadiness: {
        approvalReady: false,
        blockers: ["Approval required"],
        dueDateReady: true,
        lmsReady: true,
        recommendedActions: ["Approve before publishing"],
        resourceReady: true,
        status: "blocked",
        studentVisible: false,
        warnings: ["Needs approval"]
      },
      now,
      pipelineWarnings: ["Needs approval", "Template has no curriculum standards attached."],
      publishImmediately: true
    });
    const patchedSnapshot = applyTemplateAssignmentSnapshotPatch({
      actorName: "Aylin Demir",
      assignment: readinessApplication.assignment,
      classroomId: classroom.id,
      now,
      snapshot: clone(enterpriseSnapshot),
      templateId: templateRecord.id
    });
    const patchedTemplate = patchedSnapshot.templates.find((item) => item.id === templateRecord.id)!;
    const result = buildTemplateAssignmentPipelineResult({
      assignment: readinessApplication.assignment,
      resultWarnings: readinessApplication.resultWarnings,
      snapshot: patchedSnapshot,
      template: patchedTemplate
    });

    expect(readinessApplication.assignment).toMatchObject({
      deliveredAt: undefined,
      deliveryStatus: "blocked",
      studentVisible: false
    });
    expect(readinessApplication.assignment.deliveryReadiness.warnings).toEqual([
      "Needs approval",
      "Template has no curriculum standards attached."
    ]);
    expect(readinessApplication.resultWarnings).toContain(
      "Publish was requested, but delivery blockers kept this assignment in draft readiness."
    );
    expect(patchedSnapshot.assignments[0].id).toBe("assign_blocked");
    expect(patchedTemplate).toMatchObject({
      lastAssignedByName: "Aylin Demir",
      lastAssignedClassroomId: classroom.id,
      lastUsedAt: now
    });
    expect(result).toMatchObject({
      blockers: ["Approval required"],
      status: "needs_review"
    });
    expect(result.warnings).toEqual([
      "Needs approval",
      "Template has no curriculum standards attached.",
      "Publish was requested, but delivery blockers kept this assignment in draft readiness."
    ]);
  });
});
