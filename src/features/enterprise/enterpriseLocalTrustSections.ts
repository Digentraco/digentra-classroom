import { localEnterpriseIncidentSlaStatus } from "./enterpriseLocalSnapshotDefaults";
import type {
  EnterpriseAccessibilitySummary,
  EnterpriseContinuitySummary,
  EnterpriseLegalPrivacySummary,
  EnterpriseServiceHealthSummary,
  EnterpriseSnapshot,
  EnterpriseSupportSlaSummary,
  EnterpriseTrustEvidencePacket,
  PolicyRemediationEvidence
} from "./types";

export interface LocalTrustEvidenceSectionsInput {
  snapshot: EnterpriseSnapshot;
  controls: EnterpriseTrustEvidencePacket["controls"];
  policyRemediationEvidence: PolicyRemediationEvidence;
  serviceHealthSummary: EnterpriseServiceHealthSummary;
  continuitySummary: EnterpriseContinuitySummary;
  legalPrivacySummary: EnterpriseLegalPrivacySummary;
  supportSlaSummary: EnterpriseSupportSlaSummary;
  accessibilitySummary: EnterpriseAccessibilitySummary;
}

export function buildLocalTrustEvidenceSections(
  input: LocalTrustEvidenceSectionsInput
): EnterpriseTrustEvidencePacket["sections"] {
  const {
    snapshot,
    controls,
    policyRemediationEvidence,
    serviceHealthSummary,
    continuitySummary,
    legalPrivacySummary,
    supportSlaSummary,
    accessibilitySummary
  } = input;
  const enabledClaimMappings = snapshot.ssoClaimMappings.filter(
    (mapping) => mapping.status === "enabled"
  ).length;
  const openImportIssues = snapshot.rosterImportIssueQueue.filter(
    (issue) => issue.status !== "resolved"
  ).length;
  const openDataSubjectRequests = snapshot.dataSubjectRequests.filter(
    (request) => request.status === "open" || request.status === "in_review"
  ).length;
  const activeSessions = snapshot.sessions.filter((session) => session.status === "active").length;
  const deprovisionedTeachers = snapshot.teachers.filter(
    (teacher) => teacher.status === "deprovisioned"
  ).length;
  const completedAccessReviews = snapshot.accessReviews.filter(
    (review) => review.status === "completed"
  );
  const activeIncidents = snapshot.enterpriseIncidents.filter(
    (incident) => incident.status !== "resolved"
  );
  const sev1Incidents = activeIncidents.filter((incident) => incident.severity === "sev1").length;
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
  const latestRetentionRun = snapshot.retentionRuns[0];
  const aiNeedsReview = snapshot.aiSafetyEvaluations.filter(
    (evaluation) => evaluation.status === "needs_review"
  ).length;
  const aiBlocked = snapshot.aiSafetyEvaluations.filter(
    (evaluation) => evaluation.status === "blocked"
  ).length;
  const launchBlockers = snapshot.launchReadiness.checks.filter(
    (check) => check.blocking && check.status === "blocked"
  );
  const enabledPolicyRules = snapshot.compliancePolicies.filter(
    (policy) => policy.status === "enabled"
  ).length;
  const identitySummary = [
    `${enabledClaimMappings} SSO mapping(s)`,
    `${snapshot.idpDirectorySyncJobs.length} IdP sync job(s)`,
    `${snapshot.idpDirectorySyncRuns.length} IdP sync run(s)`,
    `${completedAccessReviews.length} completed access review(s).`
  ].join(", ");
  const governanceSummary = [
    `${enabledPolicyRules} policy rule(s)`,
    `${policyRemediationEvidence.openViolations} open violation(s)`,
    `${openImportIssues} roster issue(s).`
  ].join(", ");
  const operationsSummary = [
    `${activeIncidents.length} active incident(s)`,
    `${openLaunchWorkOrders.length} open work order(s)`,
    `${serviceHealthSummary.operational}/${serviceHealthSummary.servicesTotal} service(s) operational`,
    `continuity ${continuitySummary.status}`,
    `support ${supportSlaSummary.status}.`
  ].join(", ");
  const restoreDrillEvidence =
    `${continuitySummary.completedBackups} completed backup(s), latest restore drill ` +
    `${continuitySummary.latestRestoreDrillStatus ?? "missing"}`;
  const dataPrivacySummary = [
    `${snapshot.securityPolicy.dataRetentionDays} day retention`,
    `${snapshot.retentionRuns.length} retention run(s)`,
    `${openDataSubjectRequests} open request(s)`,
    `legal privacy ${legalPrivacySummary.status}.`
  ].join(", ");
  const accessibilityEvidenceSummary =
    `${accessibilitySummary.ready}/${accessibilitySummary.artifactsTotal} accessibility artifact(s) ` +
    "ready for WCAG, keyboard, screen reader, PDF, and print evidence.";
  const classroomDeliveryStatus =
    aiBlocked > 0 || launchBlockers.length > 0
      ? "blocked"
      : aiNeedsReview
        ? "needs_attention"
        : "ready";
  const launchReadinessEvidence =
    `${snapshot.launchReadiness.completedRequiredSteps}/${snapshot.launchReadiness.requiredSteps} ` +
    "launch readiness step(s) complete";

  return [
    {
      heading: "Identity and Access",
      status:
        controls.some((control) => control.category === "identity" && control.status === "blocked")
          ? "blocked"
          : controls.some(
                (control) => control.category === "identity" && control.status === "needs_attention"
              )
            ? "needs_attention"
            : "ready",
      summary: identitySummary,
      evidence: [
        `${snapshot.sso.provider} status ${snapshot.sso.status}`,
        `${activeSessions} active session(s)`,
        `${deprovisionedTeachers} deprovisioned teacher seat(s)`
      ],
      risks: controls
        .filter((control) => control.category === "identity" && control.action)
        .map((control) => control.action as string)
    },
    {
      heading: "Governance and Policy",
      status:
        policyRemediationEvidence.criticalOpenViolations > 0
          ? "blocked"
          : policyRemediationEvidence.openViolations > 0 || openImportIssues > 0
            ? "needs_attention"
            : "ready",
      summary: governanceSummary,
      evidence: [
        `${policyRemediationEvidence.completedWorkOrders} completed remediation work order(s)`,
        `${snapshot.rosterSyncRuns.length} roster sync run(s)`,
        `${snapshot.reportExports.length} report export(s)`
      ]
    },
    {
      heading: "Operations and Incident Response",
      status:
        sev1Incidents > 0 ||
        breachedIncidentSlas > 0 ||
        breachedLaunchWorkOrders > 0 ||
        serviceHealthSummary.down > 0 ||
        continuitySummary.status === "blocked" ||
        supportSlaSummary.status === "blocked"
          ? "blocked"
        : activeIncidents.length ||
              openLaunchWorkOrders.length ||
              serviceHealthSummary.degraded > 0 ||
              continuitySummary.status === "needs_attention" ||
              supportSlaSummary.status === "needs_attention"
            ? "needs_attention"
            : "ready",
      summary: operationsSummary,
      evidence: [
        `${postmortemRequired} postmortem-required incident(s)`,
        `${breachedLaunchWorkOrders} breached launch work order(s)`,
        `${serviceHealthSummary.degraded} degraded service(s), ${serviceHealthSummary.down} down service(s)`,
        restoreDrillEvidence,
        `${supportSlaSummary.active} active support case(s), ${supportSlaSummary.breached} breached support SLA(s)`,
        snapshot.enterpriseIncidents[0]
          ? `Latest incident ${snapshot.enterpriseIncidents[0].title}`
          : "No enterprise incident has been logged."
      ]
    },
    {
      heading: "Data and Privacy",
      status:
        legalPrivacySummary.status === "blocked"
          ? "blocked"
          : openDataSubjectRequests > 0 || legalPrivacySummary.status === "needs_attention"
            ? "needs_attention"
            : "ready",
      summary: dataPrivacySummary,
      evidence: [
        snapshot.securityPolicy.legalHoldEnabled ? "Legal hold enabled" : "Legal hold disabled",
        latestRetentionRun ? `Latest retention run ${latestRetentionRun.status}` : "No retention run yet",
        `${snapshot.dataExports.length} data export ledger item(s)`,
        `${legalPrivacySummary.accepted}/${legalPrivacySummary.documentsTotal} legal document(s) accepted`
      ]
    },
    {
      heading: "Accessibility and Inclusion",
      status: accessibilitySummary.status === "ready" ? "ready" : accessibilitySummary.status,
      summary: accessibilityEvidenceSummary,
      evidence: [
        `${accessibilitySummary.needsReview} accessibility artifact(s) need review`,
        `${accessibilitySummary.blocked} accessibility blocker(s)`,
        accessibilitySummary.latestReviewAt
          ? `Latest accessibility review ${accessibilitySummary.latestReviewAt}`
          : "No accessibility review evidence"
      ]
    },
    {
      heading: "Classroom Delivery Safety",
      status: classroomDeliveryStatus,
      summary:
        `${snapshot.aiSafetyEvaluations.length} AI safety evaluation(s), ` +
        `${snapshot.launchReadiness.blockers} launch blocker(s).`,
      evidence: [
        `${aiNeedsReview} AI safety item(s) need review`,
        `${aiBlocked} AI safety item(s) blocked`,
        launchReadinessEvidence
      ]
    }
  ];
}
