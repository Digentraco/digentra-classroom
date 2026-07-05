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
const reportPath = path.join(rootDir, "work", "enterprise-roster-management-ui-report.json");
const readModelSmokeReportPath = enterpriseUiReadModelSmokeReportPath(rootDir, {
  surface: "desktop-roster-management"
});

const rosterManagementBehaviorEvidence = {
  expectedEndpoints: ["/api/enterprise/audit-log", "/api/enterprise/snapshot"],
  interactionActions: ["Validate roster import dry run", "Apply roster import"],
  interactionProofAssertions: [
    "Latest import",
    "Validated",
    "Applied",
    "Idempotency key",
    "Payload hash"
  ],
  minTextLength: 1000,
  name: "desktop-roster-management",
  screenshotFileName: "enterprise-ui-read-model-roster-management-desktop.png",
  textAssertions: [
    "Roster Management",
    "Bulk Roster Import",
    "Scheduled SIS Sync",
    "Import Issue Queue",
    "Deprovision Access"
  ],
  title: "Enterprise Roster Management UI",
  violationPrefix: "roster_management_ui",
  viewport: { height: 1200, width: 1440 }
};

const wiringContracts = [
  {
    file: "scripts/verify/enterprise-production-readiness.mjs",
    title: "Production readiness runs Roster Management UI contract",
    checks: [
      {
        name: "production-readiness-roster-management-ui",
        tokens: [
          "verify:enterprise-roster-management-ui",
          "enterprise-roster-management-ui",
          "Roster Management UI recovery, idempotent import, and screenshot coverage"
        ]
      }
    ]
  },
  {
    file: "docs/enterprise-security-baseline.md",
    title: "Security baseline records Roster Management UI hardening",
    checks: [
      {
        name: "baseline-roster-management-ui",
        tokens: [
          "npm run verify:enterprise-roster-management-ui",
          "Web roster management hardening",
          "idempotency-keyed roster imports"
        ]
      }
    ]
  }
];

const packageScripts = new Map([
  [
    "verify:enterprise-roster-management-ui",
    "node scripts/verify/enterprise-roster-management-ui-contract.mjs"
  ]
]);

function missingTokens(contents, tokens) {
  return tokens.filter((token) => !contents.includes(token));
}

export function validateRosterManagementUiBehaviorEvidence(report, options = {}) {
  return validateEnterpriseUiSmokeBehaviorEvidence(report, rosterManagementBehaviorEvidence, options);
}

export function assertRosterManagementUiBehaviorEvidence(report, options = {}) {
  assertEnterpriseUiSmokeBehaviorEvidence(report, rosterManagementBehaviorEvidence, options);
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
  const rosterManagementUiReadModelSmokeRun = runPackageScript("test:e2e:enterprise-ui", [
    "--surface=desktop-roster-management",
    `--report=${readModelSmokeReportPath}`
  ]);
  const readModelSmokeReport = await readEnterpriseUiSmokeReport(readModelSmokeReportPath);
  const rosterManagementResult = findEnterpriseUiSmokeResult(
    readModelSmokeReport,
    rosterManagementBehaviorEvidence
  );
  const screenshotPaths = await buildEnterpriseUiSmokeScreenshotPathSet(
    readModelSmokeReport,
    rosterManagementBehaviorEvidence
  );
  const behaviorViolations = validateRosterManagementUiBehaviorEvidence(readModelSmokeReport, {
    screenshotExists: (screenshotPath) => screenshotPaths.has(path.resolve(screenshotPath))
  });

  pushResult(
    results,
    "roster-management-ui-runtime-behavior-evidence",
    "Roster Management UI verifier validates runtime browser evidence for import idempotency proof, roster/deprovision controls, endpoint hydration, viewport, and screenshot output",
    rosterManagementUiReadModelSmokeRun.exitCode === 0 &&
      !rosterManagementUiReadModelSmokeRun.signal &&
      !rosterManagementUiReadModelSmokeRun.error &&
      behaviorViolations.length === 0,
    {
      ...rosterManagementUiReadModelSmokeRun,
      behaviorEvidence: rosterManagementBehaviorEvidence,
      behaviorReportPath: readModelSmokeReportPath,
      behaviorViolations,
      observedRosterManagementResult: observedEnterpriseUiSmokeResult(rosterManagementResult),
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
