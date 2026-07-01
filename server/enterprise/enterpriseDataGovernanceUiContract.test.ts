import { describe, expect, it } from "vitest";
import {
  assertDataGovernanceUiBehaviorEvidence,
  validateDataGovernanceUiBehaviorEvidence
} from "../../scripts/verify/enterprise-data-governance-ui-contract.mjs";

function validDataGovernanceUiReport() {
  return {
    ok: true,
    results: [
      {
        consoleMessages: [],
        expectedEndpoints: [
          "/api/enterprise/audit-log",
          "/api/enterprise/data-governance/exports",
          "/api/enterprise/data-governance/retention-runs",
          "/api/enterprise/data-governance/subject-requests",
          "/api/enterprise/snapshot"
        ],
        forbiddenTextAssertions: [],
        forbiddenTextViolations: [],
        interactionEvidence: {
          actions: [
            "Record tenant data export as JSON",
            "Run data retention dry run",
            "Create access data subject request",
            "Select data export scope tenant",
            "Select data export format JSON",
            "Set data request status to in review"
          ],
          fieldLabels: [
            "Data subject request requester name",
            "Data subject request reason"
          ],
          proofAssertions: [
            "POST /api/enterprise/data-governance/exports",
            "POST /api/enterprise/data-governance/retention-runs",
            "POST /api/enterprise/data-governance/subject-requests",
            "Recent Exports",
            "Retention Runs",
            "Student Data Requests",
            "Governance Audit"
          ],
          visibleActions: [
            { action: "Record tenant data export as JSON", count: 1 },
            { action: "Run data retention dry run", count: 1 },
            { action: "Create access data subject request", count: 1 },
            { action: "Select data export scope tenant", count: 1 },
            { action: "Select data export format JSON", count: 1 },
            { action: "Set data request status to in review", count: 1 }
          ],
          visibleFields: [
            { label: "Data subject request requester name", count: 1 },
            { label: "Data subject request reason", count: 1 }
          ]
        },
        name: "desktop-data-governance",
        responseIssues: [],
        responses: [
          {
            path: "/api/enterprise/audit-log",
            status: 200
          },
          {
            path: "/api/enterprise/data-governance/exports",
            status: 200
          },
          {
            path: "/api/enterprise/data-governance/retention-runs",
            status: 200
          },
          {
            path: "/api/enterprise/data-governance/subject-requests",
            status: 200
          },
          {
            path: "/api/enterprise/snapshot",
            status: 200
          }
        ],
        screenshotPath: "/tmp/enterprise-ui-read-model-data-governance-desktop.png",
        textAssertions: [
          "Data Governance",
          "Data Export",
          "Retention Policy",
          "Student Data Request",
          "Governance Audit"
        ],
        textLength: 2640,
        viewport: {
          height: 1300,
          width: 1440
        }
      }
    ]
  };
}

describe("enterprise Data Governance UI contract", () => {
  it("accepts runtime browser evidence for data export, retention, DSR, and privacy controls", () => {
    expect(() =>
      assertDataGovernanceUiBehaviorEvidence(validDataGovernanceUiReport(), {
        screenshotExists: () => true
      })
    ).not.toThrow();
  });

  it("rejects missing Data Governance action evidence", () => {
    const report = validDataGovernanceUiReport();
    report.results[0].interactionEvidence.actions =
      report.results[0].interactionEvidence.actions.filter(
        (action) => action !== "Run data retention dry run"
      );

    expect(
      validateDataGovernanceUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("data_governance_ui_interaction_action_missing");
  });

  it("rejects missing DSR form accessibility evidence", () => {
    const report = validDataGovernanceUiReport();
    report.results[0].interactionEvidence.fieldLabels =
      report.results[0].interactionEvidence.fieldLabels.filter(
        (label) => label !== "Data subject request reason"
      );

    expect(
      validateDataGovernanceUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("data_governance_ui_interaction_field_missing");
  });

  it("rejects missing mutation response proof", () => {
    const report = validDataGovernanceUiReport();
    report.results[0].interactionEvidence.proofAssertions =
      report.results[0].interactionEvidence.proofAssertions.filter(
        (assertion) => assertion !== "POST /api/enterprise/data-governance/subject-requests"
      );

    expect(
      validateDataGovernanceUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("data_governance_ui_interaction_proof_missing");
  });

  it("rejects missing Data Governance API hydration", () => {
    const report = validDataGovernanceUiReport();
    report.results[0].responses = report.results[0].responses.filter(
      (response) => response.path !== "/api/enterprise/data-governance/retention-runs"
    );

    expect(
      validateDataGovernanceUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("data_governance_ui_expected_endpoint_missing");
  });

  it("rejects missing screenshot evidence", () => {
    expect(
      validateDataGovernanceUiBehaviorEvidence(validDataGovernanceUiReport(), {
        screenshotExists: () => false
      })
    ).toContain("data_governance_ui_screenshot_missing");
  });
});
