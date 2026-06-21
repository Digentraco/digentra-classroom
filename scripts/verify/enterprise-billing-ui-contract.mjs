import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-billing-ui-report.json");

const sourceContracts = [
  {
    file: "src/screens/BillingPlanScreen.tsx",
    title: "Billing UI handles plan recovery and accessible capacity controls",
    checks: [
      {
        name: "billing-retryable-network-state",
        tokens: [
          "FailedBillingAction",
          "failedAction",
          "runBillingMutation",
          "Retry Last Billing Action",
          "Refresh Billing Data",
          "accessibilityLiveRegion={hasVisibleError ? \"assertive\" : \"polite\"}",
          "accessibilityRole={hasVisibleError ? \"alert\" : \"summary\"}"
        ]
      },
      {
        name: "billing-keyboard-focus-labels",
        tokens: [
          "accessibilityLabel={`Retry last billing action: ${failedAction.label}`}",
          "Select tenant plan",
          "Select billing status",
          "Billing owner email",
          "Billing renewal ISO date",
          "Teacher seat limit",
          "Student seat limit",
          "Save billing plan"
        ]
      },
      {
        name: "billing-enterprise-surfaces",
        tokens: [
          "Tenant Contract",
          "Capacity Usage",
          "Organization Capacity",
          "Limit Events"
        ]
      }
    ]
  },
  {
    file: "scripts/e2e/enterprise-ui-read-model-smoke.mjs",
    title: "Enterprise UI E2E captures Billing screenshot evidence",
    checks: [
      {
        name: "billing-e2e-screenshot-case",
        tokens: [
          "expectedBillingEndpoints",
          "desktop-billing-plan",
          "enterprise-ui-read-model-billing-desktop.png",
          "/billing?qa=enterprise-ui-read-model-smoke",
          "Limit Events"
        ]
      }
    ]
  },
  {
    file: "scripts/verify/enterprise-production-readiness.mjs",
    title: "Production readiness runs Billing UI contract",
    checks: [
      {
        name: "production-readiness-billing-ui",
        tokens: [
          "verify:enterprise-billing-ui",
          "enterprise-billing-ui",
          "Billing UI recovery, plan controls, and screenshot coverage"
        ]
      }
    ]
  },
  {
    file: "docs/enterprise-security-baseline.md",
    title: "Security baseline records Billing UI hardening",
    checks: [
      {
        name: "baseline-billing-ui",
        tokens: [
          "npm run verify:enterprise-billing-ui",
          "Web billing plan hardening",
          "retryable billing plan updates"
        ]
      }
    ]
  }
];

const packageScripts = new Map([
  [
    "verify:enterprise-billing-ui",
    "node scripts/verify/enterprise-billing-ui-contract.mjs"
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
  const billingUiReadModelSmokeRun = runPackageScript("test:e2e:enterprise-ui");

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
    "billing-ui-read-model-smoke-e2e",
    "Billing UI verifier executes the enterprise read-model smoke E2E for plan recovery, capacity controls, limit-event evidence, and screenshot evidence",
    billingUiReadModelSmokeRun.exitCode === 0 &&
      !billingUiReadModelSmokeRun.signal &&
      !billingUiReadModelSmokeRun.error,
    {
      ...billingUiReadModelSmokeRun,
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
