import type {
  AuditIntegrityReport,
  AuditLogEntry,
  EnterpriseRiskRegister,
  EnterpriseRiskRemediationPlan,
  EnterpriseSnapshot,
  LaunchApprovalGate,
  LaunchApprovalGateRequirement,
  PolicyRemediationEvidence
} from "./types";

export interface LocalLaunchApprovalGateInput {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  riskRegister: EnterpriseRiskRegister;
  riskRemediationPlan?: EnterpriseRiskRemediationPlan;
  policyRemediationEvidence: PolicyRemediationEvidence;
  auditIntegrity: AuditIntegrityReport;
}

function uniqueLocalStrings(values: string[]): string[] {
  return Array.from(new Set(values.filter(Boolean)));
}

export function buildLocalLaunchApprovalGate(
  input: LocalLaunchApprovalGateInput
): LaunchApprovalGate {
  const {
    snapshot,
    auditLog,
    riskRegister,
    riskRemediationPlan,
    policyRemediationEvidence,
    auditIntegrity
  } = input;
  const signOffAudit = auditLog.find((entry) => entry.action === "tenant.launch.signed_off");
  const activationAudit = auditLog.find((entry) => entry.action === "tenant.launch.activated");
  const warningsAcknowledged = Boolean(
    signOffAudit?.metadata?.warningsAcknowledged ?? activationAudit?.metadata?.warningsAcknowledged
  );
  const criticalRisksAcknowledged = Boolean(signOffAudit?.metadata?.criticalRisksAcknowledged);
  const launchBlockers = snapshot.launchReadiness.checks.filter(
    (check) => check.blocking && check.status === "blocked"
  );
  const warningChecks = snapshot.launchReadiness.checks.filter(
    (check) => check.status === "warning"
  );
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
      status: "met",
      ownerRole: "owner",
      message:
        `${auditIntegrity.sealedEntries}/${auditIntegrity.totalEntries} ` +
        "audit event(s) are tracked for integrity evidence.",
      evidence: auditIntegrity.latestHash
    },
    {
      id: "warning_acknowledgement",
      label: "Warning gate acknowledgement",
      status: snapshot.launchReadiness.warnings === 0 || warningsAcknowledged ? "met" : "required",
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
        : snapshot.tenant.status !== "active" ||
            launchBlockers.length > 0 ||
            (riskRegister.critical > 0 && remediationActions === 0)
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

  return {
    status,
    requiredApproverRoles,
    criticalRisks: riskRegister.critical,
    launchBlockers: launchBlockers.length,
    remediationActions,
    warnings: snapshot.launchReadiness.warnings,
    requirements,
    recommendedActions: uniqueLocalStrings([
      ...requirements
        .filter((requirement) => requirement.status !== "met")
        .map((requirement) => requirement.message),
      ...(policyRemediationEvidence.unresolvedWithoutWorkOrder
        ? ["Create remediation work orders for policy violations that do not have active owners."]
        : []),
      ...riskRegister.topRisks.map((risk) => risk.recommendedAction)
    ]).slice(0, 8)
  };
}
