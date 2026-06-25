import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const emptyEnvFilePath = path.join(rootDir, "work", "cloudflare-api-worker-empty.env");
const forbiddenWorkerEnvKeys = [
  "DATABASE_URL",
  "DATABASE_MIGRATION_URL",
  "DATABASE_BACKUP_URL",
  "DATABASE_RESTORE_URL",
  "DATABASE_ROLE_DRILL_URL",
  "DATABASE_BACKUP_ENCRYPTION_KEY",
  "OPENAI_API_KEY",
  "GEMINI_API_KEY",
  "GOOGLE_GENERATIVE_AI_API_KEY",
  "FAL_KEY",
  "ENTERPRISE_SESSION_TOKEN_SECRET",
  "ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET"
];

function sanitizedEnvironment() {
  const env = { ...process.env };

  for (const key of forbiddenWorkerEnvKeys) {
    delete env[key];
  }

  return env;
}

async function main() {
  await fs.mkdir(path.dirname(emptyEnvFilePath), { recursive: true });
  await fs.writeFile(emptyEnvFilePath, "", "utf8");

  const envName = process.env.CLOUDFLARE_API_WORKER_ENV?.trim() || "local";
  const port = process.env.CLOUDFLARE_API_WORKER_PORT?.trim() || "8788";
  const args = [
    "wrangler",
    "dev",
    "--config",
    "wrangler.api.jsonc",
    "--env",
    envName,
    "--env-file",
    emptyEnvFilePath,
    "--port",
    port,
    "--ip",
    "127.0.0.1"
  ];
  const child = spawn("npx", args, {
    env: sanitizedEnvironment(),
    stdio: "inherit"
  });

  child.on("exit", (code, signal) => {
    if (signal) {
      process.kill(process.pid, signal);
      return;
    }

    process.exit(code ?? 0);
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
