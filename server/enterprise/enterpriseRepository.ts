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
  assertTenantScoped,
  createAuditLogEntry,
  loadState,
  updateState
} from "./enterpriseRepositoryKernel";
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
  maybeMirrorEnterpriseOperationalResultToPostgres,
  maybeMirrorEnterpriseOperationalSnapshotToPostgres
} from "./enterprisePostgresOperationalRecords";
import {
  maybeMirrorEnterpriseGovernanceSnapshotToPostgres
} from "./enterprisePostgresGovernanceWrites";
import { maybeMirrorGeneratedResourceToPostgres } from "./enterprisePostgresLearningWrites";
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
  EnterpriseSnapshot,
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
    baseSnapshot,
    dependencies: {
      buildEnterpriseProcurementReadinessPacket,
      createAuditLogEntry,
      updateState
    },
    request: input
  });

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function hardenEnterpriseIdpDirectoryReadiness(
  input: HardenEnterpriseIdpDirectoryInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<HardenEnterpriseIdpDirectoryResult> {
  const result = await runIdpDirectoryReadinessHardeningWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      buildEnterpriseIdpDirectoryReadinessSummary,
      buildEnterpriseProcurementReadinessPacket,
      defaultIdpDirectoryHardeningUsers,
      identityProviderDirectoryAdapterFromName,
      loadState,
      runIdentityProviderDirectorySync
    },
    request: input
  });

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
      updateState
    },
    request: input
  });

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function hardenEnterpriseLmsReadiness(
  input: HardenEnterpriseLmsReadinessInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<HardenEnterpriseLmsReadinessResult> {
  const result = await runEnterpriseLmsReadinessHardeningWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      buildEnterpriseProcurementReadinessPacket,
      buildEnterpriseTrustEvidencePacket,
      createAuditLogEntry,
      loadState,
      retryLmsSyncRun,
      syncAssignmentToLms,
      updateImplementationChecklistItem,
      updateState
    },
    request: input
  });

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function recordAiSafetyEvaluation(
  resource: GeneratedResource,
  actor: EnterpriseActor
): Promise<EnterpriseSnapshot> {
  const snapshot = await runAiSafetyEvaluationRecordWorkflow({
    actor,
    dependencies: {
      createAuditLogEntry,
      updateState
    },
    resource
  });

  return maybeMirrorGeneratedResourceToPostgres(snapshot, resource, actor);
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
      createAuditLogEntry,
      updateState
    },
    resourceInput: input
  });

  await maybeMirrorEnterpriseGovernanceSnapshotToPostgres(result.snapshot);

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
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      buildEnterpriseProcurementReadinessPacket,
      buildEnterpriseTrustEvidencePacket,
      createAuditLogEntry,
      loadState,
      updateState
    },
    request: input
  });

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
      updateState
    },
    request: input
  });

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
        reviewLaunchWorkOrderSla,
        updateState
      },
      request: input
    });
  } catch (error) {
    if (error instanceof LaunchSlaMonitorTimeoutError) {
      await maybeMirrorEnterpriseOperationalResultToPostgres(error.result);
    }

    throw error;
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
      updateState
    },
    request: input
  });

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
      updateState
    },
    request: input
  });

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function createLaunchApprovalWorkOrders(
  input: CreateLaunchApprovalWorkOrdersInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<LaunchApprovalWorkOrderResult> {
  const result = await runLaunchApprovalWorkOrderCreationWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      buildEnterpriseLaunchEvidencePacket,
      canManageAllLaunchWorkOrders,
      createAuditLogEntry,
      loadState,
      updateState
    },
    request: input
  });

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
      updateState
    },
    request: input
  });

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function hardenEnterprisePolicyReadiness(
  input: HardenEnterprisePolicyReadinessInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<HardenEnterprisePolicyReadinessResult> {
  const result = await runPolicyReadinessHardeningWorkflow({
    actor,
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
      updateState
    },
    request: input
  });

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function signOffTenantLaunch(
  input: SignOffTenantLaunchInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<LaunchEvidencePacket> {
  const packet = await runTenantLaunchSignOffWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      buildEnterpriseLaunchEvidencePacket,
      createAuditLogEntry,
      loadState,
      updateState
    },
    request: input
  });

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
      createAuditLogEntry,
      updateState
    },
    request: input
  });

  return maybeMirrorEnterpriseOperationalSnapshotToPostgres(snapshot);
}

export async function createSessionPolicyExceptionApproval(
  input: CreateSessionPolicyExceptionApprovalInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<SessionPolicyExceptionApprovalResult> {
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
    const session = liveSnapshot.sessions.find((item) => item.id === input.sessionId);

    if (!session) {
      throw new EnterpriseRepositoryError(404, "Session was not found.");
    }

    assertTenantScoped(actor, session.tenantId ?? liveSnapshot.tenant.id);

    try {
      const application = applySessionPolicyExceptionApproval({
        actor,
        createAuditLogEntry: (action, entityType, entityId, metadata) =>
          createAuditLogEntry(actor, action, entityType, entityId, metadata),
        reviewerNote: input.reviewerNote,
        sessionId: input.sessionId,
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
  const approval = state.snapshot.sessionPolicyExceptionApprovals.find(
    (item) => item.sessionId === input.sessionId && item.status === "pending"
  );

  if (!approval) {
    throw new EnterpriseRepositoryError(
      500,
      "Session policy exception approval was not persisted."
    );
  }

  return maybeMirrorEnterpriseOperationalResultToPostgres({
    approval,
    snapshot: state.snapshot
  });
}

export async function updateSessionPolicyExceptionApproval(
  input: UpdateSessionPolicyExceptionApprovalInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<SessionPolicyExceptionApprovalResult> {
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
    const approval = liveSnapshot.sessionPolicyExceptionApprovals.find((item) => item.id === input.id);

    if (!approval) {
      throw new EnterpriseRepositoryError(404, "Session policy exception approval was not found.");
    }

    assertTenantScoped(actor, approval.tenantId);

    try {
      const application = applySessionPolicyExceptionApprovalStatus({
        actor,
        approvalId: input.id,
        createAuditLogEntry: (action, entityType, entityId, metadata) =>
          createAuditLogEntry(actor, action, entityType, entityId, metadata),
        reviewerNote: input.reviewerNote,
        snapshot: liveSnapshot,
        status: input.status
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
  const approval = state.snapshot.sessionPolicyExceptionApprovals.find((item) => item.id === input.id);

  if (!approval) {
    throw new EnterpriseRepositoryError(
      500,
      "Session policy exception approval status was not persisted."
    );
  }

  return maybeMirrorEnterpriseOperationalResultToPostgres({
    approval,
    snapshot: state.snapshot
  });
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
      updateState
    },
    request: input
  });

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
      updateState
    },
    request: input
  });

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
      updateState
    },
    request: input
  });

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
      updateState
    }
  });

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
      updateState
    },
    request: input
  });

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
      updateState
    },
    request: input
  });

  return maybeMirrorEnterpriseOperationalSnapshotToPostgres(snapshot);
}

export async function hardenEnterpriseLaunchReadiness(
  input: HardenEnterpriseLaunchReadinessInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<HardenEnterpriseLaunchReadinessResult> {
  const result = await runEnterpriseLaunchReadinessHardening({
    actor,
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

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function hardenEnterpriseLaunchApproval(
  input: HardenEnterpriseLaunchApprovalInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<HardenEnterpriseLaunchApprovalResult> {
  const result = await runEnterpriseLaunchApprovalHardeningWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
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

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function hardenEnterpriseAdoptionReadiness(
  input: HardenEnterpriseAdoptionReadinessInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<HardenEnterpriseAdoptionReadinessResult> {
  const result = await runEnterpriseAdoptionReadinessHardeningWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      buildEnterpriseLaunchEvidencePacket,
      buildEnterpriseProcurementReadinessPacket,
      buildEnterpriseTrustEvidencePacket,
      createAuditLogEntry,
      hardenEnterpriseLaunchApproval,
      hardenEnterpriseLmsReadiness,
      isConflictError: (error) =>
        error instanceof EnterpriseRepositoryError && error.status === 409,
      loadState,
      updateAssignmentDelivery,
      updateCustomerSuccessMilestone,
      updateState,
      updateTenantSecurityPolicy
    },
    request: input
  });

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function hardenEnterpriseRenewalReadiness(
  input: HardenEnterpriseRenewalReadinessInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<HardenEnterpriseRenewalReadinessResult> {
  const result = await runEnterpriseRenewalReadinessHardeningWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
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

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function activateTenantLaunch(
  actor: EnterpriseActor,
  input: ActivateTenantLaunchInput = {},
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runTenantLaunchActivationWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      buildEnterpriseRiskRegister,
      buildRiskRemediationPlanFromAudit,
      createAuditLogEntry,
      loadState,
      updateState
    },
    request: input
  });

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
      updateState
    },
    request: input
  });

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
      updateState
    },
    request: input,
    violationId
  });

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
      updateState
    },
    request: input
  });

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
      updateState
    },
    request: input
  });

  return maybeMirrorEnterpriseOperationalSnapshotToPostgres(snapshot);
}
