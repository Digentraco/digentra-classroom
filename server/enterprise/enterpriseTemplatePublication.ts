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
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import { validatePublishTemplateInput } from "./enterpriseTemplateValidation";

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
  persistTemplatePublicationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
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

function shouldUsePostgresAuthoritativeTemplatePublicationPersistence(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertTemplatePublicationPersistenceAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  persistTemplatePublicationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeTemplatePublicationPersistence()) {
    return false;
  }

  if (!input.baseSnapshot || !input.persistTemplatePublicationToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative template publication requires a PostgreSQL-backed base snapshot and persistence dependency."
    );
  }

  return true;
}

export async function runTemplateApprovalPublicationWorkflow<
  Actor extends TemplatePublicationActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: TemplatePublicationWorkflowDependencies<Actor>;
  request: PublishTemplateInput;
}): Promise<EnterpriseSnapshot> {
  const request = validatePublishTemplateInput(input.request);
  const usePostgresAuthoritativePersistence = assertTemplatePublicationPersistenceAuthority({
    baseSnapshot: input.baseSnapshot,
    persistTemplatePublicationToPostgres:
      input.dependencies.persistTemplatePublicationToPostgres
  });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  const approval = baselineSnapshot.approvals.find(
    (item) => item.id === request.approvalId
  );

  if (!approval) {
    throw new EnterpriseRepositoryError(404, "Approval request was not found.");
  }

  input.dependencies.assertTenantScoped(input.actor, approval.tenantId);

  if (
    request.visibility === "district" &&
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
    request.visibility === "district"
      ? input.dependencies.resolveOrganizationUnitId(
          baselineSnapshot,
          request.organizationUnitId ?? districtOrganizationUnitId
        )
      : input.dependencies.resolveScopedOrganizationUnitId(
          baselineSnapshot,
          input.actor,
          request.organizationUnitId ?? approval.organizationUnitId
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
    (item) => item.sourceApprovalId === request.approvalId
  );
  assertTemplateApprovalPublishable({
    approval,
    existingTemplate
  });
  const now = new Date().toISOString();

  if (usePostgresAuthoritativePersistence) {
    const organizationUnitName = input.dependencies.organizationUnitNameFor(
      baselineSnapshot,
      organizationUnitId
    );
    const complianceGateViolations = input.dependencies.assertOperationalPolicyGateClear(
      baselineSnapshot,
      {
        label: "template publish",
        actions: ["template.publish"],
        entityType: "approval",
        entityId: approval.id
      }
    );
    const publishableApproval = assertTemplateApprovalPublishable({
      approval,
      existingTemplate
    });
    const { template: publishedTemplate } = buildTemplatePublicationArtifacts({
      actor: input.actor,
      approval: publishableApproval,
      now,
      organizationUnitId,
      organizationUnitName,
      publishInput: request,
      templateVersionIdFactory: input.dependencies.templateVersionIdFactory
    });
    const auditEntry = input.dependencies.createAuditLogEntry(
      input.actor,
      "template.published",
      "template",
      publishedTemplate.id,
      templatePublishedAuditMetadata({
        approval: publishableApproval,
        complianceGateViolations,
        organizationUnitId,
        policyDecisionId: decision.id,
        publishInput: request
      })
    );
    const persistedSnapshot =
      await input.dependencies.persistTemplatePublicationToPostgres!({
        auditLog: [auditEntry],
        snapshot: applyTemplatePublicationSnapshotPatch(
          baselineSnapshot,
          publishedTemplate
        )
      });
    const persistedTemplate = persistedSnapshot.templates.find(
      (item) => item.id === publishedTemplate.id
    );

    if (!persistedTemplate) {
      throw new EnterpriseRepositoryError(500, "Template publication was not persisted.");
    }

    input.dependencies.assertTenantScoped(input.actor, persistedTemplate.tenantId);

    return persistedSnapshot;
  }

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
      (item) => item.id === request.approvalId
    );

    if (!liveApproval) {
      throw new EnterpriseRepositoryError(404, "Approval request was not found.");
    }

    input.dependencies.assertTenantScoped(input.actor, liveApproval.tenantId);

    const liveDistrictOrganizationUnitId = liveSnapshot.organizationUnits.find(
      (unit) => unit.type === "district" && unit.status !== "archived"
    )?.id;
    const liveOrganizationUnitId =
      request.visibility === "district"
        ? input.dependencies.resolveOrganizationUnitId(
            liveSnapshot,
            request.organizationUnitId ?? liveDistrictOrganizationUnitId
          )
        : input.dependencies.resolveScopedOrganizationUnitId(
            liveSnapshot,
            input.actor,
            request.organizationUnitId ?? liveApproval.organizationUnitId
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
      (item) => item.sourceApprovalId === request.approvalId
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
      publishInput: request,
      templateVersionIdFactory: input.dependencies.templateVersionIdFactory
    });
    const liveAuditMetadata = templatePublishedAuditMetadata({
      approval: livePublishableApproval,
      complianceGateViolations: livePolicyGateViolations,
      organizationUnitId: liveOrganizationUnitId,
      policyDecisionId: decision.id,
      publishInput: request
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
