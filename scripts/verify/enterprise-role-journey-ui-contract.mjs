import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-role-journey-ui-report.json");

const sourceContracts = [
  {
    file: "scripts/e2e/enterprise-role-journey-sweep.mjs",
    title: "Enterprise role journey UI sweep covers launch owner, teacher, school admin, and district admin flows",
    checks: [
      {
        name: "role-journey-personas",
        tokens: [
          "launch-owner-journey",
          "teacher-journey",
          "school-admin-journey",
          "district-admin-journey"
        ]
      },
      {
        name: "role-journey-routes",
        tokens: [
          "/implementation",
          "/district-launch",
          "/create",
          "/templates",
          "/assignments",
          "/school",
          "/roster",
          "/billing",
          "/admin-center",
          "/security",
          "/compliance"
        ]
      },
      {
        name: "role-journey-api-assertions",
        tokens: [
          "waitForEndpointHits",
          "/api/enterprise/snapshot",
          "/api/enterprise/implementation-readiness",
          "/api/enterprise/district-launch-console",
          "/api/enterprise/lms-sync-queue",
          "/api/enterprise/security/sso-readiness",
          "/api/enterprise/security/idp-directory-readiness",
          "/api/enterprise/reports/trust-evidence"
        ]
      },
      {
        name: "role-journey-screenshot-evidence",
        tokens: [
          "enterprise-role-journey-launch-owner.png",
          "enterprise-role-journey-teacher.png",
          "enterprise-role-journey-school-admin.png",
          "enterprise-role-journey-district-admin.png"
        ]
      }
    ]
  },
  {
    file: "scripts/verify/enterprise-production-readiness.mjs",
    title: "Production readiness runs role journey UI contract",
    checks: [
      {
        name: "production-readiness-role-journey-ui",
        tokens: [
          "verify:enterprise-role-journey-ui",
          "enterprise-role-journey-ui",
          "Role-based enterprise journey E2E coverage"
        ]
      }
    ]
  },
  {
    file: "docs/enterprise-security-baseline.md",
    title: "Security baseline records role journey UI coverage",
    checks: [
      {
        name: "baseline-role-journey-ui",
        tokens: [
          "npm run verify:enterprise-role-journey-ui",
          "npm run test:e2e:enterprise-role-journey",
          "Web role journey coverage",
          "launch owner, teacher, school admin, and district admin"
        ]
      }
    ]
  }
];

const packageScripts = new Map([
  [
    "verify:enterprise-role-journey-ui",
    "node scripts/verify/enterprise-role-journey-ui-contract.mjs"
  ],
  [
    "test:e2e:enterprise-role-journey",
    "node scripts/e2e/enterprise-role-journey-sweep.mjs"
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
  const roleJourneyUiSweepRun = runPackageScript("test:e2e:enterprise-role-journey");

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
    "role-journey-ui-sweep-e2e",
    "Role Journey UI verifier executes the launch-owner, teacher, school-admin, and district-admin browser sweep",
    roleJourneyUiSweepRun.exitCode === 0 &&
      !roleJourneyUiSweepRun.signal &&
      !roleJourneyUiSweepRun.error,
    {
      ...roleJourneyUiSweepRun,
      requiredScript: "test:e2e:enterprise-role-journey"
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
