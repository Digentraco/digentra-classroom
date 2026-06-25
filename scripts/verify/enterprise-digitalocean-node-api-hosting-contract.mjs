import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { parseDocument } from "yaml";

const rootDir = process.cwd();
const appSpecPath = path.join(rootDir, ".do", "app.yaml");
const workflowPath = path.join(rootDir, ".github", "workflows", "enterprise-readiness.yml");
const packagePath = path.join(rootDir, "package.json");
const reportPath = path.join(rootDir, "work", "digitalocean-node-api-hosting-report.json");

const requiredPackageScript = "node scripts/verify/enterprise-digitalocean-node-api-hosting-contract.mjs";
const imagePlaceholders = [
  "DIGENTRA_API_GHCR_REGISTRY",
  "DIGENTRA_API_GHCR_REPOSITORY",
  "DIGENTRA_API_IMAGE_DIGEST",
  "GHCR_CREDENTIALS"
];
const requiredRuntimeEnvKeys = [
  "AI_DEFAULT_IMAGE_PROVIDER",
  "AI_DEFAULT_MEDIA_PROVIDER",
  "AI_DEFAULT_MODEL3D_PROVIDER",
  "AI_DEFAULT_MULTIMODAL_PROVIDER",
  "AI_DEFAULT_TEXT_PROVIDER",
  "AI_DEFAULT_VIDEO_PROVIDER",
  "AI_PROVIDER_CIRCUIT_FAILURE_THRESHOLD",
  "AI_PROVIDER_CIRCUIT_OPEN_MS",
  "AI_PROVIDER_CIRCUIT_WINDOW_MS",
  "AI_PROVIDER_BULKHEAD_MAX_CONCURRENT",
  "AI_PROVIDER_FAILOVER_ENABLED",
  "AI_PROVIDER_FAILOVER_MAX_ATTEMPTS",
  "AI_PROVIDER_ORDER",
  "AI_PROVIDER_RETRY_BACKOFF_MS",
  "AI_PROVIDER_RETRY_MAX_ATTEMPTS",
  "AI_PROVIDER_TIMEOUT_MS",
  "ALLOW_DEMO_GENERATION",
  "ALLOW_ROLE_OVERRIDE",
  "APP_ENV",
  "APP_NAME",
  "CLOUDFLARE_ENV",
  "CORS_ALLOWED_ORIGINS",
  "DATABASE_BACKUP_ENCRYPTION_KEY",
  "DATABASE_BACKUP_RETENTION_DAYS",
  "DATABASE_BACKUP_URL",
  "DATABASE_MIGRATION_URL",
  "DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES",
  "DATABASE_PITR_ENABLED",
  "DATABASE_PITR_RPO_MINUTES",
  "DATABASE_PITR_RTO_MINUTES",
  "DATABASE_PRODUCT_DATABASE_NAME",
  "DATABASE_RESTORE_DRILL_CADENCE_DAYS",
  "DATABASE_RESTORE_ADMIN_URL",
  "DATABASE_RESTORE_URL",
  "DATABASE_ROLE_DRILL_URL",
  "DATABASE_SSL",
  "DATABASE_SSL_CA_CERT",
  "DATABASE_SSL_REJECT_UNAUTHORIZED",
  "DATABASE_URL",
  "DATABASE_WAL_ARCHIVE_ENABLED",
  "DB_APPLICATION_NAME",
  "DB_BACKUP_ROLE",
  "DB_CONNECTION_TIMEOUT_MS",
  "DB_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS",
  "DB_IDLE_TIMEOUT_MS",
  "DB_LOCK_TIMEOUT_MS",
  "DB_MIGRATION_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS",
  "DB_MIGRATION_LOCK_TIMEOUT_MS",
  "DB_MIGRATION_ROLE",
  "DB_MIGRATION_STATEMENT_TIMEOUT_MS",
  "DB_OWNER_ROLE",
  "DB_POOL_MAX",
  "DB_RESTORE_ROLE",
  "DB_RUNTIME_ROLE",
  "DB_STATEMENT_TIMEOUT_MS",
  "DEPLOYMENT_TARGET",
  "DIGENTRA_LOAD_DOTENV",
  "ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET",
  "ENTERPRISE_AI_OUTBOX_WEBHOOK_URL",
  "ENTERPRISE_AI_WORKER_ENABLED",
  "ENTERPRISE_AI_WORKER_INTERVAL_MS",
  "ENTERPRISE_AI_WORKER_JOB_LIMIT",
  "ENTERPRISE_AI_WORKER_OUTBOX_LIMIT",
  "ENTERPRISE_AI_WORKER_POLL_PROVIDER_JOBS",
  "ENTERPRISE_AI_WORKER_POLL_STALE_SECONDS",
  "ENTERPRISE_AI_WORKER_STALE_PROCESSING_SECONDS",
  "ENTERPRISE_AI_WORKER_TENANTS",
  "ENTERPRISE_EVIDENCE_TENANT_ID",
  "ENTERPRISE_INTEGRATION_ALLOWED_HOSTS",
  "ENTERPRISE_METRICS_ACCESS_TOKEN",
  "ENTERPRISE_RUNTIME_TENANT_ID",
  "ENTERPRISE_SESSION_TOKEN_AUDIENCE",
  "ENTERPRISE_SESSION_TOKEN_SECRET",
  "ENTERPRISE_SSO_JWKS_JSON",
  "ENTERPRISE_SSO_JWT_ALLOWED_ALGORITHMS",
  "ENTERPRISE_SSO_JWT_AUDIENCE",
  "ENTERPRISE_SSO_JWT_ISSUER",
  "ENTERPRISE_SSO_JWT_PUBLIC_KEY",
  "ENTERPRISE_SSO_JWT_TENANT_CLAIM",
  "ENTERPRISE_STATE_BACKEND",
  "EXPO_PUBLIC_API_BASE_URL",
  "FAL_KEY",
  "GEMINI_API_KEY",
  "GEMINI_TEXT_MODEL",
  "GOOGLE_GENERATIVE_AI_API_KEY",
  "LAUNCH_SLA_MONITOR_TIMEOUT_MS",
  "NODE_ENV",
  "OPENAI_API_KEY",
  "OPENAI_IMAGE_MODEL",
  "OPENAI_MODEL",
  "PORT",
  "RATE_LIMIT_MAX",
  "RATE_LIMIT_STORE",
  "RATE_LIMIT_WINDOW_MS",
  "REQUIRE_CLOUDFLARE_WAF_RATE_LIMITS",
  "REQUIRE_DB_ROLE_DRILL",
  "REQUIRE_ENTERPRISE_SESSION",
  "REQUIRE_ENTERPRISE_SSO_JWT",
  "REQUIRE_ENTERPRISE_SSO_JWT_TENANT_CLAIM",
  "REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH",
  "REQUIRE_SIGNED_ENTERPRISE_SESSION",
  "REQUIRE_TENANT_HEADER"
];
const secretRuntimeEnvKeys = new Set([
  "DATABASE_BACKUP_ENCRYPTION_KEY",
  "DATABASE_BACKUP_URL",
  "DATABASE_MIGRATION_URL",
  "DATABASE_RESTORE_ADMIN_URL",
  "DATABASE_RESTORE_URL",
  "DATABASE_ROLE_DRILL_URL",
  "DATABASE_SSL_CA_CERT",
  "DATABASE_URL",
  "ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET",
  "ENTERPRISE_METRICS_ACCESS_TOKEN",
  "ENTERPRISE_SESSION_TOKEN_SECRET",
  "ENTERPRISE_SSO_JWKS_JSON",
  "ENTERPRISE_SSO_JWT_PUBLIC_KEY",
  "FAL_KEY",
  "GEMINI_API_KEY",
  "GOOGLE_GENERATIVE_AI_API_KEY",
  "OPENAI_API_KEY"
]);
const requiredWorkflowFragments = [
  "confirm_digitalocean_production",
  "production-database-release-evidence:",
  "- production-database-release-evidence",
  "digitalocean-node-api-production-deployment:",
  "environment: digitalocean-production",
  "packages: write",
  "docker/login-action@v3",
  "docker/build-push-action@v6.5.0",
  "file: Dockerfile.api",
  "target: production",
  "push: true",
  "tags: ghcr.io/${{ github.repository }}/api:${{ github.sha }}",
  "DIGENTRA_API_IMAGE_DIGEST: ${{ steps.push-api-image.outputs.digest }}",
  "GHCR_CREDENTIALS: \"${{ vars.GHCR_READ_USERNAME }}:${{ secrets.GHCR_READ_TOKEN }}\"",
  "ENTERPRISE_METRICS_ACCESS_TOKEN: ${{ secrets.ENTERPRISE_METRICS_ACCESS_TOKEN }}",
  "API_IMAGE_REF=\"ghcr.io/${{ github.repository }}/api@${{ steps.push-api-image.outputs.digest }}\"",
  "npm run scan:api:image",
  "npm run verify:enterprise-database-promotion-evidence",
  "npm run verify:enterprise-node-api-artifact",
  "npm run verify:enterprise-digitalocean-node-api-hosting",
  "digitalocean/app_action/deploy@v2",
  "app_spec_location: .do/app.yaml",
  "token: ${{ secrets.DIGITALOCEAN_ACCESS_TOKEN }}",
  "work/digitalocean-node-api-hosting-report.json"
];
const literalSecretPatterns = [
  /\bsk-(?:proj-)?[A-Za-z0-9_-]{24,}\b/u,
  /\bghp_[A-Za-z0-9]{36}\b/u,
  /\bgithub_pat_[A-Za-z0-9_]{22,}_[A-Za-z0-9_]{40,}\b/u,
  /\bAKIA[0-9A-Z]{16}\b/u,
  /-----BEGIN (?:RSA |EC |OPENSSH |)PRIVATE KEY-----/u,
  /\bpostgres(?:ql)?:\/\/[^:\s/@]+:[^@\s"')]+@[^\s"')]+/iu
];

function pushResult(results, name, description, passed, details = {}) {
  results.push({
    name,
    description,
    status: passed ? "passed" : "failed",
    ...details
  });
}

function sha256(value) {
  return `sha256:${createHash("sha256").update(value).digest("hex")}`;
}

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function placeholderName(value) {
  const match = typeof value === "string" ? value.trim().match(/^\$\{([A-Z0-9_]+)\}$/u) : null;
  return match?.[1];
}

function hasLiteralSecret(value) {
  return typeof value === "string" && literalSecretPatterns.some((pattern) => pattern.test(value));
}

function envMap(service) {
  const envs = Array.isArray(service?.envs) ? service.envs : [];
  return new Map(envs.map((env) => [env?.key, env]));
}

function collectPlaceholders(value, output = new Set()) {
  if (typeof value === "string") {
    for (const match of value.matchAll(/\$\{([A-Z0-9_]+)\}/gu)) {
      output.add(match[1]);
    }
    return output;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      collectPlaceholders(item, output);
    }
    return output;
  }

  if (isRecord(value)) {
    for (const item of Object.values(value)) {
      collectPlaceholders(item, output);
    }
  }

  return output;
}

function workflowSuppliesPlaceholder(workflow, placeholder) {
  return new RegExp(`(^|\\n)\\s{6,}${placeholder}:\\s`, "u").test(workflow);
}

async function main() {
  const results = [];
  const [packageJson, appSpecText, workflow] = await Promise.all([
    fs.readFile(packagePath, "utf8"),
    fs.readFile(appSpecPath, "utf8"),
    fs.readFile(workflowPath, "utf8")
  ]);
  const packageData = JSON.parse(packageJson);
  const parsedDocument = parseDocument(appSpecText, { prettyErrors: true });
  const parseErrors = parsedDocument.errors.map((error) => error.message);
  const appSpec = parseErrors.length === 0 ? parsedDocument.toJSON() : undefined;
  const service = Array.isArray(appSpec?.services)
    ? appSpec.services.find((candidate) => candidate?.name === "api")
    : undefined;
  const worker = Array.isArray(appSpec?.workers)
    ? appSpec.workers.find((candidate) => candidate?.name === "ai-worker")
    : undefined;
  const envs = envMap(service);
  const workerEnvs = envMap(worker);

  pushResult(
    results,
    "digitalocean-app-spec-parses",
    "DigitalOcean App Platform spec is valid YAML and can be inspected structurally",
    parseErrors.length === 0 && isRecord(appSpec),
    {
      appSpecPath: ".do/app.yaml",
      parseErrors
    }
  );

  pushResult(
    results,
    "digitalocean-hosting-package-surface",
    "Package scripts expose a deterministic DigitalOcean Node API hosting verifier",
    packageData.scripts?.["verify:enterprise-digitalocean-node-api-hosting"] === requiredPackageScript &&
      packageData.devDependencies?.yaml,
    {
      requiredPackageScript,
      yamlVersion: packageData.devDependencies?.yaml
    }
  );

  pushResult(
    results,
    "digitalocean-immutable-ghcr-image",
    "App Platform deploys the prebuilt GHCR image by digest with registry credentials, not a mutable tag or source rebuild",
    service?.image?.registry_type === "GHCR" &&
      service?.image?.registry === "${DIGENTRA_API_GHCR_REGISTRY}" &&
      service?.image?.repository === "${DIGENTRA_API_GHCR_REPOSITORY}" &&
      service?.image?.digest === "${DIGENTRA_API_IMAGE_DIGEST}" &&
      service?.image?.registry_credentials === "${GHCR_CREDENTIALS}" &&
      !("tag" in (service?.image ?? {})) &&
      imagePlaceholders.every((name) => collectPlaceholders(service?.image).has(name)),
    {
      image: service?.image
    }
  );

  pushResult(
    results,
    "digitalocean-runtime-shape",
    "App Platform service has production HTTP port, readiness, liveness, rolling termination, and multi-instance autoscaling controls",
    service?.http_port === 8787 &&
      service?.protocol === "HTTP" &&
      service?.instance_count >= 2 &&
      service?.autoscaling?.min_instance_count >= 2 &&
      service?.autoscaling?.max_instance_count >= service?.autoscaling?.min_instance_count &&
      service?.autoscaling?.metrics?.requests_per_second?.per_instance >= 1 &&
      service?.autoscaling?.metrics?.request_duration?.p95_milliseconds >= 1 &&
      service?.health_check?.http_path === "/ready" &&
      service?.health_check?.port === 8787 &&
      service?.liveness_health_check?.http_path === "/health" &&
      service?.liveness_health_check?.port === 8787 &&
      service?.termination?.drain_seconds >= 15 &&
      service?.termination?.grace_period_seconds >= 60,
    {
      autoscaling: service?.autoscaling,
      healthCheck: service?.health_check,
      livenessHealthCheck: service?.liveness_health_check,
      termination: service?.termination
    }
  );

  const alertRules = new Set([
    ...(Array.isArray(appSpec?.alerts) ? appSpec.alerts : []).map((alert) => alert?.rule),
    ...(Array.isArray(service?.alerts) ? service.alerts : []).map((alert) => alert?.rule),
    ...(Array.isArray(worker?.alerts) ? worker.alerts : []).map((alert) => alert?.rule)
  ]);
  const missingAlertRules = [
    "DEPLOYMENT_FAILED",
    "DOMAIN_FAILED",
    "AUTOSCALE_FAILED",
    "CPU_UTILIZATION",
    "MEM_UTILIZATION",
    "RESTART_COUNT",
    "REQUEST_DURATION_P95_MS"
  ].filter((rule) => !alertRules.has(rule));
  pushResult(
    results,
    "digitalocean-operational-alerts",
    "DigitalOcean app spec configures deployment, domain, autoscaling, saturation, restart, and p95 latency alerts",
    missingAlertRules.length === 0,
    {
      missingAlertRules
    }
  );

  const ingressRule = Array.isArray(appSpec?.ingress?.rules) ? appSpec.ingress.rules[0] : undefined;
  const cors = ingressRule?.cors;
  pushResult(
    results,
    "digitalocean-cloudflare-front-door-cors",
    "App Platform ingress keeps Cloudflare/API CORS explicit and credential-aware",
    ingressRule?.component?.name === "api" &&
      ingressRule?.component?.preserve_path_prefix === true &&
      ingressRule?.match?.path?.prefix === "/" &&
      Array.isArray(cors?.allow_origins) &&
      cors.allow_origins.length >= 2 &&
      cors.allow_origins.every((origin) => placeholderName(origin?.exact)) &&
      cors.allow_credentials === true &&
      !JSON.stringify(cors).includes("*"),
    {
      cors
    }
  );

  const missingRuntimeEnvKeys = requiredRuntimeEnvKeys.filter((key) => !envs.has(key));
  const duplicateEnvKeys = (Array.isArray(service?.envs) ? service.envs : [])
    .map((env) => env?.key)
    .filter((key, index, keys) => key && keys.indexOf(key) !== index);
  const invalidEnvEntries = (Array.isArray(service?.envs) ? service.envs : []).filter(
    (env) => env?.scope !== "RUN_TIME" || !["GENERAL", "SECRET"].includes(env?.type)
  );
  pushResult(
    results,
    "digitalocean-runtime-env-complete",
    "App Platform runtime env declares every production boot, database, auth, SSO, AI, and outbox key needed by the Node API",
    missingRuntimeEnvKeys.length === 0 && duplicateEnvKeys.length === 0 && invalidEnvEntries.length === 0,
    {
      duplicateEnvKeys,
      invalidEnvEntryCount: invalidEnvEntries.length,
      missingRuntimeEnvKeys
    }
  );

  const workerRequiredEnvKeys = [
    "AI_DEFAULT_IMAGE_PROVIDER",
    "AI_DEFAULT_MEDIA_PROVIDER",
    "AI_DEFAULT_MODEL3D_PROVIDER",
    "AI_DEFAULT_MULTIMODAL_PROVIDER",
    "AI_DEFAULT_TEXT_PROVIDER",
    "AI_DEFAULT_VIDEO_PROVIDER",
    "AI_PROVIDER_CIRCUIT_FAILURE_THRESHOLD",
    "AI_PROVIDER_CIRCUIT_OPEN_MS",
    "AI_PROVIDER_CIRCUIT_WINDOW_MS",
    "AI_PROVIDER_BULKHEAD_MAX_CONCURRENT",
    "AI_PROVIDER_FAILOVER_ENABLED",
    "AI_PROVIDER_FAILOVER_MAX_ATTEMPTS",
    "AI_PROVIDER_ORDER",
    "AI_PROVIDER_RETRY_BACKOFF_MS",
    "AI_PROVIDER_RETRY_MAX_ATTEMPTS",
    "AI_PROVIDER_TIMEOUT_MS",
    "APP_ENV",
    "DATABASE_PRODUCT_DATABASE_NAME",
    "DATABASE_SSL",
    "DATABASE_SSL_CA_CERT",
    "DATABASE_SSL_REJECT_UNAUTHORIZED",
    "DATABASE_URL",
    "DB_APPLICATION_NAME",
    "DB_CONNECTION_TIMEOUT_MS",
    "DB_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS",
    "DB_IDLE_TIMEOUT_MS",
    "DB_LOCK_TIMEOUT_MS",
    "DB_POOL_MAX",
    "DB_RUNTIME_ROLE",
    "DB_STATEMENT_TIMEOUT_MS",
    "DEPLOYMENT_TARGET",
    "DIGENTRA_LOAD_DOTENV",
    "ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET",
    "ENTERPRISE_AI_OUTBOX_WEBHOOK_URL",
    "ENTERPRISE_AI_WORKER_ENABLED",
    "ENTERPRISE_AI_WORKER_INTERVAL_MS",
    "ENTERPRISE_AI_WORKER_JOB_LIMIT",
    "ENTERPRISE_AI_WORKER_OUTBOX_LIMIT",
    "ENTERPRISE_AI_WORKER_POLL_PROVIDER_JOBS",
    "ENTERPRISE_AI_WORKER_POLL_STALE_SECONDS",
    "ENTERPRISE_AI_WORKER_STALE_PROCESSING_SECONDS",
    "ENTERPRISE_AI_WORKER_TENANTS",
    "ENTERPRISE_INTEGRATION_ALLOWED_HOSTS",
    "ENTERPRISE_RUNTIME_TENANT_ID",
    "ENTERPRISE_STATE_BACKEND",
    "FAL_KEY",
    "GEMINI_API_KEY",
    "GEMINI_TEXT_MODEL",
    "GOOGLE_GENERATIVE_AI_API_KEY",
    "NODE_ENV",
    "OPENAI_API_KEY",
    "OPENAI_IMAGE_MODEL",
    "OPENAI_MODEL"
  ];
  const workerMissingEnvKeys = workerRequiredEnvKeys.filter((key) => !workerEnvs.has(key));
  const workerSecretViolations = [
    "DATABASE_URL",
    "ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET",
    "FAL_KEY",
    "GEMINI_API_KEY",
    "GOOGLE_GENERATIVE_AI_API_KEY",
    "OPENAI_API_KEY"
  ]
    .map((key) => workerEnvs.get(key))
    .filter((env) => env?.type !== "SECRET" || env?.scope !== "RUN_TIME" || !placeholderName(env?.value));

  pushResult(
    results,
    "digitalocean-ai-worker-component",
    "App Platform deploys a separate production AI worker for provider polling and outbox dispatch with tenant-scoped runtime config",
    isRecord(worker) &&
      worker.run_command === "node dist/server/ai/enterpriseAiWorker.js" &&
      worker.instance_count >= 1 &&
      worker.image?.registry_type === "GHCR" &&
      worker.image?.registry === "${DIGENTRA_API_GHCR_REGISTRY}" &&
      worker.image?.repository === "${DIGENTRA_API_GHCR_REPOSITORY}" &&
      worker.image?.digest === "${DIGENTRA_API_IMAGE_DIGEST}" &&
      worker.image?.registry_credentials === "${GHCR_CREDENTIALS}" &&
      workerEnvs.get("APP_ENV")?.value === "production" &&
      workerEnvs.get("NODE_ENV")?.value === "production" &&
      workerEnvs.get("ENTERPRISE_STATE_BACKEND")?.value === "postgres" &&
      workerEnvs.get("ENTERPRISE_AI_WORKER_ENABLED")?.value === "true" &&
      workerEnvs.get("ENTERPRISE_AI_WORKER_TENANTS")?.value === "${ENTERPRISE_AI_WORKER_TENANTS}" &&
      workerMissingEnvKeys.length === 0 &&
      workerSecretViolations.length === 0,
    {
      worker: {
        image: worker?.image,
        instanceCount: worker?.instance_count,
        instanceSizeSlug: worker?.instance_size_slug,
        name: worker?.name,
        runCommand: worker?.run_command
      },
      workerMissingEnvKeys,
      workerSecretViolations: workerSecretViolations.map((env) => env?.key)
    }
  );

  const secretTypeViolations = [...secretRuntimeEnvKeys]
    .map((key) => envs.get(key))
    .filter((env) => env?.type !== "SECRET" || env?.scope !== "RUN_TIME" || !placeholderName(env?.value));
  const literalSecretViolations = [
    service?.image?.registry_credentials,
    ...(Array.isArray(service?.envs) ? service.envs.map((env) => env?.value) : [])
  ].filter((value) => hasLiteralSecret(value));
  pushResult(
    results,
    "digitalocean-secret-manager-boundary",
    "Secret-bearing App Platform variables are encrypted SECRET envs substituted at deploy time and no literal secret patterns are committed",
    secretTypeViolations.length === 0 && literalSecretViolations.length === 0,
    {
      literalSecretViolationCount: literalSecretViolations.length,
      secretTypeViolations: secretTypeViolations.map((env) => env?.key)
    }
  );

  const fixedEnvExpectations = new Map([
    ["AI_DEFAULT_IMAGE_PROVIDER", "openai"],
    ["AI_DEFAULT_MEDIA_PROVIDER", "fal"],
    ["AI_DEFAULT_MODEL3D_PROVIDER", "fal"],
    ["AI_DEFAULT_MULTIMODAL_PROVIDER", "fal"],
    ["AI_DEFAULT_VIDEO_PROVIDER", "fal"],
    ["AI_PROVIDER_BULKHEAD_MAX_CONCURRENT", "20"],
    ["AI_DEFAULT_TEXT_PROVIDER", "google"],
    ["AI_PROVIDER_RETRY_BACKOFF_MS", "250"],
    ["AI_PROVIDER_RETRY_MAX_ATTEMPTS", "2"],
    ["ALLOW_DEMO_GENERATION", "false"],
    ["ALLOW_ROLE_OVERRIDE", "false"],
    ["APP_ENV", "production"],
    ["CLOUDFLARE_ENV", "production"],
    ["DATABASE_PRODUCT_DATABASE_NAME", "digentra_classroom"],
    ["DATABASE_SSL", "true"],
    ["DATABASE_SSL_REJECT_UNAUTHORIZED", "true"],
    ["DEPLOYMENT_TARGET", "cloudflare-production"],
    ["DIGENTRA_LOAD_DOTENV", "false"],
    ["ENTERPRISE_AI_WORKER_ENABLED", "true"],
    ["ENTERPRISE_AI_WORKER_POLL_PROVIDER_JOBS", "true"],
    ["ENTERPRISE_SESSION_TOKEN_AUDIENCE", "digentra-classroom-api"],
    ["ENTERPRISE_STATE_BACKEND", "postgres"],
    ["GEMINI_TEXT_MODEL", "gemini-3.5-flash"],
    ["NODE_ENV", "production"],
    ["OPENAI_IMAGE_MODEL", "gpt-image-2"],
    ["PORT", "8787"],
    ["RATE_LIMIT_STORE", "postgres"],
    ["REQUIRE_CLOUDFLARE_WAF_RATE_LIMITS", "true"],
    ["REQUIRE_ENTERPRISE_SESSION", "true"],
    ["REQUIRE_ENTERPRISE_SSO_JWT", "true"],
    ["REQUIRE_ENTERPRISE_SSO_JWT_TENANT_CLAIM", "true"],
    ["REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH", "true"],
    ["REQUIRE_SIGNED_ENTERPRISE_SESSION", "true"]
  ]);
  const fixedEnvViolations = [...fixedEnvExpectations.entries()].filter(
    ([key, expected]) => envs.get(key)?.value !== expected
  );
  pushResult(
    results,
    "digitalocean-production-fail-closed-env",
    "DigitalOcean runtime pins production PostgreSQL, signed-session, SSO, Gemini/OpenAI/Fal, Cloudflare front-door, and no-demo settings",
    fixedEnvViolations.length === 0,
    {
      fixedEnvViolations
    }
  );

  const placeholders = [...collectPlaceholders(appSpec)].sort();
  const missingWorkflowPlaceholders = placeholders.filter(
    (placeholder) => !workflowSuppliesPlaceholder(workflow, placeholder)
  );
  const missingWorkflowFragments = requiredWorkflowFragments.filter(
    (fragment) => !workflow.includes(fragment)
  );
  pushResult(
    results,
    "digitalocean-ci-deploy-path",
    "Enterprise readiness workflow builds and pushes the API image, scans the pushed digest, validates hosting, then deploys through DigitalOcean App Platform action",
    missingWorkflowFragments.length === 0 && missingWorkflowPlaceholders.length === 0,
    {
      missingWorkflowFragments,
      missingWorkflowPlaceholders,
      placeholders
    }
  );

  const report = {
    ok: results.every((result) => result.status === "passed"),
    appSpec: {
      path: ".do/app.yaml",
      sha256: sha256(appSpecText)
    },
    generatedAt: new Date().toISOString(),
    results,
    schema: "digentra-digitalocean-node-api-hosting-report-v1",
    workflow: {
      path: ".github/workflows/enterprise-readiness.yml",
      sha256: sha256(workflow)
    }
  };

  await fs.mkdir(path.dirname(reportPath), { recursive: true });
  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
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
