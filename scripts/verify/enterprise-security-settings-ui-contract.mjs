import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-security-settings-ui-report.json");

const sourceContracts = [
  {
    file: "src/screens/SecuritySettingsScreen.tsx",
    title: "Security Settings UI handles identity recovery and accessible tenant controls",
    checks: [
      {
        name: "security-settings-retryable-network-state",
        tokens: [
          "FailedSecurityAction",
          "failedAction",
          "runSecurityMutation",
          "Retry Last Security Action",
          "Refresh Security Data",
          "accessibilityLiveRegion={hasVisibleError ? \"assertive\" : \"polite\"}",
          "accessibilityRole={hasVisibleError ? \"alert\" : \"summary\"}"
        ]
      },
      {
        name: "security-settings-keyboard-focus-labels",
        tokens: [
          "accessibilityLabel=\"Require SSO for staff\"",
          "accessibilityLabel=\"SSO claim mapping key\"",
          "accessibilityLabel=\"IdP webhook signing secret\"",
          "accessibilityLabel=\"Security allowed email domains\"",
          "accessibilityLabel=\"Security legal hold reason\"",
          "accessibilityLabel={`Retry last security action: ${failedAction.label}`}"
        ]
      },
      {
        name: "security-settings-identity-and-policy-surfaces",
        tokens: [
          "Security Enforcement Readiness",
          "SSO Claim Mapping",
          "IdP Directory Sync",
          "Tenant Security Policy",
          "Retry Latest Event",
          "Save Security Policy"
        ]
      },
      {
        name: "security-settings-webhook-secret-preview-redaction",
        tokens: [
          "Webhook secret {latestDirectoryJob.webhookSecretConfigured ? \"set\" : \"not configured\"}"
        ],
        forbiddenTokens: [
          "latestDirectoryJob.webhookSecretPreview"
        ]
      }
    ]
  },
  {
    file: "scripts/e2e/enterprise-ui-read-model-smoke.mjs",
    title: "Enterprise UI E2E captures Security Settings screenshot evidence",
    checks: [
      {
        name: "security-settings-e2e-screenshot-case",
        tokens: [
          "expectedSecuritySettingsEndpoints",
          "desktop-security-settings",
          "enterprise-ui-read-model-security-settings-desktop.png",
          "/security?qa=enterprise-ui-read-model-smoke",
          "SSO Claim Mapping",
          "Tenant Security Policy"
        ]
      }
    ]
  },
  {
    file: "scripts/verify/enterprise-production-readiness.mjs",
    title: "Production readiness runs Security Settings UI contract",
    checks: [
      {
        name: "production-readiness-security-settings-ui",
        tokens: [
          "verify:enterprise-security-settings-ui",
          "enterprise-security-settings-ui",
          "Security Settings UI recovery, identity controls, and screenshot coverage"
        ]
      }
    ]
  },
  {
    file: "docs/enterprise-security-baseline.md",
    title: "Security baseline records Security Settings UI hardening",
    checks: [
      {
        name: "baseline-security-settings-ui",
        tokens: [
          "npm run verify:enterprise-security-settings-ui",
          "Web security settings hardening",
          "retryable identity controls"
        ]
      }
    ]
  }
];

const packageScripts = new Map([
  [
    "verify:enterprise-security-settings-ui",
    "node scripts/verify/enterprise-security-settings-ui-contract.mjs"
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
  const securitySettingsUiReadModelSmokeRun = runPackageScript("test:e2e:enterprise-ui");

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
      const forbidden = check.forbiddenTokens?.filter((token) => contents.includes(token)) ?? [];

      pushResult(results, check.name, `${contract.title}: ${check.name}`, missing.length === 0 && forbidden.length === 0, {
        file: contract.file,
        forbidden,
        missing,
        requiredTokens: check.tokens,
        forbiddenTokens: check.forbiddenTokens ?? []
      });
    }
  }

  pushResult(
    results,
    "security-settings-ui-read-model-smoke-e2e",
    "Security Settings UI verifier executes the enterprise read-model smoke E2E for identity controls, retry state, and screenshot evidence",
    securitySettingsUiReadModelSmokeRun.exitCode === 0 &&
      !securitySettingsUiReadModelSmokeRun.signal &&
      !securitySettingsUiReadModelSmokeRun.error,
    {
      ...securitySettingsUiReadModelSmokeRun,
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
