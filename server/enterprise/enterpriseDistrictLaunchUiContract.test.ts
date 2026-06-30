import { describe, expect, it } from "vitest";
import {
  assertDistrictLaunchUiBehaviorEvidence,
  validateDistrictLaunchUiBehaviorEvidence
} from "../../scripts/verify/enterprise-district-launch-ui-contract.mjs";

function validDistrictLaunchUiReport() {
  return {
    ok: true,
    results: [
      {
        consoleMessages: [],
        expectedEndpoints: [
          "/api/enterprise/district-launch-console",
          "/api/enterprise/launch-work-orders/launch_work_order_review_triage_001",
          "/api/enterprise/snapshot"
        ],
        forbiddenTextAssertions: [],
        forbiddenTextViolations: [],
        interactionEvidence: {
          actions: [
            "Previous launch work orders page",
            "Next launch work orders page",
            "Start Triage overdue curriculum launch reviews",
            "Block Triage overdue curriculum launch reviews",
            "Complete Triage overdue curriculum launch reviews"
          ],
          proofAssertions: [
            "Start recorded for launch work order.",
            "Launch Work Orders",
            "Owner-tracked rollout work",
            "Triage overdue curriculum launch reviews"
          ]
        },
        name: "desktop-district-launch",
        responseIssues: [],
        responses: [
          {
            path: "/api/enterprise/district-launch-console",
            status: 200
          },
          {
            path: "/api/enterprise/launch-work-orders/launch_work_order_review_triage_001",
            status: 200
          },
          {
            path: "/api/enterprise/snapshot",
            status: 200
          }
        ],
        screenshotPath: "/tmp/enterprise-ui-read-model-district-launch-desktop.png",
        textAssertions: [
          "District Launch Console",
          "Launch Work Orders",
          "Owner-tracked rollout work",
          "Active",
          "Previous",
          "Next"
        ],
        textLength: 2400,
        viewport: {
          height: 1100,
          width: 1440
        }
      }
    ]
  };
}

describe("enterprise District Launch UI contract", () => {
  it("accepts runtime browser evidence for queue controls and launch work-order mutation proof", () => {
    expect(() =>
      assertDistrictLaunchUiBehaviorEvidence(validDistrictLaunchUiReport(), {
        screenshotExists: () => true
      })
    ).not.toThrow();
  });

  it("rejects missing launch work-order mutation endpoint evidence", () => {
    const report = validDistrictLaunchUiReport();
    report.results[0].responses = report.results[0].responses.filter(
      (response) =>
        response.path !== "/api/enterprise/launch-work-orders/launch_work_order_review_triage_001"
    );

    expect(
      validateDistrictLaunchUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("district_launch_ui_expected_endpoint_missing");
  });

  it("rejects missing accessible launch work-order action evidence", () => {
    const report = validDistrictLaunchUiReport();
    report.results[0].interactionEvidence.actions =
      report.results[0].interactionEvidence.actions.filter(
        (action) => action !== "Start Triage overdue curriculum launch reviews"
      );

    expect(
      validateDistrictLaunchUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("district_launch_ui_interaction_action_missing");
  });

  it("rejects missing mutation proof text", () => {
    const report = validDistrictLaunchUiReport();
    report.results[0].interactionEvidence.proofAssertions =
      report.results[0].interactionEvidence.proofAssertions.filter(
        (assertion) => assertion !== "Start recorded for launch work order."
      );

    expect(
      validateDistrictLaunchUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("district_launch_ui_interaction_proof_missing");
  });

  it("rejects missing screenshot evidence", () => {
    expect(
      validateDistrictLaunchUiBehaviorEvidence(validDistrictLaunchUiReport(), {
        screenshotExists: () => false
      })
    ).toContain("district_launch_ui_screenshot_missing");
  });
});
