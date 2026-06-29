import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseDocument } from "yaml";

const rootDir = process.cwd();
const packagePath = path.join(rootDir, "package.json");
const appSpecPath = path.join(rootDir, ".do", "app.yaml");
const envExamplePath = path.join(rootDir, ".env.production.example");
const workerPath = path.join(rootDir, "server", "ai", "enterpriseAiWorker.ts");
const repositoryPath = path.join(rootDir, "server", "ai", "aiJobRepository.ts");
const buildScriptPath = path.join(rootDir, "scripts", "build", "build-api.mjs");
const runtimeConfigPath = path.join(rootDir, "server", "config", "runtimeConfig.ts");
const reportPath = path.join(rootDir, "work", "enterprise-ai-worker-contract-report.json");

export const enterpriseAiWorkerBehaviorTestFiles = [
  "server/ai/enterpriseAiWorker.test.ts",
  "server/config/runtimeConfig.test.ts"
];

function pushResult(results, name, passed, details = {}) {
  results.push({
    details,
    name,
    status: passed ? "passed" : "failed"
  });
}

function run(args) {
  const result = spawnSync(process.platform === "win32" ? "npm.cmd" : "npm", args, {
    cwd: rootDir,
    encoding: "utf8",
    env: {
      ...process.env,
      ENTERPRISE_AI_WORKER_ENABLED: "false",
      NODE_ENV: "test"
    },
    maxBuffer: 1024 * 1024 * 20
  });

  return {
    command: ["npm", ...args].join(" "),
    exitCode: result.status,
    signal: result.signal,
    stderr: result.stderr,
    stdout: result.stdout
  };
}

export function runEnterpriseAiWorkerBehaviorTests(
  testFiles = enterpriseAiWorkerBehaviorTestFiles
) {
  return run([
    "exec",
    "--",
    "vitest",
    "run",
    ...testFiles,
    "--reporter=dot"
  ]);
}

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function envMap(component) {
  const envs = Array.isArray(component?.envs) ? component.envs : [];
  return new Map(envs.map((env) => [env?.key, env]));
}

function parseDotEnv(contents) {
  const env = {};

  for (const rawLine of contents.split(/\r?\n/u)) {
    const line = rawLine.trim();

    if (!line || line.startsWith("#")) {
      continue;
    }

    const separator = line.indexOf("=");

    if (separator === -1) {
      continue;
    }

    const key = line.slice(0, separator).trim();
    const value = line.slice(separator + 1).trim().replace(/^["']|["']$/gu, "");

    env[key] = value;
  }

  return env;
}

function containsAll(source, tokens) {
  return tokens.every((token) => source.includes(token));
}

export async function evaluateEnterpriseAiWorkerContract(options = {}) {
  const results = [];
  const runBehaviorTests = options.runBehaviorTests ?? runEnterpriseAiWorkerBehaviorTests;
  const [
    packageJsonText,
    appSpecText,
    envExampleText,
    workerSource,
    repositorySource,
    buildScriptSource,
    runtimeConfigSource
  ] = await Promise.all([
    fs.readFile(packagePath, "utf8"),
    fs.readFile(appSpecPath, "utf8"),
    fs.readFile(envExamplePath, "utf8"),
    fs.readFile(workerPath, "utf8"),
    fs.readFile(repositoryPath, "utf8"),
    fs.readFile(buildScriptPath, "utf8"),
    fs.readFile(runtimeConfigPath, "utf8")
  ]);
  const packageJson = JSON.parse(packageJsonText);
  const envExample = parseDotEnv(envExampleText);
  const appDocument = parseDocument(appSpecText);
  const appSpec = appDocument.errors.length === 0 ? appDocument.toJSON() : undefined;
  const worker = Array.isArray(appSpec?.workers)
    ? appSpec.workers.find((candidate) => candidate?.name === "ai-worker")
    : undefined;
  const workerEnv = envMap(worker);
  const focusedTests = runBehaviorTests(enterpriseAiWorkerBehaviorTestFiles);

  pushResult(
    results,
    "ai-worker-package-scripts",
    packageJson.scripts?.["start:ai-worker"] === "node dist/server/ai/enterpriseAiWorker.js" &&
      packageJson.scripts?.["ai:worker:once"] === "tsx server/ai/enterpriseAiWorker.ts --once" &&
      packageJson.scripts?.["verify:enterprise-ai-worker"] ===
        "node scripts/verify/enterprise-ai-worker-contract.mjs",
    {
      scripts: packageJson.scripts
    }
  );

  pushResult(
    results,
    "ai-worker-focused-behavior-tests",
    focusedTests.exitCode === 0 && !focusedTests.signal,
    {
      command: focusedTests.command,
      exitCode: focusedTests.exitCode,
      stderrTail: focusedTests.stderr.slice(-2_000),
      stdoutTail: focusedTests.stdout.slice(-2_000)
    }
  );

  pushResult(
    results,
    "ai-worker-behavior-test-files",
    enterpriseAiWorkerBehaviorTestFiles.includes("server/ai/enterpriseAiWorker.test.ts") &&
      enterpriseAiWorkerBehaviorTestFiles.includes("server/config/runtimeConfig.test.ts"),
    {
      testFiles: enterpriseAiWorkerBehaviorTestFiles
    }
  );

  pushResult(
    results,
    "ai-worker-repository-claim",
    containsAll(repositorySource, [
      "claimAiGenerationJobsForProviderPolling",
      "FOR UPDATE SKIP LOCKED",
      "status IN ('queued', 'running')",
      "external_request_id IS NOT NULL",
      "workerLastClaimedAt"
    ]),
    {
      path: "server/ai/aiJobRepository.ts"
    }
  );

  pushResult(
    results,
    "ai-worker-production-config",
    containsAll(workerSource, [
      "ENTERPRISE_AI_WORKER_ENABLED",
      "ENTERPRISE_AI_WORKER_TENANTS",
      "loadEnterpriseAiWorkerConfig",
      "enabled",
      "tenantExternalKeys"
    ]) &&
      containsAll(runtimeConfigSource, [
        "ENTERPRISE_AI_WORKER_ENABLED?: string",
        "ENTERPRISE_AI_WORKER_TENANTS?: string"
    ]) &&
      envExample.ENTERPRISE_AI_WORKER_ENABLED === "true" &&
      Boolean(envExample.ENTERPRISE_AI_WORKER_TENANTS),
    {
      envKeys: Object.keys(envExample).filter((key) => key.startsWith("ENTERPRISE_AI_WORKER_"))
    }
  );

  pushResult(
    results,
    "ai-worker-build-artifact",
    containsAll(buildScriptSource, [
      "server/api/generate-resource.ts",
      "server/ai/enterpriseAiWorker.ts",
      "entryNames: \"[dir]/[name]\"",
      "outdir"
    ]),
    {
      path: "scripts/build/build-api.mjs"
    }
  );

  pushResult(
    results,
    "ai-worker-digitalocean-component",
    isRecord(worker) &&
      worker.run_command === "node dist/server/ai/enterpriseAiWorker.js" &&
      worker.instance_count >= 1 &&
      worker.image?.digest === "${DIGENTRA_API_IMAGE_DIGEST}" &&
      workerEnv.get("ENTERPRISE_AI_WORKER_ENABLED")?.value === "true" &&
      workerEnv.get("ENTERPRISE_AI_WORKER_TENANTS")?.value === "${ENTERPRISE_AI_WORKER_TENANTS}" &&
      workerEnv.get("DATABASE_URL")?.type === "SECRET" &&
      workerEnv.get("FAL_KEY")?.type === "SECRET" &&
      workerEnv.get("ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET")?.type === "SECRET",
    {
      worker
    }
  );

  const failed = results.filter((result) => result.status !== "passed");
  const report = {
    generatedAt: new Date().toISOString(),
    ok: failed.length === 0,
    reportPath,
    results,
    schema: "digentra-enterprise-ai-worker-contract-v1",
    summary: {
      failed: failed.length,
      passed: results.length - failed.length,
      total: results.length
    }
  };

  if (options.writeReport !== false) {
    await fs.mkdir(path.dirname(reportPath), { recursive: true });
    await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  }

  return report;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  evaluateEnterpriseAiWorkerContract()
    .then((report) => {
      console.log(JSON.stringify({
        ok: report.ok,
        reportPath,
        summary: report.summary
      }, null, 2));

      if (!report.ok) {
        process.exitCode = 1;
      }
    })
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
}
