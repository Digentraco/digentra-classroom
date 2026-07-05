import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  assertEnterpriseUiSmokeBehaviorEvidence,
  buildEnterpriseUiSmokeScreenshotPathSet,
  enterpriseUiReadModelSmokeReportPath,
  findEnterpriseUiSmokeResult,
  observedEnterpriseUiSmokeResult,
  readEnterpriseUiSmokeReport,
  validateEnterpriseUiSmokeBehaviorEvidence
} from "./enterprise-ui-smoke-behavior-evidence.mjs";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-district-launch-ui-report.json");
const readModelSmokeReportPath = enterpriseUiReadModelSmokeReportPath(rootDir, {
  surface: "desktop-district-launch"
});

const districtLaunchBehaviorEvidence = {
  expectedEndpoints: [
    "/api/enterprise/district-launch-console",
    "/api/enterprise/snapshot"
  ],
  expectedEndpointPrefixes: [
    "/api/enterprise/launch-work-orders/"
  ],
  interactionActions: [
    "Previous launch work orders page",
    "Next launch work orders page",
    "Start visible launch work order",
    "Block visible launch work order",
    "Complete visible launch work order"
  ],
  interactionProofAssertions: [
    "Launch Work Orders",
    "Owner-tracked rollout work"
  ],
  minTextLength: 1200,
  name: "desktop-district-launch",
  screenshotFileName: "enterprise-ui-read-model-district-launch-desktop.png",
  textAssertions: [
    "District Launch Console",
    "Launch Work Orders",
    "Owner-tracked rollout work",
    "Active",
    "Previous",
    "Next"
  ],
  title: "Enterprise District Launch UI",
  violationPrefix: "district_launch_ui",
  viewport: { height: 1100, width: 1440 }
};

const wiringContracts = [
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

export function validateDistrictLaunchUiBehaviorEvidence(report, options = {}) {
  return validateEnterpriseUiSmokeBehaviorEvidence(report, districtLaunchBehaviorEvidence, options);
}

export function assertDistrictLaunchUiBehaviorEvidence(report, options = {}) {
  assertEnterpriseUiSmokeBehaviorEvidence(report, districtLaunchBehaviorEvidence, options);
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

function runPackageScript(scriptName, scriptArgs = []) {
  const command = process.platform === "win32" ? "npm.cmd" : "npm";
  const args = ["run", scriptName, ...(scriptArgs.length ? ["--", ...scriptArgs] : [])];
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
  const districtLaunchUiReadModelSmokeRun = runPackageScript("test:e2e:enterprise-ui", [
    "--surface=desktop-district-launch",
    `--report=${readModelSmokeReportPath}`
  ]);
  const readModelSmokeReport = await readEnterpriseUiSmokeReport(readModelSmokeReportPath);
  const districtLaunchResult = findEnterpriseUiSmokeResult(
    readModelSmokeReport,
    districtLaunchBehaviorEvidence
  );
  const screenshotPaths = await buildEnterpriseUiSmokeScreenshotPathSet(
    readModelSmokeReport,
    districtLaunchBehaviorEvidence
  );
  const behaviorViolations = validateDistrictLaunchUiBehaviorEvidence(readModelSmokeReport, {
    screenshotExists: (screenshotPath) => screenshotPaths.has(path.resolve(screenshotPath))
  });

  pushResult(
    results,
    "district-launch-ui-runtime-behavior-evidence",
    "District Launch UI verifier validates runtime browser evidence for queue pagination controls, launch work-order mutation proof, endpoint hydration, viewport, and screenshot output",
    districtLaunchUiReadModelSmokeRun.exitCode === 0 &&
      !districtLaunchUiReadModelSmokeRun.signal &&
      !districtLaunchUiReadModelSmokeRun.error &&
      behaviorViolations.length === 0,
    {
      ...districtLaunchUiReadModelSmokeRun,
      behaviorEvidence: districtLaunchBehaviorEvidence,
      behaviorReportPath: readModelSmokeReportPath,
      behaviorViolations,
      observedDistrictLaunchResult: observedEnterpriseUiSmokeResult(districtLaunchResult),
      requiredScript: "test:e2e:enterprise-ui"
    }
  );

  for (const contract of wiringContracts) {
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

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(error.stack ?? error.message);
    process.exit(1);
  });
}
