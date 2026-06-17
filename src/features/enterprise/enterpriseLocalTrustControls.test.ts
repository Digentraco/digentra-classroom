import { describe, expect, it } from "vitest";
import { buildLocalTrustEvidenceControls } from "./enterpriseLocalTrustControls";
import { buildLocalAuditIntegrityReport } from "./enterpriseLocalReports";
import {
  buildLocalEnterpriseAccessibilitySummary,
  buildLocalEnterpriseContinuitySummary,
  buildLocalEnterpriseLegalPrivacySummary,
  buildLocalEnterpriseServiceHealthSummary,
  buildLocalEnterpriseSupportSlaSummary
} from "./enterpriseLocalReadModels";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type { EnterpriseSnapshot, PolicyRemediationEvidence } from "./types";

function cloneEnterpriseSnapshot(): EnterpriseSnapshot {
  return JSON.parse(JSON.stringify(enterpriseSnapshot)) as EnterpriseSnapshot;
}

describe("enterprise local trust controls", () => {
  it("builds control states from explicit trust evidence inputs", () => {
    const snapshot = cloneEnterpriseSnapshot();
    snapshot.sso = {
      ...snapshot.sso,
      status: "not_connected",
      enforcedForStaff: false
    };
    snapshot.accessReviews = [];
    snapshot.idpDirectoryEventQueue = [
      {
        id: "idp_dead_letter",
        tenantId: snapshot.tenant.id,
        jobId: "idp_job_test",
        providerName: "Okta",
        adapter: "okta_scim",
        trigger: "webhook",
        mode: "dry_run",
        status: "dead_letter",
        users: [],
        deprovisionMissingUsers: true,
        payloadHash: "hash_dead_letter",
        userCount: 0,
        attempts: 3,
        maxAttempts: 3,
        nextAttemptAt: "2026-06-15T12:10:00.000Z",
        lastError: "Directory event could not be mapped.",
        createdAt: "2026-06-15T12:00:00.000Z",
        updatedAt: "2026-06-15T12:05:00.000Z",
        deadLetteredAt: "2026-06-15T12:05:00.000Z"
      }
    ];
    const policyRemediationEvidence: PolicyRemediationEvidence = {
      openViolations: 2,
      criticalOpenViolations: 1,
      resolvedViolations: 0,
      activeWorkOrders: 1,
      completedWorkOrders: 0,
      unresolvedWithoutWorkOrder: 1,
      items: []
    };

    const controls = buildLocalTrustEvidenceControls({
      snapshot,
      auditIntegrity: buildLocalAuditIntegrityReport([]),
      policyRemediationEvidence,
      serviceHealthSummary: buildLocalEnterpriseServiceHealthSummary(snapshot),
      continuitySummary: buildLocalEnterpriseContinuitySummary(snapshot),
      legalPrivacySummary: buildLocalEnterpriseLegalPrivacySummary(snapshot),
      supportSlaSummary: buildLocalEnterpriseSupportSlaSummary(snapshot),
      accessibilitySummary: buildLocalEnterpriseAccessibilitySummary(snapshot)
    });
    const controlById = new Map(controls.map((control) => [control.id, control]));

    expect(controlById.get("sso_claim_mapping")).toMatchObject({
      status: "blocked",
      action: "Connect SSO and enable claim mappings before district rollout."
    });
    expect(controlById.get("idp_directory_sync")).toMatchObject({
      status: "blocked",
      action: "Resolve dead-lettered IdP directory events before rollout expansion."
    });
    expect(controlById.get("access_review")).toMatchObject({
      status: "needs_attention",
      action: "Complete an access review before renewal evidence export."
    });
    expect(controlById.get("policy_remediation")).toMatchObject({
      status: "blocked",
      action: "Resolve policy violations or attach remediation work orders."
    });
  });
});
