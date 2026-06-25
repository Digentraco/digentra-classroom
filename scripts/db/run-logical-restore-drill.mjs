import { createDecipheriv, createHash } from "node:crypto";
import { Buffer } from "node:buffer";
import { createReadStream, createWriteStream, readFileSync } from "node:fs";
import fs from "node:fs/promises";
import { spawn } from "node:child_process";
import { pipeline } from "node:stream/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import pg from "pg";
import { buildReleaseProvenance } from "../lib/releaseProvenance.mjs";

const { Client } = pg;

const rootDir = process.cwd();
const defaultOutputDir = path.join(rootDir, "work", "database-restore-drills");
const redactedValue = "[redacted]";
const postgresUrlPattern = /\bpostgres(?:ql)?:\/\/[^\s"',)]+/gi;
const secretAssignmentPattern =
  /\b((?:DATABASE(?:_[A-Z0-9]+)?_URL|DATABASE_BACKUP_ENCRYPTION_KEY|PGPASSWORD|PASSWORD|SECRET|TOKEN|API_KEY))=([^\s"',)]+)/gi;
const absolutePathPattern = /(?:[A-Za-z]:\\|\/(?:Users|private|var\/folders|tmp|repo)\/)[^\s"',)]*/g;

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

function parseSslConfig() {
  const raw = process.env.DATABASE_SSL?.trim().toLowerCase();

  if (!raw || ["0", "false", "no", "disable"].includes(raw)) {
    return false;
  }

  const config = {
    rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED?.trim().toLowerCase() !== "false"
  };
  const inlineCertificate = process.env.DATABASE_SSL_CA_CERT?.trim();
  const certificatePath = process.env.DATABASE_SSL_CA_CERT_PATH?.trim();

  if (inlineCertificate) {
    config.ca = inlineCertificate.replace(/\\n/g, "\n");
  } else if (certificatePath) {
    config.ca = readFileSync(certificatePath, "utf8");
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
        reject(new Error(`${command} ${args.join(" ")} exited with code ${code}.\n${stderr}`));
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
    ssl: parseSslConfig()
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

async function createRestoreDatabase(adminUrl, databaseName, ownerRole) {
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
    const ownerClause = ownerRole ? ` OWNER ${sqlIdentifier(ownerRole)}` : "";
    await client.query(`CREATE DATABASE ${sqlIdentifier(databaseName)}${ownerClause}`);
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

async function runPgRestoreList(driver, backupFilePath) {
  const commandSpec = pgRestoreCommand(driver, ["--list"]);

  return runCommand(commandSpec.command, commandSpec.args, { inputPath: backupFilePath });
}

async function runPgRestore(driver, backupFilePath, targetUrl) {
  const commandSpec = pgRestoreCommand(driver, [
    "--dbname",
    targetUrl,
    "--no-owner",
    "--no-privileges",
    "--single-transaction",
    "--exit-on-error",
    "--verbose"
  ]);

  return runCommand(commandSpec.command, commandSpec.args, { inputPath: backupFilePath });
}

async function restoredDatabaseEvidence(targetUrl) {
  return withPgClient(targetUrl, async (client) => {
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

    for (const { table_name: tableName } of tableResult.rows) {
      const countResult = await client.query(
        `SELECT COUNT(*)::TEXT AS count FROM ${sqlIdentifier(tableName)}`
      );
      rowCounts[tableName] = Number(countResult.rows[0]?.count ?? 0);
    }

    return {
      extensions: extensionResult.rows.map((row) => row.extname),
      migrationCount: Number(migrationCount.rows[0]?.count ?? 0),
      policyCount: Number(policyCount.rows[0]?.count ?? 0),
      rlsEnabledTables: Number(rlsCount.rows[0]?.count ?? 0),
      rowCounts,
      tableCount: Number(tableCount.rows[0]?.count ?? 0)
    };
  });
}

function validateEvidence(evidence) {
  const failures = [
    evidence.tableCount >= 20 ? undefined : "restored-enterprise-table-count-too-low",
    evidence.migrationCount >= 1 ? undefined : "schema-migrations-not-restored",
    evidence.rlsEnabledTables >= 20 ? undefined : "rls-catalog-not-restored",
    evidence.policyCount >= 20 ? undefined : "rls-policies-not-restored",
    evidence.extensions.includes("citext") ? undefined : "citext-extension-not-restored",
    evidence.extensions.includes("pgcrypto") ? undefined : "pgcrypto-extension-not-restored"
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

    await createRestoreDatabase(adminUrl, databaseName, restoreConnections.restoreRole);
    databaseCreated = true;

    const restore = await runPgRestore(driver, backupSource.backupFilePath, targetUrl);
    const evidence = await restoredDatabaseEvidence(targetUrl);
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
