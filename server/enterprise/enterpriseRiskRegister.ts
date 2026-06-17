import type {
  EnterpriseAccessibilitySummary,
  EnterpriseContinuitySummary,
  EnterpriseIncident,
  EnterpriseLegalPrivacySummary,
  EnterpriseRiskItem,
  EnterpriseRiskRegister,
  EnterpriseServiceHealthCheck,
  EnterpriseSnapshot,
  EnterpriseSupportSlaSummary
} from "../../src/features/enterprise/types";
import { ENTERPRISE_STORAGE_SERVICE_CHECK_ID } from "./enterpriseServiceHealth";

export interface EnterpriseRiskRegisterDependencies {
  buildAccessibilitySummary: (snapshot: EnterpriseSnapshot) => EnterpriseAccessibilitySummary;
  buildContinuitySummary: (snapshot: EnterpriseSnapshot) => EnterpriseContinuitySummary;
  buildLegalPrivacySummary: (snapshot: EnterpriseSnapshot) => EnterpriseLegalPrivacySummary;
  buildSupportSlaSummary: (snapshot: EnterpriseSnapshot) => EnterpriseSupportSlaSummary;
  incidentSlaStatus: (
    incident: EnterpriseIncident
  ) => EnterpriseIncident["slaStatus"] | undefined;
}

function enterpriseRiskSeverityScore(severity: EnterpriseRiskItem["severity"]): number {
  if (severity === "critical") {
    return 3;
  }

  return severity === "warning" ? 2 : 1;
}

function enterpriseRiskStatusScore(status: EnterpriseRiskItem["status"]): number {
  if (status === "open") {
    return 3;
  }

  return status === "watch" ? 2 : 1;
}

function riskTimestamp(value: string): number {
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function riskIdFor(input: {
  category: EnterpriseRiskItem["category"];
  entityType?: string;
  entityId?: string;
  title: string;
}): string {
  return [
    "risk",
    input.category,
    input.entityType ?? "tenant",
    input.entityId ?? input.title
  ]
    .join("_")
    .toLowerCase()
    .replace(/[^a-z0-9_:-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");
}

function serviceHealthEvidence(check: EnterpriseServiceHealthCheck): string | undefined {
  const limit = check.id === ENTERPRISE_STORAGE_SERVICE_CHECK_ID ? 3 : 1;
  const evidence = check.evidence.slice(0, limit).join(" ");
  return evidence || undefined;
}

export function buildEnterpriseRiskRegister(
  snapshot: EnterpriseSnapshot,
  dependencies: EnterpriseRiskRegisterDependencies
): EnterpriseRiskRegister {
  const generatedAt = new Date().toISOString();
  const now = Date.now();
  const items: EnterpriseRiskItem[] = [];
  const addRisk = (
    input: Omit<EnterpriseRiskItem, "id" | "detectedAt"> &
      Partial<Pick<EnterpriseRiskItem, "id" | "detectedAt">>
  ) => {
    items.push({
      ...input,
      id:
        input.id ??
        riskIdFor({
          category: input.category,
          entityType: input.entityType,
          entityId: input.entityId,
          title: input.title
        }),
      status: input.status ?? (input.severity === "info" ? "watch" : "open"),
      detectedAt: input.detectedAt ?? generatedAt
    });
  };

  snapshot.aiSafetyEvaluations
    .filter(
      (evaluation) =>
        evaluation.status === "blocked" ||
        evaluation.status === "needs_review" ||
        evaluation.riskLevel === "high" ||
        evaluation.riskLevel === "medium"
    )
    .slice(0, 8)
    .forEach((evaluation) => {
      const severity =
        evaluation.status === "blocked" || evaluation.riskLevel === "high"
          ? "critical"
          : "warning";

      addRisk({
        category: "ai_safety",
        severity,
        status: severity === "critical" ? "open" : "watch",
        title: `AI safety review: ${evaluation.resourceTitle}`,
        message:
          severity === "critical"
            ? "A resource is blocked or high risk and should not move to classroom use."
            : "A resource needs curriculum review before broad classroom use.",
        evidence: evaluation.flags.length
          ? evaluation.flags.slice(0, 3).join(", ")
          : `${evaluation.resourceType} - ${evaluation.gradeLevel}`,
        entityType: "ai_safety_evaluation",
        entityId: evaluation.id,
        ownerRole: "curriculum_lead",
        recommendedAction:
          "Review the generated resource, resolve the approval decision, or keep it blocked from assignment.",
        detectedAt: evaluation.checkedAt
      });
    });

  snapshot.policyViolations
    .filter((violation) => violation.status !== "resolved")
    .slice(0, 8)
    .forEach((violation) => {
      addRisk({
        category: "policy",
        severity: violation.severity,
        status: violation.status === "open" ? "open" : "watch",
        title: `Policy violation: ${violation.entityType}`,
        message: violation.reasons[0] ?? "A tenant policy violation needs administrator review.",
        evidence: violation.reasons.slice(0, 3).join(" "),
        entityType: "policy_violation",
        entityId: violation.id,
        ownerRole: "school_admin",
        recommendedAction:
          violation.status === "open"
            ? "Acknowledge the violation, assign an owner, and document the resolution path."
            : "Confirm the acknowledged violation has a resolution note and close it when remediated.",
        detectedAt: violation.createdAt
      });
    });

  snapshot.launchReadiness.checks
    .filter((check) => check.status !== "passed")
    .forEach((check) => {
      const severity = check.blocking && check.status === "blocked" ? "critical" : "warning";

      addRisk({
        category: "launch",
        severity,
        status: severity === "critical" ? "open" : "watch",
        title: `Launch gate: ${check.title}`,
        message: check.message,
        evidence: check.evidence,
        entityType: "launch_readiness_check",
        entityId: check.id,
        ownerRole: check.category === "ai_governance" ? "curriculum_lead" : "school_admin",
        recommendedAction:
          severity === "critical"
            ? "Clear this blocker before tenant launch activation."
            : "Assign an owner and capture acknowledgement before launch sign-off.",
        detectedAt: snapshot.launchReadiness.generatedAt
      });
    });

  snapshot.launchWorkOrders
    .filter((workOrder) => workOrder.status !== "completed")
    .forEach((workOrder) => {
      const dueTime = new Date(workOrder.dueAt).getTime();
      const isOverdue = Number.isFinite(dueTime) && dueTime < now;
      const slaStatus = workOrder.slaStatus ?? (isOverdue ? "overdue" : "on_track");
      const shouldInclude =
        workOrder.status === "blocked" ||
        slaStatus === "due_soon" ||
        slaStatus === "overdue" ||
        slaStatus === "breached" ||
        isOverdue;

      if (!shouldInclude) {
        return;
      }

      const severity =
        workOrder.status === "blocked" ||
        slaStatus === "breached" ||
        (workOrder.escalationLevel ?? 0) >= 2
          ? "critical"
          : "warning";

      addRisk({
        category: "launch",
        severity,
        status: "open",
        title: `Launch work order: ${workOrder.title}`,
        message:
          severity === "critical"
            ? "A launch work order is blocked, breached, or escalated."
            : "A launch work order is due soon or overdue.",
        evidence: `${workOrder.organizationUnitName} - ${slaStatus.replace(/_/g, " ")} - due ${workOrder.dueAt}`,
        entityType: "launch_work_order",
        entityId: workOrder.id,
        ownerRole: "school_admin",
        recommendedAction:
          "Assign an owner, update the status, and run the SLA monitor after remediation.",
        detectedAt: workOrder.updatedAt ?? workOrder.createdAt
      });
    });

  snapshot.enterpriseIncidents
    .filter((incident) => incident.status !== "resolved")
    .slice(0, 8)
    .forEach((incident) => {
      const slaStatus = incident.slaStatus ?? dependencies.incidentSlaStatus(incident) ?? "on_track";
      const severity =
        incident.severity === "sev1" || slaStatus === "breached"
          ? "critical"
          : incident.severity === "sev2"
            ? "warning"
            : "info";

      addRisk({
        category: "incident_response",
        severity,
        status: severity === "critical" ? "open" : "watch",
        title: `Incident response: ${incident.title}`,
        message: `${incident.impact} Incident status is ${incident.status.replace(/_/g, " ")}.`,
        evidence: `${incident.severity.toUpperCase()} - ${slaStatus.replace(/_/g, " ")} - due ${incident.dueAt}`,
        entityType: "enterprise_incident",
        entityId: incident.id,
        ownerRole: incident.ownerRole,
        recommendedAction:
          "Run the incident runbook, keep the remediation work order current, and capture postmortem evidence.",
        detectedAt: incident.updatedAt ?? incident.createdAt
      });
    });

  snapshot.serviceHealthChecks
    .filter((check) => check.status === "down" || check.status === "degraded")
    .slice(0, 8)
    .forEach((check) => {
      addRisk({
        category: "service_health",
        severity: check.status === "down" ? "critical" : "warning",
        status: check.status === "down" ? "open" : "watch",
        title: `${check.name} service health is ${check.status}`,
        message: `${check.name} is ${check.status}; observed latency is ${check.latencyMs}ms with ${check.uptimePercent}% uptime.`,
        evidence: serviceHealthEvidence(check),
        entityType: "service_health",
        entityId: check.id,
        ownerRole: check.ownerRole,
        recommendedAction:
          check.action ??
          (check.status === "down"
            ? "Open an incident and route remediation to the service owner."
            : "Monitor service health and attach remediation evidence if degradation persists."),
        detectedAt: check.checkedAt
      });
    });

  const continuitySummary = dependencies.buildContinuitySummary(snapshot);
  if (continuitySummary.status !== "ready") {
    addRisk({
      category: "continuity",
      severity: continuitySummary.status === "blocked" ? "critical" : "warning",
      status: continuitySummary.status === "blocked" ? "open" : "watch",
      title: "Backup and restore continuity needs evidence",
      message: `${continuitySummary.completedBackups} completed backup(s), ${continuitySummary.failedBackups} failed backup(s), latest restore drill ${continuitySummary.latestRestoreDrillStatus ?? "missing"}.`,
      evidence:
        continuitySummary.recommendedActions[0] ??
        "Continuity evidence requires a recent successful backup and restore drill.",
      entityType: "enterprise",
      entityId: snapshot.tenant.id,
      ownerRole: "owner",
      recommendedAction:
        continuitySummary.recommendedActions[0] ??
        "Complete continuity backup and restore validation before rollout expansion.",
      detectedAt: continuitySummary.generatedAt
    });
  }

  const legalPrivacySummary = dependencies.buildLegalPrivacySummary(snapshot);
  if (legalPrivacySummary.status !== "ready") {
    addRisk({
      category: "legal_privacy",
      severity: legalPrivacySummary.status === "blocked" ? "critical" : "warning",
      status: legalPrivacySummary.status === "blocked" ? "open" : "watch",
      title: "Legal and privacy readiness needs evidence",
      message: `${legalPrivacySummary.accepted}/${legalPrivacySummary.documentsTotal} legal document(s) accepted; ${legalPrivacySummary.expired} expired, ${legalPrivacySummary.pending} pending.`,
      evidence:
        legalPrivacySummary.recommendedActions[0] ??
        "Legal/privacy evidence must be complete before district expansion.",
      entityType: "enterprise",
      entityId: snapshot.tenant.id,
      ownerRole: "owner",
      recommendedAction:
        legalPrivacySummary.recommendedActions[0] ??
        "Complete legal/privacy review and attach acceptance evidence.",
      detectedAt: legalPrivacySummary.generatedAt
    });
  }

  const supportSlaSummary = dependencies.buildSupportSlaSummary(snapshot);
  if (supportSlaSummary.status !== "ready") {
    addRisk({
      category: "support_sla",
      severity: supportSlaSummary.status === "blocked" ? "critical" : "warning",
      status: supportSlaSummary.status === "blocked" ? "open" : "watch",
      title: "Support SLA readiness needs attention",
      message: `${supportSlaSummary.active} active support case(s), ${supportSlaSummary.breached} breached, ${supportSlaSummary.dueSoon} due soon.`,
      evidence:
        supportSlaSummary.recommendedActions[0] ??
        "Support coverage evidence must be ready before district expansion.",
      entityType: "support_case",
      entityId: supportSlaSummary.cases.find((caseItem) => caseItem.slaStatus === "breached")?.id,
      ownerRole: "school_admin",
      recommendedAction:
        supportSlaSummary.recommendedActions[0] ??
        "Resolve support SLA issues and attach response evidence.",
      detectedAt: supportSlaSummary.generatedAt
    });
  }

  const accessibilitySummary = dependencies.buildAccessibilitySummary(snapshot);
  if (accessibilitySummary.status !== "ready") {
    addRisk({
      category: "accessibility",
      severity: accessibilitySummary.status === "blocked" ? "critical" : "warning",
      status: accessibilitySummary.status === "blocked" ? "open" : "watch",
      title: "Accessibility readiness needs evidence",
      message: `${accessibilitySummary.ready}/${accessibilitySummary.artifactsTotal} accessibility artifact(s) ready; ${accessibilitySummary.blocked} blocked, ${accessibilitySummary.needsReview} need review.`,
      evidence:
        accessibilitySummary.recommendedActions[0] ??
        "Accessibility evidence must be complete before district procurement review.",
      entityType: "accessibility_artifact",
      entityId: accessibilitySummary.artifacts.find((artifact) => artifact.status !== "ready")?.id,
      ownerRole: "school_admin",
      recommendedAction:
        accessibilitySummary.recommendedActions[0] ??
        "Complete accessibility review and attach evidence.",
      detectedAt: accessibilitySummary.generatedAt
    });
  }

  const latestDigest = snapshot.launchSlaDigests[0];
  if (
    latestDigest &&
    (latestDigest.breached > 0 || latestDigest.escalated > 0 || latestDigest.overdue > 0)
  ) {
    addRisk({
      category: "launch",
      severity: latestDigest.breached > 0 || latestDigest.escalated > 0 ? "critical" : "warning",
      status: latestDigest.breached > 0 || latestDigest.escalated > 0 ? "open" : "watch",
      title: "Launch SLA monitor detected risk",
      message: `${latestDigest.overdue} overdue, ${latestDigest.breached} breached, ${latestDigest.escalated} escalated work order(s).`,
      evidence: latestDigest.recommendedActions[0],
      entityType: "launch_sla_monitor_digest",
      entityId: latestDigest.id,
      ownerRole: "school_admin",
      recommendedAction:
        latestDigest.recommendedActions[0] ??
        "Run launch operations review and notify accountable owners.",
      detectedAt: latestDigest.createdAt
    });
  }

  if (snapshot.sso.status !== "connected" || !snapshot.sso.enforcedForStaff) {
    addRisk({
      category: "security",
      severity: "critical",
      status: "open",
      title: "Staff SSO is not launch-ready",
      message: "Enterprise launch requires connected and enforced staff identity controls.",
      evidence: `${snapshot.sso.provider} - ${snapshot.sso.status} - staff enforcement ${
        snapshot.sso.enforcedForStaff ? "on" : "off"
      }`,
      entityType: "sso_configuration",
      entityId: "tenant_sso",
      ownerRole: "owner",
      recommendedAction: "Connect the identity provider and enforce SSO for staff before launch.",
      detectedAt: generatedAt
    });
  }

  if (
    snapshot.securityPolicy.dataRetentionDays <= 0 ||
    !snapshot.securityPolicy.allowedEmailDomains.length
  ) {
    addRisk({
      category: "security",
      severity: "warning",
      status: "watch",
      title: "Security policy is incomplete",
      message: "Allowed email domains and data retention days must be explicit for school rollout.",
      evidence: `${snapshot.securityPolicy.dataRetentionDays} retention days, ${snapshot.securityPolicy.allowedEmailDomains.length} domain(s)`,
      entityType: "security_policy",
      entityId: "tenant_security_policy",
      ownerRole: "owner",
      recommendedAction: "Set allowed email domains and a positive retention period.",
      detectedAt: snapshot.securityPolicy.updatedAt ?? generatedAt
    });
  }

  if (snapshot.tenant.billingStatus !== "active") {
    const severity = snapshot.tenant.billingStatus === "trialing" ? "warning" : "critical";

    addRisk({
      category: "billing",
      severity,
      status: severity === "critical" ? "open" : "watch",
      title: "Billing status needs attention",
      message: `Tenant billing is ${snapshot.tenant.billingStatus.replace(/_/g, " ")}.`,
      evidence: snapshot.tenant.billingEmail,
      entityType: "tenant_account",
      entityId: snapshot.tenant.id,
      ownerRole: "owner",
      recommendedAction:
        severity === "critical"
          ? "Resolve billing before school-wide launch or renewal workflows."
          : "Confirm billing owner and conversion timeline before pilot expansion.",
      detectedAt: snapshot.tenant.renewalAt
    });
  }

  snapshot.planLimitEvents
    .filter((event) => event.status !== "resolved")
    .slice(0, 8)
    .forEach((event) => {
      addRisk({
        category: "capacity",
        severity: event.status === "blocked" ? "critical" : "warning",
        status: event.status === "blocked" ? "open" : "watch",
        title: `Capacity limit: ${event.metric.replace(/_/g, " ")}`,
        message: event.message,
        evidence: `${event.currentValue}/${event.limitValue}${
          event.organizationUnitName ? ` - ${event.organizationUnitName}` : ""
        }`,
        entityType: "plan_limit_event",
        entityId: event.id,
        ownerRole: "owner",
        recommendedAction: "Increase the relevant plan limit or reduce pending roster changes.",
        detectedAt: event.createdAt
      });
    });

  snapshot.dataSubjectRequests
    .filter((request) => request.status === "open" || request.status === "in_review")
    .slice(0, 5)
    .forEach((request) => {
      addRisk({
        category: "data_governance",
        severity: request.status === "open" ? "warning" : "info",
        status: request.status === "open" ? "open" : "watch",
        title: `Data request: ${request.requestType.replace(/_/g, " ")}`,
        message: "A data subject request is still active and should stay inside SLA.",
        evidence: `${request.requesterName} - ${request.status.replace(/_/g, " ")}`,
        entityType: "data_subject_request",
        entityId: request.id,
        ownerRole: "school_admin",
        recommendedAction: "Review the request, complete required export/deletion steps, and record the outcome.",
        detectedAt: request.createdAt
      });
    });

  if (snapshot.tenantHealth.status === "at_risk" || snapshot.tenantHealth.status === "critical") {
    addRisk({
      category: "customer_health",
      severity: snapshot.tenantHealth.status === "critical" ? "critical" : "warning",
      status: snapshot.tenantHealth.status === "critical" ? "open" : "watch",
      title: "Tenant health is below target",
      message: `Tenant health is ${snapshot.tenantHealth.status.replace(/_/g, " ")} with a score of ${snapshot.tenantHealth.score}.`,
      evidence: snapshot.tenantHealth.recommendedActions[0],
      entityType: "tenant_health",
      entityId: snapshot.tenant.id,
      ownerRole: "school_admin",
      recommendedAction:
        snapshot.tenantHealth.recommendedActions[0] ??
        "Run customer success review and assign success-plan remediation owners.",
      detectedAt: snapshot.tenantHealth.generatedAt
    });
  }

  const sortedItems = Array.from(new Map(items.map((item) => [item.id, item])).values())
    .sort((first, second) => {
      const severityDelta =
        enterpriseRiskSeverityScore(second.severity) - enterpriseRiskSeverityScore(first.severity);

      if (severityDelta !== 0) {
        return severityDelta;
      }

      const statusDelta =
        enterpriseRiskStatusScore(second.status) - enterpriseRiskStatusScore(first.status);

      if (statusDelta !== 0) {
        return statusDelta;
      }

      return riskTimestamp(second.detectedAt) - riskTimestamp(first.detectedAt);
    })
    .slice(0, 50);

  return {
    tenantId: snapshot.tenant.id,
    generatedAt,
    total: sortedItems.length,
    critical: sortedItems.filter((item) => item.severity === "critical").length,
    warning: sortedItems.filter((item) => item.severity === "warning").length,
    info: sortedItems.filter((item) => item.severity === "info").length,
    open: sortedItems.filter((item) => item.status === "open").length,
    watch: sortedItems.filter((item) => item.status === "watch").length,
    resolved: sortedItems.filter((item) => item.status === "resolved").length,
    topRisks: sortedItems.slice(0, 5),
    items: sortedItems
  };
}
