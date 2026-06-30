import { describe, expect, it } from "vitest";
import {
  assertSessionTenantOperationUiBehaviorEvidence,
  validateSessionTenantOperationUiBehaviorEvidence
} from "../../scripts/verify/enterprise-session-tenant-operation-ui-contract.mjs";

const tenantId = "tenant_northview";

function okResponse(path: string, method = "GET", status = 200) {
  return {
    method,
    path,
    sessionHeader: "sess_runtime",
    status,
    tenantHeader: tenantId
  };
}

type E2eResponse = ReturnType<typeof okResponse>;

function validSessionTenantOperationReport() {
  const base: {
    consoleMessages: string[];
    responseIssues: E2eResponse[];
    tenantHeaderIssues: E2eResponse[];
  } = {
    consoleMessages: [],
    responseIssues: [],
    tenantHeaderIssues: []
  };

  return {
    ok: true,
    results: [
      {
        ...base,
        bodyTextLength: 800,
        bootstrapSessionHeader: "sess_bootstrap",
        expectedAuthFailures: [okResponse("/api/enterprise/snapshot", "GET", 401)],
        name: "session-bootstrap-recovery",
        responses: [
          okResponse("/api/enterprise/snapshot", "GET", 401),
          okResponse("/api/enterprise/auth/demo-session", "POST", 201),
          okResponse("/api/enterprise/snapshot")
        ],
        screenshotPath: "/tmp/enterprise-session-bootstrap-recovery-school.png"
      },
      {
        ...base,
        bodyTextLength: 600,
        expectedAuthFailures: [okResponse("/api/enterprise/snapshot", "GET", 401)],
        name: "production-sso-handoff-screen",
        responses: [okResponse("/api/enterprise/snapshot", "GET", 401)],
        screenshotPath: "/tmp/enterprise-production-sso-handoff.png"
      },
      {
        ...base,
        bodyTextLength: 600,
        expectedAuthFailures: [
          okResponse("/api/enterprise/snapshot", "GET", 401),
          okResponse("/api/enterprise/auth/demo-session", "POST", 401)
        ],
        name: "mobile-expired-session-recovery-handoff",
        responses: [
          okResponse("/api/enterprise/snapshot", "GET", 401),
          okResponse("/api/enterprise/auth/demo-session", "POST", 401)
        ],
        screenshotPath: "/tmp/enterprise-mobile-expired-session-recovery-handoff.png",
        viewport: "390x844"
      },
      {
        ...base,
        bodyTextLength: 900,
        name: "production-sso-callback-account-picker-persistence",
        responses: [
          okResponse("/api/enterprise/auth/sso-session", "POST", 201),
          okResponse("/api/enterprise/snapshot")
        ],
        screenshotPath: "/tmp/enterprise-production-sso-callback-account-picker.png"
      },
      {
        ...base,
        bodyTextLength: 1400,
        name: "production-sso-step-up-access-review-handoff",
        responses: [
          okResponse("/api/enterprise/snapshot"),
          okResponse("/api/enterprise/reports/exports", "POST", 201)
        ],
        screenshotPath: "/tmp/enterprise-production-sso-step-up-access-review.png"
      },
      {
        ...base,
        bodyTextLength: 1400,
        name: "policy-exception-expiry-review-handoff",
        policyExceptionSnapshotInjected: true,
        responses: [okResponse("/api/enterprise/snapshot")],
        screenshotPath: "/tmp/enterprise-policy-exception-expiry-review.png"
      },
      {
        ...base,
        bodyTextLength: 600,
        expectedDenials: [okResponse("/api/enterprise/snapshot", "GET", 403)],
        name: "cross-tenant-denial-ux",
        responses: [okResponse("/api/enterprise/snapshot", "GET", 403)],
        screenshotPath: "/tmp/enterprise-cross-tenant-denial-ux.png"
      },
      {
        ...base,
        bodyTextLength: 900,
        name: "tenant-scoped-workspace-switch",
        responses: [okResponse("/api/enterprise/audit-log")],
        screenshotPath: "/tmp/enterprise-tenant-scoped-workspace-switch.png",
        workspaceModeResponses: [
          okResponse("/api/enterprise/workspace-mode", "POST"),
          okResponse("/api/enterprise/workspace-mode", "POST")
        ]
      },
      {
        ...base,
        bodyTextLength: 600,
        name: "timeout-policy-tuning",
        responses: [okResponse("/api/enterprise/launch-operations-policy", "PATCH")],
        screenshotPath: "/tmp/enterprise-timeout-policy-tuning.png"
      },
      {
        ...base,
        bodyTextLength: 600,
        interceptedMonitor: true,
        name: "long-running-operation-state",
        responses: [okResponse("/api/enterprise/launch-work-orders/sla-monitor", "POST")],
        screenshotPath: "/tmp/enterprise-long-operation-sla-monitor.png"
      },
      {
        ...base,
        bodyTextLength: 600,
        interceptedMonitor: true,
        name: "long-running-operation-cancellation",
        responses: [],
        screenshotPath: "/tmp/enterprise-long-operation-cancellation.png"
      }
    ]
  };
}

describe("enterprise session tenant operation UI contract", () => {
  it("accepts runtime session, tenant, and operation browser evidence", () => {
    expect(() =>
      assertSessionTenantOperationUiBehaviorEvidence(validSessionTenantOperationReport(), {
        screenshotExists: () => true
      })
    ).not.toThrow();
  });

  it("rejects a missing production SSO callback journey", () => {
    const report = validSessionTenantOperationReport();
    report.results = report.results.filter(
      (result) => result.name !== "production-sso-callback-account-picker-persistence"
    );

    expect(
      validateSessionTenantOperationUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain(
      "session_tenant_operation_ui_production-sso-callback-account-picker-persistence_missing"
    );
  });

  it("rejects missing expected auth failure evidence", () => {
    const report = validSessionTenantOperationReport();
    const mobile = report.results.find(
      (result) => result.name === "mobile-expired-session-recovery-handoff"
    );
    if (!mobile || !("expectedAuthFailures" in mobile)) {
      throw new Error("Expected mobile expired-session scenario.");
    }
    mobile.expectedAuthFailures = mobile.expectedAuthFailures.filter(
      (response) => response.path !== "/api/enterprise/auth/demo-session"
    );

    expect(
      validateSessionTenantOperationUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain(
      "session_tenant_operation_ui_mobile-expired-session-recovery-handoff_expected_auth_failure_missing"
    );
  });

  it("rejects missing cross-tenant denial evidence", () => {
    const report = validSessionTenantOperationReport();
    const denial = report.results.find((result) => result.name === "cross-tenant-denial-ux");
    if (!denial || !("expectedDenials" in denial)) {
      throw new Error("Expected cross-tenant denial scenario.");
    }
    denial.expectedDenials = [];

    expect(
      validateSessionTenantOperationUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("session_tenant_operation_ui_cross-tenant-denial-ux_expected_denial_missing");
  });

  it("rejects missing workspace switch mutation evidence", () => {
    const report = validSessionTenantOperationReport();
    const switchScenario = report.results.find(
      (result) => result.name === "tenant-scoped-workspace-switch"
    );
    if (!switchScenario || !("workspaceModeResponses" in switchScenario)) {
      throw new Error("Expected tenant-scoped workspace switch scenario.");
    }
    switchScenario.workspaceModeResponses = switchScenario.workspaceModeResponses.slice(0, 1);

    expect(
      validateSessionTenantOperationUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain(
      "session_tenant_operation_ui_tenant-scoped-workspace-switch_workspace_mode_evidence_missing"
    );
  });

  it("rejects missing long-operation interception evidence", () => {
    const report = validSessionTenantOperationReport();
    const operation = report.results.find((result) => result.name === "long-running-operation-state");
    if (!operation || !("interceptedMonitor" in operation)) {
      throw new Error("Expected long-running operation state scenario.");
    }
    operation.interceptedMonitor = false;

    expect(
      validateSessionTenantOperationUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain(
      "session_tenant_operation_ui_long-running-operation-state_intercepted_monitor_missing"
    );
  });

  it("rejects missing policy exception snapshot injection evidence", () => {
    const report = validSessionTenantOperationReport();
    const policyException = report.results.find(
      (result) => result.name === "policy-exception-expiry-review-handoff"
    );
    if (!policyException || !("policyExceptionSnapshotInjected" in policyException)) {
      throw new Error("Expected policy exception expiry scenario.");
    }
    policyException.policyExceptionSnapshotInjected = false;

    expect(
      validateSessionTenantOperationUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain(
      "session_tenant_operation_ui_policy-exception-expiry-review-handoff_policy_exception_snapshot_missing"
    );
  });

  it("rejects tenant header leakage evidence", () => {
    const report = validSessionTenantOperationReport();
    const timeout = report.results.find((result) => result.name === "timeout-policy-tuning");
    if (!timeout) {
      throw new Error("Expected timeout policy tuning scenario.");
    }
    timeout.tenantHeaderIssues.push(okResponse("/api/enterprise/launch-operations-policy", "PATCH"));

    expect(
      validateSessionTenantOperationUiBehaviorEvidence(report, {
        screenshotExists: () => true
      })
    ).toContain("session_tenant_operation_ui_timeout-policy-tuning_tenant_header_issues_present");
  });

  it("rejects missing screenshot evidence", () => {
    expect(
      validateSessionTenantOperationUiBehaviorEvidence(validSessionTenantOperationReport(), {
        screenshotExists: () => false
      })
    ).toContain("session_tenant_operation_ui_session-bootstrap-recovery_screenshot_missing");
  });
});
