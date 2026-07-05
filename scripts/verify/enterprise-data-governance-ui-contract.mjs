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
const reportPath = path.join(rootDir, "work", "enterprise-data-governance-ui-report.json");
const readModelSmokeReportPath = enterpriseUiReadModelSmokeReportPath(rootDir, {
  surface: "desktop-data-governance"
});

const dataGovernanceBehaviorEvidence = {
  expectedEndpoints: [
    "/api/enterprise/audit-log",
    "/api/enterprise/data-governance/exports",
    "/api/enterprise/data-governance/retention-runs",
    "/api/enterprise/data-governance/subject-requests",
    "/api/enterprise/snapshot"
  ],
  interactionActions: [
    "Record tenant data export as JSON",
    "Run data retention dry run",
    "Create access data subject request",
    "Select data export scope tenant",
    "Select data export format JSON",
    "Set data request status to in review"
  ],
  interactionFieldLabels: [
    "Data subject request requester name",
    "Data subject request reason"
  ],
  interactionProofAssertions: [
    "POST /api/enterprise/data-governance/exports",
    "POST /api/enterprise/data-governance/retention-runs",
    "POST /api/enterprise/data-governance/subject-requests",
    "Recent Exports",
    "Retention Runs",
    "Student Data Requests",
    "Governance Audit"
  ],
  minTextLength: 1400,
  name: "desktop-data-governance",
  screenshotFileName: "enterprise-ui-read-model-data-governance-desktop.png",
  textAssertions: [
    "Data Governance",
    "Data Export",
    "Retention Policy",
    "Student Data Request",
    "Governance Audit"
  ],
  title: "Enterprise Data Governance UI",
  violationPrefix: "data_governance_ui",
  viewport: { height: 1300, width: 1440 }
};

const wiringContracts = [
  {
    file: "scripts/verify/enterprise-production-readiness.mjs",
    title: "Production readiness runs Data Governance UI contract",
    checks: [
      {
        name: "production-readiness-data-governance-ui",
        tokens: [
          "verify:enterprise-data-governance-ui",
          "enterprise-data-governance-ui",
          "Data Governance UI recovery, privacy controls, and screenshot coverage"
        ]
      }
    ]
  },
  {
    file: "docs/enterprise-security-baseline.md",
    title: "Security baseline records Data Governance UI hardening",
    checks: [
      {
        name: "baseline-data-governance-ui",
        tokens: [
          "npm run verify:enterprise-data-governance-ui",
          "Web data governance hardening",
          "retryable export, retention, and DSR actions"
        ]
      }
    ]
  }
];

const packageScripts = new Map([
  [
    "verify:enterprise-data-governance-ui",
    "node scripts/verify/enterprise-data-governance-ui-contract.mjs"
  ]
]);

function missingTokens(contents, tokens) {
  return tokens.filter((token) => !contents.includes(token));
}

export function validateDataGovernanceUiBehaviorEvidence(report, options = {}) {
  return validateEnterpriseUiSmokeBehaviorEvidence(report, dataGovernanceBehaviorEvidence, options);
}

export function assertDataGovernanceUiBehaviorEvidence(report, options = {}) {
  assertEnterpriseUiSmokeBehaviorEvidence(report, dataGovernanceBehaviorEvidence, options);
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
  const dataGovernanceUiReadModelSmokeRun = runPackageScript("test:e2e:enterprise-ui", [
    "--surface=desktop-data-governance",
    `--report=${readModelSmokeReportPath}`
  ]);
  const readModelSmokeReport = await readEnterpriseUiSmokeReport(readModelSmokeReportPath);
  const dataGovernanceResult = findEnterpriseUiSmokeResult(
    readModelSmokeReport,
    dataGovernanceBehaviorEvidence
  );
  const screenshotPaths = await buildEnterpriseUiSmokeScreenshotPathSet(
    readModelSmokeReport,
    dataGovernanceBehaviorEvidence
  );
  const behaviorViolations = validateDataGovernanceUiBehaviorEvidence(readModelSmokeReport, {
    screenshotExists: (screenshotPath) => screenshotPaths.has(path.resolve(screenshotPath))
  });

  pushResult(
    results,
    "data-governance-ui-runtime-behavior-evidence",
    "Data Governance UI verifier validates runtime browser evidence for export, retention dry-run, DSR creation, accessible privacy controls, endpoint hydration, viewport, and screenshot output",
    dataGovernanceUiReadModelSmokeRun.exitCode === 0 &&
      !dataGovernanceUiReadModelSmokeRun.signal &&
      !dataGovernanceUiReadModelSmokeRun.error &&
      behaviorViolations.length === 0,
    {
      ...dataGovernanceUiReadModelSmokeRun,
      behaviorEvidence: dataGovernanceBehaviorEvidence,
      behaviorReportPath: readModelSmokeReportPath,
      behaviorViolations,
      observedDataGovernanceResult: observedEnterpriseUiSmokeResult(dataGovernanceResult),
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
