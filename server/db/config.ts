import { X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";

export interface DatabaseRuntimeConfigEnv {
  DATABASE_BACKUP_URL?: string;
  DATABASE_MIGRATION_URL?: string;
  DATABASE_PRODUCT_DATABASE_NAME?: string;
  DATABASE_RESTORE_ADMIN_URL?: string;
  DATABASE_RESTORE_URL?: string;
  DATABASE_ROLE_DRILL_URL?: string;
  DATABASE_CA_CERT?: string;
  DATABASE_CA_CERT_PATH?: string;
  DATABASE_SSL_CA_CERT?: string;
  DATABASE_SSL_CA_CERT_PATH?: string;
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
  DB_BACKUP_ROLE?: string;
  DB_MIGRATION_ROLE?: string;
  DB_OWNER_ROLE?: string;
  DB_POOL_MAX?: string;
  DB_RESTORE_ROLE?: string;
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
  ssl: false | { ca?: string; rejectUnauthorized: boolean };
  statementTimeoutMs: number;
}

type DatabaseConnectionPurpose = "backup" | "runtime" | "migration" | "role_drill";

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

function normalizeCertificate(value: string): string {
  return value.replace(/\\n/g, "\n");
}

function validateCertificateBundle(value: string, source: string, errors: string[]): string | undefined {
  const certificateMatches = value.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g);

  if (!certificateMatches?.length) {
    errors.push(`${source} must contain at least one PEM encoded certificate.`);
    return undefined;
  }

  for (const certificate of certificateMatches) {
    try {
      new X509Certificate(certificate);
    } catch (error) {
      errors.push(
        `${source} contains an invalid PEM certificate: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
      return undefined;
    }
  }

  return value;
}

function parseSslCaCertificate(
  env: DatabaseRuntimeConfigEnv,
  errors: string[]
): string | undefined {
  const inlineCertificate =
    env.DATABASE_CA_CERT?.trim() || env.DATABASE_SSL_CA_CERT?.trim();

  if (inlineCertificate) {
    return validateCertificateBundle(
      normalizeCertificate(inlineCertificate),
      env.DATABASE_CA_CERT?.trim() ? "DATABASE_CA_CERT" : "DATABASE_SSL_CA_CERT",
      errors
    );
  }

  const certificatePath =
    env.DATABASE_CA_CERT_PATH?.trim() || env.DATABASE_SSL_CA_CERT_PATH?.trim();

  if (!certificatePath) {
    return undefined;
  }

  try {
    return validateCertificateBundle(
      readFileSync(certificatePath, "utf8"),
      env.DATABASE_CA_CERT_PATH?.trim() ? "DATABASE_CA_CERT_PATH" : "DATABASE_SSL_CA_CERT_PATH",
      errors
    );
  } catch (error) {
    errors.push(
      `${env.DATABASE_CA_CERT_PATH?.trim() ? "DATABASE_CA_CERT_PATH" : "DATABASE_SSL_CA_CERT_PATH"} could not be read: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
    return undefined;
  }
}

function postgresUrlUsername(databaseUrl: string): string | undefined {
  try {
    const parsed = new URL(databaseUrl);
    return parsed.username ? decodeURIComponent(parsed.username) : undefined;
  } catch {
    return undefined;
  }
}

function postgresUrlDatabaseName(databaseUrl: string): string | undefined {
  try {
    const parsed = new URL(databaseUrl);
    return parsed.pathname.replace(/^\/+/, "") || undefined;
  } catch {
    return undefined;
  }
}

function postgresUrlHostname(databaseUrl: string): string | undefined {
  try {
    const parsed = new URL(databaseUrl);
    return parsed.hostname || undefined;
  } catch {
    return undefined;
  }
}

function isLocalPostgresHost(hostname: string | undefined): boolean {
  return Boolean(hostname && ["127.0.0.1", "localhost", "::1"].includes(hostname));
}

function parseSslConfig(
  databaseUrl: string,
  env: DatabaseRuntimeConfigEnv,
  errors: string[]
): DatabaseRuntimeConfig["ssl"] {
  const raw = env.DATABASE_SSL?.trim().toLowerCase();
  const hostname = postgresUrlHostname(databaseUrl);
  const isLocalHost = isLocalPostgresHost(hostname);
  const sslDisabled = !raw || ["0", "false", "no", "disable"].includes(raw);

  if (sslDisabled && !isLocalHost) {
    errors.push("Remote PostgreSQL connections must enable DATABASE_SSL.");
  }

  if (sslDisabled) {
    return false;
  }

  if (
    !isLocalHost &&
    env.DATABASE_SSL_REJECT_UNAUTHORIZED?.trim().toLowerCase() === "false"
  ) {
    errors.push(
      "Remote PostgreSQL connections cannot set DATABASE_SSL_REJECT_UNAUTHORIZED=false."
    );
  }

  const config: { ca?: string; rejectUnauthorized: boolean } = {
    rejectUnauthorized: env.DATABASE_SSL_REJECT_UNAUTHORIZED?.trim().toLowerCase() !== "false"
  };
  const ca = parseSslCaCertificate(env, errors);

  if (ca) {
    config.ca = ca;
  } else if (!isLocalHost) {
    errors.push(
      "Remote PostgreSQL connections require DATABASE_CA_CERT or DATABASE_SSL_CA_CERT."
    );
  }

  return config;
}

function isSafePostgresDatabaseName(value: string): boolean {
  return /^[A-Za-z_][A-Za-z0-9_-]{0,62}$/.test(value);
}

function configuredRoleNames(env: DatabaseRuntimeConfigEnv): Record<string, string> {
  return Object.fromEntries(
    [
      ["backup", env.DB_BACKUP_ROLE],
      ["migration", env.DB_MIGRATION_ROLE],
      ["owner", env.DB_OWNER_ROLE],
      ["restore", env.DB_RESTORE_ROLE],
      ["runtime", env.DB_RUNTIME_ROLE]
    ].flatMap(([purpose, value]) => {
      const roleName = value?.trim();
      return roleName ? [[purpose, roleName]] : [];
    })
  );
}

function duplicateRoleAssignments(roleNames: Record<string, string>): string[] {
  const assignments = new Map<string, string[]>();

  for (const [purpose, roleName] of Object.entries(roleNames)) {
    assignments.set(roleName, [...(assignments.get(roleName) ?? []), purpose]);
  }

  return Array.from(assignments.entries())
    .filter(([, purposes]) => purposes.length > 1)
    .map(([roleName, purposes]) => `${roleName} (${purposes.sort().join(", ")})`);
}

function rolePurposeLabel(purpose: DatabaseConnectionPurpose): string {
  return purpose === "role_drill" ? "role drill" : purpose;
}

function connectionUrlLabel(purpose: DatabaseConnectionPurpose): string {
  if (purpose === "backup") {
    return "DATABASE_BACKUP_URL";
  }

  if (purpose === "migration") {
    return "DATABASE_MIGRATION_URL";
  }

  if (purpose === "role_drill") {
    return "DATABASE_ROLE_DRILL_URL";
  }

  return "DATABASE_URL";
}

function validateDatabaseProductBoundary(input: {
  databaseUrl: string;
  env: DatabaseRuntimeConfigEnv;
  errors: string[];
  purpose: DatabaseConnectionPurpose;
}): void {
  const expectedDatabaseName = input.env.DATABASE_PRODUCT_DATABASE_NAME?.trim();

  if (!expectedDatabaseName || !input.databaseUrl) {
    return;
  }

  if (!isSafePostgresDatabaseName(expectedDatabaseName)) {
    input.errors.push("DATABASE_PRODUCT_DATABASE_NAME must be a bounded PostgreSQL database name.");
    return;
  }

  const actualDatabaseName = postgresUrlDatabaseName(input.databaseUrl);

  if (!actualDatabaseName) {
    input.errors.push(
      `${connectionUrlLabel(input.purpose)} must include a PostgreSQL database name for product boundary checks.`
    );
    return;
  }

  if (actualDatabaseName !== expectedDatabaseName) {
    input.errors.push(
      `${connectionUrlLabel(input.purpose)} must target ${expectedDatabaseName}; Digentra Classroom cannot share a logical database with another Digentra product.`
    );
  }
}

function validateDatabaseRoleIsolation(input: {
  databaseUrl: string;
  env: DatabaseRuntimeConfigEnv;
  errors: string[];
  purpose: DatabaseConnectionPurpose;
}): void {
  if (!input.databaseUrl) {
    return;
  }

  const roleNames = configuredRoleNames(input.env);
  const duplicates = duplicateRoleAssignments(roleNames);

  if (duplicates.length) {
    input.errors.push(`DB role variables must be distinct: ${duplicates.join("; ")}.`);
  }

  const urlUsername = postgresUrlUsername(input.databaseUrl);

  if (!urlUsername) {
    input.errors.push(
      `${connectionUrlLabel(input.purpose)} must include a PostgreSQL username for role isolation checks.`
    );
    return;
  }

  const expectedRoleByPurpose: Partial<Record<DatabaseConnectionPurpose, string | undefined>> = {
    backup: roleNames.backup,
    migration: roleNames.migration,
    runtime: roleNames.runtime
  };
  const expectedRole = expectedRoleByPurpose[input.purpose];

  if (expectedRole && urlUsername !== expectedRole) {
    input.errors.push(
      `${connectionUrlLabel(input.purpose)} must authenticate as ${expectedRole}.`
    );
  }

  const forbiddenPurposes = Object.entries(roleNames)
    .filter(([purpose]) => {
      if (input.purpose === "runtime") {
        return purpose !== "runtime";
      }

      if (input.purpose === "migration") {
        return purpose !== "migration";
      }

      if (input.purpose === "backup") {
        return purpose !== "backup";
      }

      return ["backup", "migration", "owner", "restore", "runtime"].includes(purpose);
    })
    .filter(([, roleName]) => roleName === urlUsername)
    .map(([purpose]) => purpose);

  if (forbiddenPurposes.length) {
    input.errors.push(
      `${connectionUrlLabel(input.purpose)} for ${rolePurposeLabel(
        input.purpose
      )} cannot authenticate as ${forbiddenPurposes.sort().join("/")} role ${urlUsername}.`
    );
  }
}

export function loadDatabaseRuntimeConfig(
  env: NodeJS.ProcessEnv & DatabaseRuntimeConfigEnv = process.env,
  purpose: DatabaseConnectionPurpose = "runtime"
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
    ssl: parseSslConfig(databaseUrl || "", env, errors),
    statementTimeoutMs: parsePositiveIntegerEnv(
      env,
      "DB_STATEMENT_TIMEOUT_MS",
      30_000,
      errors
    )
  } satisfies DatabaseRuntimeConfig;

  validateDatabaseRoleIsolation({
    databaseUrl: config.databaseUrl,
    env,
    errors,
    purpose
  });
  validateDatabaseProductBoundary({
    databaseUrl: config.databaseUrl,
    env,
    errors,
    purpose
  });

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
  }, "migration");
}

export function loadDatabaseBackupConfig(
  env: NodeJS.ProcessEnv & DatabaseRuntimeConfigEnv = process.env
): DatabaseRuntimeConfig {
  const backupUrl = env.DATABASE_BACKUP_URL?.trim() || env.DATABASE_URL?.trim();
  const applicationName = env.DB_APPLICATION_NAME?.trim()
    ? `${env.DB_APPLICATION_NAME.trim()}-backup-inventory`
    : "digentra-classroom-api-backup-inventory";

  return loadDatabaseRuntimeConfig({
    ...env,
    DATABASE_URL: backupUrl,
    DB_APPLICATION_NAME: applicationName
  }, "backup");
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
  }, "role_drill");
}
