import { describe, expect, it } from "vitest";
import { buildLocalLaunchEvidencePacket } from "./enterpriseLocalLaunchEvidence";
import {
  buildLocalAuditIntegrityReport,
  buildLocalReviewTaskQueueSummary
} from "./enterpriseLocalReports";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type {
  AiSafetyEvaluationSummary,
  AuditLogEntry,
  EnterpriseSnapshot,
  LaunchApprovalGate,
  PolicyRemediationEvidence
} from "./types";

function cloneEnterpriseSnapshot(): EnterpriseSnapshot {
  return JSON.parse(JSON.stringify(enterpriseSnapshot)) as EnterpriseSnapshot;
}

describe("enterprise local launch evidence", () => {
  it("builds launch evidence from explicit inputs without reaching into API state", () => {
    const snapshot = cloneEnterpriseSnapshot();
    const tenantId = snapshot.tenant.id;
    const auditLog: AuditLogEntry[] = [
      {
        id: "audit_workspace_unrelated",
        tenantId,
        actorId: "user_owner",
        actorName: "Owner",
        actorRoles: ["owner"],
        action: "workspace.mode.updated",
        entityType: "workspace",
        createdAt: "2026-06-10T09:00:00.000Z",
        hash: "hash_workspace"
      },
      {
        id: "audit_launch_signed",
        tenantId,
        actorId: "user_owner",
        actorName: "Owner",
        actorRoles: ["owner"],
        action: "tenant.launch.signed_off",
        entityType: "enterprise",
        createdAt: "2026-06-15T09:00:00.000Z",
        metadata: {
          warningsAcknowledged: true,
          criticalRisksAcknowledged: true,
          note: "Launch evidence reviewed."
        },
        hash: "hash_signed"
      },
      {
        id: "audit_launch_activated",
        tenantId,
        actorId: "user_owner",
        actorName: "Owner",
        actorRoles: ["owner"],
        action: "tenant.launch.activated",
        entityType: "enterprise",
        createdAt: "2026-06-15T10:00:00.000Z",
        metadata: {
          warningsAcknowledged: true
        },
        hash: "hash_activated"
      }
    ];
    const approvalGate: LaunchApprovalGate = {
      status: "clear",
      requiredApproverRoles: [],
      criticalRisks: 0,
      launchBlockers: 0,
      remediationActions: 1,
      warnings: snapshot.launchReadiness.warnings,
      requirements: [
        {
          id: "owner_signoff",
          label: "Owner launch sign-off",
          status: "met",
          ownerRole: "owner",
          message: "Signed off by Owner.",
          evidence: "2026-06-15T09:00:00.000Z"
        }
      ],
      recommendedActions: ["Confirm district rollout communications."]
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
    const aiSafety: AiSafetyEvaluationSummary = {
      tenantId,
      generatedAt: "2026-06-15T10:00:00.000Z",
      total: 3,
      cleared: 2,
      needsReview: 1,
      blocked: 0,
      highRisk: 1,
      evaluations: []
    };

    const packet = buildLocalLaunchEvidencePacket({
      snapshot,
      auditLog,
      approvalGate,
      policyRemediationEvidence,
      auditIntegrity: buildLocalAuditIntegrityReport(auditLog),
      reviewQueue: buildLocalReviewTaskQueueSummary(snapshot),
      aiSafety
    });

    expect(packet.tenantId).toBe(tenantId);
    expect(packet.launchStatus).toBe("signed_off");
    expect(packet.ownerSignOff).toMatchObject({
      status: "signed_off",
      signedOffById: "user_owner",
      signedOffByName: "Owner",
      warningsAcknowledged: true,
      criticalRisksAcknowledged: true,
      note: "Launch evidence reviewed."
    });
    expect(packet.auditTrail.map((entry) => entry.id)).toEqual([
      "audit_launch_signed",
      "audit_launch_activated"
    ]);
    expect(packet.aiSafetySummary).toEqual({
      total: 3,
      needsReview: 1,
      blocked: 0,
      highRisk: 1
    });
    expect(packet.policyRemediationEvidence.openViolations).toBe(1);
    expect(packet.evidenceItems.some((item) => item.id === "audit_integrity_chain")).toBe(true);
    expect(packet.recommendedActions).toContain("Confirm district rollout communications.");
    expect(packet.recommendedActions).toContain(
      "Resolve open policy remediation evidence before owner launch sign-off."
    );
  });
});
