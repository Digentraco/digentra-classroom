import { randomUUID } from "crypto";
import type {
  ApprovalRequest,
  AuditAction,
  AuditLogEntry,
  EnterpriseSnapshot,
  PolicyAction,
  PolicyDecision,
  PolicyViolation,
  PublishTemplateInput,
  TemplateLibraryItem
} from "../../src/features/enterprise/types";
import type { GeneratedResource } from "../../src/features/resource-generation/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import type { PolicyContext } from "./enterprisePolicyDecision";

export interface TemplatePublicationActor {
  id: string;
  name: string;
  tenantId: string;
}

export type PublishableTemplateApproval = ApprovalRequest & {
  resource: GeneratedResource;
};

export interface TemplatePublicationArtifacts {
  reviewDueAt: string;
  template: TemplateLibraryItem;
  templateId: string;
}

export interface ApplyTemplatePublicationStatePatchInput {
  auditEntries: AuditLogEntry[];
  state: EnterpriseStateFile;
  template: TemplateLibraryItem;
}

export interface TemplatePublicationWorkflowDependencies<
  Actor extends TemplatePublicationActor
> {
  applyPolicyDecision: (
    action: PolicyAction,
    actor: Actor,
    context: PolicyContext
  ) => Promise<PolicyDecision>;
  assertOperationalPolicyGateClear: (
    snapshot: EnterpriseSnapshot,
    input: {
      actions: PolicyAction[];
      entityId?: string;
      entityType?: PolicyViolation["entityType"];
      label: string;
    }
  ) => PolicyViolation[];
  assertPolicyAllowed: (decision: PolicyDecision) => void;
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  isTenantWideTemplateRole: (actor: Actor) => boolean;
  loadState: () => Promise<EnterpriseStateFile>;
  organizationUnitNameFor: (
    snapshot: EnterpriseSnapshot,
    organizationUnitId?: string
  ) => string | undefined;
  resolveOrganizationUnitId: (
    snapshot: EnterpriseSnapshot,
    organizationUnitId?: string
  ) => string | undefined;
  resolveScopedOrganizationUnitId: (
    snapshot: EnterpriseSnapshot,
    actor: Actor,
    organizationUnitId?: string
  ) => string | undefined;
  resourceSafetyRiskForPolicy: (
    resource: GeneratedResource | undefined
  ) => PolicyContext["resourceSafetyRiskLevel"];
  resourceSafetyStatusForPolicy: (
    resource: GeneratedResource | undefined
  ) => PolicyContext["resourceSafetyStatus"];
  templateVersionIdFactory: (templateId: string, version: number) => string;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export function assertTemplateApprovalPublishable(input: {
  approval: ApprovalRequest;
  existingTemplate?: TemplateLibraryItem;
}): PublishableTemplateApproval {
  if (input.approval.status !== "approved") {
    throw new EnterpriseRepositoryError(409, "Only approved resources can be published.");
  }

  if (!input.approval.resource) {
    throw new EnterpriseRepositoryError(409, "Approval has no attached resource to publish.");
  }

  if (input.existingTemplate) {
    throw new EnterpriseRepositoryError(
      409,
      "This approval has already been published to the template library."
    );
  }

  return {
    ...input.approval,
    resource: input.approval.resource
  };
}

export function buildTemplateFromApproval(input: {
  actor: TemplatePublicationActor;
  approval: PublishableTemplateApproval;
  now: string;
  organizationUnitId?: string;
  organizationUnitName?: string;
  publishInput: PublishTemplateInput;
  reviewDueAt: string;
  templateId: string;
  templateVersionId: string;
}): TemplateLibraryItem {
  return {
    id: input.templateId,
    tenantId: input.actor.tenantId,
    title: input.publishInput.title.trim(),
    version: 1,
    currentVersionId: input.templateVersionId,
    resourceType: input.approval.resourceType,
    subject: input.approval.subject,
    gradeBand: input.publishInput.gradeBand.trim(),
    visibility: input.publishInput.visibility,
    lifecycleStatus: "published",
    governanceStatus: "school_safe",
    organizationUnitId: input.organizationUnitId,
    organizationUnitName: input.organizationUnitName,
    approved: true,
    sourceApprovalId: input.approval.id,
    sourceApprovalStatus: input.approval.status,
    currentVersionApprovalId: input.approval.id,
    currentVersionApprovalStatus: input.approval.status,
    approvedVersionId: input.templateVersionId,
    approvedVersion: 1,
    sourceResourceId: input.approval.resource.id,
    sourceResourceTitle: input.approval.resource.title,
    usageCount: 0,
    tags: [
      input.approval.resourceType,
      input.approval.subject,
      input.publishInput.gradeBand.trim()
    ],
    provenanceSummary: `Approved through review workflow and published by ${input.actor.name}.`,
    reviewDueAt: input.reviewDueAt,
    resource: input.approval.resource,
    standardIds: [],
    versionHistory: [],
    changeSummary: "Initial approved template publication.",
    versionCreatedAt: input.now,
    versionCreatedById: input.actor.id,
    versionCreatedByName: input.actor.name,
    createdAt: input.now,
    createdById: input.actor.id,
    createdByName: input.actor.name
  };
}

export function buildTemplatePublicationArtifacts(input: {
  actor: TemplatePublicationActor;
  approval: PublishableTemplateApproval;
  now: string;
  organizationUnitId?: string;
  organizationUnitName?: string;
  publishInput: PublishTemplateInput;
  reviewDueAtFactory?: () => string;
  templateIdFactory?: () => string;
  templateVersionIdFactory: (templateId: string, version: number) => string;
}): TemplatePublicationArtifacts {
  const templateId = input.templateIdFactory?.() ?? defaultPublishedTemplateId();
  const reviewDueAt =
    input.reviewDueAtFactory?.() ??
    new Date(Date.now() + 180 * 24 * 60 * 60 * 1000).toISOString();

  return {
    reviewDueAt,
    templateId,
    template: buildTemplateFromApproval({
      actor: input.actor,
      approval: input.approval,
      now: input.now,
      organizationUnitId: input.organizationUnitId,
      organizationUnitName: input.organizationUnitName,
      publishInput: input.publishInput,
      reviewDueAt,
      templateId,
      templateVersionId: input.templateVersionIdFactory(templateId, 1)
    })
  };
}

export function applyTemplatePublicationSnapshotPatch(
  snapshot: EnterpriseSnapshot,
  template: TemplateLibraryItem
): EnterpriseSnapshot {
  return {
    ...snapshot,
    templates: [template, ...snapshot.templates]
  };
}

export function applyTemplatePublicationStatePatch(
  input: ApplyTemplatePublicationStatePatchInput
): EnterpriseStateFile {
  return {
    ...input.state,
    snapshot: applyTemplatePublicationSnapshotPatch(input.state.snapshot, input.template),
    auditLog: [...input.auditEntries, ...input.state.auditLog]
  };
}

export function templatePublishedAuditMetadata(input: {
  approval: PublishableTemplateApproval;
  complianceGateViolations: PolicyViolation[];
  organizationUnitId?: string;
  policyDecisionId: string;
  publishInput: PublishTemplateInput;
}): Record<string, null | string> {
  return {
    approvalId: input.approval.id,
    visibility: input.publishInput.visibility,
    organizationUnitId: input.organizationUnitId || null,
    resourceId: input.approval.resource.id,
    policyDecisionId: input.policyDecisionId,
    complianceGateViolationIds: input.complianceGateViolations
      .map((violation) => violation.id)
      .join(",")
  };
}

export async function runTemplateApprovalPublicationWorkflow<
  Actor extends TemplatePublicationActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: TemplatePublicationWorkflowDependencies<Actor>;
  request: PublishTemplateInput;
}): Promise<EnterpriseSnapshot> {
  const currentState = await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState.snapshot;
  const approval = baselineSnapshot.approvals.find(
    (item) => item.id === input.request.approvalId
  );

  if (!approval) {
    throw new EnterpriseRepositoryError(404, "Approval request was not found.");
  }

  input.dependencies.assertTenantScoped(input.actor, approval.tenantId);

  if (
    input.request.visibility === "district" &&
    !input.dependencies.isTenantWideTemplateRole(input.actor)
  ) {
    throw new EnterpriseRepositoryError(
      403,
      "Only tenant or curriculum leaders can publish district-wide templates."
    );
  }

  const districtOrganizationUnitId = baselineSnapshot.organizationUnits.find(
    (unit) => unit.type === "district" && unit.status !== "archived"
  )?.id;
  const organizationUnitId =
    input.request.visibility === "district"
      ? input.dependencies.resolveOrganizationUnitId(
          baselineSnapshot,
          input.request.organizationUnitId ?? districtOrganizationUnitId
        )
      : input.dependencies.resolveScopedOrganizationUnitId(
          baselineSnapshot,
          input.actor,
          input.request.organizationUnitId ?? approval.organizationUnitId
        );
  const decision = await input.dependencies.applyPolicyDecision(
    "template.publish",
    input.actor,
    {
      entityType: "approval",
      entityId: approval.id,
      organizationUnitId,
      approvalStatus: approval.status,
      resourceSafetyStatus: input.dependencies.resourceSafetyStatusForPolicy(
        approval.resource
      ),
      resourceSafetyRiskLevel: input.dependencies.resourceSafetyRiskForPolicy(
        approval.resource
      ),
      hasResource: Boolean(approval.resource)
    }
  );
  input.dependencies.assertPolicyAllowed(decision);
  input.dependencies.assertOperationalPolicyGateClear(
    baselineSnapshot,
    {
      label: "template publish",
      actions: ["template.publish"],
      entityType: "approval",
      entityId: approval.id
    }
  );

  const existingTemplate = baselineSnapshot.templates.find(
    (item) => item.sourceApprovalId === input.request.approvalId
  );
  assertTemplateApprovalPublishable({
    approval,
    existingTemplate
  });
  const now = new Date().toISOString();

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          approvals: input.baseSnapshot.approvals,
          organizationUnits: input.baseSnapshot.organizationUnits,
          policyViolations: input.baseSnapshot.policyViolations,
          securityPolicy: input.baseSnapshot.securityPolicy,
          templates: input.baseSnapshot.templates
        }
      : stateToUpdate.snapshot;
    const liveApproval = liveSnapshot.approvals.find(
      (item) => item.id === input.request.approvalId
    );

    if (!liveApproval) {
      throw new EnterpriseRepositoryError(404, "Approval request was not found.");
    }

    input.dependencies.assertTenantScoped(input.actor, liveApproval.tenantId);

    const liveDistrictOrganizationUnitId = liveSnapshot.organizationUnits.find(
      (unit) => unit.type === "district" && unit.status !== "archived"
    )?.id;
    const liveOrganizationUnitId =
      input.request.visibility === "district"
        ? input.dependencies.resolveOrganizationUnitId(
            liveSnapshot,
            input.request.organizationUnitId ?? liveDistrictOrganizationUnitId
          )
        : input.dependencies.resolveScopedOrganizationUnitId(
            liveSnapshot,
            input.actor,
            input.request.organizationUnitId ?? liveApproval.organizationUnitId
          );
    const liveOrganizationUnitName = input.dependencies.organizationUnitNameFor(
      liveSnapshot,
      liveOrganizationUnitId
    );
    const livePolicyGateViolations = input.dependencies.assertOperationalPolicyGateClear(
      liveSnapshot,
      {
        label: "template publish",
        actions: ["template.publish"],
        entityType: "approval",
        entityId: liveApproval.id
      }
    );
    const liveExistingTemplate = liveSnapshot.templates.find(
      (item) => item.sourceApprovalId === input.request.approvalId
    );
    const livePublishableApproval = assertTemplateApprovalPublishable({
      approval: liveApproval,
      existingTemplate: liveExistingTemplate
    });
    const { template: liveTemplate } = buildTemplatePublicationArtifacts({
      actor: input.actor,
      approval: livePublishableApproval,
      now,
      organizationUnitId: liveOrganizationUnitId,
      organizationUnitName: liveOrganizationUnitName,
      publishInput: input.request,
      templateVersionIdFactory: input.dependencies.templateVersionIdFactory
    });
    const liveAuditMetadata = templatePublishedAuditMetadata({
      approval: livePublishableApproval,
      complianceGateViolations: livePolicyGateViolations,
      organizationUnitId: liveOrganizationUnitId,
      policyDecisionId: decision.id,
      publishInput: input.request
    });
    const auditEntry = input.dependencies.createAuditLogEntry(
      input.actor,
      "template.published",
      "template",
      liveTemplate.id,
      liveAuditMetadata
    );

    return applyTemplatePublicationStatePatch({
      auditEntries: [auditEntry],
      state: {
        ...stateToUpdate,
        snapshot: liveSnapshot
      },
      template: liveTemplate
    });
  });

  return state.snapshot;
}

function defaultPublishedTemplateId(): string {
  return `template_${Date.now()}_${randomUUID().slice(0, 8)}`;
}
