import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-cross-workflow-ui-report.json");
const crossWorkflowEvidencePath = path.join(
  rootDir,
  "work",
  "e2e",
  "enterprise-ui-cross-workflow-report.json"
);
const crossWorkflowHarnessRelativePath =
  "scripts/e2e/enterprise-ui-cross-workflow-sweep.mjs";
const crossWorkflowHarnessPath = path.join(rootDir, crossWorkflowHarnessRelativePath);
const childProcessLifecycleRelativePath =
  "scripts/e2e/enterprise-child-process-lifecycle.mjs";
const childProcessLifecyclePath = path.join(rootDir, childProcessLifecycleRelativePath);

const crossWorkflowBehaviorEvidence = {
  scenarios: [
    {
      bodyTextMinLength: 2000,
      controlDescriptions: [
        "submission review action",
        "rubric attachment action",
        "assignment closure action"
      ],
      expectedEndpoints: [
        "/api/enterprise/lms-sync-queue",
        "/api/enterprise/snapshot"
      ],
      name: "desktop-assignments-responsive",
      screenshotFileName: "enterprise-ui-cross-workflow-assignments-desktop.png"
    },
    {
      bodyTextMinLength: 800,
      controlDescriptions: [
        "data export action",
        "retention dry-run action",
        "DSR creation action"
      ],
      expectedEndpoints: [
        "/api/enterprise/audit-log",
        "/api/enterprise/snapshot"
      ],
      name: "mobile-data-governance-responsive",
      screenshotFileName: "enterprise-ui-cross-workflow-data-governance-mobile.png"
    },
    {
      bodyTextMinLength: 1600,
      expectedEndpoints: [
        "/api/enterprise/reports/usage",
        "/api/enterprise/snapshot"
      ],
      injectedFailurePath: "/api/enterprise/reports/exports",
      keyboardAssertions: [
        "Select report type Audit",
        "Create Audit Activity report export as JSON"
      ],
      name: "network-reports-export-recovery",
      screenshotFileName: "enterprise-ui-cross-workflow-reports-network.png"
    },
    {
      bodyTextMinLength: 650,
      expectedEndpoints: [
        "/api/enterprise/snapshot"
      ],
      injectedFailurePath: "/api/enterprise/billing/plan",
      keyboardAssertions: [
        "Select tenant plan Enterprise",
        "Save billing plan"
      ],
      name: "network-billing-plan-recovery",
      screenshotFileName: "enterprise-ui-cross-workflow-billing-network.png"
    }
  ],
  title: "Cross-workflow UI",
  violationPrefix: "cross_workflow_ui"
};

const wiringContracts = [
  {
    file: "scripts/verify/enterprise-production-readiness.mjs",
    title: "Production readiness runs cross-workflow UI contract",
    checks: [
      {
        name: "production-readiness-cross-workflow-ui",
        tokens: [
          "verify:enterprise-cross-workflow-ui",
          "enterprise-cross-workflow-ui",
          "Cross-workflow UI responsive, keyboard, and network recovery sweep"
        ]
      }
    ]
  },
  {
    file: "docs/enterprise-security-baseline.md",
    title: "Security baseline records cross-workflow UI sweep",
    checks: [
      {
        name: "baseline-cross-workflow-ui",
        tokens: [
          "npm run verify:enterprise-cross-workflow-ui",
          "npm run test:e2e:enterprise-ui-cross-workflow",
          "Web cross-workflow resilience sweep",
          "responsive, keyboard, and network failure"
        ]
      }
    ]
  }
];

const packageScripts = new Map([
  [
    "verify:enterprise-cross-workflow-ui",
    "node scripts/verify/enterprise-cross-workflow-ui-contract.mjs"
  ],
  [
    "test:e2e:enterprise-ui-cross-workflow",
    "node scripts/e2e/enterprise-ui-cross-workflow-sweep.mjs"
  ]
]);

function missingTokens(contents, tokens) {
  return tokens.filter((token) => !contents.includes(token));
}

async function nonEmptyFileExists(filePath) {
  try {
    const stat = await fs.stat(filePath);

    return stat.isFile() && stat.size > 0;
  } catch (error) {
    if (error && error.code === "ENOENT") {
      return false;
    }

    throw error;
  }
}

function violationName(suffix) {
  return `${crossWorkflowBehaviorEvidence.violationPrefix}_${suffix}`;
}

export function validateCrossWorkflowHarnessLifecycleSource(source, lifecycleSource = "") {
  const violations = [];
  const harnessProcessGroupTokens = [
    "  stopChildProcessTree,",
    "  supportsProcessGroupSignals,",
    "  waitForChildProcessUrl",
    'from "./enterprise-child-process-lifecycle.mjs";',
    "const canSignalProcessGroup = supportsProcessGroupSignals();",
    "    detached: canSignalProcessGroup,",
    "    await stopChildProcessTree(child);",
    "    await stopChildProcessTree(web?.process);"
  ];
  const sharedProcessGroupTokens = [
    "export function supportsProcessGroupSignals(platform = process.platform)",
    "export function childProcessLifecycleState(child)",
    "exitCode === null && signalCode === null",
    "export function assertChildProcessRunning(child, label = \"Web server\")",
    "export async function waitForChildProcessUrl(",
    "async function fetchWithDeadline(fetchImpl, url, timeoutMs)",
    "const controller = new AbortController();",
    "return await Promise.race([",
    "const response = await fetchWithDeadline(",
    "assertChildProcessRunning(child, label);",
    "export function signalChildProcessTree(",
    "killProcessGroup(-child.pid, signal);",
    'spawnSync("taskkill", args, {',
    "export async function stopChildProcessTree(",
    'signalChildProcessTree(child, "SIGINT", {',
    'signalChildProcessTree(child, "SIGKILL", {',
    'child.once("close", finish);',
    'fail(new Error(`${label} did not exit after SIGKILL.`));'
  ];

  if (
    missingTokens(source, harnessProcessGroupTokens).length > 0 ||
    missingTokens(lifecycleSource, sharedProcessGroupTokens).length > 0
  ) {
    violations.push(violationName("harness_process_group_isolation_missing"));
  }

  if (!source.includes('["run", "web", "--", "--clear", "--port", String(webPort)]')) {
    violations.push(violationName("harness_cache_isolation_missing"));
  }

  if (!source.includes('EXPO_NO_DOTENV: "1"')) {
    violations.push(violationName("harness_dotenv_isolation_missing"));
  }

  const exactRouteReadinessTokens = [
    "async function navigateToHealthyWebRoute(page, web, route)",
    "  await waitForChildProcessUrl(url, web.process, { timeoutMs: 45_000 });",
    "  await page.goto(url, {",
    'await navigateToHealthyWebRoute(page, web, "/assignments");',
    'await navigateToHealthyWebRoute(page, web, "/data-governance");',
    'await navigateToHealthyWebRoute(page, web, "/reports");',
    'await navigateToHealthyWebRoute(page, web, "/billing");'
  ];

  if (missingTokens(source, exactRouteReadinessTokens).length > 0) {
    violations.push(violationName("harness_exact_route_readiness_missing"));
  }

  const awaitedShutdownTokens = [
    "    await stopChildProcessTree(child);",
    "    await stopChildProcessTree(web?.process);"
  ];

  if (missingTokens(source, awaitedShutdownTokens).length > 0) {
    violations.push(violationName("harness_awaited_shutdown_missing"));
  }

  return violations;
}

function findScenario(report, scenario) {
  return report?.results?.find((result) => result?.name === scenario.name);
}

export function validateCrossWorkflowUiBehaviorEvidence(
  report,
  {
    screenshotExists = () => Boolean(true)
  } = {}
) {
  const violations = [];

  if (report?.ok !== true) {
    violations.push(violationName("e2e_report_not_ok"));
  }

  for (const scenario of crossWorkflowBehaviorEvidence.scenarios) {
    const result = findScenario(report, scenario);

    if (!result) {
      violations.push(violationName(`${scenario.name}_missing`));
      continue;
    }

    if (!Array.isArray(result.responseIssues)) {
      violations.push(violationName(`${scenario.name}_response_evidence_missing`));
    } else if (result.responseIssues.length > 0) {
      violations.push(violationName(`${scenario.name}_response_issues_present`));
    }

    if (!Array.isArray(result.consoleMessages)) {
      violations.push(violationName(`${scenario.name}_console_evidence_missing`));
    } else if (result.consoleMessages.length > 0) {
      violations.push(violationName(`${scenario.name}_console_issues_present`));
    }

    const missingEndpoints = scenario.expectedEndpoints.filter(
      (expectedPath) =>
        !result.responses?.some(
          (response) => response.path === expectedPath && Number(response.status) < 500
        )
    );
    if (missingEndpoints.length > 0) {
      violations.push(violationName(`${scenario.name}_expected_endpoint_missing`));
    }

    if ((result.bodyTextLength ?? 0) < scenario.bodyTextMinLength) {
      violations.push(violationName(`${scenario.name}_body_text_too_short`));
    }

    if (
      typeof result.screenshotPath !== "string" ||
      !result.screenshotPath.endsWith(scenario.screenshotFileName)
    ) {
      violations.push(violationName(`${scenario.name}_screenshot_path_mismatch`));
    } else if (!screenshotExists(result.screenshotPath)) {
      violations.push(violationName(`${scenario.name}_screenshot_missing`));
    }

    const missingControls = (scenario.controlDescriptions ?? []).filter(
      (description) =>
        !result.controls?.some((control) => control.description === description && control.count > 0)
    );
    if (missingControls.length > 0) {
      violations.push(violationName(`${scenario.name}_control_missing`));
    }

    const missingKeyboardAssertions = (scenario.keyboardAssertions ?? []).filter(
      (assertion) => !result.keyboardAssertions?.includes(assertion)
    );
    if (missingKeyboardAssertions.length > 0) {
      violations.push(violationName(`${scenario.name}_keyboard_assertion_missing`));
    }

    if (scenario.injectedFailurePath) {
      if ((result.injectedFailureCount ?? 0) < 1) {
        violations.push(violationName(`${scenario.name}_injected_failure_missing`));
      }

      const hasInjectedFailureResponse = result.responses?.some(
        (response) => response.path === scenario.injectedFailurePath && Number(response.status) === 503
      );
      if (!hasInjectedFailureResponse) {
        violations.push(violationName(`${scenario.name}_injected_failure_response_missing`));
      }

      if (!Array.isArray(result.expectedConsoleMessages) || result.expectedConsoleMessages.length === 0) {
        violations.push(violationName(`${scenario.name}_expected_console_missing`));
      }
    }
  }

  return violations;
}

export function assertCrossWorkflowUiBehaviorEvidence(report, options = {}) {
  const violations = validateCrossWorkflowUiBehaviorEvidence(report, options);

  if (violations.length > 0) {
    throw new Error(`Cross-workflow UI behavior failed: ${violations.join(", ")}`);
  }
}

function pushResult(results, name, title, passed, details = {}) {
  results.push({
    details,
    name,
    status: passed ? "passed" : "failed",
    title
  });
}

function outputTail(output, maxLines = 80) {
  return output
    .trim()
    .split(/\r?\n/u)
    .slice(-maxLines)
    .join("\n");
}

function redactProcessOutput(output) {
  return output
    .replace(/sk-(?:proj-)?[a-z0-9_-]{8,}/giu, "[redacted]")
    .replace(/\bBearer\s+[a-z0-9._~+/-]+=*/giu, "Bearer [redacted]")
    .replace(/\bBasic\s+[a-z0-9._~+/-]+=*/giu, "Basic [redacted]")
    .replace(/(api[_-]?key|token|secret|password)=([^&\s]+)/giu, "$1=[redacted]");
}

function runPackageScript(scriptName) {
  const command = process.platform === "win32" ? "npm.cmd" : "npm";
  const args = ["run", scriptName];
  const startedAt = Date.now();
  const result = spawnSync(command, args, {
    cwd: rootDir,
    encoding: "utf8",
    env: {
      ...process.env,
      CI: "true"
    },
    maxBuffer: 1024 * 1024 * 10
  });
  const output = redactProcessOutput([result.stdout, result.stderr].filter(Boolean).join("\n"));

  return {
    command: [command, ...args].join(" "),
    durationMs: Date.now() - startedAt,
    error: result.error?.message,
    exitCode: result.status,
    outputTail: outputTail(output),
    signal: result.signal
  };
}

async function readText(filePath) {
  try {
    return await fs.readFile(filePath, "utf8");
  } catch (error) {
    if (error && error.code === "ENOENT") {
      return undefined;
    }

    throw error;
  }
}

async function readJson(filePath) {
  const contents = await readText(filePath);

  if (!contents) {
    return undefined;
  }

  return JSON.parse(contents);
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const results = [];
  const crossWorkflowHarnessSource = await readText(crossWorkflowHarnessPath);
  const childProcessLifecycleSource = await readText(childProcessLifecyclePath);
  const harnessLifecycleViolations = crossWorkflowHarnessSource && childProcessLifecycleSource
    ? validateCrossWorkflowHarnessLifecycleSource(
        crossWorkflowHarnessSource,
        childProcessLifecycleSource
      )
    : [violationName("harness_source_missing")];

  pushResult(
    results,
    "cross-workflow-ui-harness-lifecycle",
    "Cross-workflow UI harness uses the shared child lifecycle for clean Expo startup, exact-route readiness, isolated process-group signaling, and awaited shutdown",
    Boolean(crossWorkflowHarnessSource) &&
      Boolean(childProcessLifecycleSource) &&
      harnessLifecycleViolations.length === 0,
    {
      paths: [crossWorkflowHarnessRelativePath, childProcessLifecycleRelativePath],
      violations: harnessLifecycleViolations
    }
  );

  const crossWorkflowUiSweepRun = runPackageScript("test:e2e:enterprise-ui-cross-workflow");
  const crossWorkflowEvidence = await readJson(crossWorkflowEvidencePath);
  const behaviorViolations = validateCrossWorkflowUiBehaviorEvidence(crossWorkflowEvidence, {
    screenshotExists: nonEmptyFileExists
  });

  pushResult(
    results,
    "cross-workflow-ui-runtime-behavior-evidence",
    "Cross-workflow UI verifier validates runtime browser evidence for responsive layouts, keyboard activation, injected network recovery, endpoint hydration, screenshots, and clean console/network behavior",
    crossWorkflowUiSweepRun.exitCode === 0 &&
      !crossWorkflowUiSweepRun.signal &&
      !crossWorkflowUiSweepRun.error &&
      behaviorViolations.length === 0,
    {
      ...crossWorkflowUiSweepRun,
      behaviorEvidence: crossWorkflowBehaviorEvidence,
      behaviorReportPath: crossWorkflowEvidencePath,
      behaviorViolations,
      observedScenarioNames: crossWorkflowEvidence?.results?.map((result) => result.name) ?? [],
      requiredScript: "test:e2e:enterprise-ui-cross-workflow"
    }
  );

  for (const contract of wiringContracts) {
    const absolutePath = path.join(rootDir, contract.file);
    const contents = await readText(absolutePath);

    pushResult(results, `${contract.file}:exists`, `${contract.title} file exists`, Boolean(contents), {
      path: absolutePath
    });

    if (!contents) {
      continue;
    }

    for (const check of contract.checks) {
      const missing = missingTokens(contents, check.tokens);

      pushResult(results, check.name, `${contract.title}: ${check.name}`, missing.length === 0, {
        file: contract.file,
        missing,
        requiredTokens: check.tokens
      });
    }
  }

  const packageJson = JSON.parse(await fs.readFile(path.join(rootDir, "package.json"), "utf8"));

  for (const [scriptName, expectedCommand] of packageScripts) {
    const actualCommand = packageJson.scripts?.[scriptName];

    pushResult(
      results,
      `package-script-${scriptName}`,
      `package.json exposes ${scriptName}`,
      actualCommand === expectedCommand,
      {
        actualCommand,
        expectedCommand
      }
    );
  }

  const failed = results.filter((result) => result.status !== "passed");
  const report = {
    generatedAt: new Date().toISOString(),
    ok: failed.length === 0,
    reportPath,
    results,
    summary: {
      failed: failed.length,
      passed: results.length - failed.length,
      total: results.length
    }
  };

  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");

  console.log(
    JSON.stringify(
      {
        checks: results.map((result) => ({
          name: result.name,
          status: result.status
        })),
        ok: report.ok,
        reportPath
      },
      null,
      2
    )
  );

  if (!report.ok) {
    process.exitCode = 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(error.stack ?? error.message);
    process.exit(1);
  });
}
