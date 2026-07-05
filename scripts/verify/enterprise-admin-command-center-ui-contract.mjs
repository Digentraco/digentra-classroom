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
const reportPath = path.join(rootDir, "work", "enterprise-admin-command-center-ui-report.json");
const readModelSmokeReportPath = enterpriseUiReadModelSmokeReportPath(rootDir, {
  surface: "desktop-admin-command-center"
});

const adminCommandCenterBehaviorEvidence = {
  expectedEndpoints: [
    "/api/enterprise/accessibility",
    "/api/enterprise/audit-log",
    "/api/enterprise/continuity",
    "/api/enterprise/incidents",
    "/api/enterprise/procurement-readiness",
    "/api/enterprise/reports/exports",
    "/api/enterprise/reports/trust-evidence",
    "/api/enterprise/service-health"
  ],
  interactionActions: [
    "Export trust evidence bundle from admin command center",
    "Log enterprise incident from admin command center",
    "Complete latest enterprise incident runbook step",
    "Resolve latest enterprise incident",
    "Admin export format JSON",
    "Admin audit filter Exports"
  ],
  interactionFieldLabels: ["Admin audit search"],
  interactionProofAssertions: [
    "Enterprise Trust Evidence",
    "Incident Response Center",
    "Platform Health & Observability",
    "Audit Search"
  ],
  minTextLength: 2000,
  name: "desktop-admin-command-center",
  screenshotFileName: "enterprise-ui-read-model-admin-command-center-desktop.png",
  textAssertions: [
    "Admin Command Center",
    "Enterprise Trust Evidence",
    "Incident Response Center",
    "Platform Health & Observability",
    "Audit Search"
  ],
  title: "Enterprise Admin Command Center UI",
  violationPrefix: "admin_command_center_ui",
  viewport: { height: 1200, width: 1440 }
};

const wiringContracts = [
  {
    file: "scripts/verify/enterprise-production-readiness.mjs",
    title: "Production readiness runs Admin Command Center UI contract",
    checks: [
      {
        name: "production-readiness-admin-command-center-ui",
        tokens: [
          "verify:enterprise-admin-command-center-ui",
          "enterprise-admin-command-center-ui",
          "Admin Command Center recovery, accessibility, and screenshot coverage"
        ]
      }
    ]
  },
  {
    file: "docs/enterprise-security-baseline.md",
    title: "Security baseline records Admin Command Center UI hardening",
    checks: [
      {
        name: "baseline-admin-command-center-ui",
        tokens: [
          "npm run verify:enterprise-admin-command-center-ui",
          "Web admin command center hardening",
          "keyboard/focus recovery"
        ]
      }
    ]
  }
];

const packageScripts = new Map([
  [
    "verify:enterprise-admin-command-center-ui",
    "node scripts/verify/enterprise-admin-command-center-ui-contract.mjs"
  ]
]);

function missingTokens(contents, tokens) {
  return tokens.filter((token) => !contents.includes(token));
}

export function validateAdminCommandCenterUiBehaviorEvidence(report, options = {}) {
  return validateEnterpriseUiSmokeBehaviorEvidence(report, adminCommandCenterBehaviorEvidence, options);
}

export function assertAdminCommandCenterUiBehaviorEvidence(report, options = {}) {
  assertEnterpriseUiSmokeBehaviorEvidence(report, adminCommandCenterBehaviorEvidence, options);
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
  const adminCommandCenterUiReadModelSmokeRun = runPackageScript("test:e2e:enterprise-ui", [
    "--surface=desktop-admin-command-center",
    `--report=${readModelSmokeReportPath}`
  ]);
  const readModelSmokeReport = await readEnterpriseUiSmokeReport(readModelSmokeReportPath);
  const adminCommandCenterResult = findEnterpriseUiSmokeResult(
    readModelSmokeReport,
    adminCommandCenterBehaviorEvidence
  );
  const screenshotPaths = await buildEnterpriseUiSmokeScreenshotPathSet(
    readModelSmokeReport,
    adminCommandCenterBehaviorEvidence
  );
  const behaviorViolations = validateAdminCommandCenterUiBehaviorEvidence(readModelSmokeReport, {
    screenshotExists: (screenshotPath) => screenshotPaths.has(path.resolve(screenshotPath))
  });

  pushResult(
    results,
    "admin-command-center-ui-runtime-behavior-evidence",
    "Admin Command Center UI verifier validates runtime browser evidence for trust export, incident creation, command accessibility, endpoint hydration, viewport, and screenshot output",
    adminCommandCenterUiReadModelSmokeRun.exitCode === 0 &&
      !adminCommandCenterUiReadModelSmokeRun.signal &&
      !adminCommandCenterUiReadModelSmokeRun.error &&
      behaviorViolations.length === 0,
    {
      ...adminCommandCenterUiReadModelSmokeRun,
      behaviorEvidence: adminCommandCenterBehaviorEvidence,
      behaviorReportPath: readModelSmokeReportPath,
      behaviorViolations,
      observedAdminCommandCenterResult: observedEnterpriseUiSmokeResult(adminCommandCenterResult),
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
        ok: report.ok,
        reportPath,
        checks: results.map((result) => ({
          name: result.name,
          status: result.status
        }))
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
