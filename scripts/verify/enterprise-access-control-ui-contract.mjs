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
const reportPath = path.join(rootDir, "work", "enterprise-access-control-ui-report.json");
const readModelSmokeReportPath = enterpriseUiReadModelSmokeReportPath(rootDir, {
  surface: "desktop-access-control"
});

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
  title: "Enterprise Access Control UI",
  violationPrefix: "access_control_ui",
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
  options = {}
) {
  return validateEnterpriseUiSmokeBehaviorEvidence(report, accessControlBehaviorEvidence, options);
}

export function assertAccessControlUiBehaviorEvidence(report, options = {}) {
  assertEnterpriseUiSmokeBehaviorEvidence(report, accessControlBehaviorEvidence, options);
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
  const accessControlUiReadModelSmokeRun = runPackageScript("test:e2e:enterprise-ui", [
    "--surface=desktop-access-control",
    `--report=${readModelSmokeReportPath}`
  ]);
  const readModelSmokeReport = await readEnterpriseUiSmokeReport(readModelSmokeReportPath);
  const accessControlResult = findEnterpriseUiSmokeResult(
    readModelSmokeReport,
    accessControlBehaviorEvidence
  );
  const screenshotPaths = await buildEnterpriseUiSmokeScreenshotPathSet(
    readModelSmokeReport,
    accessControlBehaviorEvidence
  );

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
      observedAccessControlResult: observedEnterpriseUiSmokeResult(accessControlResult),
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
