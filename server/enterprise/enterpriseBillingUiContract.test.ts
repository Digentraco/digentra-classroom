import { describe, expect, it } from "vitest";
import {
  assertBillingUiBehaviorEvidence,
  validateBillingUiBehaviorEvidence
} from "../../scripts/verify/enterprise-billing-ui-contract.mjs";

function validBillingUiReport() {
  return {
    ok: true,
    results: [
      {
        consoleMessages: [],
        expectedEndpoints: [
          "/api/enterprise/billing/plan",
          "/api/enterprise/snapshot"
        ],
        forbiddenTextAssertions: [],
        forbiddenTextViolations: [],
        interactionEvidence: {
          actions: [
            "Select tenant plan Enterprise",
            "Select billing status Active",
            "Save billing plan"
          ],
          fieldLabels: [
            "Billing owner email",
            "Billing renewal ISO date",
            "Teacher seat limit",
            "Student seat limit"
          ],
          proofAssertions: [
            "Plan and capacity limits were saved.",
            "Tenant Contract",
            "Capacity Usage",
            "Organization Capacity",
            "Limit Events"
          ],
          visibleActions: [
            { action: "Select tenant plan Enterprise", count: 1 },
            { action: "Select billing status Active", count: 1 },
            { action: "Save billing plan", count: 1 }
          ]
        },
        name: "desktop-billing-plan",
        responseIssues: [],
        responses: [
          {
            path: "/api/enterprise/snapshot",
            status: 200
          },
          {
            path: "/api/enterprise/billing/plan",
            status: 200
          }
        ],
        screenshotPath: "/tmp/enterprise-ui-read-model-billing-desktop.png",
        textAssertions: [
          "Billing & Plan",
          "Tenant Contract",
          "Capacity Usage",
          "Organization Capacity",
          "Limit Events"
        ],
        textLength: 2600,
        viewport: {
          height: 1200,
          width: 1440
        }
      }
    ]
  };
}

describe("enterprise Billing UI contract", () => {
  it("accepts runtime browser evidence for billing save coverage", () => {
    expect(() =>
      assertBillingUiBehaviorEvidence(validBillingUiReport(), {
        screenshotExists: () => true
      })
    ).not.toThrow();
  });

  it("rejects missing billing save action evidence", () => {
    const report = validBillingUiReport();
    report.results[0].interactionEvidence.actions =
      report.results[0].interactionEvidence.actions.filter(
        (action) => action !== "Save billing plan"
      );

    expect(
      validateBillingUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("billing_ui_interaction_action_missing");
  });

  it("rejects missing billing field accessibility evidence", () => {
    const report = validBillingUiReport();
    report.results[0].interactionEvidence.fieldLabels =
      report.results[0].interactionEvidence.fieldLabels.filter(
        (field) => field !== "Billing owner email"
      );

    expect(
      validateBillingUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("billing_ui_interaction_field_missing");
  });

  it("rejects missing billing save proof text", () => {
    const report = validBillingUiReport();
    report.results[0].interactionEvidence.proofAssertions =
      report.results[0].interactionEvidence.proofAssertions.filter(
        (assertion) => assertion !== "Plan and capacity limits were saved."
      );

    expect(
      validateBillingUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("billing_ui_interaction_proof_missing");
  });

  it("rejects missing billing API mutation hydration", () => {
    const report = validBillingUiReport();
    report.results[0].responses = report.results[0].responses.filter(
      (response) => response.path !== "/api/enterprise/billing/plan"
    );

    expect(
      validateBillingUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("billing_ui_expected_endpoint_missing");
  });

  it("rejects missing screenshot evidence", () => {
    expect(
      validateBillingUiBehaviorEvidence(validBillingUiReport(), {
        screenshotExists: () => false
      })
    ).toContain("billing_ui_screenshot_missing");
  });

  it("rejects suspiciously short billing page evidence", () => {
    const report = validBillingUiReport();
    report.results[0].textLength = 120;

    expect(
      validateBillingUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("billing_ui_text_too_short");
  });
});
