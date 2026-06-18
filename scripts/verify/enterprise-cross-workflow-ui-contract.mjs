import fs from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-cross-workflow-ui-report.json");

const sourceContracts = [
  {
    file: "scripts/e2e/enterprise-ui-cross-workflow-sweep.mjs",
    title: "Enterprise cross-workflow UI sweep covers responsive, keyboard, and network recovery",
    checks: [
      {
        name: "cross-workflow-responsive-screenshots",
        tokens: [
          "desktop-assignments-responsive",
          "mobile-data-governance-responsive",
          "enterprise-ui-cross-workflow-assignments-desktop.png",
          "enterprise-ui-cross-workflow-data-governance-mobile.png"
        ]
      },
      {
        name: "cross-workflow-keyboard-activation",
        tokens: [
          "keyboardActivate",
          "page.keyboard.press(\"Enter\")",
          "Select report type Audit",
          "Select tenant plan Enterprise"
        ]
      },
      {
        name: "cross-workflow-network-recovery",
        tokens: [
          "network-reports-export-recovery",
          "network-billing-plan-recovery",
          "**/api/enterprise/reports/exports",
          "**/api/enterprise/billing/plan",
          "Injected report export outage.",
          "Injected billing plan outage.",
          "Retry Last Reports Action",
          "Retry Last Billing Action"
        ]
      }
    ]
  },
  {
    file: "scripts/verify/enterprise-production-readiness.mjs",
    title: "Production readiness runs cross-workflow UI contract",
    checks: [
      {
        name: "production-readiness-cross-workflow-ui",
        tokens: [
          "verify:enterprise-cross-workflow-ui",
          "enterprise-cross-workflow-ui",
          "Cross-workflow UI responsive, keyboard, and network recovery sweep"
        ]
      }
    ]
  },
  {
    file: "docs/enterprise-security-baseline.md",
    title: "Security baseline records cross-workflow UI sweep",
    checks: [
      {
        name: "baseline-cross-workflow-ui",
        tokens: [
          "npm run verify:enterprise-cross-workflow-ui",
          "npm run test:e2e:enterprise-ui-cross-workflow",
          "Web cross-workflow resilience sweep",
          "responsive, keyboard, and network failure"
        ]
      }
    ]
  }
];

const packageScripts = new Map([
  [
    "verify:enterprise-cross-workflow-ui",
    "node scripts/verify/enterprise-cross-workflow-ui-contract.mjs"
  ],
  [
    "test:e2e:enterprise-ui-cross-workflow",
    "node scripts/e2e/enterprise-ui-cross-workflow-sweep.mjs"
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
