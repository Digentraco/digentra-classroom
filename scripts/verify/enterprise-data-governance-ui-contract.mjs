import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-data-governance-ui-report.json");

const sourceContracts = [
  {
    file: "src/screens/DataGovernanceScreen.tsx",
    title: "Data Governance UI handles export, retention, and DSR recovery",
    checks: [
      {
        name: "data-governance-retryable-network-state",
        tokens: [
          "FailedDataGovernanceAction",
          "failedAction",
          "runDataGovernanceMutation",
          "Retry Last Data Governance Action",
          "Refresh Data Governance Data",
          "accessibilityLiveRegion={hasVisibleError ? \"assertive\" : \"polite\"}",
          "accessibilityRole={hasVisibleError ? \"alert\" : \"summary\"}"
        ]
      },
      {
        name: "data-governance-keyboard-focus-labels",
        tokens: [
          "accessibilityLabel={`Retry last data governance action: ${failedAction.label}`}",
          "Select data export scope",
          "Select data export format",
          "Data subject request requester name",
          "Data subject request reason",
          "Set ${request.studentName} data request status"
        ]
      },
      {
        name: "data-governance-enterprise-surfaces",
        tokens: [
          "Data Export",
          "Retention Policy",
          "Student Data Request",
          "Recent Exports",
          "Retention Runs",
          "Student Data Requests",
          "Governance Audit"
        ]
      }
    ]
  },
  {
    file: "scripts/e2e/enterprise-ui-read-model-smoke.mjs",
    title: "Enterprise UI E2E captures Data Governance screenshot evidence",
    checks: [
      {
        name: "data-governance-e2e-screenshot-case",
        tokens: [
          "expectedDataGovernanceEndpoints",
          "desktop-data-governance",
          "enterprise-ui-read-model-data-governance-desktop.png",
          "/data-governance?qa=enterprise-ui-read-model-smoke",
          "Governance Audit"
        ]
      }
    ]
  },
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
  const dataGovernanceUiReadModelSmokeRun = runPackageScript("test:e2e:enterprise-ui");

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
    "data-governance-ui-read-model-smoke-e2e",
    "Data Governance UI verifier executes the enterprise read-model smoke E2E for export, retention, DSR recovery, and screenshot evidence",
    dataGovernanceUiReadModelSmokeRun.exitCode === 0 &&
      !dataGovernanceUiReadModelSmokeRun.signal &&
      !dataGovernanceUiReadModelSmokeRun.error,
    {
      ...dataGovernanceUiReadModelSmokeRun,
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
