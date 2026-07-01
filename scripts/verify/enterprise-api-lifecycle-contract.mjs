import fs from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-api-lifecycle-report.json");

export const apiLifecycleContractFiles = {
  apiEntry: "server/legacy/legacyExpressApi.ts",
  databaseCompletion: "scripts/verify/enterprise-database-completion-contract.mjs",
  deploymentDoc: "docs/enterprise-deployment.md",
  gapReport: "docs/enterprise-production-readiness-gap-report.md",
  ledger: "docs/enterprise-hardening-ledger.md",
  lifecycle: "server/api/apiServerLifecycle.ts",
  lifecycleTest: "server/api/apiServerLifecycle.test.ts",
  nodeApiArtifact: "scripts/verify/enterprise-node-api-artifact-contract.mjs",
  packageJson: "package.json",
  readinessLifecycleTest: "server/api/generate-resource.lifecycle.test.ts",
  securityBaseline: "docs/enterprise-security-baseline.md"
};

export const apiLifecycleBehaviorTestFiles = [
  "server/api/apiServerLifecycle.test.ts",
  "server/api/generate-resource.lifecycle.test.ts"
];

function pushResult(results, name, passed, details = {}) {
  results.push({
    details,
    name,
    status: passed ? "passed" : "failed"
  });
}

async function read(relativePath) {
  return fs.readFile(path.join(rootDir, relativePath), "utf8");
}

function hasAll(source, tokens) {
  return tokens.filter((token) => !source.includes(token));
}

export function runApiLifecycleBehaviorTests(testFiles = apiLifecycleBehaviorTestFiles) {
  return spawnSync(
    "npm",
    [
      "exec",
      "--",
      "vitest",
      "run",
      ...testFiles,
      "--reporter=dot"
    ],
    {
      cwd: rootDir,
      encoding: "utf8",
      env: {
        ...process.env,
        ENTERPRISE_STATE_BACKEND: "file"
      },
      timeout: 120_000
    }
  );
}

export async function evaluateApiLifecycleContract(options = {}) {
  const results = [];
  const runBehaviorTests = options.runBehaviorTests ?? runApiLifecycleBehaviorTests;
  const sources = Object.fromEntries(
    await Promise.all(
      Object.entries(apiLifecycleContractFiles).map(async ([key, relativePath]) => {
        const contents = await read(relativePath).catch(() => "");
        pushResult(results, `${relativePath}:exists`, Boolean(contents), { path: relativePath });
        return [key, contents];
      })
    )
  );

  const packageJson = JSON.parse(sources.packageJson || "{}");
  pushResult(
    results,
    "package-script-verify:enterprise-api-lifecycle",
    packageJson.scripts?.["verify:enterprise-api-lifecycle"] ===
      "node scripts/verify/enterprise-api-lifecycle-contract.mjs",
    {
      script: packageJson.scripts?.["verify:enterprise-api-lifecycle"]
    }
  );

  const lifecycleMissing = hasAll(sources.lifecycle, [
    "beginApiDraining",
    "isApiDraining",
    "registerGracefulShutdown",
    "server.close",
    "closePostgresPool",
    "shutdownGraceMs",
    "shutdownFinished",
    "finishShutdown(1)",
    "finishShutdown(0)",
    "SIGTERM",
    "SIGINT"
  ]);
  pushResult(results, "api-lifecycle-source-contract", lifecycleMissing.length === 0, {
    missing: lifecycleMissing
  });

  const apiEntryMissing = hasAll(sources.apiEntry, [
    "assertLegacyExpressApiProductionStartAllowed",
    "Legacy Express API production start is retired; deploy the Cloudflare API Worker instead.",
    "isApiDraining()",
    "registerGracefulShutdown(server)",
    "startApiServer",
    "name: \"lifecycle\"",
    "Digentra Classroom API is draining."
  ]);
  pushResult(results, "api-entry-readiness-drain-contract", apiEntryMissing.length === 0, {
    missing: apiEntryMissing
  });

  pushResult(
    results,
    "api-lifecycle-behavior-test-files",
    apiLifecycleBehaviorTestFiles.includes("server/api/apiServerLifecycle.test.ts") &&
      apiLifecycleBehaviorTestFiles.includes("server/api/generate-resource.lifecycle.test.ts"),
    {
      testFiles: apiLifecycleBehaviorTestFiles
    }
  );

  const nodeArtifactMissing = hasAll(sources.nodeApiArtifact, [
    "digentra-retired-node-api-artifact-contract-v1",
    "legacy-express-production-start-fail-closed",
    "node-api-dockerfile-retired-sentinel",
    "workflow-does-not-deploy-node-api"
  ]);
  pushResult(results, "node-api-artifact-pins-lifecycle", nodeArtifactMissing.length === 0, {
    missing: nodeArtifactMissing
  });

  const databaseCompletionMissing = hasAll(sources.databaseCompletion, [
    "server/api/apiServerLifecycle.test.ts",
    "server/api/generate-resource.lifecycle.test.ts",
    "database-completion-api-boundary-behavior-tests",
    "verify:enterprise-api-lifecycle"
  ]);
  pushResult(results, "database-completion-runs-api-lifecycle", databaseCompletionMissing.length === 0, {
    missing: databaseCompletionMissing
  });

  const documentationMissing = hasAll(
    [
      sources.gapReport,
      sources.ledger,
      sources.securityBaseline,
      sources.deploymentDoc
    ].join("\n"),
    [
      "P1-01",
      "verify:enterprise-api-lifecycle",
      "Worker/Express production retirement",
      "shutdown drain",
      "closePostgresPool"
    ]
  );
  pushResult(results, "api-lifecycle-documented", documentationMissing.length === 0, {
    missing: documentationMissing
  });

  const behavior = runBehaviorTests(apiLifecycleBehaviorTestFiles);
  pushResult(
    results,
    "api-lifecycle-behavior-tests",
    behavior.status === 0 && !behavior.error && !behavior.signal,
    {
      exitCode: behavior.status,
      signal: behavior.signal,
      stderrTail: behavior.stderr?.slice(-4000),
      stdoutTail: behavior.stdout?.slice(-4000)
    }
  );

  const report = {
    ok: results.every((result) => result.status === "passed"),
    reportPath,
    summary: {
      failed: results.filter((result) => result.status !== "passed").length,
      passed: results.filter((result) => result.status === "passed").length,
      total: results.length
    },
    results
  };

  if (options.writeReport !== false) {
    await fs.mkdir(path.dirname(reportPath), { recursive: true });
    await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  }

  return report;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  evaluateApiLifecycleContract()
    .then((report) => {
      console.log(JSON.stringify(report, null, 2));

      if (!report.ok) {
        process.exitCode = 1;
      }
    })
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
}
