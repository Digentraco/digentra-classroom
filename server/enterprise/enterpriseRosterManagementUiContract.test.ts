import { describe, expect, it } from "vitest";
import {
  assertRosterManagementUiBehaviorEvidence,
  validateRosterManagementUiBehaviorEvidence
} from "../../scripts/verify/enterprise-roster-management-ui-contract.mjs";

function validRosterManagementUiReport() {
  return {
    ok: true,
    results: [
      {
        consoleMessages: [],
        expectedEndpoints: ["/api/enterprise/audit-log", "/api/enterprise/snapshot"],
        forbiddenTextAssertions: [],
        forbiddenTextViolations: [],
        name: "desktop-roster-management",
        responseIssues: [],
        responses: [
          {
            path: "/api/enterprise/audit-log",
            status: 200
          },
          {
            path: "/api/enterprise/snapshot",
            status: 200
          }
        ],
        interactionEvidence: {
          actions: ["Validate roster import dry run", "Apply roster import"],
          proofAssertions: [
            "Roster import dry run finished.",
            "Roster import was applied or recorded with validation issues.",
            "Latest import",
            "Idempotency key",
            "Payload hash"
          ]
        },
        screenshotPath: "/tmp/enterprise-ui-read-model-roster-management-desktop.png",
        textAssertions: [
          "Roster Management",
          "Bulk Roster Import",
          "Latest import",
          "Idempotency key",
          "Payload hash",
          "Scheduled SIS Sync",
          "Import Issue Queue",
          "Deprovision Access"
        ],
        textLength: 1920,
        viewport: {
          height: 1200,
          width: 1440
        }
      }
    ]
  };
}

describe("enterprise Roster Management UI contract", () => {
  it("accepts runtime browser evidence for import idempotency and deprovision controls", () => {
    expect(() =>
      assertRosterManagementUiBehaviorEvidence(validRosterManagementUiReport(), {
        screenshotExists: () => true
      })
    ).not.toThrow();
  });

  it("rejects missing idempotency proof text", () => {
    const report = validRosterManagementUiReport();
    report.results[0].textAssertions = report.results[0].textAssertions.filter(
      (assertion) => assertion !== "Payload hash"
    );

    expect(
      validateRosterManagementUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("roster_management_ui_text_assertion_missing");
  });

  it("rejects missing import button interaction evidence", () => {
    const report = validRosterManagementUiReport();
    report.results[0].interactionEvidence.actions =
      report.results[0].interactionEvidence.actions.filter(
        (action) => action !== "Apply roster import"
      );

    expect(
      validateRosterManagementUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("roster_management_ui_interaction_action_missing");
  });

  it("rejects missing roster API hydration", () => {
    const report = validRosterManagementUiReport();
    report.results[0].responses = report.results[0].responses.filter(
      (response) => response.path !== "/api/enterprise/snapshot"
    );

    expect(
      validateRosterManagementUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("roster_management_ui_expected_endpoint_missing");
  });

  it("rejects missing screenshot evidence", () => {
    expect(
      validateRosterManagementUiBehaviorEvidence(validRosterManagementUiReport(), {
        screenshotExists: () => false
      })
    ).toContain("roster_management_ui_screenshot_missing");
  });
});
