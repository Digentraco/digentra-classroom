import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { validateCloudflareProtectedDeploymentWorkflow } from "./cloudflare-protected-deployment-contract.mjs";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "cloudflare-deployment-contract-report.json");
const behaviorReportPath = path.join(
  rootDir,
  "work",
  "cloudflare-deployment-behavior-report.json"
);
const wranglerConfigPath = path.join(rootDir, "wrangler.jsonc");
const edgeRouterPath = path.join(rootDir, "cloudflare", "edge-router.ts");
const cloudflareSecurityPolicyPath = path.join(
  rootDir,
  "cloudflare",
  "enterprise-security-policy.json"
);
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
const edgePreviewSmokeReportPath = path.join(
  rootDir,
  "work",
  "cloudflare-edge-preview-smoke-report.json"
);
const apiWorkerPreviewSmokePath = path.join(
  rootDir,
  "scripts",
  "smoke",
  "cloudflare-api-worker-preview-smoke.ts"
);
const apiWorkerPreviewSmokeReportPath = path.join(
  rootDir,
  "work",
  "cloudflare-api-worker-preview-smoke-report.json"
);
const apiWorkerHttpHarnessSmokePath = path.join(
  rootDir,
  "scripts",
  "smoke",
  "cloudflare-api-worker-http-harness-smoke.mjs"
);
const apiWorkerHttpHarnessSmokeReportPath = path.join(
  rootDir,
  "work",
  "cloudflare-api-worker-http-harness-smoke-report.json"
);
const edgeRouterBehaviorTestCommandPath = path.join("cloudflare", "edge-router.test.ts");

const forbiddenSecretKeys = [
  "DATABASE_URL",
  "DATABASE_MIGRATION_URL",
  "FAL_KEY",
  "OPENAI_API_KEY"
];
const requiredRateLimitRouteClasses = [
  "healthz",
  "static-web",
  "enterprise-read",
  "enterprise-mutation",
  "ai-generation-media",
  "webhooks",
  "admin-export"
];
const allowedRateLimitActions = new Set(["block", "challenge", "log", "managed_challenge"]);
const forbiddenPolicyCharacteristicFragments = [
  "authorization",
  "cookie",
  "email",
  "student",
  "tenant",
  "user"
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

function splitConfigList(value) {
  return String(value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function normalizeHostname(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/^\[/u, "")
    .replace(/\]$/u, "")
    .replace(/\.$/u, "");
}

function hostnameFromOrigin(value) {
  try {
    return normalizeHostname(new URL(value).hostname);
  } catch {
    return "";
  }
}

function hostnameFromAllowlistHost(value) {
  const trimmed = String(value ?? "").trim();

  if (!trimmed || trimmed.includes("/") || trimmed.includes("@")) {
    return "";
  }

  const withoutWildcard = trimmed.startsWith("*.") ? trimmed.slice(2) : trimmed;
  const portSeparator = withoutWildcard.lastIndexOf(":");
  const hasPort =
    portSeparator > -1 &&
    withoutWildcard.indexOf(":") === portSeparator &&
    /^\d{1,5}$/u.test(withoutWildcard.slice(portSeparator + 1));

  return normalizeHostname(hasPort ? withoutWildcard.slice(0, portSeparator) : withoutWildcard);
}

function isReservedProductionHostname(hostname) {
  const normalized = normalizeHostname(hostname);

  return (
    !normalized ||
    normalized === "localhost" ||
    normalized.endsWith(".localhost") ||
    normalized.endsWith(".example") ||
    normalized.endsWith(".invalid") ||
    normalized.endsWith(".test") ||
    /^\d{1,3}(?:\.\d{1,3}){3}$/u.test(normalized) ||
    normalized.includes(":") ||
    /(^|[.-])(dev|demo|local|localhost|preview|sandbox|stage|staging)([.-]|$)/u.test(normalized)
  );
}

function productionOriginsHaveNoReservedHosts(value) {
  const hostnames = splitConfigList(value).map(hostnameFromOrigin);

  return hostnames.length > 0 && hostnames.every((hostname) => !isReservedProductionHostname(hostname));
}

function productionAllowedHostsHaveNoReservedHosts(value) {
  const hostnames = splitConfigList(value).map(hostnameFromAllowlistHost);

  return hostnames.length > 0 && hostnames.every((hostname) => !isReservedProductionHostname(hostname));
}

function checkProductionHostnameGuard() {
  const validOrigins = [
    "https://api.classroom.digentra.co",
    "https://app.classroom.digentra.co,https://admin.classroom.digentra.co"
  ];
  const invalidOrigins = [
    "https://api.digentra.example",
    "https://app.digentra.test",
    "https://staging-api.classroom.digentra.co",
    "http://api.classroom.digentra.co",
    "https://127.0.0.1"
  ];
  const validHosts = [
    "api.classroom.digentra.co",
    "app.classroom.digentra.co,admin.classroom.digentra.co"
  ];
  const invalidHosts = [
    "api.digentra.example",
    "staging-api.classroom.digentra.co",
    "localhost:8788",
    "127.0.0.1"
  ];
  const rejectedOrigins = invalidOrigins.filter(
    (origin) => !hasOnlyHttpsOrigins(origin) || !productionOriginsHaveNoReservedHosts(origin)
  );
  const rejectedHosts = invalidHosts.filter(
    (host) => !productionAllowedHostsHaveNoReservedHosts(host)
  );
  const acceptedOrigins = validOrigins.filter(
    (origin) => hasOnlyHttpsOrigins(origin) && productionOriginsHaveNoReservedHosts(origin)
  );
  const acceptedHosts = validHosts.filter(
    (host) => productionAllowedHostsHaveNoReservedHosts(host)
  );

  if (
    rejectedOrigins.length !== invalidOrigins.length ||
    rejectedHosts.length !== invalidHosts.length ||
    acceptedOrigins.length !== validOrigins.length ||
    acceptedHosts.length !== validHosts.length
  ) {
    return failed("cloudflare-production-hostname-guard", {
      acceptedHosts,
      acceptedOrigins,
      invalidHosts,
      invalidOrigins,
      rejectedHosts,
      rejectedOrigins,
      validHosts,
      validOrigins
    });
  }

  return passed("cloudflare-production-hostname-guard", {
    acceptedHosts,
    acceptedOrigins,
    rejectedHosts,
    rejectedOrigins
  });
}

function checkWranglerConfig(config, securityPolicy) {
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
    "EDGE_SECURITY_POLICY_ID",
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
    "EDGE_SECURITY_POLICY_ID",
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
    && hasOnlyHttpsOrigins(vars.production.WEB_ORIGIN)
    && productionOriginsHaveNoReservedHosts(vars.production.ALLOWED_ORIGINS)
    && productionOriginsHaveNoReservedHosts(vars.production.API_ORIGIN)
    && productionOriginsHaveNoReservedHosts(vars.production.WEB_ORIGIN);
  const productionAllowedHostsOk =
    productionAllowedHostsHaveNoReservedHosts(vars.production.EDGE_ALLOWED_HOSTS);
  const securityPolicyId = String(securityPolicy?.policyId ?? "");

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
    || vars.production.EDGE_SECURITY_POLICY_ID !== securityPolicyId
    || vars.staging.EDGE_SECURITY_POLICY_ID !== securityPolicyId
    || vars.production.REQUIRE_TENANT_HEADER !== "true"
    || !productionOriginsOk
    || !productionAllowedHostsOk
  ) {
    return failed("cloudflare-wrangler-config", {
      compatibilityDate,
      forbiddenVars,
      main: config.main,
      missingProductionVars,
      missingStagingVars,
      observability: config.observability,
      productionAllowedHostsOk,
      productionOriginsOk,
      requiredFlags: [...requiredFlags],
      securityPolicyId,
      stagingSecurityPolicy: vars.staging.EDGE_SECURITY_POLICY_ID,
      stagingConfigured: Boolean(config.env?.staging),
      productionSecurityPolicy: vars.production.EDGE_SECURITY_POLICY_ID,
      requireTenantHeader: vars.production.REQUIRE_TENANT_HEADER
    });
  }

  return passed("cloudflare-wrangler-config", {
    compatibilityDate,
    main: config.main,
    observability: config.observability,
    productionHosts: vars.production.EDGE_ALLOWED_HOSTS,
    securityPolicyId,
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
    "X-Digentra-Edge-Security-Policy",
    "X-Digentra-Request-Id",
    "EDGE_DEPLOYMENT_ID",
    "EDGE_RELEASE_CHANNEL",
    "EDGE_SECURITY_POLICY_ID",
    "REQUIRE_TENANT_HEADER",
    "EDGE_ALLOWED_HOSTS",
    "fetch(upstreamRequest)",
    "host_not_allowed",
    "EDGE_SECURITY_POLICY_ID is required for production edge routing.",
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
      "X-Digentra-Edge-Security-Policy",
      "X-Digentra-Request-Id"
    ],
    secretFree: true
  });
}

function isPositiveInteger(value) {
  return Number.isInteger(value) && value > 0;
}

function checkCloudflareSecurityPolicy(policy) {
  const rateLimitRules = Array.isArray(policy?.rateLimitRules) ? policy.rateLimitRules : [];
  const routeClasses = new Set(rateLimitRules.map((rule) => rule.routeClass));
  const missingRouteClasses = requiredRateLimitRouteClasses.filter(
    (routeClass) => !routeClasses.has(routeClass)
  );
  const invalidRules = rateLimitRules
    .filter((rule) => {
      return (
        typeof rule.id !== "string" ||
        !rule.id.trim() ||
        typeof rule.expression !== "string" ||
        !rule.expression.trim() ||
        !Array.isArray(rule.characteristics) ||
        rule.characteristics.length === 0 ||
        !isPositiveInteger(rule.periodSeconds) ||
        !isPositiveInteger(rule.requestsPerPeriod) ||
        !isPositiveInteger(rule.mitigationTimeoutSeconds) ||
        !allowedRateLimitActions.has(rule.action)
      );
    })
    .map((rule) => rule.id ?? rule.routeClass ?? "unknown");
  const forbiddenCharacteristicMatches = rateLimitRules.flatMap((rule) => {
    const joinedCharacteristics = String(rule.characteristics?.join(",") ?? "").toLowerCase();
    const expression = String(rule.expression ?? "").toLowerCase();

    return forbiddenPolicyCharacteristicFragments
      .filter(
        (fragment) =>
          joinedCharacteristics.includes(fragment) ||
          expression.includes(`http.request.headers["${fragment}`)
      )
      .map((fragment) => `${rule.id ?? "unknown"}:${fragment}`);
  });
  const documentationSources = Array.isArray(policy?.documentationSources)
    ? policy.documentationSources
    : [];
  const missingDocumentationSources = [
    "https://developers.cloudflare.com/waf/rate-limiting-rules/",
    "https://developers.cloudflare.com/waf/custom-rules/",
    "https://developers.cloudflare.com/api-shield/"
  ].filter((source) => !documentationSources.includes(source));
  const requiredManagedRules = [
    "apiShield",
    "botProtection",
    "cloudflareManagedRuleset",
    "owaspCoreRuleset"
  ];
  const missingManagedRules = requiredManagedRules.filter(
    (key) => policy?.managedRules?.[key] !== true
  );
  const forbiddenPrivacyFragments = forbiddenPolicyCharacteristicFragments.filter(
    (fragment) => !policy?.privacyBoundary?.forbiddenCharacteristics?.includes(fragment)
  );

  if (
    policy?.schema !== "digentra-cloudflare-security-policy-v1" ||
    typeof policy?.policyId !== "string" ||
    !policy.policyId.startsWith("digentra-cloudflare-enterprise-security-") ||
    policy?.lastReviewed !== "2026-06-19" ||
    missingDocumentationSources.length ||
    missingManagedRules.length ||
    forbiddenPrivacyFragments.length ||
    missingRouteClasses.length ||
    invalidRules.length ||
    forbiddenCharacteristicMatches.length
  ) {
    return failed("cloudflare-security-policy-contract", {
      forbiddenCharacteristicMatches,
      forbiddenPrivacyFragments,
      invalidRules,
      missingDocumentationSources,
      missingManagedRules,
      missingRouteClasses,
      policyId: policy?.policyId,
      schema: policy?.schema
    });
  }

  return passed("cloudflare-security-policy-contract", {
    policyId: policy.policyId,
    rateLimitRules: rateLimitRules.length,
    routeClasses: [...routeClasses].sort()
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
    "verify:cloudflare-protected-deployment",
    "verify:enterprise",
    "smoke:cloudflare-edge-preview",
    "smoke:cloudflare-api-worker-preview",
    "smoke:cloudflare-api-worker-http-harness"
  ];
  const missingPackageScripts = requiredPackageScripts.filter(
    (scriptName) => !packageJson.scripts?.[scriptName]
  );
  const requiredWorkflowFragments = [
    "npm run smoke:cloudflare-edge-preview",
    "npm run smoke:cloudflare-api-worker-preview",
    "npm run smoke:cloudflare-api-worker-http-harness",
    "npm run verify:cloudflare-protected-deployment",
    "environment: cloudflare-production",
    "./node_modules/.bin/wrangler versions upload cloudflare/edge-router.ts --env production --name \"$CLOUDFLARE_WORKER_NAME\" --dry-run --outdir work/cloudflare-worker-dry-run",
    "DATABASE_MIGRATION_URL",
    "Run protected production readiness gate",
    "node scripts/verify/enterprise-production-readiness.mjs --include-postgres --include-audit --protected-release"
  ];
  const missingWorkflowFragments = requiredWorkflowFragments.filter(
    (fragment) => !workflowSource.includes(fragment)
  );
  const requiredDocFragments = [
    "docs/enterprise-cloudflare-production.md",
    "cloudflare/enterprise-security-policy.json",
    "cloudflare/edge-router.ts",
    "wrangler.jsonc",
    "No secret belongs in an",
    "WAF policy",
    "rate limits",
    "Cloudflare security policy id",
    "Cloudflare protected production deployment evidence",
    "CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE_PATH",
    "deployment provenance",
    "Hyperdrive"
  ];
  const missingDocFragments = requiredDocFragments.filter(
    (fragment) => !deploymentDocSource.includes(fragment)
  );
  const requiredReadinessFragments = [
    "smoke:cloudflare-edge-preview",
    "cloudflare-edge-preview-smoke",
    "smoke:cloudflare-api-worker-preview",
    "cloudflare-api-worker-preview-smoke",
    "smoke:cloudflare-api-worker-http-harness",
    "cloudflare-api-worker-http-harness-smoke",
    "verify:cloudflare-deployment",
    "verify:cloudflare-protected-deployment",
    "cloudflare-protected-deployment"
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
    "Protected Deployment Evidence",
    "PostgreSQL",
    "authoritative data plane",
    "No tenant data moves to D1/KV/R2",
    "wrangler deploy --dry-run",
    "wrangler deployments status",
    "wrangler rollback",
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

function truncateOutput(value, maxLength = 8000) {
  if (typeof value !== "string") {
    return "";
  }

  if (value.length <= maxLength) {
    return value;
  }

  const headLength = Math.floor(maxLength * 0.45);
  const tailLength = maxLength - headLength;

  return `${value.slice(0, headLength)}...<truncated>...\n${value.slice(-tailLength)}`;
}

function stripAnsi(value) {
  return String(value ?? "").replace(/\x1B\[[0-?]*[ -/]*[@-~]/gu, "");
}

function extractVitestDotSummary(stdout) {
  const clean = stripAnsi(stdout);
  const testFilesMatch = clean.match(/Test Files\s+(\d+)\s+passed\s+\((\d+)\)/);
  const testsMatch = clean.match(/Tests\s+(\d+)\s+passed\s+\((\d+)\)/);

  return {
    testFilesPassed: testFilesMatch ? Number(testFilesMatch[1]) : 0,
    testFilesTotal: testFilesMatch ? Number(testFilesMatch[2]) : 0,
    testsPassed: testsMatch ? Number(testsMatch[1]) : 0,
    testsTotal: testsMatch ? Number(testsMatch[2]) : 0
  };
}

function parseLastJsonObject(value) {
  const start = value.indexOf("{");
  const end = value.lastIndexOf("}");

  if (start < 0 || end <= start) {
    return undefined;
  }

  try {
    return JSON.parse(value.slice(start, end + 1));
  } catch {
    return undefined;
  }
}

async function runChildCommand(command, args) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd: rootDir,
      env: {
        ...process.env,
        FORCE_COLOR: "0"
      },
      stdio: ["ignore", "pipe", "pipe"]
    });
    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("close", (exitCode, signal) => {
      resolve({
        command: [command, ...args].join(" "),
        exitCode,
        signal,
        stderr,
        stdout
      });
    });
    child.on("error", (error) => {
      resolve({
        command: [command, ...args].join(" "),
        error: error.message,
        exitCode: 1,
        signal: undefined,
        stderr: "",
        stdout: ""
      });
    });
  });
}

async function readJsonReport(filePath) {
  try {
    return JSON.parse(await fs.readFile(filePath, "utf8"));
  } catch {
    return undefined;
  }
}

async function runCloudflareDeploymentBehaviorChecks() {
  const edgeRouterArgs = [
    "run",
    "test:unit",
    "--",
    "--run",
    edgeRouterBehaviorTestCommandPath,
    "--reporter=dot"
  ];
  const edgeRouterRun = await runChildCommand("npm", edgeRouterArgs);
  const edgeRouterSummary = extractVitestDotSummary(edgeRouterRun.stdout);
  const edgeRouterValid =
    edgeRouterRun.exitCode === 0 &&
    edgeRouterSummary.testFilesPassed === 1 &&
    edgeRouterSummary.testFilesTotal === 1 &&
    edgeRouterSummary.testsPassed === 6 &&
    edgeRouterSummary.testsTotal === 6;
  const smokeRun = await runChildCommand("npm", ["run", "smoke:cloudflare-edge-preview"]);
  const smokeCliReport = parseLastJsonObject(smokeRun.stdout);
  const smokeArtifact = await readJsonReport(edgePreviewSmokeReportPath);
  const smokeSummary = smokeArtifact?.summary ?? smokeCliReport?.summary;
  const smokeValid =
    smokeRun.exitCode === 0 &&
    smokeArtifact?.ok === true &&
    smokeSummary?.passed === 5 &&
    smokeSummary?.failed === 0 &&
    smokeSummary?.total === 5;
  const apiWorkerSmokeRun = await runChildCommand("npm", [
    "run",
    "smoke:cloudflare-api-worker-preview"
  ]);
  const apiWorkerSmokeCliReport = parseLastJsonObject(apiWorkerSmokeRun.stdout);
  const apiWorkerSmokeArtifact = await readJsonReport(apiWorkerPreviewSmokeReportPath);
  const apiWorkerSmokeSummary =
    apiWorkerSmokeArtifact?.summary ?? apiWorkerSmokeCliReport?.summary;
  const apiWorkerSmokeValid =
    apiWorkerSmokeRun.exitCode === 0 &&
    apiWorkerSmokeArtifact?.ok === true &&
    apiWorkerSmokeArtifact?.runtime === "cloudflare-api-worker" &&
    apiWorkerSmokeSummary?.passed === 5 &&
    apiWorkerSmokeSummary?.failed === 0 &&
    apiWorkerSmokeSummary?.total === 5;
  const apiWorkerHttpHarnessSmokeRun = await runChildCommand("npm", [
    "run",
    "smoke:cloudflare-api-worker-http-harness"
  ]);
  const apiWorkerHttpHarnessSmokeCliReport = parseLastJsonObject(
    apiWorkerHttpHarnessSmokeRun.stdout
  );
  const apiWorkerHttpHarnessSmokeArtifact = await readJsonReport(
    apiWorkerHttpHarnessSmokeReportPath
  );
  const apiWorkerHttpHarnessSmokeSummary =
    apiWorkerHttpHarnessSmokeArtifact?.summary ?? apiWorkerHttpHarnessSmokeCliReport?.summary;
  const apiWorkerHttpHarnessSmokeValid =
    apiWorkerHttpHarnessSmokeRun.exitCode === 0 &&
    apiWorkerHttpHarnessSmokeArtifact?.ok === true &&
    apiWorkerHttpHarnessSmokeArtifact?.runtime === "cloudflare-api-worker-http-harness" &&
    apiWorkerHttpHarnessSmokeSummary?.passed === 5 &&
    apiWorkerHttpHarnessSmokeSummary?.failed === 0 &&
    apiWorkerHttpHarnessSmokeSummary?.total === 5;
  const behaviorReport = {
    apiWorkerHttpHarnessSmoke: {
      command: apiWorkerHttpHarnessSmokeRun.command,
      exitCode: apiWorkerHttpHarnessSmokeRun.exitCode,
      reportPath: apiWorkerHttpHarnessSmokeReportPath,
      runtime: apiWorkerHttpHarnessSmokeArtifact?.runtime,
      scriptPath: apiWorkerHttpHarnessSmokePath,
      stderr: truncateOutput(apiWorkerHttpHarnessSmokeRun.stderr),
      stdout: truncateOutput(apiWorkerHttpHarnessSmokeRun.stdout),
      summary: apiWorkerHttpHarnessSmokeSummary,
      valid: apiWorkerHttpHarnessSmokeValid
    },
    apiWorkerPreviewSmoke: {
      command: apiWorkerSmokeRun.command,
      exitCode: apiWorkerSmokeRun.exitCode,
      reportPath: apiWorkerPreviewSmokeReportPath,
      runtime: apiWorkerSmokeArtifact?.runtime,
      scriptPath: apiWorkerPreviewSmokePath,
      stderr: truncateOutput(apiWorkerSmokeRun.stderr),
      stdout: truncateOutput(apiWorkerSmokeRun.stdout),
      summary: apiWorkerSmokeSummary,
      valid: apiWorkerSmokeValid
    },
    edgePreviewSmoke: {
      command: smokeRun.command,
      exitCode: smokeRun.exitCode,
      reportPath: edgePreviewSmokeReportPath,
      scriptPath: edgePreviewSmokePath,
      stderr: truncateOutput(smokeRun.stderr),
      stdout: truncateOutput(smokeRun.stdout),
      summary: smokeSummary,
      valid: smokeValid
    },
    edgeRouter: {
      command: edgeRouterRun.command,
      exitCode: edgeRouterRun.exitCode,
      stderr: truncateOutput(edgeRouterRun.stderr),
      stdout: truncateOutput(edgeRouterRun.stdout),
      summary: edgeRouterSummary,
      testCommandPath: edgeRouterBehaviorTestCommandPath,
      valid: edgeRouterValid
    },
    generatedAt: new Date().toISOString(),
    reportPath: behaviorReportPath,
    schema: "digentra-cloudflare-deployment-runtime-behavior-v1",
    valid: edgeRouterValid && smokeValid && apiWorkerSmokeValid && apiWorkerHttpHarnessSmokeValid
  };

  await fs.writeFile(behaviorReportPath, `${JSON.stringify(behaviorReport, null, 2)}\n`, "utf8");

  return behaviorReport;
}

function checkCloudflareDeploymentBehavior(behaviorReport) {
  if (!behaviorReport?.valid) {
    return failed("cloudflare-deployment-behavior", {
      apiWorkerHttpHarnessSmoke: behaviorReport?.apiWorkerHttpHarnessSmoke,
      apiWorkerPreviewSmoke: behaviorReport?.apiWorkerPreviewSmoke,
      edgePreviewSmoke: behaviorReport?.edgePreviewSmoke,
      edgeRouter: behaviorReport?.edgeRouter,
      reportPath: behaviorReport?.reportPath
    });
  }

  return passed("cloudflare-deployment-behavior", {
    apiWorkerHttpHarnessSmoke: {
      command: behaviorReport.apiWorkerHttpHarnessSmoke.command,
      reportPath: behaviorReport.apiWorkerHttpHarnessSmoke.reportPath,
      runtime: behaviorReport.apiWorkerHttpHarnessSmoke.runtime,
      summary: behaviorReport.apiWorkerHttpHarnessSmoke.summary
    },
    apiWorkerPreviewSmoke: {
      command: behaviorReport.apiWorkerPreviewSmoke.command,
      reportPath: behaviorReport.apiWorkerPreviewSmoke.reportPath,
      runtime: behaviorReport.apiWorkerPreviewSmoke.runtime,
      summary: behaviorReport.apiWorkerPreviewSmoke.summary
    },
    edgePreviewSmoke: {
      command: behaviorReport.edgePreviewSmoke.command,
      reportPath: behaviorReport.edgePreviewSmoke.reportPath,
      summary: behaviorReport.edgePreviewSmoke.summary
    },
    edgeRouter: {
      command: behaviorReport.edgeRouter.command,
      summary: behaviorReport.edgeRouter.summary,
      testCommandPath: behaviorReport.edgeRouter.testCommandPath
    },
    reportPath: behaviorReport.reportPath
  });
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const [
    wranglerConfigSource,
    edgeRouterSource,
    cloudflareSecurityPolicySource,
    deploymentDocSource,
    cloudflarePolicyDocSource,
    packageJsonSource,
    workflowSource,
    readinessSource
  ] = await Promise.all([
    fs.readFile(wranglerConfigPath, "utf8"),
    fs.readFile(edgeRouterPath, "utf8"),
    fs.readFile(cloudflareSecurityPolicyPath, "utf8"),
    fs.readFile(deploymentDocPath, "utf8"),
    fs.readFile(cloudflarePolicyDocPath, "utf8"),
    fs.readFile(packageJsonPath, "utf8"),
    fs.readFile(workflowPath, "utf8"),
    fs.readFile(readinessPath, "utf8")
  ]);
  const wranglerConfig = JSON.parse(stripJsonComments(wranglerConfigSource));
  const cloudflareSecurityPolicy = JSON.parse(cloudflareSecurityPolicySource);
  const packageJson = JSON.parse(packageJsonSource);
  const behaviorReport = await runCloudflareDeploymentBehaviorChecks();
  const checks = [
    checkCloudflareSecurityPolicy(cloudflareSecurityPolicy),
    checkProductionHostnameGuard(),
    checkWranglerConfig(wranglerConfig, cloudflareSecurityPolicy),
    checkEdgeRouterSource(edgeRouterSource),
    checkCloudflarePolicyDoc(cloudflarePolicyDocSource),
    checkCloudflareDeploymentBehavior(behaviorReport),
    checkDocsAndAutomation(packageJson, workflowSource, deploymentDocSource, readinessSource),
    (() => {
      const validation = validateCloudflareProtectedDeploymentWorkflow(workflowSource);
      return validation.valid
        ? passed("cloudflare-protected-deployment-workflow", {
            workflow: ".github/workflows/enterprise-readiness.yml"
          })
        : failed("cloudflare-protected-deployment-workflow", {
            missing: validation.missing
          });
    })()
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
    behaviorReport,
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
