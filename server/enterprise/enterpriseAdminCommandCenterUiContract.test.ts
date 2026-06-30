import { describe, expect, it } from "vitest";
import {
  assertAdminCommandCenterUiBehaviorEvidence,
  validateAdminCommandCenterUiBehaviorEvidence
} from "../../scripts/verify/enterprise-admin-command-center-ui-contract.mjs";

function validAdminCommandCenterUiReport() {
  return {
    ok: true,
    results: [
      {
        consoleMessages: [],
        expectedEndpoints: [
          "/api/enterprise/accessibility",
          "/api/enterprise/audit-log",
          "/api/enterprise/continuity",
          "/api/enterprise/incidents",
          "/api/enterprise/procurement-readiness",
          "/api/enterprise/reports/exports",
          "/api/enterprise/reports/trust-evidence",
          "/api/enterprise/service-health"
        ],
        forbiddenTextAssertions: [],
        forbiddenTextViolations: [],
        interactionEvidence: {
          actions: [
            "Export trust evidence bundle from admin command center",
            "Log enterprise incident from admin command center",
            "Complete latest enterprise incident runbook step",
            "Resolve latest enterprise incident",
            "Admin export format JSON",
            "Admin audit filter Exports"
          ],
          fieldLabels: ["Admin audit search"],
          proofAssertions: [
            "Trust evidence bundle export was created.",
            "Enterprise incident was logged with a remediation work order.",
            "Enterprise Trust Evidence",
            "Incident Response Center",
            "Audit Search"
          ]
        },
        name: "desktop-admin-command-center",
        responseIssues: [],
        responses: [
          {
            path: "/api/enterprise/accessibility",
            status: 200
          },
          {
            path: "/api/enterprise/audit-log",
            status: 200
          },
          {
            path: "/api/enterprise/continuity",
            status: 200
          },
          {
            path: "/api/enterprise/incidents",
            status: 201
          },
          {
            path: "/api/enterprise/procurement-readiness",
            status: 200
          },
          {
            path: "/api/enterprise/reports/exports",
            status: 201
          },
          {
            path: "/api/enterprise/reports/trust-evidence",
            status: 200
          },
          {
            path: "/api/enterprise/service-health",
            status: 200
          }
        ],
        screenshotPath: "/tmp/enterprise-ui-read-model-admin-command-center-desktop.png",
        textAssertions: [
          "Admin Command Center",
          "Enterprise Trust Evidence",
          "Incident Response Center",
          "Platform Health & Observability",
          "Audit Search"
        ],
        textLength: 4200,
        viewport: {
          height: 1200,
          width: 1440
        }
      }
    ]
  };
}

describe("enterprise Admin Command Center UI contract", () => {
  it("accepts runtime browser evidence for trust export and incident command proof", () => {
    expect(() =>
      assertAdminCommandCenterUiBehaviorEvidence(validAdminCommandCenterUiReport(), {
        screenshotExists: () => true
      })
    ).not.toThrow();
  });

  it("rejects missing trust export endpoint evidence", () => {
    const report = validAdminCommandCenterUiReport();
    report.results[0].responses = report.results[0].responses.filter(
      (response) => response.path !== "/api/enterprise/reports/exports"
    );

    expect(
      validateAdminCommandCenterUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("admin_command_center_ui_expected_endpoint_missing");
  });

  it("rejects missing accessible admin command action evidence", () => {
    const report = validAdminCommandCenterUiReport();
    report.results[0].interactionEvidence.actions =
      report.results[0].interactionEvidence.actions.filter(
        (action) => action !== "Log enterprise incident from admin command center"
      );

    expect(
      validateAdminCommandCenterUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("admin_command_center_ui_interaction_action_missing");
  });

  it("rejects missing audit search field evidence", () => {
    const report = validAdminCommandCenterUiReport();
    report.results[0].interactionEvidence.fieldLabels = [];

    expect(
      validateAdminCommandCenterUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("admin_command_center_ui_interaction_field_missing");
  });

  it("rejects missing admin mutation proof text", () => {
    const report = validAdminCommandCenterUiReport();
    report.results[0].interactionEvidence.proofAssertions =
      report.results[0].interactionEvidence.proofAssertions.filter(
        (assertion) => assertion !== "Enterprise incident was logged with a remediation work order."
      );

    expect(
      validateAdminCommandCenterUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("admin_command_center_ui_interaction_proof_missing");
  });

  it("rejects missing screenshot evidence", () => {
    expect(
      validateAdminCommandCenterUiBehaviorEvidence(validAdminCommandCenterUiReport(), {
        screenshotExists: () => false
      })
    ).toContain("admin_command_center_ui_screenshot_missing");
  });
});
