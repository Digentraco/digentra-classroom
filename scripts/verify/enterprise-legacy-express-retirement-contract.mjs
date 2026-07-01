import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const defaultRootDir = process.cwd();

export const allowedLegacyExpressSourceFiles = [
  "server/api/enterpriseAiRoutes.ts",
  "server/api/enterpriseDataGovernanceRoutes.ts",
  "server/api/enterpriseGovernanceRoutes.ts",
  "server/api/enterpriseIdentityAccessRoutes.ts",
  "server/api/enterpriseLaunchOperationsRoutes.ts",
  "server/api/enterpriseLearningOperationsRoutes.ts",
  "server/api/enterpriseOverviewRoutes.ts",
  "server/api/enterpriseRosterRoutes.ts",
  "server/api/enterpriseTemplateRoutes.ts",
  "server/api/generate-resource.ts",
  "server/api/resourceGenerationRoutes.ts"
];

export const legacyExpressRetirementThresholds = {
  maxLegacyExpressSourceFiles: allowedLegacyExpressSourceFiles.length
};

const forbiddenProductionScriptNames = [
  "build:api",
  "docker:api:build",
  "scan:api:image",
  "start:api",
  "verify:enterprise-digitalocean-node-api-hosting"
];

const retiredLegacyScriptCommands = {
  "legacy:api:docker:build":
    "node scripts/dev/legacy-express-production-retired.mjs --forbid-docker-build",
  "legacy:api:image:scan":
    "node scripts/dev/legacy-express-production-retired.mjs --forbid-image-scan"
};

const requiredWorkerScripts = {
  "deploy:cloudflare-api:dry-run":
    "CLOUDFLARE_ENV=production wrangler versions upload --config wrangler.api.jsonc --env production --name digentra-classroom-api-production --dry-run --outdir work/cloudflare-api-worker-dry-run",
  "dev:cloudflare-api": "node scripts/dev/cloudflare-api-worker-dev.mjs",
  "verify:cloudflare-api-worker": "node scripts/verify/cloudflare-api-worker-contract.mjs"
};

const legacyExpressSourcePattern =
  /\bfrom\s+["']express["']|\brequire\(["']express["']\)|\bExpress\b|\bRequest\b|\bResponse\b|\bexpress\(/;

function pushResult(results, name, passed, details = {}) {
  results.push({
    details,
    name,
    status: passed ? "passed" : "failed"
  });
}

async function readOptional(rootDir, relativePath) {
  try {
    return await fs.readFile(path.join(rootDir, relativePath), "utf8");
  } catch (error) {
    if (error?.code === "ENOENT") {
      return "";
    }

    throw error;
  }
}

async function listFiles(rootDir, relativeDir) {
  const absoluteDir = path.join(rootDir, relativeDir);
  const entries = await fs.readdir(absoluteDir, { withFileTypes: true }).catch((error) => {
    if (error?.code === "ENOENT") {
      return [];
    }

    throw error;
  });
  const files = [];

  for (const entry of entries) {
    const relativePath = path.join(relativeDir, entry.name);

    if (entry.isDirectory()) {
      files.push(...(await listFiles(rootDir, relativePath)));
      continue;
    }

    if (entry.isFile()) {
      files.push(relativePath.split(path.sep).join("/"));
    }
  }

  return files;
}

function missingTokens(source, tokens) {
  return tokens.filter((token) => !source.includes(token));
}

function presentTokens(source, tokens) {
  return tokens.filter((token) => source.includes(token));
}

export async function evaluateLegacyExpressRetirementContract(options = {}) {
  const rootDir = options.rootDir ?? defaultRootDir;
  const reportPath =
    options.reportPath ?? path.join(rootDir, "work", "enterprise-legacy-express-retirement-report.json");
  const results = [];
  const [
    packageJsonText,
    workflow,
    serverEntry,
    retiredHelper,
    routeMatrixSmoke,
    gapReport,
    securityBaseline
  ] = await Promise.all([
    readOptional(rootDir, "package.json"),
    readOptional(rootDir, ".github/workflows/enterprise-readiness.yml"),
    readOptional(rootDir, "server/api/generate-resource.ts"),
    readOptional(rootDir, "scripts/dev/legacy-express-production-retired.mjs"),
    readOptional(rootDir, "scripts/smoke/enterprise-route-matrix-http-smoke.mjs"),
    readOptional(rootDir, "docs/enterprise-production-readiness-gap-report.md"),
    readOptional(rootDir, "docs/enterprise-security-baseline.md")
  ]);
  const packageJson = JSON.parse(packageJsonText || "{}");
  const scripts = packageJson.scripts ?? {};
  const legacyServerApiSourceFiles = [];

  for (const relativePath of await listFiles(rootDir, "server/api")) {
    if (!relativePath.endsWith(".ts") || relativePath.endsWith(".test.ts")) {
      continue;
    }

    const source = await readOptional(rootDir, relativePath);

    if (legacyExpressSourcePattern.test(source)) {
      legacyServerApiSourceFiles.push(relativePath);
    }
  }

  const allowedSourceSet = new Set(allowedLegacyExpressSourceFiles);
  const unknownLegacySources = legacyServerApiSourceFiles.filter((filePath) => !allowedSourceSet.has(filePath));
  const removedLegacySources = allowedLegacyExpressSourceFiles.filter(
    (filePath) => !legacyServerApiSourceFiles.includes(filePath)
  );
  const forbiddenProductionScripts = forbiddenProductionScriptNames.filter((scriptName) =>
    Object.hasOwn(scripts, scriptName)
  );
  const missingRetiredLegacyScripts = Object.entries(retiredLegacyScriptCommands).filter(
    ([scriptName, expectedCommand]) => scripts[scriptName] !== expectedCommand
  );
  const missingWorkerScripts = Object.entries(requiredWorkerScripts).filter(
    ([scriptName, expectedCommand]) => scripts[scriptName] !== expectedCommand
  );
  const workflowForbidden = presentTokens(workflow, [
    "legacy:api:build",
    "legacy:api:docker:build",
    "legacy:api:image:scan",
    "legacy:api:start",
    "start:api",
    "Dockerfile.api",
    "digitalocean-node-api-production-deployment:"
  ]);
  const helperMissing = missingTokens(retiredHelper, [
    "Legacy Express API production artifacts are retired",
    "Cloudflare API Worker",
    "forbid-docker-build",
    "forbid-image-scan",
    "unknown legacy Express production artifact command",
    "process.exit(1)"
  ]);
  const serverEntryMissing = missingTokens(serverEntry, [
    "assertLegacyExpressApiProductionStartAllowed",
    "legacyExpressApiProductionSignals",
    "Legacy Express API production start is retired; deploy the Cloudflare API Worker instead.",
    "registerGracefulShutdown(server)"
  ]);
  const routeMatrixMissing = missingTokens(routeMatrixSmoke, [
    "api.runtime === \"legacy\"",
    "endpointCount",
    "requestCount"
  ]);
  const docsMissing = missingTokens(`${gapReport}\n${securityBaseline}`, [
    "legacy Node/Express API is no longer a production deploy target",
    "While Express remains as a local regression harness",
    "legacy local regression harness",
    "DigitalOcean limited to managed PostgreSQL",
    "do not reintroduce a production Node/Express API host"
  ]);

  pushResult(
    results,
    "express-package-dev-only",
    !packageJson.dependencies?.express && Boolean(packageJson.devDependencies?.express),
    {
      dependency: packageJson.dependencies?.express ?? null,
      devDependency: packageJson.devDependencies?.express ?? null
    }
  );
  pushResult(
    results,
    "legacy-express-production-package-surface-retired",
    forbiddenProductionScripts.length === 0 && missingRetiredLegacyScripts.length === 0,
    {
      forbiddenProductionScripts,
      missingRetiredLegacyScripts: missingRetiredLegacyScripts.map(([scriptName, expectedCommand]) => ({
        actualCommand: scripts[scriptName],
        expectedCommand,
        scriptName
      }))
    }
  );
  pushResult(
    results,
    "cloudflare-worker-production-surface-present",
    missingWorkerScripts.length === 0,
    {
      missingWorkerScripts: missingWorkerScripts.map(([scriptName, expectedCommand]) => ({
        actualCommand: scripts[scriptName],
        expectedCommand,
        scriptName
      }))
    }
  );
  pushResult(
    results,
    "legacy-express-source-allowlist-not-expanded",
    unknownLegacySources.length === 0 &&
      legacyServerApiSourceFiles.length <= legacyExpressRetirementThresholds.maxLegacyExpressSourceFiles,
    {
      allowedRemaining: legacyServerApiSourceFiles.filter((filePath) => allowedSourceSet.has(filePath)),
      maxLegacyExpressSourceFiles: legacyExpressRetirementThresholds.maxLegacyExpressSourceFiles,
      removedLegacySources,
      unknownLegacySources
    }
  );
  pushResult(results, "legacy-express-retired-helper-fails-closed", helperMissing.length === 0, {
    missing: helperMissing
  });
  pushResult(results, "legacy-express-entrypoint-production-signals-fail-closed", serverEntryMissing.length === 0, {
    missing: serverEntryMissing
  });
  pushResult(results, "ci-does-not-run-legacy-express-production-artifacts", workflowForbidden.length === 0, {
    workflowForbidden
  });
  pushResult(results, "legacy-route-matrix-labeled-as-regression-harness", routeMatrixMissing.length === 0, {
    missing: routeMatrixMissing
  });
  pushResult(results, "express-retirement-status-documented", docsMissing.length === 0, {
    missing: docsMissing
  });

  const report = {
    ok: results.every((result) => result.status === "passed"),
    reportPath,
    schema: "digentra-enterprise-legacy-express-retirement-contract-v1",
    summary: {
      failed: results.filter((result) => result.status !== "passed").length,
      legacyExpressSourceFiles: legacyServerApiSourceFiles.length,
      maxLegacyExpressSourceFiles: legacyExpressRetirementThresholds.maxLegacyExpressSourceFiles,
      passed: results.filter((result) => result.status === "passed").length,
      total: results.length
    },
    results
  };

  if (options.writeReport !== false) {
    await fs.mkdir(path.dirname(reportPath), { recursive: true });
    await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  }

  return report;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  evaluateLegacyExpressRetirementContract()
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
