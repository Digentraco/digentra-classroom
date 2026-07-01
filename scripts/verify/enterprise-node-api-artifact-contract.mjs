import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-node-api-artifact-report.json");

export const retiredNodeApiArtifactFiles = {
  archivedDigitalOceanSpec: ".do/app.node-api-retired.yaml",
  dockerfile: "Dockerfile.api",
  packageJson: "package.json",
  retiredHelper: "scripts/dev/legacy-express-production-retired.mjs",
  serverEntry: "server/legacy/legacyExpressApi.ts",
  workflow: ".github/workflows/enterprise-readiness.yml",
  workerConfig: "wrangler.api.jsonc"
};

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

async function readOptional(relativePath) {
  try {
    return await read(relativePath);
  } catch (error) {
    if (error?.code === "ENOENT") {
      return "";
    }

    throw error;
  }
}

function missingTokens(source, tokens) {
  return tokens.filter((token) => !source.includes(token));
}

function hasAny(source, tokens) {
  return tokens.filter((token) => source.includes(token));
}

export async function evaluateRetiredNodeApiArtifactContract(options = {}) {
  const results = [];
  const sources = Object.fromEntries(
    await Promise.all(
      Object.entries(retiredNodeApiArtifactFiles).map(async ([key, relativePath]) => {
        const contents = await readOptional(relativePath);
        pushResult(results, `${relativePath}:exists`, Boolean(contents), { path: relativePath });
        return [key, contents];
      })
    )
  );
  const activeDigitalOceanSpec = await readOptional(".do/app.yaml");
  const packageJson = JSON.parse(sources.packageJson || "{}");
  const scripts = packageJson.scripts ?? {};

  const serverEntryMissing = missingTokens(sources.serverEntry, [
    "assertLegacyExpressApiProductionStartAllowed",
    "legacyExpressApiProductionSignals",
    "Legacy Express API production start is retired; deploy the Cloudflare API Worker instead.",
    "if (require.main === module) {\n  assertLegacyExpressApiProductionStartAllowed();\n}",
    "registerGracefulShutdown(server)"
  ]);
  pushResult(results, "legacy-express-production-start-fail-closed", serverEntryMissing.length === 0, {
    missing: serverEntryMissing
  });

  const forbiddenProductionScripts = [
    "build:api",
    "start:api",
    "docker:api:build",
    "scan:api:image",
    "verify:enterprise-digitalocean-node-api-hosting"
  ].filter((scriptName) => Object.hasOwn(scripts, scriptName));
  pushResult(
    results,
    "node-api-production-package-scripts-retired",
    forbiddenProductionScripts.length === 0 &&
      scripts["legacy:api:docker:build"] ===
        "node scripts/dev/legacy-express-production-retired.mjs --forbid-docker-build" &&
      scripts["legacy:api:image:scan"] ===
        "node scripts/dev/legacy-express-production-retired.mjs --forbid-image-scan",
    {
      forbiddenProductionScripts,
      legacyDockerBuild: scripts["legacy:api:docker:build"],
      legacyImageScan: scripts["legacy:api:image:scan"]
    }
  );

  const dockerfileForbiddenTokens = hasAny(sources.dockerfile, [
    "FROM ",
    " AS production",
    "NODE_ENV=production",
    "APP_ENV=production",
    "CMD [\"node\", \"dist/server/legacy/legacyExpressApi.js\"]"
  ]);
  const dockerfileMissing = missingTokens(sources.dockerfile, [
    "legacy Express/Node API production container is retired",
    "Cloudflare API Worker",
    "intentionally has no FROM, CMD, production target, or runtime image"
  ]);
  pushResult(
    results,
    "node-api-dockerfile-retired-sentinel",
    dockerfileMissing.length === 0 && dockerfileForbiddenTokens.length === 0,
    {
      forbiddenTokens: dockerfileForbiddenTokens,
      missing: dockerfileMissing
    }
  );

  const retiredHelperMissing = missingTokens(sources.retiredHelper, [
    "Legacy Express API production artifacts are retired",
    "Cloudflare API Worker",
    "process.exit(1)"
  ]);
  pushResult(results, "legacy-node-api-build-commands-fail-closed", retiredHelperMissing.length === 0, {
    missing: retiredHelperMissing
  });

  const archivedSpecMissing = missingTokens(sources.archivedDigitalOceanSpec, [
    "Retired reference only",
    "DigitalOcean remains approved for managed PostgreSQL, not a Node/Express API app",
    "digentra-classroom-api-retired"
  ]);
  pushResult(
    results,
    "digitalocean-node-api-active-spec-retired",
    activeDigitalOceanSpec.length === 0 && archivedSpecMissing.length === 0,
    {
      activeSpecPresent: activeDigitalOceanSpec.length > 0,
      missing: archivedSpecMissing
    }
  );

  const forbiddenWorkflowFragments = hasAny(sources.workflow, [
    "digitalocean-node-api-production-deployment:",
    "app_spec_location: .do/app.yaml",
    "digitalocean/app_action/deploy@v2",
    "file: Dockerfile.api",
    "npm run scan:api:image",
    "npm run verify:enterprise-node-api-artifact",
    "npm run verify:enterprise-digitalocean-node-api-hosting"
  ]);
  pushResult(results, "workflow-does-not-deploy-node-api", forbiddenWorkflowFragments.length === 0, {
    forbiddenWorkflowFragments
  });

  const workerMissing = missingTokens(`${sources.workerConfig}\n${JSON.stringify(scripts, null, 2)}`, [
    "wrangler.api.jsonc",
    "verify:cloudflare-api-worker",
    "deploy:cloudflare-api:dry-run"
  ]);
  pushResult(results, "cloudflare-worker-remains-production-api-artifact", workerMissing.length === 0, {
    missing: workerMissing
  });

  const report = {
    ok: results.every((result) => result.status === "passed"),
    reportPath,
    schema: "digentra-retired-node-api-artifact-contract-v1",
    summary: {
      failed: results.filter((result) => result.status !== "passed").length,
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
  evaluateRetiredNodeApiArtifactContract()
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
