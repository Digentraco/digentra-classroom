import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-reports-ui-report.json");

const sourceContracts = [
  {
    file: "src/screens/EnterpriseReportsScreen.tsx",
    title: "Enterprise Reports UI handles export recovery and accessible reporting controls",
    checks: [
      {
        name: "reports-retryable-network-state",
        tokens: [
          "FailedReportsAction",
          "failedAction",
          "runReportsMutation",
          "Retry Last Reports Action",
          "Refresh Enterprise Reports Data",
          "accessibilityLiveRegion={hasVisibleError ? \"assertive\" : \"polite\"}",
          "accessibilityRole={hasVisibleError ? \"alert\" : \"summary\"}"
        ]
      },
      {
        name: "reports-keyboard-focus-labels",
        tokens: [
          "accessibilityLabel={`Retry last reports action: ${failedAction.label}`}",
          "Select report type",
          "Select report export format",
          "Create renewal evidence export as",
          "Create ${titleCase(reportType)} report export as",
          "Access Review"
        ]
      },
      {
        name: "reports-enterprise-surfaces",
        tokens: [
          "Renewal Evidence Packet",
          "Export Report",
          "Executive Summary",
          "Action Activity",
          "Recent Audit Drill-down",
          "Policy Violation Drill-down",
          "Recent Report Exports"
        ]
      }
    ]
  },
  {
    file: "scripts/e2e/enterprise-ui-read-model-smoke.mjs",
    title: "Enterprise UI E2E captures Reports screenshot evidence",
    checks: [
      {
        name: "reports-e2e-screenshot-case",
        tokens: [
          "expectedReportsEndpoints",
          "desktop-enterprise-reports",
          "enterprise-ui-read-model-reports-desktop.png",
          "/reports?qa=enterprise-ui-read-model-smoke",
          "Recent Report Exports"
        ]
      }
    ]
  },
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

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const results = [];
  const reportsUiReadModelSmokeRun = runPackageScript("test:e2e:enterprise-ui");

  for (const contract of sourceContracts) {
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

  pushResult(
    results,
    "reports-ui-read-model-smoke-e2e",
    "Reports UI verifier executes the enterprise read-model smoke E2E for export recovery, renewal evidence exports, accessible reporting controls, and screenshot evidence",
    reportsUiReadModelSmokeRun.exitCode === 0 &&
      !reportsUiReadModelSmokeRun.signal &&
      !reportsUiReadModelSmokeRun.error,
    {
      ...reportsUiReadModelSmokeRun,
      requiredScript: "test:e2e:enterprise-ui"
    }
  );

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

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
