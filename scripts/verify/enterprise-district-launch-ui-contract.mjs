import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-district-launch-ui-report.json");

const sourceContracts = [
  {
    file: "src/screens/DistrictLaunchConsoleScreen.tsx",
    title: "District Launch UI handles long queues and retryable network failures",
    checks: [
      {
        name: "district-launch-work-order-pagination",
        tokens: [
          "workOrderFilters",
          "workOrderPageSize",
          "filteredWorkOrders",
          "visibleWorkOrders",
          "workOrderQueueStatus",
          "Previous",
          "Next",
          "No launch work orders match this queue filter."
        ]
      },
      {
        name: "district-launch-retryable-network-state",
        tokens: [
          "Retry Last Action",
          "failedAction",
          "runLaunchMutation",
          "Refresh district launch console",
          "accessibilityLiveRegion={visibleError ? \"assertive\" : \"polite\"}",
          "accessibilityRole={visibleError ? \"alert\" : \"summary\"}"
        ]
      }
    ]
  },
  {
    file: "scripts/e2e/enterprise-ui-read-model-smoke.mjs",
    title: "Enterprise UI E2E captures District Launch queue screenshot evidence",
    checks: [
      {
        name: "district-launch-e2e-screenshot-case",
        tokens: [
          "expectedDistrictLaunchEndpoints",
          "desktop-district-launch",
          "enterprise-ui-read-model-district-launch-desktop.png",
          "/district-launch?qa=enterprise-ui-read-model-smoke",
          "Owner-tracked rollout work"
        ]
      }
    ]
  },
  {
    file: "scripts/verify/enterprise-production-readiness.mjs",
    title: "Production readiness runs District Launch UI contract",
    checks: [
      {
        name: "production-readiness-district-launch-ui",
        tokens: [
          "verify:enterprise-district-launch-ui",
          "enterprise-district-launch-ui",
          "District Launch UI pagination, retry recovery, and screenshot coverage"
        ]
      }
    ]
  },
  {
    file: "docs/enterprise-security-baseline.md",
    title: "Security baseline records District Launch UI queue hardening",
    checks: [
      {
        name: "baseline-district-launch-ui",
        tokens: [
          "npm run verify:enterprise-district-launch-ui",
          "Web district launch queue hardening",
          "pagination-safe long queues"
        ]
      }
    ]
  }
];

const packageScripts = new Map([
  [
    "verify:enterprise-district-launch-ui",
    "node scripts/verify/enterprise-district-launch-ui-contract.mjs"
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
  const districtLaunchUiReadModelSmokeRun = runPackageScript("test:e2e:enterprise-ui");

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
    "district-launch-ui-read-model-smoke-e2e",
    "District Launch UI verifier executes the enterprise read-model smoke E2E for pagination-safe long queues, retry recovery, launch work orders, and screenshot evidence",
    districtLaunchUiReadModelSmokeRun.exitCode === 0 &&
      !districtLaunchUiReadModelSmokeRun.signal &&
      !districtLaunchUiReadModelSmokeRun.error,
    {
      ...districtLaunchUiReadModelSmokeRun,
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
