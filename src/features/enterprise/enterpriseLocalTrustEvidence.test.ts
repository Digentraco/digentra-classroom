import { describe, expect, it } from "vitest";
import {
  buildLocalTrustEvidencePacket,
  buildLocalTrustEvidenceScore,
  localTrustReadinessPenalty,
  localTrustStatusFromControls
} from "./enterpriseLocalTrustEvidence";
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
import type { EnterpriseSnapshot, EnterpriseTrustEvidencePacket } from "./types";

function trustControl(
  id: string,
  status: EnterpriseTrustEvidencePacket["controls"][number]["status"]
): EnterpriseTrustEvidencePacket["controls"][number] {
  return {
    id,
    label: id,
    category: "security",
    status,
    ownerRole: "owner",
    evidence: [`${id} evidence`]
  };
}

describe("enterprise local trust evidence", () => {
  it("derives trust status from the most severe control state", () => {
    expect(localTrustStatusFromControls([trustControl("ready", "met")])).toBe("ready");
    expect(
      localTrustStatusFromControls([
        trustControl("ready", "met"),
        trustControl("attention", "needs_attention")
      ])
    ).toBe("needs_attention");
    expect(
      localTrustStatusFromControls([
        trustControl("attention", "needs_attention"),
        trustControl("blocked", "blocked")
      ])
    ).toBe("blocked");
  });

  it("applies readiness penalties consistently across trust evidence summaries", () => {
    expect(localTrustReadinessPenalty("ready", 10, 4)).toBe(0);
    expect(localTrustReadinessPenalty("needs_attention", 10, 4)).toBe(4);
    expect(localTrustReadinessPenalty("blocked", 10, 4)).toBe(10);
  });

  it("scores trust evidence with capped policy and roster penalties", () => {
    const score = buildLocalTrustEvidenceScore({
      controls: [
        trustControl("audit", "met"),
        trustControl("identity", "needs_attention"),
        trustControl("incident", "blocked")
      ],
      openPolicyViolations: 8,
      openRosterImportIssues: 7,
      degradedServices: 2,
      downServices: 1,
      continuityStatus: "needs_attention",
      legalPrivacyStatus: "blocked",
      supportSlaStatus: "needs_attention",
      accessibilityStatus: "ready"
    });

    expect(score).toBe(27);
  });

  it("never returns a trust score outside the 0-100 range", () => {
    expect(
      buildLocalTrustEvidenceScore({
        controls: [trustControl("ready", "met")],
        openPolicyViolations: 0,
        openRosterImportIssues: 0,
        degradedServices: 0,
        downServices: 0,
        continuityStatus: "ready",
        legalPrivacyStatus: "ready",
        supportSlaStatus: "ready",
        accessibilityStatus: "ready"
      })
    ).toBe(100);

    expect(
      buildLocalTrustEvidenceScore({
        controls: [
          trustControl("blocked_1", "blocked"),
          trustControl("blocked_2", "blocked"),
          trustControl("blocked_3", "blocked")
        ],
        openPolicyViolations: 99,
        openRosterImportIssues: 99,
        degradedServices: 10,
        downServices: 10,
        continuityStatus: "blocked",
        legalPrivacyStatus: "blocked",
        supportSlaStatus: "blocked",
        accessibilityStatus: "blocked"
      })
    ).toBe(0);
  });

  it("builds a trust evidence packet from explicit snapshot and summary inputs", () => {
    const snapshot = JSON.parse(JSON.stringify(enterpriseSnapshot)) as EnterpriseSnapshot;
    const policyRemediationEvidence = buildLocalPolicyRemediationEvidence(snapshot, []);
    const serviceHealthSummary = buildLocalEnterpriseServiceHealthSummary(snapshot);
    const continuitySummary = buildLocalEnterpriseContinuitySummary(snapshot);
    const legalPrivacySummary = buildLocalEnterpriseLegalPrivacySummary(snapshot);
    const supportSlaSummary = buildLocalEnterpriseSupportSlaSummary(snapshot);
    const accessibilitySummary = buildLocalEnterpriseAccessibilitySummary(snapshot);

    const packet = buildLocalTrustEvidencePacket({
      snapshot,
      auditIntegrity: buildLocalAuditIntegrityReport([]),
      policyRemediationEvidence,
      serviceHealthSummary,
      continuitySummary,
      legalPrivacySummary,
      supportSlaSummary,
      accessibilitySummary
    });

    expect(packet.tenantId).toBe(snapshot.tenant.id);
    expect(packet.controls.map((control) => control.id)).toEqual(
      expect.arrayContaining([
        "audit_integrity",
        "sso_claim_mapping",
        "policy_remediation",
        "platform_service_health",
        "launch_readiness"
      ])
    );
    expect(packet.sections.map((section) => section.heading)).toEqual(
      expect.arrayContaining([
        "Identity and Access",
        "Governance and Policy",
        "Operations and Incident Response",
        "Data and Privacy"
      ])
    );
    expect(packet.score).toBe(
      buildLocalTrustEvidenceScore({
        controls: packet.controls,
        openPolicyViolations: policyRemediationEvidence.openViolations,
        openRosterImportIssues: packet.rosterSummary.openImportIssues,
        degradedServices: serviceHealthSummary.degraded,
        downServices: serviceHealthSummary.down,
        continuityStatus: continuitySummary.status,
        legalPrivacyStatus: legalPrivacySummary.status,
        supportSlaStatus: supportSlaSummary.status,
        accessibilityStatus: accessibilitySummary.status
      })
    );
    expect(packet.identitySummary.enabledClaimMappings).toBe(
      snapshot.ssoClaimMappings.filter((mapping) => mapping.status === "enabled").length
    );
    expect(packet.operationsSummary.serviceHealthStatus).toBe(serviceHealthSummary.status);
    expect(packet.accessibilitySummary.status).toBe(accessibilitySummary.status);
  });
});
