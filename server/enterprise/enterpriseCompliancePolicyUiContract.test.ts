import { describe, expect, it } from "vitest";
import {
  assertCompliancePolicyUiBehaviorEvidence,
  validateCompliancePolicyUiBehaviorEvidence
} from "../../scripts/verify/enterprise-compliance-policy-ui-contract.mjs";

function validCompliancePolicyUiReport() {
  return {
    ok: true,
    results: [
      {
        consoleMessages: [],
        expectedEndpoints: [
          "/api/enterprise/audit-log",
          "/api/enterprise/compliance/policies/policy_ai_generation_preflight",
          "/api/enterprise/snapshot"
        ],
        forbiddenTextAssertions: [],
        forbiddenTextViolations: [],
        interactionEvidence: {
          actions: [
            "Create policy remediation work orders for open violations",
            "Previous policy violations page",
            "Next policy violations page",
            "Set compliance policy effect block",
            "Set compliance policy approval approved",
            "Save Policy"
          ],
          fieldLabels: ["Policy effective date", "Policy change summary"],
          proofAssertions: [
            "Compliance policy was saved.",
            "Policy Remediation Queue",
            "Decision Ledger",
            "Policy Audit"
          ]
        },
        name: "desktop-compliance-policy",
        responseIssues: [],
        responses: [
          {
            path: "/api/enterprise/audit-log",
            status: 200
          },
          {
            path: "/api/enterprise/compliance/policies/policy_ai_generation_preflight",
            status: 200
          },
          {
            path: "/api/enterprise/snapshot",
            status: 200
          }
        ],
        screenshotPath: "/tmp/enterprise-ui-read-model-compliance-policy-desktop.png",
        textAssertions: [
          "Compliance Policy",
          "Policy Remediation Queue",
          "Owner-tracked policy remediation work",
          "Decision Ledger",
          "Previous",
          "Next"
        ],
        textLength: 2600,
        viewport: {
          height: 1100,
          width: 1440
        }
      }
    ]
  };
}

describe("enterprise Compliance Policy UI contract", () => {
  it("accepts runtime browser evidence for policy queue controls and save mutation proof", () => {
    expect(() =>
      assertCompliancePolicyUiBehaviorEvidence(validCompliancePolicyUiReport(), {
        screenshotExists: () => true
      })
    ).not.toThrow();
  });

  it("rejects missing policy save mutation endpoint evidence", () => {
    const report = validCompliancePolicyUiReport();
    report.results[0].responses = report.results[0].responses.filter(
      (response) =>
        response.path !== "/api/enterprise/compliance/policies/policy_ai_generation_preflight"
    );

    expect(
      validateCompliancePolicyUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("compliance_policy_ui_expected_endpoint_missing");
  });

  it("rejects missing accessible policy save action evidence", () => {
    const report = validCompliancePolicyUiReport();
    report.results[0].interactionEvidence.actions =
      report.results[0].interactionEvidence.actions.filter((action) => action !== "Save Policy");

    expect(
      validateCompliancePolicyUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("compliance_policy_ui_interaction_action_missing");
  });

  it("rejects missing policy form field evidence", () => {
    const report = validCompliancePolicyUiReport();
    report.results[0].interactionEvidence.fieldLabels =
      report.results[0].interactionEvidence.fieldLabels.filter(
        (label) => label !== "Policy change summary"
      );

    expect(
      validateCompliancePolicyUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("compliance_policy_ui_interaction_field_missing");
  });

  it("rejects missing mutation proof text", () => {
    const report = validCompliancePolicyUiReport();
    report.results[0].interactionEvidence.proofAssertions =
      report.results[0].interactionEvidence.proofAssertions.filter(
        (assertion) => assertion !== "Compliance policy was saved."
      );

    expect(
      validateCompliancePolicyUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("compliance_policy_ui_interaction_proof_missing");
  });

  it("rejects missing screenshot evidence", () => {
    expect(
      validateCompliancePolicyUiBehaviorEvidence(validCompliancePolicyUiReport(), {
        screenshotExists: () => false
      })
    ).toContain("compliance_policy_ui_screenshot_missing");
  });
});
