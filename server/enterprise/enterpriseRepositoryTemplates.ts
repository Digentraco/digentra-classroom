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
import {
  maybeMirrorEnterpriseLearningResultToPostgres,
  maybeMirrorEnterpriseLearningSnapshotToPostgres
} from "./enterprisePostgresLearningWrites";
import {
  getPostgresEnterpriseAuditLog,
  getPostgresEnterpriseSnapshot
} from "./enterprisePostgresReadModels";
import { shouldUsePostgresEnterpriseState } from "./enterpriseRuntimeBackend";

export async function createAssignmentFromTemplate(
  input: TemplateAssignmentPipelineInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<TemplateAssignmentPipelineResult> {
  const result = await runTemplateAssignmentCreationWorkflow({
    actor,
    baseSnapshot,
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

  return maybeMirrorEnterpriseLearningResultToPostgres(result);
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

async function loadTemplateLineageState(): Promise<EnterpriseStateFile> {
  const state = await loadState();

  if (!shouldUsePostgresEnterpriseState()) {
    return state;
  }

  const [snapshot, auditLog] = await Promise.all([
    getPostgresEnterpriseSnapshot(state.snapshot),
    getPostgresEnterpriseAuditLog(state.snapshot)
  ]);

  return {
    ...state,
    auditLog,
    snapshot
  };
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
      loadState: loadTemplateLineageState,
      templateVersionId
    },
    templateId
  });
}

export async function createTemplateVersion(
  input: CreateTemplateVersionInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<TemplateVersionMutationResult> {
  const result = await runTemplateVersionCreationWorkflow({
    actor,
    baseSnapshot,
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

  return maybeMirrorEnterpriseLearningResultToPostgres(result);
}

export async function rollbackTemplateVersion(
  input: RollbackTemplateVersionInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<TemplateVersionMutationResult> {
  const result = await runTemplateVersionRollbackWorkflow({
    actor,
    baseSnapshot,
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

  return maybeMirrorEnterpriseLearningResultToPostgres(result);
}

export async function publishTemplateFromApproval(
  input: PublishTemplateInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runTemplateApprovalPublicationWorkflow({
    actor,
    baseSnapshot,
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

  return maybeMirrorEnterpriseLearningSnapshotToPostgres(snapshot);
}

export async function useTemplateFromLibrary(
  input: UseTemplateInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runTemplateUsageWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      isTemplateVisibleToActor,
      loadState,
      updateState
    },
    request: input
  });

  return maybeMirrorEnterpriseLearningSnapshotToPostgres(snapshot);
}

export async function updateTemplateGovernance(
  input: UpdateTemplateGovernanceInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runTemplateGovernanceUpdateWorkflow({
    actor,
    baseSnapshot,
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

  return maybeMirrorEnterpriseLearningSnapshotToPostgres(snapshot);
}
