import { describe, expect, it } from "vitest";
import {
  buildEnvFileRuntimeEnv,
  isPlaceholderEnvValue,
  parseEnvFileRunnerArgs,
  requiredDatabasePromotionEnvKeys
} from "../../scripts/dev/run-with-env-file.mjs";
import {
  databasePromotionEvidenceRefreshSteps,
  parseRefreshArgs
} from "../../scripts/verify/refresh-enterprise-database-promotion-evidence.mjs";

describe("env-file command runner", () => {
  it("loads safe env keys while keeping process-control keys from the file out", () => {
    const { env, ignoredFileKeys } = buildEnvFileRuntimeEnv({
      fileEnv: {
        DATABASE_URL: "postgres://file-app@example.invalid/digentra",
        NODE_OPTIONS: "--require ./unexpected.js",
        PATH: "/tmp/untrusted-bin",
        SAFE_FLAG: "from-file"
      },
      requiredKeys: ["DATABASE_URL"],
      runtimeEnv: {
        DATABASE_URL: "",
        PATH: "/usr/bin",
        SAFE_FLAG: "from-runtime"
      }
    });

    expect(env.DATABASE_URL).toBe("postgres://file-app@example.invalid/digentra");
    expect(env.NODE_OPTIONS).toBeUndefined();
    expect(env.PATH).toBe("/usr/bin");
    expect(env.SAFE_FLAG).toBe("from-runtime");
    expect(ignoredFileKeys.sort()).toEqual(["NODE_OPTIONS", "PATH"]);
  });

  it("fails closed when required keys are missing or placeholders", () => {
    expect(() =>
      buildEnvFileRuntimeEnv({
        fileEnv: {
          DATABASE_URL: "<secret>",
          DATABASE_MIGRATION_URL: "postgres://migrator@example.invalid/digentra"
        },
        requiredKeys: ["DATABASE_URL", "DATABASE_MIGRATION_URL"],
        runtimeEnv: {}
      })
    ).toThrow(/DATABASE_URL/u);
    expect(isPlaceholderEnvValue("set-in-secret-manager")).toBe(true);
    expect(isPlaceholderEnvValue("real-value")).toBe(false);
  });

  it("parses env-file runner options without accepting command-less runs", () => {
    expect(
      parseEnvFileRunnerArgs([
        "--env-file=.env.live",
        "--require=DATABASE_URL",
        "--require-keys=DATABASE_BACKUP_URL,DATABASE_RESTORE_URL",
        "--",
        "npm",
        "run",
        "db:verify:live"
      ])
    ).toEqual({
      allowMissingEnvFile: false,
      args: ["run", "db:verify:live"],
      command: "npm",
      envFile: ".env.live",
      requiredKeys: [
        "DATABASE_URL",
        "DATABASE_BACKUP_URL",
        "DATABASE_RESTORE_URL"
      ]
    });

    expect(() => parseEnvFileRunnerArgs(["--require=DATABASE_URL"])).toThrow(
      /Usage/u
    );
  });

  it("allows CI runtime env to satisfy required keys when the env file is optional", () => {
    expect(
      parseEnvFileRunnerArgs([
        "--allow-missing-env-file",
        "--require=DATABASE_URL",
        "--",
        "node",
        "scripts/e2e/enterprise-ui-read-model-smoke.mjs"
      ])
    ).toEqual({
      allowMissingEnvFile: true,
      args: ["scripts/e2e/enterprise-ui-read-model-smoke.mjs"],
      command: "node",
      envFile: ".env",
      requiredKeys: ["DATABASE_URL"]
    });

    const { env } = buildEnvFileRuntimeEnv({
      fileEnv: {},
      requiredKeys: ["DATABASE_URL"],
      runtimeEnv: {
        DATABASE_URL: "postgres://runtime@example.invalid/digentra"
      }
    });

    expect(env.DATABASE_URL).toBe("postgres://runtime@example.invalid/digentra");
  });
});

describe("database promotion evidence refresh runner", () => {
  it("pins every live artifact step needed by the promotion evidence gate", () => {
    const steps = databasePromotionEvidenceRefreshSteps();

    expect(steps.map((step) => step.args.join(" "))).toEqual([
      "run db:verify:live",
      "run verify:enterprise:postgres",
      "run verify:enterprise-database-completion",
      "run db:backup:encrypted",
      "run db:restore-drill -- --require-encrypted-backup",
      "run db:archive-ops-evidence",
      "run db:archive-ai-ops-evidence",
      "run db:provider-recovery-evidence:write",
      "run verify:enterprise-database-provider-recovery-evidence",
      "run verify:enterprise-database-promotion-evidence"
    ]);
    expect(requiredDatabasePromotionEnvKeys).toEqual(
      expect.arrayContaining([
        "DATABASE_URL",
        "DATABASE_MIGRATION_URL",
        "DATABASE_BACKUP_ENCRYPTION_KEY",
        "ENTERPRISE_DATABASE_PROVIDER_RECOVERY_EVIDENCE_JSON",
        "DATABASE_RESTORE_ADMIN_URL",
        "REQUIRE_DB_ROLE_DRILL",
        "DB_RUNTIME_ROLE"
      ])
    );
  });

  it("keeps dirty-worktree promotion refresh opt-in", () => {
    expect(parseRefreshArgs(["--env-file=.env.live", "--allow-dirty"])).toEqual({
      allowDirty: true,
      envFile: ".env.live"
    });
    expect(() => parseRefreshArgs(["--unknown"])).toThrow(/Unknown refresh option/u);
  });
});
