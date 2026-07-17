import { describe, expect, it } from "vitest";
import {
  evaluateLegacyInvitationCredentialCutoverEvidence,
  type LegacyInvitationCredentialCutoverEvidence
} from "./legacyInvitationCredentialCutoverVerifier";

function passingEvidence(): LegacyInvitationCredentialCutoverEvidence {
  return {
    forceRowLevelSecurity: true,
    migrationExecuted: true,
    tenants: [
      {
        credentialReissueRequired: true,
        credentialRevocationReason: "legacy_acceptance_code_entropy_cutover",
        status: "revoked",
        tenantLabel: "tenant_a",
        visibleFixtureCount: 1
      },
      {
        credentialReissueRequired: true,
        credentialRevocationReason: "legacy_acceptance_code_entropy_cutover",
        status: "revoked",
        tenantLabel: "tenant_b",
        visibleFixtureCount: 1
      }
    ]
  };
}

describe("legacy invitation credential cutover verifier", () => {
  it("accepts only a two-tenant cutover with FORCE RLS restored", () => {
    expect(evaluateLegacyInvitationCredentialCutoverEvidence(passingEvidence())).toEqual({
      failures: [],
      valid: true
    });
  });

  it.each([
    ["migration_not_executed", (evidence: LegacyInvitationCredentialCutoverEvidence) => {
      evidence.migrationExecuted = false;
    }],
    ["force_rls_not_restored", (evidence: LegacyInvitationCredentialCutoverEvidence) => {
      evidence.forceRowLevelSecurity = false;
    }],
    ["tenant_visibility_not_isolated", (evidence: LegacyInvitationCredentialCutoverEvidence) => {
      evidence.tenants[0]!.visibleFixtureCount = 2;
    }],
    ["legacy_credential_still_pending", (evidence: LegacyInvitationCredentialCutoverEvidence) => {
      evidence.tenants[1]!.status = "pending";
    }],
    ["credential_reissue_not_required", (evidence: LegacyInvitationCredentialCutoverEvidence) => {
      evidence.tenants[0]!.credentialReissueRequired = false;
    }],
    ["credential_revocation_reason_missing", (evidence: LegacyInvitationCredentialCutoverEvidence) => {
      evidence.tenants[1]!.credentialRevocationReason = null;
    }]
  ])("rejects %s evidence", (_name, mutate) => {
    const evidence = passingEvidence();
    mutate(evidence);

    const result = evaluateLegacyInvitationCredentialCutoverEvidence(evidence);

    expect(result.valid).toBe(false);
    expect(result.failures).toContain(_name);
  });
});
