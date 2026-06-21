import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-admin-command-center-ui-report.json");

const sourceContracts = [
  {
    file: "src/screens/AdminCommandCenterScreen.tsx",
    title: "Admin Command Center UI handles enterprise recovery and accessibility",
    checks: [
      {
        name: "admin-command-center-retryable-network-state",
        tokens: [
          "FailedAdminAction",
          "failedAction",
          "runAdminMutation",
          "Retry Last Admin Action",
          "Refresh Admin Center",
          "accessibilityLiveRegion={hasVisibleError ? \"assertive\" : \"polite\"}",
          "accessibilityRole={hasVisibleError ? \"alert\" : \"summary\"}"
        ]
      },
      {
        name: "admin-command-center-keyboard-focus-labels",
        tokens: [
          "accessibilityLabel=\"Admin audit search\"",
          "Admin audit filter",
          "accessibilityLabel={`Retry last admin action: ${failedAction.label}`}",
          "accessibilityLabel=\"Refresh Admin Command Center read models\""
        ]
      },
      {
        name: "admin-command-center-incident-trust-surfaces",
        tokens: [
          "Enterprise Trust Evidence",
          "Incident Response Center",
          "Export Trust Bundle",
          "Log Incident",
          "Complete Step",
          "Resolve Incident"
        ]
      }
    ]
  },
  {
    file: "scripts/e2e/enterprise-ui-read-model-smoke.mjs",
    title: "Enterprise UI E2E captures Admin Command Center screenshot evidence",
    checks: [
      {
        name: "admin-command-center-e2e-screenshot-case",
        tokens: [
          "expectedAdminCommandCenterEndpoints",
          "desktop-admin-command-center",
          "enterprise-ui-read-model-admin-command-center-desktop.png",
          "/admin-center?qa=enterprise-ui-read-model-smoke",
          "Enterprise Trust Evidence",
          "Incident Response Center"
        ]
      }
    ]
  },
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
  const adminCommandCenterUiReadModelSmokeRun = runPackageScript("test:e2e:enterprise-ui");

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
    "admin-command-center-ui-read-model-smoke-e2e",
    "Admin Command Center UI verifier executes the enterprise read-model smoke E2E for trust, incident, retry recovery, accessible command actions, and screenshot evidence",
    adminCommandCenterUiReadModelSmokeRun.exitCode === 0 &&
      !adminCommandCenterUiReadModelSmokeRun.signal &&
      !adminCommandCenterUiReadModelSmokeRun.error,
    {
      ...adminCommandCenterUiReadModelSmokeRun,
      requiredScript: "test:e2e:enterprise-ui"
    }
  );

  const packageJsonPath = path.join(rootDir, "package.json");
  const packageJson = JSON.parse(await fs.readFile(packageJsonPath, "utf8"));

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

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
