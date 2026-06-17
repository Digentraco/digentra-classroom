import type {
  AuditLogEntry,
  EnterpriseReportPeriodInput,
  EnterpriseRenewalEvidencePacket,
  EnterpriseRiskRegister,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import { buildAuditIntegrityReport } from "./auditIntegrity";
import { buildPolicyRemediationEvidence } from "./enterprisePolicyRemediationEvidence";
import { computePlanUsage } from "./enterprisePlanUsage";
import { buildRiskRemediationPlanFromAudit } from "./enterpriseRiskRemediation";
import { computeTenantHealth } from "./enterpriseTenantHealth";
import { buildEnterpriseUsageReport } from "./enterpriseUsageReports";

export type EnterpriseRiskRegisterBuilder = (snapshot: EnterpriseSnapshot) => EnterpriseRiskRegister;

export function buildEnterpriseRenewalEvidencePacket(
  snapshot: EnterpriseSnapshot,
  auditLog: AuditLogEntry[],
  input: EnterpriseReportPeriodInput | undefined,
  buildEnterpriseRiskRegister: EnterpriseRiskRegisterBuilder
): EnterpriseRenewalEvidencePacket {
  const usageReport = buildEnterpriseUsageReport(
    snapshot,
    auditLog,
    input,
    computePlanUsage
  );
  const tenantHealth = computeTenantHealth(snapshot);
  const riskRegister = buildEnterpriseRiskRegister(snapshot);
  const riskRemediationPlan = buildRiskRemediationPlanFromAudit(snapshot, riskRegister, auditLog);
  const policyRemediationEvidence = buildPolicyRemediationEvidence(snapshot, auditLog);
  const auditIntegrity = buildAuditIntegrityReport(auditLog);
  const launchBlockers = snapshot.launchReadiness.checks.filter(
    (check) => check.blocking && check.status === "blocked"
  );
  const openPolicyViolations = snapshot.policyViolations.filter(
    (violation) => violation.status !== "resolved"
  );
  const blockedLimitEvents = snapshot.planLimitEvents.filter((event) => event.status === "blocked");
  const incompleteMilestones = snapshot.customerSuccessPlan.milestones.filter(
    (milestone) => milestone.status !== "completed"
  );
  const risks: EnterpriseRenewalEvidencePacket["risks"] = [
    ...riskRegister.topRisks.map((risk) => ({
      id: `enterprise_${risk.id}`,
      label: risk.title,
      severity: risk.severity,
      message: risk.message,
      evidence: risk.evidence ?? risk.recommendedAction
    })),
    ...tenantHealth.signals
      .filter((signal) => signal.status !== "positive")
      .map((signal) => ({
        id: `health_${signal.id}`,
        label: signal.label,
        severity: signal.status === "risk" ? "critical" as const : "warning" as const,
        message: signal.message,
        evidence: signal.evidence
      })),
    ...launchBlockers.map((check) => ({
      id: `launch_${check.id}`,
      label: check.title,
      severity: "critical" as const,
      message: check.message,
      evidence: check.evidence
    })),
    ...openPolicyViolations.slice(0, 5).map((violation) => ({
      id: `policy_${violation.id}`,
      label: "Policy violation",
      severity: violation.severity,
      message: violation.reasons.join(" "),
      evidence: violation.resolutionNote
    })),
    ...blockedLimitEvents.slice(0, 5).map((event) => ({
      id: `capacity_${event.id}`,
      label: event.metric.replace(/_/g, " "),
      severity: "critical" as const,
      message: event.message,
      evidence: `${event.currentValue}/${event.limitValue}`
    }))
  ];
  const uniqueRisks = Array.from(new Map(risks.map((risk) => [risk.id, risk])).values()).slice(0, 16);
  const criticalRiskCount = Math.max(
    riskRegister.critical,
    uniqueRisks.filter((risk) => risk.severity === "critical").length
  );
  const readinessScore = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        tenantHealth.score +
          (snapshot.launchReadiness.ready ? 6 : -launchBlockers.length * 6) -
          riskRegister.critical * 3 -
          openPolicyViolations.length * 4 -
          policyRemediationEvidence.criticalOpenViolations * 8 -
          policyRemediationEvidence.unresolvedWithoutWorkOrder * 4 -
          (auditIntegrity.valid ? 0 : 25) -
          blockedLimitEvents.length * 5 -
          incompleteMilestones.filter((milestone) => milestone.status === "blocked").length * 8
      )
    )
  );
  const readinessStatus =
    !auditIntegrity.valid || criticalRiskCount || readinessScore < 60
      ? "blocked"
      : risks.length || readinessScore < 82
        ? "needs_attention"
        : "ready";
  const completedMilestones = snapshot.customerSuccessPlan.milestones.length - incompleteMilestones.length;
  const proofPoints = [
    `${usageReport.summary.resourcesGenerated} classroom resources generated in the current usage window.`,
    `${usageReport.summary.pdfExports} printable PDF exports created for classroom delivery.`,
    `${usageReport.summary.activeTeachers} active teachers and ${usageReport.summary.activeStudents} active students represented in the tenant.`,
    `${usageReport.summary.auditEvents} audit events captured for governance evidence.`,
    auditIntegrity.valid
      ? `${auditIntegrity.sealedEntries}/${auditIntegrity.totalEntries} audit event(s) sealed in the integrity chain.`
      : `Audit integrity failed: ${auditIntegrity.firstInvalidReason ?? "invalid chain"}.`,
    `${policyRemediationEvidence.resolvedViolations} policy violation(s) resolved; ${policyRemediationEvidence.completedWorkOrders} remediation work order(s) completed.`,
    `${completedMilestones}/${snapshot.customerSuccessPlan.milestones.length} customer success milestones completed.`
  ];
  const requiredActions = uniqueStrings([
    ...tenantHealth.recommendedActions,
    ...riskRegister.topRisks.map((risk) => risk.recommendedAction),
    ...(riskRemediationPlan?.recommendedSequence ?? []),
    ...(policyRemediationEvidence.openViolations
      ? ["Resolve open policy remediation evidence before renewal sign-off."]
      : []),
    ...(policyRemediationEvidence.unresolvedWithoutWorkOrder
      ? ["Create remediation work orders for open policy violations without owners."]
      : []),
    ...(!auditIntegrity.valid
      ? ["Resolve audit integrity failure before renewal evidence can be approved."]
      : []),
    ...launchBlockers.map((check) => check.message),
    ...incompleteMilestones.map((milestone) => `Complete success milestone: ${milestone.title}.`),
    ...openPolicyViolations.slice(0, 3).map((violation) => violation.reasons.join(" "))
  ]).slice(0, 8);

  return {
    tenantId: snapshot.tenant.id,
    generatedAt: new Date().toISOString(),
    periodStart: usageReport.periodStart,
    periodEnd: usageReport.periodEnd,
    renewalAt: snapshot.tenant.renewalAt,
    daysToRenewal: tenantHealth.daysToRenewal,
    readinessStatus,
    readinessScore,
    executiveSummary: [
      `${snapshot.tenant.name} is ${readinessStatus.replace(/_/g, " ")} for renewal with a health score of ${tenantHealth.score}.`,
      `${usageReport.summary.resourcesGenerated} resources and ${usageReport.summary.pdfExports} PDF exports show classroom adoption this month.`,
      snapshot.launchReadiness.ready
        ? "Launch readiness gates are clear for district-wide rollout evidence."
        : `${snapshot.launchReadiness.blockers} launch blocker(s) must be resolved before renewal review.`,
      `${completedMilestones}/${snapshot.customerSuccessPlan.milestones.length} customer success milestones are complete.`
    ],
    proofPoints,
    risks: uniqueRisks,
    requiredActions,
    sections: [
      {
        heading: "Enterprise Risk Register",
        items: [
          `${riskRegister.total} total enterprise risk item(s)`,
          `${riskRegister.critical} critical risk item(s)`,
          `${riskRegister.open} open risk item(s)`,
          `${riskRegister.watch} watch risk item(s)`
        ]
      },
      {
        heading: "Risk Remediation Evidence",
        items: riskRemediationPlan
          ? [
              `${riskRemediationPlan.selectedRiskCount} risk item(s) selected in the latest remediation plan`,
              `${riskRemediationPlan.notificationsCreated} owner notification(s) created`,
              `${riskRemediationPlan.actions.length} remediation action(s) tracked`
            ]
          : ["No risk remediation plan has been created yet."]
      },
      {
        heading: "Adoption Evidence",
        items: [
          `${usageReport.summary.activeTeachers} active teachers`,
          `${usageReport.summary.resourcesGenerated} generated resources`,
          `${usageReport.summary.pdfExports} exported PDFs`
        ]
      },
      {
        heading: "Governance Evidence",
        items: [
          `${usageReport.summary.auditEvents} audit events in period`,
          `${auditIntegrity.sealedEntries}/${auditIntegrity.totalEntries} audit event(s) sealed`,
          auditIntegrity.latestHash ? `Latest audit hash ${auditIntegrity.latestHash}` : "No audit hash yet",
          `${usageReport.summary.openPolicyViolations} open policy violation(s)`,
          `${policyRemediationEvidence.activeWorkOrders} active policy remediation work order(s)`,
          `${policyRemediationEvidence.completedWorkOrders} completed policy remediation work order(s)`,
          `${policyRemediationEvidence.unresolvedWithoutWorkOrder} open policy violation(s) without an active work order`,
          `${usageReport.summary.blockedPlanEvents} blocked plan event(s)`
        ]
      },
      {
        heading: "Implementation Evidence",
        items: [
          `${snapshot.launchReadiness.completedRequiredSteps}/${snapshot.launchReadiness.requiredSteps} required launch steps complete`,
          `${snapshot.launchReadiness.blockers} launch blocker(s)`,
          `${snapshot.implementationSummary.percentComplete}% implementation checklist complete`
        ]
      },
      {
        heading: "Customer Success Evidence",
        items: [
          `${snapshot.customerSuccessPlan.ownerName} owns the success plan`,
          `${completedMilestones}/${snapshot.customerSuccessPlan.milestones.length} milestones complete`,
          `${incompleteMilestones.length} milestone(s) still open`
        ]
      }
    ],
    usageSummary: usageReport.summary,
    tenantHealth,
    launchReadiness: snapshot.launchReadiness,
    customerSuccessPlan: snapshot.customerSuccessPlan,
    capacity: usageReport.capacity,
    riskRegister,
    riskRemediationPlan,
    policyRemediationEvidence,
    auditIntegrity
  };
}

function uniqueStrings(items: string[]): string[] {
  return Array.from(new Set(items.filter((item) => item.trim().length > 0)));
}
