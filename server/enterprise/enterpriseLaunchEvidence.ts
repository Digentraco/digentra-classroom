import type {
  AuditLogEntry,
  EnterpriseRiskRegister,
  EnterpriseSnapshot,
  LaunchApprovalGate,
  LaunchApprovalGateRequirement,
  LaunchEvidencePacket
} from "../../src/features/enterprise/types";
import { buildAuditIntegrityReport } from "./auditIntegrity";
import { normalizeAiSafetyEvaluations } from "./enterpriseAiSafety";
import { buildPolicyRemediationEvidence } from "./enterprisePolicyRemediationEvidence";
import { buildRiskRemediationPlanFromAudit } from "./enterpriseRiskRemediation";
import { normalizeReviewTasks } from "./enterpriseReviewTasks";

export type LaunchEvidenceRiskRegisterBuilder = (
  snapshot: EnterpriseSnapshot
) => EnterpriseRiskRegister;

export function buildLaunchApprovalGate(
  snapshot: EnterpriseSnapshot,
  auditLog: AuditLogEntry[],
  buildEnterpriseRiskRegister: LaunchEvidenceRiskRegisterBuilder
): LaunchApprovalGate {
  const signOffAudit = auditLog.find((entry) => entry.action === "tenant.launch.signed_off");
  const activationAudit = auditLog.find((entry) => entry.action === "tenant.launch.activated");
  const warningsAcknowledged = Boolean(
    signOffAudit?.metadata?.warningsAcknowledged ?? activationAudit?.metadata?.warningsAcknowledged
  );
  const criticalRisksAcknowledged = Boolean(signOffAudit?.metadata?.criticalRisksAcknowledged);
  const riskRegister = buildEnterpriseRiskRegister(snapshot);
  const riskRemediationPlan = buildRiskRemediationPlanFromAudit(snapshot, riskRegister, auditLog);
  const policyRemediationEvidence = buildPolicyRemediationEvidence(snapshot, auditLog);
  const auditIntegrity = buildAuditIntegrityReport(auditLog);
  const launchBlockers = snapshot.launchReadiness.checks.filter(
    (check) => check.blocking && check.status === "blocked"
  );
  const warningChecks = snapshot.launchReadiness.checks.filter((check) => check.status === "warning");
  const remediationActions = riskRemediationPlan?.actions.length ?? 0;
  const requirements: LaunchApprovalGateRequirement[] = [
    {
      id: "tenant_activation",
      label: "Tenant activation",
      status: snapshot.tenant.status === "active" ? "met" : "blocked",
      ownerRole: "owner",
      message:
        snapshot.tenant.status === "active"
          ? "Tenant is active for school rollout."
          : "Tenant must be activated before owner launch sign-off.",
      evidence: activationAudit?.createdAt
    },
    {
      id: "launch_blockers_clear",
      label: "Launch blockers clear",
      status: launchBlockers.length ? "blocked" : "met",
      ownerRole: "school_admin",
      message: launchBlockers.length
        ? `Resolve ${launchBlockers.length} blocking launch readiness gate(s).`
        : "No blocking launch readiness gates remain.",
      evidence: launchBlockers.map((check) => check.title).slice(0, 3).join("; ") || undefined
    },
    {
      id: "risk_remediation_plan",
      label: "Critical risk remediation",
      status:
        riskRegister.critical === 0
          ? "met"
          : remediationActions > 0
            ? "met"
            : "blocked",
      ownerRole: "owner",
      message:
        riskRegister.critical === 0
          ? "No critical enterprise risks are open."
          : remediationActions > 0
            ? `${remediationActions} remediation action(s) are attached to the latest risk plan.`
            : "Create a remediation plan before launch sign-off can proceed.",
      evidence: riskRemediationPlan?.generatedAt
    },
    {
      id: "critical_risk_owner_acknowledgement",
      label: "Critical risk owner approval",
      status:
        riskRegister.critical === 0 || criticalRisksAcknowledged
          ? "met"
          : remediationActions > 0
            ? "required"
            : "blocked",
      ownerRole: "owner",
      message:
        riskRegister.critical === 0
          ? "Owner critical-risk approval is not required."
          : criticalRisksAcknowledged
            ? "Owner acknowledged critical enterprise risks during sign-off."
            : "Owner must acknowledge critical enterprise risks and the remediation evidence.",
      evidence: signOffAudit?.createdAt
    },
    {
      id: "policy_remediation_evidence",
      label: "Policy remediation evidence",
      status: policyRemediationEvidence.openViolations ? "blocked" : "met",
      ownerRole: "school_admin",
      message: policyRemediationEvidence.openViolations
        ? `Resolve ${policyRemediationEvidence.openViolations} open policy violation(s) before launch sign-off.`
        : "No open policy violations remain for launch sign-off.",
      evidence: [
        `${policyRemediationEvidence.activeWorkOrders} active work order(s)`,
        `${policyRemediationEvidence.completedWorkOrders} completed work order(s)`,
        policyRemediationEvidence.latestResolutionAt
          ? `latest resolution ${policyRemediationEvidence.latestResolutionAt}`
          : undefined
      ]
        .filter((item): item is string => Boolean(item))
        .join("; ")
    },
    {
      id: "audit_integrity_chain",
      label: "Audit integrity chain",
      status: auditIntegrity.valid ? "met" : "blocked",
      ownerRole: "owner",
      message: auditIntegrity.valid
        ? `${auditIntegrity.sealedEntries}/${auditIntegrity.totalEntries} audit event(s) are sealed in the integrity chain.`
        : `Audit integrity failed: ${auditIntegrity.firstInvalidReason ?? "invalid chain"}.`,
      evidence: auditIntegrity.latestHash
    },
    {
      id: "warning_acknowledgement",
      label: "Warning gate acknowledgement",
      status:
        snapshot.launchReadiness.warnings === 0 || warningsAcknowledged ? "met" : "required",
      ownerRole: "owner",
      message:
        snapshot.launchReadiness.warnings === 0
          ? "No launch warning gates need acknowledgement."
          : warningsAcknowledged
            ? "Launch warning gates were acknowledged."
            : `Acknowledge ${snapshot.launchReadiness.warnings} launch warning gate(s).`,
      evidence: warningChecks.map((check) => check.title).slice(0, 3).join("; ") || undefined
    },
    {
      id: "owner_signoff",
      label: "Owner launch sign-off",
      status: signOffAudit
        ? "met"
        : snapshot.tenant.status !== "active" || launchBlockers.length || (riskRegister.critical > 0 && remediationActions === 0)
          ? "blocked"
          : "required",
      ownerRole: "owner",
      message: signOffAudit
        ? `Signed off by ${signOffAudit.actorName}.`
        : "Owner sign-off is required before the rollout can move to adoption.",
      evidence: signOffAudit?.createdAt
    }
  ];
  const status: LaunchApprovalGate["status"] = requirements.some(
    (requirement) => requirement.status === "blocked"
  )
    ? "blocked"
    : requirements.some((requirement) => requirement.status === "required")
      ? "approval_required"
      : "clear";
  const requiredApproverRoles = Array.from(
    new Set(
      requirements
        .filter((requirement) => requirement.status !== "met")
        .map((requirement) => requirement.ownerRole)
    )
  );
  const recommendedActions = uniqueStrings([
    ...requirements
      .filter((requirement) => requirement.status !== "met")
      .map((requirement) => requirement.message),
    ...(policyRemediationEvidence.unresolvedWithoutWorkOrder
      ? ["Create remediation work orders for policy violations that do not have active owners."]
      : []),
    ...riskRegister.topRisks.map((risk) => risk.recommendedAction)
  ]).slice(0, 8);

  return {
    status,
    requiredApproverRoles,
    criticalRisks: riskRegister.critical,
    launchBlockers: launchBlockers.length,
    remediationActions,
    warnings: snapshot.launchReadiness.warnings,
    requirements,
    recommendedActions
  };
}

export function buildEnterpriseLaunchEvidencePacket(
  snapshot: EnterpriseSnapshot,
  auditLog: AuditLogEntry[],
  buildEnterpriseRiskRegister: LaunchEvidenceRiskRegisterBuilder
): LaunchEvidencePacket {
  const launchAudit = auditLog.filter(
    (entry) =>
      entry.action === "tenant.launch.blocked" ||
      entry.action === "tenant.launch.warning_acknowledgement_required" ||
      entry.action === "tenant.launch.activated" ||
      entry.action === "tenant.launch.signed_off" ||
      entry.action === "implementation.step.updated" ||
      entry.action === "policy.violation.work_orders.created" ||
      entry.action === "launch.work_order.created" ||
      entry.action === "launch.work_order.updated" ||
      entry.action === "policy.violation.resolved"
  );
  const signOffAudit = auditLog.find((entry) => entry.action === "tenant.launch.signed_off");
  const activationAudit = auditLog.find((entry) => entry.action === "tenant.launch.activated");
  const launchWarningsAcknowledged = Boolean(
    signOffAudit?.metadata?.warningsAcknowledged ?? activationAudit?.metadata?.warningsAcknowledged
  );
  const criticalRisksAcknowledged = Boolean(signOffAudit?.metadata?.criticalRisksAcknowledged);
  const approvalGate = buildLaunchApprovalGate(snapshot, auditLog, buildEnterpriseRiskRegister);
  const policyRemediationEvidence = buildPolicyRemediationEvidence(snapshot, auditLog);
  const auditIntegrity = buildAuditIntegrityReport(auditLog);
  const normalizedReviewTasks = normalizeReviewTasks(
    snapshot.reviewTasks,
    snapshot.approvals,
    snapshot.tenant.id
  );
  const activeReviewTasks = normalizedReviewTasks.filter(
    (task) => task.status !== "completed" && task.status !== "blocked"
  );
  const overdueReviewTasks = activeReviewTasks.filter((task) => task.status === "overdue");
  const urgentReviewTasks = activeReviewTasks.filter((task) => task.priority === "urgent");
  const aiEvaluations = normalizeAiSafetyEvaluations(
    snapshot.aiSafetyEvaluations,
    snapshot.tenant.id
  );
  const openMilestones = snapshot.customerSuccessPlan.milestones.filter(
    (milestone) => milestone.status !== "completed"
  );
  const blockedMilestones = openMilestones.filter((milestone) => milestone.status === "blocked");
  const nextMilestone =
    openMilestones.find((milestone) => milestone.status === "in_progress") ??
    openMilestones[0];
  const latestExport = snapshot.reportExports[0];
  const launchStatus: LaunchEvidencePacket["launchStatus"] = signOffAudit
    ? "signed_off"
    : approvalGate.status === "blocked"
      ? "blocked"
      : snapshot.launchReadiness.warnings > 0 && !launchWarningsAcknowledged
        ? "warning_ack_required"
        : "ready_for_signoff";
  const ownerSignOffStatus: LaunchEvidencePacket["ownerSignOff"]["status"] = signOffAudit
    ? "signed_off"
    : launchStatus === "ready_for_signoff"
      ? "ready"
      : "not_ready";
  const recommendedActions = uniqueStrings([
    ...(!snapshot.launchReadiness.ready
      ? snapshot.launchReadiness.checks
          .filter((check) => check.status === "blocked")
          .map((check) => check.message)
      : []),
    ...(snapshot.tenant.status !== "active" ? ["Activate the tenant after launch gates are clear."] : []),
    ...(snapshot.launchReadiness.warnings > 0 && !launchWarningsAcknowledged
      ? ["Acknowledge launch warning gates before owner sign-off."]
      : []),
    ...(policyRemediationEvidence.openViolations
      ? ["Resolve open policy remediation evidence before owner launch sign-off."]
      : []),
    ...(policyRemediationEvidence.unresolvedWithoutWorkOrder
      ? ["Assign remediation work orders to open policy violations without active owners."]
      : []),
    ...(!auditIntegrity.valid
      ? ["Resolve audit integrity failure before owner launch sign-off."]
      : []),
    ...approvalGate.recommendedActions,
    ...openMilestones.map((milestone) => `Customer success handoff: ${milestone.title}.`)
  ]).slice(0, 8);

  return {
    tenantId: snapshot.tenant.id,
    tenantName: snapshot.tenant.name,
    generatedAt: new Date().toISOString(),
    launchStatus,
    activationStatus: snapshot.tenant.status,
    launchReadiness: snapshot.launchReadiness,
    implementationSummary: snapshot.implementationSummary,
    ownerSignOff: {
      status: ownerSignOffStatus,
      required: true,
      signedOffAt: signOffAudit?.createdAt,
      signedOffById: signOffAudit?.actorId,
      signedOffByName: signOffAudit?.actorName,
      note: typeof signOffAudit?.metadata?.note === "string" ? signOffAudit.metadata.note : undefined,
      warningsAcknowledged: launchWarningsAcknowledged,
      criticalRisksAcknowledged
    },
    approvalGate,
    customerSuccessHandoff: {
      ownerName: snapshot.customerSuccessPlan.ownerName,
      lifecycleStage: snapshot.customerSuccessPlan.lifecycleStage,
      openMilestones: openMilestones.length,
      blockedMilestones: blockedMilestones.length,
      nextMilestone: nextMilestone?.title,
      recommendedActions: uniqueStrings([
        ...snapshot.tenantHealth.recommendedActions,
        ...openMilestones.map((milestone) => milestone.title)
      ]).slice(0, 6)
    },
    evidenceItems: [
      ...snapshot.launchReadiness.checks.map((check) => ({
        id: `readiness_${check.id}`,
        label: check.title,
        status: check.status,
        message: check.message,
        evidence: check.evidence
      })),
      {
        id: "activation_status",
        label: "Tenant activation",
        status: snapshot.tenant.status === "active" ? "complete" : "open",
        message:
          snapshot.tenant.status === "active"
            ? "Tenant is active for school rollout."
            : "Tenant is still in implementation mode.",
        evidence: activationAudit?.createdAt
      },
      {
        id: "owner_signoff",
        label: "Launch owner sign-off",
        status: signOffAudit ? "complete" : "open",
        message: signOffAudit
          ? `Signed off by ${signOffAudit.actorName}.`
          : "Launch owner sign-off is still pending.",
        evidence: signOffAudit?.createdAt
      },
      {
        id: "policy_remediation_evidence",
        label: "Policy remediation evidence",
        status: policyRemediationEvidence.openViolations === 0 ? "complete" : "open",
        message: policyRemediationEvidence.openViolations
          ? `${policyRemediationEvidence.openViolations} open policy violation(s) require resolution before launch sign-off.`
          : "All recorded policy violations are resolved for launch sign-off.",
        evidence: `${policyRemediationEvidence.activeWorkOrders} active work order(s); ${policyRemediationEvidence.completedWorkOrders} completed; ${policyRemediationEvidence.resolvedViolations} resolved violation(s)`
      },
      {
        id: "audit_integrity_chain",
        label: "Audit integrity chain",
        status: auditIntegrity.valid ? "complete" : "open",
        message: auditIntegrity.valid
          ? `${auditIntegrity.sealedEntries}/${auditIntegrity.totalEntries} audit event(s) are sealed.`
          : `Audit integrity failed: ${auditIntegrity.firstInvalidReason ?? "invalid chain"}.`,
        evidence: auditIntegrity.latestHash
      },
      ...snapshot.customerSuccessPlan.milestones.slice(0, 4).map((milestone) => ({
        id: `success_${milestone.id}`,
        label: milestone.title,
        status: milestone.status,
        message: milestone.note ?? `Owner: ${milestone.ownerRole.replace(/_/g, " ")}`,
        evidence: milestone.completedAt ?? milestone.dueAt
      }))
    ],
    auditTrail: launchAudit.slice(0, 12),
    aiSafetySummary: {
      total: aiEvaluations.length,
      needsReview: aiEvaluations.filter((evaluation) => evaluation.status === "needs_review").length,
      blocked: aiEvaluations.filter((evaluation) => evaluation.status === "blocked").length,
      highRisk: aiEvaluations.filter((evaluation) => evaluation.riskLevel === "high").length
    },
    reviewQueueSummary: {
      open: activeReviewTasks.length,
      overdue: overdueReviewTasks.length,
      urgent: urgentReviewTasks.length
    },
    policyRemediationEvidence,
    auditIntegrity,
    exportSummary: {
      reportExports: snapshot.reportExports.length,
      latestExportAt: latestExport?.completedAt ?? latestExport?.createdAt
    },
    recommendedActions
  };
}

function uniqueStrings(items: string[]): string[] {
  return Array.from(new Set(items.filter((item) => item.trim().length > 0)));
}
