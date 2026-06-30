import { describe, expect, it } from "vitest";
import {
  assertCrossWorkflowUiBehaviorEvidence,
  validateCrossWorkflowUiBehaviorEvidence
} from "../../scripts/verify/enterprise-cross-workflow-ui-contract.mjs";

function validCrossWorkflowReport() {
  return {
    ok: true,
    results: [
      {
        bodyTextLength: 2400,
        consoleMessages: [],
        controls: [
          { count: 1, description: "submission review action" },
          { count: 1, description: "rubric attachment action" },
          { count: 2, description: "assignment closure action" }
        ],
        name: "desktop-assignments-responsive",
        responseIssues: [],
        responses: [
          { path: "/api/enterprise/lms-sync-queue", status: 200 },
          { path: "/api/enterprise/snapshot", status: 200 }
        ],
        screenshotPath: "/tmp/enterprise-ui-cross-workflow-assignments-desktop.png"
      },
      {
        bodyTextLength: 1600,
        consoleMessages: [],
        controls: [
          { count: 1, description: "data export action" },
          { count: 1, description: "retention dry-run action" },
          { count: 1, description: "DSR creation action" }
        ],
        name: "mobile-data-governance-responsive",
        responseIssues: [],
        responses: [
          { path: "/api/enterprise/audit-log", status: 200 },
          { path: "/api/enterprise/snapshot", status: 200 }
        ],
        screenshotPath: "/tmp/enterprise-ui-cross-workflow-data-governance-mobile.png"
      },
      {
        bodyTextLength: 2200,
        consoleMessages: [],
        expectedConsoleMessages: ["Failed to load resource: the server responded with a status of 503"],
        injectedFailureCount: 1,
        keyboardAssertions: [
          "Select report type Audit",
          "Create Audit Activity report export as JSON"
        ],
        name: "network-reports-export-recovery",
        responseIssues: [],
        responses: [
          { path: "/api/enterprise/reports/usage", status: 200 },
          { path: "/api/enterprise/reports/exports", status: 503 },
          { path: "/api/enterprise/snapshot", status: 200 }
        ],
        screenshotPath: "/tmp/enterprise-ui-cross-workflow-reports-network.png"
      },
      {
        bodyTextLength: 900,
        consoleMessages: [],
        expectedConsoleMessages: ["Failed to load resource: the server responded with a status of 503"],
        injectedFailureCount: 1,
        keyboardAssertions: [
          "Select tenant plan Enterprise",
          "Save billing plan"
        ],
        name: "network-billing-plan-recovery",
        responseIssues: [],
        responses: [
          { path: "/api/enterprise/billing/plan", status: 503 },
          { path: "/api/enterprise/snapshot", status: 200 }
        ],
        screenshotPath: "/tmp/enterprise-ui-cross-workflow-billing-network.png"
      }
    ]
  };
}

describe("enterprise cross-workflow UI contract", () => {
  it("accepts runtime cross-workflow browser evidence", () => {
    expect(() =>
      assertCrossWorkflowUiBehaviorEvidence(validCrossWorkflowReport(), {
        screenshotExists: () => true
      })
    ).not.toThrow();
  });

  it("rejects a missing responsive scenario", () => {
    const report = validCrossWorkflowReport();
    report.results = report.results.filter(
      (result) => result.name !== "mobile-data-governance-responsive"
    );

    expect(
      validateCrossWorkflowUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("cross_workflow_ui_mobile-data-governance-responsive_missing");
  });

  it("rejects missing responsive control evidence", () => {
    const report = validCrossWorkflowReport();
    const assignments = report.results.find(
      (result) => result.name === "desktop-assignments-responsive"
    );
    if (!assignments || !("controls" in assignments) || !assignments.controls) {
      throw new Error("Expected desktop assignments scenario.");
    }
    assignments.controls = assignments.controls.filter(
      (control) => control.description !== "rubric attachment action"
    );

    expect(
      validateCrossWorkflowUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("cross_workflow_ui_desktop-assignments-responsive_control_missing");
  });

  it("rejects missing keyboard activation evidence", () => {
    const report = validCrossWorkflowReport();
    const reportsRecovery = report.results.find(
      (result) => result.name === "network-reports-export-recovery"
    );
    if (
      !reportsRecovery ||
      !("keyboardAssertions" in reportsRecovery) ||
      !reportsRecovery.keyboardAssertions
    ) {
      throw new Error("Expected reports recovery scenario.");
    }
    reportsRecovery.keyboardAssertions = reportsRecovery.keyboardAssertions.filter(
      (assertion) => assertion !== "Select report type Audit"
    );

    expect(
      validateCrossWorkflowUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("cross_workflow_ui_network-reports-export-recovery_keyboard_assertion_missing");
  });

  it("rejects missing injected network failure response evidence", () => {
    const report = validCrossWorkflowReport();
    const billingRecovery = report.results.find(
      (result) => result.name === "network-billing-plan-recovery"
    );
    if (!billingRecovery) {
      throw new Error("Expected billing recovery scenario.");
    }
    billingRecovery.responses = billingRecovery.responses.filter(
      (response) => response.path !== "/api/enterprise/billing/plan"
    );

    expect(
      validateCrossWorkflowUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("cross_workflow_ui_network-billing-plan-recovery_injected_failure_response_missing");
  });

  it("rejects missing screenshot evidence", () => {
    expect(
      validateCrossWorkflowUiBehaviorEvidence(validCrossWorkflowReport(), {
        screenshotExists: () => false
      })
    ).toContain("cross_workflow_ui_desktop-assignments-responsive_screenshot_missing");
  });
});
