import { createCipheriv, createHash, randomBytes } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import fs from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { buildReleaseProvenance } from "../lib/releaseProvenance.mjs";

const rootDir = process.cwd();
const defaultOutputDir = path.join(rootDir, "work", "database-backups");
const restoreDrillBackupOutputDir = path.join(rootDir, "work", "database-restore-drills", "backups");
const managedBackupArtifactDirs = [defaultOutputDir, restoreDrillBackupOutputDir];
const redactedValue = "[redacted]";
const postgresUrlPattern = /\bpostgres(?:ql)?:\/\/[^\s"',)]+/gi;
const secretAssignmentPattern =
  /\b((?:DATABASE(?:_[A-Z0-9]+)?_URL|DATABASE_BACKUP_ENCRYPTION_KEY|PGPASSWORD|PASSWORD|SECRET|TOKEN|API_KEY))=([^\s"',)]+)/gi;
const absolutePathPattern = /(?:[A-Za-z]:\\|\/(?:Users|private|var\/folders|tmp|repo)\/)[^\s"',)]*/g;
const productionMode = isProductionBackupMode();

export function isProductionBackupMode(env = process.env) {
  return env.APP_ENV === "production" || env.NODE_ENV === "production";
}

export function parseBackupArgs(argv = process.argv.slice(2), env = process.env) {
  const productionBackupMode = isProductionBackupMode(env);
  const args = {
    driver: env.DATABASE_BACKUP_DRIVER || "auto",
    keepPlaintext: false,
    outputDir: defaultOutputDir,
    requireEncryption: productionBackupMode
  };

  for (const arg of argv) {
    if (arg === "--keep-plaintext") {
      args.keepPlaintext = true;
    } else if (arg === "--require-encryption") {
      args.requireEncryption = true;
    } else if (arg === "--no-require-encryption") {
      args.requireEncryption = false;
    } else if (arg.startsWith("--driver=")) {
      args.driver = arg.slice("--driver=".length);
    } else if (arg.startsWith("--output-dir=")) {
      args.outputDir = path.resolve(rootDir, arg.slice("--output-dir=".length));
    }
  }

  return args;
}

function parseArgs() {
  return parseBackupArgs();
}

function isPathInside(parentPath, childPath) {
  const relativePath = path.relative(parentPath, childPath);

  return Boolean(relativePath === "" || (!relativePath.startsWith("..") && !path.isAbsolute(relativePath)));
}

export function assertLogicalBackupArtifactSafety(args, env = process.env) {
  if (isProductionBackupMode(env) && args.keepPlaintext) {
    throw new Error("--keep-plaintext is not allowed in production backup mode.");
  }

  if (
    (isProductionBackupMode(env) || args.requireEncryption) &&
    !managedBackupArtifactDirs.some((artifactDir) => isPathInside(artifactDir, args.outputDir))
  ) {
    throw new Error(
      "Production or encrypted logical backups must write artifacts under managed database backup directories."
    );
  }
}

function databaseUrl(options = {}) {
  const backupUrl = process.env.DATABASE_BACKUP_URL?.trim();
  const value =
    backupUrl ||
    process.env.DATABASE_MIGRATION_URL?.trim() ||
    process.env.DATABASE_URL?.trim();

  if (options.requireDedicatedBackupUrl && !backupUrl) {
    throw new Error("DATABASE_BACKUP_URL is required for production or encrypted logical backups.");
  }

  if (!value) {
    throw new Error("DATABASE_BACKUP_URL or DATABASE_URL is required for logical backups.");
  }

  return value;
}

export function redactLogicalBackupText(value) {
  return String(value ?? "")
    .replace(secretAssignmentPattern, (_match, key) => `${key}=${redactedValue}`)
    .replace(postgresUrlPattern, redactedValue)
    .replace(absolutePathPattern, redactedValue);
}

export function logicalBackupEvidencePath(filePath) {
  const resolvedPath = path.resolve(rootDir, filePath);
  const relativePath = path.relative(rootDir, resolvedPath);

  if (!relativePath || relativePath.startsWith("..") || path.isAbsolute(relativePath)) {
    return path.join("external", path.basename(filePath)).split(path.sep).join("/");
  }

  return relativePath.split(path.sep).join("/");
}

export function logicalBackupDatabaseSummary(urlValue) {
  const parsed = new URL(urlValue);

  return {
    database: redactedValue,
    host: redactedValue,
    port: parsed.port ? redactedValue : undefined,
    username: redactedValue
  };
}

function backupCommand(driver, urlValue) {
  const pgDumpArgs = [
    "--format=custom",
    "--enable-row-security",
    "--no-owner",
    "--no-privileges",
    "--verbose",
    "--dbname",
    urlValue
  ];

  if (driver === "docker") {
    return {
      args: ["compose", "exec", "-T", "postgres", "pg_dump", ...pgDumpArgs],
      command: "docker",
      driver
    };
  }

  if (driver === "pg_dump") {
    return {
      args: pgDumpArgs,
      command: "pg_dump",
      driver
    };
  }

  throw new Error(`Unsupported DATABASE_BACKUP_DRIVER "${driver}". Use auto, docker, or pg_dump.`);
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

  if (await canRun("docker", ["compose", "exec", "-T", "postgres", "pg_dump", "--version"])) {
    return "docker";
  }

  if (await canRun("pg_dump", ["--version"])) {
    return "pg_dump";
  }

  throw new Error("Neither docker compose pg_dump nor local pg_dump is available.");
}

function runBackupToFile(commandSpec, outputPath) {
  return new Promise((resolve, reject) => {
    const output = createWriteStream(outputPath, { flags: "wx" });
    const child = spawn(commandSpec.command, commandSpec.args, {
      cwd: rootDir,
      stdio: ["ignore", "pipe", "pipe"]
    });
    let stderr = "";
    let childCode;
    let outputFinished = false;
    let settled = false;

    const fail = (error) => {
      if (!settled) {
        settled = true;
        reject(error);
      }
    };
    const finishIfReady = () => {
      if (!settled && childCode === 0 && outputFinished) {
        settled = true;
        resolve(stderr);
      }
    };

    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", fail);
    output.on("error", fail);
    child.stdout.pipe(output);
    child.on("close", (code) => {
      childCode = code;

      if (code !== 0) {
        fail(new Error(`pg_dump exited with code ${code}.\n${stderr}`));
      }

      finishIfReady();
    });
    output.on("finish", () => {
      outputFinished = true;
      finishIfReady();
    });
  });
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

function positiveIntegerEnv(name, fallback) {
  const value = process.env[name]?.trim();

  if (!value) {
    return fallback;
  }

  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive integer.`);
  }

  return parsed;
}

function boolEnv(name, fallback) {
  const value = process.env[name]?.trim().toLowerCase();

  if (!value) {
    return fallback;
  }

  if (["1", "true", "yes", "enabled", "require", "required"].includes(value)) {
    return true;
  }

  if (["0", "false", "no", "disabled", "disable"].includes(value)) {
    return false;
  }

  throw new Error(`${name} must be true or false.`);
}

function recoveryPolicyFromEnv() {
  return {
    retentionDays: positiveIntegerEnv("DATABASE_BACKUP_RETENTION_DAYS", 35),
    restoreDrillCadenceDays: positiveIntegerEnv("DATABASE_RESTORE_DRILL_CADENCE_DAYS", 30),
    rpoMinutes: positiveIntegerEnv("DATABASE_PITR_RPO_MINUTES", 15),
    rtoMinutes: positiveIntegerEnv("DATABASE_PITR_RTO_MINUTES", 30),
    walArchiveEnabled: boolEnv("DATABASE_WAL_ARCHIVE_ENABLED", productionMode),
    pitrEnabled: boolEnv("DATABASE_PITR_ENABLED", productionMode)
  };
}

function validateRecoveryPolicy(policy, options = {}) {
  const requiredEnv = [
    "DATABASE_PITR_ENABLED",
    "DATABASE_WAL_ARCHIVE_ENABLED",
    "DATABASE_PITR_RPO_MINUTES",
    "DATABASE_PITR_RTO_MINUTES",
    "DATABASE_BACKUP_RETENTION_DAYS",
    "DATABASE_RESTORE_DRILL_CADENCE_DAYS"
  ];
  const missingExplicitEnv = options.requireExplicitEnv
    ? requiredEnv.filter((name) => !process.env[name]?.trim())
    : [];
  const invalid = [
    ...missingExplicitEnv,
    policy.pitrEnabled === true ? undefined : "DATABASE_PITR_ENABLED",
    policy.walArchiveEnabled === true ? undefined : "DATABASE_WAL_ARCHIVE_ENABLED",
    policy.rpoMinutes <= 15 ? undefined : "DATABASE_PITR_RPO_MINUTES",
    policy.rtoMinutes <= 30 ? undefined : "DATABASE_PITR_RTO_MINUTES",
    policy.retentionDays >= 30 ? undefined : "DATABASE_BACKUP_RETENTION_DAYS",
    policy.restoreDrillCadenceDays <= 30 ? undefined : "DATABASE_RESTORE_DRILL_CADENCE_DAYS"
  ].filter(Boolean);
  const uniqueInvalid = [...new Set(invalid)];

  if (uniqueInvalid.length) {
    throw new Error(`Encrypted logical backups require recovery policy: ${uniqueInvalid.join(", ")}.`);
  }
}

async function encryptFile(inputPath, outputPath, secret) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", deriveEncryptionKey(secret), iv);

  await pipeline(createReadStream(inputPath), cipher, createWriteStream(outputPath, { flags: "wx" }));

  return {
    algorithm: "aes-256-gcm",
    authTag: cipher.getAuthTag().toString("base64"),
    iv: iv.toString("base64")
  };
}

async function main() {
  const args = parseArgs();
  const encryptionKey = process.env.DATABASE_BACKUP_ENCRYPTION_KEY?.trim();
  assertLogicalBackupArtifactSafety(args);

  if (args.requireEncryption && !encryptionKey) {
    throw new Error("DATABASE_BACKUP_ENCRYPTION_KEY is required for encrypted logical backups.");
  }

  await fs.mkdir(args.outputDir, { recursive: true });

  const urlValue = databaseUrl({ requireDedicatedBackupUrl: productionMode || args.requireEncryption });
  const recoveryPolicy = recoveryPolicyFromEnv();

  if (productionMode || args.requireEncryption) {
    validateRecoveryPolicy(recoveryPolicy, { requireExplicitEnv: true });
  }

  const driver = await resolveDriver(args.driver);
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const baseName = `digentra-classroom-${timestamp}`;
  const dumpPath = path.join(args.outputDir, `${baseName}.dump`);
  const encryptedPath = `${dumpPath}.enc`;
  const manifestPath = path.join(args.outputDir, `${baseName}.manifest.json`);
  const commandSpec = backupCommand(driver, urlValue);
  const stderr = await runBackupToFile(commandSpec, dumpPath);
  const dumpDigest = await fileDigest(dumpPath);
  let encryption;
  let encryptedDigest;

  if (encryptionKey) {
    encryption = await encryptFile(dumpPath, encryptedPath, encryptionKey);
    encryptedDigest = await fileDigest(encryptedPath);

    if (!args.keepPlaintext) {
      await fs.rm(dumpPath, { force: true });
    }
  }

  const summary = logicalBackupDatabaseSummary(urlValue);
  const manifest = {
    backupPolicy: "managed-postgres-pitr-plus-daily-logical-backup",
    command: {
      driver,
      stderrExcerpt: stderr.split(/\r?\n/).filter(Boolean).slice(-10).map(redactLogicalBackupText)
    },
    createdAt: new Date().toISOString(),
    database: summary,
    files: {
      dump: args.keepPlaintext || !encryptionKey
        ? {
            byteSize: dumpDigest.byteSize,
            path: logicalBackupEvidencePath(dumpPath),
            sha256: dumpDigest.sha256
          }
        : undefined,
      encryptedDump: encryptedDigest
        ? {
            byteSize: encryptedDigest.byteSize,
            encryption,
            path: logicalBackupEvidencePath(encryptedPath),
            sha256: encryptedDigest.sha256
          }
        : undefined
    },
    releaseProvenance: buildReleaseProvenance({
      rootDir,
      tool: "scripts/db/create-logical-backup.mjs"
    }),
    restoreDrillCommand:
      "pg_restore --list <backup.dump> && restore into an isolated database before promotion",
    ...recoveryPolicy
  };

  await fs.writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

  console.log(
    JSON.stringify(
      {
        ok: true,
        manifestPath: logicalBackupEvidencePath(manifestPath),
        encrypted: Boolean(encryptedDigest),
        dumpPath: args.keepPlaintext || !encryptionKey ? logicalBackupEvidencePath(dumpPath) : undefined
      },
      null,
      2
    )
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
