import type {
  AuditIntegrityReport,
  EnterpriseAccessibilityReadinessStatus,
  EnterpriseAccessibilitySummary,
  EnterpriseContinuityStatus,
  EnterpriseContinuitySummary,
  EnterpriseLegalPrivacyStatus,
  EnterpriseLegalPrivacySummary,
  EnterpriseServiceHealthSummary,
  EnterpriseSnapshot,
  EnterpriseSupportSlaReadinessStatus,
  EnterpriseSupportSlaSummary,
  EnterpriseTrustEvidencePacket,
  PolicyRemediationEvidence
} from "./types";
import { buildLocalTrustEvidenceControls } from "./enterpriseLocalTrustControls";
import { buildLocalTrustEvidenceSections } from "./enterpriseLocalTrustSections";
import { localEnterpriseIncidentSlaStatus } from "./enterpriseLocalSnapshotDefaults";

type TrustPenaltyStatus =
  | EnterpriseAccessibilityReadinessStatus
  | EnterpriseContinuityStatus
  | EnterpriseLegalPrivacyStatus
  | EnterpriseSupportSlaReadinessStatus;

export interface LocalTrustEvidenceScoreInput {
  controls: EnterpriseTrustEvidencePacket["controls"];
  openPolicyViolations: number;
  openRosterImportIssues: number;
  degradedServices: number;
  downServices: number;
  continuityStatus: EnterpriseContinuityStatus;
  legalPrivacyStatus: EnterpriseLegalPrivacyStatus;
  supportSlaStatus: EnterpriseSupportSlaReadinessStatus;
  accessibilityStatus: EnterpriseAccessibilityReadinessStatus;
}

export interface LocalTrustEvidencePacketInput {
  snapshot: EnterpriseSnapshot;
  auditIntegrity: AuditIntegrityReport;
  policyRemediationEvidence: PolicyRemediationEvidence;
  serviceHealthSummary: EnterpriseServiceHealthSummary;
  continuitySummary: EnterpriseContinuitySummary;
  legalPrivacySummary: EnterpriseLegalPrivacySummary;
  supportSlaSummary: EnterpriseSupportSlaSummary;
  accessibilitySummary: EnterpriseAccessibilitySummary;
}

export function localTrustStatusFromControls(
  controls: EnterpriseTrustEvidencePacket["controls"]
): EnterpriseTrustEvidencePacket["status"] {
  if (controls.some((control) => control.status === "blocked")) {
    return "blocked";
  }

  return controls.some((control) => control.status === "needs_attention")
    ? "needs_attention"
    : "ready";
}

export function localTrustReadinessPenalty(
  status: TrustPenaltyStatus,
  blockedPenalty: number,
  attentionPenalty: number
): number {
  if (status === "blocked") {
    return blockedPenalty;
  }

  return status === "needs_attention" ? attentionPenalty : 0;
}

export function buildLocalTrustEvidenceScore(input: LocalTrustEvidenceScoreInput): number {
  const blockedControls = input.controls.filter((control) => control.status === "blocked");
  const attentionControls = input.controls.filter((control) => control.status === "needs_attention");

  return Math.max(
    0,
    Math.min(
      100,
      100 -
        blockedControls.length * 14 -
        attentionControls.length * 6 -
        Math.min(input.openPolicyViolations * 2, 10) -
        Math.min(input.openRosterImportIssues * 2, 8) -
        input.downServices * 10 -
        input.degradedServices * 4 -
        localTrustReadinessPenalty(input.continuityStatus, 10, 4) -
        localTrustReadinessPenalty(input.legalPrivacyStatus, 10, 4) -
        localTrustReadinessPenalty(input.supportSlaStatus, 8, 3) -
        localTrustReadinessPenalty(input.accessibilityStatus, 8, 3)
    )
  );
}

export function buildLocalTrustEvidencePacket(
  input: LocalTrustEvidencePacketInput
): EnterpriseTrustEvidencePacket {
  const {
    snapshot,
    auditIntegrity,
    policyRemediationEvidence,
    serviceHealthSummary,
    continuitySummary,
    legalPrivacySummary,
    supportSlaSummary,
    accessibilitySummary
  } = input;
  const latestDirectorySync = snapshot.idpDirectorySyncRuns[0];
  const latestRetentionRun = snapshot.retentionRuns[0];
  const latestReportExport = snapshot.reportExports[0];
  const activeTeachers = snapshot.teachers.filter((teacher) => teacher.status === "active").length;
  const deprovisionedTeachers = snapshot.teachers.filter(
    (teacher) => teacher.status === "deprovisioned"
  ).length;
  const activeStudents = snapshot.students.filter((student) => student.status === "active").length;
  const enabledClaimMappings = snapshot.ssoClaimMappings.filter(
    (mapping) => mapping.status === "enabled"
  ).length;
  const openImportIssues = snapshot.rosterImportIssueQueue.filter(
    (issue) => issue.status !== "resolved"
  ).length;
  const openDataSubjectRequests = snapshot.dataSubjectRequests.filter(
    (request) => request.status === "open" || request.status === "in_review"
  ).length;
  const activeIncidents = snapshot.enterpriseIncidents.filter(
    (incident) => incident.status !== "resolved"
  );
  const sev1Incidents = activeIncidents.filter((incident) => incident.severity === "sev1").length;
  const sev2Incidents = activeIncidents.filter((incident) => incident.severity === "sev2").length;
  const breachedIncidentSlas = activeIncidents.filter(
    (incident) => (incident.slaStatus ?? localEnterpriseIncidentSlaStatus(incident)) === "breached"
  ).length;
  const postmortemRequired = activeIncidents.filter(
    (incident) => incident.status === "postmortem_required"
  ).length;
  const openLaunchWorkOrders = snapshot.launchWorkOrders.filter(
    (workOrder) => workOrder.status !== "completed"
  );
  const breachedLaunchWorkOrders = openLaunchWorkOrders.filter(
    (workOrder) => workOrder.slaStatus === "breached"
  ).length;
  const directoryEventsQueued = snapshot.idpDirectoryEventQueue.filter(
    (event) => event.status === "queued" || event.status === "processing"
  ).length;
  const directoryEventsRetrying = snapshot.idpDirectoryEventQueue.filter(
    (event) => event.status === "retrying"
  ).length;
  const directoryEventsDeadLetter = snapshot.idpDirectoryEventQueue.filter(
    (event) => event.status === "dead_letter"
  ).length;
  const controls = buildLocalTrustEvidenceControls({
    snapshot,
    auditIntegrity,
    policyRemediationEvidence,
    serviceHealthSummary,
    continuitySummary,
    legalPrivacySummary,
    supportSlaSummary,
    accessibilitySummary
  });

  const blockedControls = controls.filter((control) => control.status === "blocked");
  const attentionControls = controls.filter((control) => control.status === "needs_attention");
  const status = localTrustStatusFromControls(controls);
  const score = buildLocalTrustEvidenceScore({
    controls,
    openPolicyViolations: policyRemediationEvidence.openViolations,
    openRosterImportIssues: openImportIssues,
    degradedServices: serviceHealthSummary.degraded,
    downServices: serviceHealthSummary.down,
    continuityStatus: continuitySummary.status,
    legalPrivacyStatus: legalPrivacySummary.status,
    supportSlaStatus: supportSlaSummary.status,
    accessibilityStatus: accessibilitySummary.status
  });
  const recommendedActions = controls
    .map((control) => control.action)
    .filter((action): action is string => Boolean(action))
    .slice(0, 8);

  return {
    tenantId: snapshot.tenant.id,
    tenantName: snapshot.tenant.name,
    generatedAt: new Date().toISOString(),
    status,
    score,
    executiveSummary: [
      `${snapshot.tenant.name} trust posture is ${status.replace(/_/g, " ")} with a score of ${score}.`,
      `${controls.length - blockedControls.length - attentionControls.length}/${controls.length} ` +
        "enterprise control(s) are met.",
      `${auditIntegrity.sealedEntries}/${auditIntegrity.totalEntries} ` +
        "audit event(s) are sealed for governance evidence.",
      latestDirectorySync
        ? `Latest IdP sync ${latestDirectorySync.status}: ` +
          `${latestDirectorySync.summary.staffToCreate} create, ` +
          `${latestDirectorySync.summary.staffToDeprovision} deprovision.`
        : "No IdP directory sync evidence has been recorded yet."
    ],
    controls,
    sections: buildLocalTrustEvidenceSections({
      snapshot,
      controls,
      policyRemediationEvidence,
      serviceHealthSummary,
      continuitySummary,
      legalPrivacySummary,
      supportSlaSummary,
      accessibilitySummary
    }),
    recommendedActions,
    auditIntegrity,
    launchReadiness: snapshot.launchReadiness,
    identitySummary: {
      ssoStatus: snapshot.sso.status,
      ssoProvider: snapshot.sso.provider,
      enforcedForStaff: snapshot.sso.enforcedForStaff,
      enabledClaimMappings,
      directorySyncJobs: snapshot.idpDirectorySyncJobs.length,
      directorySyncRuns: snapshot.idpDirectorySyncRuns.length,
      directoryEventsQueued,
      directoryEventsRetrying,
      directoryEventsDeadLetter,
      webhookConfigured: snapshot.idpDirectorySyncJobs.some(
        (job) => job.webhookEnabled && job.webhookSecretConfigured
      ),
      latestDirectorySyncStatus: latestDirectorySync?.status,
      latestDirectorySyncAt: latestDirectorySync?.createdAt
    },
    rosterSummary: {
      activeTeachers,
      deprovisionedTeachers,
      activeStudents,
      rosterSyncRuns: snapshot.rosterSyncRuns.length,
      openImportIssues
    },
    dataGovernanceSummary: {
      retentionDays: snapshot.securityPolicy.dataRetentionDays,
      legalHoldEnabled: snapshot.securityPolicy.legalHoldEnabled,
      retentionRuns: snapshot.retentionRuns.length,
      dataExports: snapshot.dataExports.length,
      openDataSubjectRequests,
      latestRetentionRunAt: latestRetentionRun?.completedAt ?? latestRetentionRun?.createdAt
    },
    policySummary: {
      enabledPolicies: snapshot.compliancePolicies.filter((policy) => policy.status === "enabled").length,
      openViolations: policyRemediationEvidence.openViolations,
      criticalOpenViolations: policyRemediationEvidence.criticalOpenViolations,
      activeWorkOrders: policyRemediationEvidence.activeWorkOrders,
      completedWorkOrders: policyRemediationEvidence.completedWorkOrders
    },
    accessibilitySummary: {
      status: accessibilitySummary.status,
      artifactsTotal: accessibilitySummary.artifactsTotal,
      ready: accessibilitySummary.ready,
      needsReview: accessibilitySummary.needsReview,
      blocked: accessibilitySummary.blocked,
      latestReviewAt: accessibilitySummary.latestReviewAt
    },
    operationsSummary: {
      activeIncidents: activeIncidents.length,
      sev1Incidents,
      sev2Incidents,
      breachedIncidentSlas,
      postmortemRequired,
      launchWorkOrdersOpen: openLaunchWorkOrders.length,
      launchWorkOrdersBreached: breachedLaunchWorkOrders,
      serviceHealthStatus: serviceHealthSummary.status,
      degradedServices: serviceHealthSummary.degraded,
      downServices: serviceHealthSummary.down,
      averageServiceUptimePercent: serviceHealthSummary.averageUptimePercent,
      continuityStatus: continuitySummary.status,
      failedBackups: continuitySummary.failedBackups,
      latestBackupAt: continuitySummary.latestBackupAt,
      latestRestoreDrillAt: continuitySummary.latestRestoreDrillAt,
      legalPrivacyStatus: legalPrivacySummary.status,
      legalDocumentsPending: legalPrivacySummary.pending + legalPrivacySummary.needsReview,
      legalDocumentsExpired: legalPrivacySummary.expired,
      supportSlaStatus: supportSlaSummary.status,
      supportCasesActive: supportSlaSummary.active,
      supportCasesDueSoon: supportSlaSummary.dueSoon,
      supportCasesBreached: supportSlaSummary.breached,
      latestIncidentAt: snapshot.enterpriseIncidents[0]?.createdAt,
      latestSupportCaseAt: supportSlaSummary.latestCaseAt
    },
    reportExportSummary: {
      total: snapshot.reportExports.length,
      latestExportAt: latestReportExport?.completedAt ?? latestReportExport?.createdAt
    }
  };
}
