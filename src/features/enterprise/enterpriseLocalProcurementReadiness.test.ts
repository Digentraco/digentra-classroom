import { describe, expect, it } from "vitest";
import {
  buildLocalProcurementReadinessPacket,
  localProcurementEvidenceStatus,
  localProcurementStatusFromItems
} from "./enterpriseLocalProcurementReadiness";
import { buildLocalTrustEvidencePacket } from "./enterpriseLocalTrustEvidence";
import { buildLocalAuditIntegrityReport } from "./enterpriseLocalReports";
import { buildLocalPolicyRemediationEvidence } from "./enterpriseLocalPolicyRemediation";
import {
  buildLocalEnterpriseAccessibilitySummary,
  buildLocalEnterpriseContinuitySummary,
  buildLocalEnterpriseLegalPrivacySummary,
  buildLocalEnterpriseServiceHealthSummary,
  buildLocalEnterpriseSupportSlaSummary
} from "./enterpriseLocalReadModels";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type { EnterpriseProcurementReadinessPacket, EnterpriseSnapshot } from "./types";

function evidenceItem(
  id: string,
  status: EnterpriseProcurementReadinessPacket["evidenceItems"][number]["status"]
): EnterpriseProcurementReadinessPacket["evidenceItems"][number] {
  return {
    id,
    label: id,
    status,
    ownerRole: "owner",
    evidence: [`${id} evidence`]
  };
}

function cloneSnapshot(): EnterpriseSnapshot {
  return JSON.parse(JSON.stringify(enterpriseSnapshot)) as EnterpriseSnapshot;
}

function buildPacketFromSnapshot(snapshot: EnterpriseSnapshot): EnterpriseProcurementReadinessPacket {
  const auditIntegrity = buildLocalAuditIntegrityReport([]);
  const legalPrivacy = buildLocalEnterpriseLegalPrivacySummary(snapshot);
  const accessibility = buildLocalEnterpriseAccessibilitySummary(snapshot);
  const supportSla = buildLocalEnterpriseSupportSlaSummary(snapshot);
  const serviceHealth = buildLocalEnterpriseServiceHealthSummary(snapshot);
  const continuity = buildLocalEnterpriseContinuitySummary(snapshot);
  const trustEvidence = buildLocalTrustEvidencePacket({
    snapshot,
    auditIntegrity,
    policyRemediationEvidence: buildLocalPolicyRemediationEvidence(snapshot, []),
    serviceHealthSummary: serviceHealth,
    continuitySummary: continuity,
    legalPrivacySummary: legalPrivacy,
    supportSlaSummary: supportSla,
    accessibilitySummary: accessibility
  });

  return buildLocalProcurementReadinessPacket({
    snapshot,
    auditIntegrity,
    trustEvidence,
    legalPrivacy,
    accessibility,
    supportSla,
    serviceHealth,
    continuity
  });
}

describe("enterprise local procurement readiness", () => {
  it("derives procurement status from the most severe evidence item", () => {
    expect(localProcurementStatusFromItems([evidenceItem("ready", "ready")])).toBe("ready");
    expect(
      localProcurementStatusFromItems([
        evidenceItem("ready", "ready"),
        evidenceItem("attention", "needs_attention")
      ])
    ).toBe("needs_attention");
    expect(
      localProcurementStatusFromItems([
        evidenceItem("attention", "needs_attention"),
        evidenceItem("blocked", "blocked")
      ])
    ).toBe("blocked");
  });

  it("maps boolean evidence signals to a procurement status", () => {
    expect(localProcurementEvidenceStatus(false, false)).toBe("ready");
    expect(localProcurementEvidenceStatus(false, true)).toBe("needs_attention");
    expect(localProcurementEvidenceStatus(true, false)).toBe("blocked");
    expect(localProcurementEvidenceStatus(true, true)).toBe("blocked");
  });

  it("builds a procurement readiness packet from explicit snapshot and summary inputs", () => {
    const snapshot = cloneSnapshot();
    const packet = buildPacketFromSnapshot(snapshot);

    expect(packet.tenantId).toBe(snapshot.tenant.id);
    expect(packet.tenantName).toBe(snapshot.tenant.name);
    expect(packet.evidenceItems.map((item) => item.id)).toEqual([
      "procurement_trust_evidence",
      "procurement_legal_privacy",
      "procurement_accessibility",
      "procurement_support_sla",
      "procurement_service_health",
      "procurement_continuity",
      "procurement_identity",
      "procurement_data_controls",
      "procurement_audit_integrity"
    ]);
    expect(packet.status).toBe(localProcurementStatusFromItems(packet.evidenceItems));
    expect(packet.score).toBeGreaterThanOrEqual(0);
    expect(packet.score).toBeLessThanOrEqual(100);
    expect(packet.requiredActions.length).toBeLessThanOrEqual(8);
  });

  it("scores procurement readiness with blocked and attention penalties off the trust score", () => {
    const snapshot = cloneSnapshot();
    const packet = buildPacketFromSnapshot(snapshot);

    const blocked = packet.evidenceItems.filter((item) => item.status === "blocked").length;
    const needsAttention = packet.evidenceItems.filter(
      (item) => item.status === "needs_attention"
    ).length;
    const expectedScore = Math.max(
      0,
      Math.min(100, packet.trustEvidenceScore - blocked * 8 - needsAttention * 3)
    );

    expect(packet.score).toBe(expectedScore);
  });
});
