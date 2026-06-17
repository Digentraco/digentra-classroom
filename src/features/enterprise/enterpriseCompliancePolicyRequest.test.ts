import { describe, expect, it } from "vitest";
import { buildUpdateCompliancePolicyRuleRequestBody } from "./enterpriseCompliancePolicyRequest";

describe("enterprise compliance policy request", () => {
  it("builds policy rule body without duplicating route id", () => {
    const body = buildUpdateCompliancePolicyRuleRequestBody({
      id: "policy_rule_001",
      status: "enabled",
      effect: "require_approval",
      severity: "critical",
      organizationUnitIds: ["school_001", "", "school_001", "district_001"]
    });

    expect(body).toEqual({
      status: "enabled",
      effect: "require_approval",
      severity: "critical",
      organizationUnitIds: ["school_001", "district_001"]
    });
    expect("id" in body).toBe(false);
  });

  it("omits organization unit scope when no valid units are provided", () => {
    const body = buildUpdateCompliancePolicyRuleRequestBody({
      id: "policy_rule_001",
      status: "disabled",
      effect: "block",
      severity: "warning",
      organizationUnitIds: []
    });

    expect(body.organizationUnitIds).toBeUndefined();
  });

  it("includes policy lifecycle fields when provided", () => {
    const body = buildUpdateCompliancePolicyRuleRequestBody({
      id: "policy_rule_001",
      status: "enabled",
      effect: "allow",
      severity: "info",
      approvalStatus: "approved",
      effectiveAt: " 2026-06-20T09:00:00.000Z ",
      changeSummary: " Restore policy. ",
      rollbackVersion: 2
    });

    expect(body).toMatchObject({
      approvalStatus: "approved",
      changeSummary: "Restore policy.",
      effectiveAt: "2026-06-20T09:00:00.000Z",
      rollbackVersion: 2
    });
  });
});
