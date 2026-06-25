import fs from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { parse as parseYaml } from "yaml";

const rootDir = process.cwd();
const localExamplePath = path.join(rootDir, ".env.example");
const productionExamplePath = path.join(rootDir, ".env.production.example");
const reportPath = path.join(rootDir, "work", "enterprise-production-config-contract-report.json");
const runtimeConfigPath = path.join(rootDir, "server", "config", "runtimeConfig.ts");
const runtimeConfigTestPath = path.join(rootDir, "server", "config", "runtimeConfig.test.ts");
const productionRuntimePath = path.join(rootDir, "server", "config", "productionRuntime.ts");
const loadLocalEnvPath = path.join(rootDir, "server", "config", "loadLocalEnv.ts");
const loadLocalEnvTestPath = path.join(rootDir, "server", "config", "loadLocalEnv.test.ts");
const apiEntrypointPath = path.join(rootDir, "server", "api", "generate-resource.ts");
const enterpriseRuntimeReadinessPath = path.join(
  rootDir,
  "server",
  "api",
  "enterpriseRuntimeReadiness.ts"
);
const enterpriseRuntimeReadinessTestPath = path.join(
  rootDir,
  "server",
  "api",
  "enterpriseRuntimeReadiness.test.ts"
);
const enterpriseSmokeUtilsPath = path.join(
  rootDir,
  "scripts",
  "smoke",
  "enterprise-smoke-utils.mjs"
);
const appConfigPath = path.join(rootDir, "src", "config", "appConfig.ts");
const appConfigTestPath = path.join(rootDir, "src", "config", "appConfig.test.ts");
const enterpriseApiRuntimePath = path.join(
  rootDir,
  "src",
  "features",
  "enterprise",
  "enterpriseApiRuntime.ts"
);
const enterpriseApiRuntimeTestPath = path.join(
  rootDir,
  "src",
  "features",
  "enterprise",
  "enterpriseApiRuntime.test.ts"
);
const enterpriseReadinessWorkflowPath = path.join(
  rootDir,
  ".github",
  "workflows",
  "enterprise-readiness.yml"
);
const runtimeBackendPath = path.join(
  rootDir,
  "server",
  "enterprise",
  "enterpriseRuntimeBackend.ts"
);
const stateStorePath = path.join(
  rootDir,
  "server",
  "enterprise",
  "enterpriseStateStore.ts"
);
const stateStoreTestPath = path.join(
  rootDir,
  "server",
  "enterprise",
  "enterpriseStateStore.test.ts"
);
const authorizationPath = path.join(rootDir, "server", "enterprise", "authorization.ts");
const authorizationTestPath = path.join(rootDir, "server", "enterprise", "authorization.test.ts");
const rateLimitMiddlewarePath = path.join(rootDir, "server", "middleware", "rateLimit.ts");
const rateLimitMiddlewareTestPath = path.join(rootDir, "server", "middleware", "rateLimit.test.ts");
const checkCurrentEnv = process.argv.includes("--current-env");
const productionConfigBehaviorTestFiles = [
  "src/config/appConfig.test.ts",
  "src/features/enterprise/enterpriseApiRuntime.test.ts",
  "server/config/loadLocalEnv.test.ts",
  "server/config/productionRuntime.test.ts",
  "server/config/runtimeConfig.test.ts",
  "server/api/enterpriseRuntimeReadiness.test.ts",
  "server/middleware/rateLimit.test.ts",
  "server/enterprise/enterpriseStateStore.test.ts",
  "server/enterprise/enterpriseSessionTokens.test.ts",
  "server/enterprise/authorization.test.ts"
];

const requiredDocumentedKeys = [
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
  "LAUNCH_SLA_MONITOR_TIMEOUT_MS",
  "ALLOW_DEMO_GENERATION",
  "ALLOW_ROLE_OVERRIDE",
  "APP_ENV",
  "CLOUDFLARE_ENV",
  "CLOUDFLARE_LIVE_EDGE_EVIDENCE_PATH",
  "CORS_ALLOWED_ORIGINS",
  "CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE_PATH",
  "DATABASE_BACKUP_ENCRYPTION_KEY",
  "DATABASE_BACKUP_RETENTION_DAYS",
  "DATABASE_BACKUP_URL",
  "DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES",
  "DATABASE_PITR_ENABLED",
  "DATABASE_PRODUCT_DATABASE_NAME",
  "DATABASE_PITR_RPO_MINUTES",
  "DATABASE_PITR_RTO_MINUTES",
  "DATABASE_RESTORE_ADMIN_URL",
  "DATABASE_RESTORE_URL",
  "DATABASE_RESTORE_DRILL_CADENCE_DAYS",
  "DATABASE_ROLE_DRILL_URL",
  "DATABASE_SSL",
  "DATABASE_SSL_CA_CERT",
  "DATABASE_SSL_REJECT_UNAUTHORIZED",
  "DATABASE_MIGRATION_URL",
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
  "DB_MIGRATION_STATEMENT_TIMEOUT_MS",
  "DB_MIGRATION_ROLE",
  "DB_OWNER_ROLE",
  "DB_POOL_MAX",
  "DB_RUNTIME_ROLE",
  "DB_RESTORE_ROLE",
  "DB_STATEMENT_TIMEOUT_MS",
  "DEPLOYMENT_TARGET",
  "ENTERPRISE_STATE_BACKEND",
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
  "ENTERPRISE_SSO_JWT_ALLOWED_ALGORITHMS",
  "ENTERPRISE_SSO_JWT_AUDIENCE",
  "ENTERPRISE_SSO_JWT_ISSUER",
  "ENTERPRISE_SSO_JWT_PUBLIC_KEY",
  "ENTERPRISE_SSO_JWT_TENANT_CLAIM",
  "ENTERPRISE_SSO_JWKS_JSON",
  "ENTERPRISE_LIVE_RESPONSE_REDACTION_EVIDENCE_PATH",
  "ENTERPRISE_OBSERVABILITY_EVIDENCE_PATH",
  "ENTERPRISE_RUNTIME_E2E_EVIDENCE_PATH",
  "ENTERPRISE_DB_CREDENTIAL_ISOLATION_EVIDENCE_PATH",
  "ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE_PATH",
  "ENTERPRISE_SSO_LIVE_EVIDENCE_JWT",
  "ENTERPRISE_SSO_LIVE_EVIDENCE_TENANT_ID",
  "ENTERPRISE_SIGNED_ARTIFACT_EVIDENCE_PATH",
  "EXPO_PUBLIC_API_BASE_URL",
  "EXPO_PUBLIC_APP_NAME",
  "EXPO_PUBLIC_ENTERPRISE_ACTOR_ID",
  "EXPO_PUBLIC_ENTERPRISE_SESSION_ID",
  "EXPO_PUBLIC_ENTERPRISE_TENANT_ID",
  "FAL_KEY",
  "GEMINI_API_KEY",
  "GEMINI_TEXT_MODEL",
  "NODE_ENV",
  "OPENAI_API_KEY",
  "OPENAI_IMAGE_MODEL",
  "OPENAI_MODEL",
  "PORT",
  "RATE_LIMIT_MAX",
  "RATE_LIMIT_STORE",
  "RATE_LIMIT_WINDOW_MS",
  "REQUIRE_CLOUDFLARE_WAF_RATE_LIMITS",
  "REQUIRE_CLOUDFLARE_LIVE_EDGE_EVIDENCE",
  "REQUIRE_CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE",
  "REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH",
  "REQUIRE_ENTERPRISE_SESSION",
  "REQUIRE_ENTERPRISE_SSO_JWT",
  "REQUIRE_ENTERPRISE_SSO_JWT_TENANT_CLAIM",
  "REQUIRE_ENTERPRISE_LIVE_RESPONSE_REDACTION_EVIDENCE",
  "REQUIRE_ENTERPRISE_OBSERVABILITY_EVIDENCE",
  "REQUIRE_ENTERPRISE_RUNTIME_E2E_EVIDENCE",
  "REQUIRE_ENTERPRISE_DB_CREDENTIAL_ISOLATION_EVIDENCE",
  "REQUIRE_ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE",
  "REQUIRE_ENTERPRISE_SSO_LIVE_EVIDENCE",
  "REQUIRE_ENTERPRISE_SIGNED_ARTIFACTS",
  "REQUIRE_DB_ROLE_DRILL",
  "REQUIRE_SIGNED_ENTERPRISE_SESSION",
  "REQUIRE_TENANT_HEADER"
];

const productionRequiredKeys = [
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
  "LAUNCH_SLA_MONITOR_TIMEOUT_MS",
  "APP_ENV",
  "CLOUDFLARE_ENV",
  "CLOUDFLARE_LIVE_EDGE_EVIDENCE_PATH",
  "CORS_ALLOWED_ORIGINS",
  "CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE_PATH",
  "DATABASE_BACKUP_ENCRYPTION_KEY",
  "DATABASE_BACKUP_RETENTION_DAYS",
  "DATABASE_BACKUP_URL",
  "DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES",
  "DATABASE_PITR_ENABLED",
  "DATABASE_PRODUCT_DATABASE_NAME",
  "DATABASE_PITR_RPO_MINUTES",
  "DATABASE_PITR_RTO_MINUTES",
  "DATABASE_RESTORE_ADMIN_URL",
  "DATABASE_RESTORE_URL",
  "DATABASE_RESTORE_DRILL_CADENCE_DAYS",
  "DATABASE_ROLE_DRILL_URL",
  "DATABASE_SSL",
  "DATABASE_SSL_CA_CERT",
  "DATABASE_SSL_REJECT_UNAUTHORIZED",
  "DATABASE_MIGRATION_URL",
  "DATABASE_URL",
  "DATABASE_WAL_ARCHIVE_ENABLED",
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
  "DB_RUNTIME_ROLE",
  "DB_RESTORE_ROLE",
  "DB_STATEMENT_TIMEOUT_MS",
  "DEPLOYMENT_TARGET",
  "ENTERPRISE_STATE_BACKEND",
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
  "ENTERPRISE_METRICS_ACCESS_TOKEN",
  "ENTERPRISE_RUNTIME_TENANT_ID",
  "ENTERPRISE_SESSION_TOKEN_AUDIENCE",
  "ENTERPRISE_SESSION_TOKEN_SECRET",
  "ENTERPRISE_SSO_JWT_ALLOWED_ALGORITHMS",
  "ENTERPRISE_SSO_JWT_AUDIENCE",
  "ENTERPRISE_SSO_JWT_ISSUER",
  "ENTERPRISE_SSO_JWT_PUBLIC_KEY",
  "ENTERPRISE_SSO_JWT_TENANT_CLAIM",
  "ENTERPRISE_LIVE_RESPONSE_REDACTION_EVIDENCE_PATH",
  "ENTERPRISE_OBSERVABILITY_EVIDENCE_PATH",
  "ENTERPRISE_RUNTIME_E2E_EVIDENCE_PATH",
  "ENTERPRISE_DB_CREDENTIAL_ISOLATION_EVIDENCE_PATH",
  "ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE_PATH",
  "ENTERPRISE_SSO_LIVE_EVIDENCE_JWT",
  "ENTERPRISE_SSO_LIVE_EVIDENCE_TENANT_ID",
  "ENTERPRISE_SIGNED_ARTIFACT_EVIDENCE_PATH",
  "EXPO_PUBLIC_API_BASE_URL",
  "FAL_KEY",
  "GEMINI_API_KEY",
  "GEMINI_TEXT_MODEL",
  "NODE_ENV",
  "OPENAI_API_KEY",
  "OPENAI_IMAGE_MODEL",
  "OPENAI_MODEL",
  "RATE_LIMIT_STORE",
  "REQUIRE_CLOUDFLARE_WAF_RATE_LIMITS",
  "REQUIRE_CLOUDFLARE_LIVE_EDGE_EVIDENCE",
  "REQUIRE_CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE",
  "REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH",
  "REQUIRE_ENTERPRISE_SESSION",
  "REQUIRE_ENTERPRISE_SSO_JWT",
  "REQUIRE_ENTERPRISE_SSO_JWT_TENANT_CLAIM",
  "REQUIRE_ENTERPRISE_LIVE_RESPONSE_REDACTION_EVIDENCE",
  "REQUIRE_ENTERPRISE_OBSERVABILITY_EVIDENCE",
  "REQUIRE_ENTERPRISE_RUNTIME_E2E_EVIDENCE",
  "REQUIRE_ENTERPRISE_DB_CREDENTIAL_ISOLATION_EVIDENCE",
  "REQUIRE_ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE",
  "REQUIRE_ENTERPRISE_SSO_LIVE_EVIDENCE",
  "REQUIRE_ENTERPRISE_SIGNED_ARTIFACTS",
  "REQUIRE_DB_ROLE_DRILL",
  "REQUIRE_SIGNED_ENTERPRISE_SESSION",
  "REQUIRE_TENANT_HEADER"
];

const secretKeys = new Set([
  "DATABASE_BACKUP_ENCRYPTION_KEY",
  "DATABASE_BACKUP_URL",
  "DATABASE_RESTORE_URL",
  "DATABASE_RESTORE_ADMIN_URL",
  "DATABASE_ROLE_DRILL_URL",
  "DATABASE_MIGRATION_URL",
  "DATABASE_URL",
  "ENTERPRISE_SESSION_TOKEN_SECRET",
  "ENTERPRISE_METRICS_ACCESS_TOKEN",
  "ENTERPRISE_SSO_LIVE_EVIDENCE_JWT",
  "ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET",
  "FAL_KEY",
  "GEMINI_API_KEY",
  "OPENAI_API_KEY"
]);
const demoPublicIdentifiers = new Map([
  ["EXPO_PUBLIC_ENTERPRISE_ACTOR_ID", "user_001"],
  ["EXPO_PUBLIC_ENTERPRISE_TENANT_ID", "tenant_northview"]
]);

function stripQuotes(value) {
  const trimmed = value.trim();

  if (
    (trimmed.startsWith("\"") && trimmed.endsWith("\"")) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }

  return trimmed;
}

function parseDotEnv(contents) {
  const env = {};

  for (const rawLine of contents.split(/\r?\n/)) {
    const line = rawLine.trim();

    if (!line || line.startsWith("#")) {
      continue;
    }

    const separator = line.indexOf("=");

    if (separator === -1) {
      continue;
    }

    const key = line.slice(0, separator).trim();
    const value = stripQuotes(line.slice(separator + 1));

    if (key) {
      env[key] = value;
    }
  }

  return env;
}

function boolIsEnabled(value) {
  return ["1", "true", "yes", "require", "required"].includes(value.trim().toLowerCase());
}

function boolIsDisabled(value) {
  return ["0", "false", "no", "disable", "disabled"].includes(value.trim().toLowerCase());
}

function isPlaceholder(value) {
  return /^<[^>]+>$/.test(value.trim());
}

function isLocalHostname(hostname) {
  return ["127.0.0.1", "::1", "localhost", "[::1]"].includes(hostname);
}

function isHttpsUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && !isLocalHostname(parsed.hostname);
  } catch {
    return false;
  }
}

function isPostgresUrl(value) {
  try {
    const parsed = new URL(value);
    return ["postgres:", "postgresql:"].includes(parsed.protocol) && !isLocalHostname(parsed.hostname);
  } catch {
    return false;
  }
}

function normalizeHostname(value) {
  return value.trim().toLowerCase().replace(/^\[/, "").replace(/\]$/, "").replace(/\.$/, "");
}

function isIpLiteral(value) {
  const normalized = normalizeHostname(value);

  return /^\d{1,3}(?:\.\d{1,3}){3}$/.test(normalized) || normalized.includes(":");
}

function isValidDnsHostname(value) {
  const hostname = normalizeHostname(value);

  if (!hostname || isLocalHostname(hostname) || isIpLiteral(hostname)) {
    return false;
  }

  return hostname
    .split(".")
    .every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label));
}

function parseOutboundHostPattern(value) {
  const raw = value.trim().toLowerCase();

  if (!raw || raw.includes("://") || raw.includes("/") || raw.includes("@")) {
    return undefined;
  }

  const portSeparator = raw.lastIndexOf(":");
  const hasPort =
    portSeparator > -1 &&
    raw.indexOf(":") === portSeparator &&
    /^\d{1,5}$/.test(raw.slice(portSeparator + 1));
  const port = hasPort ? raw.slice(portSeparator + 1) : undefined;
  const hostPattern = hasPort ? raw.slice(0, portSeparator) : raw;
  const wildcard = hostPattern.startsWith("*.");
  const hostname = normalizeHostname(wildcard ? hostPattern.slice(2) : hostPattern);

  if (!hostname || hostname.includes("*") || !isValidDnsHostname(hostname)) {
    return undefined;
  }

  if (port) {
    const numericPort = Number(port);

    if (!Number.isInteger(numericPort) || numericPort < 1 || numericPort > 65535) {
      return undefined;
    }
  }

  return { hostname, port, wildcard };
}

function urlHostname(value) {
  try {
    return normalizeHostname(new URL(value).hostname);
  } catch {
    return "";
  }
}

function outboundPatternMatchesHostname(patternValue, hostnameValue) {
  const pattern = parseOutboundHostPattern(patternValue);
  const hostname = normalizeHostname(hostnameValue);

  if (!pattern) {
    return false;
  }

  return pattern.wildcard
    ? hostname.endsWith(`.${pattern.hostname}`) && hostname !== pattern.hostname
    : hostname === pattern.hostname;
}

function postgresUrlUsername(value) {
  try {
    const parsed = new URL(value);
    return parsed.username ? decodeURIComponent(parsed.username) : "";
  } catch {
    return "";
  }
}

function postgresUrlDatabaseName(value) {
  try {
    const parsed = new URL(value);
    return parsed.pathname.replace(/^\/+/, "");
  } catch {
    return "";
  }
}

function isDatabaseRoleName(value) {
  return /^[a-z_][a-z0-9_]{2,62}$/.test(value.trim());
}

function isSafePostgresDatabaseName(value) {
  return /^[A-Za-z_][A-Za-z0-9_-]{0,62}$/.test(value.trim());
}

function isTenantExternalKey(value) {
  return /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{1,127}$/.test(value.trim());
}

function isProductAudience(value) {
  return /^[A-Za-z0-9][A-Za-z0-9_.:-]{2,120}$/.test(value.trim());
}

function splitList(value) {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function isPositiveInteger(value) {
  const parsed = Number(value);

  return Number.isInteger(parsed) && parsed > 0;
}

function isWorkJsonPath(value) {
  const normalized = value.trim().replaceAll("\\", "/");

  return (
    normalized.startsWith("work/") &&
    normalized.endsWith(".json") &&
    !normalized.includes("..") &&
    !path.isAbsolute(normalized)
  );
}

function isStrongSessionSecret(value, options) {
  const trimmed = value.trim();

  if (options.allowPlaceholders && isPlaceholder(trimmed)) {
    return true;
  }

  return trimmed.length >= 32 && !/(change[-_ ]?me|example|placeholder|secret)$/i.test(trimmed);
}

function isJwtPublicKeyConfigured(env, options) {
  const publicKey = env.ENTERPRISE_SSO_JWT_PUBLIC_KEY?.trim() ?? "";
  const jwksJson = env.ENTERPRISE_SSO_JWKS_JSON?.trim() ?? "";

  if (options.allowPlaceholders && isPlaceholder(publicKey)) {
    return true;
  }

  if (/-----BEGIN PUBLIC KEY-----[\s\S]+-----END PUBLIC KEY-----/.test(publicKey)) {
    return true;
  }

  if (!jwksJson) {
    return false;
  }

  if (options.allowPlaceholders && isPlaceholder(jwksJson)) {
    return true;
  }

  try {
    const parsed = JSON.parse(jwksJson);
    const keys = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.keys) ? parsed.keys : [];

    return keys.some((key) => key && typeof key === "object" && key.kty === "RSA");
  } catch {
    return false;
  }
}

function isSsoLiveEvidenceJwt(value, options) {
  const trimmed = value.trim();

  if (options.allowPlaceholders && isPlaceholder(trimmed)) {
    return true;
  }

  return (
    trimmed.length > 0 &&
    trimmed.length <= 16_384 &&
    !/[\r\n]/.test(trimmed) &&
    trimmed.split(".").length === 3 &&
    !isPlaceholder(trimmed)
  );
}

function isSsoJwtTenantClaim(value) {
  return /^[A-Za-z0-9_.:-]{1,120}$/.test(value.trim());
}

function positiveIntegerValue(value) {
  const parsed = Number(value);

  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
}

function pushResult(results, name, title, passed, details = {}) {
  results.push({
    details,
    name,
    status: passed ? "passed" : "failed",
    title
  });
}

function outputTail(output, maxLines = 80) {
  return output
    .trim()
    .split(/\r?\n/u)
    .slice(-maxLines)
    .join("\n");
}

function runVitestBehaviorTests(testFiles) {
  const command = process.platform === "win32" ? "npm.cmd" : "npm";
  const args = ["exec", "--", "vitest", "run", ...testFiles, "--reporter=dot"];
  const startedAt = Date.now();
  const result = spawnSync(command, args, {
    cwd: rootDir,
    encoding: "utf8",
    env: {
      ...process.env,
      CI: "true"
    },
    maxBuffer: 1024 * 1024 * 10
  });
  const output = [result.stdout, result.stderr].filter(Boolean).join("\n");

  return {
    command: [command, ...args].join(" "),
    durationMs: Date.now() - startedAt,
    error: result.error?.message,
    exitCode: result.status,
    outputTail: outputTail(output),
    signal: result.signal,
    testFiles
  };
}

function nonEmpty(env, key) {
  return Boolean(env[key]?.trim());
}

function validateDocumentedKeys(results, env, sourceName) {
  const missing = requiredDocumentedKeys.filter((key) => !(key in env));

  pushResult(
    results,
    `${sourceName}-documented-env-keys`,
    `${sourceName} documents enterprise environment keys`,
    missing.length === 0,
    {
      missing
    }
  );
}

function validateLocalExample(results, env) {
  pushResult(
    results,
    "local-example-safe-backend",
    "Local example defaults to file-backed state",
    env.ENTERPRISE_STATE_BACKEND === "file",
    {
      key: "ENTERPRISE_STATE_BACKEND"
    }
  );
  pushResult(
    results,
    "local-example-no-role-override",
    "Local example does not enable role override by default",
    env.ALLOW_ROLE_OVERRIDE === "false",
    {
      key: "ALLOW_ROLE_OVERRIDE"
    }
  );
  pushResult(
    results,
    "local-example-ssl-rejects-unauthorized",
    "Local example keeps database certificate verification documented",
    env.DATABASE_SSL_REJECT_UNAUTHORIZED === "true",
    {
      key: "DATABASE_SSL_REJECT_UNAUTHORIZED"
    }
  );
  pushResult(
    results,
    "local-example-signed-artifacts-disabled",
    "Local example does not require production signed artifact evidence",
    env.REQUIRE_ENTERPRISE_SIGNED_ARTIFACTS === "false" &&
      !env.ENTERPRISE_SIGNED_ARTIFACT_EVIDENCE_PATH?.trim(),
    {
      keys: [
        "REQUIRE_ENTERPRISE_SIGNED_ARTIFACTS",
        "ENTERPRISE_SIGNED_ARTIFACT_EVIDENCE_PATH"
      ]
    }
  );
  pushResult(
    results,
    "local-example-cloudflare-protected-deployment-disabled",
    "Local example does not require protected Cloudflare production deployment evidence",
    env.REQUIRE_CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE === "false" &&
      !env.CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE_PATH?.trim(),
    {
      keys: [
        "REQUIRE_CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE",
        "CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE_PATH"
      ]
    }
  );
}

function validateNoPublicSecrets(results, env, sourceName) {
  const publicSecrets = Object.entries(env)
    .filter(([key, value]) => key.startsWith("EXPO_PUBLIC_") && value.trim())
    .filter(([key]) => /(KEY|SECRET|TOKEN|PASSWORD)/i.test(key))
    .map(([key]) => key);

  pushResult(
    results,
    `${sourceName}-no-public-secrets`,
    `${sourceName} keeps secrets out of EXPO_PUBLIC variables`,
    publicSecrets.length === 0,
    {
      publicSecrets
    }
  );
}

function validateProductionPolicy(results, env, options) {
  const missing = productionRequiredKeys.filter((key) => !nonEmpty(env, key));

  pushResult(
    results,
    `${options.sourceName}-required-production-env`,
    `${options.sourceName} provides required production keys`,
    missing.length === 0,
    {
      missing
    }
  );

  pushResult(
    results,
    `${options.sourceName}-node-env`,
    `${options.sourceName} uses production Node mode`,
    env.NODE_ENV === "production",
    {
      key: "NODE_ENV"
    }
  );
  pushResult(
    results,
    `${options.sourceName}-app-env`,
    `${options.sourceName} uses production app environment`,
    env.APP_ENV === "production",
    {
      key: "APP_ENV"
    }
  );
  pushResult(
    results,
    `${options.sourceName}-cloudflare-target`,
    `${options.sourceName} targets Cloudflare deployment`,
    ["cloudflare", "cloudflare-production"].includes(env.DEPLOYMENT_TARGET ?? "") &&
      env.CLOUDFLARE_ENV === "production",
    {
      keys: ["DEPLOYMENT_TARGET", "CLOUDFLARE_ENV"]
    }
  );
  pushResult(
    results,
    `${options.sourceName}-cloudflare-waf-rate-limit-required`,
    `${options.sourceName} requires Cloudflare WAF and edge rate-limit controls`,
    env.REQUIRE_CLOUDFLARE_WAF_RATE_LIMITS === "true",
    {
      key: "REQUIRE_CLOUDFLARE_WAF_RATE_LIMITS"
    }
  );
  pushResult(
    results,
    `${options.sourceName}-cloudflare-protected-deployment-evidence-required`,
    `${options.sourceName} requires protected Cloudflare deployment evidence before production promotion`,
    boolIsEnabled(env.REQUIRE_CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE ?? "") &&
      isWorkJsonPath(env.CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE_PATH ?? ""),
    {
      keys: [
        "REQUIRE_CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE",
        "CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE_PATH"
      ]
    }
  );
  pushResult(
    results,
    `${options.sourceName}-cloudflare-live-edge-evidence-required`,
    `${options.sourceName} requires Cloudflare live edge evidence at work/cloudflare-live-edge-evidence.json before production sign-off`,
    boolIsEnabled(env.REQUIRE_CLOUDFLARE_LIVE_EDGE_EVIDENCE ?? "") &&
      isWorkJsonPath(env.CLOUDFLARE_LIVE_EDGE_EVIDENCE_PATH ?? ""),
    {
      keys: ["REQUIRE_CLOUDFLARE_LIVE_EDGE_EVIDENCE", "CLOUDFLARE_LIVE_EDGE_EVIDENCE_PATH"]
    }
  );
  pushResult(
    results,
    `${options.sourceName}-postgres-authority`,
    `${options.sourceName} uses PostgreSQL as enterprise authority`,
    env.ENTERPRISE_STATE_BACKEND === "postgres",
    {
      key: "ENTERPRISE_STATE_BACKEND"
    }
  );
  pushResult(
    results,
    `${options.sourceName}-database-url`,
    `${options.sourceName} uses a production PostgreSQL URL`,
    options.allowPlaceholders
      ? isPlaceholder(env.DATABASE_URL ?? "")
      : isPostgresUrl(env.DATABASE_URL ?? ""),
    {
      key: "DATABASE_URL",
      placeholderAllowed: options.allowPlaceholders
    }
  );
  pushResult(
    results,
    `${options.sourceName}-database-migration-url`,
    `${options.sourceName} uses a production PostgreSQL migration URL`,
    options.allowPlaceholders
      ? isPlaceholder(env.DATABASE_MIGRATION_URL ?? "")
      : isPostgresUrl(env.DATABASE_MIGRATION_URL ?? ""),
    {
      key: "DATABASE_MIGRATION_URL",
      placeholderAllowed: options.allowPlaceholders
    }
  );
  pushResult(
    results,
    `${options.sourceName}-database-backup-url`,
    `${options.sourceName} uses a production PostgreSQL backup URL`,
    options.allowPlaceholders
      ? isPlaceholder(env.DATABASE_BACKUP_URL ?? "")
      : isPostgresUrl(env.DATABASE_BACKUP_URL ?? ""),
    {
      key: "DATABASE_BACKUP_URL",
      placeholderAllowed: options.allowPlaceholders
    }
  );
  pushResult(
    results,
    `${options.sourceName}-database-restore-url`,
    `${options.sourceName} uses a production PostgreSQL restore URL`,
    options.allowPlaceholders
      ? isPlaceholder(env.DATABASE_RESTORE_URL ?? "")
      : isPostgresUrl(env.DATABASE_RESTORE_URL ?? ""),
    {
      key: "DATABASE_RESTORE_URL",
      placeholderAllowed: options.allowPlaceholders
    }
  );
  pushResult(
    results,
    `${options.sourceName}-database-restore-admin-url`,
    `${options.sourceName} uses a controlled PostgreSQL restore admin URL`,
    options.allowPlaceholders
      ? isPlaceholder(env.DATABASE_RESTORE_ADMIN_URL ?? "")
      : isPostgresUrl(env.DATABASE_RESTORE_ADMIN_URL ?? ""),
    {
      key: "DATABASE_RESTORE_ADMIN_URL",
      placeholderAllowed: options.allowPlaceholders
    }
  );
  pushResult(
    results,
    `${options.sourceName}-database-role-drill-url`,
    `${options.sourceName} uses a production PostgreSQL role-drill URL`,
    options.allowPlaceholders
      ? isPlaceholder(env.DATABASE_ROLE_DRILL_URL ?? "")
      : isPostgresUrl(env.DATABASE_ROLE_DRILL_URL ?? ""),
    {
      key: "DATABASE_ROLE_DRILL_URL",
      placeholderAllowed: options.allowPlaceholders
    }
  );

  const productDatabaseName = env.DATABASE_PRODUCT_DATABASE_NAME?.trim() ?? "";
  const productDatabaseUrlChecks = [
    ["DATABASE_URL", env.DATABASE_URL ?? ""],
    ["DATABASE_MIGRATION_URL", env.DATABASE_MIGRATION_URL ?? ""],
    ["DATABASE_BACKUP_URL", env.DATABASE_BACKUP_URL ?? ""],
    ["DATABASE_ROLE_DRILL_URL", env.DATABASE_ROLE_DRILL_URL ?? ""]
  ];
  const productDatabaseMismatches = productDatabaseUrlChecks
    .filter(([, value]) => !(options.allowPlaceholders && isPlaceholder(value)))
    .flatMap(([key, value]) => {
      const actualDatabaseName = postgresUrlDatabaseName(value);
      return actualDatabaseName === productDatabaseName
        ? []
        : [{ actualDatabaseName, expectedDatabaseName: productDatabaseName, key }];
    });

  pushResult(
    results,
    `${options.sourceName}-classroom-product-database-boundary`,
    `${options.sourceName} keeps Digentra Classroom on its own logical PostgreSQL database`,
    isSafePostgresDatabaseName(productDatabaseName) && productDatabaseMismatches.length === 0,
    {
      keys: [
        "DATABASE_PRODUCT_DATABASE_NAME",
        "DATABASE_URL",
        "DATABASE_MIGRATION_URL",
        "DATABASE_BACKUP_URL",
        "DATABASE_ROLE_DRILL_URL"
      ],
      productDatabaseMismatches
    }
  );
  pushResult(
    results,
    `${options.sourceName}-database-ssl`,
    `${options.sourceName} requires TLS database connections`,
    boolIsEnabled(env.DATABASE_SSL ?? "") && boolIsEnabled(env.DATABASE_SSL_REJECT_UNAUTHORIZED ?? ""),
    {
      keys: ["DATABASE_SSL", "DATABASE_SSL_CA_CERT", "DATABASE_SSL_REJECT_UNAUTHORIZED"]
    }
  );

  const recoveryPolicy = {
    backupRetentionDays: positiveIntegerValue(env.DATABASE_BACKUP_RETENTION_DAYS ?? ""),
    operationsEvidenceMaxAgeMinutes: positiveIntegerValue(
      env.DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES ?? ""
    ),
    restoreDrillCadenceDays: positiveIntegerValue(env.DATABASE_RESTORE_DRILL_CADENCE_DAYS ?? ""),
    rpoMinutes: positiveIntegerValue(env.DATABASE_PITR_RPO_MINUTES ?? ""),
    rtoMinutes: positiveIntegerValue(env.DATABASE_PITR_RTO_MINUTES ?? "")
  };
  const invalidRecoveryPolicy = [
    boolIsEnabled(env.DATABASE_PITR_ENABLED ?? "") ? undefined : "DATABASE_PITR_ENABLED",
    boolIsEnabled(env.DATABASE_WAL_ARCHIVE_ENABLED ?? "")
      ? undefined
      : "DATABASE_WAL_ARCHIVE_ENABLED",
    recoveryPolicy.rpoMinutes && recoveryPolicy.rpoMinutes <= 15
      ? undefined
      : "DATABASE_PITR_RPO_MINUTES",
    recoveryPolicy.rtoMinutes && recoveryPolicy.rtoMinutes <= 30
      ? undefined
      : "DATABASE_PITR_RTO_MINUTES",
    recoveryPolicy.backupRetentionDays && recoveryPolicy.backupRetentionDays >= 30
      ? undefined
      : "DATABASE_BACKUP_RETENTION_DAYS",
    recoveryPolicy.operationsEvidenceMaxAgeMinutes &&
    recoveryPolicy.operationsEvidenceMaxAgeMinutes <= 120
      ? undefined
      : "DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES",
    recoveryPolicy.restoreDrillCadenceDays && recoveryPolicy.restoreDrillCadenceDays <= 30
      ? undefined
      : "DATABASE_RESTORE_DRILL_CADENCE_DAYS"
  ].filter(Boolean);

  pushResult(
    results,
    `${options.sourceName}-database-recovery-policy`,
    `${options.sourceName} requires managed PITR, WAL archival, restore objectives, and backup retention`,
    invalidRecoveryPolicy.length === 0,
    {
      invalidRecoveryPolicy,
      keys: [
        "DATABASE_PITR_ENABLED",
        "DATABASE_WAL_ARCHIVE_ENABLED",
        "DATABASE_PITR_RPO_MINUTES",
        "DATABASE_PITR_RTO_MINUTES",
        "DATABASE_BACKUP_RETENTION_DAYS",
        "DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES",
        "DATABASE_RESTORE_DRILL_CADENCE_DAYS"
      ],
      policy: recoveryPolicy
    }
  );

  const databaseTimeoutPolicy = {
    connectionTimeoutMs: positiveIntegerValue(env.DB_CONNECTION_TIMEOUT_MS ?? ""),
    idleInTransactionSessionTimeoutMs: positiveIntegerValue(
      env.DB_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS ?? ""
    ),
    idleTimeoutMs: positiveIntegerValue(env.DB_IDLE_TIMEOUT_MS ?? ""),
    lockTimeoutMs: positiveIntegerValue(env.DB_LOCK_TIMEOUT_MS ?? ""),
    migrationIdleInTransactionSessionTimeoutMs: positiveIntegerValue(
      env.DB_MIGRATION_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS ?? ""
    ),
    migrationLockTimeoutMs: positiveIntegerValue(env.DB_MIGRATION_LOCK_TIMEOUT_MS ?? ""),
    migrationStatementTimeoutMs: positiveIntegerValue(env.DB_MIGRATION_STATEMENT_TIMEOUT_MS ?? ""),
    poolMax: positiveIntegerValue(env.DB_POOL_MAX ?? ""),
    statementTimeoutMs: positiveIntegerValue(env.DB_STATEMENT_TIMEOUT_MS ?? "")
  };
  const invalidDatabaseTimeoutPolicy = [
    databaseTimeoutPolicy.connectionTimeoutMs && databaseTimeoutPolicy.connectionTimeoutMs <= 10_000
      ? undefined
      : "DB_CONNECTION_TIMEOUT_MS",
    databaseTimeoutPolicy.idleTimeoutMs && databaseTimeoutPolicy.idleTimeoutMs <= 60_000
      ? undefined
      : "DB_IDLE_TIMEOUT_MS",
    databaseTimeoutPolicy.statementTimeoutMs && databaseTimeoutPolicy.statementTimeoutMs <= 30_000
      ? undefined
      : "DB_STATEMENT_TIMEOUT_MS",
    databaseTimeoutPolicy.lockTimeoutMs && databaseTimeoutPolicy.lockTimeoutMs <= 10_000
      ? undefined
      : "DB_LOCK_TIMEOUT_MS",
    databaseTimeoutPolicy.idleInTransactionSessionTimeoutMs &&
    databaseTimeoutPolicy.idleInTransactionSessionTimeoutMs <= 120_000
      ? undefined
      : "DB_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS",
    databaseTimeoutPolicy.migrationStatementTimeoutMs &&
    databaseTimeoutPolicy.migrationStatementTimeoutMs <= 600_000
      ? undefined
      : "DB_MIGRATION_STATEMENT_TIMEOUT_MS",
    databaseTimeoutPolicy.migrationLockTimeoutMs &&
    databaseTimeoutPolicy.migrationLockTimeoutMs <= 10_000
      ? undefined
      : "DB_MIGRATION_LOCK_TIMEOUT_MS",
    databaseTimeoutPolicy.migrationIdleInTransactionSessionTimeoutMs &&
    databaseTimeoutPolicy.migrationIdleInTransactionSessionTimeoutMs <= 120_000
      ? undefined
      : "DB_MIGRATION_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS",
    databaseTimeoutPolicy.poolMax && databaseTimeoutPolicy.poolMax <= 50
      ? undefined
      : "DB_POOL_MAX"
  ].filter(Boolean);

  pushResult(
    results,
    `${options.sourceName}-database-timeout-policy`,
    `${options.sourceName} bounds runtime and migration database connection, lock, statement, and transaction timeouts`,
    invalidDatabaseTimeoutPolicy.length === 0,
    {
      invalidDatabaseTimeoutPolicy,
      keys: [
        "DB_CONNECTION_TIMEOUT_MS",
        "DB_IDLE_TIMEOUT_MS",
        "DB_STATEMENT_TIMEOUT_MS",
        "DB_LOCK_TIMEOUT_MS",
        "DB_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS",
        "DB_MIGRATION_STATEMENT_TIMEOUT_MS",
        "DB_MIGRATION_LOCK_TIMEOUT_MS",
        "DB_MIGRATION_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS",
        "DB_POOL_MAX"
      ],
      policy: databaseTimeoutPolicy
    }
  );

  const roleKeys = [
    "DB_RUNTIME_ROLE",
    "DB_MIGRATION_ROLE",
    "DB_OWNER_ROLE",
    "DB_BACKUP_ROLE",
    "DB_RESTORE_ROLE"
  ];
  const roleValues = Object.fromEntries(roleKeys.map((key) => [key, env[key]?.trim() ?? ""]));
  const invalidRoleNames = roleKeys.filter((key) => !isDatabaseRoleName(roleValues[key]));
  const uniqueRoles = new Set(roleKeys.map((key) => roleValues[key]));
  const databaseUrlUsername = postgresUrlUsername(env.DATABASE_URL ?? "");
  const migrationUrlUsername = postgresUrlUsername(env.DATABASE_MIGRATION_URL ?? "");
  const backupUrlUsername = postgresUrlUsername(env.DATABASE_BACKUP_URL ?? "");
  const restoreUrlUsername = postgresUrlUsername(env.DATABASE_RESTORE_URL ?? "");
  const restoreAdminUrlUsername = postgresUrlUsername(env.DATABASE_RESTORE_ADMIN_URL ?? "");
  const roleDrillUrlUsername = postgresUrlUsername(env.DATABASE_ROLE_DRILL_URL ?? "");
  const runtimeUrlMatches =
    options.allowPlaceholders && isPlaceholder(env.DATABASE_URL ?? "")
      ? true
      : databaseUrlUsername === roleValues.DB_RUNTIME_ROLE;
  const migrationUrlMatches =
    options.allowPlaceholders && isPlaceholder(env.DATABASE_MIGRATION_URL ?? "")
      ? true
      : migrationUrlUsername === roleValues.DB_MIGRATION_ROLE;
  const backupUrlMatches =
    options.allowPlaceholders && isPlaceholder(env.DATABASE_BACKUP_URL ?? "")
      ? true
      : backupUrlUsername === roleValues.DB_BACKUP_ROLE;
  const restoreUrlMatches =
    options.allowPlaceholders && isPlaceholder(env.DATABASE_RESTORE_URL ?? "")
      ? true
      : restoreUrlUsername === roleValues.DB_RESTORE_ROLE;
  const restoreAdminUrlIsPrivileged =
    options.allowPlaceholders && isPlaceholder(env.DATABASE_RESTORE_ADMIN_URL ?? "")
      ? true
      : Boolean(restoreAdminUrlUsername) &&
        !Object.values(roleValues).includes(restoreAdminUrlUsername) &&
        restoreAdminUrlUsername !== roleDrillUrlUsername;
  const roleDrillUrlIsPrivileged =
    options.allowPlaceholders && isPlaceholder(env.DATABASE_ROLE_DRILL_URL ?? "")
      ? true
      : Boolean(roleDrillUrlUsername) &&
        !Object.values(roleValues).includes(roleDrillUrlUsername) &&
        roleDrillUrlUsername !== restoreAdminUrlUsername;

  pushResult(
    results,
    `${options.sourceName}-database-role-names`,
    `${options.sourceName} documents valid PostgreSQL role names`,
    invalidRoleNames.length === 0,
    {
      invalidRoleNames,
      keys: roleKeys
    }
  );
  pushResult(
    results,
    `${options.sourceName}-database-role-separation`,
    `${options.sourceName} separates runtime, migration, owner, backup, and restore database roles`,
    uniqueRoles.size === roleKeys.length,
    {
      roles: roleKeys
    }
  );
  pushResult(
    results,
    `${options.sourceName}-database-runtime-role-url`,
    `${options.sourceName} binds DATABASE_URL to the non-owner runtime database role`,
    runtimeUrlMatches,
    {
      databaseUrlUsername,
      keys: ["DATABASE_URL", "DB_RUNTIME_ROLE"],
      placeholderAllowed: options.allowPlaceholders
    }
  );
  pushResult(
    results,
    `${options.sourceName}-database-migration-role-url`,
    `${options.sourceName} binds DATABASE_MIGRATION_URL to the migration database role`,
    migrationUrlMatches,
    {
      keys: ["DATABASE_MIGRATION_URL", "DB_MIGRATION_ROLE"],
      migrationUrlUsername,
      placeholderAllowed: options.allowPlaceholders
    }
  );
  pushResult(
    results,
    `${options.sourceName}-database-backup-role-url`,
    `${options.sourceName} binds DATABASE_BACKUP_URL to the backup database role`,
    backupUrlMatches,
    {
      backupUrlUsername,
      keys: ["DATABASE_BACKUP_URL", "DB_BACKUP_ROLE"],
      placeholderAllowed: options.allowPlaceholders
    }
  );
  pushResult(
    results,
    `${options.sourceName}-database-restore-role-url`,
    `${options.sourceName} binds DATABASE_RESTORE_URL to the restore database role`,
    restoreUrlMatches,
    {
      keys: ["DATABASE_RESTORE_URL", "DB_RESTORE_ROLE"],
      placeholderAllowed: options.allowPlaceholders,
      restoreUrlUsername
    }
  );
  pushResult(
    results,
    `${options.sourceName}-database-restore-admin-boundary`,
    `${options.sourceName} binds DATABASE_RESTORE_ADMIN_URL to a controlled role separate from managed and role-drill credentials`,
    restoreAdminUrlIsPrivileged,
    {
      keys: ["DATABASE_RESTORE_ADMIN_URL", "DATABASE_ROLE_DRILL_URL", "DB_RESTORE_ROLE"],
      placeholderAllowed: options.allowPlaceholders,
      restoreAdminUrlUsername
    }
  );
  pushResult(
    results,
    `${options.sourceName}-database-role-drill-admin-boundary`,
    `${options.sourceName} binds DATABASE_ROLE_DRILL_URL to a separate verification-capable database role`,
    roleDrillUrlIsPrivileged,
    {
      keys: ["DATABASE_ROLE_DRILL_URL", "DATABASE_RESTORE_ADMIN_URL"],
      placeholderAllowed: options.allowPlaceholders,
      roleDrillUrlUsername
    }
  );
  pushResult(
    results,
    `${options.sourceName}-cors-allowlist`,
    `${options.sourceName} uses explicit HTTPS CORS origins`,
    splitList(env.CORS_ALLOWED_ORIGINS ?? "").length > 0 &&
      splitList(env.CORS_ALLOWED_ORIGINS ?? "").every((origin) => origin !== "*" && isHttpsUrl(origin)),
    {
      key: "CORS_ALLOWED_ORIGINS"
    }
  );
  pushResult(
    results,
    `${options.sourceName}-frontend-api-origin`,
    `${options.sourceName} points web and mobile clients at HTTPS API origin`,
    isHttpsUrl(env.EXPO_PUBLIC_API_BASE_URL ?? ""),
    {
      key: "EXPO_PUBLIC_API_BASE_URL"
    }
  );
  pushResult(
    results,
    `${options.sourceName}-server-runtime-tenant`,
    `${options.sourceName} uses a server-side tenant authority for PostgreSQL read models`,
    options.allowPlaceholders
      ? isPlaceholder(env.ENTERPRISE_RUNTIME_TENANT_ID ?? "")
      : isTenantExternalKey(env.ENTERPRISE_RUNTIME_TENANT_ID ?? ""),
    {
      key: "ENTERPRISE_RUNTIME_TENANT_ID",
      placeholderAllowed: options.allowPlaceholders
    }
  );
  pushResult(
    results,
    `${options.sourceName}-server-evidence-tenant`,
    `${options.sourceName} uses a server-side tenant authority for database operations evidence and pruning`,
    options.allowPlaceholders
      ? isPlaceholder(env.ENTERPRISE_EVIDENCE_TENANT_ID ?? "")
      : isTenantExternalKey(env.ENTERPRISE_EVIDENCE_TENANT_ID ?? ""),
    {
      key: "ENTERPRISE_EVIDENCE_TENANT_ID",
      placeholderAllowed: options.allowPlaceholders
    }
  );
  pushResult(
    results,
    `${options.sourceName}-demo-disabled`,
    `${options.sourceName} disables demo and role override paths`,
    boolIsDisabled(env.ALLOW_DEMO_GENERATION ?? "") && boolIsDisabled(env.ALLOW_ROLE_OVERRIDE ?? ""),
    {
      keys: ["ALLOW_DEMO_GENERATION", "ALLOW_ROLE_OVERRIDE"]
    }
  );
  pushResult(
    results,
    `${options.sourceName}-tenant-session-guards`,
    `${options.sourceName} requires tenant, signed session, product audience, and PostgreSQL session authority`,
    boolIsEnabled(env.REQUIRE_TENANT_HEADER ?? "") &&
      boolIsEnabled(env.REQUIRE_ENTERPRISE_SESSION ?? "") &&
      boolIsEnabled(env.REQUIRE_SIGNED_ENTERPRISE_SESSION ?? "") &&
      boolIsEnabled(env.REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH ?? "") &&
      isProductAudience(env.ENTERPRISE_SESSION_TOKEN_AUDIENCE ?? "") &&
      isStrongSessionSecret(env.ENTERPRISE_SESSION_TOKEN_SECRET ?? "", options),
    {
      keys: [
        "REQUIRE_TENANT_HEADER",
        "REQUIRE_ENTERPRISE_SESSION",
        "REQUIRE_SIGNED_ENTERPRISE_SESSION",
        "REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH",
        "ENTERPRISE_SESSION_TOKEN_AUDIENCE",
        "ENTERPRISE_SESSION_TOKEN_SECRET"
      ],
      placeholderAllowed: options.allowPlaceholders
    }
  );

  pushResult(
    results,
    `${options.sourceName}-metrics-access-token`,
    `${options.sourceName} protects production metrics with a strong server-side bearer token`,
    isStrongSessionSecret(env.ENTERPRISE_METRICS_ACCESS_TOKEN ?? "", options),
    {
      key: "ENTERPRISE_METRICS_ACCESS_TOKEN",
      placeholderAllowed: options.allowPlaceholders
    }
  );

  const ssoJwtAlgorithms = splitList(env.ENTERPRISE_SSO_JWT_ALLOWED_ALGORITHMS ?? "");
  const allowedSsoJwtAlgorithms = new Set(["RS256", "RS384", "RS512", "PS256", "PS384", "PS512"]);
  const invalidSsoJwtAlgorithms = ssoJwtAlgorithms.filter(
    (algorithm) => !allowedSsoJwtAlgorithms.has(algorithm)
  );

  pushResult(
    results,
    `${options.sourceName}-sso-jwt-authority`,
    `${options.sourceName} requires verified SSO JWT authority before SSO sessions`,
    boolIsEnabled(env.REQUIRE_ENTERPRISE_SSO_JWT ?? "") &&
      boolIsEnabled(env.REQUIRE_ENTERPRISE_SSO_JWT_TENANT_CLAIM ?? "") &&
      isHttpsUrl(env.ENTERPRISE_SSO_JWT_ISSUER ?? "") &&
      nonEmpty(env, "ENTERPRISE_SSO_JWT_AUDIENCE") &&
      (options.allowPlaceholders || !isPlaceholder(env.ENTERPRISE_SSO_JWT_AUDIENCE ?? "")) &&
      ssoJwtAlgorithms.length > 0 &&
      invalidSsoJwtAlgorithms.length === 0 &&
      isJwtPublicKeyConfigured(env, options) &&
      isSsoJwtTenantClaim(env.ENTERPRISE_SSO_JWT_TENANT_CLAIM ?? ""),
    {
      invalidSsoJwtAlgorithms,
      keys: [
        "REQUIRE_ENTERPRISE_SSO_JWT",
        "REQUIRE_ENTERPRISE_SSO_JWT_TENANT_CLAIM",
        "ENTERPRISE_SSO_JWT_ISSUER",
        "ENTERPRISE_SSO_JWT_AUDIENCE",
        "ENTERPRISE_SSO_JWT_ALLOWED_ALGORITHMS",
        "ENTERPRISE_SSO_JWT_PUBLIC_KEY",
        "ENTERPRISE_SSO_JWKS_JSON",
        "ENTERPRISE_SSO_JWT_TENANT_CLAIM"
      ],
      placeholderAllowed: options.allowPlaceholders
    }
  );
  pushResult(
    results,
    `${options.sourceName}-sso-live-evidence-required`,
    `${options.sourceName} requires live IdP/JWKS token evidence before SSO cutover`,
    boolIsEnabled(env.REQUIRE_ENTERPRISE_SSO_LIVE_EVIDENCE ?? "") &&
      (options.allowPlaceholders
        ? isPlaceholder(env.ENTERPRISE_SSO_LIVE_EVIDENCE_TENANT_ID ?? "")
        : isTenantExternalKey(env.ENTERPRISE_SSO_LIVE_EVIDENCE_TENANT_ID ?? "")) &&
      isSsoLiveEvidenceJwt(env.ENTERPRISE_SSO_LIVE_EVIDENCE_JWT ?? "", options),
    {
      keys: [
        "REQUIRE_ENTERPRISE_SSO_LIVE_EVIDENCE",
        "ENTERPRISE_SSO_LIVE_EVIDENCE_TENANT_ID",
        "ENTERPRISE_SSO_LIVE_EVIDENCE_JWT"
      ],
      placeholderAllowed: options.allowPlaceholders
    }
  );
  pushResult(
    results,
    `${options.sourceName}-session-authority-live-evidence-required`,
    `${options.sourceName} requires PostgreSQL session authority live evidence at work/enterprise-session-authority-live-evidence.json before production auth cutover`,
    boolIsEnabled(env.REQUIRE_ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE ?? "") &&
      isWorkJsonPath(env.ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE_PATH ?? ""),
    {
      keys: [
        "REQUIRE_ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE",
        "ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE_PATH"
      ]
    }
  );
  pushResult(
    results,
    `${options.sourceName}-database-credential-isolation-evidence-required`,
    `${options.sourceName} requires PostgreSQL database credential isolation evidence at work/enterprise-database-credential-isolation-evidence.json before production database credential cutover`,
    boolIsEnabled(env.REQUIRE_ENTERPRISE_DB_CREDENTIAL_ISOLATION_EVIDENCE ?? "") &&
      isWorkJsonPath(env.ENTERPRISE_DB_CREDENTIAL_ISOLATION_EVIDENCE_PATH ?? ""),
    {
      keys: [
        "REQUIRE_ENTERPRISE_DB_CREDENTIAL_ISOLATION_EVIDENCE",
        "ENTERPRISE_DB_CREDENTIAL_ISOLATION_EVIDENCE_PATH"
      ]
    }
  );
  pushResult(
    results,
    `${options.sourceName}-live-response-redaction-evidence-required`,
    `${options.sourceName} requires live response redaction evidence at work/enterprise-live-response-redaction-evidence.json before production response review sign-off`,
    boolIsEnabled(env.REQUIRE_ENTERPRISE_LIVE_RESPONSE_REDACTION_EVIDENCE ?? "") &&
      isWorkJsonPath(env.ENTERPRISE_LIVE_RESPONSE_REDACTION_EVIDENCE_PATH ?? ""),
    {
      keys: [
        "REQUIRE_ENTERPRISE_LIVE_RESPONSE_REDACTION_EVIDENCE",
        "ENTERPRISE_LIVE_RESPONSE_REDACTION_EVIDENCE_PATH"
      ]
    }
  );
  pushResult(
    results,
    `${options.sourceName}-observability-evidence-required`,
    `${options.sourceName} requires production observability evidence at work/enterprise-observability-evidence.json before production sign-off`,
    boolIsEnabled(env.REQUIRE_ENTERPRISE_OBSERVABILITY_EVIDENCE ?? "") &&
      isWorkJsonPath(env.ENTERPRISE_OBSERVABILITY_EVIDENCE_PATH ?? ""),
    {
      keys: [
        "REQUIRE_ENTERPRISE_OBSERVABILITY_EVIDENCE",
        "ENTERPRISE_OBSERVABILITY_EVIDENCE_PATH"
      ]
    }
  );
  pushResult(
    results,
    `${options.sourceName}-runtime-e2e-evidence-required`,
    `${options.sourceName} requires web/mobile runtime E2E evidence at work/enterprise-runtime-e2e-evidence.json before production sign-off`,
    boolIsEnabled(env.REQUIRE_ENTERPRISE_RUNTIME_E2E_EVIDENCE ?? "") &&
      isWorkJsonPath(env.ENTERPRISE_RUNTIME_E2E_EVIDENCE_PATH ?? ""),
    {
      keys: [
        "REQUIRE_ENTERPRISE_RUNTIME_E2E_EVIDENCE",
        "ENTERPRISE_RUNTIME_E2E_EVIDENCE_PATH"
      ]
    }
  );
  pushResult(
    results,
    `${options.sourceName}-signed-artifact-evidence-required`,
    `${options.sourceName} requires signed deployment artifact manifest evidence before release`,
    boolIsEnabled(env.REQUIRE_ENTERPRISE_SIGNED_ARTIFACTS ?? "") &&
      isWorkJsonPath(env.ENTERPRISE_SIGNED_ARTIFACT_EVIDENCE_PATH ?? ""),
    {
      keys: [
        "REQUIRE_ENTERPRISE_SIGNED_ARTIFACTS",
        "ENTERPRISE_SIGNED_ARTIFACT_EVIDENCE_PATH"
      ]
    }
  );
  pushResult(
    results,
    `${options.sourceName}-database-role-drill-required`,
    `${options.sourceName} requires the rollback-only database role drill in production release gates`,
    boolIsEnabled(env.REQUIRE_DB_ROLE_DRILL ?? ""),
    {
      key: "REQUIRE_DB_ROLE_DRILL"
    }
  );

  const providerOrder = splitList(env.AI_PROVIDER_ORDER ?? "");
  const unknownProviders = providerOrder.filter((provider) => !["openai", "fal", "google"].includes(provider));

  pushResult(
    results,
    `${options.sourceName}-ai-provider-order`,
    `${options.sourceName} registers approved AI providers`,
    providerOrder.includes("google") &&
      providerOrder.includes("openai") &&
      providerOrder.includes("fal") &&
      unknownProviders.length === 0,
    {
      key: "AI_PROVIDER_ORDER",
      unknownProviders
    }
  );
  pushResult(
    results,
    `${options.sourceName}-ai-defaults`,
    `${options.sourceName} routes text to Google Gemini, images to OpenAI, and video/audio/3D/multimodal media to fal.ai`,
    env.AI_DEFAULT_TEXT_PROVIDER === "google" &&
      env.AI_DEFAULT_IMAGE_PROVIDER === "openai" &&
      env.AI_DEFAULT_MEDIA_PROVIDER === "fal" &&
      env.AI_DEFAULT_MODEL3D_PROVIDER === "fal" &&
      env.AI_DEFAULT_MULTIMODAL_PROVIDER === "fal" &&
      env.AI_DEFAULT_VIDEO_PROVIDER === "fal",
    {
      keys: [
        "AI_DEFAULT_TEXT_PROVIDER",
        "AI_DEFAULT_IMAGE_PROVIDER",
        "AI_DEFAULT_MEDIA_PROVIDER",
        "AI_DEFAULT_MODEL3D_PROVIDER",
        "AI_DEFAULT_MULTIMODAL_PROVIDER",
        "AI_DEFAULT_VIDEO_PROVIDER"
      ]
    }
  );
  pushResult(
    results,
    `${options.sourceName}-ai-model-defaults`,
    `${options.sourceName} pins enterprise default text and image model ids`,
    env.GEMINI_TEXT_MODEL === "gemini-3.5-flash" &&
      env.OPENAI_IMAGE_MODEL === "gpt-image-2",
    {
      keys: ["GEMINI_TEXT_MODEL", "OPENAI_IMAGE_MODEL"]
    }
  );

  const aiProviderResilienceKeys = [
    "AI_PROVIDER_TIMEOUT_MS",
    "AI_PROVIDER_CIRCUIT_FAILURE_THRESHOLD",
    "AI_PROVIDER_CIRCUIT_WINDOW_MS",
    "AI_PROVIDER_CIRCUIT_OPEN_MS",
    "AI_PROVIDER_RETRY_MAX_ATTEMPTS",
    "AI_PROVIDER_RETRY_BACKOFF_MS",
    "AI_PROVIDER_BULKHEAD_MAX_CONCURRENT"
  ];
  const invalidAiProviderResilienceKeys = aiProviderResilienceKeys.filter(
    (key) => !isPositiveInteger(env[key] ?? "")
  );

  pushResult(
    results,
    `${options.sourceName}-ai-provider-resilience-policy`,
    `${options.sourceName} sets positive timeout, retry, circuit-breaker, and bulkhead policy for AI providers`,
    invalidAiProviderResilienceKeys.length === 0,
    {
      invalidAiProviderResilienceKeys,
      keys: aiProviderResilienceKeys
    }
  );

  pushResult(
    results,
    `${options.sourceName}-ai-provider-failover-policy`,
    `${options.sourceName} sets explicit AI provider failover policy`,
    boolIsEnabled(env.AI_PROVIDER_FAILOVER_ENABLED ?? "") &&
      isPositiveInteger(env.AI_PROVIDER_FAILOVER_MAX_ATTEMPTS ?? ""),
    {
      keys: ["AI_PROVIDER_FAILOVER_ENABLED", "AI_PROVIDER_FAILOVER_MAX_ATTEMPTS"]
    }
  );

  pushResult(
    results,
    `${options.sourceName}-launch-sla-monitor-timeout-policy`,
    `${options.sourceName} sets a positive server-side launch SLA monitor timeout`,
    isPositiveInteger(env.LAUNCH_SLA_MONITOR_TIMEOUT_MS ?? ""),
    {
      key: "LAUNCH_SLA_MONITOR_TIMEOUT_MS"
    }
  );

  const outboundAllowedHosts = splitList(env.ENTERPRISE_INTEGRATION_ALLOWED_HOSTS ?? "");
  const invalidOutboundHosts = outboundAllowedHosts.filter((host) => !parseOutboundHostPattern(host));
  const outboxWebhookHost = urlHostname(env.ENTERPRISE_AI_OUTBOX_WEBHOOK_URL ?? "");

  pushResult(
    results,
    `${options.sourceName}-integration-host-allowlist`,
    `${options.sourceName} documents DNS-only outbound integration host allowlists`,
    outboundAllowedHosts.length > 0 && invalidOutboundHosts.length === 0,
    {
      invalidOutboundHosts,
      key: "ENTERPRISE_INTEGRATION_ALLOWED_HOSTS"
    }
  );
  pushResult(
    results,
    `${options.sourceName}-ai-outbox-webhook-url`,
    `${options.sourceName} sends AI outbox webhooks only to HTTPS non-local destinations`,
    isHttpsUrl(env.ENTERPRISE_AI_OUTBOX_WEBHOOK_URL ?? ""),
    {
      key: "ENTERPRISE_AI_OUTBOX_WEBHOOK_URL"
    }
  );
  pushResult(
    results,
    `${options.sourceName}-ai-outbox-webhook-allowlisted`,
    `${options.sourceName} binds AI outbox webhook host to the outbound integration allowlist`,
    Boolean(
      outboxWebhookHost &&
        outboundAllowedHosts.some((host) => outboundPatternMatchesHostname(host, outboxWebhookHost))
    ),
    {
      host: outboxWebhookHost,
      keys: ["ENTERPRISE_AI_OUTBOX_WEBHOOK_URL", "ENTERPRISE_INTEGRATION_ALLOWED_HOSTS"]
    }
  );

  const aiWorkerTenantKeys = splitList(env.ENTERPRISE_AI_WORKER_TENANTS ?? "");
  const invalidAiWorkerNumericKeys = [
    "ENTERPRISE_AI_WORKER_INTERVAL_MS",
    "ENTERPRISE_AI_WORKER_JOB_LIMIT",
    "ENTERPRISE_AI_WORKER_OUTBOX_LIMIT",
    "ENTERPRISE_AI_WORKER_POLL_STALE_SECONDS",
    "ENTERPRISE_AI_WORKER_STALE_PROCESSING_SECONDS"
  ].filter((key) => !isPositiveInteger(env[key] ?? ""));

  pushResult(
    results,
    `${options.sourceName}-ai-worker-production-policy`,
    `${options.sourceName} enables a tenant-scoped production AI worker for provider polling and outbox dispatch`,
    boolIsEnabled(env.ENTERPRISE_AI_WORKER_ENABLED ?? "") &&
      boolIsEnabled(env.ENTERPRISE_AI_WORKER_POLL_PROVIDER_JOBS ?? "") &&
      aiWorkerTenantKeys.length > 0 &&
      invalidAiWorkerNumericKeys.length === 0,
    {
      invalidAiWorkerNumericKeys,
      keys: [
        "ENTERPRISE_AI_WORKER_ENABLED",
        "ENTERPRISE_AI_WORKER_TENANTS",
        "ENTERPRISE_AI_WORKER_INTERVAL_MS",
        "ENTERPRISE_AI_WORKER_JOB_LIMIT",
        "ENTERPRISE_AI_WORKER_OUTBOX_LIMIT",
        "ENTERPRISE_AI_WORKER_POLL_PROVIDER_JOBS",
        "ENTERPRISE_AI_WORKER_POLL_STALE_SECONDS",
        "ENTERPRISE_AI_WORKER_STALE_PROCESSING_SECONDS"
      ],
      tenantCount: aiWorkerTenantKeys.length
    }
  );

  for (const key of secretKeys) {
    pushResult(
      results,
      `${options.sourceName}-${key.toLowerCase()}-secret`,
      `${options.sourceName} keeps ${key} server-side and configured`,
      nonEmpty(env, key) && (options.allowPlaceholders || !isPlaceholder(env[key])),
      {
        key,
        placeholderAllowed: options.allowPlaceholders
      }
    );
  }

  for (const [key, demoValue] of demoPublicIdentifiers) {
    pushResult(
      results,
      `${options.sourceName}-${key.toLowerCase()}-not-demo`,
      `${options.sourceName} does not bake demo ${key} into production`,
      env[key] !== demoValue,
      {
        key
      }
    );
  }

  pushResult(
    results,
    `${options.sourceName}-no-public-session`,
    `${options.sourceName} does not bake an enterprise session id into frontend assets`,
    !env.EXPO_PUBLIC_ENTERPRISE_SESSION_ID?.trim(),
    {
      key: "EXPO_PUBLIC_ENTERPRISE_SESSION_ID"
    }
  );
}

async function readEnvFile(filePath) {
  return parseDotEnv(await fs.readFile(filePath, "utf8"));
}

async function validateRuntimeBackendGuard(results) {
  const [runtimeBackendSource, productionRuntimeSource] = await Promise.all([
    fs.readFile(runtimeBackendPath, "utf8"),
    fs.readFile(productionRuntimePath, "utf8")
  ]);
  const requiredBackendTokens = [
    "isEnterpriseProductionRuntime",
    "isProductionRuntime",
    "backend !== \"postgres\"",
    "enterprise production runtime"
  ];
  const requiredProductionRuntimeTokens = [
    "APP_ENV",
    "CLOUDFLARE_ENV",
    "DEPLOYMENT_TARGET",
    "NODE_ENV",
    "NODE_ENV=production",
    "DEPLOYMENT_TARGET=cloudflare-production"
  ];
  const missingTokens = [
    ...requiredBackendTokens.filter((token) => !runtimeBackendSource.includes(token)),
    ...requiredProductionRuntimeTokens.filter((token) => !productionRuntimeSource.includes(token))
  ];

  pushResult(
    results,
    "runtime-postgres-authority-guard",
    "Runtime fails closed if enterprise production uses file-backed state",
    missingTokens.length === 0,
    {
      files: [
        "server/enterprise/enterpriseRuntimeBackend.ts",
        "server/config/productionRuntime.ts"
      ],
      missingTokens
    }
  );
}

async function validateStateStoreBackendGuard(results) {
  const [source, testSource] = await Promise.all([
    fs.readFile(stateStorePath, "utf8"),
    fs.readFile(stateStoreTestPath, "utf8")
  ]);
  const requiredTokens = [
    "resolveEnterpriseStateBackend",
    "EnterpriseRuntimeEnvironment",
    "environment = process.env",
    "assertFileStateBackendAllowed",
    "assertFileStateBackendAllowed();",
    "assertFileStateMutationAllowed",
    "File-backed enterprise mutations are disabled",
    "isAutomaticFileStateRecoveryAllowed",
    "fileStateRecoveryDisabledError",
    "Automatic file-backed enterprise state bootstrap/recovery is disabled",
    "Use PostgreSQL authority, an explicit import pipeline, or a reviewed restore workflow"
  ];
  const requiredTestTokens = [
    "fails closed instead of bootstrapping missing file state in enterprise production",
    "fails closed instead of restoring backup state automatically in enterprise production",
    "allows only local state reads as a seed/import bridge under PostgreSQL production authority"
  ];
  const missingTokens = requiredTokens.filter((token) => !source.includes(token));
  const missingTestTokens = requiredTestTokens.filter((token) => !testSource.includes(token));

  pushResult(
    results,
    "state-store-postgres-authority-guard",
    "File state store cannot bypass enterprise production PostgreSQL authority or fail open into automatic recovery",
    missingTokens.length === 0 && missingTestTokens.length === 0,
    {
      file: "server/enterprise/enterpriseStateStore.ts",
      testFile: "server/enterprise/enterpriseStateStore.test.ts",
      missingTokens,
      missingTestTokens
    }
  );
}

async function validateRateLimitHeaderSpoofingGuard(results) {
  const [source, testSource] = await Promise.all([
    fs.readFile(rateLimitMiddlewarePath, "utf8"),
    fs.readFile(rateLimitMiddlewareTestPath, "utf8")
  ]);
  const requiredSourceFragments = [
    "createPostgresRateLimitStore",
    "normalizeNetworkAddress",
    "request.socket?.remoteAddress || request.ip",
    "network:${networkPeer}:route:${routeClass}",
    "verifiedEnterpriseSessionTokenPayload",
    "scopeKey: `tenant:${tenantRef ?? \"unscoped\"}:actor:${actorRef}:route:${routeClass}`",
    "ON CONFLICT (scope_key_hash, window_start_at)",
    "resetRateLimitBucketsForTests"
  ];
  const forbiddenKeyFragments = [
    "request.header(\"x-digentra-tenant-id\")",
    "request.header(\"x-digentra-user-id\")",
    "request.header(\"x-digentra-session-id\")",
    "request.header(\"x-forwarded-for\")"
  ];
  const requiredTestFragments = [
    "does not let spoofed enterprise identity headers create fresh buckets",
    "uses signed enterprise session proofs for tenant actor route quotas",
    "fails closed when the configured shared rate-limit store is unavailable",
    "writes distributed counters with atomic PostgreSQL upsert semantics",
    "\"x-digentra-tenant-id\": \"tenant_b\"",
    "\"x-digentra-user-id\": \"user_999\"",
    "\"x-forwarded-for\": \"192.0.2.12\"",
    "expect(third.response.status).toHaveBeenCalledWith(429)",
    "normalizes IPv4-mapped peer addresses into the same bucket"
  ];
  const missingSourceFragments = requiredSourceFragments.filter(
    (fragment) => !source.includes(fragment)
  );
  const presentForbiddenKeyFragments = forbiddenKeyFragments.filter((fragment) =>
    source.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !testSource.includes(fragment)
  );

  pushResult(
    results,
    "rate-limit-header-spoofing-guard",
    "Runtime rate limiting does not key buckets from attacker-controlled tenant, actor, session, or forwarded-for headers and production has a PostgreSQL shared-store path",
    missingSourceFragments.length === 0 &&
      presentForbiddenKeyFragments.length === 0 &&
      missingTestFragments.length === 0,
    {
      file: "server/middleware/rateLimit.ts",
      forbiddenKeyFragments: presentForbiddenKeyFragments,
      missingSourceFragments,
      missingTestFragments,
      testFile: "server/middleware/rateLimit.test.ts"
    }
  );
}

async function validateAuthorizationIpHeaderSpoofingGuard(results) {
  const [source, testSource] = await Promise.all([
    fs.readFile(authorizationPath, "utf8"),
    fs.readFile(authorizationTestPath, "utf8")
  ]);
  const requiredSourceFragments = [
    "normalizeNetworkAddress",
    "request.socket?.remoteAddress || request.ip"
  ];
  const forbiddenSourceFragments = ["request.header(\"x-forwarded-for\")"];
  const requiredTestFragments = [
    "derives request context IP from the network peer instead of forwarded-for headers",
    "falls back to Express request IP when the socket peer is unavailable",
    "enriches authorized actors with the network peer IP when forwarded-for is spoofed",
    "\"x-forwarded-for\": \"198.51.100.99",
    "remoteAddress: \"::ffff:203.0.113.10\"",
    "expect(context.ipAddress).toBe(\"203.0.113.10\")",
    "expect(actor.ipAddress).toBe(\"203.0.113.10\")"
  ];
  const missingSourceFragments = requiredSourceFragments.filter(
    (fragment) => !source.includes(fragment)
  );
  const presentForbiddenSourceFragments = forbiddenSourceFragments.filter((fragment) =>
    source.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !testSource.includes(fragment)
  );

  pushResult(
    results,
    "authorization-ip-header-spoofing-guard",
    "Enterprise auth and audit context use the network peer IP instead of attacker-controlled forwarded-for headers",
    missingSourceFragments.length === 0 &&
      presentForbiddenSourceFragments.length === 0 &&
      missingTestFragments.length === 0,
    {
      file: "server/enterprise/authorization.ts",
      forbiddenSourceFragments: presentForbiddenSourceFragments,
      missingSourceFragments,
      missingTestFragments,
      testFile: "server/enterprise/authorization.test.ts"
    }
  );
}

async function validateCloudflareRateLimitProductionGuard(results) {
  const [source, productionRuntimeSource, testSource] = await Promise.all([
    fs.readFile(runtimeConfigPath, "utf8"),
    fs.readFile(productionRuntimePath, "utf8"),
    fs.readFile(runtimeConfigTestPath, "utf8")
  ]);
  const requiredSourceFragments = [
    "classifyProductionRuntime",
    "productionRuntime.failureMessages"
  ];
  const requiredProductionRuntimeFragments = [
    "REQUIRE_CLOUDFLARE_WAF_RATE_LIMITS",
    "DEPLOYMENT_TARGET",
    "cloudflareProductionRequired",
    "[\"cloudflare\", \"cloudflare-production\"].includes(deploymentTarget)",
    "REQUIRE_CLOUDFLARE_WAF_RATE_LIMITS must be true for Cloudflare production."
  ];
  const requiredTestFragments = [
    "requires Cloudflare WAF/rate-limit evidence for Cloudflare production",
    "DEPLOYMENT_TARGET: \"cloudflare\"",
    "DEPLOYMENT_TARGET: \"cloudflare-production\"",
    "REQUIRE_CLOUDFLARE_WAF_RATE_LIMITS: \"false\"",
    "REQUIRE_CLOUDFLARE_WAF_RATE_LIMITS: \"true\""
  ];
  const missingSourceFragments = requiredSourceFragments.filter(
    (fragment) => !source.includes(fragment)
  );
  const missingProductionRuntimeFragments = requiredProductionRuntimeFragments.filter(
    (fragment) => !productionRuntimeSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !testSource.includes(fragment)
  );

  pushResult(
    results,
    "cloudflare-waf-rate-limit-production-guard",
    "Cloudflare production requires edge WAF and rate-limit controls beyond the process-local limiter",
    missingSourceFragments.length === 0 &&
      missingProductionRuntimeFragments.length === 0 &&
      missingTestFragments.length === 0,
    {
      file: "server/config/runtimeConfig.ts",
      missingSourceFragments,
      missingProductionRuntimeFragments,
      missingTestFragments,
      productionRuntimeFile: "server/config/productionRuntime.ts",
      testFile: "server/config/runtimeConfig.test.ts"
    }
  );
}

async function validateCentralProductionClassifierGuard(results) {
  const [
    productionRuntimeSource,
    runtimeConfigSource,
    readinessSource,
    productionRuntimeTestSource,
    runtimeConfigTestSource,
    readinessTestSource
  ] = await Promise.all([
    fs.readFile(productionRuntimePath, "utf8"),
    fs.readFile(runtimeConfigPath, "utf8"),
    fs.readFile(enterpriseRuntimeReadinessPath, "utf8"),
    fs.readFile(path.join(rootDir, "server", "config", "productionRuntime.test.ts"), "utf8"),
    fs.readFile(runtimeConfigTestPath, "utf8"),
    fs.readFile(enterpriseRuntimeReadinessTestPath, "utf8")
  ]);
  const requiredProductionRuntimeFragments = [
    "classifyProductionRuntime",
    "ProductionRuntimeRequirement",
    "failureMessages",
    "ENTERPRISE_STATE_BACKEND",
    "ENTERPRISE_SESSION_TOKEN_SECRET",
    "ENTERPRISE_SSO_JWT_PUBLIC_KEY",
    "GEMINI_TEXT_MODEL",
    "gemini-3.5-flash",
    "OPENAI_IMAGE_MODEL",
    "gpt-image-2",
    "ENTERPRISE_AI_OUTBOX_WEBHOOK_URL",
    "ENTERPRISE_AI_WORKER_POLL_PROVIDER_JOBS",
    "ENTERPRISE_METRICS_ACCESS_TOKEN"
  ];
  const requiredRuntimeConfigFragments = [
    "classifyProductionRuntime",
    "productionRuntime.failureMessages",
    "Invalid server runtime configuration"
  ];
  const requiredReadinessFragments = [
    "classifyProductionRuntime",
    "checkFromRequirements",
    "requirementNames",
    "enterprise_ai_outbox_webhook_url-https",
    "enterprise_ai_worker_poll_provider_jobs-enabled",
    "enterprise_metrics_access_token-configured"
  ];
  const requiredTestFragments = [
    "classifies a fully configured enterprise production runtime as ready",
    "fails closed when production runtime drifts into demo, file, or missing provider posture",
    "requires the centralized production AI provider and outbox posture",
    "fails closed for missing production metrics, worker, and outbox dependencies"
  ];
  const missingProductionRuntimeFragments = requiredProductionRuntimeFragments.filter(
    (fragment) => !productionRuntimeSource.includes(fragment)
  );
  const missingRuntimeConfigFragments = requiredRuntimeConfigFragments.filter(
    (fragment) => !runtimeConfigSource.includes(fragment)
  );
  const missingReadinessFragments = requiredReadinessFragments.filter(
    (fragment) => !readinessSource.includes(fragment)
  );
  const combinedTestSource = [
    productionRuntimeTestSource,
    runtimeConfigTestSource,
    readinessTestSource
  ].join("\n");
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !combinedTestSource.includes(fragment)
  );

  pushResult(
    results,
    "central-production-classifier-guard",
    "Runtime boot and enterprise readiness use one central production classifier for PostgreSQL, auth, SSO, AI, outbox, metrics, and edge prerequisites",
    missingProductionRuntimeFragments.length === 0 &&
      missingRuntimeConfigFragments.length === 0 &&
      missingReadinessFragments.length === 0 &&
      missingTestFragments.length === 0,
    {
      missingProductionRuntimeFragments,
      missingReadinessFragments,
      missingRuntimeConfigFragments,
      missingTestFragments,
      productionRuntimeFile: "server/config/productionRuntime.ts",
      readinessFile: "server/api/enterpriseRuntimeReadiness.ts",
      runtimeConfigFile: "server/config/runtimeConfig.ts"
    }
  );
}

async function validateLocalDotenvLoaderGuard(results) {
  const [entrypointSource, smokeUtilsSource, loaderSource, testSource] = await Promise.all([
    fs.readFile(apiEntrypointPath, "utf8"),
    fs.readFile(enterpriseSmokeUtilsPath, "utf8"),
    fs.readFile(loadLocalEnvPath, "utf8"),
    fs.readFile(loadLocalEnvTestPath, "utf8")
  ]);
  const requiredEntrypointFragments = ["import \"../config/loadLocalEnv\";"];
  const requiredSmokeUtilsFragments = ["DIGENTRA_LOAD_DOTENV: \"false\""];
  const requiredLoaderFragments = [
    "loadDotenvFile",
    "evaluateProductionRuntime(env).isProduction",
    "override: false",
    "NODE_ENV) === \"test\"",
    "production-runtime",
    "test-runtime"
  ];
  const requiredTestFragments = [
    "loads .env values for local development commands",
    "does not overwrite values already injected by the host environment",
    "does not auto-load dotenv files in production runtime",
    "does not auto-load dotenv files in test runtime"
  ];
  const missingEntrypointFragments = requiredEntrypointFragments.filter(
    (fragment) => !entrypointSource.includes(fragment)
  );
  const missingSmokeUtilsFragments = requiredSmokeUtilsFragments.filter(
    (fragment) => !smokeUtilsSource.includes(fragment)
  );
  const missingLoaderFragments = requiredLoaderFragments.filter(
    (fragment) => !loaderSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !testSource.includes(fragment)
  );

  pushResult(
    results,
    "local-dotenv-loader-production-guard",
    "Local dotenv loading is available for developer API commands but disabled for production and test runtimes",
    missingEntrypointFragments.length === 0 &&
      missingSmokeUtilsFragments.length === 0 &&
      missingLoaderFragments.length === 0 &&
      missingTestFragments.length === 0,
    {
      entrypoint: "server/api/generate-resource.ts",
      file: "server/config/loadLocalEnv.ts",
      missingEntrypointFragments,
      missingLoaderFragments,
      missingSmokeUtilsFragments,
      missingTestFragments,
      smokeUtilsFile: "scripts/smoke/enterprise-smoke-utils.mjs",
      testFile: "server/config/loadLocalEnv.test.ts"
    }
  );
}

async function validateFrontendRuntimeTransportGuard(results) {
  const [appConfigSource, appConfigTestSource, apiRuntimeSource, apiRuntimeTestSource] =
    await Promise.all([
      fs.readFile(appConfigPath, "utf8"),
      fs.readFile(appConfigTestPath, "utf8"),
      fs.readFile(enterpriseApiRuntimePath, "utf8"),
      fs.readFile(enterpriseApiRuntimeTestPath, "utf8")
    ]);
  const requiredAppConfigFragments = [
    "normalizeConfiguredApiBaseUrl",
    "assertProductionApiBaseUrl",
    "parsed.protocol !== \"https:\"",
    "isProductionBuild && !localWebPreviewHost",
    "EXPO_PUBLIC_API_BASE_URL"
  ];
  const requiredAppConfigTestFragments = [
    "fails closed before import instead of using non-HTTPS production API origins",
    "fails closed before import instead of using local production API origins",
    "does not allow runtime API overrides to replace strict production API config"
  ];
  const requiredApiRuntimeFragments = [
    "assertEnterpriseRequestTransportAllowed",
    "isLocalWebPreviewRuntime",
    "production enterprise requests must use HTTPS",
    "assertEnterpriseRequestTransportAllowed(url);"
  ];
  const requiredApiRuntimeTestFragments = [
    "fails closed before sending non-HTTPS production enterprise requests",
    "allows non-HTTPS enterprise requests only for local production web previews",
    "expect(globalThis.fetch).not.toHaveBeenCalled()"
  ];
  const missingAppConfigFragments = requiredAppConfigFragments.filter(
    (fragment) => !appConfigSource.includes(fragment)
  );
  const missingAppConfigTestFragments = requiredAppConfigTestFragments.filter(
    (fragment) => !appConfigTestSource.includes(fragment)
  );
  const missingApiRuntimeFragments = requiredApiRuntimeFragments.filter(
    (fragment) => !apiRuntimeSource.includes(fragment)
  );
  const missingApiRuntimeTestFragments = requiredApiRuntimeTestFragments.filter(
    (fragment) => !apiRuntimeTestSource.includes(fragment)
  );

  pushResult(
    results,
    "frontend-runtime-https-transport-guard",
    "Frontend and mobile runtime fails closed before production enterprise API calls use non-HTTPS transport",
    missingAppConfigFragments.length === 0 &&
      missingAppConfigTestFragments.length === 0 &&
      missingApiRuntimeFragments.length === 0 &&
      missingApiRuntimeTestFragments.length === 0,
    {
      appConfigFile: "src/config/appConfig.ts",
      appConfigTestFile: "src/config/appConfig.test.ts",
      apiRuntimeFile: "src/features/enterprise/enterpriseApiRuntime.ts",
      apiRuntimeTestFile: "src/features/enterprise/enterpriseApiRuntime.test.ts",
      missingApiRuntimeFragments,
      missingApiRuntimeTestFragments,
      missingAppConfigFragments,
      missingAppConfigTestFragments
    }
  );
}

const productionCurrentEnvWorkflowJobs = [
  "digitalocean-node-api-production-deployment",
  "cloudflare-protected-deployment"
];
const productionCurrentEnvRequiredSecretRefs = new Map([
  ["DATABASE_BACKUP_ENCRYPTION_KEY", "secrets.PRODUCTION_DATABASE_BACKUP_ENCRYPTION_KEY"],
  ["DATABASE_BACKUP_URL", "secrets.PRODUCTION_DATABASE_BACKUP_URL"],
  ["DATABASE_MIGRATION_URL", "secrets.PRODUCTION_DATABASE_MIGRATION_URL"],
  ["DATABASE_RESTORE_ADMIN_URL", "secrets.PRODUCTION_DATABASE_RESTORE_ADMIN_URL"],
  ["DATABASE_RESTORE_URL", "secrets.PRODUCTION_DATABASE_RESTORE_URL"],
  ["DATABASE_ROLE_DRILL_URL", "secrets.PRODUCTION_DATABASE_ROLE_DRILL_URL"],
  ["DATABASE_SSL_CA_CERT", "secrets.PRODUCTION_DATABASE_SSL_CA_CERT"],
  ["DATABASE_URL", "secrets.PRODUCTION_DATABASE_URL"],
  ["ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET", "secrets.ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET"],
  ["ENTERPRISE_METRICS_ACCESS_TOKEN", "secrets.ENTERPRISE_METRICS_ACCESS_TOKEN"],
  ["ENTERPRISE_SESSION_TOKEN_SECRET", "secrets.ENTERPRISE_SESSION_TOKEN_SECRET"],
  ["ENTERPRISE_SSO_JWT_PUBLIC_KEY", "secrets.ENTERPRISE_SSO_JWT_PUBLIC_KEY"],
  ["ENTERPRISE_SSO_JWKS_JSON", "secrets.ENTERPRISE_SSO_JWKS_JSON"],
  ["ENTERPRISE_SSO_LIVE_EVIDENCE_JWT", "secrets.ENTERPRISE_SSO_LIVE_EVIDENCE_JWT"],
  ["FAL_KEY", "secrets.FAL_KEY"],
  ["GEMINI_API_KEY", "secrets.GEMINI_API_KEY"],
  ["OPENAI_API_KEY", "secrets.OPENAI_API_KEY"]
]);
const productionCurrentEnvRequiredVarRefs = new Map([
  ["CORS_ALLOWED_ORIGINS", "vars.DIGENTRA_CLASSROOM_CORS_ALLOWED_ORIGINS"],
  ["ENTERPRISE_AI_OUTBOX_WEBHOOK_URL", "vars.ENTERPRISE_AI_OUTBOX_WEBHOOK_URL"],
  ["ENTERPRISE_AI_WORKER_TENANTS", "vars.ENTERPRISE_AI_WORKER_TENANTS"],
  ["ENTERPRISE_INTEGRATION_ALLOWED_HOSTS", "vars.ENTERPRISE_INTEGRATION_ALLOWED_HOSTS"],
  ["ENTERPRISE_RUNTIME_TENANT_ID", "vars.ENTERPRISE_RUNTIME_TENANT_ID"],
  ["ENTERPRISE_SSO_JWT_AUDIENCE", "vars.ENTERPRISE_SSO_JWT_AUDIENCE"],
  ["ENTERPRISE_SSO_JWT_ISSUER", "vars.ENTERPRISE_SSO_JWT_ISSUER"],
  ["ENTERPRISE_SSO_LIVE_EVIDENCE_TENANT_ID", "vars.ENTERPRISE_SSO_LIVE_EVIDENCE_TENANT_ID"],
  ["EXPO_PUBLIC_API_BASE_URL", "vars.DIGENTRA_CLASSROOM_API_BASE_URL"]
]);
const productionCurrentEnvRequiredLiterals = new Map([
  ["AI_DEFAULT_IMAGE_PROVIDER", "openai"],
  ["AI_DEFAULT_MEDIA_PROVIDER", "fal"],
  ["AI_DEFAULT_MODEL3D_PROVIDER", "fal"],
  ["AI_DEFAULT_MULTIMODAL_PROVIDER", "fal"],
  ["AI_DEFAULT_TEXT_PROVIDER", "google"],
  ["AI_DEFAULT_VIDEO_PROVIDER", "fal"],
  ["AI_PROVIDER_BULKHEAD_MAX_CONCURRENT", "20"],
  ["AI_PROVIDER_CIRCUIT_FAILURE_THRESHOLD", "5"],
  ["AI_PROVIDER_CIRCUIT_OPEN_MS", "30000"],
  ["AI_PROVIDER_CIRCUIT_WINDOW_MS", "60000"],
  ["AI_PROVIDER_FAILOVER_ENABLED", "true"],
  ["AI_PROVIDER_FAILOVER_MAX_ATTEMPTS", "2"],
  ["AI_PROVIDER_ORDER", "google,openai,fal"],
  ["AI_PROVIDER_RETRY_BACKOFF_MS", "250"],
  ["AI_PROVIDER_RETRY_MAX_ATTEMPTS", "2"],
  ["AI_PROVIDER_TIMEOUT_MS", "60000"],
  ["APP_ENV", "production"],
  ["CLOUDFLARE_ENV", "production"],
  ["CLOUDFLARE_LIVE_EDGE_EVIDENCE_PATH", "work/cloudflare-live-edge-evidence.json"],
  ["CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE_PATH", "work/cloudflare-protected-deployment-evidence.json"],
  ["DATABASE_BACKUP_RETENTION_DAYS", "35"],
  ["DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES", "60"],
  ["DATABASE_PITR_ENABLED", "true"],
  ["DATABASE_PITR_RPO_MINUTES", "15"],
  ["DATABASE_PITR_RTO_MINUTES", "30"],
  ["DATABASE_PRODUCT_DATABASE_NAME", "digentra_classroom"],
  ["DATABASE_RESTORE_DRILL_CADENCE_DAYS", "30"],
  ["DATABASE_SSL", "true"],
  ["DATABASE_SSL_REJECT_UNAUTHORIZED", "true"],
  ["DATABASE_WAL_ARCHIVE_ENABLED", "true"],
  ["DB_CONNECTION_TIMEOUT_MS", "5000"],
  ["DB_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS", "60000"],
  ["DB_IDLE_TIMEOUT_MS", "30000"],
  ["DB_LOCK_TIMEOUT_MS", "5000"],
  ["DB_BACKUP_ROLE", "digentra_backup"],
  ["DB_MIGRATION_ROLE", "digentra_migrator"],
  ["DB_MIGRATION_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS", "60000"],
  ["DB_MIGRATION_LOCK_TIMEOUT_MS", "5000"],
  ["DB_MIGRATION_STATEMENT_TIMEOUT_MS", "300000"],
  ["DB_OWNER_ROLE", "digentra_owner"],
  ["DB_POOL_MAX", "20"],
  ["DB_RESTORE_ROLE", "digentra_restore"],
  ["DB_RUNTIME_ROLE", "digentra_app"],
  ["DB_STATEMENT_TIMEOUT_MS", "30000"],
  ["DEPLOYMENT_TARGET", "cloudflare-production"],
  ["ENTERPRISE_AI_WORKER_ENABLED", "true"],
  ["ENTERPRISE_AI_WORKER_INTERVAL_MS", "15000"],
  ["ENTERPRISE_AI_WORKER_JOB_LIMIT", "25"],
  ["ENTERPRISE_AI_WORKER_OUTBOX_LIMIT", "50"],
  ["ENTERPRISE_AI_WORKER_POLL_PROVIDER_JOBS", "true"],
  ["ENTERPRISE_AI_WORKER_POLL_STALE_SECONDS", "60"],
  ["ENTERPRISE_AI_WORKER_STALE_PROCESSING_SECONDS", "300"],
  ["ENTERPRISE_LIVE_RESPONSE_REDACTION_EVIDENCE_PATH", "work/enterprise-live-response-redaction-evidence.json"],
  ["ENTERPRISE_OBSERVABILITY_EVIDENCE_PATH", "work/enterprise-observability-evidence.json"],
  ["ENTERPRISE_RUNTIME_E2E_EVIDENCE_PATH", "work/enterprise-runtime-e2e-evidence.json"],
  ["ENTERPRISE_DB_CREDENTIAL_ISOLATION_EVIDENCE_PATH", "work/enterprise-database-credential-isolation-evidence.json"],
  ["ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE_PATH", "work/enterprise-session-authority-live-evidence.json"],
  ["ENTERPRISE_SESSION_TOKEN_AUDIENCE", "digentra-classroom-api"],
  ["ENTERPRISE_SIGNED_ARTIFACT_EVIDENCE_PATH", "work/enterprise-signed-artifacts-evidence.json"],
  ["ENTERPRISE_SSO_JWT_ALLOWED_ALGORITHMS", "RS256"],
  ["ENTERPRISE_SSO_JWT_TENANT_CLAIM", "digentra_tenant_id"],
  ["ENTERPRISE_STATE_BACKEND", "postgres"],
  ["FAL_MODEL3D_MODEL", "fal-ai/hunyuan3d-v21"],
  ["FAL_MULTIMODAL_MODEL", "fal-ai/any-llm"],
  ["FAL_VIDEO_MODEL", "fal-ai/veo3"],
  ["GEMINI_TEXT_MODEL", "gemini-3.5-flash"],
  ["LAUNCH_SLA_MONITOR_TIMEOUT_MS", "45000"],
  ["MOBILE_RELEASE_CHANNEL", "production"],
  ["NODE_ENV", "production"],
  ["OPENAI_IMAGE_MODEL", "gpt-image-2"],
  ["OPENAI_MODEL", "gpt-5.4"],
  ["RATE_LIMIT_STORE", "postgres"],
  ["REQUIRE_CLOUDFLARE_LIVE_EDGE_EVIDENCE", "true"],
  ["REQUIRE_CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE", "true"],
  ["REQUIRE_CLOUDFLARE_WAF_RATE_LIMITS", "true"],
  ["REQUIRE_DB_ROLE_DRILL", "true"],
  ["REQUIRE_ENTERPRISE_DB_CREDENTIAL_ISOLATION_EVIDENCE", "true"],
  ["REQUIRE_ENTERPRISE_LIVE_RESPONSE_REDACTION_EVIDENCE", "true"],
  ["REQUIRE_ENTERPRISE_OBSERVABILITY_EVIDENCE", "true"],
  ["REQUIRE_ENTERPRISE_RUNTIME_E2E_EVIDENCE", "true"],
  ["REQUIRE_ENTERPRISE_SESSION", "true"],
  ["REQUIRE_ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE", "true"],
  ["REQUIRE_ENTERPRISE_SIGNED_ARTIFACTS", "true"],
  ["REQUIRE_ENTERPRISE_SSO_JWT", "true"],
  ["REQUIRE_ENTERPRISE_SSO_JWT_TENANT_CLAIM", "true"],
  ["REQUIRE_ENTERPRISE_SSO_LIVE_EVIDENCE", "true"],
  ["REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH", "true"],
  ["REQUIRE_SIGNED_ENTERPRISE_SESSION", "true"],
  ["REQUIRE_TENANT_HEADER", "true"]
]);

function stringValue(value) {
  if (value === undefined || value === null) {
    return "";
  }

  return String(value);
}

function isWorkflowRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function effectiveWorkflowEnv(job, step) {
  return {
    ...(isWorkflowRecord(job?.env) ? job.env : {}),
    ...(isWorkflowRecord(step?.env) ? step.env : {})
  };
}

function workflowEnvIncludesReference(env, key, reference) {
  return stringValue(env[key]).includes(reference);
}

function workflowEnvEquals(env, key, expected) {
  return stringValue(env[key]) === expected;
}

async function validateProductionCurrentEnvWorkflowGuard(results) {
  const workflowSource = await fs.readFile(enterpriseReadinessWorkflowPath, "utf8");
  const workflow = parseYaml(workflowSource);
  const jobs = isWorkflowRecord(workflow?.jobs) ? workflow.jobs : {};
  const missingJobs = [];
  const missingCurrentEnvSteps = [];
  const missingSecretMappings = [];
  const missingVarMappings = [];
  const missingLiteralMappings = [];

  for (const jobName of productionCurrentEnvWorkflowJobs) {
    const job = jobs[jobName];

    if (!isWorkflowRecord(job)) {
      missingJobs.push(jobName);
      continue;
    }

    const currentEnvStep = Array.isArray(job.steps)
      ? job.steps.find((step) =>
          isWorkflowRecord(step) && stringValue(step.run).includes("npm run verify:enterprise-production-config:env")
        )
      : undefined;

    if (!currentEnvStep) {
      missingCurrentEnvSteps.push(jobName);
      continue;
    }

    const env = effectiveWorkflowEnv(job, currentEnvStep);

    for (const [key, reference] of productionCurrentEnvRequiredSecretRefs) {
      if (!workflowEnvIncludesReference(env, key, reference)) {
        missingSecretMappings.push(`${jobName}:${key}->${reference}`);
      }
    }

    for (const [key, reference] of productionCurrentEnvRequiredVarRefs) {
      if (!workflowEnvIncludesReference(env, key, reference)) {
        missingVarMappings.push(`${jobName}:${key}->${reference}`);
      }
    }

    for (const [key, expected] of productionCurrentEnvRequiredLiterals) {
      if (!workflowEnvEquals(env, key, expected)) {
        missingLiteralMappings.push(`${jobName}:${key}=${expected}`);
      }
    }
  }

  pushResult(
    results,
    "production-current-env-secret-manager-workflow-guard",
    "Protected production deployment jobs inject real secret-manager env and run the current-env config gate before deployment evidence can pass",
    missingJobs.length === 0 &&
      missingCurrentEnvSteps.length === 0 &&
      missingSecretMappings.length === 0 &&
      missingVarMappings.length === 0 &&
      missingLiteralMappings.length === 0,
    {
      file: ".github/workflows/enterprise-readiness.yml",
      missingCurrentEnvSteps,
      missingJobs,
      missingLiteralMappings,
      missingSecretMappings,
      missingVarMappings
    }
  );
}

async function main() {
  const results = [];
  const behaviorTestRun = runVitestBehaviorTests(productionConfigBehaviorTestFiles);

  pushResult(
    results,
    "production-config-runtime-behavior-tests",
    "Production configuration contract executes frontend, mobile, API, dotenv, rate-limit, state-store, and authorization runtime behavior tests",
    behaviorTestRun.exitCode === 0 && !behaviorTestRun.signal && !behaviorTestRun.error,
    behaviorTestRun
  );

  const localExample = await readEnvFile(localExamplePath);

  validateDocumentedKeys(results, localExample, "local-example");
  validateLocalExample(results, localExample);
  validateNoPublicSecrets(results, localExample, "local-example");
  await validateRuntimeBackendGuard(results);
  await validateStateStoreBackendGuard(results);
  await validateRateLimitHeaderSpoofingGuard(results);
  await validateAuthorizationIpHeaderSpoofingGuard(results);
  await validateCentralProductionClassifierGuard(results);
  await validateCloudflareRateLimitProductionGuard(results);
  await validateLocalDotenvLoaderGuard(results);
  await validateFrontendRuntimeTransportGuard(results);
  await validateProductionCurrentEnvWorkflowGuard(results);

  if (checkCurrentEnv) {
    validateProductionPolicy(results, process.env, {
      allowPlaceholders: false,
      sourceName: "current-env"
    });
    validateNoPublicSecrets(results, process.env, "current-env");
  } else {
    const productionExample = await readEnvFile(productionExamplePath);
    validateDocumentedKeys(results, productionExample, "production-example");
    validateProductionPolicy(results, productionExample, {
      allowPlaceholders: true,
      sourceName: "production-example"
    });
    validateNoPublicSecrets(results, productionExample, "production-example");
  }

  const failed = results.filter((result) => result.status !== "passed");
  const report = {
    generatedAt: new Date().toISOString(),
    mode: checkCurrentEnv ? "current-env" : "template-contract",
    ok: failed.length === 0,
    reportPath,
    results,
    summary: {
      failed: failed.length,
      passed: results.length - failed.length,
      total: results.length
    }
  };

  await fs.mkdir(path.dirname(reportPath), { recursive: true });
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
