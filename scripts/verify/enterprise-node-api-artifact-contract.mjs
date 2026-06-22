import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const workDir = path.join(rootDir, "work");
const deploymentArtifactDir = path.join(workDir, "deployment-artifacts");
const reportPath = path.join(workDir, "enterprise-node-api-artifact-report.json");
const apiArtifactManifestPath = path.join(deploymentArtifactDir, "api_server.artifact.json");
const apiImagePolicyPath = path.join(deploymentArtifactDir, "api_server.image-policy.json");
const apiSbomPath = path.join(deploymentArtifactDir, "api_server.sbom.json");
const apiVulnerabilityScanPath = path.join(
  deploymentArtifactDir,
  "api_server.vulnerability-scan.json"
);
const builtEntryRelativePath = "dist/server/api/generate-resource.js";
const builtEntryMapRelativePath = "dist/server/api/generate-resource.js.map";
const buildMetafileRelativePath = "work/deployment-artifacts/api-build-metafile.json";
const requiredRuntimeDependencies = [
  "@fal-ai/client",
  "cors",
  "dotenv",
  "express",
  "openai",
  "pg",
  "zod"
];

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

async function readOptionalJson(filePath) {
  try {
    return JSON.parse(await fs.readFile(filePath, "utf8"));
  } catch (error) {
    if (error?.code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
}

function includesAll(source, fragments) {
  return fragments.filter((fragment) => !source.includes(fragment));
}

function envFlagEnabled(value) {
  return ["1", "true", "yes", "enabled", "require", "required"].includes(
    value?.trim().toLowerCase() ?? ""
  );
}

function productionLikeEnvironment(env = process.env) {
  return (
    envFlagEnabled(env.REQUIRE_API_IMAGE_VULNERABILITY_SCAN) ||
    env.APP_ENV?.trim().toLowerCase() === "production" ||
    env.NODE_ENV?.trim().toLowerCase() === "production" ||
    env.DEPLOYMENT_TARGET?.trim().toLowerCase() === "cloudflare-production"
  );
}

function sha256ForText(value) {
  return `sha256:${createHash("sha256").update(value).digest("hex")}`;
}

async function fileDigest(relativePath) {
  const filePath = path.join(rootDir, relativePath);

  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    const stream = createReadStream(filePath);
    let byteSize = 0;

    stream.on("data", (chunk) => {
      byteSize += chunk.byteLength;
      hash.update(chunk);
    });
    stream.on("error", reject);
    stream.on("end", () => {
      resolve({
        byteSize,
        path: relativePath,
        sha256: `sha256:${hash.digest("hex")}`
      });
    });
  });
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

function dependencyInventory(packageData, packageLock) {
  const packages = Object.entries(packageLock.packages ?? {}).filter(([packagePath]) =>
    packagePath.startsWith("node_modules/")
  );
  const components = packages
    .map(([packagePath, details]) => ({
      development: Boolean(details.dev),
      integrity: details.integrity,
      license: details.license ?? "unknown",
      name: packagePath.replace(/^node_modules\//, ""),
      packagePath,
      resolved: details.resolved,
      version: details.version ?? "unknown"
    }))
    .sort((a, b) => a.packagePath.localeCompare(b.packagePath));
  const productionComponents = components.filter((component) => !component.development);
  const directRuntimeDependencies = Object.keys(packageData.dependencies ?? {}).sort();

  return {
    componentCount: components.length,
    components,
    directRuntimeDependencies,
    missingRequiredRuntimeDependencies: requiredRuntimeDependencies.filter(
      (dependency) => !packageData.dependencies?.[dependency]
    ),
    productionComponentCount: productionComponents.length,
    productionComponents
  };
}

async function writeApiSbom(packageData, packageLock, packageLockContents) {
  const inventory = dependencyInventory(packageData, packageLock);
  const sbom = {
    artifactKind: "api_server",
    generatedAt: new Date().toISOString(),
    lockfile: {
      path: "package-lock.json",
      sha256: sha256ForText(packageLockContents)
    },
    metadata: {
      packageName: packageData.name,
      packageVersion: packageData.version,
      tool: "scripts/verify/enterprise-node-api-artifact-contract.mjs"
    },
    runtime: {
      buildCommand: "npm run build:api",
      dockerBuildCommand: "npm run docker:api:build",
      startCommand: "npm run start:api"
    },
    schema: "digentra-node-api-sbom-v1",
    sbomFormat: "npm-lockfile-v3-api-runtime-evidence",
    ...inventory
  };

  await fs.writeFile(apiSbomPath, `${JSON.stringify(sbom, null, 2)}\n`, "utf8");

  return sbom;
}

function dockerfilePolicy(dockerfile) {
  const violations = [];
  const normalized = dockerfile.replaceAll("\\\n", " ");
  const baseImages = Array.from(normalized.matchAll(/^FROM\s+([^\s]+)(?:\s+AS\s+([^\s]+))?/gim))
    .map((match) => ({
      alias: match[2],
      image: match[1]
    }));
  const envSecretAssignmentPattern =
    /^\s*ENV\s+.*(?:API_KEY|PASSWORD|SECRET|TOKEN|CREDENTIAL|DATABASE_URL)\s*=/imu;

  if (baseImages.length < 2) {
    violations.push("node_api_dockerfile_must_be_multi_stage");
  }

  if (baseImages.some((baseImage) => /:latest$/iu.test(baseImage.image))) {
    violations.push("node_api_dockerfile_must_not_use_latest_base_image");
  }

  if (!baseImages.some((baseImage) => baseImage.image === "node:24.15.0-alpine")) {
    violations.push("node_api_dockerfile_base_image_must_be_pinned");
  }

  if (!/\bRUN\s+npm\s+ci\b/iu.test(normalized)) {
    violations.push("node_api_dockerfile_must_use_npm_ci");
  }

  if (!/\bRUN\s+npm\s+prune\s+--omit=dev\b/iu.test(normalized)) {
    violations.push("node_api_dockerfile_must_prune_dev_dependencies");
  }

  if (!normalized.includes("apk upgrade --no-cache libcrypto3 libssl3")) {
    violations.push("node_api_dockerfile_must_upgrade_runtime_openssl");
  }

  if (!normalized.includes("rm -rf /usr/local/lib/node_modules/npm")) {
    violations.push("node_api_dockerfile_must_remove_global_npm_from_runtime");
  }

  if (!/\bUSER\s+digentra\b/iu.test(normalized)) {
    violations.push("node_api_dockerfile_must_run_non_root");
  }

  if (!/\bHEALTHCHECK\b/iu.test(normalized) || !normalized.includes("/health")) {
    violations.push("node_api_dockerfile_must_define_healthcheck");
  }

  if (!normalized.includes("DIGENTRA_LOAD_DOTENV=false")) {
    violations.push("node_api_dockerfile_must_disable_local_dotenv_loading");
  }

  if (/^\s*(?:ADD|COPY)\s+.*\.env/imu.test(normalized)) {
    violations.push("node_api_dockerfile_must_not_copy_env_files");
  }

  if (envSecretAssignmentPattern.test(normalized)) {
    violations.push("node_api_dockerfile_must_not_embed_secret_env");
  }

  if (/curl\s+[^|]+\|\s*(?:sh|bash)/iu.test(normalized)) {
    violations.push("node_api_dockerfile_must_not_pipe_remote_install_scripts");
  }

  return {
    baseImages,
    ok: violations.length === 0,
    schema: "digentra-node-api-image-policy-v1",
    violations
  };
}

async function writeImagePolicy(dockerfile) {
  const policy = {
    ...dockerfilePolicy(dockerfile),
    dockerfilePath: "Dockerfile.api",
    generatedAt: new Date().toISOString()
  };

  await fs.writeFile(apiImagePolicyPath, `${JSON.stringify(policy, null, 2)}\n`, "utf8");

  return policy;
}

function scanEvidenceValid(scanEvidence, { required }) {
  if (!scanEvidence) {
    return {
      ok: !required,
      reason: required
        ? "node_api_vulnerability_scan_evidence_missing"
        : "node_api_vulnerability_scan_not_required"
    };
  }

  const scanner = scanEvidence.scanner ?? scanEvidence.summary?.scanner;
  const high = scanEvidence.summary?.high;
  const critical = scanEvidence.summary?.critical;

  if (scanEvidence.schema !== "digentra-node-api-vulnerability-scan-v1") {
    return {
      ok: false,
      reason: "node_api_vulnerability_scan_schema_invalid"
    };
  }

  if (scanEvidence.ok !== true) {
    return {
      ok: false,
      reason: "node_api_vulnerability_scan_not_green"
    };
  }

  if (!["trivy", "grype"].includes(scanner)) {
    return {
      ok: false,
      reason: "node_api_vulnerability_scan_scanner_invalid"
    };
  }

  if (high !== 0 || critical !== 0) {
    return {
      ok: false,
      reason: "node_api_vulnerability_scan_high_or_critical_findings"
    };
  }

  return {
    ok: true,
    reason: "node_api_vulnerability_scan_green"
  };
}

async function writeApiArtifactManifest({ dockerfile, packageLockContents, sbom, imagePolicy }) {
  const artifacts = [
    await fileDigest(builtEntryRelativePath),
    await fileDigest(builtEntryMapRelativePath),
    await fileDigest(buildMetafileRelativePath),
    await fileDigest("Dockerfile.api"),
    await fileDigest("package.json"),
    await fileDigest("package-lock.json"),
    await fileDigest(path.relative(rootDir, apiSbomPath)),
    await fileDigest(path.relative(rootDir, apiImagePolicyPath))
  ];
  const scanEvidence = await readOptionalJson(apiVulnerabilityScanPath);

  if (scanEvidence) {
    artifacts.push(await fileDigest(path.relative(rootDir, apiVulnerabilityScanPath)));
  }

  const manifest = {
    artifactKind: "api_server",
    build: {
      buildCommand: "npm run build:api",
      containerBuildCommand: "npm run docker:api:build",
      startCommand: "npm run start:api"
    },
    dockerfile: {
      path: "Dockerfile.api",
      sha256: sha256ForText(dockerfile)
    },
    generatedAt: new Date().toISOString(),
    lockfile: {
      path: "package-lock.json",
      sha256: sha256ForText(packageLockContents)
    },
    paths: {
      imagePolicy: path.relative(rootDir, apiImagePolicyPath),
      sbom: path.relative(rootDir, apiSbomPath),
      vulnerabilityScan: scanEvidence
        ? path.relative(rootDir, apiVulnerabilityScanPath)
        : undefined
    },
    runtime: {
      entrypoint: builtEntryRelativePath,
      port: 8787
    },
    schema: "digentra-node-api-runtime-artifact-v1",
    sha256: undefined,
    subjects: artifacts,
    supplyChain: {
      imagePolicyOk: imagePolicy.ok,
      productionComponents: sbom.productionComponentCount,
      vulnerabilityScanOk: scanEvidence?.ok
    }
  };
  const manifestWithoutDigest = JSON.stringify(manifest, null, 2);
  const manifestWithDigest = {
    ...manifest,
    sha256: sha256ForText(manifestWithoutDigest)
  };

  await fs.writeFile(apiArtifactManifestPath, `${JSON.stringify(manifestWithDigest, null, 2)}\n`, "utf8");

  return manifestWithDigest;
}

async function main() {
  const results = [];
  await fs.mkdir(deploymentArtifactDir, { recursive: true });

  const [
    packageJson,
    packageLockJson,
    dockerfile,
    dockerignore,
    buildScript,
    tsconfig,
    apiEntry,
    lifecycle
  ] = await Promise.all([
    readText("package.json"),
    readText("package-lock.json"),
    readText("Dockerfile.api"),
    readText(".dockerignore"),
    readText("scripts/build/build-api.mjs"),
    readText("tsconfig.server.json"),
    readText("server/api/generate-resource.ts"),
    readText("server/api/apiServerLifecycle.ts")
  ]);
  const packageData = JSON.parse(packageJson);
  const packageLockData = JSON.parse(packageLockJson);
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

  const builtEntryPath = path.join(rootDir, builtEntryRelativePath);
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
      file: builtEntryRelativePath
    }
  );

  const requiredPackageScripts = {
    "build:api": "npm run typecheck && node scripts/build/build-api.mjs",
    "start:api": "node dist/server/api/generate-resource.js",
    "docker:api:build": "docker build -f Dockerfile.api --target production -t digentra-classroom-api:local .",
    "scan:api:image": "node scripts/verify/scan-node-api-image.mjs",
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
    "apk upgrade --no-cache libcrypto3 libssl3",
    "rm -rf /usr/local/lib/node_modules/npm",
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

  const imagePolicy = await writeImagePolicy(dockerfile);
  pushResult(
    results,
    "node-api-image-policy-evidence",
    "API image policy evidence rejects root runtime, latest tags, env secret injection, missing healthcheck, and dev dependency leakage",
    imagePolicy.ok,
    {
      baseImages: imagePolicy.baseImages,
      imagePolicyPath: path.relative(rootDir, apiImagePolicyPath),
      violations: imagePolicy.violations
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

  const sbom = await writeApiSbom(packageData, packageLockData, packageLockJson);
  pushResult(
    results,
    "node-api-sbom-runtime-dependency-evidence",
    "API SBOM is generated from package-lock.json and records production runtime dependencies",
    sbom.productionComponentCount > 0 &&
      sbom.missingRequiredRuntimeDependencies.length === 0 &&
      sbom.lockfile.sha256 === sha256ForText(packageLockJson),
    {
      directRuntimeDependencies: sbom.directRuntimeDependencies,
      missingRequiredRuntimeDependencies: sbom.missingRequiredRuntimeDependencies,
      productionComponentCount: sbom.productionComponentCount,
      sbomPath: path.relative(rootDir, apiSbomPath)
    }
  );

  const requireScan = productionLikeEnvironment(process.env);
  const scanEvidence = await readOptionalJson(apiVulnerabilityScanPath);
  const scanValidation = scanEvidenceValid(scanEvidence, { required: requireScan });
  pushResult(
    results,
    "node-api-image-vulnerability-scan-evidence",
    "Production API image vulnerability scan evidence must be produced by Trivy or Grype with no high/critical findings",
    scanValidation.ok,
    {
      required: requireScan,
      reason: scanValidation.reason,
      scanPath: path.relative(rootDir, apiVulnerabilityScanPath),
      scanner: scanEvidence?.scanner ?? scanEvidence?.summary?.scanner
    }
  );

  const artifactManifest = await writeApiArtifactManifest({
    dockerfile,
    imagePolicy,
    packageLockContents: packageLockJson,
    sbom
  });
  pushResult(
    results,
    "node-api-runtime-artifact-manifest",
    "API runtime artifact manifest pins entrypoint, Dockerfile, lockfile, SBOM, image policy, and optional vulnerability scan digests",
    artifactManifest.schema === "digentra-node-api-runtime-artifact-v1" &&
      artifactManifest.subjects.length >= 8 &&
      artifactManifest.subjects.every((subject) => /^sha256:[a-f0-9]{64}$/u.test(subject.sha256)),
    {
      artifactManifestPath: path.relative(rootDir, apiArtifactManifestPath),
      subjectCount: artifactManifest.subjects.length
    }
  );

  const report = {
    ok: results.every((result) => result.status === "passed"),
    artifacts: {
      apiArtifactManifestPath: path.relative(rootDir, apiArtifactManifestPath),
      apiImagePolicyPath: path.relative(rootDir, apiImagePolicyPath),
      apiSbomPath: path.relative(rootDir, apiSbomPath),
      apiVulnerabilityScanPath: path.relative(rootDir, apiVulnerabilityScanPath)
    },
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
