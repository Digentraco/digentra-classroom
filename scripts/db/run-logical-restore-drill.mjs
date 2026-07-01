import { createDecipheriv, createHash, X509Certificate } from "node:crypto";
import { Buffer } from "node:buffer";
import { createReadStream, createWriteStream, readFileSync } from "node:fs";
import fs from "node:fs/promises";
import { performance } from "node:perf_hooks";
import { spawn } from "node:child_process";
import { pipeline } from "node:stream/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import pg from "pg";
import { buildReleaseProvenance } from "../lib/releaseProvenance.mjs";

const { Client } = pg;

const rootDir = process.cwd();
const defaultOutputDir = path.join(rootDir, "work", "database-restore-drills");
const defaultMigrationDir = path.join(rootDir, "server", "db", "migrations");
const redactedValue = "[redacted]";
const postgresUrlPattern = /\bpostgres(?:ql)?:\/\/[^\s"',)]+/gi;
const secretAssignmentPattern =
  /\b((?:DATABASE(?:_[A-Z0-9]+)?_URL|DATABASE_BACKUP_ENCRYPTION_KEY|PGPASSWORD|PASSWORD|SECRET|TOKEN|API_KEY))=([^\s"',)]+)/gi;
const absolutePathPattern = /(?:[A-Za-z]:\\|\/(?:Users|private|var\/folders|tmp|repo)\/)[^\s"',)]*/g;
const enterpriseTenantStatuses = new Set(["implementation", "active", "suspended"]);
const enterpriseTenantPlans = new Set(["pilot", "school", "district", "enterprise"]);
const tenantSampleId = Symbol("tenantSampleId");

export function isProductionRestoreMode(env = process.env) {
  return env.APP_ENV === "production" || env.NODE_ENV === "production";
}

export function parseRestoreDrillArgs(argv = process.argv.slice(2), env = process.env) {
  const productionMode = isProductionRestoreMode(env);
  const args = {
    backupFilePath: undefined,
    backupOutputDir: undefined,
    createBackup: false,
    driver: env.DATABASE_RESTORE_DRIVER || env.DATABASE_BACKUP_DRIVER || "auto",
    keepDatabase: false,
    manifestPath: undefined,
    outputDir: defaultOutputDir,
    requireEncryptedBackup: productionMode,
    targetDatabase: undefined
  };
  let backupOutputDirExplicit = false;

  for (const arg of argv) {
    if (arg === "--create-backup") {
      args.createBackup = true;
    } else if (arg === "--keep-database") {
      args.keepDatabase = true;
    } else if (arg === "--require-encrypted-backup") {
      args.requireEncryptedBackup = true;
    } else if (arg === "--allow-plaintext-backup") {
      args.requireEncryptedBackup = false;
    } else if (arg.startsWith("--backup-file=")) {
      args.backupFilePath = path.resolve(rootDir, arg.slice("--backup-file=".length));
    } else if (arg.startsWith("--backup-output-dir=")) {
      args.backupOutputDir = path.resolve(rootDir, arg.slice("--backup-output-dir=".length));
      backupOutputDirExplicit = true;
    } else if (arg.startsWith("--driver=")) {
      args.driver = arg.slice("--driver=".length);
    } else if (arg.startsWith("--manifest=")) {
      args.manifestPath = path.resolve(rootDir, arg.slice("--manifest=".length));
    } else if (arg.startsWith("--output-dir=")) {
      args.outputDir = path.resolve(rootDir, arg.slice("--output-dir=".length));
    } else if (arg.startsWith("--target-database=")) {
      args.targetDatabase = arg.slice("--target-database=".length);
    }
  }

  if (!backupOutputDirExplicit) {
    args.backupOutputDir = path.join(args.outputDir, "backups");
  }

  return args;
}

export function assertRestoreDrillSafety(args, env = process.env) {
  if (!isProductionRestoreMode(env)) {
    return;
  }

  if (args.keepDatabase) {
    throw new Error("--keep-database is not allowed in production restore drill mode.");
  }

  if (args.createBackup) {
    throw new Error("Production restore drills must use an existing encrypted backup manifest.");
  }

  if (!args.requireEncryptedBackup) {
    throw new Error("--allow-plaintext-backup is not allowed in production restore drill mode.");
  }
}

function normalizeCertificate(value) {
  return value.replace(/\\n/g, "\n");
}

function validateCertificateBundle(value, source) {
  const certificateMatches = value.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g);

  if (!certificateMatches?.length) {
    throw new Error(`${source} must contain at least one PEM encoded certificate.`);
  }

  for (const certificate of certificateMatches) {
    try {
      new X509Certificate(certificate);
    } catch (error) {
      throw new Error(
        `${source} contains an invalid PEM certificate: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
  }

  return value;
}

function postgresUrlHostname(value) {
  try {
    const parsed = new URL(value);
    return parsed.hostname || undefined;
  } catch {
    return undefined;
  }
}

function isLocalPostgresHost(hostname) {
  return Boolean(hostname && ["127.0.0.1", "localhost", "::1"].includes(hostname));
}

function readRestoreDrillCaCertificate(env) {
  const inlineCertificate =
    env.DATABASE_CA_CERT?.trim() || env.DATABASE_SSL_CA_CERT?.trim();

  if (inlineCertificate) {
    return validateCertificateBundle(
      normalizeCertificate(inlineCertificate),
      env.DATABASE_CA_CERT?.trim() ? "DATABASE_CA_CERT" : "DATABASE_SSL_CA_CERT"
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
      env.DATABASE_CA_CERT_PATH?.trim() ? "DATABASE_CA_CERT_PATH" : "DATABASE_SSL_CA_CERT_PATH"
    );
  } catch (error) {
    if (error instanceof Error && /CERTIFICATE/.test(error.message)) {
      throw error;
    }

    throw new Error(
      `${env.DATABASE_CA_CERT_PATH?.trim() ? "DATABASE_CA_CERT_PATH" : "DATABASE_SSL_CA_CERT_PATH"} could not be read: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }
}

export function parseRestoreDrillSslConfig(databaseUrl, env = process.env) {
  const raw = env.DATABASE_SSL?.trim().toLowerCase();
  const hostname = postgresUrlHostname(databaseUrl);
  const isLocalHost = isLocalPostgresHost(hostname);
  const sslDisabled = !raw || ["0", "false", "no", "disable"].includes(raw);

  if (sslDisabled && !isLocalHost) {
    throw new Error("Remote PostgreSQL restore drill connections must enable DATABASE_SSL.");
  }

  if (sslDisabled) {
    return false;
  }

  if (!isLocalHost && env.DATABASE_SSL_REJECT_UNAUTHORIZED?.trim().toLowerCase() === "false") {
    throw new Error(
      "Remote PostgreSQL restore drill connections cannot set DATABASE_SSL_REJECT_UNAUTHORIZED=false."
    );
  }

  const config = {
    rejectUnauthorized: env.DATABASE_SSL_REJECT_UNAUTHORIZED?.trim().toLowerCase() !== "false"
  };
  const ca = readRestoreDrillCaCertificate(env);

  if (ca) {
    config.ca = ca;
  } else if (!isLocalHost) {
    throw new Error(
      "Remote PostgreSQL restore drill connections require DATABASE_CA_CERT or DATABASE_SSL_CA_CERT."
    );
  }

  return config;
}

function restoreUrl(env = process.env) {
  const dedicatedUrl = env.DATABASE_RESTORE_URL?.trim();
  const value =
    dedicatedUrl ||
    env.DATABASE_MIGRATION_URL?.trim() ||
    env.DATABASE_URL?.trim();

  if (isProductionRestoreMode(env) && !dedicatedUrl) {
    throw new Error("DATABASE_RESTORE_URL is required for production logical restore drills.");
  }

  if (!value) {
    throw new Error("DATABASE_RESTORE_URL or DATABASE_URL is required for logical restore drills.");
  }

  return value;
}

function postgresUrlUsername(value) {
  try {
    const parsed = new URL(value);
    return parsed.username ? decodeURIComponent(parsed.username) : undefined;
  } catch {
    return undefined;
  }
}

export function resolveRestoreDrillConnectionUrls(env = process.env) {
  const restoreConnectionUrl = restoreUrl(env);
  const configuredRestoreRole = env.DB_RESTORE_ROLE?.trim();
  const restoreUsername = postgresUrlUsername(restoreConnectionUrl);
  const restoreRole = configuredRestoreRole || restoreUsername;
  const configuredAdminUrl = env.DATABASE_RESTORE_ADMIN_URL?.trim();
  const adminUrl = configuredAdminUrl || restoreConnectionUrl;
  const adminUsername = postgresUrlUsername(adminUrl);

  if (isProductionRestoreMode(env)) {
    if (!configuredAdminUrl) {
      throw new Error(
        "DATABASE_RESTORE_ADMIN_URL is required for production restore drills so the restore role does not need CREATEDB."
      );
    }

    if (!restoreRole) {
      throw new Error(
        "DB_RESTORE_ROLE or a DATABASE_RESTORE_URL username is required for production restore drill ownership."
      );
    }

    if (!adminUsername) {
      throw new Error(
        "DATABASE_RESTORE_ADMIN_URL must include a PostgreSQL username for production restore drills."
      );
    }

    if (restoreUsername && configuredRestoreRole && restoreUsername !== configuredRestoreRole) {
      throw new Error("DATABASE_RESTORE_URL must authenticate as DB_RESTORE_ROLE.");
    }

    if (adminUsername === restoreRole) {
      throw new Error(
        "DATABASE_RESTORE_ADMIN_URL must not authenticate as the restore role."
      );
    }

    if (adminUrl === restoreConnectionUrl) {
      throw new Error("DATABASE_RESTORE_ADMIN_URL must be distinct from DATABASE_RESTORE_URL.");
    }
  }

  return {
    adminUrl,
    restoreRole,
    restoreUrl: restoreConnectionUrl
  };
}

export function restoreEvidenceReadConnection(databaseName, env = process.env) {
  const backupUrl = env.DATABASE_BACKUP_URL?.trim();

  if (!backupUrl) {
    if (isProductionRestoreMode(env)) {
      throw new Error(
        "DATABASE_BACKUP_URL is required for production restore drill evidence reads."
      );
    }

    return {
      readRole: undefined,
      readUrl: undefined
    };
  }

  return {
    readRole: postgresUrlUsername(backupUrl),
    readUrl: databaseUrlForName(backupUrl, databaseName)
  };
}

export function redactRestoreDrillText(value) {
  return String(value ?? "")
    .replace(secretAssignmentPattern, (_match, key) => `${key}=${redactedValue}`)
    .replace(postgresUrlPattern, redactedValue)
    .replace(absolutePathPattern, redactedValue);
}

export function restoreDrillEvidencePath(filePath) {
  const resolvedPath = path.resolve(rootDir, filePath);
  const relativePath = path.relative(rootDir, resolvedPath);

  if (!relativePath || relativePath.startsWith("..") || path.isAbsolute(relativePath)) {
    return path.join("external", path.basename(filePath)).split(path.sep).join("/");
  }

  return relativePath.split(path.sep).join("/");
}

export function restoreDrillDatabaseSummary(urlValue) {
  const parsed = new URL(urlValue);
  const databaseName = parsed.pathname.replace(/^\//, "");

  return {
    database: databaseName.startsWith("digentra_restore_drill_")
      ? "digentra_restore_drill_[redacted]"
      : redactedValue,
    host: redactedValue,
    port: parsed.port ? redactedValue : undefined,
    username: redactedValue
  };
}

function databaseUrlForName(baseUrl, databaseName) {
  const parsed = new URL(baseUrl);
  parsed.pathname = `/${databaseName}`;

  return parsed.toString();
}

function sqlIdentifier(value) {
  return `"${value.replace(/"/g, '""')}"`;
}

function assertSafeRestoreDatabaseName(databaseName) {
  if (!/^digentra_restore_drill_[a-z0-9_]{8,40}$/.test(databaseName)) {
    throw new Error(
      "Restore drill target database must use the digentra_restore_drill_<suffix> prefix."
    );
  }
}

function generatedRestoreDatabaseName() {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).slice(2, 10);

  return `digentra_restore_drill_${timestamp}_${random}`;
}

export function restoreDatabaseProvisioningSql(databaseName, restoreRole, evidenceReadRole) {
  assertSafeRestoreDatabaseName(databaseName);

  const databaseIdentifier = sqlIdentifier(databaseName);
  const roleIdentifier = restoreRole ? sqlIdentifier(restoreRole) : undefined;
  const evidenceRoleIdentifier = evidenceReadRole ? sqlIdentifier(evidenceReadRole) : undefined;

  return {
    createDatabase: `CREATE DATABASE ${databaseIdentifier}`,
    grantEvidenceDatabaseAccess: evidenceRoleIdentifier
      ? `GRANT CONNECT ON DATABASE ${databaseIdentifier} TO ${evidenceRoleIdentifier}`
      : undefined,
    grantRestoreDatabaseAccess: roleIdentifier
      ? `GRANT CONNECT, TEMPORARY, CREATE ON DATABASE ${databaseIdentifier} TO ${roleIdentifier}`
      : undefined,
    revokePublicDatabaseAccess: `REVOKE ALL ON DATABASE ${databaseIdentifier} FROM PUBLIC`,
    targetSchemaStatements: [
      "REVOKE CREATE ON SCHEMA public FROM PUBLIC",
      "REVOKE USAGE ON SCHEMA public FROM PUBLIC",
      roleIdentifier ? `GRANT USAGE, CREATE ON SCHEMA public TO ${roleIdentifier}` : undefined,
      evidenceRoleIdentifier ? `GRANT USAGE ON SCHEMA public TO ${evidenceRoleIdentifier}` : undefined
    ].filter(Boolean)
  };
}

function runCommand(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: rootDir,
      env: {
        ...process.env,
        ...(options.env ?? {})
      },
      stdio: ["pipe", "pipe", "pipe"]
    });
    let stdout = "";
    let stderr = "";
    let settled = false;

    const fail = (error) => {
      if (!settled) {
        settled = true;
        reject(error);
      }
    };

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", fail);
    child.on("close", (code) => {
      if (settled) {
        return;
      }

      settled = true;

      if (code === 0) {
        resolve({ stderr, stdout });
      } else {
        const commandLine = redactRestoreDrillText(`${command} ${args.join(" ")}`);
        reject(new Error(`${commandLine} exited with code ${code}.\n${redactRestoreDrillText(stderr)}`));
      }
    });

    if (options.inputPath) {
      pipeline(createReadStream(options.inputPath), child.stdin).catch((error) => {
        child.kill();
        fail(error);
      });
    } else {
      child.stdin.end();
    }
  });
}

function canRun(command, args) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd: rootDir,
      stdio: "ignore"
    });

    child.on("error", () => resolve(false));
    child.on("close", (code) => resolve(code === 0));
  });
}

async function resolveDriver(requestedDriver) {
  if (requestedDriver !== "auto") {
    return requestedDriver;
  }

  if (await canRun("docker", ["compose", "exec", "-T", "postgres", "pg_restore", "--version"])) {
    return "docker";
  }

  if (await canRun("pg_restore", ["--version"])) {
    return "pg_restore";
  }

  throw new Error("Neither docker compose pg_restore nor local pg_restore is available.");
}

function pgRestoreCommand(driver, args) {
  if (driver === "docker") {
    return {
      args: ["compose", "exec", "-T", "postgres", "pg_restore", ...args],
      command: "docker"
    };
  }

  if (driver === "pg_restore") {
    return {
      args,
      command: "pg_restore"
    };
  }

  throw new Error(`Unsupported DATABASE_RESTORE_DRIVER "${driver}". Use auto, docker, or pg_restore.`);
}

function parseLastJsonObject(output) {
  const starts = [];

  for (let index = output.indexOf("{"); index !== -1; index = output.indexOf("{", index + 1)) {
    starts.push(index);
  }

  for (const start of starts.reverse()) {
    try {
      return JSON.parse(output.slice(start).trim());
    } catch {
      // Keep scanning; child commands may emit banners before JSON.
    }
  }

  return undefined;
}

async function fileDigest(filePath) {
  const hash = createHash("sha256");
  let byteSize = 0;

  for await (const chunk of createReadStream(filePath)) {
    byteSize += chunk.length;
    hash.update(chunk);
  }

  return {
    byteSize,
    sha256: hash.digest("hex")
  };
}

function deriveEncryptionKey(secret) {
  return createHash("sha256").update(secret).digest();
}

async function decryptFile(inputPath, outputPath, encryption, secret) {
  if (encryption.algorithm !== "aes-256-gcm") {
    throw new Error(`Unsupported backup encryption algorithm "${encryption.algorithm}".`);
  }

  const decipher = createDecipheriv(
    encryption.algorithm,
    deriveEncryptionKey(secret),
    Buffer.from(encryption.iv, "base64")
  );
  decipher.setAuthTag(Buffer.from(encryption.authTag, "base64"));

  await pipeline(createReadStream(inputPath), decipher, createWriteStream(outputPath, { flags: "wx" }));
}

async function createLocalBackup(args) {
  if (isProductionRestoreMode()) {
    throw new Error("Production restore drills must use an existing encrypted backup manifest.");
  }

  await fs.mkdir(args.backupOutputDir, { recursive: true });

  const backupArgs = [
    "scripts/db/create-logical-backup.mjs",
    `--output-dir=${args.backupOutputDir}`
  ];

  if (args.requireEncryptedBackup) {
    backupArgs.push("--require-encryption");
  } else {
    backupArgs.push("--keep-plaintext", "--no-require-encryption");
  }

  const result = await runCommand(process.execPath, backupArgs);
  const parsed = parseLastJsonObject(result.stdout);

  if (!parsed?.manifestPath) {
    throw new Error("Logical backup creation did not return a manifestPath.");
  }

  if (args.requireEncryptedBackup) {
    return resolveBackupFromManifest(parsed.manifestPath, args.outputDir);
  }

  if (!parsed.dumpPath) {
    throw new Error("Plaintext logical backup creation did not return dumpPath.");
  }

  return {
    backupFilePath: parsed.dumpPath,
    encryptedSource: false,
    manifestPath: parsed.manifestPath,
    source: "created-backup"
  };
}

function resolveManifestFilePath(manifestPath, filePath) {
  return path.isAbsolute(filePath) ? filePath : path.resolve(rootDir, filePath);
}

function positiveManifestInteger(manifest, field) {
  const value = manifest[field];

  return Number.isInteger(value) && value > 0 ? value : undefined;
}

function positiveIntegerEnv(name, fallback) {
  const raw = process.env[name]?.trim();

  if (!raw) {
    return fallback;
  }

  const value = Number(raw);

  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer.`);
  }

  return value;
}

function validateEncryptedBackupRecoveryPolicy(manifest) {
  const rpoMinutes = positiveManifestInteger(manifest, "rpoMinutes");
  const rtoMinutes = positiveManifestInteger(manifest, "rtoMinutes");
  const retentionDays = positiveManifestInteger(manifest, "retentionDays");
  const restoreDrillCadenceDays = positiveManifestInteger(manifest, "restoreDrillCadenceDays");
  const invalid = [
    manifest.pitrEnabled === true ? undefined : "pitrEnabled",
    manifest.walArchiveEnabled === true ? undefined : "walArchiveEnabled",
    rpoMinutes && rpoMinutes <= 15 ? undefined : "rpoMinutes",
    rtoMinutes && rtoMinutes <= 30 ? undefined : "rtoMinutes",
    retentionDays && retentionDays >= 30 ? undefined : "retentionDays",
    restoreDrillCadenceDays && restoreDrillCadenceDays <= 30
      ? undefined
      : "restoreDrillCadenceDays"
  ].filter(Boolean);

  if (invalid.length) {
    throw new Error(
      `Encrypted backup manifest is missing required recovery policy fields: ${invalid.join(", ")}.`
    );
  }
}

async function resolveBackupFromManifest(manifestPath, outputDir) {
  const manifest = JSON.parse(await fs.readFile(manifestPath, "utf8"));
  const dump = manifest.files?.dump;
  const encryptedDump = manifest.files?.encryptedDump;

  if (dump?.path) {
    const backupFilePath = resolveManifestFilePath(manifestPath, dump.path);
    const digest = await fileDigest(backupFilePath);

    if (dump.sha256 && digest.sha256 !== dump.sha256) {
      throw new Error("Plaintext backup SHA-256 does not match the manifest.");
    }

    return {
      backupFilePath,
      encryptedSource: false,
      manifest,
      manifestPath,
      source: "manifest-dump"
    };
  }

  if (!encryptedDump?.path) {
    throw new Error("Backup manifest does not contain a dump or encryptedDump path.");
  }

  validateEncryptedBackupRecoveryPolicy(manifest);

  const encryptionKey = process.env.DATABASE_BACKUP_ENCRYPTION_KEY?.trim();

  if (!encryptionKey) {
    throw new Error("DATABASE_BACKUP_ENCRYPTION_KEY is required to restore encrypted backups.");
  }

  const encryptedPath = resolveManifestFilePath(manifestPath, encryptedDump.path);
  const encryptedDigest = await fileDigest(encryptedPath);

  if (encryptedDump.sha256 && encryptedDigest.sha256 !== encryptedDump.sha256) {
    throw new Error("Encrypted backup SHA-256 does not match the manifest.");
  }

  const decryptedPath = path.join(outputDir, `${path.basename(encryptedPath, ".enc")}.decrypted.dump`);
  await decryptFile(encryptedPath, decryptedPath, encryptedDump.encryption, encryptionKey);

  return {
    backupFilePath: decryptedPath,
    encryptedBackupFilePath: encryptedPath,
    encryptedSource: true,
    manifest,
    manifestPath,
    source: "manifest-encrypted-dump",
    temporaryPlaintextPath: decryptedPath
  };
}

async function resolveBackupSource(args) {
  if (args.createBackup) {
    return createLocalBackup(args);
  }

  if (args.manifestPath) {
    return resolveBackupFromManifest(args.manifestPath, args.outputDir);
  }

  if (args.backupFilePath) {
    return {
      backupFilePath: args.backupFilePath,
      encryptedSource: false,
      manifestPath: undefined,
      source: "backup-file"
    };
  }

  throw new Error("Use --create-backup, --manifest=<path>, or --backup-file=<path>.");
}

function createPgClient(connectionString) {
  return new Client({
    connectionString,
    ssl: parseRestoreDrillSslConfig(connectionString)
  });
}

async function withPgClient(connectionString, callback) {
  const client = createPgClient(connectionString);
  await client.connect();

  try {
    return await callback(client);
  } finally {
    await client.end();
  }
}

async function createRestoreDatabase(adminUrl, databaseName, ownerRole, evidenceReadRole) {
  const provisioning = restoreDatabaseProvisioningSql(databaseName, ownerRole, evidenceReadRole);

  await withPgClient(adminUrl, async (client) => {
    await client.query(
      `
        SELECT pg_terminate_backend(pid)
        FROM pg_stat_activity
        WHERE datname = $1
          AND pid <> pg_backend_pid()
      `,
      [databaseName]
    );
    await client.query(`DROP DATABASE IF EXISTS ${sqlIdentifier(databaseName)}`);
    await client.query(provisioning.createDatabase);
    await client.query(provisioning.revokePublicDatabaseAccess);

    if (provisioning.grantRestoreDatabaseAccess) {
      await client.query(provisioning.grantRestoreDatabaseAccess);
    }
    if (provisioning.grantEvidenceDatabaseAccess) {
      await client.query(provisioning.grantEvidenceDatabaseAccess);
    }
  });

  if (!provisioning.targetSchemaStatements.length) {
    return;
  }

  await withPgClient(databaseUrlForName(adminUrl, databaseName), async (client) => {
    for (const statement of provisioning.targetSchemaStatements) {
      await client.query(statement);
    }
  });
}

async function grantRestoredEvidenceTableAccess(targetUrl, evidenceReadRole) {
  if (!evidenceReadRole) {
    return;
  }

  const roleIdentifier = sqlIdentifier(evidenceReadRole);

  await withPgClient(targetUrl, async (client) => {
    await client.query(`GRANT SELECT ON ALL TABLES IN SCHEMA public TO ${roleIdentifier}`);
    await client.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${roleIdentifier}`);
  });
}

async function dropRestoreDatabase(adminUrl, databaseName) {
  await withPgClient(adminUrl, async (client) => {
    await client.query(
      `
        SELECT pg_terminate_backend(pid)
        FROM pg_stat_activity
        WHERE datname = $1
          AND pid <> pg_backend_pid()
      `,
      [databaseName]
    );
    await client.query(`DROP DATABASE IF EXISTS ${sqlIdentifier(databaseName)}`);
  });
}

export function pgRestoreListInvocation(driver, backupFilePath) {
  const args = driver === "pg_restore" ? ["--list", backupFilePath] : ["--list"];
  const commandSpec = pgRestoreCommand(driver, args);

  return {
    ...commandSpec,
    options: driver === "pg_restore" ? {} : { inputPath: backupFilePath }
  };
}

export function pgRestoreInvocation(driver, backupFilePath, targetUrl) {
  const args = [
    "--dbname",
    targetUrl,
    "--no-owner",
    "--no-privileges",
    "--single-transaction",
    "--exit-on-error",
    "--verbose"
  ];

  if (driver === "pg_restore") {
    args.push(backupFilePath);
  }

  const commandSpec = pgRestoreCommand(driver, args);

  return {
    ...commandSpec,
    options: driver === "pg_restore" ? {} : { inputPath: backupFilePath }
  };
}

async function runPgRestoreList(driver, backupFilePath) {
  const invocation = pgRestoreListInvocation(driver, backupFilePath);

  return runCommand(invocation.command, invocation.args, invocation.options);
}

async function runPgRestore(driver, backupFilePath, targetUrl) {
  const invocation = pgRestoreInvocation(driver, backupFilePath, targetUrl);

  return runCommand(invocation.command, invocation.args, invocation.options);
}

function sha256(value) {
  return createHash("sha256").update(String(value ?? "")).digest("hex");
}

function migrationChecksum(content) {
  return sha256(content);
}

async function loadExpectedMigrationChecksums(migrationDir = defaultMigrationDir) {
  const entries = await fs.readdir(migrationDir, { withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".sql"))
    .map((entry) => entry.name)
    .sort((left, right) => left.localeCompare(right));

  return Promise.all(
    files.map(async (name) => ({
      checksum: migrationChecksum(await fs.readFile(path.join(migrationDir, name), "utf8")),
      name
    }))
  );
}

export function buildMigrationChecksumParityEvidence(input = {}) {
  const expectedMigrations = Array.isArray(input.expectedMigrations)
    ? input.expectedMigrations
    : [];
  const appliedMigrations = Array.isArray(input.appliedMigrations)
    ? input.appliedMigrations
    : [];
  const expectedByName = new Map(expectedMigrations.map((migration) => [migration.name, migration]));
  const appliedByName = new Map(appliedMigrations.map((migration) => [migration.name, migration]));
  const missingMigrations = expectedMigrations
    .filter((migration) => !appliedByName.has(migration.name))
    .map((migration) => migration.name);
  const unknownMigrations = appliedMigrations
    .filter((migration) => !expectedByName.has(migration.name))
    .map((migration) => migration.name);
  const checksumMismatches = expectedMigrations
    .map((expected) => {
      const applied = appliedByName.get(expected.name);

      if (!applied || applied.checksum === expected.checksum) {
        return undefined;
      }

      return {
        actualSha256: applied.checksum,
        expectedSha256: expected.checksum,
        name: expected.name
      };
    })
    .filter(Boolean);
  const matchedCount = expectedMigrations.filter((expected) => {
    return appliedByName.get(expected.name)?.checksum === expected.checksum;
  }).length;
  const issues = [
    expectedMigrations.length > 0 ? undefined : "missing-expected-migration-catalog",
    missingMigrations.length ? "missing-applied-migrations" : undefined,
    unknownMigrations.length ? "unknown-applied-migrations" : undefined,
    checksumMismatches.length ? "migration-checksum-mismatch" : undefined
  ].filter(Boolean);

  return {
    appliedCount: appliedMigrations.length,
    checksumMismatches,
    expectedCount: expectedMigrations.length,
    issues,
    matchedCount,
    missingMigrations,
    status: issues.length === 0 ? "valid" : "invalid",
    unknownMigrations
  };
}

async function tenantSampleIntegrityEvidence(client) {
  const tenantTotalResult = await client.query(
    `
      SELECT
        COUNT(*)::TEXT AS total,
        COUNT(*) FILTER (WHERE status = 'active')::TEXT AS active_total
      FROM enterprise_tenants
      WHERE deleted_at IS NULL
    `
  );
  const tenantResult = await client.query(
    `
      SELECT id::TEXT AS id, external_key, status, plan
      FROM enterprise_tenants
      WHERE deleted_at IS NULL
      ORDER BY created_at ASC, id ASC
      LIMIT 3
    `
  );
  const samples = [];

  for (const row of tenantResult.rows) {
    const users = await client.query(
      "SELECT COUNT(*)::TEXT AS count FROM enterprise_users WHERE tenant_id = $1 AND deleted_at IS NULL",
      [row.id]
    );
    const organizationUnits = await client.query(
      "SELECT COUNT(*)::TEXT AS count FROM enterprise_organization_units WHERE tenant_id = $1 AND deleted_at IS NULL",
      [row.id]
    );
    const resources = await client.query(
      "SELECT COUNT(*)::TEXT AS count FROM enterprise_resources WHERE tenant_id = $1 AND deleted_at IS NULL",
      [row.id]
    );
    const assignments = await client.query(
      "SELECT COUNT(*)::TEXT AS count FROM enterprise_assignments WHERE tenant_id = $1 AND deleted_at IS NULL",
      [row.id]
    );
    const sample = {
      assignmentCount: Number(assignments.rows[0]?.count ?? 0),
      externalKeySha256: `sha256:${sha256(row.external_key)}`,
      organizationUnitCount: Number(organizationUnits.rows[0]?.count ?? 0),
      plan: row.plan,
      resourceCount: Number(resources.rows[0]?.count ?? 0),
      status: row.status,
      tenantIdSha256: `sha256:${sha256(row.id)}`,
      userCount: Number(users.rows[0]?.count ?? 0)
    };

    Object.defineProperty(sample, tenantSampleId, {
      enumerable: false,
      value: row.id
    });
    samples.push(sample);
  }

  const issues = [
    Number(tenantTotalResult.rows[0]?.total ?? 0) > 0 ? undefined : "no-restored-tenant-sample",
    samples.some((sample) => sample.userCount > 0) ? undefined : "no-restored-tenant-users",
    samples.every((sample) => enterpriseTenantStatuses.has(sample.status))
      ? undefined
      : "invalid-restored-tenant-status",
    samples.every((sample) => enterpriseTenantPlans.has(sample.plan))
      ? undefined
      : "invalid-restored-tenant-plan",
    samples.every((sample) => /^sha256:[a-f0-9]{64}$/.test(sample.externalKeySha256))
      ? undefined
      : "invalid-restored-tenant-sample-hash"
  ].filter(Boolean);

  return {
    activeTenantCount: Number(tenantTotalResult.rows[0]?.active_total ?? 0),
    issues,
    nonDeletedTenantCount: Number(tenantTotalResult.rows[0]?.total ?? 0),
    samples,
    status: issues.length === 0 ? "valid" : "invalid"
  };
}

export function selectTenantSampleForAppSmoke(tenantSampleIntegrity = {}) {
  const samples = Array.isArray(tenantSampleIntegrity.samples)
    ? tenantSampleIntegrity.samples
    : [];

  return samples.find((sample) => Number(sample.userCount ?? 0) > 0) ?? samples[0];
}

async function restoredAppSmokeEvidence(client, tenantSampleIntegrity) {
  const sample = selectTenantSampleForAppSmoke(tenantSampleIntegrity);

  if (!sample) {
    return {
      issues: ["missing-tenant-sample"],
      status: "invalid"
    };
  }

  const tenantId = sample[tenantSampleId];

  if (!tenantId) {
    return {
      issues: ["missing-internal-tenant-sample-id"],
      status: "invalid"
    };
  }

  await client.query("SELECT set_config('app.tenant_id', $1, false)", [tenantId]);

  const currentTenant = await client.query(
    "SELECT digentra_current_tenant_id()::TEXT AS tenant_id"
  );
  const tenantRead = await client.query(
    `
      SELECT COUNT(*)::TEXT AS count
      FROM enterprise_tenants
      WHERE id = digentra_current_tenant_id()
        AND deleted_at IS NULL
    `
  );
  const userRead = await client.query(
    `
      SELECT COUNT(*)::TEXT AS count
      FROM enterprise_users
      WHERE tenant_id = digentra_current_tenant_id()
        AND deleted_at IS NULL
    `
  );
  const orgRead = await client.query(
    `
      SELECT COUNT(*)::TEXT AS count
      FROM enterprise_organization_units
      WHERE tenant_id = digentra_current_tenant_id()
        AND deleted_at IS NULL
    `
  );
  const tenantMatches = `sha256:${sha256(currentTenant.rows[0]?.tenant_id)}` === sample.tenantIdSha256;
  const tenantCount = Number(tenantRead.rows[0]?.count ?? 0);
  const userCount = Number(userRead.rows[0]?.count ?? 0);
  const organizationUnitCount = Number(orgRead.rows[0]?.count ?? 0);
  const issues = [
    tenantMatches ? undefined : "tenant-context-mismatch",
    tenantCount === 1 ? undefined : "tenant-read-smoke-failed",
    userCount > 0 ? undefined : "tenant-user-read-smoke-empty",
    organizationUnitCount >= 0 ? undefined : "tenant-org-read-smoke-failed"
  ].filter(Boolean);

  return {
    issues,
    organizationUnitCount,
    status: issues.length === 0 ? "valid" : "invalid",
    tenantCount,
    tenantIdSha256: sample.tenantIdSha256,
    tenantMatches,
    userCount
  };
}

export function buildRestoreTimingEvidence(input = {}) {
  const targetMinutes = Number(input.targetMinutes);
  const durationMs = Number(input.durationMs);
  const rtoMinutes = Number((durationMs / 60_000).toFixed(2));
  const issues = [
    input.startedAt && Number.isFinite(Date.parse(input.startedAt))
      ? undefined
      : "invalid-restore-started-at",
    input.completedAt && Number.isFinite(Date.parse(input.completedAt))
      ? undefined
      : "invalid-restore-completed-at",
    Number.isFinite(durationMs) && durationMs > 0 ? undefined : "invalid-restore-duration-ms",
    Number.isInteger(targetMinutes) && targetMinutes > 0 ? undefined : "invalid-rto-target-minutes",
    Number.isFinite(durationMs) &&
    Number.isInteger(targetMinutes) &&
    targetMinutes > 0 &&
    durationMs <= targetMinutes * 60_000
      ? undefined
      : "restore-duration-exceeds-rto"
  ].filter(Boolean);

  return {
    completedAt: input.completedAt,
    durationMs: Number.isFinite(durationMs) ? Number(durationMs.toFixed(2)) : undefined,
    issues,
    rtoMinutes: Number.isFinite(rtoMinutes) ? rtoMinutes : undefined,
    rtoTargetMinutes: Number.isInteger(targetMinutes) ? targetMinutes : undefined,
    startedAt: input.startedAt,
    status: issues.length === 0 ? "valid" : "invalid"
  };
}

async function restoredDatabaseEvidence(targetUrl, evidenceReadUrl = targetUrl) {
  return withPgClient(evidenceReadUrl, async (client) => {
    const tableCount = await client.query(
      `
        SELECT COUNT(*)::TEXT AS count
        FROM information_schema.tables
        WHERE table_schema = 'public'
          AND table_type = 'BASE TABLE'
          AND table_name LIKE 'enterprise_%'
      `
    );
    const migrationCount = await client.query(
      "SELECT COUNT(*)::TEXT AS count FROM enterprise_schema_migrations"
    );
    const rlsCount = await client.query(
      `
        SELECT COUNT(*)::TEXT AS count
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relkind = 'r'
          AND c.relname LIKE 'enterprise_%'
          AND c.relrowsecurity
      `
    );
    const policyCount = await client.query(
      `
        SELECT COUNT(*)::TEXT AS count
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename LIKE 'enterprise_%'
      `
    );
    const extensionResult = await client.query(
      `
        SELECT extname
        FROM pg_extension
        WHERE extname IN ('citext', 'pgcrypto')
        ORDER BY extname
      `
    );
    const tableResult = await client.query(
      `
        SELECT table_name
        FROM information_schema.tables
        WHERE table_schema = 'public'
          AND table_type = 'BASE TABLE'
          AND table_name LIKE 'enterprise_%'
        ORDER BY table_name
      `
    );
    const rowCounts = {};
    const appliedMigrationResult = await client.query(
      "SELECT name, checksum FROM enterprise_schema_migrations ORDER BY name"
    );

    for (const { table_name: tableName } of tableResult.rows) {
      const countResult = await client.query(
        `SELECT COUNT(*)::TEXT AS count FROM ${sqlIdentifier(tableName)}`
      );
      rowCounts[tableName] = Number(countResult.rows[0]?.count ?? 0);
    }

    const expectedMigrations = await loadExpectedMigrationChecksums();
    const migrationChecksumParity = buildMigrationChecksumParityEvidence({
      appliedMigrations: appliedMigrationResult.rows,
      expectedMigrations
    });
    const tenantSampleIntegrity = await tenantSampleIntegrityEvidence(client);
    const appSmoke = await withPgClient(targetUrl, (targetClient) =>
      restoredAppSmokeEvidence(targetClient, tenantSampleIntegrity)
    );

    return {
      appSmoke,
      extensions: extensionResult.rows.map((row) => row.extname),
      migrationChecksumParity,
      migrationCount: Number(migrationCount.rows[0]?.count ?? 0),
      policyCount: Number(policyCount.rows[0]?.count ?? 0),
      rlsEnabledTables: Number(rlsCount.rows[0]?.count ?? 0),
      rowCounts,
      tableCount: Number(tableCount.rows[0]?.count ?? 0),
      tenantSampleIntegrity
    };
  });
}

export function validateEvidence(evidence) {
  const failures = [
    evidence.tableCount >= 20 ? undefined : "restored-enterprise-table-count-too-low",
    evidence.migrationCount >= 1 ? undefined : "schema-migrations-not-restored",
    evidence.rlsEnabledTables >= 20 ? undefined : "rls-catalog-not-restored",
    evidence.policyCount >= 20 ? undefined : "rls-policies-not-restored",
    evidence.extensions.includes("citext") ? undefined : "citext-extension-not-restored",
    evidence.extensions.includes("pgcrypto") ? undefined : "pgcrypto-extension-not-restored",
    evidence.migrationChecksumParity?.status === "valid"
      ? undefined
      : "migration-checksum-parity-invalid",
    evidence.tenantSampleIntegrity?.status === "valid"
      ? undefined
      : "tenant-sample-integrity-invalid",
    evidence.appSmoke?.status === "valid" ? undefined : "restored-app-smoke-invalid",
    evidence.restoreTiming?.status === "valid" ? undefined : "restore-rto-invalid"
  ].filter(Boolean);

  if (failures.length) {
    throw new Error(`Logical restore drill failed evidence checks: ${failures.join(", ")}`);
  }

  return failures;
}

async function main() {
  const args = parseRestoreDrillArgs();
  assertRestoreDrillSafety(args);

  await fs.mkdir(args.outputDir, { recursive: true });

  const restoreConnections = resolveRestoreDrillConnectionUrls();
  const adminUrl = restoreConnections.adminUrl;
  const driver = await resolveDriver(args.driver);
  const databaseName = args.targetDatabase ?? generatedRestoreDatabaseName();
  assertSafeRestoreDatabaseName(databaseName);

  const targetUrl = databaseUrlForName(restoreConnections.restoreUrl, databaseName);
  const evidenceRead = restoreEvidenceReadConnection(databaseName);
  const reportPath = path.join(args.outputDir, `${databaseName}.manifest.json`);
  const backupSource = await resolveBackupSource(args);

  if (args.requireEncryptedBackup && !backupSource.encryptedSource) {
    throw new Error("An encrypted backup manifest is required for this restore drill.");
  }

  const backupDigest = await fileDigest(backupSource.backupFilePath);
  let databaseCreated = false;
  let databaseDropped = false;
  let temporaryPlaintextDeleted = false;

  try {
    const toc = await runPgRestoreList(driver, backupSource.backupFilePath);
    const tocEntries = toc.stdout
      .split(/\r?\n/)
      .filter((line) => line && !line.startsWith(";"))
      .length;

    const restoreStartedAt = new Date().toISOString();
    const restoreStartedMs = performance.now();

    await createRestoreDatabase(
      adminUrl,
      databaseName,
      restoreConnections.restoreRole,
      evidenceRead.readRole
    );
    databaseCreated = true;

    const restore = await runPgRestore(driver, backupSource.backupFilePath, targetUrl);
    await grantRestoredEvidenceTableAccess(targetUrl, evidenceRead.readRole);
    const restoredEvidence = await restoredDatabaseEvidence(
      targetUrl,
      evidenceRead.readUrl ?? targetUrl
    );
    const restoreCompletedAt = new Date().toISOString();
    const restoreTiming = buildRestoreTimingEvidence({
      completedAt: restoreCompletedAt,
      durationMs: performance.now() - restoreStartedMs,
      startedAt: restoreStartedAt,
      targetMinutes:
        positiveManifestInteger(backupSource.manifest ?? {}, "rtoMinutes") ??
        positiveIntegerEnv("DATABASE_PITR_RTO_MINUTES", 30)
    });
    const evidence = {
      ...restoredEvidence,
      restoreTiming
    };
    const failures = validateEvidence(evidence);

    if (!args.keepDatabase) {
      await dropRestoreDatabase(adminUrl, databaseName);
      databaseDropped = true;
    }

    if (backupSource.temporaryPlaintextPath) {
      await fs.rm(backupSource.temporaryPlaintextPath, { force: true });
      temporaryPlaintextDeleted = true;
    }

    const report = {
      backup: {
        byteSize: backupDigest.byteSize,
        encryptedPath: backupSource.encryptedBackupFilePath
          ? restoreDrillEvidencePath(backupSource.encryptedBackupFilePath)
          : undefined,
        encryptedSource: backupSource.encryptedSource,
        manifestPath: backupSource.manifestPath
          ? restoreDrillEvidencePath(backupSource.manifestPath)
          : undefined,
        path: backupSource.encryptedSource
          ? undefined
          : restoreDrillEvidencePath(backupSource.backupFilePath),
        sha256: backupDigest.sha256,
        source: backupSource.source,
        temporaryPlaintextPath: backupSource.temporaryPlaintextPath
          ? restoreDrillEvidencePath(backupSource.temporaryPlaintextPath)
          : undefined,
        temporaryPlaintextDeleted
      },
      createdAt: new Date().toISOString(),
      database: {
        admin: restoreDrillDatabaseSummary(adminUrl),
        ownerRole: restoreConnections.restoreRole ? redactedValue : undefined,
        created: databaseCreated,
        dropped: databaseDropped,
        target: restoreDrillDatabaseSummary(targetUrl)
      },
      driver,
      evidence,
      failures,
      ok: true,
      releaseProvenance: buildReleaseProvenance({
        rootDir,
        tool: "scripts/db/run-logical-restore-drill.mjs"
      }),
      restore: {
        stderrExcerpt: restore.stderr
          .split(/\r?\n/)
          .filter(Boolean)
          .slice(-10)
          .map(redactRestoreDrillText),
        tocEntries
      }
    };

    await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");

    console.log(
      JSON.stringify(
        {
          ok: true,
          databaseDropped,
          evidence,
          reportPath: restoreDrillEvidencePath(reportPath)
        },
        null,
        2
      )
    );
  } finally {
    if (databaseCreated && !databaseDropped && !args.keepDatabase) {
      await dropRestoreDatabase(adminUrl, databaseName).catch(() => undefined);
    }
    if (backupSource.temporaryPlaintextPath && !temporaryPlaintextDeleted) {
      await fs.rm(backupSource.temporaryPlaintextPath, { force: true }).catch(() => undefined);
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(error.stack ?? error.message);
    process.exitCode = 1;
  });
}
