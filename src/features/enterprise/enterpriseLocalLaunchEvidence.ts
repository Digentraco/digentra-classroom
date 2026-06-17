import type {
  AiSafetyEvaluationSummary,
  AuditIntegrityReport,
  AuditLogEntry,
  EnterpriseSnapshot,
  LaunchApprovalGate,
  LaunchEvidencePacket,
  PolicyRemediationEvidence,
  ReviewTaskQueueSummary
} from "./types";

export interface LocalLaunchEvidencePacketInput {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  approvalGate: LaunchApprovalGate;
  policyRemediationEvidence: PolicyRemediationEvidence;
  auditIntegrity: AuditIntegrityReport;
  reviewQueue: ReviewTaskQueueSummary;
  aiSafety: AiSafetyEvaluationSummary;
}

function uniqueLaunchEvidenceStrings(items: string[]): string[] {
  return Array.from(new Set(items.filter((item) => item.trim().length > 0)));
}

export function buildLocalLaunchEvidencePacket(
  input: LocalLaunchEvidencePacketInput
): LaunchEvidencePacket {
  const {
    snapshot,
    auditLog,
    approvalGate,
    policyRemediationEvidence,
    auditIntegrity,
    reviewQueue,
    aiSafety
  } = input;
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
  const warningsAcknowledged = Boolean(
    signOffAudit?.metadata?.warningsAcknowledged ?? activationAudit?.metadata?.warningsAcknowledged
  );
  const criticalRisksAcknowledged = Boolean(signOffAudit?.metadata?.criticalRisksAcknowledged);
  const openMilestones = snapshot.customerSuccessPlan.milestones.filter(
    (milestone) => milestone.status !== "completed"
  );
  const blockedMilestones = openMilestones.filter((milestone) => milestone.status === "blocked");
  const nextMilestone =
    openMilestones.find((milestone) => milestone.status === "in_progress") ?? openMilestones[0];
  const launchStatus: LaunchEvidencePacket["launchStatus"] = signOffAudit
    ? "signed_off"
    : approvalGate.status === "blocked"
      ? "blocked"
      : snapshot.launchReadiness.warnings > 0 && !warningsAcknowledged
        ? "warning_ack_required"
        : "ready_for_signoff";
  const ownerSignOffStatus: LaunchEvidencePacket["ownerSignOff"]["status"] = signOffAudit
    ? "signed_off"
    : launchStatus === "ready_for_signoff"
      ? "ready"
      : "not_ready";
  const latestExport = snapshot.reportExports[0];
  const recommendedActions = uniqueLaunchEvidenceStrings([
    ...(!snapshot.launchReadiness.ready
      ? snapshot.launchReadiness.checks
          .filter((check) => check.status === "blocked")
          .map((check) => check.message)
      : []),
    ...(snapshot.tenant.status !== "active"
      ? ["Activate the tenant after launch gates are clear."]
      : []),
    ...(snapshot.launchReadiness.warnings > 0 && !warningsAcknowledged
      ? ["Acknowledge launch warning gates before owner sign-off."]
      : []),
    ...(policyRemediationEvidence.openViolations
      ? ["Resolve open policy remediation evidence before owner launch sign-off."]
      : []),
    ...(policyRemediationEvidence.unresolvedWithoutWorkOrder
      ? ["Assign remediation work orders to open policy violations without active owners."]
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
      warningsAcknowledged,
      criticalRisksAcknowledged
    },
    approvalGate,
    customerSuccessHandoff: {
      ownerName: snapshot.customerSuccessPlan.ownerName,
      lifecycleStage: snapshot.customerSuccessPlan.lifecycleStage,
      openMilestones: openMilestones.length,
      blockedMilestones: blockedMilestones.length,
      nextMilestone: nextMilestone?.title,
      recommendedActions: uniqueLaunchEvidenceStrings([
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
        status: snapshot.tenant.status === "active" ? "complete" as const : "open" as const,
        message:
          snapshot.tenant.status === "active"
            ? "Tenant is active for school rollout."
            : "Tenant is still in implementation mode.",
        evidence: activationAudit?.createdAt
      },
      {
        id: "owner_signoff",
        label: "Launch owner sign-off",
        status: signOffAudit ? "complete" as const : "open" as const,
        message: signOffAudit
          ? `Signed off by ${signOffAudit.actorName}.`
          : "Launch owner sign-off is still pending.",
        evidence: signOffAudit?.createdAt
      },
      {
        id: "policy_remediation_evidence",
        label: "Policy remediation evidence",
        status: policyRemediationEvidence.openViolations === 0 ? "complete" as const : "open" as const,
        message: policyRemediationEvidence.openViolations
          ? `${policyRemediationEvidence.openViolations} open policy violation(s) require resolution before launch sign-off.`
          : "All recorded policy violations are resolved for launch sign-off.",
        evidence: `${policyRemediationEvidence.activeWorkOrders} active work order(s); ${policyRemediationEvidence.completedWorkOrders} completed; ${policyRemediationEvidence.resolvedViolations} resolved violation(s)`
      },
      {
        id: "audit_integrity_chain",
        label: "Audit integrity chain",
        status: "complete" as const,
        message: `${auditIntegrity.sealedEntries}/${auditIntegrity.totalEntries} audit event(s) are tracked for integrity evidence.`,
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
      total: aiSafety.total,
      needsReview: aiSafety.needsReview,
      blocked: aiSafety.blocked,
      highRisk: aiSafety.highRisk
    },
    reviewQueueSummary: {
      open: reviewQueue.open + reviewQueue.inProgress + reviewQueue.overdue,
      overdue: reviewQueue.overdue,
      urgent: reviewQueue.urgent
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
