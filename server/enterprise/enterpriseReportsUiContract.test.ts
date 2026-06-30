import { describe, expect, it } from "vitest";
import {
  assertReportsUiBehaviorEvidence,
  validateReportsUiBehaviorEvidence
} from "../../scripts/verify/enterprise-reports-ui-contract.mjs";

function validReportsUiReport() {
  return {
    ok: true,
    results: [
      {
        consoleMessages: [],
        expectedEndpoints: [
          "/api/enterprise/audit-log",
          "/api/enterprise/reports/exports",
          "/api/enterprise/reports/renewal-evidence",
          "/api/enterprise/reports/usage",
          "/api/enterprise/snapshot"
        ],
        forbiddenTextAssertions: [],
        forbiddenTextViolations: [],
        interactionEvidence: {
          actions: [
            "Create renewal evidence export as JSON",
            "Select report type Audit",
            "Select report export format JSON",
            "Create Audit Activity report export as JSON"
          ],
          proofAssertions: [
            "Report export was created.",
            "Renewal evidence packet export was created.",
            "Recent Report Exports",
            "Renewal Evidence Packet",
            "Export Report"
          ],
          visibleActions: [
            { action: "Create renewal evidence export as JSON", count: 1 },
            { action: "Select report type Audit", count: 1 },
            { action: "Select report export format JSON", count: 1 },
            { action: "Create Audit Activity report export as JSON", count: 1 }
          ]
        },
        name: "desktop-enterprise-reports",
        responseIssues: [],
        responses: [
          {
            path: "/api/enterprise/audit-log",
            status: 200
          },
          {
            path: "/api/enterprise/reports/exports",
            status: 201
          },
          {
            path: "/api/enterprise/reports/renewal-evidence",
            status: 200
          },
          {
            path: "/api/enterprise/reports/usage",
            status: 200
          },
          {
            path: "/api/enterprise/snapshot",
            status: 200
          }
        ],
        screenshotPath: "/tmp/enterprise-ui-read-model-reports-desktop.png",
        textAssertions: [
          "Enterprise Reports",
          "Renewal Evidence Packet",
          "Export Report",
          "Executive Summary",
          "Recent Report Exports"
        ],
        textLength: 3200,
        viewport: {
          height: 1300,
          width: 1440
        }
      }
    ]
  };
}

describe("enterprise Reports UI contract", () => {
  it("accepts runtime browser evidence for report and renewal export coverage", () => {
    expect(() =>
      assertReportsUiBehaviorEvidence(validReportsUiReport(), {
        screenshotExists: () => true
      })
    ).not.toThrow();
  });

  it("rejects missing report export action evidence", () => {
    const report = validReportsUiReport();
    report.results[0].interactionEvidence.actions =
      report.results[0].interactionEvidence.actions.filter(
        (action) => action !== "Create Audit Activity report export as JSON"
      );

    expect(
      validateReportsUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("reports_ui_interaction_action_missing");
  });

  it("rejects missing report export proof text", () => {
    const report = validReportsUiReport();
    report.results[0].interactionEvidence.proofAssertions =
      report.results[0].interactionEvidence.proofAssertions.filter(
        (assertion) => assertion !== "Renewal evidence packet export was created."
      );

    expect(
      validateReportsUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("reports_ui_interaction_proof_missing");
  });

  it("rejects missing reports export API hydration", () => {
    const report = validReportsUiReport();
    report.results[0].responses = report.results[0].responses.filter(
      (response) => response.path !== "/api/enterprise/reports/exports"
    );

    expect(
      validateReportsUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("reports_ui_expected_endpoint_missing");
  });

  it("rejects missing screenshot evidence", () => {
    expect(
      validateReportsUiBehaviorEvidence(validReportsUiReport(), {
        screenshotExists: () => false
      })
    ).toContain("reports_ui_screenshot_missing");
  });
});
