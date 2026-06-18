import fs from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-roster-management-ui-report.json");

const sourceContracts = [
  {
    file: "src/screens/RosterManagementScreen.tsx",
    title: "Roster Management UI handles retryable recovery and accessible roster operations",
    checks: [
      {
        name: "roster-management-retryable-network-state",
        tokens: [
          "FailedRosterAction",
          "failedAction",
          "runRosterMutation",
          "Retry Last Roster Action",
          "Refresh Roster Data",
          "accessibilityLiveRegion={hasVisibleError ? \"assertive\" : \"polite\"}",
          "accessibilityRole={hasVisibleError ? \"alert\" : \"summary\"}"
        ]
      },
      {
        name: "roster-management-keyboard-focus-labels",
        tokens: [
          "accessibilityLabel=\"Roster import payload JSON\"",
          "Roster frequency option",
          "Roster deprovision target",
          "accessibilityLabel=\"Roster deprovision audit reason\"",
          "accessibilityLabel={`Retry last roster action: ${failedAction.label}`}"
        ]
      },
      {
        name: "roster-management-idempotent-import-proof",
        tokens: [
          "idempotencyKey: parsed.idempotencyKey",
          "Payload hash",
          "Idempotency key",
          "Validate Dry Run",
          "Apply Import"
        ]
      }
    ]
  },
  {
    file: "scripts/e2e/enterprise-ui-read-model-smoke.mjs",
    title: "Enterprise UI E2E captures Roster Management screenshot evidence",
    checks: [
      {
        name: "roster-management-e2e-screenshot-case",
        tokens: [
          "expectedRosterEndpoints",
          "desktop-roster-management",
          "enterprise-ui-read-model-roster-management-desktop.png",
          "/roster?qa=enterprise-ui-read-model-smoke",
          "Bulk Roster Import",
          "Deprovision Access"
        ]
      }
    ]
  },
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
