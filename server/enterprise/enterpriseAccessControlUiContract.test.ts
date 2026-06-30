import { describe, expect, it } from "vitest";
import {
  assertAccessControlUiBehaviorEvidence,
  validateAccessControlUiBehaviorEvidence
} from "../../scripts/verify/enterprise-access-control-ui-contract.mjs";

function validAccessControlUiReport() {
  return {
    ok: true,
    results: [
      {
        consoleMessages: [],
        expectedEndpoints: ["/api/enterprise/audit-log", "/api/enterprise/snapshot"],
        name: "desktop-access-control",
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
        screenshotPath: "/tmp/enterprise-ui-read-model-access-control-desktop.png",
        textAssertions: [
          "Access Control",
          "Security Action Review",
          "Role Permission Matrix",
          "Access Review",
          "Active Sessions"
        ],
        textLength: 2803,
        viewport: {
          height: 1100,
          width: 1440
        }
      }
    ]
  };
}

describe("enterprise Access Control UI contract", () => {
  it("accepts runtime browser evidence for access-review guards and endpoint hydration", () => {
    expect(() =>
      assertAccessControlUiBehaviorEvidence(validAccessControlUiReport(), {
        screenshotExists: () => true
      })
    ).not.toThrow();
  });

  it("rejects missing Access Control page assertions", () => {
    const report = validAccessControlUiReport();
    report.results[0].textAssertions = report.results[0].textAssertions.filter(
      (assertion) => assertion !== "Security Action Review"
    );

    expect(
      validateAccessControlUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("access_control_ui_text_assertion_missing");
  });

  it("rejects missing screenshot evidence", () => {
    expect(
      validateAccessControlUiBehaviorEvidence(validAccessControlUiReport(), {
        screenshotExists: () => false
      })
    ).toContain("access_control_ui_screenshot_missing");
  });
});
