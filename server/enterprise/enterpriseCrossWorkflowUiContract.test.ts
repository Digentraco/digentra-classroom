import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  assertCrossWorkflowUiBehaviorEvidence,
  validateCrossWorkflowHarnessLifecycleSource,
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
  it("requires exact-route readiness and owned Expo process shutdown", () => {
    const source = readFileSync(
      "scripts/e2e/enterprise-ui-cross-workflow-sweep.mjs",
      "utf8"
    );
    const lifecycleSource = readFileSync(
      "scripts/e2e/enterprise-child-process-lifecycle.mjs",
      "utf8"
    );

    expect(validateCrossWorkflowHarnessLifecycleSource(source, lifecycleSource)).toEqual([]);
  });

  it.each([
    [
      "process-group isolation",
      "const canSignalProcessGroup = supportsProcessGroupSignals();",
      "const canSignalProcessGroup = false;",
      "cross_workflow_ui_harness_process_group_isolation_missing"
    ],
    [
      "exact-route readiness",
      "  await waitForChildProcessUrl(url, web.process, { timeoutMs: 45_000 });",
      "  void url;",
      "cross_workflow_ui_harness_exact_route_readiness_missing"
    ],
    [
      "clean Metro cache",
      '["run", "web", "--", "--clear", "--port", String(webPort)]',
      '["run", "web", "--", "--port", String(webPort)]',
      "cross_workflow_ui_harness_cache_isolation_missing"
    ],
    [
      "dotenv isolation",
      '      EXPO_NO_DOTENV: "1",\n',
      "",
      "cross_workflow_ui_harness_dotenv_isolation_missing"
    ],
    [
      "awaited shutdown",
      "    await stopChildProcessTree(web?.process);",
      "    stopChildProcessTree(web?.process);",
      "cross_workflow_ui_harness_awaited_shutdown_missing"
    ]
  ])("rejects loss of harness %s", (_surface, target, replacement, violation) => {
    const source = readFileSync(
      "scripts/e2e/enterprise-ui-cross-workflow-sweep.mjs",
      "utf8"
    );
    const lifecycleSource = readFileSync(
      "scripts/e2e/enterprise-child-process-lifecycle.mjs",
      "utf8"
    );
    expect(source).toContain(target);

    expect(
      validateCrossWorkflowHarnessLifecycleSource(
        source.replace(target, replacement),
        lifecycleSource
      )
    ).toContain(violation);
  });

  it("rejects a shared child lifecycle helper that loses forced process-tree shutdown", () => {
    const source = readFileSync(
      "scripts/e2e/enterprise-ui-cross-workflow-sweep.mjs",
      "utf8"
    );
    const lifecycleSource = readFileSync(
      "scripts/e2e/enterprise-child-process-lifecycle.mjs",
      "utf8"
    );
    const forcedShutdown = 'signalChildProcessTree(child, "SIGKILL", {';
    expect(lifecycleSource).toContain(forcedShutdown);

    expect(
      validateCrossWorkflowHarnessLifecycleSource(
        source,
        lifecycleSource.replace(forcedShutdown, "void child;")
      )
    ).toContain("cross_workflow_ui_harness_process_group_isolation_missing");
  });

  it.each([
    [
      "abortable readiness",
      "const controller = new AbortController();"
    ],
    [
      "post-kill exit wait",
      'child.once("close", finish);'
    ],
    [
      "bounded terminal failure",
      'fail(new Error(`${label} did not exit after SIGKILL.`));'
    ]
  ])("rejects a shared child lifecycle helper that loses %s", (_surface, target) => {
    const source = readFileSync(
      "scripts/e2e/enterprise-ui-cross-workflow-sweep.mjs",
      "utf8"
    );
    const lifecycleSource = readFileSync(
      "scripts/e2e/enterprise-child-process-lifecycle.mjs",
      "utf8"
    );
    expect(lifecycleSource).toContain(target);

    expect(
      validateCrossWorkflowHarnessLifecycleSource(
        source,
        lifecycleSource.replace(target, "void 0;")
      )
    ).toContain("cross_workflow_ui_harness_process_group_isolation_missing");
  });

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
