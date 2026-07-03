import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import dotenv from "dotenv";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const deniedEnvKeys = new Set([
  "HOME",
  "INIT_CWD",
  "NODE_OPTIONS",
  "OLDPWD",
  "PATH",
  "PWD",
  "SHELL"
]);

const deniedEnvPrefixes = ["npm_config_", "npm_lifecycle_"];

export const requiredDatabasePromotionEnvKeys = [
  "DATABASE_URL",
  "DATABASE_MIGRATION_URL",
  "DATABASE_BACKUP_URL",
  "DATABASE_RESTORE_URL",
  "DATABASE_RESTORE_ADMIN_URL",
  "DATABASE_BACKUP_ENCRYPTION_KEY",
  "DATABASE_ROLE_DRILL_URL",
  "DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES",
  "DATABASE_PITR_ENABLED",
  "DATABASE_WAL_ARCHIVE_ENABLED",
  "DATABASE_BACKUP_RETENTION_DAYS",
  "DATABASE_RESTORE_DRILL_CADENCE_DAYS",
  "ENTERPRISE_DATABASE_PROVIDER_RECOVERY_EVIDENCE_JSON",
  "ENTERPRISE_RUNTIME_TENANT_ID",
  "ENTERPRISE_EVIDENCE_TENANT_ID",
  "REQUIRE_DB_ROLE_DRILL",
  "DB_RUNTIME_ROLE",
  "DB_MIGRATION_ROLE",
  "DB_OWNER_ROLE",
  "DB_BACKUP_ROLE",
  "DB_RESTORE_ROLE"
];

function normalizeEnvValue(value) {
  return String(value ?? "").trim();
}

export function isPlaceholderEnvValue(value) {
  const normalized = normalizeEnvValue(value).toLowerCase();

  return (
    !normalized ||
    ["<set>", "<secret>", "changeme", "change-me", "example", "placeholder"].includes(
      normalized
    ) ||
    normalized.includes("set-in-secret-manager") ||
    /^<[^>]+>$/.test(normalized)
  );
}

function isDeniedFileEnvKey(key) {
  return (
    deniedEnvKeys.has(key) ||
    deniedEnvPrefixes.some((prefix) => key.startsWith(prefix))
  );
}

function nonEmptyRuntimeEnv(runtimeEnv) {
  return Object.fromEntries(
    Object.entries(runtimeEnv ?? {}).filter(
      ([, value]) => typeof value === "string" && value.trim().length > 0
    )
  );
}

/**
 * @param {string} filePath
 * @returns {Record<string, string>}
 */
export function loadEnvFile(filePath) {
  const resolvedPath = path.resolve(rootDir, filePath);

  if (!fs.existsSync(resolvedPath)) {
    throw new Error(`Environment file ${path.relative(rootDir, resolvedPath)} does not exist.`);
  }

  return dotenv.parse(fs.readFileSync(resolvedPath));
}

/**
 * @param {{
 *   fileEnv?: Record<string, string>;
 *   requiredKeys?: string[];
 *   runtimeEnv?: Record<string, string | undefined>;
 * }} options
 * @returns {{ env: Record<string, string | undefined>; ignoredFileKeys: string[] }}
 */
export function buildEnvFileRuntimeEnv({
  fileEnv,
  requiredKeys = [],
  runtimeEnv = process.env
}) {
  const ignoredFileKeys = [];
  const safeFileEnv = {};

  for (const [key, value] of Object.entries(fileEnv ?? {})) {
    if (isDeniedFileEnvKey(key)) {
      ignoredFileKeys.push(key);
      continue;
    }

    if (typeof value === "string" && value.trim().length > 0) {
      safeFileEnv[key] = value;
    }
  }

  const env = {
    ...safeFileEnv,
    ...nonEmptyRuntimeEnv(runtimeEnv)
  };

  const missingKeys = requiredKeys.filter((key) => isPlaceholderEnvValue(env[key]));

  if (missingKeys.length > 0) {
    throw new Error(
      `Missing required environment keys for this command: ${missingKeys.join(", ")}.`
    );
  }

  return {
    env,
    ignoredFileKeys
  };
}

/**
 * @param {string[]} argv
 * @returns {{ allowMissingEnvFile: boolean; args: string[]; command: string; envFile: string; requiredKeys: string[] }}
 */
export function parseEnvFileRunnerArgs(argv) {
  const separatorIndex = argv.indexOf("--");

  if (separatorIndex === -1) {
    throw new Error(
      "Usage: node scripts/dev/run-with-env-file.mjs [--env-file=.env] [--allow-missing-env-file] [--require KEY] -- <command> [args...]"
    );
  }

  const options = {
    allowMissingEnvFile: false,
    envFile: ".env",
    requiredKeys: []
  };
  const optionArgs = argv.slice(0, separatorIndex);

  for (let index = 0; index < optionArgs.length; index += 1) {
    const arg = optionArgs[index];

    if (arg === "--env-file") {
      options.envFile = optionArgs[index + 1];
      index += 1;
    } else if (arg.startsWith("--env-file=")) {
      options.envFile = arg.slice("--env-file=".length);
    } else if (arg === "--allow-missing-env-file") {
      options.allowMissingEnvFile = true;
    } else if (arg === "--require") {
      options.requiredKeys.push(optionArgs[index + 1]);
      index += 1;
    } else if (arg.startsWith("--require=")) {
      options.requiredKeys.push(arg.slice("--require=".length));
    } else if (arg.startsWith("--require-keys=")) {
      options.requiredKeys.push(
        ...arg
          .slice("--require-keys=".length)
          .split(",")
          .map((key) => key.trim())
          .filter(Boolean)
      );
    } else {
      throw new Error(`Unknown run-with-env-file option: ${arg}`);
    }
  }

  const command = argv[separatorIndex + 1];
  const args = argv.slice(separatorIndex + 2);

  if (!command) {
    throw new Error("A command is required after --.");
  }

  return {
    allowMissingEnvFile: options.allowMissingEnvFile,
    args,
    command,
    envFile: options.envFile,
    requiredKeys: options.requiredKeys.filter(Boolean)
  };
}

function main() {
  const { allowMissingEnvFile, args, command, envFile, requiredKeys } = parseEnvFileRunnerArgs(
    process.argv.slice(2)
  );
  const envFilePath = path.resolve(rootDir, envFile);
  const { env, ignoredFileKeys } = buildEnvFileRuntimeEnv({
    fileEnv:
      allowMissingEnvFile && !fs.existsSync(envFilePath)
        ? {}
        : loadEnvFile(envFile),
    requiredKeys
  });

  if (ignoredFileKeys.length > 0) {
    console.error(
      `Ignored process-control keys from ${envFile}: ${ignoredFileKeys.sort().join(", ")}`
    );
  }

  const child = spawn(command, args, {
    cwd: rootDir,
    env,
    stdio: "inherit"
  });

  child.on("exit", (code, signal) => {
    if (signal) {
      process.kill(process.pid, signal);
      return;
    }

    process.exit(code ?? 1);
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main();
}
