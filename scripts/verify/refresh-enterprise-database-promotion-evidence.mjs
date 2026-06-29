import { execFileSync, spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  buildEnvFileRuntimeEnv,
  loadEnvFile,
  requiredDatabasePromotionEnvKeys
} from "../dev/run-with-env-file.mjs";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const refreshSteps = [
  {
    args: ["run", "db:verify:live"],
    command: "npm",
    name: "live database schema, migration, restore, and import verification"
  },
  {
    args: ["run", "verify:enterprise:postgres"],
    command: "npm",
    name: "PostgreSQL-backed enterprise production readiness"
  },
  {
    args: ["run", "verify:enterprise-database-completion"],
    command: "npm",
    name: "database completion contract"
  },
  {
    args: ["run", "db:backup:encrypted"],
    command: "npm",
    name: "encrypted logical backup manifest"
  },
  {
    args: ["run", "db:restore-drill", "--", "--require-encrypted-backup"],
    command: "npm",
    name: "encrypted logical restore drill"
  },
  {
    args: ["run", "db:archive-ops-evidence"],
    command: "npm",
    name: "database operations evidence archive"
  },
  {
    args: ["run", "db:archive-ai-ops-evidence"],
    command: "npm",
    name: "AI operations evidence archive"
  },
  {
    args: ["run", "db:provider-recovery-evidence:write"],
    command: "npm",
    name: "database provider recovery evidence materialization"
  },
  {
    args: ["run", "verify:enterprise-database-provider-recovery-evidence"],
    command: "npm",
    name: "database provider recovery evidence semantic gate"
  },
  {
    args: ["run", "verify:enterprise-database-promotion-evidence"],
    command: "npm",
    name: "promotion evidence semantic gate"
  }
];

export function databasePromotionEvidenceRefreshSteps() {
  return refreshSteps.map((step) => ({
    args: [...step.args],
    command: step.command,
    name: step.name
  }));
}

export function parseRefreshArgs(argv) {
  const options = {
    allowDirty: false,
    envFile: ".env"
  };

  for (const arg of argv) {
    if (arg === "--allow-dirty") {
      options.allowDirty = true;
    } else if (arg.startsWith("--env-file=")) {
      options.envFile = arg.slice("--env-file=".length);
    } else {
      throw new Error(
        `Unknown refresh option: ${arg}. Use --env-file=<path> or --allow-dirty.`
      );
    }
  }

  return options;
}

export function currentGitStatusShort() {
  return execFileSync("git", ["status", "--short"], {
    cwd: rootDir,
    encoding: "utf8"
  }).trim();
}

function assertCleanWorktree({ allowDirty }) {
  const status = currentGitStatusShort();

  if (status && !allowDirty) {
    throw new Error(
      [
        "Refusing to refresh promotion evidence from a dirty worktree.",
        "Commit or stash code changes first so release provenance is clean.",
        "Use --allow-dirty only for diagnostics, never for a production promotion packet."
      ].join(" ")
    );
  }
}

function runStep(step, env) {
  return new Promise((resolve, reject) => {
    console.error(`\n[enterprise-db-promotion] ${step.name}`);
    const child = spawn(step.command, step.args, {
      cwd: rootDir,
      env,
      stdio: "inherit"
    });

    child.on("error", reject);
    child.on("exit", (code, signal) => {
      if (signal) {
        reject(new Error(`${step.name} exited by signal ${signal}.`));
        return;
      }

      if (code !== 0) {
        reject(new Error(`${step.name} failed with exit code ${code}.`));
        return;
      }

      resolve();
    });
  });
}

async function main() {
  const options = parseRefreshArgs(process.argv.slice(2));
  assertCleanWorktree(options);
  const { env, ignoredFileKeys } = buildEnvFileRuntimeEnv({
    fileEnv: loadEnvFile(options.envFile),
    requiredKeys: requiredDatabasePromotionEnvKeys
  });

  if (ignoredFileKeys.length > 0) {
    console.error(
      `Ignored process-control keys from ${options.envFile}: ${ignoredFileKeys
        .sort()
        .join(", ")}`
    );
  }

  for (const step of refreshSteps) {
    await runStep(step, env);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
