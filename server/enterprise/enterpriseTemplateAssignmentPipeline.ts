import { randomUUID } from "crypto";
import type {
  ApprovalStatus,
  Assignment,
  AssignmentDeliveryReadiness,
  AssignmentRubric,
  AuditAction,
  AuditLogEntry,
  ClassroomGroup,
  CurriculumStandard,
  EnterpriseSnapshot,
  LmsIntegration,
  PolicyAction,
  PolicyDecision,
  TemplateAssignmentPipelineInput,
  TemplateAssignmentPipelineResult,
  TemplateLibraryItem
} from "../../src/features/enterprise/types";
import type { GeneratedResource } from "../../src/features/resource-generation/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import { normalizeAssignmentRubric } from "./enterpriseAssignmentRubricNormalization";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import type { PolicyContext } from "./enterprisePolicyDecision";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import { validateTemplateAssignmentPipelineInput } from "./enterpriseTemplateValidation";

export interface TemplateAssignmentActorContext {
  tenantId: string;
}

export interface TemplateAssignmentWorkflowActor extends TemplateAssignmentActorContext {
  name: string;
}

export interface TemplateAssignmentPipelinePreparation {
  lmsIntegration?: LmsIntegration;
  standardIds: string[];
  templateApprovalStatus: ApprovalStatus;
  warnings: string[];
}

export interface BuildTemplateAssignmentRecordInput {
  actor: TemplateAssignmentActorContext;
  assignmentId: string;
  classroom: ClassroomGroup;
  input: TemplateAssignmentPipelineInput;
  lmsExternalUrl?: string;
  lmsIntegration?: LmsIntegration;
  lmsSyncedAt?: string;
  now: string;
  policyDecisionId: string;
  resource: GeneratedResource;
  rubric?: AssignmentRubric;
  standardIds: string[];
  template: TemplateLibraryItem;
  templateApprovalStatus: ApprovalStatus;
  templateVersionId: string;
}

export interface CopyTemplateRubricToAssignmentInput {
  assignmentId: string;
  now: string;
  standardIds: string[];
  template: TemplateLibraryItem;
  tenantId: string;
}

export interface ApplyTemplateAssignmentReadinessInput {
  assignment: Assignment;
  deliveryReadiness: AssignmentDeliveryReadiness;
  now: string;
  pipelineWarnings: string[];
  publishImmediately?: boolean;
}

export interface TemplateAssignmentReadinessApplication {
  assignment: Assignment;
  resultWarnings: string[];
}

export interface ApplyTemplateAssignmentSnapshotPatchInput {
  actorName: string;
  assignment: Assignment;
  classroomId: string;
  now: string;
  snapshot: EnterpriseSnapshot;
  templateId: string;
}

export interface ApplyTemplateAssignmentStatePatchInput {
  actorName: string;
  assignment: Assignment;
  auditEntries: AuditLogEntry[];
  classroomId: string;
  now: string;
  state: EnterpriseStateFile;
  templateId: string;
}

export interface TemplateAssignmentSourceReadiness {
  classroom: ClassroomGroup;
  template: TemplateLibraryItem & { resource: GeneratedResource };
}

export interface TemplateAssignmentAuditPayloads {
  assignmentCreatedMetadata: Record<string, boolean | null | number | string>;
  lmsSyncedMetadata?: Record<string, null | string>;
  templateAssignmentCreatedMetadata: Record<string, boolean | number | string>;
}

export interface TemplateAssignmentCreationArtifacts {
  assignmentWithReadiness: Assignment;
  auditPayloads: TemplateAssignmentAuditPayloads;
  readinessApplication: TemplateAssignmentReadinessApplication;
  resource: GeneratedResource;
  rubric?: AssignmentRubric;
  sourceTemplateVersionId: string;
}

export interface TemplateAssignmentCreationPlan {
  assignmentId: string;
  artifacts: TemplateAssignmentCreationArtifacts;
}

export interface BuildTemplateAssignmentCreationPlanInput {
  actor: TemplateAssignmentActorContext;
  assignmentIdFactory?: () => string;
  classroom: ClassroomGroup;
  deliveryReadinessFactory: (assignment: Assignment) => AssignmentDeliveryReadiness;
  lmsIntegration?: LmsIntegration;
  now: string;
  pipelineWarnings: string[];
  policyDecisionId: string;
  request: TemplateAssignmentPipelineInput;
  standardIds: string[];
  template: TemplateLibraryItem & { resource: GeneratedResource };
  templateApprovalStatus: ApprovalStatus;
  templateVersionIdFactory: (templateId: string, version: number) => string;
}

export interface TemplateAssignmentAuditDescriptor {
  action: AuditAction;
  entityId: string;
  entityType: AuditLogEntry["entityType"];
  metadata: Record<string, boolean | null | number | string>;
}

export interface TemplateAssignmentCreationWorkflowDependencies<
  Actor extends TemplateAssignmentWorkflowActor
> {
  applyPolicyDecision: (
    action: PolicyAction,
    actor: Actor,
    context: PolicyContext
  ) => Promise<PolicyDecision>;
  assertPolicyAllowed: (decision: PolicyDecision) => void;
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  computeAssignmentDeliveryReadiness: (
    snapshot: EnterpriseSnapshot,
    assignment: Assignment
  ) => AssignmentDeliveryReadiness;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  isTemplateVisibleToActor: (
    snapshot: EnterpriseSnapshot,
    actor: Actor,
    template: TemplateLibraryItem
  ) => boolean;
  loadState: () => Promise<EnterpriseStateFile>;
  resourceSafetyRiskForPolicy: (
    resource: GeneratedResource
  ) => PolicyContext["resourceSafetyRiskLevel"];
  resourceSafetyStatusForPolicy: (
    resource: GeneratedResource
  ) => PolicyContext["resourceSafetyStatus"];
  persistTemplateAssignmentCreationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  templateVersionIdFactory: (templateId: string, version: number) => string;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export function templateAssignmentStandardIds(template: TemplateLibraryItem): string[] {
  return Array.from(new Set(template.standardIds ?? template.rubric?.standardIds ?? []));
}

function shouldUsePostgresAuthoritativeTemplateAssignmentPersistence(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertTemplateAssignmentPersistenceAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  persistTemplateAssignmentCreationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeTemplateAssignmentPersistence()) {
    return false;
  }

  if (!input.baseSnapshot || !input.persistTemplateAssignmentCreationToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative template assignment creation requires a PostgreSQL-backed base snapshot and persistence dependency."
    );
  }

  return true;
}

export function templateAssignmentApprovalStatus(
  template: TemplateLibraryItem
): ApprovalStatus {
  return (
    template.sourceApprovalStatus ??
    (template.approved && template.governanceStatus === "school_safe" ? "approved" : "pending")
  );
}

export function prepareTemplateAssignmentPipeline(input: {
  curriculumStandards: Pick<CurriculumStandard, "id">[];
  integrations: LmsIntegration[];
  request: TemplateAssignmentPipelineInput;
  template: TemplateLibraryItem;
}): TemplateAssignmentPipelinePreparation {
  const standardIds = templateAssignmentStandardIds(input.template);
  const knownStandardIds = new Set(input.curriculumStandards.map((standard) => standard.id));
  const unknownStandardIds = standardIds.filter((id) => !knownStandardIds.has(id));

  if (unknownStandardIds.length) {
    throw new EnterpriseRepositoryError(
      409,
      `Template references unknown curriculum standard id(s): ${unknownStandardIds.join(", ")}.`
    );
  }

  const lmsIntegration = input.request.syncToLms
    ? input.request.lmsIntegrationId
      ? input.integrations.find((integration) => integration.id === input.request.lmsIntegrationId)
      : input.integrations.find((integration) => integration.status === "connected")
    : undefined;

  if (input.request.syncToLms && input.request.lmsIntegrationId && !lmsIntegration) {
    throw new EnterpriseRepositoryError(404, "Requested LMS integration was not found.");
  }

  if (input.request.syncToLms && lmsIntegration && lmsIntegration.status !== "connected") {
    throw new EnterpriseRepositoryError(
      409,
      "LMS integration must be connected before template assignments can sync."
    );
  }

  return {
    lmsIntegration,
    standardIds,
    templateApprovalStatus: templateAssignmentApprovalStatus(input.template),
    warnings: templateAssignmentPipelineWarnings({
      attachRubric: input.request.attachRubric,
      lmsIntegration,
      standardIds,
      syncToLms: Boolean(input.request.syncToLms),
      template: input.template
    })
  };
}

export function assertTemplateAssignmentSourceReady(input: {
  classroom?: ClassroomGroup;
  template?: TemplateLibraryItem;
  templateVisible?: boolean;
}): TemplateAssignmentSourceReadiness {
  if (!input.template) {
    throw new EnterpriseRepositoryError(404, "Template was not found.");
  }

  if (input.templateVisible === false) {
    throw new EnterpriseRepositoryError(403, "Template is not visible to this actor.");
  }

  if (
    input.template.lifecycleStatus !== "published" ||
    input.template.governanceStatus !== "school_safe"
  ) {
    throw new EnterpriseRepositoryError(
      409,
      "Template must be published and school-safe before it can create assignments."
    );
  }

  const resource = input.template.resource;

  if (!resource) {
    throw new EnterpriseRepositoryError(409, "Template has no attached resource to assign.");
  }

  if (!input.classroom) {
    throw new EnterpriseRepositoryError(404, "Classroom group was not found.");
  }

  return {
    classroom: input.classroom,
    template: {
      ...input.template,
      resource
    }
  };
}

export function templateAssignmentLmsExternalUrl(
  assignmentId: string,
  lmsIntegration?: LmsIntegration
): string | undefined {
  return lmsIntegration
    ? `https://classroom.example.digentra.local/assignments/${assignmentId}`
    : undefined;
}

export function copyTemplateResourceToAssignment(
  template: TemplateLibraryItem,
  assignmentId: string,
  now: string
): GeneratedResource {
  if (!template.resource) {
    throw new EnterpriseRepositoryError(409, "Template has no attached resource to assign.");
  }

  return {
    ...cloneTemplateAssignmentValue(template.resource),
    id: `${template.resource.id}_assignment_${assignmentId}`,
    createdAt: now
  };
}

export function copyTemplateRubricToAssignment(
  input: CopyTemplateRubricToAssignmentInput
): AssignmentRubric | undefined {
  if (!input.template.rubric) {
    return undefined;
  }

  return normalizeAssignmentRubric(
    {
      ...cloneTemplateAssignmentValue(input.template.rubric),
      id: `rubric_${input.assignmentId}`,
      assignmentId: input.assignmentId,
      createdAt: input.now,
      updatedAt: input.now
    },
    input.assignmentId,
    input.tenantId,
    input.standardIds
  );
}

export function buildTemplateAssignmentRecord(
  input: BuildTemplateAssignmentRecordInput
): Assignment {
  const lmsReady = Boolean(input.lmsIntegration);

  return {
    id: input.assignmentId,
    tenantId: input.actor.tenantId,
    title: input.input.title?.trim() || input.template.sourceResourceTitle || input.template.title,
    classroomId: input.classroom.id,
    resourceType: input.template.resourceType,
    dueAt: input.input.dueAt,
    status: "assigned",
    deliveryStatus: input.input.publishImmediately ? "delivered" : "ready",
    studentVisible: Boolean(input.input.publishImmediately),
    deliveredAt: input.input.publishImmediately ? input.now : undefined,
    deliveryReadiness: {
      status: input.input.publishImmediately ? "delivered" : "ready",
      studentVisible: Boolean(input.input.publishImmediately),
      resourceReady: true,
      approvalReady: input.templateApprovalStatus === "approved",
      lmsReady,
      dueDateReady: true,
      blockers: [],
      warnings: [],
      recommendedActions: []
    },
    studentCompletionRate: 0,
    organizationUnitId: input.classroom.organizationUnitId,
    approvalId: input.template.sourceApprovalId,
    approvalStatus: input.templateApprovalStatus,
    policyDecisionId: input.policyDecisionId,
    resource: input.resource,
    standardIds: input.standardIds,
    rubric: input.rubric,
    sourceTemplateId: input.template.id,
    sourceTemplateTitle: input.template.title,
    sourceTemplateVersion: input.template.version,
    sourceTemplateVersionId: input.templateVersionId,
    lmsSyncStatus: input.lmsIntegration ? "synced" : "not_synced",
    lmsIntegrationId: input.lmsIntegration?.id,
    lmsName: input.lmsIntegration?.name,
    lmsSyncedAt: input.lmsSyncedAt,
    lmsExternalUrl: input.lmsExternalUrl
  };
}

export function applyTemplateAssignmentReadiness(
  input: ApplyTemplateAssignmentReadinessInput
): TemplateAssignmentReadinessApplication {
  const canPublishNow = Boolean(
    input.publishImmediately && !input.deliveryReadiness.blockers.length
  );
  const resultWarnings = input.publishImmediately && !canPublishNow
    ? [
        ...input.pipelineWarnings,
        "Publish was requested, but delivery blockers kept this assignment in draft readiness."
      ]
    : input.pipelineWarnings;

  return {
    assignment: {
      ...input.assignment,
      deliveredAt: canPublishNow ? input.now : undefined,
      studentVisible: canPublishNow,
      deliveryReadiness: {
        ...input.deliveryReadiness,
        warnings: uniqueTemplateAssignmentWarnings([
          ...input.deliveryReadiness.warnings,
          ...input.pipelineWarnings
        ])
      },
      deliveryStatus: canPublishNow
        ? "delivered"
        : input.deliveryReadiness.status === "delivered"
          ? "ready"
          : input.deliveryReadiness.status
    },
    resultWarnings
  };
}

export function applyTemplateAssignmentSnapshotPatch(
  input: ApplyTemplateAssignmentSnapshotPatchInput
): EnterpriseSnapshot {
  return {
    ...input.snapshot,
    assignments: [input.assignment, ...input.snapshot.assignments],
    templates: input.snapshot.templates.map((item) =>
      item.id === input.templateId
        ? {
            ...item,
            usageCount: (item.usageCount ?? 0) + 1,
            lastUsedAt: input.now,
            lastUsedByName: input.actorName,
            lastAssignedAt: input.now,
            lastAssignedClassroomId: input.classroomId,
            lastAssignedByName: input.actorName
          }
        : item
    )
  };
}

export function applyTemplateAssignmentStatePatch(
  input: ApplyTemplateAssignmentStatePatchInput
): EnterpriseStateFile {
  return {
    ...input.state,
    snapshot: applyTemplateAssignmentSnapshotPatch({
      actorName: input.actorName,
      assignment: input.assignment,
      classroomId: input.classroomId,
      now: input.now,
      snapshot: input.state.snapshot,
      templateId: input.templateId
    }),
    auditLog: [...input.auditEntries, ...input.state.auditLog]
  };
}

export function buildTemplateAssignmentPipelineResult(input: {
  assignment: Assignment;
  resultWarnings: string[];
  snapshot: EnterpriseSnapshot;
  template: TemplateLibraryItem;
}): TemplateAssignmentPipelineResult {
  return {
    snapshot: input.snapshot,
    assignment: input.assignment,
    template: input.template,
    status: input.assignment.deliveryReadiness.blockers.length ? "needs_review" : "created",
    blockers: input.assignment.deliveryReadiness.blockers,
    warnings: uniqueTemplateAssignmentWarnings([
      ...input.assignment.deliveryReadiness.warnings,
      ...input.resultWarnings
    ])
  };
}

export function buildTemplateAssignmentPipelineResultFromState(input: {
  plan: TemplateAssignmentCreationPlan;
  state: EnterpriseStateFile;
  template: TemplateLibraryItem;
}): TemplateAssignmentPipelineResult {
  const savedAssignment =
    input.state.snapshot.assignments.find((item) => item.id === input.plan.assignmentId) ??
    input.plan.artifacts.assignmentWithReadiness;
  const savedTemplate =
    input.state.snapshot.templates.find((item) => item.id === input.template.id) ??
    input.template;

  return buildTemplateAssignmentPipelineResult({
    snapshot: input.state.snapshot,
    assignment: savedAssignment,
    template: savedTemplate,
    resultWarnings: input.plan.artifacts.readinessApplication.resultWarnings
  });
}

export function buildTemplateAssignmentCreationArtifacts(input: {
  actor: TemplateAssignmentActorContext;
  assignmentId: string;
  classroom: ClassroomGroup;
  deliveryReadinessFactory: (assignment: Assignment) => AssignmentDeliveryReadiness;
  lmsIntegration?: LmsIntegration;
  now: string;
  pipelineWarnings: string[];
  policyDecisionId: string;
  request: TemplateAssignmentPipelineInput;
  standardIds: string[];
  template: TemplateLibraryItem;
  templateApprovalStatus: ApprovalStatus;
  templateVersionId: string;
}): TemplateAssignmentCreationArtifacts {
  const resource = copyTemplateResourceToAssignment(
    input.template,
    input.assignmentId,
    input.now
  );
  const rubric = input.request.attachRubric
    ? copyTemplateRubricToAssignment({
        assignmentId: input.assignmentId,
        now: input.now,
        standardIds: input.standardIds,
        template: input.template,
        tenantId: input.actor.tenantId
      })
    : undefined;
  const lmsSyncedAt = input.lmsIntegration ? input.now : undefined;
  const lmsExternalUrl = templateAssignmentLmsExternalUrl(
    input.assignmentId,
    input.lmsIntegration
  );
  const assignment = buildTemplateAssignmentRecord({
    actor: input.actor,
    assignmentId: input.assignmentId,
    classroom: input.classroom,
    input: input.request,
    lmsExternalUrl,
    lmsIntegration: input.lmsIntegration,
    lmsSyncedAt,
    now: input.now,
    policyDecisionId: input.policyDecisionId,
    resource,
    rubric,
    standardIds: input.standardIds,
    template: input.template,
    templateApprovalStatus: input.templateApprovalStatus,
    templateVersionId: input.templateVersionId
  });
  const readinessApplication = applyTemplateAssignmentReadiness({
    assignment,
    deliveryReadiness: input.deliveryReadinessFactory(assignment),
    now: input.now,
    pipelineWarnings: input.pipelineWarnings,
    publishImmediately: input.request.publishImmediately
  });
  const assignmentWithReadiness = readinessApplication.assignment;

  return {
    assignmentWithReadiness,
    auditPayloads: buildTemplateAssignmentAuditPayloads({
      assignment: assignmentWithReadiness,
      assignmentId: input.assignmentId,
      classroom: input.classroom,
      lmsExternalUrl,
      lmsIntegration: input.lmsIntegration,
      policyDecisionId: input.policyDecisionId,
      publishImmediately: input.request.publishImmediately,
      resource,
      rubric,
      standardIds: input.standardIds,
      template: input.template,
      templateVersionId: input.templateVersionId
    }),
    readinessApplication,
    resource,
    rubric,
    sourceTemplateVersionId: input.templateVersionId
  };
}

export function buildTemplateAssignmentCreationPlan(
  input: BuildTemplateAssignmentCreationPlanInput
): TemplateAssignmentCreationPlan {
  const assignmentId = input.assignmentIdFactory?.() ?? defaultTemplateAssignmentId();
  const templateVersionId =
    input.template.currentVersionId ??
    input.templateVersionIdFactory(input.template.id, input.template.version);

  return {
    assignmentId,
    artifacts: buildTemplateAssignmentCreationArtifacts({
      actor: input.actor,
      assignmentId,
      classroom: input.classroom,
      deliveryReadinessFactory: input.deliveryReadinessFactory,
      lmsIntegration: input.lmsIntegration,
      now: input.now,
      pipelineWarnings: input.pipelineWarnings,
      policyDecisionId: input.policyDecisionId,
      request: input.request,
      standardIds: input.standardIds,
      template: input.template,
      templateApprovalStatus: input.templateApprovalStatus,
      templateVersionId
    })
  };
}

export async function runTemplateAssignmentCreationWorkflow<
  Actor extends TemplateAssignmentWorkflowActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: TemplateAssignmentCreationWorkflowDependencies<Actor>;
  request: TemplateAssignmentPipelineInput;
}): Promise<TemplateAssignmentPipelineResult> {
  const request = validateTemplateAssignmentPipelineInput(input.request);
  const usePostgresAuthoritativePersistence = assertTemplateAssignmentPersistenceAuthority({
    baseSnapshot: input.baseSnapshot,
    persistTemplateAssignmentCreationToPostgres:
      input.dependencies.persistTemplateAssignmentCreationToPostgres
  });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  const candidateTemplate = baselineSnapshot.templates.find(
    (item) => item.id === request.templateId
  );
  const candidateClassroom = baselineSnapshot.classrooms.find(
    (item) => item.id === request.classroomId
  );

  if (candidateTemplate) {
    input.dependencies.assertTenantScoped(input.actor, candidateTemplate.tenantId);
  }

  const { classroom, template } = assertTemplateAssignmentSourceReady({
    classroom: candidateClassroom,
    template: candidateTemplate,
    templateVisible: candidateTemplate
      ? input.dependencies.isTemplateVisibleToActor(
          baselineSnapshot,
          input.actor,
          candidateTemplate
        )
      : undefined
  });
  input.dependencies.assertTenantScoped(input.actor, classroom.tenantId);

  const {
    lmsIntegration,
    standardIds,
    templateApprovalStatus,
    warnings: pipelineWarnings
  } = prepareTemplateAssignmentPipeline({
    curriculumStandards: baselineSnapshot.curriculumStandards,
    integrations: baselineSnapshot.integrations,
    request,
    template
  });
  const decision = await input.dependencies.applyPolicyDecision(
    "assignment.create",
    input.actor,
    {
      entityType: "template",
      entityId: template.id,
      organizationUnitId: classroom.organizationUnitId,
      classroomId: classroom.id,
      resourceId: template.resource.id,
      resourceSafetyStatus: input.dependencies.resourceSafetyStatusForPolicy(
        template.resource
      ),
      resourceSafetyRiskLevel: input.dependencies.resourceSafetyRiskForPolicy(
        template.resource
      ),
      approvalStatus: templateApprovalStatus,
      hasResource: true
    }
  );
  input.dependencies.assertPolicyAllowed(decision);

  const now = new Date().toISOString();
  const assignmentPlan = buildTemplateAssignmentCreationPlan({
    actor: input.actor,
    classroom,
    deliveryReadinessFactory: (assignment) =>
      input.dependencies.computeAssignmentDeliveryReadiness(
        baselineSnapshot,
        assignment
      ),
    lmsIntegration,
    now,
    pipelineWarnings,
    policyDecisionId: decision.id,
    request,
    standardIds,
    template,
    templateApprovalStatus,
    templateVersionIdFactory: input.dependencies.templateVersionIdFactory
  });
  const auditEntries = templateAssignmentAuditDescriptors({
    assignmentId: assignmentPlan.assignmentId,
    artifacts: assignmentPlan.artifacts,
    templateId: template.id
  }).map((descriptor) =>
    input.dependencies.createAuditLogEntry(
      input.actor,
      descriptor.action,
      descriptor.entityType,
      descriptor.entityId,
      descriptor.metadata
    )
  );

  if (usePostgresAuthoritativePersistence) {
    const persistedSnapshot =
      await input.dependencies.persistTemplateAssignmentCreationToPostgres!({
        auditLog: auditEntries,
        snapshot: applyTemplateAssignmentSnapshotPatch({
          actorName: input.actor.name,
          assignment: assignmentPlan.artifacts.assignmentWithReadiness,
          classroomId: classroom.id,
          now,
          snapshot: baselineSnapshot,
          templateId: template.id
        })
      });
    const persistedAssignment = persistedSnapshot.assignments.find(
      (item) => item.id === assignmentPlan.assignmentId
    );
    const persistedTemplate = persistedSnapshot.templates.find(
      (item) => item.id === template.id
    );

    if (!persistedAssignment || !persistedTemplate) {
      throw new EnterpriseRepositoryError(500, "Template assignment creation was not persisted.");
    }

    input.dependencies.assertTenantScoped(input.actor, persistedAssignment.tenantId);
    input.dependencies.assertTenantScoped(input.actor, persistedTemplate.tenantId);

    return buildTemplateAssignmentPipelineResultFromState({
      plan: assignmentPlan,
      state: {
        auditLog: auditEntries,
        schemaVersion: 1,
        snapshot: persistedSnapshot,
        updatedAt: new Date().toISOString()
      },
      template
    });
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          assignments: input.baseSnapshot.assignments,
          classrooms: input.baseSnapshot.classrooms,
          curriculumStandards: input.baseSnapshot.curriculumStandards,
          integrations: input.baseSnapshot.integrations,
          securityPolicy: input.baseSnapshot.securityPolicy,
          templates: input.baseSnapshot.templates
        }
      : stateToUpdate.snapshot;

    return applyTemplateAssignmentStatePatch({
      actorName: input.actor.name,
      assignment: assignmentPlan.artifacts.assignmentWithReadiness,
      auditEntries,
      classroomId: classroom.id,
      now,
      state: {
        ...stateToUpdate,
        snapshot: liveSnapshot
      },
      templateId: template.id
    });
  });

  return buildTemplateAssignmentPipelineResultFromState({
    plan: assignmentPlan,
    state,
    template
  });
}

export function templateAssignmentAuditDescriptors(input: {
  assignmentId: string;
  artifacts: TemplateAssignmentCreationArtifacts;
  templateId: string;
}): TemplateAssignmentAuditDescriptor[] {
  return [
    ...(input.artifacts.auditPayloads.lmsSyncedMetadata
      ? [
          {
            action: "assignment.lms_synced" as const,
            entityId: input.assignmentId,
            entityType: "assignment" as const,
            metadata: input.artifacts.auditPayloads.lmsSyncedMetadata
          }
        ]
      : []),
    {
      action: "template.assignment.created",
      entityId: input.templateId,
      entityType: "template",
      metadata: input.artifacts.auditPayloads.templateAssignmentCreatedMetadata
    },
    {
      action: "assignment.created",
      entityId: input.assignmentId,
      entityType: "assignment",
      metadata: input.artifacts.auditPayloads.assignmentCreatedMetadata
    }
  ];
}

export function buildTemplateAssignmentAuditPayloads(input: {
  assignment: Assignment;
  assignmentId: string;
  classroom: ClassroomGroup;
  lmsExternalUrl?: string;
  lmsIntegration?: LmsIntegration;
  policyDecisionId: string;
  publishImmediately?: boolean;
  resource: GeneratedResource;
  rubric?: AssignmentRubric;
  standardIds: string[];
  template: TemplateLibraryItem;
  templateVersionId: string;
}): TemplateAssignmentAuditPayloads {
  return {
    assignmentCreatedMetadata: {
      classroomId: input.classroom.id,
      resourceId: input.resource.id,
      resourceType: input.template.resourceType,
      approvalId: input.template.sourceApprovalId || null,
      policyDecisionId: input.policyDecisionId,
      deliveryStatus: input.assignment.deliveryStatus,
      templateId: input.template.id
    },
    lmsSyncedMetadata: input.lmsIntegration
      ? {
          integrationId: input.lmsIntegration.id,
          integrationName: input.lmsIntegration.name,
          lmsExternalUrl: input.lmsExternalUrl ?? null
        }
      : undefined,
    templateAssignmentCreatedMetadata: {
      assignmentId: input.assignmentId,
      classroomId: input.classroom.id,
      resourceId: input.resource.id,
      standardCount: input.standardIds.length,
      rubricAttached: Boolean(input.rubric),
      templateVersion: input.template.version,
      templateVersionId: input.templateVersionId,
      publishImmediately: Boolean(input.publishImmediately),
      syncToLms: Boolean(input.lmsIntegration),
      policyDecisionId: input.policyDecisionId
    }
  };
}

function templateAssignmentPipelineWarnings(input: {
  attachRubric: boolean;
  lmsIntegration?: LmsIntegration;
  standardIds: string[];
  syncToLms: boolean;
  template: TemplateLibraryItem;
}): string[] {
  const warnings: string[] = [];

  if (input.syncToLms && !input.lmsIntegration) {
    warnings.push("LMS sync was requested, but no connected LMS integration is available.");
  }

  if (input.attachRubric && !input.template.rubric) {
    warnings.push("Template assignment was created without a rubric because none is attached.");
  }

  if (!input.standardIds.length) {
    warnings.push("Template has no curriculum standards attached.");
  }

  return warnings;
}

function cloneTemplateAssignmentValue<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function defaultTemplateAssignmentId(): string {
  return `assign_${Date.now()}_${randomUUID().slice(0, 8)}`;
}

function uniqueTemplateAssignmentWarnings(warnings: string[]): string[] {
  return Array.from(new Set(warnings));
}
