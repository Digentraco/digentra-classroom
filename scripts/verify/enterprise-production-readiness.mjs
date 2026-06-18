import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { buildReleaseProvenance } from "../lib/releaseProvenance.mjs";

const rootDir = process.cwd();
const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
const reportPath = path.join(rootDir, "work", "enterprise-production-readiness-report.json");
const includeAudit = process.argv.includes("--include-audit");
const includePostgres =
  process.argv.includes("--include-postgres") || process.argv.includes("--postgres-live");

const staticDatabaseContractEnv = {
  DATABASE_BACKUP_ENCRYPTION_KEY: "",
  DATABASE_BACKUP_RETENTION_DAYS: "",
  DATABASE_BACKUP_URL: "",
  DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES: "",
  DATABASE_MIGRATION_URL: "",
  DATABASE_PITR_ENABLED: "",
  DATABASE_PITR_RPO_MINUTES: "",
  DATABASE_PITR_RTO_MINUTES: "",
  DATABASE_RESTORE_URL: "",
  DATABASE_RESTORE_DRILL_CADENCE_DAYS: "",
  DATABASE_ROLE_DRILL_URL: "",
  DATABASE_SSL: "",
  DATABASE_URL: "",
  DATABASE_WAL_ARCHIVE_ENABLED: "",
  DB_CONNECTION_TIMEOUT_MS: "",
  DB_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS: "",
  DB_IDLE_TIMEOUT_MS: "",
  DB_LOCK_TIMEOUT_MS: "",
  DB_MIGRATION_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS: "",
  DB_MIGRATION_LOCK_TIMEOUT_MS: "",
  DB_MIGRATION_STATEMENT_TIMEOUT_MS: "",
  DB_POOL_MAX: "",
  DB_STATEMENT_TIMEOUT_MS: "",
  REQUIRE_DB_ROLE_DRILL: ""
};

const baseChecks = [
  {
    command: ["run", "typecheck"],
    name: "typecheck",
    required: true,
    title: "TypeScript type safety"
  },
  {
    command: ["run", "lint"],
    name: "lint",
    required: true,
    title: "ESLint code quality"
  },
  {
    command: ["run", "verify:enterprise-api-contract"],
    name: "enterprise-api-contract",
    required: true,
    title: "Enterprise API contract coverage"
  },
  {
    command: ["run", "verify:enterprise-route-auth"],
    name: "enterprise-route-auth",
    required: true,
    title: "Enterprise API authorization coverage"
  },
  {
    command: ["run", "verify:enterprise-access-control-ui"],
    name: "enterprise-access-control-ui",
    required: true,
    title: "Access Control UI destructive-action review, recovery, and screenshot coverage"
  },
  {
    command: ["run", "verify:enterprise-roster-management-ui"],
    name: "enterprise-roster-management-ui",
    required: true,
    title: "Roster Management UI recovery, idempotent import, and screenshot coverage"
  },
  {
    command: ["run", "verify:enterprise-security-settings-ui"],
    name: "enterprise-security-settings-ui",
    required: true,
    title: "Security Settings UI recovery, identity controls, and screenshot coverage"
  },
  {
    command: ["run", "verify:enterprise-assignment-management-ui"],
    name: "enterprise-assignment-management-ui",
    required: true,
    title: "Assignment Management UI recovery, LMS sync, and screenshot coverage"
  },
  {
    command: ["run", "verify:enterprise-data-governance-ui"],
    name: "enterprise-data-governance-ui",
    required: true,
    title: "Data Governance UI recovery, privacy controls, and screenshot coverage"
  },
  {
    command: ["run", "verify:enterprise-reports-ui"],
    name: "enterprise-reports-ui",
    required: true,
    title: "Enterprise Reports UI recovery, export controls, and screenshot coverage"
  },
  {
    command: ["run", "verify:enterprise-billing-ui"],
    name: "enterprise-billing-ui",
    required: true,
    title: "Billing UI recovery, plan controls, and screenshot coverage"
  },
  {
    command: ["run", "verify:enterprise-cross-workflow-ui"],
    name: "enterprise-cross-workflow-ui",
    required: true,
    title: "Cross-workflow UI responsive, keyboard, and network recovery sweep"
  },
  {
    command: ["run", "verify:enterprise-role-journey-ui"],
    name: "enterprise-role-journey-ui",
    required: true,
    title: "Role-based enterprise journey E2E coverage"
  },
  {
    command: ["run", "verify:enterprise-session-tenant-operation-ui"],
    name: "enterprise-session-tenant-operation-ui",
    required: true,
    title: "Session, tenant, and long-running operation UI resilience"
  },
  {
    command: ["run", "verify:enterprise-district-launch-ui"],
    name: "enterprise-district-launch-ui",
    required: true,
    title: "District Launch UI pagination, retry recovery, and screenshot coverage"
  },
  {
    command: ["run", "verify:enterprise-compliance-policy-ui"],
    name: "enterprise-compliance-policy-ui",
    required: true,
    title: "Compliance Policy UI remediation queue, retry recovery, and screenshot coverage"
  },
  {
    command: ["run", "verify:enterprise-admin-command-center-ui"],
    name: "enterprise-admin-command-center-ui",
    required: true,
    title: "Admin Command Center recovery, accessibility, and screenshot coverage"
  },
  {
    command: ["run", "verify:enterprise-object-auth"],
    name: "enterprise-object-auth",
    required: true,
    title: "Enterprise object-level authorization coverage"
  },
  {
    command: ["run", "verify:enterprise-webhook-replay"],
    name: "enterprise-webhook-replay",
    required: true,
    title: "Enterprise webhook replay defense"
  },
  {
    command: ["run", "verify:enterprise-integration-allowlist"],
    name: "enterprise-integration-allowlist",
    required: true,
    title: "Enterprise outbound integration allowlist"
  },
  {
    command: ["run", "verify:enterprise-ai-provider-resilience"],
    name: "enterprise-ai-provider-resilience",
    required: true,
    title: "Enterprise AI provider timeout, circuit-breaker, and redaction"
  },
  {
    command: ["run", "verify:enterprise-ai-provider-observability"],
    name: "enterprise-ai-provider-observability",
    required: true,
    title: "Enterprise AI provider SLA, cost anomaly, and model rollback controls"
  },
  {
    command: ["run", "verify:enterprise-ai-eval-failover"],
    name: "enterprise-ai-eval-failover",
    required: true,
    title: "Enterprise AI evaluation regression, provider failover, and incident playbooks"
  },
  {
    command: ["run", "verify:enterprise-ai-ops-evidence-archive"],
    name: "enterprise-ai-ops-evidence-archive",
    required: true,
    title: "Enterprise AI operations evidence archive"
  },
  {
    command: ["run", "verify:enterprise-ai-ops-evidence-access"],
    name: "enterprise-ai-ops-evidence-access",
    required: true,
    title: "Enterprise AI operations evidence access and export filters"
  },
  {
    command: ["run", "verify:enterprise-provider-credential-rotation"],
    name: "enterprise-provider-credential-rotation",
    required: true,
    title: "Enterprise AI provider credential rotation"
  },
  {
    command: ["run", "verify:enterprise-idempotency-keys"],
    name: "enterprise-idempotency-keys",
    required: true,
    title: "Enterprise API idempotency keys"
  },
  {
    command: ["run", "verify:enterprise-db"],
    env: staticDatabaseContractEnv,
    name: "enterprise-db",
    required: true,
    title: "Enterprise database readiness static contract"
  },
  {
    command: ["run", "verify:enterprise-security-baseline"],
    name: "enterprise-security-baseline",
    required: true,
    title: "Enterprise security baseline and delivery ledger"
  },
  {
    command: ["run", "verify:enterprise-continuity-ledger"],
    name: "enterprise-continuity-ledger",
    required: true,
    title: "Enterprise continuity ledger and cold-context resume protocol"
  },
  {
    command: ["run", "verify:enterprise-secops-provenance"],
    name: "enterprise-secops-provenance",
    required: true,
    title: "Enterprise SecOps provenance, secret hygiene, SBOM, and release artifact evidence"
  },
  {
    command: ["run", "verify:enterprise-production-config"],
    name: "enterprise-production-config",
    required: true,
    title: "Enterprise production configuration contract"
  },
  {
    command: ["run", "smoke:cloudflare-edge-preview"],
    name: "cloudflare-edge-preview-smoke",
    required: true,
    title: "Cloudflare Worker edge preview smoke"
  },
  {
    command: ["run", "verify:cloudflare-deployment"],
    name: "cloudflare-deployment",
    required: true,
    title: "Cloudflare edge deployment contract"
  },
  {
    command: ["run", "verify:mobile-release"],
    name: "mobile-release",
    required: true,
    title: "Expo mobile release contract"
  },
  {
    command: ["run", "smoke:enterprise"],
    env: {
      ENTERPRISE_STATE_BACKEND: "file"
    },
    name: "enterprise-smoke",
    required: true,
    title: "Enterprise smoke gates"
  }
];

const promotionEvidenceCheck = {
  command: ["run", "verify:enterprise-database-promotion-evidence"],
  name: "enterprise-database-promotion-evidence",
  required: true,
  title: "Enterprise database promotion evidence packet"
};

const auditCheck = {
  command: ["run", "audit"],
  name: "npm-audit",
  required: true,
  title: "Dependency vulnerability audit"
};

const postgresCheckEnv = {
  ENTERPRISE_STATE_BACKEND: "postgres"
};

const postgresChecks = [
  {
    command: ["run", "db:verify:live"],
    env: postgresCheckEnv,
    name: "enterprise-db-live",
    required: true,
    title: "Live PostgreSQL migration, restore, and import readiness"
  },
  {
    command: ["run", "db:restore-drill", "--", "--require-encrypted-backup"],
    env: postgresCheckEnv,
    name: "enterprise-db-logical-restore-drill",
    required: true,
    title: "PostgreSQL logical backup restore drill"
  },
  {
    command: ["run", "db:archive-ops-evidence"],
    env: postgresCheckEnv,
    name: "enterprise-db-operations-evidence-archive",
    required: true,
    title: "PostgreSQL database operations evidence archive"
  },
  {
    command: ["run", "db:archive-ai-ops-evidence"],
    env: postgresCheckEnv,
    name: "enterprise-ai-ops-evidence-archive-postgres",
    required: true,
    title: "PostgreSQL AI operations evidence archive"
  },
  {
    command: ["run", "smoke:enterprise-ai-provider-governance"],
    env: postgresCheckEnv,
    name: "enterprise-ai-provider-governance-postgres-smoke",
    required: true,
    title: "PostgreSQL AI provider governance smoke"
  },
  {
    command: ["run", "smoke:enterprise-ai-ledger"],
    env: postgresCheckEnv,
    name: "enterprise-ai-ledger-postgres-smoke",
    required: true,
    title: "PostgreSQL AI job ledger smoke"
  },
  {
    command: ["run", "smoke:enterprise-ai-policy-preflight"],
    env: postgresCheckEnv,
    name: "enterprise-ai-policy-preflight-postgres-smoke",
    required: true,
    title: "PostgreSQL AI policy preflight smoke"
  },
  {
    command: ["run", "smoke:enterprise-ai-media-storage"],
    env: postgresCheckEnv,
    name: "enterprise-ai-media-storage-postgres-smoke",
    required: true,
    title: "PostgreSQL AI media storage lifecycle smoke"
  },
  {
    command: ["run", "smoke:enterprise-ai-outbox-dispatcher"],
    env: postgresCheckEnv,
    name: "enterprise-ai-outbox-dispatcher-postgres-smoke",
    required: true,
    title: "PostgreSQL AI outbox dispatcher smoke"
  },
  {
    command: ["run", "smoke:enterprise-ai-operations-console"],
    env: postgresCheckEnv,
    name: "enterprise-ai-operations-postgres-smoke",
    required: true,
    title: "PostgreSQL AI operations console smoke"
  },
  {
    command: ["run", "test:e2e:enterprise-ui:postgres"],
    env: postgresCheckEnv,
    name: "enterprise-ui-postgres-e2e",
    required: true,
    title: "PostgreSQL enterprise web UI E2E smoke"
  }
];

function excerpt(value, limit = 4_000) {
  if (!value) {
    return "";
  }

  return value.length > limit ? value.slice(-limit) : value;
}

function extractLastJsonObject(output) {
  const starts = [];

  for (let index = output.indexOf("{"); index !== -1; index = output.indexOf("{", index + 1)) {
    starts.push(index);
  }

  for (const start of starts.reverse()) {
    try {
      return JSON.parse(output.slice(start).trim());
    } catch {
      // Keep scanning backward; npm banners and command output may contain braces.
    }
  }

  return undefined;
}

function runCheck(check) {
  return new Promise((resolve) => {
    const startedAt = Date.now();
    const child = spawn(npmCommand, check.command, {
      cwd: rootDir,
      env: {
        ...process.env,
        ...(check.env ?? {}),
        FORCE_COLOR: "0"
      },
      stdio: ["ignore", "pipe", "pipe"]
    });

    let stdout = "";
    let stderr = "";
    let spawnError;

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    child.on("error", (error) => {
      spawnError = error;
    });

    child.on("close", (code, signal) => {
      const passed = code === 0 && !spawnError;

      resolve({
        command: [npmCommand, ...check.command].join(" "),
        durationMs: Date.now() - startedAt,
        ...(check.env ? { envKeys: Object.keys(check.env).sort() } : {}),
        exitCode: code,
        name: check.name,
        parsedResult: extractLastJsonObject(stdout),
        required: check.required,
        signal,
        status: passed ? "passed" : "failed",
        stderrExcerpt: excerpt(stderr),
        stdoutExcerpt: excerpt(stdout),
        title: check.title,
        ...(spawnError ? { error: spawnError.message } : {})
      });
    });
  });
}

function createEnvironmentCheckResult() {
  const hasDatabaseUrl = Boolean(process.env.DATABASE_URL?.trim());
  const hasBackupUrl = Boolean(process.env.DATABASE_BACKUP_URL?.trim());
  const hasBackupEncryptionKey = Boolean(process.env.DATABASE_BACKUP_ENCRYPTION_KEY?.trim());
  const hasBackupRetentionDays = Boolean(process.env.DATABASE_BACKUP_RETENTION_DAYS?.trim());
  const hasEnterpriseStateBackend =
    process.env.ENTERPRISE_STATE_BACKEND?.trim().toLowerCase() === "postgres";
  const hasOperationsEvidenceMaxAgeMinutes = Boolean(
    process.env.DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES?.trim()
  );
  const hasPitrEnabled = ["1", "true", "yes", "enabled", "require", "required"].includes(
    process.env.DATABASE_PITR_ENABLED?.trim().toLowerCase() ?? ""
  );
  const hasWalArchiveEnabled = ["1", "true", "yes", "enabled", "require", "required"].includes(
    process.env.DATABASE_WAL_ARCHIVE_ENABLED?.trim().toLowerCase() ?? ""
  );
  const hasPitrRpoMinutes = Boolean(process.env.DATABASE_PITR_RPO_MINUTES?.trim());
  const hasPitrRtoMinutes = Boolean(process.env.DATABASE_PITR_RTO_MINUTES?.trim());
  const hasRestoreUrl = Boolean(process.env.DATABASE_RESTORE_URL?.trim());
  const hasRestoreDrillCadenceDays = Boolean(
    process.env.DATABASE_RESTORE_DRILL_CADENCE_DAYS?.trim()
  );
  const hasDbConnectionTimeout = Boolean(process.env.DB_CONNECTION_TIMEOUT_MS?.trim());
  const hasDbIdleTimeout = Boolean(process.env.DB_IDLE_TIMEOUT_MS?.trim());
  const hasDbStatementTimeout = Boolean(process.env.DB_STATEMENT_TIMEOUT_MS?.trim());
  const hasDbLockTimeout = Boolean(process.env.DB_LOCK_TIMEOUT_MS?.trim());
  const hasDbIdleInTransactionTimeout = Boolean(
    process.env.DB_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS?.trim()
  );
  const hasDbMigrationStatementTimeout = Boolean(
    process.env.DB_MIGRATION_STATEMENT_TIMEOUT_MS?.trim()
  );
  const hasDbMigrationLockTimeout = Boolean(process.env.DB_MIGRATION_LOCK_TIMEOUT_MS?.trim());
  const hasDbMigrationIdleInTransactionTimeout = Boolean(
    process.env.DB_MIGRATION_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS?.trim()
  );
  const hasDbPoolMax = Boolean(process.env.DB_POOL_MAX?.trim());
  const hasRoleDrillUrl = Boolean(process.env.DATABASE_ROLE_DRILL_URL?.trim());
  const requiresRoleDrill = ["1", "true", "yes", "require", "required"].includes(
    process.env.REQUIRE_DB_ROLE_DRILL?.trim().toLowerCase() ?? ""
  );
  const missing = [
    hasDatabaseUrl ? undefined : "DATABASE_URL",
    hasBackupUrl ? undefined : "DATABASE_BACKUP_URL",
    hasBackupEncryptionKey ? undefined : "DATABASE_BACKUP_ENCRYPTION_KEY",
    hasPitrEnabled ? undefined : "DATABASE_PITR_ENABLED",
    hasWalArchiveEnabled ? undefined : "DATABASE_WAL_ARCHIVE_ENABLED",
    hasPitrRpoMinutes ? undefined : "DATABASE_PITR_RPO_MINUTES",
    hasPitrRtoMinutes ? undefined : "DATABASE_PITR_RTO_MINUTES",
    hasBackupRetentionDays ? undefined : "DATABASE_BACKUP_RETENTION_DAYS",
    hasOperationsEvidenceMaxAgeMinutes
      ? undefined
      : "DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES",
    hasRestoreUrl ? undefined : "DATABASE_RESTORE_URL",
    hasRestoreDrillCadenceDays ? undefined : "DATABASE_RESTORE_DRILL_CADENCE_DAYS",
    hasRoleDrillUrl ? undefined : "DATABASE_ROLE_DRILL_URL",
    hasDbConnectionTimeout ? undefined : "DB_CONNECTION_TIMEOUT_MS",
    hasDbIdleTimeout ? undefined : "DB_IDLE_TIMEOUT_MS",
    hasDbStatementTimeout ? undefined : "DB_STATEMENT_TIMEOUT_MS",
    hasDbLockTimeout ? undefined : "DB_LOCK_TIMEOUT_MS",
    hasDbIdleInTransactionTimeout ? undefined : "DB_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS",
    hasDbMigrationStatementTimeout ? undefined : "DB_MIGRATION_STATEMENT_TIMEOUT_MS",
    hasDbMigrationLockTimeout ? undefined : "DB_MIGRATION_LOCK_TIMEOUT_MS",
    hasDbMigrationIdleInTransactionTimeout
      ? undefined
      : "DB_MIGRATION_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS",
    hasDbPoolMax ? undefined : "DB_POOL_MAX",
    hasEnterpriseStateBackend ? undefined : "ENTERPRISE_STATE_BACKEND=postgres",
    requiresRoleDrill ? undefined : "REQUIRE_DB_ROLE_DRILL"
  ].filter(Boolean);

  return {
    command: "ENTERPRISE_STATE_BACKEND=postgres DATABASE_URL=<set> DATABASE_BACKUP_URL=<set> DATABASE_BACKUP_ENCRYPTION_KEY=<secret> DATABASE_PITR_ENABLED=true DATABASE_WAL_ARCHIVE_ENABLED=true DATABASE_PITR_RPO_MINUTES=15 DATABASE_PITR_RTO_MINUTES=30 DATABASE_BACKUP_RETENTION_DAYS=35 DATABASE_RESTORE_DRILL_CADENCE_DAYS=30 DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES=60 DATABASE_RESTORE_URL=<set> DATABASE_ROLE_DRILL_URL=<set> DB_CONNECTION_TIMEOUT_MS=5000 DB_IDLE_TIMEOUT_MS=30000 DB_STATEMENT_TIMEOUT_MS=30000 DB_LOCK_TIMEOUT_MS=5000 DB_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS=60000 DB_MIGRATION_STATEMENT_TIMEOUT_MS=300000 DB_MIGRATION_LOCK_TIMEOUT_MS=5000 DB_MIGRATION_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS=60000 DB_POOL_MAX=20 REQUIRE_DB_ROLE_DRILL=true npm run verify:enterprise:postgres",
    durationMs: 0,
    name: "postgres-live-env",
    reason: missing.length
      ? `${missing.join(", ")} required for live PostgreSQL readiness checks.`
      : "PostgreSQL authority backend, runtime, timeout policy, PITR/WAL policy, encrypted backup, restore, and role-drill URLs are configured for live readiness checks.",
    required: true,
    status: missing.length === 0 ? "passed" : "failed",
    title: "PostgreSQL live readiness environment"
  };
}

function createSkippedPostgresCheckResult(check) {
  return {
    command: [npmCommand, ...check.command].join(" "),
    durationMs: 0,
    name: check.name,
    reason: "Skipped because PostgreSQL live readiness environment variables are missing.",
    required: false,
    status: "skipped",
    title: check.title
  };
}

function createReadinessReport(results) {
  const failedRequired = results.filter(
    (result) => result.required && result.status !== "passed"
  );

  return {
    generatedAt: new Date().toISOString(),
    includeAudit,
    includePostgres,
    ok: failedRequired.length === 0,
    releaseProvenance: buildReleaseProvenance({
      rootDir,
      tool: "scripts/verify/enterprise-production-readiness.mjs"
    }),
    reportPath,
    results,
    summary: {
      failedRequired: failedRequired.length,
      passed: results.filter((result) => result.status === "passed").length,
      skipped: results.filter((result) => result.status === "skipped").length,
      total: results.length
    }
  };
}

async function writeReadinessReport(report) {
  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const checks = [...baseChecks];
  const results = [];
  let shouldRunChecks = true;

  if (includePostgres) {
    const envResult = createEnvironmentCheckResult();
    results.push(envResult);

    if (envResult.status === "passed") {
      checks.push(...postgresChecks);
    } else {
      shouldRunChecks = false;
      results.push(...postgresChecks.map(createSkippedPostgresCheckResult));
    }
  }

  if (includeAudit) {
    checks.push(auditCheck);
  }

  if (shouldRunChecks) {
    for (const check of checks) {
      results.push(await runCheck(check));
    }
  }

  if (!includeAudit) {
    results.push({
      command: `${npmCommand} run audit`,
      durationMs: 0,
      name: auditCheck.name,
      reason: "Run npm run verify:enterprise:audit when registry access is available.",
      required: false,
      status: "skipped",
      title: auditCheck.title
    });
  }

  let report = createReadinessReport(results);

  if (shouldRunChecks && report.ok) {
    await writeReadinessReport(report);
    results.push(await runCheck(promotionEvidenceCheck));
    report = createReadinessReport(results);
  }

  await writeReadinessReport(report);

  console.log(
    JSON.stringify(
      {
        ok: report.ok,
        reportPath,
        checks: results.map((result) => ({
          durationMs: result.durationMs,
          name: result.name,
          status: result.status
        }))
      },
      null,
      2
    )
  );

  if (!report.ok) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
