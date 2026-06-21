import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-compliance-policy-ui-report.json");

const sourceContracts = [
  {
    file: "src/screens/CompliancePolicyScreen.tsx",
    title: "Compliance Policy UI handles remediation queues and retryable network failures",
    checks: [
      {
        name: "compliance-policy-remediation-pagination",
        tokens: [
          "violationFilters",
          "violationPageSize",
          "filteredViolations",
          "visibleViolations",
          "violationQueueStatus",
          "Policy Remediation Queue",
          "Previous",
          "Next",
          "No policy violations match this queue filter."
        ]
      },
      {
        name: "compliance-policy-retryable-network-state",
        tokens: [
          "Retry Last Action",
          "failedAction",
          "runComplianceMutation",
          "accessibilityLiveRegion=\"assertive\"",
          "accessibilityLiveRegion=\"polite\"",
          "accessibilityLabel=\"Policy effective date\"",
          "accessibilityLabel=\"Policy change summary\""
        ]
      }
    ]
  },
  {
    file: "scripts/e2e/enterprise-ui-read-model-smoke.mjs",
    title: "Enterprise UI E2E captures Compliance Policy remediation screenshot evidence",
    checks: [
      {
        name: "compliance-policy-e2e-screenshot-case",
        tokens: [
          "expectedComplianceEndpoints",
          "desktop-compliance-policy",
          "enterprise-ui-read-model-compliance-policy-desktop.png",
          "/compliance?qa=enterprise-ui-read-model-smoke",
          "Policy Remediation Queue"
        ]
      }
    ]
  },
  {
    file: "scripts/verify/enterprise-production-readiness.mjs",
    title: "Production readiness runs Compliance Policy UI contract",
    checks: [
      {
        name: "production-readiness-compliance-policy-ui",
        tokens: [
          "verify:enterprise-compliance-policy-ui",
          "enterprise-compliance-policy-ui",
          "Compliance Policy UI remediation queue, retry recovery, and screenshot coverage"
        ]
      }
    ]
  },
  {
    file: "docs/enterprise-security-baseline.md",
    title: "Security baseline records Compliance Policy UI hardening",
    checks: [
      {
        name: "baseline-compliance-policy-ui",
        tokens: [
          "npm run verify:enterprise-compliance-policy-ui",
          "Web compliance policy remediation queue",
          "retryable policy remediation actions"
        ]
      }
    ]
  }
];

const packageScripts = new Map([
  [
    "verify:enterprise-compliance-policy-ui",
    "node scripts/verify/enterprise-compliance-policy-ui-contract.mjs"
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
  const compliancePolicyUiReadModelSmokeRun = runPackageScript("test:e2e:enterprise-ui");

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
    "compliance-policy-ui-read-model-smoke-e2e",
    "Compliance Policy UI verifier executes the enterprise read-model smoke E2E for remediation queues, retry recovery, accessible policy actions, and screenshot evidence",
    compliancePolicyUiReadModelSmokeRun.exitCode === 0 &&
      !compliancePolicyUiReadModelSmokeRun.signal &&
      !compliancePolicyUiReadModelSmokeRun.error,
    {
      ...compliancePolicyUiReadModelSmokeRun,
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
