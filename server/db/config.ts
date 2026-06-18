export interface DatabaseRuntimeConfigEnv {
  DATABASE_MIGRATION_URL?: string;
  DATABASE_ROLE_DRILL_URL?: string;
  DATABASE_URL?: string;
  DATABASE_SSL?: string;
  DATABASE_SSL_REJECT_UNAUTHORIZED?: string;
  DB_APPLICATION_NAME?: string;
  DB_CONNECTION_TIMEOUT_MS?: string;
  DB_IDLE_TIMEOUT_MS?: string;
  DB_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS?: string;
  DB_LOCK_TIMEOUT_MS?: string;
  DB_MIGRATION_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS?: string;
  DB_MIGRATION_LOCK_TIMEOUT_MS?: string;
  DB_MIGRATION_STATEMENT_TIMEOUT_MS?: string;
  DB_MIGRATION_ROLE?: string;
  DB_OWNER_ROLE?: string;
  DB_POOL_MAX?: string;
  DB_RUNTIME_ROLE?: string;
  DB_STATEMENT_TIMEOUT_MS?: string;
}

export interface DatabaseRuntimeConfig {
  applicationName: string;
  connectionTimeoutMs: number;
  databaseUrl: string;
  idleInTransactionSessionTimeoutMs: number;
  idleTimeoutMs: number;
  lockTimeoutMs: number;
  maxConnections: number;
  ssl: false | { rejectUnauthorized: boolean };
  statementTimeoutMs: number;
}

function parsePositiveIntegerEnv(
  env: DatabaseRuntimeConfigEnv,
  key: keyof DatabaseRuntimeConfigEnv,
  fallback: number,
  errors: string[]
): number {
  const raw = env[key]?.trim();

  if (!raw) {
    return fallback;
  }

  const value = Number(raw);

  if (!Number.isInteger(value) || value < 1) {
    errors.push(`${key} must be a positive integer.`);
    return fallback;
  }

  return value;
}

function parseSslConfig(env: DatabaseRuntimeConfigEnv): DatabaseRuntimeConfig["ssl"] {
  const raw = env.DATABASE_SSL?.trim().toLowerCase();

  if (!raw || ["0", "false", "no", "disable"].includes(raw)) {
    return false;
  }

  return {
    rejectUnauthorized: env.DATABASE_SSL_REJECT_UNAUTHORIZED?.trim().toLowerCase() !== "false"
  };
}

export function loadDatabaseRuntimeConfig(
  env: NodeJS.ProcessEnv & DatabaseRuntimeConfigEnv = process.env
): DatabaseRuntimeConfig {
  const errors: string[] = [];
  const databaseUrl = env.DATABASE_URL?.trim();

  if (!databaseUrl) {
    errors.push("DATABASE_URL is required for PostgreSQL-backed enterprise runtime.");
  }

  const config = {
    applicationName: env.DB_APPLICATION_NAME?.trim() || "digentra-classroom-api",
    connectionTimeoutMs: parsePositiveIntegerEnv(
      env,
      "DB_CONNECTION_TIMEOUT_MS",
      5_000,
      errors
    ),
    databaseUrl: databaseUrl || "",
    idleInTransactionSessionTimeoutMs: parsePositiveIntegerEnv(
      env,
      "DB_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS",
      60_000,
      errors
    ),
    idleTimeoutMs: parsePositiveIntegerEnv(env, "DB_IDLE_TIMEOUT_MS", 30_000, errors),
    lockTimeoutMs: parsePositiveIntegerEnv(env, "DB_LOCK_TIMEOUT_MS", 5_000, errors),
    maxConnections: parsePositiveIntegerEnv(env, "DB_POOL_MAX", 10, errors),
    ssl: parseSslConfig(env),
    statementTimeoutMs: parsePositiveIntegerEnv(
      env,
      "DB_STATEMENT_TIMEOUT_MS",
      30_000,
      errors
    )
  } satisfies DatabaseRuntimeConfig;

  if (errors.length > 0) {
    throw new Error(`Invalid database runtime configuration:\n- ${errors.join("\n- ")}`);
  }

  return config;
}

export function loadDatabaseMigrationConfig(
  env: NodeJS.ProcessEnv & DatabaseRuntimeConfigEnv = process.env
): DatabaseRuntimeConfig {
  const migrationUrl = env.DATABASE_MIGRATION_URL?.trim() || env.DATABASE_URL?.trim();
  const applicationName = env.DB_APPLICATION_NAME?.trim()
    ? `${env.DB_APPLICATION_NAME.trim()}-migrate`
    : "digentra-classroom-api-migrate";

  return loadDatabaseRuntimeConfig({
    ...env,
    DATABASE_URL: migrationUrl,
    DB_APPLICATION_NAME: applicationName,
    DB_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS:
      env.DB_MIGRATION_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS?.trim() ||
      env.DB_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS,
    DB_LOCK_TIMEOUT_MS: env.DB_MIGRATION_LOCK_TIMEOUT_MS?.trim() || env.DB_LOCK_TIMEOUT_MS,
    DB_STATEMENT_TIMEOUT_MS:
      env.DB_MIGRATION_STATEMENT_TIMEOUT_MS?.trim() || env.DB_STATEMENT_TIMEOUT_MS
  });
}

export function loadDatabaseRoleDrillConfig(
  env: NodeJS.ProcessEnv & DatabaseRuntimeConfigEnv = process.env
): DatabaseRuntimeConfig {
  const roleDrillUrl = env.DATABASE_ROLE_DRILL_URL?.trim() || env.DATABASE_URL?.trim();
  const applicationName = env.DB_APPLICATION_NAME?.trim()
    ? `${env.DB_APPLICATION_NAME.trim()}-role-drill`
    : "digentra-classroom-api-role-drill";

  return loadDatabaseRuntimeConfig({
    ...env,
    DATABASE_URL: roleDrillUrl,
    DB_APPLICATION_NAME: applicationName
  });
}
