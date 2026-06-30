import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-access-control-ui-report.json");
const readModelSmokeReportPath = path.join(
  rootDir,
  "work",
  "e2e",
  "enterprise-ui-read-model-smoke-report.json"
);

const accessControlBehaviorEvidence = {
  expectedEndpoints: ["/api/enterprise/audit-log", "/api/enterprise/snapshot"],
  minTextLength: 1000,
  name: "desktop-access-control",
  screenshotFileName: "enterprise-ui-read-model-access-control-desktop.png",
  textAssertions: [
    "Access Control",
    "Security Action Review",
    "Role Permission Matrix",
    "Access Review",
    "Active Sessions"
  ],
  viewport: { height: 1100, width: 1440 }
};

const wiringContracts = [
  {
    file: "scripts/verify/enterprise-production-readiness.mjs",
    title: "Production readiness runs Access Control UI contract",
    checks: [
      {
        name: "production-readiness-access-control-ui",
        tokens: [
          "verify:enterprise-access-control-ui",
          "enterprise-access-control-ui",
          "Access Control UI destructive-action review, recovery, and screenshot coverage"
        ]
      }
    ]
  },
  {
    file: "docs/enterprise-security-baseline.md",
    title: "Security baseline records Access Control UI hardening",
    checks: [
      {
        name: "baseline-access-control-ui",
        tokens: [
          "npm run verify:enterprise-access-control-ui",
          "Web access control action review",
          "screenshot-backed accessibility checks"
        ]
      }
    ]
  }
];

const packageScripts = new Map([
  [
    "verify:enterprise-access-control-ui",
    "node scripts/verify/enterprise-access-control-ui-contract.mjs"
  ]
]);

function missingTokens(contents, tokens) {
  return tokens.filter((token) => !contents.includes(token));
}

export function validateAccessControlUiBehaviorEvidence(
  report,
  {
    screenshotExists = () => Boolean(true)
  } = {}
) {
  const violations = [];
  const accessControlResult = report?.results?.find(
    (result) => result?.name === accessControlBehaviorEvidence.name
  );

  if (report?.ok !== true) {
    violations.push("access_control_ui_e2e_report_not_ok");
  }

  if (!accessControlResult) {
    violations.push("access_control_ui_result_missing");
    return violations;
  }

  if (accessControlResult.responseIssues?.length > 0) {
    violations.push("access_control_ui_response_issues_present");
  }

  if (accessControlResult.consoleMessages?.length > 0) {
    violations.push("access_control_ui_console_issues_present");
  }

  const missingEndpoints = accessControlBehaviorEvidence.expectedEndpoints.filter(
    (expectedPath) =>
      !accessControlResult.responses?.some(
        (response) => response.path === expectedPath && Number(response.status) < 400
      )
  );
  if (missingEndpoints.length > 0) {
    violations.push("access_control_ui_expected_endpoint_missing");
  }

  const missingTextAssertions = accessControlBehaviorEvidence.textAssertions.filter(
    (assertion) => !accessControlResult.textAssertions?.includes(assertion)
  );
  if (missingTextAssertions.length > 0) {
    violations.push("access_control_ui_text_assertion_missing");
  }

  if ((accessControlResult.textLength ?? 0) < accessControlBehaviorEvidence.minTextLength) {
    violations.push("access_control_ui_text_too_short");
  }

  if (
    accessControlResult.viewport?.width !== accessControlBehaviorEvidence.viewport.width ||
    accessControlResult.viewport?.height !== accessControlBehaviorEvidence.viewport.height
  ) {
    violations.push("access_control_ui_viewport_mismatch");
  }

  if (
    typeof accessControlResult.screenshotPath !== "string" ||
    !accessControlResult.screenshotPath.endsWith(accessControlBehaviorEvidence.screenshotFileName)
  ) {
    violations.push("access_control_ui_screenshot_path_mismatch");
  } else if (!screenshotExists(accessControlResult.screenshotPath)) {
    violations.push("access_control_ui_screenshot_missing");
  }

  return violations;
}

export function assertAccessControlUiBehaviorEvidence(report, options = {}) {
  const violations = validateAccessControlUiBehaviorEvidence(report, options);

  if (violations.length > 0) {
    throw new Error(`Enterprise Access Control UI behavior failed: ${violations.join(", ")}`);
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

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const results = [];
  const accessControlUiReadModelSmokeRun = runPackageScript("test:e2e:enterprise-ui");
  const readModelSmokeReport = await readJson(readModelSmokeReportPath);
  const accessControlResult = readModelSmokeReport?.results?.find(
    (result) => result?.name === accessControlBehaviorEvidence.name
  );
  const screenshotPaths = new Set();

  if (
    typeof accessControlResult?.screenshotPath === "string" &&
    (await nonEmptyFileExists(accessControlResult.screenshotPath))
  ) {
    screenshotPaths.add(path.resolve(accessControlResult.screenshotPath));
  }

  const behaviorViolations = validateAccessControlUiBehaviorEvidence(readModelSmokeReport, {
    screenshotExists: (screenshotPath) => screenshotPaths.has(path.resolve(screenshotPath))
  });

  pushResult(
    results,
    "access-control-ui-runtime-behavior-evidence",
    "Access Control UI verifier validates runtime browser evidence for review guards, endpoint hydration, viewport, text assertions, and screenshot output",
    accessControlUiReadModelSmokeRun.exitCode === 0 &&
      !accessControlUiReadModelSmokeRun.signal &&
      !accessControlUiReadModelSmokeRun.error &&
      behaviorViolations.length === 0,
    {
      ...accessControlUiReadModelSmokeRun,
      behaviorEvidence: accessControlBehaviorEvidence,
      behaviorReportPath: readModelSmokeReportPath,
      behaviorViolations,
      observedAccessControlResult: accessControlResult
        ? {
            consoleMessages: accessControlResult.consoleMessages,
            expectedEndpoints: accessControlResult.expectedEndpoints,
            name: accessControlResult.name,
            responseIssues: accessControlResult.responseIssues,
            responses: accessControlResult.responses,
            screenshotPath: accessControlResult.screenshotPath,
            textAssertions: accessControlResult.textAssertions,
            textLength: accessControlResult.textLength,
            viewport: accessControlResult.viewport
          }
        : undefined,
      requiredScript: "test:e2e:enterprise-ui"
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
