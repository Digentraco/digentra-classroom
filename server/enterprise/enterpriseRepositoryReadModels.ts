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
import {
  createPostgresAuthoritativeStateAdapter,
  enterpriseStateFileFromPostgresSnapshot
} from "./enterprisePostgresAuthoritativeState";
import { collectLearningResourceMirrorRows } from "./enterprisePostgresLearningWrites";
import {
  assertNoEnterprisePostgresMirrorFailures,
  withEnterprisePostgresMirrorDivergenceGuard
} from "./enterprisePostgresMirrorDivergence";
import { shouldUsePostgresEnterpriseState } from "./enterpriseRuntimeBackend";

export interface GeneratedResourceHistoryOptions {
  limit?: number;
}

async function loadEnterpriseReadModelState(options: {
  includeRuntimeStorageHealth?: boolean;
} = {}): Promise<{ auditLog: AuditLogEntry[]; snapshot: EnterpriseSnapshot }> {
  const usePostgres = shouldUsePostgresEnterpriseState();

  if (usePostgres) {
    await assertNoEnterprisePostgresMirrorFailures();
    const snapshot = await getPostgresEnterpriseSnapshot();
    const auditLog = await getPostgresEnterpriseAuditLog();

    return {
      auditLog,
      snapshot
    };
  }

  const state = await loadState();

  return {
    auditLog: state.auditLog,
    snapshot: options.includeRuntimeStorageHealth
      ? await snapshotWithRuntimeStorageServiceHealth(state.snapshot, stateFilePath)
      : state.snapshot
  };
}

export async function getEnterpriseSsoReadinessSummary(): Promise<EnterpriseSsoReadinessSummary> {
  const { auditLog, snapshot } = await loadEnterpriseReadModelState();
  return buildEnterpriseSsoReadinessSummary(snapshot, auditLog);
}

export async function getEnterpriseIdpDirectoryReadinessSummary(): Promise<EnterpriseIdpDirectoryReadinessSummary> {
  const { snapshot } = await loadEnterpriseReadModelState();
  return buildEnterpriseIdpDirectoryReadinessSummary(snapshot);
}

export async function getEnterpriseAuthoritativeSnapshot(): Promise<EnterpriseSnapshot> {
  const usePostgres = shouldUsePostgresEnterpriseState();

  if (usePostgres) {
    await assertNoEnterprisePostgresMirrorFailures();
    return getPostgresEnterpriseSnapshot();
  }

  const state = await loadState();

  return state.snapshot;
}

export async function getEnterpriseSnapshot(): Promise<EnterpriseSnapshot> {
  return sanitizeEnterpriseSnapshotSecrets(
    await getEnterpriseAuthoritativeSnapshot()
  );
}

export async function getEnterpriseRiskRegister(
  snapshotOverride?: EnterpriseSnapshot
): Promise<EnterpriseRiskRegister> {
  if (snapshotOverride) {
    return buildEnterpriseRiskRegister(snapshotOverride);
  }

  const { snapshot } = await loadEnterpriseReadModelState({
    includeRuntimeStorageHealth: true
  });
  return buildEnterpriseRiskRegister(snapshot);
}

export async function getEnterpriseAuditLog(): Promise<AuditLogEntry[]> {
  if (!shouldUsePostgresEnterpriseState()) {
    const state = await loadState();
    return state.auditLog;
  }

  await assertNoEnterprisePostgresMirrorFailures();
  return getPostgresEnterpriseAuditLog();
}

async function maybeMirrorReadAuditToPostgres(): Promise<void> {
  if (!shouldUsePostgresEnterpriseState()) {
    return;
  }

  const state = await loadState({ bypassCache: true });
  await withEnterprisePostgresMirrorDivergenceGuard({
    scope: "governance",
    snapshot: state.snapshot,
    operation: async () => {
      await mirrorEnterpriseGovernanceStateToPostgres(state.snapshot, state.auditLog);
    }
  });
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
  const limit = generatedResourceHistoryLimit(options.limit);

  if (shouldUsePostgresEnterpriseState()) {
    await assertNoEnterprisePostgresMirrorFailures();
    return getPostgresGeneratedResourceHistory(undefined, { limit });
  }

  const state = await loadState();
  const resources = collectLearningResourceMirrorRows(state.snapshot)
    .map((row) => row.resource);

  return sortGeneratedResources(resources).slice(0, limit);
}

export async function getEnterpriseAuditIntegrityReport(): Promise<AuditIntegrityReport> {
  return buildAuditIntegrityReport(await getEnterpriseAuditLog());
}

export async function getReviewTaskQueueSummary(): Promise<ReviewTaskQueueSummary> {
  const { snapshot } = await loadEnterpriseReadModelState();
  return buildReviewTaskQueueSummary(snapshot);
}

export async function getLmsSyncQueueSummary(): Promise<LmsSyncQueueSummary> {
  const { snapshot } = await loadEnterpriseReadModelState();
  return buildLmsSyncQueueSummary(snapshot);
}

export async function getAiSafetyEvaluationSummary(): Promise<AiSafetyEvaluationSummary> {
  const { snapshot } = await loadEnterpriseReadModelState();
  return buildAiSafetyEvaluationSummary(snapshot);
}

export async function getEnterpriseServiceHealthSummary(): Promise<EnterpriseServiceHealthSummary> {
  const { snapshot } = await loadEnterpriseReadModelState({
    includeRuntimeStorageHealth: true
  });
  return buildEnterpriseServiceHealthSummary(snapshot);
}

export async function getEnterpriseContinuitySummary(): Promise<EnterpriseContinuitySummary> {
  const { snapshot } = await loadEnterpriseReadModelState();
  return buildEnterpriseContinuitySummary(snapshot);
}

export async function getEnterpriseLegalPrivacySummary(): Promise<EnterpriseLegalPrivacySummary> {
  const { snapshot } = await loadEnterpriseReadModelState();
  return buildEnterpriseLegalPrivacySummary(snapshot);
}

export async function getEnterpriseSupportSlaSummary(): Promise<EnterpriseSupportSlaSummary> {
  const { snapshot } = await loadEnterpriseReadModelState();
  return buildEnterpriseSupportSlaSummary(snapshot);
}

export async function getEnterpriseAccessibilitySummary(): Promise<EnterpriseAccessibilitySummary> {
  const { snapshot } = await loadEnterpriseReadModelState();
  return buildEnterpriseAccessibilitySummary(snapshot);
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
  const { auditLog, snapshot } = await loadEnterpriseReadModelState();
  return buildEnterpriseUsageReport(
    snapshot,
    auditLog,
    input,
    computePlanUsage
  );
}

export async function getEnterpriseProgressAnalytics(): Promise<EnterpriseProgressAnalytics> {
  const { snapshot } = await loadEnterpriseReadModelState();
  return buildEnterpriseProgressAnalytics(snapshot);
}

export async function getCurriculumCoverageReport(): Promise<CurriculumCoverageReport> {
  const { snapshot } = await loadEnterpriseReadModelState();
  return buildCurriculumCoverageReport(snapshot);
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
  const { snapshot } = await loadEnterpriseReadModelState();
  return buildDistrictLaunchConsole(snapshot);
}

export async function getLaunchWorkOrderQueueSummary(
  actor: EnterpriseActor
): Promise<LaunchWorkOrderQueueSummary> {
  const { snapshot } = await loadEnterpriseReadModelState();
  assertTenantScoped(actor, snapshot.tenant.id);
  return buildLaunchWorkOrderQueueSummary(snapshot, actor);
}

export async function getEnterpriseIncidentQueueSummary(): Promise<EnterpriseIncidentQueueSummary> {
  const { snapshot } = await loadEnterpriseReadModelState();
  return buildEnterpriseIncidentQueueSummary(snapshot);
}

export async function getStudentAssignments(
  studentId: string,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
) {
  const usePostgres = shouldUsePostgresEnterpriseState();
  const postgresSnapshot = usePostgres
    ? baseSnapshot ?? (await loadEnterpriseReadModelState()).snapshot
    : undefined;
  const postgresState = postgresSnapshot
    ? createPostgresAuthoritativeStateAdapter({
        persist: ({ auditLog, snapshot }) =>
          mirrorEnterpriseGovernanceStateToPostgres(snapshot, auditLog),
        state: enterpriseStateFileFromPostgresSnapshot({ snapshot: postgresSnapshot })
      })
    : undefined;
  const assignments = await runStudentAssignmentsReadWorkflow({
    actor,
    baseSnapshot: postgresSnapshot ?? baseSnapshot,
    dependencies: {
      applyPolicyDecision,
      assertPolicyAllowed,
      assertTenantScoped,
      createAuditLogEntry,
      isActiveStudentAccount,
      loadState: postgresState?.loadState ?? loadState,
      updateState: postgresState?.updateState ?? updateState
    },
    studentId
  });

  if (!usePostgres) {
    await maybeMirrorReadAuditToPostgres();
  }
  return assignments;
}
