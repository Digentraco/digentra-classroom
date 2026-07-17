import fs from "node:fs";
import { describe, expect, it } from "vitest";
import {
  validateInvitationAcceptSideEffectPolicyOwnership
} from "../../scripts/verify/enterprise-route-side-effect-policy-contract.mjs";

const policy = JSON.parse(
  fs.readFileSync("server/api/enterprise-route-side-effect-policy.json", "utf8")
);
const routeSource = fs.readFileSync("server/api/enterpriseIdentityAccessRoutes.ts", "utf8");
const helperSource = fs.readFileSync(
  "server/enterprise/enterpriseInvitationAcceptIdempotency.ts",
  "utf8"
);

describe("enterprise invitation acceptance side-effect policy ownership", () => {
  it("binds the route classification to its PostgreSQL exact-replay helper", () => {
    expect(
      validateInvitationAcceptSideEffectPolicyOwnership({
        helperSource,
        policy,
        routeSource
      })
    ).toEqual([]);
  });

  it("rejects misclassification and removal of either runtime ownership edge", () => {
    const misclassifiedPolicy = structuredClone(policy);
    for (const group of misclassifiedPolicy.groups) {
      group.operations = group.operations.filter(
        (operation: string) => operation !== "postApiEnterpriseAuthAcceptInvitation"
      );
    }
    misclassifiedPolicy.groups.find(
      (group: { id: string }) => group.id === "signed-session-bootstrap"
    ).operations.push("postApiEnterpriseAuthAcceptInvitation");

    expect(
      validateInvitationAcceptSideEffectPolicyOwnership({
        helperSource,
        policy: misclassifiedPolicy,
        routeSource
      })
    ).toContain("invitation_accept_idempotency_policy_owner_missing");
    expect(
      validateInvitationAcceptSideEffectPolicyOwnership({
        helperSource,
        policy,
        routeSource: routeSource.replace(
          "runEnterpriseInvitationAcceptIdempotency({",
          "runInvitationAcceptWithoutIdempotency({"
        )
      })
    ).toContain("invitation_accept_idempotency_route_owner_missing");
    expect(
      validateInvitationAcceptSideEffectPolicyOwnership({
        helperSource: helperSource.replace(
          "export async function runEnterpriseInvitationAcceptIdempotency",
          "export async function runInvitationAcceptWithoutIdempotency"
        ),
        policy,
        routeSource
      })
    ).toContain("invitation_accept_idempotency_helper_owner_missing");
  });
});
