import fs from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const localExamplePath = path.join(rootDir, ".env.example");
const productionExamplePath = path.join(rootDir, ".env.production.example");
const reportPath = path.join(rootDir, "work", "enterprise-production-config-contract-report.json");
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
const checkCurrentEnv = process.argv.includes("--current-env");

const requiredDocumentedKeys = [
  "AI_DEFAULT_MEDIA_PROVIDER",
  "AI_DEFAULT_TEXT_PROVIDER",
  "AI_PROVIDER_CIRCUIT_FAILURE_THRESHOLD",
  "AI_PROVIDER_CIRCUIT_OPEN_MS",
  "AI_PROVIDER_CIRCUIT_WINDOW_MS",
  "AI_PROVIDER_FAILOVER_ENABLED",
  "AI_PROVIDER_FAILOVER_MAX_ATTEMPTS",
  "AI_PROVIDER_ORDER",
  "AI_PROVIDER_TIMEOUT_MS",
  "LAUNCH_SLA_MONITOR_TIMEOUT_MS",
  "ALLOW_DEMO_GENERATION",
  "ALLOW_ROLE_OVERRIDE",
  "APP_ENV",
  "CLOUDFLARE_ENV",
  "CORS_ALLOWED_ORIGINS",
  "DATABASE_BACKUP_ENCRYPTION_KEY",
  "DATABASE_BACKUP_RETENTION_DAYS",
  "DATABASE_BACKUP_URL",
  "DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES",
  "DATABASE_PITR_ENABLED",
  "DATABASE_PITR_RPO_MINUTES",
  "DATABASE_PITR_RTO_MINUTES",
  "DATABASE_RESTORE_URL",
  "DATABASE_RESTORE_DRILL_CADENCE_DAYS",
  "DATABASE_ROLE_DRILL_URL",
  "DATABASE_SSL",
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
  "ENTERPRISE_EVIDENCE_TENANT_ID",
  "ENTERPRISE_INTEGRATION_ALLOWED_HOSTS",
  "ENTERPRISE_RUNTIME_TENANT_ID",
  "EXPO_PUBLIC_API_BASE_URL",
  "EXPO_PUBLIC_APP_NAME",
  "EXPO_PUBLIC_ENTERPRISE_ACTOR_ID",
  "EXPO_PUBLIC_ENTERPRISE_SESSION_ID",
  "EXPO_PUBLIC_ENTERPRISE_TENANT_ID",
  "FAL_KEY",
  "NODE_ENV",
  "OPENAI_API_KEY",
  "OPENAI_MODEL",
  "PORT",
  "RATE_LIMIT_MAX",
  "RATE_LIMIT_WINDOW_MS",
  "REQUIRE_ENTERPRISE_SESSION",
  "REQUIRE_DB_ROLE_DRILL",
  "REQUIRE_TENANT_HEADER"
];

const productionRequiredKeys = [
  "AI_DEFAULT_MEDIA_PROVIDER",
  "AI_DEFAULT_TEXT_PROVIDER",
  "AI_PROVIDER_CIRCUIT_FAILURE_THRESHOLD",
  "AI_PROVIDER_CIRCUIT_OPEN_MS",
  "AI_PROVIDER_CIRCUIT_WINDOW_MS",
  "AI_PROVIDER_FAILOVER_ENABLED",
  "AI_PROVIDER_FAILOVER_MAX_ATTEMPTS",
  "AI_PROVIDER_ORDER",
  "AI_PROVIDER_TIMEOUT_MS",
  "LAUNCH_SLA_MONITOR_TIMEOUT_MS",
  "APP_ENV",
  "CLOUDFLARE_ENV",
  "CORS_ALLOWED_ORIGINS",
  "DATABASE_BACKUP_ENCRYPTION_KEY",
  "DATABASE_BACKUP_RETENTION_DAYS",
  "DATABASE_BACKUP_URL",
  "DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES",
  "DATABASE_PITR_ENABLED",
  "DATABASE_PITR_RPO_MINUTES",
  "DATABASE_PITR_RTO_MINUTES",
  "DATABASE_RESTORE_URL",
  "DATABASE_RESTORE_DRILL_CADENCE_DAYS",
  "DATABASE_ROLE_DRILL_URL",
  "DATABASE_SSL",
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
  "ENTERPRISE_INTEGRATION_ALLOWED_HOSTS",
  "ENTERPRISE_RUNTIME_TENANT_ID",
  "EXPO_PUBLIC_API_BASE_URL",
  "FAL_KEY",
  "NODE_ENV",
  "OPENAI_API_KEY",
  "OPENAI_MODEL",
  "REQUIRE_ENTERPRISE_SESSION",
  "REQUIRE_DB_ROLE_DRILL",
  "REQUIRE_TENANT_HEADER"
];

const secretKeys = new Set([
  "DATABASE_BACKUP_ENCRYPTION_KEY",
  "DATABASE_BACKUP_URL",
  "DATABASE_RESTORE_URL",
  "DATABASE_ROLE_DRILL_URL",
  "DATABASE_MIGRATION_URL",
  "DATABASE_URL",
  "ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET",
  "FAL_KEY",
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

function isDatabaseRoleName(value) {
  return /^[a-z_][a-z0-9_]{2,62}$/.test(value.trim());
}

function isTenantExternalKey(value) {
  return /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{1,127}$/.test(value.trim());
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
    env.DEPLOYMENT_TARGET === "cloudflare" && env.CLOUDFLARE_ENV === "production",
    {
      keys: ["DEPLOYMENT_TARGET", "CLOUDFLARE_ENV"]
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
  pushResult(
    results,
    `${options.sourceName}-database-ssl`,
    `${options.sourceName} requires TLS database connections`,
    boolIsEnabled(env.DATABASE_SSL ?? "") && boolIsEnabled(env.DATABASE_SSL_REJECT_UNAUTHORIZED ?? ""),
    {
      keys: ["DATABASE_SSL", "DATABASE_SSL_REJECT_UNAUTHORIZED"]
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
  const roleDrillUrlIsPrivileged =
    options.allowPlaceholders && isPlaceholder(env.DATABASE_ROLE_DRILL_URL ?? "")
      ? true
      : Boolean(roleDrillUrlUsername) && !Object.values(roleValues).includes(roleDrillUrlUsername);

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
    `${options.sourceName}-database-role-drill-admin-boundary`,
    `${options.sourceName} binds DATABASE_ROLE_DRILL_URL to a separate verification-capable database role`,
    roleDrillUrlIsPrivileged,
    {
      keys: ["DATABASE_ROLE_DRILL_URL"],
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
    `${options.sourceName} requires tenant and enterprise session headers`,
    boolIsEnabled(env.REQUIRE_TENANT_HEADER ?? "") && boolIsEnabled(env.REQUIRE_ENTERPRISE_SESSION ?? ""),
    {
      keys: ["REQUIRE_TENANT_HEADER", "REQUIRE_ENTERPRISE_SESSION"]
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
  const unknownProviders = providerOrder.filter((provider) => !["openai", "fal"].includes(provider));

  pushResult(
    results,
    `${options.sourceName}-ai-provider-order`,
    `${options.sourceName} registers approved AI providers`,
    providerOrder.includes("openai") && providerOrder.includes("fal") && unknownProviders.length === 0,
    {
      key: "AI_PROVIDER_ORDER",
      unknownProviders
    }
  );
  pushResult(
    results,
    `${options.sourceName}-ai-defaults`,
    `${options.sourceName} routes text to OpenAI and media to fal.ai`,
    env.AI_DEFAULT_TEXT_PROVIDER === "openai" && env.AI_DEFAULT_MEDIA_PROVIDER === "fal",
    {
      keys: ["AI_DEFAULT_TEXT_PROVIDER", "AI_DEFAULT_MEDIA_PROVIDER"]
    }
  );

  const aiProviderResilienceKeys = [
    "AI_PROVIDER_TIMEOUT_MS",
    "AI_PROVIDER_CIRCUIT_FAILURE_THRESHOLD",
    "AI_PROVIDER_CIRCUIT_WINDOW_MS",
    "AI_PROVIDER_CIRCUIT_OPEN_MS"
  ];
  const invalidAiProviderResilienceKeys = aiProviderResilienceKeys.filter(
    (key) => !isPositiveInteger(env[key] ?? "")
  );

  pushResult(
    results,
    `${options.sourceName}-ai-provider-resilience-policy`,
    `${options.sourceName} sets positive timeout and circuit-breaker policy for AI providers`,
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
  const source = await fs.readFile(runtimeBackendPath, "utf8");
  const requiredTokens = [
    "isEnterpriseProductionRuntime",
    "APP_ENV",
    "CLOUDFLARE_ENV",
    "DEPLOYMENT_TARGET",
    "NODE_ENV",
    "backend !== \"postgres\"",
    "enterprise production runtime"
  ];
  const missingTokens = requiredTokens.filter((token) => !source.includes(token));

  pushResult(
    results,
    "runtime-postgres-authority-guard",
    "Runtime fails closed if enterprise production uses file-backed state",
    missingTokens.length === 0,
    {
      file: "server/enterprise/enterpriseRuntimeBackend.ts",
      missingTokens
    }
  );
}

async function validateStateStoreBackendGuard(results) {
  const source = await fs.readFile(stateStorePath, "utf8");
  const requiredTokens = [
    "resolveEnterpriseStateBackend",
    "EnterpriseRuntimeEnvironment",
    "environment = process.env",
    "assertFileStateBackendAllowed",
    "assertFileStateBackendAllowed();"
  ];
  const missingTokens = requiredTokens.filter((token) => !source.includes(token));

  pushResult(
    results,
    "state-store-postgres-authority-guard",
    "File state store cannot bypass enterprise production PostgreSQL authority",
    missingTokens.length === 0,
    {
      file: "server/enterprise/enterpriseStateStore.ts",
      missingTokens
    }
  );
}

async function main() {
  const results = [];
  const localExample = await readEnvFile(localExamplePath);

  validateDocumentedKeys(results, localExample, "local-example");
  validateLocalExample(results, localExample);
  validateNoPublicSecrets(results, localExample, "local-example");
  await validateRuntimeBackendGuard(results);
  await validateStateStoreBackendGuard(results);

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
