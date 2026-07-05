import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  assertEnterpriseUiSmokeBehaviorEvidence,
  buildEnterpriseUiSmokeScreenshotPathSet,
  enterpriseUiReadModelSmokeReportPath,
  findEnterpriseUiSmokeResult,
  observedEnterpriseUiSmokeResult,
  readEnterpriseUiSmokeReport,
  validateEnterpriseUiSmokeBehaviorEvidence
} from "./enterprise-ui-smoke-behavior-evidence.mjs";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-reports-ui-report.json");
const readModelSmokeReportPath = enterpriseUiReadModelSmokeReportPath(rootDir, {
  surface: "desktop-enterprise-reports"
});

const reportsBehaviorEvidence = {
  expectedEndpoints: [
    "/api/enterprise/audit-log",
    "/api/enterprise/reports/exports",
    "/api/enterprise/reports/renewal-evidence",
    "/api/enterprise/reports/usage",
    "/api/enterprise/snapshot"
  ],
  interactionActions: [
    "Create renewal evidence export as JSON",
    "Select report type Audit",
    "Select report export format JSON",
    "Create Audit Activity report export as JSON"
  ],
  interactionProofAssertions: [
    "Recent Report Exports",
    "Audit Activity",
    "Renewal Evidence Packet",
    "JSON -",
    "Export Report"
  ],
  minTextLength: 2200,
  name: "desktop-enterprise-reports",
  screenshotFileName: "enterprise-ui-read-model-reports-desktop.png",
  textAssertions: [
    "Enterprise Reports",
    "Renewal Evidence Packet",
    "Export Report",
    "Executive Summary",
    "Recent Report Exports"
  ],
  title: "Enterprise Reports UI",
  violationPrefix: "reports_ui",
  viewport: { height: 1300, width: 1440 }
};

const wiringContracts = [
  {
    file: "scripts/verify/enterprise-production-readiness.mjs",
    title: "Production readiness runs Reports UI contract",
    checks: [
      {
        name: "production-readiness-reports-ui",
        tokens: [
          "verify:enterprise-reports-ui",
          "enterprise-reports-ui",
          "Enterprise Reports UI recovery, export controls, and screenshot coverage"
        ]
      }
    ]
  },
  {
    file: "docs/enterprise-security-baseline.md",
    title: "Security baseline records Reports UI hardening",
    checks: [
      {
        name: "baseline-reports-ui",
        tokens: [
          "npm run verify:enterprise-reports-ui",
          "Web enterprise reports hardening",
          "retryable report and renewal evidence exports"
        ]
      }
    ]
  }
];

const packageScripts = new Map([
  [
    "verify:enterprise-reports-ui",
    "node scripts/verify/enterprise-reports-ui-contract.mjs"
  ]
]);

function missingTokens(contents, tokens) {
  return tokens.filter((token) => !contents.includes(token));
}

export function validateReportsUiBehaviorEvidence(report, options = {}) {
  return validateEnterpriseUiSmokeBehaviorEvidence(report, reportsBehaviorEvidence, options);
}

export function assertReportsUiBehaviorEvidence(report, options = {}) {
  assertEnterpriseUiSmokeBehaviorEvidence(report, reportsBehaviorEvidence, options);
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

function runPackageScript(scriptName, scriptArgs = []) {
  const command = process.platform === "win32" ? "npm.cmd" : "npm";
  const args = ["run", scriptName, ...(scriptArgs.length ? ["--", ...scriptArgs] : [])];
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

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const results = [];
  const reportsUiReadModelSmokeRun = runPackageScript("test:e2e:enterprise-ui", [
    "--surface=desktop-enterprise-reports",
    `--report=${readModelSmokeReportPath}`
  ]);
  const readModelSmokeReport = await readEnterpriseUiSmokeReport(readModelSmokeReportPath);
  const reportsResult = findEnterpriseUiSmokeResult(
    readModelSmokeReport,
    reportsBehaviorEvidence
  );
  const screenshotPaths = await buildEnterpriseUiSmokeScreenshotPathSet(
    readModelSmokeReport,
    reportsBehaviorEvidence
  );
  const behaviorViolations = validateReportsUiBehaviorEvidence(readModelSmokeReport, {
    screenshotExists: (screenshotPath) => screenshotPaths.has(path.resolve(screenshotPath))
  });

  pushResult(
    results,
    "reports-ui-runtime-behavior-evidence",
    "Reports UI verifier validates runtime browser evidence for report export, renewal evidence export, accessible reporting controls, endpoint hydration, viewport, and screenshot output",
    reportsUiReadModelSmokeRun.exitCode === 0 &&
      !reportsUiReadModelSmokeRun.signal &&
      !reportsUiReadModelSmokeRun.error &&
      behaviorViolations.length === 0,
    {
      ...reportsUiReadModelSmokeRun,
      behaviorEvidence: reportsBehaviorEvidence,
      behaviorReportPath: readModelSmokeReportPath,
      behaviorViolations,
      observedReportsResult: observedEnterpriseUiSmokeResult(reportsResult),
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
