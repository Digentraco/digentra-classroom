import fs from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-node-api-artifact-report.json");

function pushResult(results, name, description, passed, details = {}) {
  results.push({
    name,
    description,
    status: passed ? "passed" : "failed",
    ...details
  });
}

async function readText(relativePath) {
  return fs.readFile(path.join(rootDir, relativePath), "utf8");
}

function includesAll(source, fragments) {
  return fragments.filter((fragment) => !source.includes(fragment));
}

function runBuildApi() {
  const result = spawnSync("npm", ["run", "build:api"], {
    cwd: rootDir,
    encoding: "utf8",
    env: {
      ...process.env,
      DIGENTRA_LOAD_DOTENV: "false"
    },
    maxBuffer: 1024 * 1024 * 20
  });

  return {
    exitCode: result.status,
    signal: result.signal,
    stderr: result.stderr,
    stdout: result.stdout
  };
}

async function main() {
  const results = [];
  const [packageJson, dockerfile, dockerignore, buildScript, tsconfig, apiEntry, lifecycle] =
    await Promise.all([
      readText("package.json"),
      readText("Dockerfile.api"),
      readText(".dockerignore"),
      readText("scripts/build/build-api.mjs"),
      readText("tsconfig.server.json"),
      readText("server/api/generate-resource.ts"),
      readText("server/api/apiServerLifecycle.ts")
    ]);
  const packageData = JSON.parse(packageJson);
  const buildResult = runBuildApi();

  pushResult(
    results,
    "node-api-build-script-executes",
    "Production API TypeScript build runs through npm instead of source-string inspection",
    buildResult.exitCode === 0 && !buildResult.signal,
    {
      build: buildResult
    }
  );

  const builtEntryPath = path.join(rootDir, "dist", "server", "api", "generate-resource.js");
  let builtEntry = "";

  try {
    builtEntry = await fs.readFile(builtEntryPath, "utf8");
  } catch {
    builtEntry = "";
  }

  pushResult(
    results,
    "node-api-compiled-entrypoint-exists",
    "Production API build emits a runnable Node entrypoint",
    builtEntry.includes("startApiServer") && builtEntry.includes("registerGracefulShutdown"),
    {
      file: "dist/server/api/generate-resource.js"
    }
  );

  const requiredPackageScripts = {
    "build:api": "npm run typecheck && node scripts/build/build-api.mjs",
    "start:api": "node dist/server/api/generate-resource.js",
    "docker:api:build": "docker build -f Dockerfile.api --target production -t digentra-classroom-api:local .",
    "verify:enterprise-node-api-artifact":
      "node scripts/verify/enterprise-node-api-artifact-contract.mjs"
  };
  const missingScripts = Object.entries(requiredPackageScripts).filter(
    ([name, command]) => packageData.scripts?.[name] !== command
  );

  pushResult(
    results,
    "node-api-package-scripts",
    "Package scripts expose deterministic API build/start/container verification commands",
    missingScripts.length === 0,
    {
      missingScripts
    }
  );

  const missingBuildScriptFragments = includesAll(buildScript, [
    "from \"esbuild\"",
    "entryPoints",
    "server/api/generate-resource.ts",
    "format: \"cjs\"",
    "platform: \"node\"",
    "target: \"node24\"",
    "tsconfig.server.json",
    "api-build-metafile.json"
  ]);

  pushResult(
    results,
    "node-api-esbuild-bundle-script",
    "API build script creates a Node CJS bundle with a persisted esbuild metafile",
    missingBuildScriptFragments.length === 0,
    {
      file: "scripts/build/build-api.mjs",
      missingFragments: missingBuildScriptFragments
    }
  );

  const missingDockerFragments = includesAll(dockerfile, [
    "FROM node:24.15.0-alpine AS deps",
    "RUN npm ci",
    "RUN npm run build:api",
    "RUN npm prune --omit=dev",
    "FROM node:24.15.0-alpine AS production",
    "DIGENTRA_LOAD_DOTENV=false",
    "USER digentra",
    "HEALTHCHECK",
    "/health",
    "CMD [\"node\", \"dist/server/api/generate-resource.js\"]"
  ]);

  pushResult(
    results,
    "node-api-dockerfile-production-controls",
    "API Dockerfile is multi-stage, non-root, local-env disabled, healthchecked, and starts compiled JS",
    missingDockerFragments.length === 0,
    {
      file: "Dockerfile.api",
      missingFragments: missingDockerFragments
    }
  );

  const missingDockerignoreFragments = includesAll(dockerignore, [
    ".env",
    ".env.*",
    ".git",
    "dist",
    "node_modules",
    "work"
  ]);

  pushResult(
    results,
    "node-api-dockerignore-secret-and-build-context",
    "Docker build context excludes secrets, VCS metadata, generated output, and local work artifacts",
    missingDockerignoreFragments.length === 0,
    {
      file: ".dockerignore",
      missingFragments: missingDockerignoreFragments
    }
  );

  const missingTsconfigFragments = includesAll(tsconfig, [
    "\"outDir\": \"dist\"",
    "\"customConditions\": []",
    "\"module\": \"CommonJS\"",
    "\"moduleResolution\": \"Node\"",
    "\"server/**/*.ts\"",
    "\"src/features/**/*.ts\"",
    "\"**/*.test.ts\""
  ]);

  pushResult(
    results,
    "node-api-tsconfig-server-build",
    "Server build config emits only backend/runtime feature code and excludes tests",
    missingTsconfigFragments.length === 0,
    {
      file: "tsconfig.server.json",
      missingFragments: missingTsconfigFragments
    }
  );

  const missingLifecycleFragments = includesAll(lifecycle, [
    "beginApiDraining",
    "registerGracefulShutdown",
    "server.close",
    "closePostgresPool",
    "process.exit(code)",
    "SIGTERM",
    "SIGINT"
  ]);
  const missingApiEntryFragments = includesAll(apiEntry, [
    "isApiDraining()",
    "registerGracefulShutdown(server)",
    "startApiServer",
    "Digentra Classroom API is draining."
  ]);

  pushResult(
    results,
    "node-api-graceful-shutdown-and-readiness-drain",
    "API entrypoint drains readiness before shutdown and closes HTTP/PostgreSQL resources",
    missingLifecycleFragments.length === 0 && missingApiEntryFragments.length === 0,
    {
      files: ["server/api/apiServerLifecycle.ts", "server/api/generate-resource.ts"],
      missingApiEntryFragments,
      missingLifecycleFragments
    }
  );

  const report = {
    ok: results.every((result) => result.status === "passed"),
    generatedAt: new Date().toISOString(),
    results
  };

  await fs.mkdir(path.dirname(reportPath), { recursive: true });
  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify({
    ok: report.ok,
    reportPath,
    summary: {
      failed: results.filter((result) => result.status !== "passed").length,
      passed: results.filter((result) => result.status === "passed").length,
      total: results.length
    }
  }, null, 2));

  if (!report.ok) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
