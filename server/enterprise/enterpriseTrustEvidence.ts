import { buildAuditIntegrityReport } from "./auditIntegrity";
import { buildPolicyRemediationEvidence } from "./enterprisePolicyRemediationEvidence";
import {
  enterpriseStorageServiceAction,
  enterpriseStorageServiceEvidence
} from "./enterpriseServiceHealth";
import type {
  AuditLogEntry,
  EnterpriseAccessibilitySummary,
  EnterpriseContinuitySummary,
  EnterpriseIncident,
  EnterpriseLegalPrivacySummary,
  EnterpriseServiceHealthSummary,
  EnterpriseSnapshot,
  EnterpriseSupportSlaSummary,
  EnterpriseTrustEvidencePacket
} from "../../src/features/enterprise/types";

export interface EnterpriseTrustEvidenceDependencies {
  buildAccessibilitySummary: (snapshot: EnterpriseSnapshot) => EnterpriseAccessibilitySummary;
  buildContinuitySummary: (snapshot: EnterpriseSnapshot) => EnterpriseContinuitySummary;
  buildLegalPrivacySummary: (snapshot: EnterpriseSnapshot) => EnterpriseLegalPrivacySummary;
  buildServiceHealthSummary: (snapshot: EnterpriseSnapshot) => EnterpriseServiceHealthSummary;
  buildSupportSlaSummary: (snapshot: EnterpriseSnapshot) => EnterpriseSupportSlaSummary;
  getIncidentSlaStatus: (
    incident: Pick<EnterpriseIncident, "status" | "dueAt">
  ) => EnterpriseIncident["slaStatus"] | undefined;
}

export function trustStatusFromControls(
  controls: EnterpriseTrustEvidencePacket["controls"]
): EnterpriseTrustEvidencePacket["status"] {
  if (controls.some((control) => control.status === "blocked")) {
    return "blocked";
  }

  return controls.some((control) => control.status === "needs_attention")
    ? "needs_attention"
    : "ready";
}

export function buildEnterpriseTrustEvidencePacket(
  snapshot: EnterpriseSnapshot,
  auditLog: AuditLogEntry[],
  dependencies: EnterpriseTrustEvidenceDependencies
): EnterpriseTrustEvidencePacket {
  const auditIntegrity = buildAuditIntegrityReport(auditLog);
  const policyRemediationEvidence = buildPolicyRemediationEvidence(snapshot, auditLog);
  const serviceHealthSummary = dependencies.buildServiceHealthSummary(snapshot);
  const storageServiceEvidence = enterpriseStorageServiceEvidence(serviceHealthSummary);
  const storageServiceAction = enterpriseStorageServiceAction(serviceHealthSummary);
  const continuitySummary = dependencies.buildContinuitySummary(snapshot);
  const legalPrivacySummary = dependencies.buildLegalPrivacySummary(snapshot);
  const supportSlaSummary = dependencies.buildSupportSlaSummary(snapshot);
  const accessibilitySummary = dependencies.buildAccessibilitySummary(snapshot);
  const latestDirectoryJob = snapshot.idpDirectorySyncJobs[0];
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
  const activeSessions = snapshot.sessions.filter((session) => session.status === "active").length;
  const revokedSessions = snapshot.sessions.filter((session) => session.status === "revoked").length;
  const aiNeedsReview = snapshot.aiSafetyEvaluations.filter(
    (evaluation) => evaluation.status === "needs_review"
  ).length;
  const aiBlocked = snapshot.aiSafetyEvaluations.filter(
    (evaluation) => evaluation.status === "blocked"
  ).length;
  const launchBlockers = snapshot.launchReadiness.checks.filter(
    (check) => check.blocking && check.status === "blocked"
  );
  const completedAccessReviews = snapshot.accessReviews.filter(
    (review) => review.status === "completed"
  );
  const activeIncidents = snapshot.enterpriseIncidents.filter(
    (incident) => incident.status !== "resolved"
  );
  const sev1Incidents = activeIncidents.filter((incident) => incident.severity === "sev1").length;
  const sev2Incidents = activeIncidents.filter((incident) => incident.severity === "sev2").length;
  const breachedIncidentSlas = activeIncidents.filter(
    (incident) => (incident.slaStatus ?? dependencies.getIncidentSlaStatus(incident)) === "breached"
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

  const controls: EnterpriseTrustEvidencePacket["controls"] = [
    {
      id: "audit_integrity",
      label: "Tamper-evident audit chain",
      category: "security",
      status: auditIntegrity.valid ? "met" : "blocked",
      ownerRole: "owner",
      evidence: [
        `${auditIntegrity.sealedEntries}/${auditIntegrity.totalEntries} audit event(s) sealed`,
        auditIntegrity.latestHash ? `latest hash ${auditIntegrity.latestHash.slice(0, 16)}` : "no audit hash yet"
      ],
      action: auditIntegrity.valid ? undefined : auditIntegrity.firstInvalidReason ?? "Review audit integrity."
    },
    {
      id: "sso_claim_mapping",
      label: "SSO claim mapping",
      category: "identity",
      status:
        snapshot.sso.status === "connected" && enabledClaimMappings > 0
          ? "met"
          : snapshot.sso.status === "connected"
            ? "needs_attention"
            : "blocked",
      ownerRole: "school_admin",
      evidence: [
        `${snapshot.sso.provider} is ${snapshot.sso.status}`,
        `${enabledClaimMappings} enabled claim mapping(s)`,
        snapshot.sso.enforcedForStaff ? "staff SSO enforced" : "staff SSO not enforced"
      ],
      action:
        snapshot.sso.status === "connected" && enabledClaimMappings > 0
          ? undefined
          : "Connect SSO and enable claim mappings before district rollout."
    },
    {
      id: "idp_directory_sync",
      label: "IdP directory reconciliation",
      category: "identity",
      status:
        directoryEventsDeadLetter > 0
          ? "blocked"
          : latestDirectorySync?.status === "blocked"
          ? "blocked"
          : latestDirectorySync || latestDirectoryJob
            ? "met"
            : "needs_attention",
      ownerRole: "school_admin",
      evidence: latestDirectorySync
        ? [
            `${latestDirectorySync.providerName} ${latestDirectorySync.mode} run ${latestDirectorySync.status}`,
            `${latestDirectorySync.summary.staffToCreate} create, ${latestDirectorySync.summary.staffToUpdate} update, ${latestDirectorySync.summary.staffToDeprovision} deprovision`,
            `${latestDirectorySync.summary.sessionsToRevoke} session revoke candidate(s)`,
            `${directoryEventsRetrying} retrying, ${directoryEventsDeadLetter} dead-lettered event(s)`
          ]
        : [
            "No IdP directory sync run has been recorded.",
            `${directoryEventsQueued} queued, ${directoryEventsRetrying} retrying, ${directoryEventsDeadLetter} dead-lettered event(s)`
          ],
      action:
        directoryEventsDeadLetter > 0
          ? "Resolve dead-lettered IdP directory events before rollout expansion."
          :
        (latestDirectorySync && latestDirectorySync.status !== "blocked") || latestDirectoryJob
          ? undefined
          : "Run an IdP directory dry-run and apply clean reconciliation results."
    },
    {
      id: "roster_reconciliation",
      label: "Roster reconciliation",
      category: "governance",
      status: openImportIssues > 0 ? "needs_attention" : "met",
      ownerRole: "school_admin",
      evidence: [
        `${activeTeachers} active teacher(s)`,
        `${activeStudents} active student(s)`,
        `${snapshot.rosterSyncRuns.length} roster sync run(s)`,
        `${openImportIssues} open roster import issue(s)`
      ],
      action: openImportIssues ? "Resolve roster import issues before rollout expansion." : undefined
    },
    {
      id: "access_review",
      label: "Access review recertification",
      category: "security",
      status: completedAccessReviews.length ? "met" : "needs_attention",
      ownerRole: "owner",
      evidence: [
        `${completedAccessReviews.length} completed access review(s)`,
        `${activeSessions} active session(s)`,
        `${revokedSessions} revoked session(s)`
      ],
      action: completedAccessReviews.length ? undefined : "Complete an access review before renewal evidence export."
    },
    {
      id: "data_governance",
      label: "Data governance and retention",
      category: "data",
      status:
        snapshot.securityPolicy.dataRetentionDays > 0 && openDataSubjectRequests === 0
          ? "met"
          : "needs_attention",
      ownerRole: "school_admin",
      evidence: [
        `${snapshot.securityPolicy.dataRetentionDays} day retention policy`,
        `${snapshot.retentionRuns.length} retention run(s)`,
        `${snapshot.dataExports.length} data export(s)`,
        `${openDataSubjectRequests} open data subject request(s)`
      ],
      action: openDataSubjectRequests
        ? "Close open data subject requests and record the outcome."
        : undefined
    },
    {
      id: "legal_privacy_readiness",
      label: "Legal and privacy readiness",
      category: "data",
      status:
        legalPrivacySummary.status === "blocked"
          ? "blocked"
          : legalPrivacySummary.status === "needs_attention"
            ? "needs_attention"
            : "met",
      ownerRole: "owner",
      evidence: [
        `${legalPrivacySummary.accepted}/${legalPrivacySummary.documentsTotal} document(s) accepted`,
        `${legalPrivacySummary.pending} pending, ${legalPrivacySummary.expired} expired`,
        legalPrivacySummary.latestAcceptedAt
          ? `latest acceptance ${legalPrivacySummary.latestAcceptedAt}`
          : "no legal acceptance evidence"
      ],
      action:
        legalPrivacySummary.status === "ready"
          ? undefined
          : legalPrivacySummary.recommendedActions[0] ??
            "Complete legal/privacy evidence before district rollout."
    },
    {
      id: "policy_remediation",
      label: "Policy remediation evidence",
      category: "governance",
      status:
        policyRemediationEvidence.criticalOpenViolations > 0
          ? "blocked"
          : policyRemediationEvidence.openViolations > 0
            ? "needs_attention"
            : "met",
      ownerRole: "school_admin",
      evidence: [
        `${policyRemediationEvidence.openViolations} open policy violation(s)`,
        `${policyRemediationEvidence.criticalOpenViolations} critical open violation(s)`,
        `${policyRemediationEvidence.activeWorkOrders} active work order(s)`,
        `${policyRemediationEvidence.completedWorkOrders} completed work order(s)`
      ],
      action: policyRemediationEvidence.openViolations
        ? "Resolve policy violations or attach remediation work orders."
        : undefined
    },
    {
      id: "incident_response",
      label: "Incident response operations",
      category: "operations",
      status:
        sev1Incidents > 0 || breachedIncidentSlas > 0
          ? "blocked"
          : activeIncidents.length || postmortemRequired
            ? "needs_attention"
            : "met",
      ownerRole: "school_admin",
      evidence: [
        `${activeIncidents.length} active incident(s)`,
        `${sev1Incidents} SEV1, ${sev2Incidents} SEV2`,
        `${breachedIncidentSlas} breached incident SLA(s)`,
        `${openLaunchWorkOrders.length} open launch work order(s)`
      ],
      action:
        sev1Incidents > 0 || breachedIncidentSlas > 0
          ? "Run incident response, assign remediation ownership, and capture postmortem evidence."
          : activeIncidents.length || postmortemRequired
            ? "Advance incident runbooks and close postmortem evidence before renewal export."
            : undefined
    },
    {
      id: "platform_service_health",
      label: "Platform service health",
      category: "operations",
      status:
        serviceHealthSummary.down > 0
          ? "blocked"
          : serviceHealthSummary.degraded > 0
            ? "needs_attention"
            : "met",
      ownerRole: "owner",
      evidence: [
        `${serviceHealthSummary.operational}/${serviceHealthSummary.servicesTotal} service(s) operational`,
        `${serviceHealthSummary.degraded} degraded, ${serviceHealthSummary.down} down`,
        `${serviceHealthSummary.averageUptimePercent}% average uptime`,
        `${serviceHealthSummary.p95LatencyMs}ms p95 observed latency`,
        ...storageServiceEvidence
      ],
      action:
        serviceHealthSummary.down > 0
          ? "Open an incident for down services and attach operational remediation evidence."
          : serviceHealthSummary.degraded > 0
            ? storageServiceAction ??
              "Monitor degraded services and record remediation ownership before launch expansion."
            : undefined
    },
    {
      id: "backup_restore_continuity",
      label: "Backup and restore continuity",
      category: "operations",
      status:
        continuitySummary.status === "blocked"
          ? "blocked"
          : continuitySummary.status === "needs_attention"
            ? "needs_attention"
            : "met",
      ownerRole: "owner",
      evidence: [
        `${continuitySummary.completedBackups}/${continuitySummary.backupRuns} backup run(s) completed`,
        `${continuitySummary.failedBackups} failed backup run(s)`,
        continuitySummary.latestRestoreDrillStatus
          ? `latest restore drill ${continuitySummary.latestRestoreDrillStatus}`
          : "no restore drill evidence",
        continuitySummary.rpoMinutes ? `${continuitySummary.rpoMinutes} minute RPO` : "RPO not measured"
      ],
      action:
        continuitySummary.status === "ready"
          ? undefined
          : continuitySummary.recommendedActions[0] ??
            "Complete backup and restore continuity evidence before launch expansion."
    },
    {
      id: "support_sla_readiness",
      label: "Support SLA readiness",
      category: "operations",
      status:
        supportSlaSummary.status === "blocked"
          ? "blocked"
          : supportSlaSummary.status === "needs_attention"
            ? "needs_attention"
            : "met",
      ownerRole: "school_admin",
      evidence: [
        `${supportSlaSummary.active} active support case(s)`,
        `${supportSlaSummary.breached} breached, ${supportSlaSummary.dueSoon} due soon`,
        supportSlaSummary.averageFirstResponseMinutes !== undefined
          ? `${supportSlaSummary.averageFirstResponseMinutes} minute average first response`
          : "no first response evidence yet",
        supportSlaSummary.latestCaseAt
          ? `latest support case ${supportSlaSummary.latestCaseAt}`
          : "no support case evidence"
      ],
      action:
        supportSlaSummary.status === "ready"
          ? undefined
          : supportSlaSummary.recommendedActions[0] ??
            "Resolve support SLA evidence before procurement review."
    },
    {
      id: "accessibility_readiness",
      label: "Accessibility and inclusion readiness",
      category: "accessibility",
      status:
        accessibilitySummary.status === "blocked"
          ? "blocked"
          : accessibilitySummary.status === "needs_attention"
            ? "needs_attention"
            : "met",
      ownerRole: "school_admin",
      evidence: [
        `${accessibilitySummary.ready}/${accessibilitySummary.artifactsTotal} accessibility artifact(s) ready`,
        `${accessibilitySummary.needsReview} need review, ${accessibilitySummary.blocked} blocked`,
        accessibilitySummary.latestReviewAt
          ? `latest review ${accessibilitySummary.latestReviewAt}`
          : "no accessibility review evidence"
      ],
      action:
        accessibilitySummary.status === "ready"
          ? undefined
          : accessibilitySummary.recommendedActions[0] ??
            "Complete accessibility evidence before procurement review."
    },
    {
      id: "ai_safety_review",
      label: "AI safety review queue",
      category: "content_safety",
      status: aiBlocked > 0 ? "blocked" : aiNeedsReview > 0 ? "needs_attention" : "met",
      ownerRole: "curriculum_lead",
      evidence: [
        `${snapshot.aiSafetyEvaluations.length} AI safety evaluation(s)`,
        `${aiNeedsReview} needs review`,
        `${aiBlocked} blocked`
      ],
      action: aiBlocked || aiNeedsReview ? "Review flagged AI safety evaluations." : undefined
    },
    {
      id: "launch_readiness",
      label: "Enterprise launch readiness",
      category: "operations",
      status:
        launchBlockers.length > 0
          ? "blocked"
          : snapshot.launchReadiness.warnings > 0
            ? "needs_attention"
            : "met",
      ownerRole: "owner",
      evidence: [
        `${snapshot.launchReadiness.completedRequiredSteps}/${snapshot.launchReadiness.requiredSteps} required step(s) complete`,
        `${snapshot.launchReadiness.blockers} blocker(s)`,
        `${snapshot.launchReadiness.warnings} warning(s)`
      ],
      action: launchBlockers.length
        ? "Resolve blocking launch readiness checks."
        : snapshot.launchReadiness.warnings
          ? "Acknowledge or resolve launch readiness warnings."
          : undefined
    }
  ];

  const blockedControls = controls.filter((control) => control.status === "blocked");
  const attentionControls = controls.filter((control) => control.status === "needs_attention");
  const status = trustStatusFromControls(controls);
  const score = Math.max(
    0,
    Math.min(
      100,
      100 -
        blockedControls.length * 14 -
        attentionControls.length * 6 -
        Math.min(policyRemediationEvidence.openViolations * 2, 10) -
        Math.min(openImportIssues * 2, 8) -
        serviceHealthSummary.down * 10 -
        serviceHealthSummary.degraded * 4 -
        (continuitySummary.status === "blocked" ? 10 : continuitySummary.status === "needs_attention" ? 4 : 0) -
        (legalPrivacySummary.status === "blocked" ? 10 : legalPrivacySummary.status === "needs_attention" ? 4 : 0) -
        (supportSlaSummary.status === "blocked" ? 8 : supportSlaSummary.status === "needs_attention" ? 3 : 0) -
        (accessibilitySummary.status === "blocked" ? 8 : accessibilitySummary.status === "needs_attention" ? 3 : 0)
    )
  );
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
      `${controls.length - blockedControls.length - attentionControls.length}/${controls.length} enterprise control(s) are met.`,
      `${auditIntegrity.sealedEntries}/${auditIntegrity.totalEntries} audit event(s) are sealed for governance evidence.`,
      latestDirectorySync
        ? `Latest IdP sync ${latestDirectorySync.status}: ${latestDirectorySync.summary.staffToCreate} create, ${latestDirectorySync.summary.staffToDeprovision} deprovision.`
        : "No IdP directory sync evidence has been recorded yet."
    ],
    controls,
    sections: [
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
        summary: `${enabledClaimMappings} SSO mapping(s), ${snapshot.idpDirectorySyncJobs.length} IdP sync job(s), ${snapshot.idpDirectorySyncRuns.length} IdP sync run(s), ${completedAccessReviews.length} completed access review(s).`,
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
        summary: `${snapshot.compliancePolicies.filter((policy) => policy.status === "enabled").length} policy rule(s), ${policyRemediationEvidence.openViolations} open violation(s), ${openImportIssues} roster issue(s).`,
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
        summary: `${activeIncidents.length} active incident(s), ${openLaunchWorkOrders.length} open work order(s), ${serviceHealthSummary.operational}/${serviceHealthSummary.servicesTotal} service(s) operational, continuity ${continuitySummary.status}, support ${supportSlaSummary.status}.`,
        evidence: [
          `${postmortemRequired} postmortem-required incident(s)`,
          `${breachedLaunchWorkOrders} breached launch work order(s)`,
          `${serviceHealthSummary.degraded} degraded service(s), ${serviceHealthSummary.down} down service(s)`,
          ...storageServiceEvidence.slice(0, 1),
          `${continuitySummary.completedBackups} completed backup(s), latest restore drill ${continuitySummary.latestRestoreDrillStatus ?? "missing"}`,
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
        summary: `${snapshot.securityPolicy.dataRetentionDays} day retention, ${snapshot.retentionRuns.length} retention run(s), ${openDataSubjectRequests} open request(s), legal privacy ${legalPrivacySummary.status}.`,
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
        summary: `${accessibilitySummary.ready}/${accessibilitySummary.artifactsTotal} accessibility artifact(s) ready for WCAG, keyboard, screen reader, PDF, and print evidence.`,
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
        status: aiBlocked > 0 || launchBlockers.length > 0 ? "blocked" : aiNeedsReview ? "needs_attention" : "ready",
        summary: `${snapshot.aiSafetyEvaluations.length} AI safety evaluation(s), ${snapshot.launchReadiness.blockers} launch blocker(s).`,
        evidence: [
          `${aiNeedsReview} AI safety item(s) need review`,
          `${aiBlocked} AI safety item(s) blocked`,
          `${snapshot.launchReadiness.completedRequiredSteps}/${snapshot.launchReadiness.requiredSteps} launch readiness step(s) complete`
        ]
      }
    ],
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
