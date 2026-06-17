import { describe, expect, it } from "vitest";
import { buildLocalLaunchApprovalGate } from "./enterpriseLocalLaunchApprovalGate";
import { buildLocalPolicyRemediationEvidence } from "./enterpriseLocalPolicyRemediation";
import { buildLocalAuditIntegrityReport } from "./enterpriseLocalReports";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseRiskRegister,
  EnterpriseRiskRemediationPlan,
  EnterpriseSnapshot,
  PolicyViolation
} from "./types";

function cloneEnterpriseSnapshot(): EnterpriseSnapshot {
  return JSON.parse(JSON.stringify(enterpriseSnapshot)) as EnterpriseSnapshot;
}

function buildCriticalRiskRegister(snapshot: EnterpriseSnapshot): EnterpriseRiskRegister {
  return {
    tenantId: snapshot.tenant.id,
    generatedAt: "2026-06-16T12:00:00.000Z",
    total: 1,
    critical: 1,
    warning: 0,
    info: 0,
    open: 1,
    watch: 0,
    resolved: 0,
    topRisks: [
      {
        id: "risk_launch_policy",
        category: "policy",
        severity: "critical",
        status: "open",
        title: "Launch governance evidence required",
        message: "Open launch governance evidence must be accepted by the owner.",
        evidence: "District launch approval packet",
        ownerRole: "owner",
        recommendedAction: "Attach owner-approved launch governance evidence.",
        detectedAt: "2026-06-16T12:00:00.000Z"
      }
    ],
    items: []
  };
}

function buildRiskRemediationPlan(
  snapshot: EnterpriseSnapshot
): EnterpriseRiskRemediationPlan {
  return {
    tenantId: snapshot.tenant.id,
    generatedAt: "2026-06-16T12:05:00.000Z",
    createdById: "user_owner",
    createdByName: "Owner",
    selectedRiskCount: 1,
    critical: 1,
    warning: 0,
    info: 0,
    notificationsCreated: 1,
    recommendedSequence: ["Attach owner-approved launch governance evidence."],
    actions: [
      {
        riskId: "risk_launch_policy",
        category: "policy",
        severity: "critical",
        status: "open",
        title: "Launch governance evidence required",
        ownerRole: "owner",
        entityType: "policy",
        entityId: "policy_launch_governance",
        recommendedAction: "Attach owner-approved launch governance evidence."
      }
    ],
    note: "Owner reviewed remediation path."
  };
}

describe("enterprise local launch approval gate", () => {
  it("blocks launch sign-off when activation, blockers, risk evidence, and policy evidence are unresolved", () => {
    const snapshot = cloneEnterpriseSnapshot();
    const openPolicyViolation: PolicyViolation = {
      id: "violation_launch_gate_policy",
      tenantId: snapshot.tenant.id,
      decisionId: "decision_launch_gate_policy",
      action: "source.import",
      severity: "critical",
      status: "open",
      actorId: "user_teacher",
      actorName: "Teacher",
      entityType: "source",
      entityId: "source_launch_packet",
      reasons: ["Imported source needs launch approval evidence."],
      createdAt: "2026-06-16T11:00:00.000Z"
    };
    const auditLog: AuditLogEntry[] = [];
    snapshot.tenant.status = "implementation";
    snapshot.policyViolations = [openPolicyViolation];
    snapshot.launchReadiness = {
      ready: false,
      generatedAt: "2026-06-16T12:00:00.000Z",
      blockers: 1,
      warnings: 1,
      requiredSteps: 2,
      completedRequiredSteps: 0,
      checks: [
        {
          id: "approval_packet",
          category: "tenant_setup",
          title: "Approval packet",
          status: "blocked",
          blocking: true,
          message: "Owner approval packet has not been attached."
        },
        {
          id: "billing_warning",
          category: "capacity",
          title: "Billing review",
          status: "warning",
          blocking: false,
          message: "Billing review should be acknowledged before rollout."
        }
      ]
    };

    const gate = buildLocalLaunchApprovalGate({
      snapshot,
      auditLog,
      riskRegister: buildCriticalRiskRegister(snapshot),
      policyRemediationEvidence: buildLocalPolicyRemediationEvidence(snapshot, auditLog),
      auditIntegrity: buildLocalAuditIntegrityReport(auditLog)
    });

    expect(gate.status).toBe("blocked");
    expect(gate.requiredApproverRoles).toEqual(
      expect.arrayContaining(["owner", "school_admin"])
    );
    expect(gate.criticalRisks).toBe(1);
    expect(gate.launchBlockers).toBe(1);
    expect(gate.remediationActions).toBe(0);
    expect(gate.requirements).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "tenant_activation", status: "blocked" }),
        expect.objectContaining({ id: "launch_blockers_clear", status: "blocked" }),
        expect.objectContaining({ id: "risk_remediation_plan", status: "blocked" }),
        expect.objectContaining({ id: "policy_remediation_evidence", status: "blocked" }),
        expect.objectContaining({ id: "owner_signoff", status: "blocked" })
      ])
    );
    expect(gate.recommendedActions).toContain(
      "Tenant must be activated before owner launch sign-off."
    );
  });

  it("clears launch sign-off when activation, acknowledgements, remediation, and policy evidence are complete", () => {
    const snapshot = cloneEnterpriseSnapshot();
    const auditLog: AuditLogEntry[] = [
      {
        id: "audit_launch_activated",
        tenantId: snapshot.tenant.id,
        actorId: "user_owner",
        actorName: "Owner",
        actorRoles: ["owner"],
        action: "tenant.launch.activated",
        entityType: "enterprise",
        createdAt: "2026-06-16T12:05:00.000Z",
        metadata: {
          warningsAcknowledged: true
        },
        hash: "hash_launch_activated"
      },
      {
        id: "audit_launch_signed_off",
        tenantId: snapshot.tenant.id,
        actorId: "user_owner",
        actorName: "Owner",
        actorRoles: ["owner"],
        action: "tenant.launch.signed_off",
        entityType: "enterprise",
        createdAt: "2026-06-16T12:10:00.000Z",
        metadata: {
          warningsAcknowledged: true,
          criticalRisksAcknowledged: true
        },
        hash: "hash_launch_signed_off"
      }
    ];
    snapshot.tenant.status = "active";
    snapshot.policyViolations = [];
    snapshot.launchReadiness = {
      ready: true,
      generatedAt: "2026-06-16T12:00:00.000Z",
      blockers: 0,
      warnings: 1,
      requiredSteps: 2,
      completedRequiredSteps: 2,
      checks: [
        {
          id: "identity_security",
          category: "identity_security",
          title: "Staff identity security",
          status: "passed",
          blocking: true,
          message: "Staff SSO is connected and enforced."
        },
        {
          id: "billing_warning",
          category: "capacity",
          title: "Billing review",
          status: "warning",
          blocking: false,
          message: "Billing warning was acknowledged by the launch owner."
        }
      ]
    };

    const gate = buildLocalLaunchApprovalGate({
      snapshot,
      auditLog,
      riskRegister: buildCriticalRiskRegister(snapshot),
      riskRemediationPlan: buildRiskRemediationPlan(snapshot),
      policyRemediationEvidence: buildLocalPolicyRemediationEvidence(snapshot, auditLog),
      auditIntegrity: buildLocalAuditIntegrityReport(auditLog)
    });

    expect(gate.status).toBe("clear");
    expect(gate.requiredApproverRoles).toEqual([]);
    expect(gate.criticalRisks).toBe(1);
    expect(gate.launchBlockers).toBe(0);
    expect(gate.remediationActions).toBe(1);
    expect(gate.warnings).toBe(1);
    expect(gate.requirements.every((requirement) => requirement.status === "met")).toBe(true);
    expect(gate.requirements).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "warning_acknowledgement", status: "met" }),
        expect.objectContaining({ id: "critical_risk_owner_acknowledgement", status: "met" }),
        expect.objectContaining({ id: "owner_signoff", evidence: "2026-06-16T12:10:00.000Z" })
      ])
    );
  });
});
