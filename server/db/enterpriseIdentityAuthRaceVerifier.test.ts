import { describe, expect, it } from "vitest";
import {
  evaluateEnterpriseIdentityAuthRaceEvidence,
  type EnterpriseIdentityAuthRaceEvidence
} from "./enterpriseIdentityAuthRaceVerifier";

const passingEvidence: EnterpriseIdentityAuthRaceEvidence = {
  scenarios: [
    {
      authErrorStatus: 409,
      authRejected: true,
      invitationStatus: undefined,
      lockObserved: true,
      name: "sso_after_deprovision",
      sessionCount: 0,
      userDeprovisionedAtPresent: true,
      userStatus: "deprovisioned"
    },
    {
      authErrorStatus: 409,
      authRejected: true,
      invitationStatus: "pending",
      lockObserved: true,
      name: "invitation_accept_after_deprovision",
      sessionCount: 0,
      userDeprovisionedAtPresent: true,
      userStatus: "deprovisioned"
    },
    {
      authErrorStatus: 409,
      authRejected: true,
      invitationStatus: undefined,
      lockObserved: true,
      name: "invitation_create_after_role_revoke",
      roleCount: 0,
      sessionCount: 1,
      userDeprovisionedAtPresent: false,
      userStatus: "active"
    }
  ]
};

describe("enterprise identity auth race verifier", () => {
  it("accepts only a lock-observed PostgreSQL race that preserves deprovision authority", () => {
    expect(evaluateEnterpriseIdentityAuthRaceEvidence(passingEvidence)).toEqual({
      failures: [],
      valid: true
    });
  });

  it.each([
    ["lock_not_observed", { lockObserved: false }],
    ["auth_write_not_rejected", { authRejected: false }],
    ["auth_write_not_conflict", { authErrorStatus: 500 }],
    ["user_reactivated", { userStatus: "active" }],
    ["deprovision_timestamp_missing", { userDeprovisionedAtPresent: false }],
    ["session_issued", { sessionCount: 1 }]
  ] as const)("rejects the %s negative fixture", (failure, patch) => {
    const evidence: EnterpriseIdentityAuthRaceEvidence = {
      scenarios: passingEvidence.scenarios.map((scenario, index) =>
        index === 0 ? { ...scenario, ...patch } : scenario
      )
    };

    expect(evaluateEnterpriseIdentityAuthRaceEvidence(evidence)).toEqual({
      failures: [`sso_after_deprovision:${failure}`],
      valid: false
    });
  });

  it("rejects an invitation lifecycle change that escaped the failed auth transaction", () => {
    const evidence: EnterpriseIdentityAuthRaceEvidence = {
      scenarios: passingEvidence.scenarios.map((scenario) =>
        scenario.name === "invitation_accept_after_deprovision"
          ? { ...scenario, invitationStatus: "accepted" }
          : scenario
      )
    };

    expect(evaluateEnterpriseIdentityAuthRaceEvidence(evidence)).toEqual({
      failures: [
        "invitation_accept_after_deprovision:invitation_lifecycle_changed"
      ],
      valid: false
    });
  });

  it("requires both SSO and invitation acceptance race scenarios", () => {
    expect(evaluateEnterpriseIdentityAuthRaceEvidence({
      scenarios: [passingEvidence.scenarios[0]!]
    })).toEqual({
      failures: [
        "invitation_accept_after_deprovision:scenario_missing",
        "invitation_create_after_role_revoke:scenario_missing"
      ],
      valid: false
    });
  });

  it("rejects a role-revocation race that still creates the invitation", () => {
    const evidence: EnterpriseIdentityAuthRaceEvidence = {
      scenarios: passingEvidence.scenarios.map((scenario) =>
        scenario.name === "invitation_create_after_role_revoke"
          ? { ...scenario, invitationStatus: "pending", roleCount: 1 }
          : scenario
      )
    };

    expect(evaluateEnterpriseIdentityAuthRaceEvidence(evidence)).toEqual({
      failures: [
        "invitation_create_after_role_revoke:role_not_revoked",
        "invitation_create_after_role_revoke:invitation_created"
      ],
      valid: false
    });
  });
});
