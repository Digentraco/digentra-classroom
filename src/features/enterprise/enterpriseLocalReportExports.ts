import {
  AuditLogEntry,
  CreateEnterpriseReportExportInput,
  CreateRiskRemediationPlanResult,
  EnterpriseProcurementReadinessPacket,
  EnterpriseRenewalEvidencePacket,
  EnterpriseReportExport,
  EnterpriseRiskRegister,
  EnterpriseSnapshot,
  EnterpriseTrustEvidencePacket,
  EnterpriseUsageReport,
  LaunchEvidencePacket
} from "./types";
import { buildEnterpriseDeviceRevocationQueue } from "./enterpriseSessionSecurityPolicy";

export interface LocalReportExportBuilders {
  buildUsageReport: (input: CreateEnterpriseReportExportInput) => EnterpriseUsageReport;
  buildRenewalEvidencePacket: (
    input: CreateEnterpriseReportExportInput
  ) => EnterpriseRenewalEvidencePacket;
  buildLaunchEvidencePacket: () => LaunchEvidencePacket;
  buildTrustEvidencePacket: () => EnterpriseTrustEvidencePacket;
  buildProcurementReadinessPacket: () => EnterpriseProcurementReadinessPacket;
  buildRiskRegister: () => EnterpriseRiskRegister;
  buildRiskRemediationPlanFromAudit: (
    register: EnterpriseRiskRegister
  ) => CreateRiskRemediationPlanResult["plan"] | undefined;
}

export interface RunLocalReportExportInput {
  input: CreateEnterpriseReportExportInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  builders: LocalReportExportBuilders;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalReportExportResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  reportExport: EnterpriseReportExport;
}

function isEvidenceReport(input: CreateEnterpriseReportExportInput): boolean {
  return (
    input.reportType === "renewal_evidence" ||
    input.reportType === "access_review_evidence" ||
    input.reportType === "launch_evidence" ||
    input.reportType === "trust_evidence" ||
    input.reportType === "procurement_readiness" ||
    input.reportType === "enterprise_evidence_bundle"
  );
}

function countTrustEvidenceRecords(trustEvidence: EnterpriseTrustEvidencePacket): number {
  return (
    trustEvidence.executiveSummary.length +
    trustEvidence.controls.length +
    trustEvidence.recommendedActions.length +
    trustEvidence.sections.reduce(
      (total, section) => total + 1 + section.evidence.length + (section.risks?.length ?? 0),
      0
    ) +
    trustEvidence.auditIntegrity.totalEntries
  );
}

function countProcurementReadinessRecords(
  procurementReadiness: EnterpriseProcurementReadinessPacket
): number {
  return (
    procurementReadiness.buyerSummary.length +
    procurementReadiness.evidenceItems.reduce(
      (total, item) => total + 1 + item.evidence.length + (item.action ? 1 : 0),
      0
    ) +
    procurementReadiness.requiredActions.length +
    procurementReadiness.legalPrivacy.documents.length +
    procurementReadiness.accessibility.artifacts.length +
    procurementReadiness.supportSla.cases.length +
    procurementReadiness.serviceHealth.checks.length +
    procurementReadiness.continuity.backups.length +
    procurementReadiness.continuity.restoreDrills.length +
    procurementReadiness.auditIntegrity.totalEntries
  );
}

function countLaunchEvidenceRecords(launchEvidence: LaunchEvidencePacket): number {
  return (
    launchEvidence.evidenceItems.length +
    launchEvidence.auditTrail.length +
    launchEvidence.recommendedActions.length +
    launchEvidence.approvalGate.requirements.length +
    launchEvidence.policyRemediationEvidence.items.length +
    launchEvidence.customerSuccessHandoff.recommendedActions.length
  );
}

function countRenewalEvidenceRecords(renewalEvidence: EnterpriseRenewalEvidencePacket): number {
  return (
    renewalEvidence.executiveSummary.length +
    renewalEvidence.proofPoints.length +
    renewalEvidence.risks.length +
    renewalEvidence.requiredActions.length +
    renewalEvidence.sections.reduce((total, section) => total + section.items.length, 0) +
    renewalEvidence.riskRegister.items.length +
    renewalEvidence.policyRemediationEvidence.items.length +
    (renewalEvidence.riskRemediationPlan?.actions.length ?? 0)
  );
}

function countLaunchOperationsRecords(snapshot: EnterpriseSnapshot): number {
  return (
    1 +
    snapshot.launchSlaDigests.length +
    snapshot.launchWorkOrders.reduce(
      (total, workOrder) =>
        total +
        1 +
        (workOrder.assignmentHistory?.length ?? 0) +
        (workOrder.escalationHistory?.length ?? 0) +
        (workOrder.slaEvents?.length ?? 0),
      0
    )
  );
}

function countAccessReviewEvidenceRecords(snapshot: EnterpriseSnapshot): number {
  return (
    1 +
    snapshot.accessReviews.reduce((total, review) => total + 1 + review.findings.length, 0) +
    buildEnterpriseDeviceRevocationQueue(snapshot.sessions).length +
    snapshot.reportExports.filter((reportExport) =>
      ["access_review_evidence", "trust_evidence", "renewal_evidence", "enterprise_evidence_bundle"].includes(
        reportExport.reportType
      )
    ).length
  );
}

function countUsageReportRecords(report: EnterpriseUsageReport | undefined): number {
  return (
    (report?.summary.auditEvents ?? 0) +
    (report?.resourceMix.length ?? 0) +
    (report?.actionActivity.length ?? 0) +
    (report?.roleActivity.length ?? 0) +
    (report?.capacity.organizationUsage.length ?? 0)
  );
}

function countEnterpriseEvidenceBundleRecords(input: {
  renewalEvidence: EnterpriseRenewalEvidencePacket;
  launchEvidence: LaunchEvidencePacket;
  trustEvidence: EnterpriseTrustEvidencePacket;
  procurementReadiness: EnterpriseProcurementReadinessPacket;
}): number {
  return (
    1 +
    input.trustEvidence.executiveSummary.length +
    input.trustEvidence.controls.length +
    input.trustEvidence.recommendedActions.length +
    input.trustEvidence.auditIntegrity.totalEntries +
    input.procurementReadiness.buyerSummary.length +
    input.procurementReadiness.evidenceItems.length +
    input.procurementReadiness.requiredActions.length +
    input.launchEvidence.evidenceItems.length +
    input.launchEvidence.auditTrail.length +
    input.launchEvidence.recommendedActions.length +
    input.renewalEvidence.executiveSummary.length +
    input.renewalEvidence.proofPoints.length +
    input.renewalEvidence.risks.length +
    input.renewalEvidence.requiredActions.length +
    input.renewalEvidence.riskRegister.items.length
  );
}

export function runLocalReportExport({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  builders,
  createAuditLogEntry
}: RunLocalReportExportInput): RunLocalReportExportResult {
  const report = isEvidenceReport(input) ? undefined : builders.buildUsageReport(input);
  const renewalEvidence =
    input.reportType === "renewal_evidence" || input.reportType === "enterprise_evidence_bundle"
      ? builders.buildRenewalEvidencePacket(input)
      : undefined;
  const launchEvidence =
    input.reportType === "launch_evidence" || input.reportType === "enterprise_evidence_bundle"
      ? builders.buildLaunchEvidencePacket()
      : undefined;
  const trustEvidence =
    input.reportType === "trust_evidence" || input.reportType === "enterprise_evidence_bundle"
      ? builders.buildTrustEvidencePacket()
      : undefined;
  const procurementReadiness =
    input.reportType === "procurement_readiness" || input.reportType === "enterprise_evidence_bundle"
      ? builders.buildProcurementReadinessPacket()
      : undefined;
  const enterpriseEvidenceBundleRecordCount =
    input.reportType === "enterprise_evidence_bundle" &&
    renewalEvidence &&
    launchEvidence &&
    trustEvidence &&
    procurementReadiness
      ? countEnterpriseEvidenceBundleRecords({
          renewalEvidence,
          launchEvidence,
          trustEvidence,
          procurementReadiness
        })
      : undefined;
  const riskRegister = renewalEvidence?.riskRegister ?? builders.buildRiskRegister();
  const riskRemediationPlan =
    renewalEvidence?.riskRemediationPlan ?? builders.buildRiskRemediationPlanFromAudit(riskRegister);
  const reportExport: EnterpriseReportExport = {
    id: `local_report_${Date.now()}`,
    tenantId: snapshot.tenant.id,
    reportType: input.reportType,
    format: input.format,
    status: "completed",
    requestedById: snapshot.user.id,
    requestedByName: snapshot.user.name,
    periodStart: renewalEvidence?.periodStart ?? report?.periodStart ?? input.periodStart ?? now,
    periodEnd: renewalEvidence?.periodEnd ?? report?.periodEnd ?? input.periodEnd ?? now,
    recordCount:
      enterpriseEvidenceBundleRecordCount ??
      (trustEvidence
        ? countTrustEvidenceRecords(trustEvidence)
        : procurementReadiness
          ? countProcurementReadinessRecords(procurementReadiness)
          : launchEvidence
            ? countLaunchEvidenceRecords(launchEvidence)
            : renewalEvidence
              ? countRenewalEvidenceRecords(renewalEvidence)
              : input.reportType === "launch_operations"
                ? countLaunchOperationsRecords(snapshot)
                : input.reportType === "access_review_evidence"
                  ? countAccessReviewEvidenceRecords(snapshot)
                : countUsageReportRecords(report)),
    riskCount: riskRegister.total,
    criticalRiskCount: riskRegister.critical,
    remediationActionCount: riskRemediationPlan?.actions.length ?? 0,
    downloadUrl: `digentra://reports/local_${Date.now()}.${input.format}`,
    createdAt: now,
    completedAt: now
  };

  return {
    snapshot: {
      ...snapshot,
      reportExports: [reportExport, ...snapshot.reportExports]
    },
    auditLog: [
      createAuditLogEntry("report.export.completed", "report_export", reportExport.id),
      createAuditLogEntry("report.export.requested", "report_export", reportExport.id),
      ...auditLog
    ],
    reportExport
  };
}
