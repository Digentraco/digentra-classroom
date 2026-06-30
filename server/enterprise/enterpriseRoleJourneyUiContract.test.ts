import { describe, expect, it } from "vitest";
import {
  assertRoleJourneyUiBehaviorEvidence,
  validateRoleJourneyUiBehaviorEvidence
} from "../../scripts/verify/enterprise-role-journey-ui-contract.mjs";

function validRoleJourneyReport() {
  return {
    ok: true,
    results: [
      {
        bodyTextLength: 1800,
        consoleMessages: [],
        name: "launch-owner-journey",
        responseIssues: [],
        responses: [
          { path: "/api/enterprise/audit-log", status: 200 },
          { path: "/api/enterprise/district-launch-console", status: 200 },
          { path: "/api/enterprise/implementation-readiness", status: 200 },
          { path: "/api/enterprise/implementation/launch-evidence", status: 200 },
          { path: "/api/enterprise/snapshot", status: 200 }
        ],
        screenshotPath: "/tmp/enterprise-role-journey-launch-owner.png",
        visitedSteps: [
          {
            route: "/implementation",
            textAssertions: [
              "Implementation",
              "Launch Readiness",
              "Launch Evidence & Handoff",
              "Implementation Audit"
            ],
            url: "http://127.0.0.1:3000/implementation?qa=enterprise-role-journey-sweep"
          },
          {
            route: "/district-launch",
            textAssertions: [
              "District Launch Console",
              "Launch Work Orders",
              "Owner-tracked rollout work",
              "School & Unit Readiness"
            ],
            url: "http://127.0.0.1:3000/district-launch?qa=enterprise-role-journey-sweep"
          }
        ]
      },
      {
        bodyTextLength: 2400,
        consoleMessages: [],
        name: "teacher-journey",
        responseIssues: [],
        responses: [
          { path: "/api/enterprise/lms-sync-queue", status: 200 },
          { path: "/api/enterprise/snapshot", status: 200 }
        ],
        screenshotPath: "/tmp/enterprise-role-journey-teacher.png",
        visitedSteps: [
          {
            route: "/create",
            textAssertions: ["Teacher Mode", "Output Type", "Topic / Instruction"],
            url: "http://127.0.0.1:3000/create?qa=enterprise-role-journey-sweep"
          },
          {
            route: "/templates",
            textAssertions: [
              "Template Library",
              "Governed Resource Library",
              "Version Governance & Assignment Lineage"
            ],
            url: "http://127.0.0.1:3000/templates?qa=enterprise-role-journey-sweep"
          },
          {
            route: "/assignments",
            textAssertions: [
              "Assignments",
              "Submission Review Queue",
              "LMS Sync Operations",
              "Assignment Queue"
            ],
            url: "http://127.0.0.1:3000/assignments?qa=enterprise-role-journey-sweep"
          }
        ]
      },
      {
        bodyTextLength: 2400,
        consoleMessages: [],
        name: "school-admin-journey",
        responseIssues: [],
        responses: [
          { path: "/api/enterprise/analytics", status: 200 },
          { path: "/api/enterprise/audit-log", status: 200 },
          { path: "/api/enterprise/progress-analytics", status: 200 },
          { path: "/api/enterprise/snapshot", status: 200 }
        ],
        screenshotPath: "/tmp/enterprise-role-journey-school-admin.png",
        visitedSteps: [
          {
            route: "/school",
            textAssertions: [
              "School Console",
              "Progress & Intervention",
              "Tenant & Organizations"
            ],
            url: "http://127.0.0.1:3000/school?qa=enterprise-role-journey-sweep"
          },
          {
            route: "/roster",
            textAssertions: [
              "Roster Management",
              "Bulk Roster Import",
              "Scheduled SIS Sync",
              "Deprovision Access"
            ],
            url: "http://127.0.0.1:3000/roster?qa=enterprise-role-journey-sweep"
          },
          {
            route: "/billing",
            textAssertions: [
              "Billing & Plan",
              "Tenant Contract",
              "Capacity Usage",
              "Limit Events"
            ],
            url: "http://127.0.0.1:3000/billing?qa=enterprise-role-journey-sweep"
          }
        ]
      },
      {
        bodyTextLength: 3200,
        consoleMessages: [],
        name: "district-admin-journey",
        responseIssues: [],
        responses: [
          { path: "/api/enterprise/accessibility", status: 200 },
          { path: "/api/enterprise/audit-log", status: 200 },
          { path: "/api/enterprise/continuity", status: 200 },
          { path: "/api/enterprise/incidents", status: 200 },
          { path: "/api/enterprise/procurement-readiness", status: 200 },
          { path: "/api/enterprise/reports/trust-evidence", status: 200 },
          { path: "/api/enterprise/security/idp-directory-readiness", status: 200 },
          { path: "/api/enterprise/security/sso-readiness", status: 200 },
          { path: "/api/enterprise/service-health", status: 200 },
          { path: "/api/enterprise/snapshot", status: 200 }
        ],
        screenshotPath: "/tmp/enterprise-role-journey-district-admin.png",
        visitedSteps: [
          {
            route: "/admin-center",
            textAssertions: [
              "Admin Command Center",
              "Enterprise Trust Evidence",
              "Incident Response Center",
              "Platform Health & Observability"
            ],
            url: "http://127.0.0.1:3000/admin-center?qa=enterprise-role-journey-sweep"
          },
          {
            route: "/security",
            textAssertions: [
              "Security Settings",
              "Security Enforcement Readiness",
              "Single Sign-On",
              "SSO Claim Mapping",
              "Tenant Security Policy"
            ],
            url: "http://127.0.0.1:3000/security?qa=enterprise-role-journey-sweep"
          },
          {
            route: "/compliance",
            textAssertions: [
              "Compliance Policy",
              "Policy Remediation Queue",
              "Decision Ledger",
              "Policy Audit"
            ],
            url: "http://127.0.0.1:3000/compliance?qa=enterprise-role-journey-sweep"
          }
        ]
      }
    ]
  };
}

describe("enterprise role journey UI contract", () => {
  it("accepts runtime role journey browser evidence", () => {
    expect(() =>
      assertRoleJourneyUiBehaviorEvidence(validRoleJourneyReport(), {
        screenshotExists: () => true
      })
    ).not.toThrow();
  });

  it("rejects a missing persona journey", () => {
    const report = validRoleJourneyReport();
    report.results = report.results.filter((result) => result.name !== "teacher-journey");

    expect(
      validateRoleJourneyUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("role_journey_ui_teacher-journey_missing");
  });

  it("rejects a missing role route visit", () => {
    const report = validRoleJourneyReport();
    const schoolAdmin = report.results.find((result) => result.name === "school-admin-journey");
    if (!schoolAdmin) {
      throw new Error("Expected school-admin journey.");
    }
    schoolAdmin.visitedSteps = schoolAdmin.visitedSteps.filter((step) => step.route !== "/billing");

    expect(
      validateRoleJourneyUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("role_journey_ui_school-admin-journey_/billing_route_missing");
  });

  it("rejects missing runtime text assertion evidence", () => {
    const report = validRoleJourneyReport();
    const launchOwner = report.results.find((result) => result.name === "launch-owner-journey");
    const implementation = launchOwner?.visitedSteps.find((step) => step.route === "/implementation");
    if (!implementation) {
      throw new Error("Expected launch-owner implementation step.");
    }
    implementation.textAssertions = implementation.textAssertions.filter(
      (assertion) => assertion !== "Launch Readiness"
    );

    expect(
      validateRoleJourneyUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("role_journey_ui_launch-owner-journey_/implementation_text_assertion_missing");
  });

  it("rejects missing endpoint hydration evidence", () => {
    const report = validRoleJourneyReport();
    const districtAdmin = report.results.find((result) => result.name === "district-admin-journey");
    if (!districtAdmin) {
      throw new Error("Expected district-admin journey.");
    }
    districtAdmin.responses = districtAdmin.responses.filter(
      (response) => response.path !== "/api/enterprise/reports/trust-evidence"
    );

    expect(
      validateRoleJourneyUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("role_journey_ui_district-admin-journey_expected_endpoint_missing");
  });

  it("rejects console error evidence", () => {
    const report = validRoleJourneyReport();
    const teacher = report.results.find((result) => result.name === "teacher-journey");
    if (!teacher) {
      throw new Error("Expected teacher journey.");
    }
    (teacher.consoleMessages as string[]).push("error: failed to hydrate assignments");

    expect(
      validateRoleJourneyUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("role_journey_ui_teacher-journey_console_issues_present");
  });

  it("rejects missing screenshot evidence", () => {
    expect(
      validateRoleJourneyUiBehaviorEvidence(validRoleJourneyReport(), {
        screenshotExists: () => false
      })
    ).toContain("role_journey_ui_launch-owner-journey_screenshot_missing");
  });
});
