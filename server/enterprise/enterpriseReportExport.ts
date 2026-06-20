import { randomUUID } from "crypto";
import type {
  AuditAction,
  AuditLogEntry,
  CreateEnterpriseReportExportInput,
  EnterpriseProcurementReadinessPacket,
  EnterpriseRenewalEvidencePacket,
  EnterpriseReportExport,
  EnterpriseRiskRegister,
  EnterpriseSnapshot,
  EnterpriseTrustEvidencePacket,
  EnterpriseUsageReport,
  LaunchEvidencePacket,
  PlanUsageSnapshot
} from "../../src/features/enterprise/types";
import { buildEnterpriseDeviceRevocationQueue } from "../../src/features/enterprise/enterpriseSessionSecurityPolicy";
import {
  recordCountForEnterpriseEvidenceBundle,
  recordCountForAccessReviewEvidence,
  recordCountForLaunchEvidence,
  recordCountForLaunchOperations,
  recordCountForProcurementReadiness,
  recordCountForRenewalEvidence,
  recordCountForTrustEvidence
} from "./enterpriseEvidenceRecordCounts";
import { recordCountForReport } from "./enterpriseUsageReports";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import { validateCreateEnterpriseReportExportInput } from "./enterpriseReportValidation";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

export interface EnterpriseReportExportActor {
  id: string;
  tenantId: string;
  name: string;
}

export interface EnterpriseReportExportDependencies {
  buildUsageReport: (
    snapshot: EnterpriseSnapshot,
    auditLog: AuditLogEntry[],
    input: CreateEnterpriseReportExportInput,
    computePlanUsage: (snapshot: EnterpriseSnapshot) => PlanUsageSnapshot
  ) => EnterpriseUsageReport;
  computePlanUsage: (snapshot: EnterpriseSnapshot) => PlanUsageSnapshot;
  buildRenewalEvidencePacket: (
    snapshot: EnterpriseSnapshot,
    auditLog: AuditLogEntry[],
    input: CreateEnterpriseReportExportInput,
    buildRiskRegister: (snapshot: EnterpriseSnapshot) => EnterpriseRiskRegister
  ) => EnterpriseRenewalEvidencePacket;
  buildLaunchEvidencePacket: (
    snapshot: EnterpriseSnapshot,
    auditLog: AuditLogEntry[]
  ) => LaunchEvidencePacket;
  buildTrustEvidencePacket: (
    snapshot: EnterpriseSnapshot,
    auditLog: AuditLogEntry[]
  ) => EnterpriseTrustEvidencePacket;
  buildProcurementReadinessPacket: (
    snapshot: EnterpriseSnapshot,
    auditLog: AuditLogEntry[]
  ) => EnterpriseProcurementReadinessPacket;
  buildRiskRegister: (snapshot: EnterpriseSnapshot) => EnterpriseRiskRegister;
  buildRiskRemediationPlanFromAudit: (
    snapshot: EnterpriseSnapshot,
    riskRegister: EnterpriseRiskRegister,
    auditLog: AuditLogEntry[]
  ) => { actions: unknown[] } | undefined;
  now?: () => string;
  idSeed?: () => string;
}

export interface EnterpriseReportExportWorkflowDependencies<
  Actor extends EnterpriseReportExportActor
> extends EnterpriseReportExportDependencies {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
  persistEnterpriseReportExportToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}

export interface EnterpriseReportExportArtifacts {
  reportExport: EnterpriseReportExport;
  usageReport?: EnterpriseUsageReport;
  renewalEvidence?: EnterpriseRenewalEvidencePacket;
  launchEvidence?: LaunchEvidencePacket;
  trustEvidence?: EnterpriseTrustEvidencePacket;
  procurementReadiness?: EnterpriseProcurementReadinessPacket;
}

function isEvidenceReport(input: CreateEnterpriseReportExportInput): boolean {
  return [
    "renewal_evidence",
    "access_review_evidence",
    "launch_evidence",
    "trust_evidence",
    "procurement_readiness",
    "enterprise_evidence_bundle"
  ].includes(input.reportType);
}

export function buildEnterpriseReportExportArtifacts(
  snapshot: EnterpriseSnapshot,
  auditLog: AuditLogEntry[],
  input: CreateEnterpriseReportExportInput,
  actor: EnterpriseReportExportActor,
  dependencies: EnterpriseReportExportDependencies
): EnterpriseReportExportArtifacts {
  const usageReport = isEvidenceReport(input)
    ? undefined
    : dependencies.buildUsageReport(
        snapshot,
        auditLog,
        input,
        dependencies.computePlanUsage
      );
  const renewalEvidence =
    input.reportType === "renewal_evidence" || input.reportType === "enterprise_evidence_bundle"
      ? dependencies.buildRenewalEvidencePacket(
          snapshot,
          auditLog,
          input,
          dependencies.buildRiskRegister
        )
      : undefined;
  const launchEvidence =
    input.reportType === "launch_evidence" || input.reportType === "enterprise_evidence_bundle"
      ? dependencies.buildLaunchEvidencePacket(snapshot, auditLog)
      : undefined;
  const trustEvidence =
    input.reportType === "trust_evidence" || input.reportType === "enterprise_evidence_bundle"
      ? dependencies.buildTrustEvidencePacket(snapshot, auditLog)
      : undefined;
  const procurementReadiness =
    input.reportType === "procurement_readiness" || input.reportType === "enterprise_evidence_bundle"
      ? dependencies.buildProcurementReadinessPacket(snapshot, auditLog)
      : undefined;
  const enterpriseEvidenceBundle =
    input.reportType === "enterprise_evidence_bundle" &&
    renewalEvidence &&
    launchEvidence &&
    trustEvidence &&
    procurementReadiness
      ? {
          launchEvidence,
          procurementReadiness,
          renewalEvidence,
          trustEvidence
        }
      : undefined;
  const riskRegister = renewalEvidence?.riskRegister ?? dependencies.buildRiskRegister(snapshot);
  const riskRemediationPlan =
    renewalEvidence?.riskRemediationPlan ??
    dependencies.buildRiskRemediationPlanFromAudit(snapshot, riskRegister, auditLog);
  const periodStart = renewalEvidence?.periodStart ?? usageReport?.periodStart ?? input.periodStart;
  const periodEnd = renewalEvidence?.periodEnd ?? usageReport?.periodEnd ?? input.periodEnd;
  const now = dependencies.now?.() ?? new Date().toISOString();
  const idSeed = dependencies.idSeed?.() ?? `${Date.now()}_${randomUUID().slice(0, 8)}`;
  const reportExport: EnterpriseReportExport = {
    id: `report_${idSeed}`,
    tenantId: actor.tenantId,
    reportType: input.reportType,
    format: input.format,
    status: "completed",
    requestedById: actor.id,
    requestedByName: actor.name,
    periodStart: periodStart ?? now,
    periodEnd: periodEnd ?? now,
    recordCount: reportExportRecordCount({
      enterpriseEvidenceBundle,
      input,
      launchEvidence,
      procurementReadiness,
      renewalEvidence,
      snapshot,
      trustEvidence,
      usageReport
    }),
    riskCount: riskRegister.total,
    criticalRiskCount: riskRegister.critical,
    remediationActionCount: riskRemediationPlan?.actions.length ?? 0,
    downloadUrl: `digentra://reports/${actor.tenantId}/${Date.now()}.${input.format}`,
    createdAt: now,
    completedAt: now
  };

  return {
    launchEvidence,
    procurementReadiness,
    renewalEvidence,
    reportExport,
    trustEvidence,
    usageReport
  };
}

interface ReportExportRecordCountInput {
  enterpriseEvidenceBundle?: {
    launchEvidence: LaunchEvidencePacket;
    procurementReadiness: EnterpriseProcurementReadinessPacket;
    renewalEvidence: EnterpriseRenewalEvidencePacket;
    trustEvidence: EnterpriseTrustEvidencePacket;
  };
  input: CreateEnterpriseReportExportInput;
  launchEvidence?: LaunchEvidencePacket;
  procurementReadiness?: EnterpriseProcurementReadinessPacket;
  renewalEvidence?: EnterpriseRenewalEvidencePacket;
  snapshot: EnterpriseSnapshot;
  trustEvidence?: EnterpriseTrustEvidencePacket;
  usageReport?: EnterpriseUsageReport;
}

function reportExportRecordCount(input: ReportExportRecordCountInput): number {
  if (input.trustEvidence) {
    return input.input.reportType === "enterprise_evidence_bundle" && input.enterpriseEvidenceBundle
      ? recordCountForEnterpriseEvidenceBundle(input.enterpriseEvidenceBundle)
      : recordCountForTrustEvidence(input.trustEvidence);
  }

  if (input.procurementReadiness) {
    return recordCountForProcurementReadiness(input.procurementReadiness);
  }

  if (input.launchEvidence) {
    return recordCountForLaunchEvidence(input.launchEvidence);
  }

  if (input.renewalEvidence) {
    return recordCountForRenewalEvidence(input.renewalEvidence);
  }

  if (input.input.reportType === "launch_operations") {
    return recordCountForLaunchOperations(input.snapshot);
  }

  if (input.input.reportType === "access_review_evidence") {
    const deviceRevocationQueueLength = buildEnterpriseDeviceRevocationQueue(
      input.snapshot.sessions
    ).length;

    return recordCountForAccessReviewEvidence(
      input.snapshot,
      deviceRevocationQueueLength
    );
  }

  return recordCountForReport(input.usageReport as EnterpriseUsageReport);
}

export function applyEnterpriseReportExportSnapshotPatch(
  snapshot: EnterpriseSnapshot,
  reportExport: EnterpriseReportExport
): EnterpriseSnapshot {
  return {
    ...snapshot,
    reportExports: [reportExport, ...snapshot.reportExports]
  };
}

export function reportExportCompletedAuditMetadata(
  reportExport: EnterpriseReportExport
): Record<string, number | string> {
  return {
    criticalRiskCount: reportExport.criticalRiskCount ?? 0,
    format: reportExport.format,
    recordCount: reportExport.recordCount,
    remediationActionCount: reportExport.remediationActionCount ?? 0,
    reportType: reportExport.reportType,
    riskCount: reportExport.riskCount ?? 0
  };
}

export function reportExportRequestedAuditMetadata(
  reportExport: EnterpriseReportExport
): Record<string, string> {
  return {
    format: reportExport.format,
    periodEnd: reportExport.periodEnd,
    periodStart: reportExport.periodStart,
    reportType: reportExport.reportType
  };
}

function shouldUsePostgresAuthoritativeReportExport(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertEnterpriseReportExportAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  persistEnterpriseReportExportToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeReportExport()) {
    return false;
  }

  if (!input.baseSnapshot || !input.persistEnterpriseReportExportToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative enterprise report export requires a PostgreSQL-backed base snapshot and persistence dependency."
    );
  }

  return true;
}

function buildEnterpriseReportExportSnapshotMutation<
  Actor extends EnterpriseReportExportActor
>(input: {
  actor: Actor;
  auditLog: AuditLogEntry[];
  dependencies: EnterpriseReportExportWorkflowDependencies<Actor>;
  request: CreateEnterpriseReportExportInput;
  snapshot: EnterpriseSnapshot;
}): { auditLog: AuditLogEntry[]; snapshot: EnterpriseSnapshot } {
  input.dependencies.assertTenantScoped(input.actor, input.snapshot.tenant.id);
  const { reportExport } = buildEnterpriseReportExportArtifacts(
    input.snapshot,
    input.auditLog,
    input.request,
    input.actor,
    input.dependencies
  );

  return {
    snapshot: applyEnterpriseReportExportSnapshotPatch(input.snapshot, reportExport),
    auditLog: [
      input.dependencies.createAuditLogEntry(
        input.actor,
        "report.export.completed",
        "report_export",
        reportExport.id,
        reportExportCompletedAuditMetadata(reportExport)
      ),
      input.dependencies.createAuditLogEntry(
        input.actor,
        "report.export.requested",
        "report_export",
        reportExport.id,
        reportExportRequestedAuditMetadata(reportExport)
      )
    ]
  };
}

export async function runEnterpriseReportExportWorkflow<
  Actor extends EnterpriseReportExportActor
>(input: {
  actor: Actor;
  baseAuditLog?: AuditLogEntry[];
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: EnterpriseReportExportWorkflowDependencies<Actor>;
  request: CreateEnterpriseReportExportInput;
}): Promise<EnterpriseSnapshot> {
  const request = validateCreateEnterpriseReportExportInput(input.request);

  if (input.baseSnapshot) {
    input.dependencies.assertTenantScoped(input.actor, input.baseSnapshot.tenant.id);
  }

  const usePostgresAuthoritativePersistence = assertEnterpriseReportExportAuthority({
    baseSnapshot: input.baseSnapshot,
    persistEnterpriseReportExportToPostgres:
      input.dependencies.persistEnterpriseReportExportToPostgres
  });

  if (usePostgresAuthoritativePersistence) {
    const mutation = buildEnterpriseReportExportSnapshotMutation({
      actor: input.actor,
      auditLog: input.baseAuditLog ?? [],
      dependencies: input.dependencies,
      request,
      snapshot: input.baseSnapshot!
    });
    const persistedSnapshot =
      await input.dependencies.persistEnterpriseReportExportToPostgres!({
        auditLog: mutation.auditLog,
        snapshot: mutation.snapshot
      });
    input.dependencies.assertTenantScoped(input.actor, persistedSnapshot.tenant.id);
    return persistedSnapshot;
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot ?? stateToUpdate.snapshot;
    const mutation = buildEnterpriseReportExportSnapshotMutation({
      actor: input.actor,
      auditLog: stateToUpdate.auditLog,
      dependencies: input.dependencies,
      request,
      snapshot: liveSnapshot
    });

    return {
      ...stateToUpdate,
      snapshot: mutation.snapshot,
      auditLog: [
        ...mutation.auditLog,
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}
