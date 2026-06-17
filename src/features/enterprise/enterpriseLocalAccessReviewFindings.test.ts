import { describe, expect, it } from "vitest";
import {
  buildLocalAccessReviewFindings,
  privilegedRolesForSnapshot
} from "./enterpriseLocalAccessReviewFindings";
import { enterpriseSnapshot } from "./mockEnterpriseData";

describe("enterprise local access review findings", () => {
  it("identifies privileged roles and builds access review findings from a snapshot", () => {
    const privilegedRoles = privilegedRolesForSnapshot(enterpriseSnapshot);
    const findings = buildLocalAccessReviewFindings(enterpriseSnapshot);

    expect(privilegedRoles.has("owner")).toBe(true);
    expect(privilegedRoles.has("teacher")).toBe(false);
    expect(findings.length).toBeGreaterThan(0);
    expect(findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          issue: "Active session has passed its expiration time.",
          status: "open",
          recommendedAction: expect.stringContaining("Revoke or expire")
        })
      ])
    );
  });
});
