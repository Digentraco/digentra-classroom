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
