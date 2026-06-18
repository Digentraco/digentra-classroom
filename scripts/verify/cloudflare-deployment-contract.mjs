import fs from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "cloudflare-deployment-contract-report.json");
const wranglerConfigPath = path.join(rootDir, "wrangler.jsonc");
const edgeRouterPath = path.join(rootDir, "cloudflare", "edge-router.ts");
const deploymentDocPath = path.join(rootDir, "docs", "enterprise-deployment.md");
const cloudflarePolicyDocPath = path.join(rootDir, "docs", "enterprise-cloudflare-production.md");
const packageJsonPath = path.join(rootDir, "package.json");
const workflowPath = path.join(rootDir, ".github", "workflows", "enterprise-readiness.yml");
const readinessPath = path.join(rootDir, "scripts", "verify", "enterprise-production-readiness.mjs");
const edgePreviewSmokePath = path.join(
  rootDir,
  "scripts",
  "smoke",
  "cloudflare-edge-preview-smoke.ts"
);

const forbiddenSecretKeys = [
  "DATABASE_URL",
  "DATABASE_MIGRATION_URL",
  "FAL_KEY",
  "OPENAI_API_KEY"
];

function stripJsonComments(source) {
  let output = "";
  let inString = false;
  let quote = "";
  let escaped = false;

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    const next = source[index + 1];

    if (inString) {
      output += char;

      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === quote) {
        inString = false;
        quote = "";
      }

      continue;
    }

    if (char === "\"" || char === "'") {
      inString = true;
      quote = char;
      output += char;
      continue;
    }

    if (char === "/" && next === "/") {
      while (index < source.length && source[index] !== "\n") {
        index += 1;
      }
      output += "\n";
      continue;
    }

    if (char === "/" && next === "*") {
      index += 2;
      while (index < source.length && !(source[index] === "*" && source[index + 1] === "/")) {
        index += 1;
      }
      index += 1;
      continue;
    }

    output += char;
  }

  return output;
}

function passed(name, details = {}) {
  return {
    details,
    name,
    required: true,
    status: "passed"
  };
}

function failed(name, details = {}) {
  return {
    details,
    name,
    required: true,
    status: "failed"
  };
}

function collectVars(config) {
  return {
    root: config.vars ?? {},
    staging: config.env?.staging?.vars ?? {},
    production: config.env?.production?.vars ?? {}
  };
}

function hasOnlyHttpsOrigins(value) {
  return String(value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .every((item) => {
      try {
        return new URL(item).protocol === "https:";
      } catch {
        return false;
      }
    });
}

function checkWranglerConfig(config) {
  const vars = collectVars(config);
  const missingProductionVars = [
    "ALLOWED_ORIGINS",
    "API_ORIGIN",
    "APP_ENV",
    "EDGE_ALLOWED_HOSTS",
    "EDGE_DEPLOYMENT_ID",
    "EDGE_FRAME_ANCESTORS",
    "EDGE_HSTS_MAX_AGE",
    "EDGE_RELEASE_CHANNEL",
    "REQUIRE_TENANT_HEADER",
    "WEB_ORIGIN"
  ].filter((key) => !vars.production[key]);
  const missingStagingVars = [
    "ALLOWED_ORIGINS",
    "API_ORIGIN",
    "APP_ENV",
    "EDGE_ALLOWED_HOSTS",
    "EDGE_DEPLOYMENT_ID",
    "EDGE_RELEASE_CHANNEL",
    "REQUIRE_TENANT_HEADER",
    "WEB_ORIGIN"
  ].filter((key) => !vars.staging[key]);
  const forbiddenVars = [
    ...Object.keys(vars.root),
    ...Object.keys(vars.staging),
    ...Object.keys(vars.production)
  ].filter((key) => forbiddenSecretKeys.includes(key));
  const compatibilityDate = String(config.compatibility_date ?? "");
  const compatibilityDateOk = /^\d{4}-\d{2}-\d{2}$/.test(compatibilityDate)
    && compatibilityDate >= "2026-06-01";
  const requiredFlags = new Set(config.compatibility_flags ?? []);
  const productionOriginsOk =
    hasOnlyHttpsOrigins(vars.production.ALLOWED_ORIGINS)
    && hasOnlyHttpsOrigins(vars.production.API_ORIGIN)
    && hasOnlyHttpsOrigins(vars.production.WEB_ORIGIN);

  if (
    config.main !== "cloudflare/edge-router.ts"
    || !compatibilityDateOk
    || !requiredFlags.has("nodejs_compat")
    || config.observability?.enabled !== true
    || Number(config.observability?.head_sampling_rate) <= 0
    || Number(config.observability?.head_sampling_rate) > 1
    || !config.env?.staging
    || missingProductionVars.length
    || missingStagingVars.length
    || forbiddenVars.length
    || vars.production.APP_ENV !== "production"
    || vars.staging.APP_ENV !== "staging"
    || vars.production.EDGE_RELEASE_CHANNEL !== "production"
    || vars.staging.EDGE_RELEASE_CHANNEL !== "staging"
    || vars.production.REQUIRE_TENANT_HEADER !== "true"
    || !productionOriginsOk
  ) {
    return failed("cloudflare-wrangler-config", {
      compatibilityDate,
      forbiddenVars,
      main: config.main,
      missingProductionVars,
      missingStagingVars,
      observability: config.observability,
      productionOriginsOk,
      requiredFlags: [...requiredFlags],
      stagingConfigured: Boolean(config.env?.staging),
      requireTenantHeader: vars.production.REQUIRE_TENANT_HEADER
    });
  }

  return passed("cloudflare-wrangler-config", {
    compatibilityDate,
    main: config.main,
    observability: config.observability,
    productionHosts: vars.production.EDGE_ALLOWED_HOSTS,
    stagingHosts: vars.staging.EDGE_ALLOWED_HOSTS
  });
}

function checkEdgeRouterSource(source) {
  const requiredFragments = [
    "Strict-Transport-Security",
    "Content-Security-Policy",
    "X-Digentra-Edge",
    "X-Digentra-Edge-Deployment",
    "X-Digentra-Edge-Release-Channel",
    "X-Digentra-Request-Id",
    "EDGE_DEPLOYMENT_ID",
    "EDGE_RELEASE_CHANNEL",
    "REQUIRE_TENANT_HEADER",
    "EDGE_ALLOWED_HOSTS",
    "fetch(upstreamRequest)",
    "host_not_allowed",
    "tenant_header_required"
  ];
  const missingFragments = requiredFragments.filter((fragment) => !source.includes(fragment));
  const forbiddenFragments = forbiddenSecretKeys.filter((fragment) => source.includes(fragment));
  const forbiddenWorkerPatterns = ["passThroughOnException", "ctx.passThroughOnException"].filter(
    (fragment) => source.includes(fragment)
  );

  if (missingFragments.length || forbiddenFragments.length || forbiddenWorkerPatterns.length) {
    return failed("cloudflare-edge-router-source", {
      forbiddenFragments,
      forbiddenWorkerPatterns,
      missingFragments
    });
  }

  return passed("cloudflare-edge-router-source", {
    enforcedHeaders: [
      "Strict-Transport-Security",
      "Content-Security-Policy",
      "X-Digentra-Edge-Deployment",
      "X-Digentra-Request-Id"
    ],
    secretFree: true
  });
}

function checkDocsAndAutomation(
  packageJson,
  workflowSource,
  deploymentDocSource,
  readinessSource
) {
  const requiredPackageScripts = [
    "verify:cloudflare-deployment",
    "verify:enterprise",
    "smoke:cloudflare-edge-preview"
  ];
  const missingPackageScripts = requiredPackageScripts.filter(
    (scriptName) => !packageJson.scripts?.[scriptName]
  );
  const requiredWorkflowFragments = [
    "npm run smoke:cloudflare-edge-preview",
    "DATABASE_MIGRATION_URL",
    "npm run verify:enterprise:postgres"
  ];
  const missingWorkflowFragments = requiredWorkflowFragments.filter(
    (fragment) => !workflowSource.includes(fragment)
  );
  const requiredDocFragments = [
    "docs/enterprise-cloudflare-production.md",
    "cloudflare/edge-router.ts",
    "wrangler.jsonc",
    "No secret belongs in an",
    "WAF policy",
    "rate limits",
    "deployment provenance",
    "Hyperdrive"
  ];
  const missingDocFragments = requiredDocFragments.filter(
    (fragment) => !deploymentDocSource.includes(fragment)
  );
  const requiredReadinessFragments = [
    "smoke:cloudflare-edge-preview",
    "cloudflare-edge-preview-smoke",
    "verify:cloudflare-deployment"
  ];
  const missingReadinessFragments = requiredReadinessFragments.filter(
    (fragment) => !readinessSource.includes(fragment)
  );

  if (
    missingPackageScripts.length ||
    missingWorkflowFragments.length ||
    missingDocFragments.length ||
    missingReadinessFragments.length
  ) {
    return failed("cloudflare-docs-and-automation", {
      missingDocFragments,
      missingPackageScripts,
      missingReadinessFragments,
      missingWorkflowFragments
    });
  }

  return passed("cloudflare-docs-and-automation", {
    workflow: ".github/workflows/enterprise-readiness.yml",
    docs: "docs/enterprise-deployment.md"
  });
}

function checkCloudflarePolicyDoc(policyDocSource) {
  const requiredFragments = [
    "Enterprise Cloudflare Production Hardening",
    "WAF Policy",
    "Rate Limit Policy",
    "Worker Preview Smoke",
    "Hyperdrive Decision",
    "Deployment Provenance",
    "PostgreSQL",
    "authoritative data plane",
    "No tenant data moves to D1/KV/R2",
    "wrangler check",
    "audit-clean",
    "Wrangler version",
    "npm run audit"
  ];
  const missingFragments = requiredFragments.filter(
    (fragment) => !policyDocSource.includes(fragment)
  );

  if (missingFragments.length) {
    return failed("cloudflare-policy-doc", {
      missingFragments
    });
  }

  return passed("cloudflare-policy-doc", {
    path: "docs/enterprise-cloudflare-production.md"
  });
}

function checkEdgePreviewSmoke(smokeSource) {
  const requiredFragments = [
    "cloudflare-edge-preview-smoke-report.json",
    "host_not_allowed",
    "tenant_header_required",
    "X-Digentra-Edge-Deployment",
    "X-Digentra-Edge-Release-Channel",
    "api-origin.digentra.example"
  ];
  const missingFragments = requiredFragments.filter((fragment) => !smokeSource.includes(fragment));

  if (missingFragments.length) {
    return failed("cloudflare-edge-preview-smoke-source", {
      missingFragments
    });
  }

  return passed("cloudflare-edge-preview-smoke-source", {
    report: "work/cloudflare-edge-preview-smoke-report.json"
  });
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const [
    wranglerConfigSource,
    edgeRouterSource,
    deploymentDocSource,
    cloudflarePolicyDocSource,
    packageJsonSource,
    workflowSource,
    readinessSource,
    edgePreviewSmokeSource
  ] = await Promise.all([
    fs.readFile(wranglerConfigPath, "utf8"),
    fs.readFile(edgeRouterPath, "utf8"),
    fs.readFile(deploymentDocPath, "utf8"),
    fs.readFile(cloudflarePolicyDocPath, "utf8"),
    fs.readFile(packageJsonPath, "utf8"),
    fs.readFile(workflowPath, "utf8"),
    fs.readFile(readinessPath, "utf8"),
    fs.readFile(edgePreviewSmokePath, "utf8")
  ]);
  const wranglerConfig = JSON.parse(stripJsonComments(wranglerConfigSource));
  const packageJson = JSON.parse(packageJsonSource);
  const checks = [
    checkWranglerConfig(wranglerConfig),
    checkEdgeRouterSource(edgeRouterSource),
    checkCloudflarePolicyDoc(cloudflarePolicyDocSource),
    checkEdgePreviewSmoke(edgePreviewSmokeSource),
    checkDocsAndAutomation(packageJson, workflowSource, deploymentDocSource, readinessSource)
  ];
  const failedChecks = checks.filter((check) => check.status !== "passed");
  const report = {
    generatedAt: new Date().toISOString(),
    ok: failedChecks.length === 0,
    reportPath,
    summary: {
      failed: failedChecks.length,
      passed: checks.length - failedChecks.length,
      total: checks.length
    },
    checks
  };

  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(
    JSON.stringify(
      {
        ok: report.ok,
        reportPath,
        summary: report.summary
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
  console.error(error);
  process.exitCode = 1;
});
