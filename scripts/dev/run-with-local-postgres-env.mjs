import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const localDefaults = {
  DATABASE_BACKUP_ENCRYPTION_KEY: "local-dev-runtime-backup-encryption-key",
  LOCAL_POSTGRES_ADMIN_PASSWORD: "digentra",
  LOCAL_POSTGRES_APP_PASSWORD: "digentra_app_local_password",
  LOCAL_POSTGRES_BACKUP_PASSWORD: "digentra_backup_local_password",
  LOCAL_POSTGRES_MIGRATOR_PASSWORD: "digentra_migrator_local_password",
  LOCAL_POSTGRES_RESTORE_PASSWORD: "digentra_restore_local_password"
};
const localPostgresProfile = Object.freeze({
  APP_ENV: "development",
  CLOUDFLARE_ENV: "local",
  DEPLOYMENT_TARGET: "local",
  IS_ENTERPRISE_PRODUCTION_BUILD: "false",
  MOBILE_RELEASE_CHANNEL: "development"
});
const localPostgresDeniedRuntimeKeys = new Set([
  "CLOUDFLARE_ACCOUNT_ID",
  "CLOUDFLARE_API_TOKEN",
  "CLOUDFLARE_APPROVAL_EVIDENCE_PATH",
  "CLOUDFLARE_APPROVAL_SIGNING_PUBLIC_KEY",
  "CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE_PATH",
  "ENTERPRISE_SIGNED_ARTIFACT_EVIDENCE_PATH",
  "ENTERPRISE_SSO_LIVE_EVIDENCE_JWT",
  "ENTERPRISE_SSO_LIVE_EVIDENCE_TENANT_ID",
  "MOBILE_STORE_RELEASE_EVIDENCE_PATH"
]);

function productionOnlyLocalPostgresRuntimeKey(key) {
  return (
    localPostgresDeniedRuntimeKeys.has(key) ||
    (/\b(?:LIVE|PRODUCTION|PROTECTED)\b/u.test(key.replaceAll("_", " ")) &&
      /(?:ENDPOINT|EVIDENCE|JSON|JWT|KEY|PATH|TOKEN|URL)/u.test(key))
  );
}

function applyLocalPostgresProfile(env) {
  for (const key of Object.keys(env)) {
    if (
      /^REQUIRE_.*EVIDENCE/u.test(key) ||
      key === "REQUIRE_API_IMAGE_VULNERABILITY_SCAN" ||
      key === "REQUIRE_CLOUDFLARE_WAF_RATE_LIMITS"
    ) {
      env[key] = "false";
      continue;
    }

    if (productionOnlyLocalPostgresRuntimeKey(key)) {
      delete env[key];
    }
  }

  Object.assign(env, localPostgresProfile);
  return env;
}

export function parseEnvFile(filePath) {
  const env = {};
  const contents = fs.readFileSync(filePath, "utf8");

  for (const line of contents.split(/\r?\n/u)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)=(.*)\s*$/u);

    if (!match || line.trimStart().startsWith("#")) {
      continue;
    }

    const [, key, rawValue] = match;
    env[key] = rawValue.replace(/^"|"$/gu, "").replace(/^'|'$/gu, "");
  }

  return env;
}

function requireValue(env, key) {
  const value = env[key]?.trim() || localDefaults[key];

  if (!value) {
    throw new Error(`${key} is required for local PostgreSQL runtime env.`);
  }

  return value;
}

function assertLocalUrl(value, key) {
  const parsed = new URL(value);

  if (!["127.0.0.1", "localhost"].includes(parsed.hostname)) {
    throw new Error(`${key} must point to localhost for local PostgreSQL runtime env.`);
  }

  return parsed;
}

function withPassword(value, key, password) {
  const parsed = assertLocalUrl(value, key);
  parsed.password = password;

  return parsed.toString();
}

function nonEmptyRuntimeEnv(runtimeEnv) {
  return Object.fromEntries(
    Object.entries(runtimeEnv ?? {}).filter(
      ([, value]) => typeof value === "string" && value.trim().length > 0
    )
  );
}

export function buildLocalPostgresEnv(inputEnv, runtimeEnv = inputEnv ? {} : process.env) {
  const fileEnv = inputEnv ?? parseEnvFile(path.join(rootDir, ".env"));
  const env = applyLocalPostgresProfile({
    ...fileEnv,
    ...nonEmptyRuntimeEnv(runtimeEnv)
  });

  for (const key of Object.keys(localDefaults)) {
    env[key] = env[key]?.trim() || localDefaults[key];
  }

  env.ENTERPRISE_STATE_BACKEND = "postgres";
  env.DATABASE_URL = withPassword(
    requireValue(env, "DATABASE_URL"),
    "DATABASE_URL",
    requireValue(env, "LOCAL_POSTGRES_APP_PASSWORD")
  );
  env.DATABASE_MIGRATION_URL = withPassword(
    requireValue(env, "DATABASE_MIGRATION_URL"),
    "DATABASE_MIGRATION_URL",
    requireValue(env, "LOCAL_POSTGRES_MIGRATOR_PASSWORD")
  );
  env.DATABASE_BACKUP_URL = withPassword(
    requireValue(env, "DATABASE_BACKUP_URL"),
    "DATABASE_BACKUP_URL",
    requireValue(env, "LOCAL_POSTGRES_BACKUP_PASSWORD")
  );
  env.DATABASE_RESTORE_URL = withPassword(
    requireValue(env, "DATABASE_RESTORE_URL"),
    "DATABASE_RESTORE_URL",
    requireValue(env, "LOCAL_POSTGRES_RESTORE_PASSWORD")
  );
  env.DATABASE_RESTORE_ADMIN_URL = withPassword(
    requireValue(env, "LOCAL_POSTGRES_ADMIN_URL"),
    "LOCAL_POSTGRES_ADMIN_URL",
    requireValue(env, "LOCAL_POSTGRES_ADMIN_PASSWORD")
  );
  env.DATABASE_ROLE_DRILL_URL = withPassword(
    requireValue(env, "DATABASE_ROLE_DRILL_URL"),
    "DATABASE_ROLE_DRILL_URL",
    requireValue(env, "LOCAL_POSTGRES_ADMIN_PASSWORD")
  );
  env.LOCAL_POSTGRES_ADMIN_URL = withPassword(
    requireValue(env, "LOCAL_POSTGRES_ADMIN_URL"),
    "LOCAL_POSTGRES_ADMIN_URL",
    requireValue(env, "LOCAL_POSTGRES_ADMIN_PASSWORD")
  );

  return env;
}

function parseCommand(argv) {
  const args = argv[0] === "--" ? argv.slice(1) : argv;

  if (!args.length) {
    throw new Error("Usage: node scripts/dev/run-with-local-postgres-env.mjs -- <command> [args...]");
  }

  return {
    args: args.slice(1),
    command: args[0]
  };
}

function main() {
  const { command, args } = parseCommand(process.argv.slice(2));
  const child = spawn(command, args, {
    cwd: rootDir,
    env: buildLocalPostgresEnv(),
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
