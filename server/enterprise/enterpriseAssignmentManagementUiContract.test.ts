import { describe, expect, it } from "vitest";
import {
  assertAssignmentManagementUiBehaviorEvidence,
  validateAssignmentManagementUiBehaviorEvidence
} from "../../scripts/verify/enterprise-assignment-management-ui-contract.mjs";

function validAssignmentManagementUiReport() {
  return {
    ok: true,
    results: [
      {
        consoleMessages: [],
        expectedEndpoints: ["/api/enterprise/lms-sync-queue", "/api/enterprise/snapshot"],
        forbiddenTextAssertions: [],
        forbiddenTextViolations: [],
        interactionEvidence: {
          actions: [
            "Review submission for",
            "Retry LMS sync for",
            "Attach rubric for",
            "Sync assignment",
            "Close assignment"
          ],
          visibleActions: [
            { action: "Review submission for", count: 1 },
            { action: "Retry LMS sync for", count: 1 },
            { action: "Attach rubric for", count: 1 },
            { action: "Sync assignment", count: 1 },
            { action: "Close assignment", count: 2 }
          ]
        },
        name: "desktop-assignment-management",
        responseIssues: [],
        responses: [
          {
            path: "/api/enterprise/lms-sync-queue",
            status: 200
          },
          {
            path: "/api/enterprise/snapshot",
            status: 200
          }
        ],
        screenshotPath: "/tmp/enterprise-ui-read-model-assignment-management-desktop.png",
        textAssertions: [
          "Assignments",
          "Submission Review Queue",
          "LMS Sync Operations",
          "Assignment Queue",
          "Rubric & Standards"
        ],
        textLength: 2429,
        viewport: {
          height: 1300,
          width: 1440
        }
      }
    ]
  };
}

describe("enterprise Assignment Management UI contract", () => {
  it("accepts runtime browser evidence for LMS and assignment action coverage", () => {
    expect(() =>
      assertAssignmentManagementUiBehaviorEvidence(validAssignmentManagementUiReport(), {
        screenshotExists: () => true
      })
    ).not.toThrow();
  });

  it("rejects missing assignment action interaction evidence", () => {
    const report = validAssignmentManagementUiReport();
    report.results[0].interactionEvidence.actions =
      report.results[0].interactionEvidence.actions.filter(
        (action) => action !== "Retry LMS sync for"
      );

    expect(
      validateAssignmentManagementUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("assignment_management_ui_interaction_action_missing");
  });

  it("rejects missing assignment API hydration", () => {
    const report = validAssignmentManagementUiReport();
    report.results[0].responses = report.results[0].responses.filter(
      (response) => response.path !== "/api/enterprise/lms-sync-queue"
    );

    expect(
      validateAssignmentManagementUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("assignment_management_ui_expected_endpoint_missing");
  });

  it("rejects missing screenshot evidence", () => {
    expect(
      validateAssignmentManagementUiBehaviorEvidence(validAssignmentManagementUiReport(), {
        screenshotExists: () => false
      })
    ).toContain("assignment_management_ui_screenshot_missing");
  });
});
