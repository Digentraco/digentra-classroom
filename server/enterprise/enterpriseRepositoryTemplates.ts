import type { EnterpriseActor } from "./enterpriseActor";
import type {
  CreateTemplateVersionInput,
  EnterpriseSnapshot,
  PublishTemplateInput,
  RollbackTemplateVersionInput,
  TemplateAssignmentPipelineInput,
  TemplateAssignmentPipelineResult,
  TemplateLibraryItem,
  TemplateLineageReport,
  TemplateVersionMutationResult,
  UpdateTemplateGovernanceInput,
  UseTemplateInput
} from "../../src/features/enterprise/types";
import {
  computeAssignmentDeliveryReadiness,
  resourceSafetyRiskForPolicy,
  resourceSafetyStatusForPolicy
} from "./enterpriseAssignmentDelivery";
import {
  assertOperationalPolicyGateClear,
  assertPolicyAllowed
} from "./enterpriseOperationalPolicyGate";
import { createReviewTaskArtifacts } from "./enterpriseReviewTasks";
import {
  applyPolicyDecision,
  assertTenantScoped,
  createAuditLogEntry,
  loadState,
  updateState,
  type EnterpriseStateFile
} from "./enterpriseRepositoryKernel";
import {
  isTemplateVisibleToActor,
  isTenantWideTemplateRole,
  organizationUnitNameFor,
  resolveOrganizationUnitId,
  resolveScopedOrganizationUnitId
} from "./enterpriseSnapshotScope";
import { runTemplateAssignmentCreationWorkflow } from "./enterpriseTemplateAssignmentPipeline";
import {
  buildTemplateLineageReport as buildTemplateLineageReportModel,
  runTemplateLineageReportWorkflow
} from "./enterpriseTemplateLineage";
import { runTemplateApprovalPublicationWorkflow } from "./enterpriseTemplatePublication";
import { runTemplateGovernanceUpdateWorkflow } from "./enterpriseTemplateGovernanceMutation";
import { runTemplateUsageWorkflow } from "./enterpriseTemplateUsageMutation";
import {
  captureTemplateVersion,
  runTemplateVersionCreationWorkflow,
  runTemplateVersionRollbackWorkflow,
  templateVersionId
} from "./enterpriseTemplateVersioning";

export async function createAssignmentFromTemplate(
  input: TemplateAssignmentPipelineInput,
  actor: EnterpriseActor
): Promise<TemplateAssignmentPipelineResult> {
  return runTemplateAssignmentCreationWorkflow({
    actor,
    dependencies: {
      applyPolicyDecision,
      assertPolicyAllowed,
      assertTenantScoped,
      computeAssignmentDeliveryReadiness,
      createAuditLogEntry,
      isTemplateVisibleToActor,
      loadState,
      resourceSafetyRiskForPolicy,
      resourceSafetyStatusForPolicy,
      templateVersionIdFactory: templateVersionId,
      updateState
    },
    request: input
  });
}

function buildTemplateLineageReport(
  state: EnterpriseStateFile,
  template: TemplateLibraryItem
): TemplateLineageReport {
  return buildTemplateLineageReportModel({
    auditLog: state.auditLog,
    captureTemplateVersion,
    snapshot: state.snapshot,
    template,
    templateVersionId
  });
}

export async function getTemplateLineageReport(
  templateId: string,
  actor: EnterpriseActor
): Promise<TemplateLineageReport> {
  return runTemplateLineageReportWorkflow({
    actor,
    dependencies: {
      assertTenantScoped,
      captureTemplateVersion,
      isTemplateVisibleToActor,
      loadState,
      templateVersionId
    },
    templateId
  });
}

export async function createTemplateVersion(
  input: CreateTemplateVersionInput,
  actor: EnterpriseActor
): Promise<TemplateVersionMutationResult> {
  return runTemplateVersionCreationWorkflow({
    actor,
    dependencies: {
      assertTenantScoped,
      buildTemplateLineageReport,
      createAuditLogEntry,
      createReviewTaskArtifacts,
      isTemplateVisibleToActor,
      loadState,
      updateState
    },
    request: input
  });
}

export async function rollbackTemplateVersion(
  input: RollbackTemplateVersionInput,
  actor: EnterpriseActor
): Promise<TemplateVersionMutationResult> {
  return runTemplateVersionRollbackWorkflow({
    actor,
    dependencies: {
      assertTenantScoped,
      buildTemplateLineageReport,
      createAuditLogEntry,
      isTemplateVisibleToActor,
      loadState,
      updateState
    },
    request: input
  });
}

export async function publishTemplateFromApproval(
  input: PublishTemplateInput,
  actor: EnterpriseActor
): Promise<EnterpriseSnapshot> {
  return runTemplateApprovalPublicationWorkflow({
    actor,
    dependencies: {
      applyPolicyDecision,
      assertOperationalPolicyGateClear,
      assertPolicyAllowed,
      assertTenantScoped,
      createAuditLogEntry,
      isTenantWideTemplateRole,
      loadState,
      organizationUnitNameFor,
      resolveOrganizationUnitId,
      resolveScopedOrganizationUnitId,
      resourceSafetyRiskForPolicy,
      resourceSafetyStatusForPolicy,
      templateVersionIdFactory: templateVersionId,
      updateState
    },
    request: input
  });
}

export async function useTemplateFromLibrary(
  input: UseTemplateInput,
  actor: EnterpriseActor
): Promise<EnterpriseSnapshot> {
  return runTemplateUsageWorkflow({
    actor,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      isTemplateVisibleToActor,
      loadState,
      updateState
    },
    request: input
  });
}

export async function updateTemplateGovernance(
  input: UpdateTemplateGovernanceInput,
  actor: EnterpriseActor
): Promise<EnterpriseSnapshot> {
  return runTemplateGovernanceUpdateWorkflow({
    actor,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      isTenantWideTemplateRole,
      loadState,
      organizationUnitNameFor,
      resolveOrganizationUnitId,
      resolveScopedOrganizationUnitId,
      updateState
    },
    request: input
  });
}
