import type {
  AiSafetyEvaluationSummary,
  AuditIntegrityReport,
  AuditLogEntry,
  CurriculumCoverageReport,
  DistrictLaunchConsole,
  EnterpriseAccessibilitySummary,
  EnterpriseContinuitySummary,
  EnterpriseIdpDirectoryReadinessSummary,
  EnterpriseIncidentQueueSummary,
  EnterpriseLegalPrivacySummary,
  EnterpriseProcurementReadinessPacket,
  EnterpriseProgressAnalytics,
  EnterpriseRenewalEvidencePacket,
  EnterpriseReportPeriodInput,
  EnterpriseRiskRegister,
  EnterpriseServiceHealthSummary,
  EnterpriseSnapshot,
  EnterpriseSsoReadinessSummary,
  EnterpriseSupportSlaSummary,
  EnterpriseTrustEvidencePacket,
  EnterpriseUsageReport,
  LaunchEvidencePacket,
  LaunchWorkOrderQueueSummary,
  LmsSyncQueueSummary,
  ReviewTaskQueueSummary
} from "../../src/features/enterprise/types";
import type { GeneratedResource } from "../../src/features/resource-generation/types";
import type { EnterpriseActor } from "./enterpriseActor";
import { buildAuditIntegrityReport } from "./auditIntegrity";
import { buildAiSafetyEvaluationSummary } from "./enterpriseAiSafety";
import { buildEnterpriseAccessibilitySummary } from "./enterpriseAccessibility";
import { buildEnterpriseContinuitySummary } from "./enterpriseContinuity";
import { buildCurriculumCoverageReport } from "./enterpriseCurriculumCoverage";
import { buildDistrictLaunchConsole } from "./enterpriseDistrictLaunchConsole";
import {
  buildEnterpriseLaunchEvidencePacket,
  buildEnterpriseProcurementReadinessPacket,
  buildEnterpriseRiskRegister,
  buildEnterpriseTrustEvidencePacket
} from "./enterpriseEvidenceBuilders";
import { buildEnterpriseIdpDirectoryReadinessSummary } from "./enterpriseIdpDirectoryReadiness";
import { buildEnterpriseIncidentQueueSummary } from "./enterpriseIncidentReadModel";
import { buildEnterpriseLegalPrivacySummary } from "./enterpriseLegalPrivacy";
import { buildLmsSyncQueueSummary } from "./enterpriseLmsSync";
import { buildLaunchWorkOrderQueueSummary } from "./enterpriseLaunchOperations";
import { assertPolicyAllowed } from "./enterpriseOperationalPolicyGate";
import { computePlanUsage, isActiveStudentAccount } from "./enterprisePlanUsage";
import { buildEnterpriseProgressAnalytics } from "./enterpriseProgressAnalytics";
import { buildEnterpriseRenewalEvidencePacket } from "./enterpriseRenewalEvidence";
import {
  applyPolicyDecision,
  assertTenantScoped,
  createAuditLogEntry,
  loadState,
  stateFilePath,
  updateState
} from "./enterpriseRepositoryKernel";
import { snapshotWithRuntimeStorageServiceHealth } from "./enterpriseRuntimeStorageHealth";
import { sanitizeEnterpriseSnapshotSecrets } from "./enterpriseSnapshotScope";
import { buildEnterpriseSsoReadinessSummary } from "./enterpriseSsoReadiness";
import { runStudentAssignmentsReadWorkflow } from "./enterpriseStudentAssignments";
import { buildEnterpriseSupportSlaSummary } from "./enterpriseSupportSla";
import { buildEnterpriseUsageReport } from "./enterpriseUsageReports";
import { buildReviewTaskQueueSummary } from "./enterpriseReviewTasks";
import { buildEnterpriseServiceHealthSummary } from "./enterpriseServiceHealth";
import {
  getPostgresEnterpriseAuditLog,
  getPostgresEnterpriseSnapshot,
  getPostgresGeneratedResourceHistory
} from "./enterprisePostgresReadModels";
import { mirrorEnterpriseGovernanceStateToPostgres } from "./enterprisePostgresGovernanceWrites";
import { collectLearningResourceMirrorRows } from "./enterprisePostgresLearningWrites";
import { shouldUsePostgresEnterpriseState } from "./enterpriseRuntimeBackend";

export interface GeneratedResourceHistoryOptions {
  limit?: number;
}

async function loadEnterpriseReadModelState(options: {
  includeRuntimeStorageHealth?: boolean;
} = {}): Promise<{ auditLog: AuditLogEntry[]; snapshot: EnterpriseSnapshot }> {
  const state = await loadState();
  const snapshot = shouldUsePostgresEnterpriseState()
    ? await getPostgresEnterpriseSnapshot(state.snapshot)
    : state.snapshot;
  const auditLog = shouldUsePostgresEnterpriseState()
    ? await getPostgresEnterpriseAuditLog(state.snapshot)
    : state.auditLog;

  return {
    auditLog,
    snapshot: options.includeRuntimeStorageHealth
      ? await snapshotWithRuntimeStorageServiceHealth(snapshot, stateFilePath)
      : snapshot
  };
}

export async function getEnterpriseSsoReadinessSummary(): Promise<EnterpriseSsoReadinessSummary> {
  const state = await loadState();
  return buildEnterpriseSsoReadinessSummary(state.snapshot, state.auditLog);
}

export async function getEnterpriseIdpDirectoryReadinessSummary(): Promise<EnterpriseIdpDirectoryReadinessSummary> {
  const state = await loadState();
  return buildEnterpriseIdpDirectoryReadinessSummary(state.snapshot);
}

export async function getEnterpriseSnapshot(): Promise<EnterpriseSnapshot> {
  const state = await loadState();
  const snapshot = shouldUsePostgresEnterpriseState()
    ? await getPostgresEnterpriseSnapshot(state.snapshot)
    : state.snapshot;

  return sanitizeEnterpriseSnapshotSecrets(snapshot);
}

export async function getEnterpriseRiskRegister(
  snapshotOverride?: EnterpriseSnapshot
): Promise<EnterpriseRiskRegister> {
  if (snapshotOverride) {
    return buildEnterpriseRiskRegister(snapshotOverride);
  }

  const state = await loadState();
  const snapshot = await snapshotWithRuntimeStorageServiceHealth(state.snapshot, stateFilePath);
  return buildEnterpriseRiskRegister(snapshot);
}

export async function getEnterpriseAuditLog(): Promise<AuditLogEntry[]> {
  const state = await loadState();
  return shouldUsePostgresEnterpriseState()
    ? getPostgresEnterpriseAuditLog(state.snapshot)
    : state.auditLog;
}

async function maybeMirrorReadAuditToPostgres(): Promise<void> {
  if (!shouldUsePostgresEnterpriseState()) {
    return;
  }

  const state = await loadState({ bypassCache: true });
  await mirrorEnterpriseGovernanceStateToPostgres(state.snapshot, state.auditLog);
}

function generatedResourceHistoryLimit(limit: number | undefined): number {
  if (!Number.isFinite(limit)) {
    return 50;
  }

  return Math.min(Math.max(Math.trunc(limit as number), 1), 100);
}

function sortGeneratedResources(resources: GeneratedResource[]): GeneratedResource[] {
  return [...resources].sort((left, right) => {
    const leftTime = new Date(left.createdAt).getTime();
    const rightTime = new Date(right.createdAt).getTime();
    return rightTime - leftTime || left.title.localeCompare(right.title);
  });
}

export async function getGeneratedResourceHistory(
  options: GeneratedResourceHistoryOptions = {}
): Promise<GeneratedResource[]> {
  const state = await loadState();
  const limit = generatedResourceHistoryLimit(options.limit);

  if (shouldUsePostgresEnterpriseState()) {
    return getPostgresGeneratedResourceHistory(state.snapshot, { limit });
  }

  const resources = collectLearningResourceMirrorRows(state.snapshot)
    .map((row) => row.resource);

  return sortGeneratedResources(resources).slice(0, limit);
}

export async function getEnterpriseAuditIntegrityReport(): Promise<AuditIntegrityReport> {
  return buildAuditIntegrityReport(await getEnterpriseAuditLog());
}

export async function getReviewTaskQueueSummary(): Promise<ReviewTaskQueueSummary> {
  const state = await loadState();
  return buildReviewTaskQueueSummary(state.snapshot);
}

export async function getLmsSyncQueueSummary(): Promise<LmsSyncQueueSummary> {
  const state = await loadState();
  return buildLmsSyncQueueSummary(state.snapshot);
}

export async function getAiSafetyEvaluationSummary(): Promise<AiSafetyEvaluationSummary> {
  const state = await loadState();
  return buildAiSafetyEvaluationSummary(state.snapshot);
}

export async function getEnterpriseServiceHealthSummary(): Promise<EnterpriseServiceHealthSummary> {
  const state = await loadState();
  const snapshot = await snapshotWithRuntimeStorageServiceHealth(state.snapshot, stateFilePath);
  return buildEnterpriseServiceHealthSummary(snapshot);
}

export async function getEnterpriseContinuitySummary(): Promise<EnterpriseContinuitySummary> {
  const state = await loadState();
  return buildEnterpriseContinuitySummary(state.snapshot);
}

export async function getEnterpriseLegalPrivacySummary(): Promise<EnterpriseLegalPrivacySummary> {
  const state = await loadState();
  return buildEnterpriseLegalPrivacySummary(state.snapshot);
}

export async function getEnterpriseSupportSlaSummary(): Promise<EnterpriseSupportSlaSummary> {
  const state = await loadState();
  return buildEnterpriseSupportSlaSummary(state.snapshot);
}

export async function getEnterpriseAccessibilitySummary(): Promise<EnterpriseAccessibilitySummary> {
  const state = await loadState();
  return buildEnterpriseAccessibilitySummary(state.snapshot);
}

export async function getEnterpriseProcurementReadinessPacket(): Promise<EnterpriseProcurementReadinessPacket> {
  const { auditLog, snapshot } = await loadEnterpriseReadModelState({
    includeRuntimeStorageHealth: true
  });
  return buildEnterpriseProcurementReadinessPacket(snapshot, auditLog);
}

export async function getEnterpriseUsageReport(
  input?: EnterpriseReportPeriodInput
): Promise<EnterpriseUsageReport> {
  const state = await loadState();
  return buildEnterpriseUsageReport(
    state.snapshot,
    state.auditLog,
    input,
    computePlanUsage
  );
}

export async function getEnterpriseProgressAnalytics(): Promise<EnterpriseProgressAnalytics> {
  const state = await loadState();
  return buildEnterpriseProgressAnalytics(state.snapshot);
}

export async function getCurriculumCoverageReport(): Promise<CurriculumCoverageReport> {
  const state = await loadState();
  return buildCurriculumCoverageReport(state.snapshot);
}

export async function getEnterpriseRenewalEvidencePacket(
  input?: EnterpriseReportPeriodInput
): Promise<EnterpriseRenewalEvidencePacket> {
  const { auditLog, snapshot } = await loadEnterpriseReadModelState({
    includeRuntimeStorageHealth: true
  });
  return buildEnterpriseRenewalEvidencePacket(
    snapshot,
    auditLog,
    input,
    buildEnterpriseRiskRegister
  );
}

export async function getEnterpriseLaunchEvidencePacket(): Promise<LaunchEvidencePacket> {
  const { auditLog, snapshot } = await loadEnterpriseReadModelState({
    includeRuntimeStorageHealth: true
  });
  return buildEnterpriseLaunchEvidencePacket(snapshot, auditLog);
}

export async function getEnterpriseTrustEvidencePacket(): Promise<EnterpriseTrustEvidencePacket> {
  const { auditLog, snapshot } = await loadEnterpriseReadModelState({
    includeRuntimeStorageHealth: true
  });
  return buildEnterpriseTrustEvidencePacket(snapshot, auditLog);
}

export async function getDistrictLaunchConsole(): Promise<DistrictLaunchConsole> {
  const state = await loadState();
  return buildDistrictLaunchConsole(state.snapshot);
}

export async function getLaunchWorkOrderQueueSummary(
  actor: EnterpriseActor
): Promise<LaunchWorkOrderQueueSummary> {
  const state = await loadState();
  assertTenantScoped(actor, state.snapshot.tenant.id);
  return buildLaunchWorkOrderQueueSummary(state.snapshot, actor);
}

export async function getEnterpriseIncidentQueueSummary(): Promise<EnterpriseIncidentQueueSummary> {
  const state = await loadState();
  return buildEnterpriseIncidentQueueSummary(state.snapshot);
}

export async function getStudentAssignments(
  studentId: string,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
) {
  const assignments = await runStudentAssignmentsReadWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      applyPolicyDecision,
      assertPolicyAllowed,
      assertTenantScoped,
      createAuditLogEntry,
      isActiveStudentAccount,
      loadState,
      updateState
    },
    studentId
  });

  await maybeMirrorReadAuditToPostgres();
  return assignments;
}
