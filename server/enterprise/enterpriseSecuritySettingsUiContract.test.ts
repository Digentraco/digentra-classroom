import { describe, expect, it } from "vitest";
import {
  assertSecuritySettingsUiBehaviorEvidence,
  validateSecuritySettingsUiBehaviorEvidence
} from "../../scripts/verify/enterprise-security-settings-ui-contract.mjs";

const forbiddenTextAssertions = [
  "latestDirectoryJob.webhookSecretPreview",
  "raw-...cret",
  "exis...cret",
  "super-secret-2026"
];

function validSecuritySettingsUiReport() {
  return {
    ok: true,
    results: [
      {
        consoleMessages: [],
        expectedEndpoints: [
          "/api/enterprise/audit-log",
          "/api/enterprise/security/idp-directory-readiness",
          "/api/enterprise/security/sso-readiness",
          "/api/enterprise/snapshot"
        ],
        forbiddenTextAssertions,
        forbiddenTextViolations: [] as string[],
        name: "desktop-security-settings",
        responseIssues: [],
        responses: [
          {
            path: "/api/enterprise/audit-log",
            status: 200
          },
          {
            path: "/api/enterprise/security/idp-directory-readiness",
            status: 200
          },
          {
            path: "/api/enterprise/security/sso-readiness",
            status: 200
          },
          {
            path: "/api/enterprise/snapshot",
            status: 200
          }
        ],
        screenshotPath: "/tmp/enterprise-ui-read-model-security-settings-desktop.png",
        textAssertions: [
          "Security Settings",
          "Security Enforcement Readiness",
          "Single Sign-On",
          "SSO Claim Mapping",
          "IdP Directory Sync",
          "Tenant Security Policy"
        ],
        textLength: 2481,
        viewport: {
          height: 1300,
          width: 1440
        }
      }
    ]
  };
}

describe("enterprise Security Settings UI contract", () => {
  it("accepts runtime browser evidence for SSO, IdP, policy, and redaction controls", () => {
    expect(() =>
      assertSecuritySettingsUiBehaviorEvidence(validSecuritySettingsUiReport(), {
        screenshotExists: () => true
      })
    ).not.toThrow();
  });

  it("rejects visible webhook secret preview text", () => {
    const report = validSecuritySettingsUiReport();
    report.results[0].forbiddenTextViolations = ["raw-...cret"];

    expect(
      validateSecuritySettingsUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("security_settings_ui_forbidden_text_visible");
  });

  it("rejects missing forbidden-text E2E assertions", () => {
    const report = validSecuritySettingsUiReport();
    report.results[0].forbiddenTextAssertions = report.results[0].forbiddenTextAssertions.filter(
      (assertion) => assertion !== "super-secret-2026"
    );

    expect(
      validateSecuritySettingsUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("security_settings_ui_forbidden_text_assertion_missing");
  });
});
