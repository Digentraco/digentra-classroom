import fs from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-session-tenant-operation-ui-report.json");

const sourceContracts = [
  {
    file: "scripts/e2e/enterprise-session-tenant-operation-sweep.mjs",
    title: "Enterprise session, tenant, and long-running operation UI sweep covers production role resilience",
    checks: [
      {
        name: "session-bootstrap-recovery",
        tokens: [
          "session-bootstrap-recovery",
          "REQUIRE_ENTERPRISE_SESSION",
          "/api/enterprise/auth/demo-session",
          "initial session-required snapshot 401",
          "session-backed snapshot retry",
          "partitionExpectedSessionConsole",
          "enterprise-session-bootstrap-recovery-school.png"
        ]
      },
      {
        name: "tenant-scoped-workspace-switch",
        tokens: [
          "tenant-scoped-workspace-switch",
          "/api/enterprise/workspace-mode",
          "tenantHeaderIssues",
          "x-digentra-tenant-id",
          "enterprise-tenant-scoped-workspace-switch.png"
        ]
      },
      {
        name: "long-running-operation-state",
        tokens: [
          "long-running-operation-state",
          "/api/enterprise/launch-work-orders/sla-monitor",
          "Syncing Workspace",
          "Monitoring...",
          "Launch SLA monitor digest was created.",
          "enterprise-long-operation-sla-monitor.png"
        ]
      }
    ]
  },
  {
    file: "scripts/verify/enterprise-production-readiness.mjs",
    title: "Production readiness runs session, tenant, and operation UI resilience contract",
    checks: [
      {
        name: "production-readiness-session-tenant-operation-ui",
        tokens: [
          "verify:enterprise-session-tenant-operation-ui",
          "enterprise-session-tenant-operation-ui",
          "Session, tenant, and long-running operation UI resilience"
        ]
      }
    ]
  },
  {
    file: "docs/enterprise-security-baseline.md",
    title: "Security baseline records session, tenant, and operation UI resilience",
    checks: [
      {
        name: "baseline-session-tenant-operation-ui",
        tokens: [
          "npm run verify:enterprise-session-tenant-operation-ui",
          "npm run test:e2e:enterprise-session-tenant-operation",
          "Web session, tenant, and long-running operation resilience",
          "session recovery, tenant-scoped workspace switching, and long-running admin operation"
        ]
      }
    ]
  }
];

const packageScripts = new Map([
  [
    "verify:enterprise-session-tenant-operation-ui",
    "node scripts/verify/enterprise-session-tenant-operation-ui-contract.mjs"
  ],
  [
    "test:e2e:enterprise-session-tenant-operation",
    "node scripts/e2e/enterprise-session-tenant-operation-sweep.mjs"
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
