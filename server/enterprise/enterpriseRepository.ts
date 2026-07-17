import type {
  GeneratedResource,
  ResourceInput
} from "../../src/features/resource-generation/types";
import {
  applySessionPolicyExceptionApproval,
  applySessionPolicyExceptionApprovalStatus
} from "../../src/features/enterprise/enterpriseSessionPolicyExceptionApprovals";
import type { EnterpriseActor } from "./enterpriseActor";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  validateCreateSessionPolicyExceptionApprovalInput,
  validateUpdateSessionPolicyExceptionApprovalInput
} from "./enterpriseIdentityAccessValidation";
import {
  assertTenantScoped,
  createAuditLogEntry,
  loadState,
  updateState
} from "./enterpriseRepositoryKernel";
import { withPostgresTransaction } from "../db/pool";
import {
  buildEnterpriseUsageReport
} from "./enterpriseUsageReports";
import { hardenEnterpriseDataGovernanceReadiness } from "./enterpriseRepositoryDataGovernance";
import {
  LaunchSlaMonitorTimeoutError,
  resolveLaunchSlaMonitorTimeoutMs,
  runLaunchOperationsPolicyUpdateWorkflow,
  runLaunchSlaMonitorWorkflow,
  runLaunchWorkOrderSlaReviewWorkflow
} from "./enterpriseLaunchOperations";
import {
  runLaunchApprovalWorkOrderCreationWorkflow,
  runDistrictLaunchUnitActionWorkflow,
  runPolicyViolationWorkOrderCreationWorkflow
} from "./enterpriseLaunchWorkOrderFactory";
import {
  runEnterpriseIncidentCreationWorkflow,
  runEnterpriseIncidentUpdateWorkflow
} from "./enterpriseIncidentMutation";
import {
  runCurriculumStandardCreationWorkflow,
  runCurriculumStandardUpdateWorkflow
} from "./enterpriseCurriculumStandardMutation";
import {
  runCustomerSuccessMilestoneUpdateWorkflow,
  runTenantHealthReviewWorkflow
} from "./enterpriseCustomerSuccessMutation";
import {
  retryLmsSyncRun,
  syncAssignmentToLms
} from "./enterpriseRepositoryLmsSync";
import {
  runEnterpriseLmsReadinessHardeningWorkflow
} from "./enterpriseLmsReadinessWorkflow";
import {
  runAiSafetyEvaluationRecordWorkflow,
  runEnterpriseAiSafetyReadinessHardeningWorkflow
} from "./enterpriseAiSafety";
import {
  runAiGenerationPolicyPreflightWorkflow,
  type AiGenerationPolicyPreflightResult
} from "./enterpriseAiPolicyPreflight";
import {
  mirrorEnterpriseOperationalStateToPostgres,
  maybeMirrorEnterpriseOperationalResultToPostgres,
  maybeMirrorEnterpriseOperationalSnapshotToPostgres,
  persistEnterpriseOperationalCollectionDeltaToPostgres,
  persistEnterpriseOperationalRecordsToPostgres,
  syncEnterpriseOperationalRecordsSnapshotToPostgres
} from "./enterprisePostgresOperationalRecords";
import { mirrorEnterpriseIdentityStateToPostgres } from "./enterprisePostgresIdentityWrites";
import { mirrorTenantAdminSnapshotToPostgres } from "./enterprisePostgresTenantAdminWrites";
import {
  mirrorEnterpriseGovernanceStateToPostgres,
  maybeMirrorEnterpriseGovernanceSnapshotToPostgres,
  persistAiSafetyEvaluationRecordToPostgres,
  persistAiGenerationPolicyPreflightToPostgres
} from "./enterprisePostgresGovernanceWrites";
import {
  maybeMirrorGeneratedResourceToPostgres,
  mirrorEnterpriseLearningStateToPostgres
} from "./enterprisePostgresLearningWrites";
import {
  createPostgresAuthoritativeStateAdapter,
  enterpriseStateFileFromPostgresSnapshot,
  loadPostgresAuthoritativeRepositoryState
} from "./enterprisePostgresAuthoritativeState";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import { computePlanUsage } from "./enterprisePlanUsage";
import {
  runTenantLaunchActivationWorkflow,
  runTenantLaunchSignOffWorkflow
} from "./enterpriseLaunchReadiness";
import {
  runEnterpriseLaunchApprovalHardeningWorkflow,
  runEnterpriseLaunchReadinessHardening
} from "./enterpriseLaunchReadinessWorkflow";
import {
  buildEnterpriseLaunchEvidencePacket,
  buildEnterpriseProcurementReadinessPacket,
  buildEnterpriseRiskRegister,
  buildEnterpriseTrustEvidencePacket
} from "./enterpriseEvidenceBuilders";
import {
  runLaunchWorkOrderUpdateWorkflow
} from "./enterpriseLaunchWorkOrderMutation";
import {
  canManageAllLaunchWorkOrders,
  isLaunchWorkOrderVisibleToActor
} from "./enterpriseLaunchWorkOrderScope";
import {
  buildRiskRemediationPlanFromAudit,
  runRiskRemediationPlanCreationWorkflow
} from "./enterpriseRiskRemediation";
import { hardenEnterpriseAccessReviewReadiness } from "./enterpriseRepositoryAccessReview";
import { runIdentityProviderDirectorySync } from "./enterpriseRepositoryIdpDirectory";
import { runImplementationChecklistItemUpdateWorkflow } from "./enterpriseImplementationChecklistMutation";
import {
  runEnterpriseSsoReadinessHardeningWorkflow
} from "./enterpriseSsoReadiness";
import { defaultIdpDirectoryHardeningUsers } from "./enterpriseIdpDirectoryHardening";
import { buildEnterpriseIdpDirectoryReadinessSummary } from "./enterpriseIdpDirectoryReadiness";
import { runIdpDirectoryReadinessHardeningWorkflow } from "./enterpriseIdpDirectoryReadinessWorkflow";
import {
  runEnterpriseReportExportWorkflow
} from "./enterpriseReportExport";
import { runEnterpriseAdoptionReadinessHardeningWorkflow } from "./enterpriseAdoptionReadinessWorkflow";
import {
  runEnterpriseRenewalReadinessHardeningWorkflow
} from "./enterpriseRenewalReadinessWorkflow";
import {
  setApprovalStatus,
  updateAssignmentDelivery
} from "./enterpriseRepositoryAssignments";
import { buildEnterpriseRenewalEvidencePacket } from "./enterpriseRenewalEvidence";
import { runCompliancePolicyRuleUpdateWorkflow } from "./enterpriseCompliancePolicyMutation";
import {
  updateTenantPlan,
  updateTenantSecurityPolicy
} from "./enterpriseRepositoryTenantAdmin";
import {
  identityProviderDirectoryAdapterFromName
} from "./enterpriseIdpDirectoryAdapter";
import {
  runPolicyReadinessHardeningWorkflow,
  runPolicyViolationStatusUpdateWorkflow
} from "./enterprisePolicyViolationWorkflow";
import {
  runAdminNotificationStatusUpdateWorkflow
} from "./enterpriseOperationalStatusMutation";
import {
  CreateCurriculumStandardInput,
  CreateEnterpriseIncidentInput,
  CreateLaunchApprovalWorkOrdersInput,
  CreatePolicyViolationWorkOrdersInput,
  CreateRiskRemediationPlanInput,
  CreateRiskRemediationPlanResult,
  CreateEnterpriseReportExportInput,
  CreateSessionPolicyExceptionApprovalInput,
  ActivateTenantLaunchInput,
  DistrictLaunchUnitActionInput,
  DistrictLaunchUnitActionResult,
  EnterpriseIncidentMutationResult,
  EnterpriseSession,
  EnterpriseSnapshot,
  SessionPolicyExceptionApproval,
  SessionPolicyExceptionApprovalResult,
  LaunchApprovalWorkOrderResult,
  LaunchEvidencePacket,
  LaunchSlaMonitorRunResult,
  PolicyViolationWorkOrderResult,
  RunLaunchSlaMonitorInput,
  ReviewLaunchWorkOrderSlaInput,
  LaunchWorkOrderSlaReviewResult,
  SignOffTenantLaunchInput,
  UpdatePolicyViolationStatusInput,
  UpdateSessionPolicyExceptionApprovalInput,
  HardenEnterpriseAdoptionReadinessInput,
  HardenEnterpriseAdoptionReadinessResult,
  HardenEnterpriseAiSafetyInput,
  HardenEnterpriseAiSafetyResult,
  UpdateAdminNotificationInput,
  UpdateCurriculumStandardInput,
  UpdateEnterpriseIncidentInput,
  UpdateImplementationChecklistItemInput,
  UpdateLaunchWorkOrderInput,
  UpdateLaunchOperationsPolicyInput,
  UpdateCompliancePolicyRuleInput,
  HardenEnterpriseIdpDirectoryInput,
  HardenEnterpriseIdpDirectoryResult,
  HardenEnterpriseLaunchApprovalInput,
  HardenEnterpriseLaunchApprovalResult,
  HardenEnterpriseLaunchReadinessInput,
  HardenEnterpriseLaunchReadinessResult,
  HardenEnterpriseLmsReadinessInput,
  HardenEnterpriseLmsReadinessResult,
  HardenEnterprisePolicyReadinessInput,
  HardenEnterprisePolicyReadinessResult,
  HardenEnterpriseRenewalReadinessInput,
  HardenEnterpriseRenewalReadinessResult,
  HardenEnterpriseSsoInput,
  HardenEnterpriseSsoResult,
  UpdateCustomerSuccessMilestoneInput,
} from "../../src/features/enterprise/types";

function shouldUsePostgresAuthoritativeLaunchOperationsPolicyWrites(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function shouldUsePostgresAuthoritativeCurriculumStandardWrites(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function shouldUsePostgresAuthoritativeSessionPolicyExceptionWrites(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function shouldUsePostgresAuthoritativeRiskRemediationPlanWrites(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function shouldUsePostgresAuthoritativeEnterpriseIncidentWrites(): boolean {
  return shouldUsePostgresEnterpriseState();
}

function shouldUsePostgresAuthoritativeLaunchSlaWrites(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function shouldUsePostgresAuthoritativeSsoReadinessWrites(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function shouldUsePostgresAuthoritativeIdpDirectoryReadinessWrites(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function shouldUsePostgresAuthoritativeLaunchWorkOrderCreationWrites(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function shouldUsePostgresAuthoritativeDistrictLaunchUnitActionWrites(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function shouldUsePostgresAuthoritativeTenantLaunchSignOffWrites(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function shouldUsePostgresAuthoritativeTenantLaunchActivationWrites(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function shouldUsePostgresAuthoritativePolicyViolationStatusWrites(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function shouldUsePostgresAuthoritativePolicyReadinessWrites(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function shouldUsePostgresAuthoritativeImplementationChecklistWrites(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function shouldUsePostgresAuthoritativeAiSafetyReadinessWrites(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function shouldUsePostgresAuthoritativeAiSafetyEvaluationWrites(): boolean {
  return shouldUsePostgresEnterpriseState();
}

function shouldUsePostgresAuthoritativeAiPolicyPreflightWrites(): boolean {
  return shouldUsePostgresEnterpriseState();
}

function shouldUsePostgresAuthoritativeLaunchReadinessWrites(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function shouldUsePostgresAuthoritativeLaunchApprovalWrites(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function shouldUsePostgresAuthoritativeAdoptionReadinessWrites(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function shouldUsePostgresAuthoritativeLmsReadinessWrites(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function shouldUsePostgresAuthoritativeCustomerSuccessWrites(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function shouldUsePostgresAuthoritativeReportExportWrites(): boolean {
  return shouldUsePostgresEnterpriseState();
}

function shouldUsePostgresAuthoritativeCompliancePolicyRuleWrites(): boolean {
  return shouldUsePostgresEnterpriseState();
}

function shouldUsePostgresAuthoritativeAdminNotificationStatusWrites(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function shouldUsePostgresAuthoritativeLaunchWorkOrderUpdateWrites(): boolean {
  return shouldUsePostgresEnterpriseState();
}

function shouldUsePostgresAuthoritativeRenewalReadinessWrites(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

export { EnterpriseRepositoryError } from "./enterpriseErrors";
export { scopeEnterpriseSnapshotForActor } from "./enterpriseSnapshotScope";
export type { EnterpriseActor } from "./enterpriseActor";
export {
  getAiSafetyEvaluationSummary,
  getCurriculumCoverageReport,
  getDistrictLaunchConsole,
  getEnterpriseAccessibilitySummary,
  getEnterpriseAuditIntegrityReport,
  getEnterpriseAuditLog,
  getEnterpriseAuthoritativeSnapshot,
  getEnterpriseContinuitySummary,
  getEnterpriseIdpDirectoryReadinessSummary,
  getEnterpriseIncidentQueueSummary,
  getEnterpriseLaunchEvidencePacket,
  getEnterpriseLegalPrivacySummary,
  getEnterpriseProcurementReadinessPacket,
  getEnterpriseProgressAnalytics,
  getEnterpriseRenewalEvidencePacket,
  getEnterpriseRiskRegister,
  getEnterpriseServiceHealthSummary,
  getEnterpriseSnapshot,
  getEnterpriseSsoReadinessSummary,
  getEnterpriseSupportSlaSummary,
  getEnterpriseTrustEvidencePacket,
  getEnterpriseUsageReport,
  getGeneratedResourceHistory,
  getLaunchWorkOrderQueueSummary,
  getLmsSyncQueueSummary,
  getReviewTaskQueueSummary,
  getStudentAssignments
} from "./enterpriseRepositoryReadModels";
export {
  completeAccessReview,
  createAccessReview,
  hardenEnterpriseAccessReviewReadiness
} from "./enterpriseRepositoryAccessReview";
export {
  retryIdentityProviderDirectoryEvent,
  runIdentityProviderDirectorySync,
  runIdentityProviderDirectorySyncJob,
  runIdentityProviderDirectoryWebhook,
  upsertIdentityProviderDirectorySyncJob
} from "./enterpriseRepositoryIdpDirectory";
export {
  retryLmsSyncRun,
  syncAssignmentToLms
} from "./enterpriseRepositoryLmsSync";
export {
  runRosterImport,
  runRosterSyncJob,
  updateRosterImportIssueStatus,
  upsertRosterSyncJob
} from "./enterpriseRepositoryRoster";
export {
  createAssignmentFromTemplate,
  createTemplateVersion,
  getTemplateLineageReport,
  publishTemplateFromApproval,
  rollbackTemplateVersion,
  updateTemplateGovernance,
  useTemplateFromLibrary
} from "./enterpriseRepositoryTemplates";
export {
  createDataExportRequest,
  createDataSubjectRequest,
  hardenEnterpriseDataGovernanceReadiness,
  runDataRetention,
  updateDataSubjectRequestStatus
} from "./enterpriseRepositoryDataGovernance";
export {
  acceptEnterpriseInvitation,
  createEnterpriseDemoSession,
  createEnterpriseInvitation,
  createEnterpriseSsoSession,
  deprovisionEnterpriseUser,
  revokeEnterpriseInvitation,
  revokeEnterpriseSession
} from "./enterpriseRepositoryIdentityAccess";
export {
  createAssignment,
  createStudentSubmission,
  reviewStudentSubmission,
  setApprovalStatus,
  submitApprovalRequest,
  updateAssignmentDelivery,
  upsertAssignmentRubric
} from "./enterpriseRepositoryAssignments";
export {
  createClassroomGroup,
  createOrganizationUnit,
  createStudentAccount,
  evaluateSsoClaims,
  inviteTeacherSeat,
  updateOrganizationUnit,
  updateRolePermissions,
  updateSchoolBranding,
  updateSsoConfiguration,
  updateTenantExportPolicy,
  updateTenantPlan,
  updateTenantSecurityPolicy,
  updateUserRoles,
  updateWorkspaceMode,
  upsertSsoClaimMapping
} from "./enterpriseRepositoryTenantAdmin";

export async function hardenEnterpriseSsoReadiness(
  input: HardenEnterpriseSsoInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<HardenEnterpriseSsoResult> {
  const result = await runEnterpriseSsoReadinessHardeningWorkflow({
    actor,
    baseAuditLog: shouldUsePostgresAuthoritativeSsoReadinessWrites()
      ? []
      : undefined,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      buildEnterpriseProcurementReadinessPacket,
      createAuditLogEntry,
      loadState,
      persistEnterpriseSsoReadinessToPostgres: async ({ auditLog, snapshot }) =>
        withPostgresTransaction(async (client) => {
          await mirrorTenantAdminSnapshotToPostgres(snapshot, client);
          await mirrorEnterpriseGovernanceStateToPostgres(snapshot, auditLog, client);
          await syncEnterpriseOperationalRecordsSnapshotToPostgres(snapshot, client);
          return snapshot;
        }),
      updateState
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeSsoReadinessWrites()) {
    return result;
  }

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function hardenEnterpriseIdpDirectoryReadiness(
  input: HardenEnterpriseIdpDirectoryInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<HardenEnterpriseIdpDirectoryResult> {
  const result = await runIdpDirectoryReadinessHardeningWorkflow({
    actor,
    baseAuditLog: shouldUsePostgresAuthoritativeIdpDirectoryReadinessWrites()
      ? []
      : undefined,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      buildEnterpriseIdpDirectoryReadinessSummary,
      buildEnterpriseProcurementReadinessPacket,
      defaultIdpDirectoryHardeningUsers,
      identityProviderDirectoryAdapterFromName,
      loadState,
      runIdentityProviderDirectorySync
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeIdpDirectoryReadinessWrites()) {
    return result;
  }

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function createRiskRemediationPlan(
  input: CreateRiskRemediationPlanInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<CreateRiskRemediationPlanResult> {
  const result = await runRiskRemediationPlanCreationWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      buildEnterpriseRiskRegister,
      createAuditLogEntry,
      persistRiskRemediationPlanToPostgres: async ({ auditLog, snapshot }) => {
        await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog);
        return snapshot;
      },
      updateState
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeRiskRemediationPlanWrites()) {
    return result;
  }

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function hardenEnterpriseLmsReadiness(
  input: HardenEnterpriseLmsReadinessInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<HardenEnterpriseLmsReadinessResult> {
  const result = await runEnterpriseLmsReadinessHardeningWorkflow({
    actor,
    baseAuditLog: shouldUsePostgresAuthoritativeLmsReadinessWrites()
      ? []
      : undefined,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      buildEnterpriseProcurementReadinessPacket,
      buildEnterpriseTrustEvidencePacket,
      createAuditLogEntry,
      loadState,
      persistLmsReadinessMutationToPostgres: async ({ auditLog, snapshot }) => {
        await mirrorEnterpriseLearningStateToPostgres(snapshot, auditLog);
        return snapshot;
      },
      retryLmsSyncRun,
      syncAssignmentToLms,
      updateImplementationChecklistItem,
      updateState
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeLmsReadinessWrites()) {
    return result;
  }

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function recordAiSafetyEvaluation(
  resource: GeneratedResource,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const postgresState = shouldUsePostgresAuthoritativeAiSafetyEvaluationWrites()
    ? createPostgresAuthoritativeStateAdapter({
        persist: ({ auditLog, snapshot }) =>
          persistAiSafetyEvaluationRecordToPostgres({ auditLog, snapshot }),
        state: baseSnapshot
          ? enterpriseStateFileFromPostgresSnapshot({ snapshot: baseSnapshot })
          : await loadPostgresAuthoritativeRepositoryState()
      })
    : undefined;
  const snapshot = await runAiSafetyEvaluationRecordWorkflow({
    actor,
    dependencies: {
      createAuditLogEntry,
      updateState: postgresState?.updateState ?? updateState
    },
    resource
  });

  return maybeMirrorGeneratedResourceToPostgres(
    snapshot,
    resource,
    actor,
    postgresState?.getAuditLog()
  );
}

export async function enforceAiGenerationPolicyPreflight(
  input: ResourceInput,
  actor: EnterpriseActor,
  decisionSnapshot?: EnterpriseSnapshot
): Promise<AiGenerationPolicyPreflightResult> {
  const result = await runAiGenerationPolicyPreflightWorkflow({
    actor,
    decisionSnapshot,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      persistAiGenerationPolicyPreflightToPostgres: async ({ auditLog, snapshot }) => {
        return persistAiGenerationPolicyPreflightToPostgres({ auditLog, snapshot });
      },
      updateState
    },
    resourceInput: input
  });

  if (!shouldUsePostgresAuthoritativeAiPolicyPreflightWrites()) {
    await maybeMirrorEnterpriseGovernanceSnapshotToPostgres(result.snapshot);
  }

  if (result.decision.effect === "block") {
    throw new EnterpriseRepositoryError(
      409,
      `AI generation policy preflight blocked this request: ${result.decision.reasons.join(" ")}`
    );
  }

  return result;
}

export async function hardenEnterpriseAiSafetyReadiness(
  input: HardenEnterpriseAiSafetyInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<HardenEnterpriseAiSafetyResult> {
  const result = await runEnterpriseAiSafetyReadinessHardeningWorkflow({
    actor,
    baseAuditLog: shouldUsePostgresAuthoritativeAiSafetyReadinessWrites()
      ? []
      : undefined,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      buildEnterpriseProcurementReadinessPacket,
      buildEnterpriseTrustEvidencePacket,
      createAuditLogEntry,
      loadState,
      persistAiSafetyReadinessMutationToPostgres: async ({ auditLog, snapshot }) => {
        await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog);
        return snapshot;
      },
      updateState
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeAiSafetyReadinessWrites()) {
    return result;
  }

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function reviewLaunchWorkOrderSla(
  input: ReviewLaunchWorkOrderSlaInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<LaunchWorkOrderSlaReviewResult> {
  const result = await runLaunchWorkOrderSlaReviewWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      persistLaunchWorkOrderSlaReviewToPostgres: async ({ auditLog, snapshot }) => {
        await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog);
        return snapshot;
      },
      updateState
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeLaunchSlaWrites()) {
    return result;
  }

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function runLaunchSlaMonitor(
  input: RunLaunchSlaMonitorInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<LaunchSlaMonitorRunResult> {
  let result: LaunchSlaMonitorRunResult;

  try {
    result = await runLaunchSlaMonitorWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped,
        createAuditLogEntry,
        loadState,
        maxRuntimeMs: resolveLaunchSlaMonitorTimeoutMs(),
        persistLaunchSlaMonitorRunToPostgres: async ({ auditLog, snapshot }) => {
          await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog);
          return snapshot;
        },
        reviewLaunchWorkOrderSla,
        updateState
      },
      request: input
    });
  } catch (error) {
    if (error instanceof LaunchSlaMonitorTimeoutError) {
      if (!shouldUsePostgresAuthoritativeLaunchSlaWrites()) {
        await maybeMirrorEnterpriseOperationalResultToPostgres(error.result);
      }
    }

    throw error;
  }

  if (shouldUsePostgresAuthoritativeLaunchSlaWrites()) {
    return result;
  }

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function createEnterpriseIncident(
  input: CreateEnterpriseIncidentInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseIncidentMutationResult> {
  const result = await runEnterpriseIncidentCreationWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      persistEnterpriseIncidentMutationToPostgres: async ({ auditLog, snapshot }) => {
        return persistEnterpriseOperationalCollectionDeltaToPostgres({
          auditLog,
          collections: [
            { field: "enterpriseIncidents", recordType: "enterprise_incident" },
            { field: "adminNotifications", recordType: "admin_notification" },
            { field: "launchWorkOrders", recordType: "launch_work_order" }
          ],
          previousSnapshot: baseSnapshot!,
          snapshot
        });
      },
      updateState
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeEnterpriseIncidentWrites()) {
    return result;
  }

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function updateEnterpriseIncident(
  input: UpdateEnterpriseIncidentInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseIncidentMutationResult> {
  const result = await runEnterpriseIncidentUpdateWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      persistEnterpriseIncidentMutationToPostgres: async ({ auditLog, snapshot }) => {
        return persistEnterpriseOperationalCollectionDeltaToPostgres({
          auditLog,
          collections: [
            { field: "enterpriseIncidents", recordType: "enterprise_incident" },
            { field: "adminNotifications", recordType: "admin_notification" },
            { field: "launchWorkOrders", recordType: "launch_work_order" }
          ],
          previousSnapshot: baseSnapshot!,
          snapshot
        });
      },
      updateState
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeEnterpriseIncidentWrites()) {
    return result;
  }

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function createLaunchApprovalWorkOrders(
  input: CreateLaunchApprovalWorkOrdersInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<LaunchApprovalWorkOrderResult> {
  const result = await runLaunchApprovalWorkOrderCreationWorkflow({
    actor,
    baseAuditLog: [],
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      buildEnterpriseLaunchEvidencePacket,
      canManageAllLaunchWorkOrders,
      createAuditLogEntry,
      loadState,
      persistLaunchWorkOrderCreationToPostgres: async ({ auditLog, snapshot }) => {
        await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog);
        return snapshot;
      },
      updateState
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeLaunchWorkOrderCreationWrites()) {
    return result;
  }

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function createPolicyViolationWorkOrders(
  input: CreatePolicyViolationWorkOrdersInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<PolicyViolationWorkOrderResult> {
  const result = await runPolicyViolationWorkOrderCreationWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      canManageAllLaunchWorkOrders,
      createAuditLogEntry,
      loadState,
      persistLaunchWorkOrderCreationToPostgres: async ({ auditLog, snapshot }) => {
        await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog);
        return snapshot;
      },
      updateState
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeLaunchWorkOrderCreationWrites()) {
    return result;
  }

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function hardenEnterprisePolicyReadiness(
  input: HardenEnterprisePolicyReadinessInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<HardenEnterprisePolicyReadinessResult> {
  const result = await runPolicyReadinessHardeningWorkflow({
    actor,
    baseAuditLog: shouldUsePostgresAuthoritativePolicyReadinessWrites()
      ? []
      : undefined,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      buildEnterpriseProcurementReadinessPacket,
      buildEnterpriseTrustEvidencePacket,
      createPolicyViolationWorkOrders,
      loadState,
      updateLaunchWorkOrder,
      updatePolicyViolationStatus
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativePolicyReadinessWrites()) {
    return result;
  }

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function applyDistrictLaunchUnitAction(
  input: DistrictLaunchUnitActionInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<DistrictLaunchUnitActionResult> {
  const result = await runDistrictLaunchUnitActionWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      persistDistrictLaunchUnitActionToPostgres: async ({ auditLog, snapshot }) => {
        await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog);
        return snapshot;
      },
      updateState
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeDistrictLaunchUnitActionWrites()) {
    return result;
  }

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function signOffTenantLaunch(
  input: SignOffTenantLaunchInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<LaunchEvidencePacket> {
  const packet = await runTenantLaunchSignOffWorkflow({
    actor,
    baseAuditLog: shouldUsePostgresAuthoritativeTenantLaunchSignOffWrites()
      ? []
      : undefined,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      buildEnterpriseLaunchEvidencePacket,
      createAuditLogEntry,
      loadState,
      persistTenantLaunchSignOffToPostgres: async ({ auditLog, snapshot }) => {
        await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog);
        return snapshot;
      },
      updateState
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeTenantLaunchSignOffWrites()) {
    return packet;
  }

  const state = await loadState({ bypassCache: true });
  await maybeMirrorEnterpriseOperationalSnapshotToPostgres(state.snapshot);
  return packet;
}

export async function createEnterpriseReportExport(
  input: CreateEnterpriseReportExportInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runEnterpriseReportExportWorkflow({
    actor,
    baseAuditLog: shouldUsePostgresAuthoritativeReportExportWrites()
      ? []
      : undefined,
    baseSnapshot,
    dependencies: {
      buildLaunchEvidencePacket: buildEnterpriseLaunchEvidencePacket,
      buildProcurementReadinessPacket: buildEnterpriseProcurementReadinessPacket,
      buildRenewalEvidencePacket: buildEnterpriseRenewalEvidencePacket,
      buildRiskRegister: buildEnterpriseRiskRegister,
      buildRiskRemediationPlanFromAudit,
      buildTrustEvidencePacket: buildEnterpriseTrustEvidencePacket,
      buildUsageReport: buildEnterpriseUsageReport,
      computePlanUsage,
      assertTenantScoped,
      createAuditLogEntry,
      persistEnterpriseReportExportToPostgres: async ({ auditLog, snapshot }) => {
        return persistEnterpriseOperationalCollectionDeltaToPostgres({
          auditLog,
          collections: [{ field: "reportExports", recordType: "report_export" }],
          previousSnapshot: baseSnapshot!,
          snapshot
        });
      },
      updateState
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeReportExportWrites()) {
    return snapshot;
  }

  return maybeMirrorEnterpriseOperationalSnapshotToPostgres(snapshot);
}

function assertSessionPolicyExceptionSnapshotTenantScoped(
  actor: EnterpriseActor,
  snapshot: EnterpriseSnapshot
): void {
  assertTenantScoped(actor, snapshot.tenant.id);
}

function assertSessionPolicyExceptionSessionTenantScoped(
  actor: EnterpriseActor,
  session: EnterpriseSession,
  snapshot: EnterpriseSnapshot
): void {
  assertTenantScoped(actor, session.tenantId ?? snapshot.tenant.id);
}

function assertSessionPolicyExceptionApprovalTenantScoped(
  actor: EnterpriseActor,
  approval: Pick<SessionPolicyExceptionApproval, "tenantId">
): void {
  assertTenantScoped(actor, approval.tenantId);
}

export async function createSessionPolicyExceptionApproval(
  input: CreateSessionPolicyExceptionApprovalInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<SessionPolicyExceptionApprovalResult> {
  const request = validateCreateSessionPolicyExceptionApprovalInput(input);
  if (baseSnapshot) {
    assertSessionPolicyExceptionSnapshotTenantScoped(actor, baseSnapshot);
  }
  if (shouldUsePostgresAuthoritativeSessionPolicyExceptionWrites()) {
    if (!baseSnapshot) {
      throw new EnterpriseRepositoryError(
        503,
        "PostgreSQL-authoritative session policy exception approval requires a PostgreSQL-backed base snapshot."
      );
    }

    const session = baseSnapshot.sessions.find((item) => item.id === request.sessionId);

    if (!session) {
      throw new EnterpriseRepositoryError(404, "Session was not found.");
    }

    assertSessionPolicyExceptionSessionTenantScoped(actor, session, baseSnapshot);

    try {
      const application = applySessionPolicyExceptionApproval({
        actor,
        createAuditLogEntry: (action, entityType, entityId, metadata) =>
          createAuditLogEntry(actor, action, entityType, entityId, metadata),
        reviewerNote: request.reviewerNote,
        sessionId: request.sessionId,
        snapshot: baseSnapshot
      });
      assertSessionPolicyExceptionSnapshotTenantScoped(actor, application.snapshot);
      const approval = application.snapshot.sessionPolicyExceptionApprovals.find(
        (item) => item.sessionId === request.sessionId && item.status === "pending"
      );

      if (!approval) {
        throw new EnterpriseRepositoryError(
          500,
          "Session policy exception approval was not persisted."
        );
      }
      assertSessionPolicyExceptionApprovalTenantScoped(actor, approval);

      await mirrorEnterpriseOperationalStateToPostgres(
        application.snapshot,
        application.auditLog
      );

      return {
        approval,
        snapshot: application.snapshot
      };
    } catch (error) {
      if (error instanceof EnterpriseRepositoryError) {
        throw error;
      }

      const message = error instanceof Error ? error.message : "Session policy exception approval failed.";
      const statusCode = message.includes("already exists") || message.includes("does not require")
        ? 409
        : 400;

      throw new EnterpriseRepositoryError(statusCode, message);
    }
  }
  const state = await updateState((stateToUpdate) => {
    const liveSnapshot = baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          adminNotifications: baseSnapshot.adminNotifications,
          reviewTasks: baseSnapshot.reviewTasks,
          sessionPolicyExceptionApprovals: baseSnapshot.sessionPolicyExceptionApprovals,
          sessions: baseSnapshot.sessions
        }
      : stateToUpdate.snapshot;
    assertSessionPolicyExceptionSnapshotTenantScoped(actor, liveSnapshot);
    const session = liveSnapshot.sessions.find((item) => item.id === request.sessionId);

    if (!session) {
      throw new EnterpriseRepositoryError(404, "Session was not found.");
    }

    assertSessionPolicyExceptionSessionTenantScoped(actor, session, liveSnapshot);

    try {
      const application = applySessionPolicyExceptionApproval({
        actor,
        createAuditLogEntry: (action, entityType, entityId, metadata) =>
          createAuditLogEntry(actor, action, entityType, entityId, metadata),
        reviewerNote: request.reviewerNote,
        sessionId: request.sessionId,
        snapshot: liveSnapshot
      });

      return {
        ...stateToUpdate,
        snapshot: application.snapshot,
        auditLog: [...application.auditLog, ...stateToUpdate.auditLog]
      };
    } catch (error) {
      if (error instanceof EnterpriseRepositoryError) {
        throw error;
      }

      const message = error instanceof Error ? error.message : "Session policy exception approval failed.";
      const statusCode = message.includes("already exists") || message.includes("does not require")
        ? 409
        : 400;

      throw new EnterpriseRepositoryError(statusCode, message);
    }
  });
  assertSessionPolicyExceptionSnapshotTenantScoped(actor, state.snapshot);
  const approval = state.snapshot.sessionPolicyExceptionApprovals.find(
    (item) => item.sessionId === request.sessionId && item.status === "pending"
  );

  if (!approval) {
    throw new EnterpriseRepositoryError(
      500,
      "Session policy exception approval was not persisted."
    );
  }
  assertSessionPolicyExceptionApprovalTenantScoped(actor, approval);

  const result = {
    approval,
    snapshot: state.snapshot
  };

  if (shouldUsePostgresAuthoritativeSessionPolicyExceptionWrites()) {
    return result;
  }

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function updateSessionPolicyExceptionApproval(
  input: UpdateSessionPolicyExceptionApprovalInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<SessionPolicyExceptionApprovalResult> {
  const request = validateUpdateSessionPolicyExceptionApprovalInput(input);
  if (baseSnapshot) {
    assertSessionPolicyExceptionSnapshotTenantScoped(actor, baseSnapshot);
  }
  if (shouldUsePostgresAuthoritativeSessionPolicyExceptionWrites()) {
    if (!baseSnapshot) {
      throw new EnterpriseRepositoryError(
        503,
        "PostgreSQL-authoritative session policy exception review requires a PostgreSQL-backed base snapshot."
      );
    }

    const approval = baseSnapshot.sessionPolicyExceptionApprovals.find((item) => item.id === request.id);

    if (!approval) {
      throw new EnterpriseRepositoryError(404, "Session policy exception approval was not found.");
    }

    assertSessionPolicyExceptionApprovalTenantScoped(actor, approval);

    try {
      const application = applySessionPolicyExceptionApprovalStatus({
        actor,
        approvalId: request.id,
        createAuditLogEntry: (action, entityType, entityId, metadata) =>
          createAuditLogEntry(actor, action, entityType, entityId, metadata),
        reviewerNote: request.reviewerNote,
        snapshot: baseSnapshot,
        status: request.status
      });
      assertSessionPolicyExceptionSnapshotTenantScoped(actor, application.snapshot);
      const persistedApproval = application.snapshot.sessionPolicyExceptionApprovals.find(
        (item) => item.id === request.id
      );

      if (!persistedApproval) {
        throw new EnterpriseRepositoryError(
          500,
          "Session policy exception approval status was not persisted."
        );
      }
      assertSessionPolicyExceptionApprovalTenantScoped(actor, persistedApproval);

      await mirrorEnterpriseOperationalStateToPostgres(
        application.snapshot,
        application.auditLog
      );

      return {
        approval: persistedApproval,
        snapshot: application.snapshot
      };
    } catch (error) {
      if (error instanceof EnterpriseRepositoryError) {
        throw error;
      }

      const message = error instanceof Error ? error.message : "Session policy exception review failed.";
      const statusCode = message.includes("already been reviewed") ? 409 : 400;

      throw new EnterpriseRepositoryError(statusCode, message);
    }
  }
  const state = await updateState((stateToUpdate) => {
    const liveSnapshot = baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          adminNotifications: baseSnapshot.adminNotifications,
          reviewTasks: baseSnapshot.reviewTasks,
          sessionPolicyExceptionApprovals: baseSnapshot.sessionPolicyExceptionApprovals,
          sessions: baseSnapshot.sessions
        }
      : stateToUpdate.snapshot;
    assertSessionPolicyExceptionSnapshotTenantScoped(actor, liveSnapshot);
    const approval = liveSnapshot.sessionPolicyExceptionApprovals.find((item) => item.id === request.id);

    if (!approval) {
      throw new EnterpriseRepositoryError(404, "Session policy exception approval was not found.");
    }

    assertSessionPolicyExceptionApprovalTenantScoped(actor, approval);

    try {
      const application = applySessionPolicyExceptionApprovalStatus({
        actor,
        approvalId: request.id,
        createAuditLogEntry: (action, entityType, entityId, metadata) =>
          createAuditLogEntry(actor, action, entityType, entityId, metadata),
        reviewerNote: request.reviewerNote,
        snapshot: liveSnapshot,
        status: request.status
      });

      return {
        ...stateToUpdate,
        snapshot: application.snapshot,
        auditLog: [...application.auditLog, ...stateToUpdate.auditLog]
      };
    } catch (error) {
      if (error instanceof EnterpriseRepositoryError) {
        throw error;
      }

      const message = error instanceof Error ? error.message : "Session policy exception review failed.";
      const statusCode = message.includes("already been reviewed") ? 409 : 400;

      throw new EnterpriseRepositoryError(statusCode, message);
    }
  });
  assertSessionPolicyExceptionSnapshotTenantScoped(actor, state.snapshot);
  const approval = state.snapshot.sessionPolicyExceptionApprovals.find((item) => item.id === request.id);

  if (!approval) {
    throw new EnterpriseRepositoryError(
      500,
      "Session policy exception approval status was not persisted."
    );
  }
  assertSessionPolicyExceptionApprovalTenantScoped(actor, approval);

  const result = {
    approval,
    snapshot: state.snapshot
  };

  if (shouldUsePostgresAuthoritativeSessionPolicyExceptionWrites()) {
    return result;
  }

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function createCurriculumStandard(
  input: CreateCurriculumStandardInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runCurriculumStandardCreationWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      persistCurriculumStandardMutationToPostgres: async ({ auditLog, snapshot }) => {
        await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog);
        return snapshot;
      },
      updateState
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeCurriculumStandardWrites()) {
    return snapshot;
  }

  return maybeMirrorEnterpriseOperationalSnapshotToPostgres(snapshot);
}

export async function updateCurriculumStandard(
  input: UpdateCurriculumStandardInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runCurriculumStandardUpdateWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      persistCurriculumStandardMutationToPostgres: async ({ auditLog, snapshot }) => {
        await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog);
        return snapshot;
      },
      updateState
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeCurriculumStandardWrites()) {
    return snapshot;
  }

  return maybeMirrorEnterpriseOperationalSnapshotToPostgres(snapshot);
}

export async function updateLaunchOperationsPolicy(
  input: UpdateLaunchOperationsPolicyInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runLaunchOperationsPolicyUpdateWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      persistLaunchOperationsPolicyUpdateToPostgres: async ({ auditLog, snapshot }) =>
        withPostgresTransaction(async (client) => {
          await mirrorTenantAdminSnapshotToPostgres(snapshot, client);
          await mirrorEnterpriseIdentityStateToPostgres(snapshot, auditLog, client);
          return snapshot;
        }),
      updateState
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeLaunchOperationsPolicyWrites()) {
    return snapshot;
  }

  return maybeMirrorEnterpriseOperationalSnapshotToPostgres(snapshot);
}

export async function reviewTenantHealth(
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runTenantHealthReviewWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      persistCustomerSuccessMutationToPostgres: async ({ auditLog, snapshot }) => {
        await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog);
        return snapshot;
      },
      updateState
    }
  });

  if (shouldUsePostgresAuthoritativeCustomerSuccessWrites()) {
    return snapshot;
  }

  return maybeMirrorEnterpriseOperationalSnapshotToPostgres(snapshot);
}

export async function updateCustomerSuccessMilestone(
  input: UpdateCustomerSuccessMilestoneInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runCustomerSuccessMilestoneUpdateWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      persistCustomerSuccessMutationToPostgres: async ({ auditLog, snapshot }) => {
        await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog);
        return snapshot;
      },
      updateState
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeCustomerSuccessWrites()) {
    return snapshot;
  }

  return maybeMirrorEnterpriseOperationalSnapshotToPostgres(snapshot);
}

export async function updateImplementationChecklistItem(
  input: UpdateImplementationChecklistItemInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runImplementationChecklistItemUpdateWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      persistImplementationChecklistUpdateToPostgres: async ({ auditLog, snapshot }) => {
        await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog);
        return snapshot;
      },
      updateState
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeImplementationChecklistWrites()) {
    return snapshot;
  }

  return maybeMirrorEnterpriseOperationalSnapshotToPostgres(snapshot);
}

export async function hardenEnterpriseLaunchReadiness(
  input: HardenEnterpriseLaunchReadinessInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<HardenEnterpriseLaunchReadinessResult> {
  const result = await runEnterpriseLaunchReadinessHardening({
    actor,
    baseAuditLog: shouldUsePostgresAuthoritativeLaunchReadinessWrites()
      ? []
      : undefined,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      buildEnterpriseProcurementReadinessPacket,
      buildEnterpriseTrustEvidencePacket,
      hardenEnterpriseAccessReviewReadiness,
      hardenEnterpriseAiSafetyReadiness,
      hardenEnterpriseDataGovernanceReadiness,
      hardenEnterpriseIdpDirectoryReadiness,
      hardenEnterprisePolicyReadiness,
      hardenEnterpriseSsoReadiness,
      loadState,
      setApprovalStatus,
      updateImplementationChecklistItem,
      updateTenantPlan
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeLaunchReadinessWrites()) {
    return result;
  }

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function hardenEnterpriseLaunchApproval(
  input: HardenEnterpriseLaunchApprovalInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<HardenEnterpriseLaunchApprovalResult> {
  const result = await runEnterpriseLaunchApprovalHardeningWorkflow({
    actor,
    baseAuditLog: shouldUsePostgresAuthoritativeLaunchApprovalWrites()
      ? []
      : undefined,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      activateTenantLaunch,
      buildEnterpriseLaunchEvidencePacket,
      buildEnterpriseProcurementReadinessPacket,
      buildEnterpriseTrustEvidencePacket,
      hardenEnterpriseLaunchReadiness,
      loadState,
      signOffTenantLaunch
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeLaunchApprovalWrites()) {
    return result;
  }

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function hardenEnterpriseAdoptionReadiness(
  input: HardenEnterpriseAdoptionReadinessInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<HardenEnterpriseAdoptionReadinessResult> {
  const result = await runEnterpriseAdoptionReadinessHardeningWorkflow({
    actor,
    baseAuditLog: shouldUsePostgresAuthoritativeAdoptionReadinessWrites()
      ? []
      : undefined,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      buildEnterpriseLaunchEvidencePacket,
      buildEnterpriseProcurementReadinessPacket,
      buildEnterpriseTrustEvidencePacket,
      createAuditLogEntry,
      hardenEnterpriseLaunchApproval,
      hardenEnterpriseLmsReadiness,
      isConflictError: (error) =>
        error instanceof EnterpriseRepositoryError && error.status === 409,
      loadState,
      persistAdoptionAssignmentPreparationToPostgres: async ({ auditLog, snapshot }) => {
        await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog);
        return snapshot;
      },
      updateAssignmentDelivery,
      updateCustomerSuccessMilestone,
      updateState,
      updateTenantSecurityPolicy
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeAdoptionReadinessWrites()) {
    return result;
  }

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function hardenEnterpriseRenewalReadiness(
  input: HardenEnterpriseRenewalReadinessInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<HardenEnterpriseRenewalReadinessResult> {
  const result = await runEnterpriseRenewalReadinessHardeningWorkflow({
    actor,
    baseAuditLog: shouldUsePostgresAuthoritativeRenewalReadinessWrites()
      ? []
      : undefined,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      buildEnterpriseProcurementReadinessPacket,
      buildEnterpriseRenewalEvidencePacket,
      buildEnterpriseRiskRegister,
      buildEnterpriseTrustEvidencePacket,
      createEnterpriseReportExport,
      hardenEnterpriseAdoptionReadiness,
      loadState,
      reviewTenantHealth,
      updateCustomerSuccessMilestone,
      updateLaunchWorkOrder
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeRenewalReadinessWrites()) {
    return result;
  }

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function activateTenantLaunch(
  actor: EnterpriseActor,
  input: ActivateTenantLaunchInput = {},
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runTenantLaunchActivationWorkflow({
    actor,
    baseAuditLog: shouldUsePostgresAuthoritativeTenantLaunchActivationWrites()
      ? []
      : undefined,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      buildEnterpriseRiskRegister,
      buildRiskRemediationPlanFromAudit,
      createAuditLogEntry,
      loadState,
      persistTenantLaunchActivationToPostgres: async ({ auditLog, snapshot }) => {
        await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog);
        return snapshot;
      },
      updateState
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeTenantLaunchActivationWrites()) {
    return snapshot;
  }

  return maybeMirrorEnterpriseOperationalSnapshotToPostgres(snapshot);
}

export async function updateCompliancePolicyRule(
  input: UpdateCompliancePolicyRuleInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runCompliancePolicyRuleUpdateWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      persistCompliancePolicyRuleUpdateToPostgres: async ({ auditLog, snapshot }) => {
        const policyIds = new Set(
          auditLog
            .filter((entry) => entry.action === "policy.rule.updated")
            .map((entry) => entry.entityId)
            .filter((entityId): entityId is string => typeof entityId === "string" && entityId.length > 0)
        );
        const policies = snapshot.compliancePolicies.filter((policy) => policyIds.has(policy.id));

        await persistEnterpriseOperationalRecordsToPostgres({
          auditLog,
          records: policies.map((policy, orderIndex) => ({
            externalKey: policy.id,
            orderIndex,
            payload: policy as unknown as Record<string, unknown>,
            recordType: "compliance_policy"
          })),
          tenantExternalKey: snapshot.tenant.id
        });
        return snapshot;
      },
      updateState
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeCompliancePolicyRuleWrites()) {
    return snapshot;
  }

  return maybeMirrorEnterpriseOperationalSnapshotToPostgres(snapshot);
}

export async function updatePolicyViolationStatus(
  violationId: string,
  input: UpdatePolicyViolationStatusInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runPolicyViolationStatusUpdateWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      persistPolicyViolationStatusUpdateToPostgres: async ({ auditLog, snapshot }) => {
        await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog);
        return snapshot;
      },
      updateState
    },
    request: input,
    violationId
  });

  if (shouldUsePostgresAuthoritativePolicyViolationStatusWrites()) {
    return snapshot;
  }

  return maybeMirrorEnterpriseOperationalSnapshotToPostgres(snapshot);
}

export async function acknowledgePolicyViolation(
  violationId: string,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  return updatePolicyViolationStatus(violationId, { status: "acknowledged" }, actor, baseSnapshot);
}

export async function updateAdminNotificationStatus(
  input: UpdateAdminNotificationInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runAdminNotificationStatusUpdateWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      persistAdminNotificationStatusUpdateToPostgres: async ({ auditLog, snapshot }) => {
        await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog);
        return snapshot;
      },
      updateState
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeAdminNotificationStatusWrites()) {
    return snapshot;
  }

  return maybeMirrorEnterpriseOperationalSnapshotToPostgres(snapshot);
}

export async function updateLaunchWorkOrder(
  input: UpdateLaunchWorkOrderInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runLaunchWorkOrderUpdateWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      isLaunchWorkOrderVisibleToActor,
      loadState,
      persistLaunchWorkOrderUpdateToPostgres: async ({ auditLog, snapshot }) => {
        return persistEnterpriseOperationalCollectionDeltaToPostgres({
          auditLog,
          collections: [
            { field: "launchWorkOrders", recordType: "launch_work_order" },
            { field: "policyViolations", recordType: "policy_violation" },
            { field: "adminNotifications", recordType: "admin_notification" }
          ],
          previousSnapshot: baseSnapshot!,
          snapshot
        });
      },
      updateState
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeLaunchWorkOrderUpdateWrites()) {
    return snapshot;
  }

  return maybeMirrorEnterpriseOperationalSnapshotToPostgres(snapshot);
}
