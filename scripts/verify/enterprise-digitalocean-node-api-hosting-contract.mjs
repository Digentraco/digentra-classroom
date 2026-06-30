import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "digitalocean-node-api-hosting-report.json");

function pushResult(results, name, passed, details = {}) {
  results.push({
    details,
    name,
    status: passed ? "passed" : "failed"
  });
}

async function readOptional(relativePath) {
  try {
    return await fs.readFile(path.join(rootDir, relativePath), "utf8");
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

function presentTokens(source, tokens) {
  return tokens.filter((token) => source.includes(token));
}

export async function evaluateDigitalOceanNodeApiHostingRetirement(options = {}) {
  const results = [];
  const [packageJson, activeSpec, archivedSpec, workflow, gapReport, securityBaseline] =
    await Promise.all([
      readOptional("package.json"),
      readOptional(".do/app.yaml"),
      readOptional(".do/app.node-api-retired.yaml"),
      readOptional(".github/workflows/enterprise-readiness.yml"),
      readOptional("docs/enterprise-production-readiness-gap-report.md"),
      readOptional("docs/enterprise-security-baseline.md")
    ]);
  const scripts = JSON.parse(packageJson || "{}").scripts ?? {};

  pushResult(
    results,
    "digitalocean-node-api-active-spec-removed",
    activeSpec.length === 0,
    {
      activeSpecPresent: activeSpec.length > 0
    }
  );

  const archivedMissing = missingTokens(archivedSpec, [
    "Retired reference only",
    "Digentra Classroom production API traffic must run on Cloudflare Workers",
    "DigitalOcean remains approved for managed PostgreSQL, not a Node/Express API app"
  ]);
  pushResult(results, "digitalocean-node-api-spec-archived-with-warning", archivedMissing.length === 0, {
    missing: archivedMissing
  });

  const forbiddenScripts = [
    "verify:enterprise-digitalocean-node-api-hosting",
    "docker:api:build",
    "scan:api:image",
    "start:api",
    "build:api"
  ].filter((scriptName) => Object.hasOwn(scripts, scriptName));
  pushResult(results, "digitalocean-node-api-package-surface-retired", forbiddenScripts.length === 0, {
    forbiddenScripts
  });

  const workflowForbidden = presentTokens(workflow, [
    "digitalocean-node-api-production-deployment:",
    "environment: digitalocean-production",
    "digitalocean/app_action/deploy@v2",
    "app_spec_location: .do/app.yaml",
    "DIGENTRA_API_IMAGE_DIGEST",
    "Dockerfile.api",
    "verify:enterprise-digitalocean-node-api-hosting"
  ]);
  pushResult(results, "workflow-does-not-deploy-digitalocean-node-api", workflowForbidden.length === 0, {
    workflowForbidden
  });

  const docsMissing = missingTokens(`${gapReport}\n${securityBaseline}`, [
    "DigitalOcean limited to managed PostgreSQL",
    "do not reintroduce a production Node/Express API host"
  ]);
  pushResult(results, "digitalocean-node-api-retirement-documented", docsMissing.length === 0, {
    missing: docsMissing
  });

  const report = {
    ok: results.every((result) => result.status === "passed"),
    reportPath,
    schema: "digentra-digitalocean-node-api-hosting-retirement-v1",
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
  evaluateDigitalOceanNodeApiHostingRetirement()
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
