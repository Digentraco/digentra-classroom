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
const reportPath = path.join(rootDir, "work", "enterprise-compliance-policy-ui-report.json");
const readModelSmokeReportPath = enterpriseUiReadModelSmokeReportPath(rootDir, {
  surface: "desktop-compliance-policy"
});

const compliancePolicyBehaviorEvidence = {
  expectedEndpoints: [
    "/api/enterprise/audit-log",
    "/api/enterprise/compliance/policies/policy_ai_generation_preflight",
    "/api/enterprise/snapshot"
  ],
  interactionActions: [
    "Create policy remediation work orders for open violations",
    "Previous policy violations page",
    "Next policy violations page",
    "Set compliance policy effect block",
    "Set compliance policy approval approved",
    "Save Policy"
  ],
  interactionFieldLabels: ["Policy effective date", "Policy change summary"],
  interactionProofAssertions: [
    "Compliance policy was saved.",
    "Policy Remediation Queue",
    "Decision Ledger",
    "Policy Audit"
  ],
  minTextLength: 1200,
  name: "desktop-compliance-policy",
  screenshotFileName: "enterprise-ui-read-model-compliance-policy-desktop.png",
  textAssertions: [
    "Compliance Policy",
    "Policy Remediation Queue",
    "Owner-tracked policy remediation work",
    "Decision Ledger",
    "Previous",
    "Next"
  ],
  title: "Enterprise Compliance Policy UI",
  violationPrefix: "compliance_policy_ui",
  viewport: { height: 1100, width: 1440 }
};

const wiringContracts = [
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

export function validateCompliancePolicyUiBehaviorEvidence(report, options = {}) {
  return validateEnterpriseUiSmokeBehaviorEvidence(report, compliancePolicyBehaviorEvidence, options);
}

export function assertCompliancePolicyUiBehaviorEvidence(report, options = {}) {
  assertEnterpriseUiSmokeBehaviorEvidence(report, compliancePolicyBehaviorEvidence, options);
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
  const compliancePolicyUiReadModelSmokeRun = runPackageScript("test:e2e:enterprise-ui", [
    "--surface=desktop-compliance-policy",
    `--report=${readModelSmokeReportPath}`
  ]);
  const readModelSmokeReport = await readEnterpriseUiSmokeReport(readModelSmokeReportPath);
  const compliancePolicyResult = findEnterpriseUiSmokeResult(
    readModelSmokeReport,
    compliancePolicyBehaviorEvidence
  );
  const screenshotPaths = await buildEnterpriseUiSmokeScreenshotPathSet(
    readModelSmokeReport,
    compliancePolicyBehaviorEvidence
  );
  const behaviorViolations = validateCompliancePolicyUiBehaviorEvidence(readModelSmokeReport, {
    screenshotExists: (screenshotPath) => screenshotPaths.has(path.resolve(screenshotPath))
  });

  pushResult(
    results,
    "compliance-policy-ui-runtime-behavior-evidence",
    "Compliance Policy UI verifier validates runtime browser evidence for policy save mutation proof, remediation queue controls, endpoint hydration, viewport, and screenshot output",
    compliancePolicyUiReadModelSmokeRun.exitCode === 0 &&
      !compliancePolicyUiReadModelSmokeRun.signal &&
      !compliancePolicyUiReadModelSmokeRun.error &&
      behaviorViolations.length === 0,
    {
      ...compliancePolicyUiReadModelSmokeRun,
      behaviorEvidence: compliancePolicyBehaviorEvidence,
      behaviorReportPath: readModelSmokeReportPath,
      behaviorViolations,
      observedCompliancePolicyResult: observedEnterpriseUiSmokeResult(compliancePolicyResult),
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
