import { describe, expect, it } from "vitest";
import { buildLocalRenewalEvidencePacket } from "./enterpriseLocalRenewalEvidence";
import {
  buildLocalAuditIntegrityReport,
  buildLocalUsageReport
} from "./enterpriseLocalReports";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseRiskRegister,
  EnterpriseRiskRemediationPlan,
  EnterpriseSnapshot,
  PlanLimitEvent,
  PolicyRemediationEvidence,
  PolicyViolation
} from "./types";

function cloneEnterpriseSnapshot(): EnterpriseSnapshot {
  return JSON.parse(JSON.stringify(enterpriseSnapshot)) as EnterpriseSnapshot;
}

describe("enterprise local renewal evidence", () => {
  it("builds renewal evidence from explicit inputs without API state access", () => {
    const snapshot = cloneEnterpriseSnapshot();
    const tenantId = snapshot.tenant.id;
    const blockedLimit: PlanLimitEvent = {
      id: "limit_renewal_blocked",
      tenantId,
      metric: "teacher_seats",
      status: "blocked",
      message: "Teacher seat limit is blocking renewal expansion.",
      currentValue: 32,
      limitValue: 30,
      createdAt: "2026-06-12T10:00:00.000Z"
    };
    const openViolation: PolicyViolation = {
      id: "violation_renewal_open",
      tenantId,
      decisionId: "decision_renewal_open",
      action: "source.import",
      severity: "critical",
      status: "open",
      actorId: "user_teacher",
      actorName: "Teacher",
      entityType: "source",
      entityId: "source_renewal",
      reasons: ["Source import needs approval evidence."],
      createdAt: "2026-06-12T11:00:00.000Z"
    };
    const auditLog: AuditLogEntry[] = [
      {
        id: "audit_renewal_usage",
        tenantId,
        actorId: "user_owner",
        actorName: "Owner",
        actorRoles: ["owner"],
        action: "tenant.health.reviewed",
        entityType: "tenant_health",
        createdAt: "2026-06-12T12:00:00.000Z",
        hash: "hash_renewal_usage"
      }
    ];
    const riskRegister: EnterpriseRiskRegister = {
      tenantId,
      generatedAt: "2026-06-15T12:00:00.000Z",
      total: 1,
      critical: 1,
      warning: 0,
      info: 0,
      open: 1,
      watch: 0,
      resolved: 0,
      topRisks: [
        {
          id: "risk_capacity",
          category: "capacity",
          severity: "critical",
          status: "open",
          title: "Capacity blocker",
          message: "Capacity needs remediation before renewal.",
          evidence: "Teacher seat usage is over plan.",
          ownerRole: "owner",
          recommendedAction: "Approve renewal capacity expansion.",
          detectedAt: "2026-06-12T10:00:00.000Z"
        }
      ],
      items: []
    };
    const riskRemediationPlan: EnterpriseRiskRemediationPlan = {
      tenantId,
      generatedAt: "2026-06-15T12:05:00.000Z",
      createdById: "user_owner",
      createdByName: "Owner",
      selectedRiskCount: 1,
      critical: 1,
      warning: 0,
      info: 0,
      notificationsCreated: 1,
      recommendedSequence: ["Approve renewal capacity expansion."],
      actions: [],
      note: "Renewal risk plan."
    };
    const policyRemediationEvidence: PolicyRemediationEvidence = {
      openViolations: 1,
      criticalOpenViolations: 1,
      resolvedViolations: 2,
      activeWorkOrders: 1,
      completedWorkOrders: 2,
      unresolvedWithoutWorkOrder: 1,
      latestResolutionAt: "2026-06-14T10:00:00.000Z",
      items: []
    };
    snapshot.planLimitEvents = [blockedLimit];
    snapshot.policyViolations = [openViolation];

    const usageReport = buildLocalUsageReport(snapshot, auditLog, {
      periodStart: "2026-06-01T00:00:00.000Z",
      periodEnd: "2026-06-15T00:00:00.000Z"
    });
    const packet = buildLocalRenewalEvidencePacket({
      snapshot,
      usageReport,
      riskRegister,
      riskRemediationPlan,
      policyRemediationEvidence,
      auditIntegrity: buildLocalAuditIntegrityReport(auditLog)
    });

    expect(packet.tenantId).toBe(tenantId);
    expect(packet.periodStart).toBe("2026-06-01T00:00:00.000Z");
    expect(packet.periodEnd).toBe("2026-06-15T00:00:00.000Z");
    expect(packet.readinessStatus).toBe("blocked");
    expect(packet.risks.map((risk) => risk.id)).toEqual(
      expect.arrayContaining([
        "enterprise_risk_capacity",
        "policy_violation_renewal_open",
        "capacity_limit_renewal_blocked"
      ])
    );
    expect(packet.requiredActions).toEqual(
      expect.arrayContaining([
        "Approve renewal capacity expansion.",
        "Resolve open policy remediation evidence before renewal sign-off.",
        "Create remediation work orders for open policy violations without owners."
      ])
    );
    expect(packet.sections.map((section) => section.heading)).toEqual([
      "Enterprise Risk Register",
      "Risk Remediation Evidence",
      "Adoption Evidence",
      "Governance Evidence",
      "Implementation Evidence",
      "Customer Success Evidence"
    ]);
    expect(packet.usageSummary.auditEvents).toBe(1);
    expect(packet.auditIntegrity).toMatchObject({
      totalEntries: 1,
      latestHash: "hash_renewal_usage"
    });
    expect(packet.policyRemediationEvidence.openViolations).toBe(1);
  });
});
