import fs from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-database-promotion-evidence-report.json");

const requiredFiles = [
  "package.json",
  "scripts/verify/enterprise-production-readiness.mjs",
  "scripts/verify/enterprise-database-completion-contract.mjs",
  ".github/workflows/enterprise-readiness.yml",
  "docs/enterprise-postgres-foundation.md",
  "docs/enterprise-deployment.md",
  "docs/enterprise-secops-provenance.md",
  "docs/enterprise-security-baseline.md"
];

const sourceContracts = [
  {
    file: "package.json",
    title: "Database promotion evidence commands are exposed",
    checks: [
      {
        name: "database-promotion-package-scripts",
        tokens: [
          "\"verify:enterprise-database-promotion-evidence\": \"node scripts/verify/enterprise-database-promotion-evidence-contract.mjs\"",
          "\"verify:enterprise-db\": \"npm run db:verify && npm run verify:enterprise-database-completion && npm run verify:enterprise-database-promotion-evidence\"",
          "\"verify:enterprise:postgres\": \"npm run test:unit && node scripts/verify/enterprise-production-readiness.mjs --include-postgres\"",
          "\"db:backup:encrypted\": \"node scripts/db/create-logical-backup.mjs --require-encryption\"",
          "\"db:restore-drill\": \"node scripts/db/run-logical-restore-drill.mjs --create-backup\"",
          "\"db:archive-ops-evidence\": \"tsx scripts/db/archiveDatabaseOperationsEvidence.ts\"",
          "\"db:archive-ai-ops-evidence\": \"tsx scripts/db/archiveAiOperationsEvidence.ts\""
        ]
      }
    ]
  },
  {
    file: "scripts/verify/enterprise-production-readiness.mjs",
    title: "Production readiness runs the database promotion evidence gate",
    checks: [
      {
        name: "production-readiness-database-promotion-evidence",
        tokens: [
          "verify:enterprise-database-promotion-evidence",
          "enterprise-database-promotion-evidence",
          "Enterprise database promotion evidence packet",
          "staticDatabaseContractEnv",
          "DATABASE_PITR_ENABLED",
          "DATABASE_WAL_ARCHIVE_ENABLED",
          "DATABASE_BACKUP_RETENTION_DAYS",
          "DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES",
          "DB_MIGRATION_LOCK_TIMEOUT_MS",
          "DB_MIGRATION_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS",
          "DB_MIGRATION_STATEMENT_TIMEOUT_MS",
          "DB_LOCK_TIMEOUT_MS",
          "DATABASE_URL: \"\"",
          "Enterprise database readiness static contract",
          "enterprise-db-live",
          "enterprise-db-logical-restore-drill",
          "enterprise-db-operations-evidence-archive",
          "enterprise-ai-ops-evidence-archive-postgres",
          "enterprise-ui-postgres-e2e"
        ]
      }
    ]
  },
  {
    file: "scripts/verify/enterprise-database-completion-contract.mjs",
    title: "Database completion gate requires the promotion evidence contract",
    checks: [
      {
        name: "database-completion-requires-promotion-evidence",
        tokens: [
          "scripts/verify/enterprise-database-promotion-evidence-contract.mjs",
          "verify:enterprise-database-promotion-evidence",
          "enterprise-database-promotion-evidence",
          "Database Promotion Evidence Gate",
          "work/enterprise-database-promotion-evidence-report.json"
        ]
      }
    ]
  },
  {
    file: ".github/workflows/enterprise-readiness.yml",
    title: "CI preserves the PostgreSQL promotion evidence packet",
    checks: [
      {
        name: "ci-postgres-promotion-evidence",
        tokens: [
          "postgres:16",
          "server/db/production-role-bootstrap.sql",
          "CI_DB_APP_PASSWORD",
          "CI_DB_MIGRATOR_PASSWORD",
          "CI_DB_BACKUP_PASSWORD",
          "CI_DB_RESTORE_PASSWORD",
          "DATABASE_URL",
          "DATABASE_BACKUP_URL",
          "DATABASE_BACKUP_ENCRYPTION_KEY",
          "DATABASE_PITR_ENABLED",
          "DATABASE_WAL_ARCHIVE_ENABLED",
          "DATABASE_PITR_RPO_MINUTES",
          "DATABASE_PITR_RTO_MINUTES",
          "DATABASE_BACKUP_RETENTION_DAYS",
          "DATABASE_RESTORE_DRILL_CADENCE_DAYS",
          "DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES",
          "DATABASE_MIGRATION_URL",
          "DATABASE_RESTORE_URL",
          "DB_CONNECTION_TIMEOUT_MS",
          "DB_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS",
          "DB_IDLE_TIMEOUT_MS",
          "DB_LOCK_TIMEOUT_MS",
          "DB_MIGRATION_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS",
          "DB_MIGRATION_LOCK_TIMEOUT_MS",
          "DB_MIGRATION_STATEMENT_TIMEOUT_MS",
          "DB_POOL_MAX",
          "DB_STATEMENT_TIMEOUT_MS",
          "DATABASE_ROLE_DRILL_URL",
          "REQUIRE_DB_ROLE_DRILL",
          "DB_RUNTIME_ROLE",
          "DB_MIGRATION_ROLE",
          "DB_OWNER_ROLE",
          "DB_BACKUP_ROLE",
          "DB_RESTORE_ROLE",
          "digentra_app",
          "digentra_migrator",
          "digentra_backup",
          "digentra_restore",
          "npm run verify:enterprise:postgres",
          "npm run verify:enterprise-secops-provenance",
          "actions/upload-artifact@v4",
          "work/*.json"
        ]
      }
    ]
  },
  {
    file: "docs/enterprise-postgres-foundation.md",
    title: "PostgreSQL foundation defines promotion evidence requirements",
    checks: [
      {
        name: "postgres-foundation-promotion-evidence",
        tokens: [
          "Database Promotion Evidence Gate",
          "npm run verify:enterprise-database-promotion-evidence",
          "database promotion evidence packet",
          "work/enterprise-production-readiness-report.json",
          "work/enterprise-database-readiness-report.json",
          "work/enterprise-database-completion-report.json",
          "work/enterprise-database-promotion-evidence-report.json",
          "work/database-backups",
          "work/database-restore-drills",
          "work/database-operations-evidence-archive-report.json",
          "work/ai-operations-evidence-archive-report.json",
          "DATABASE_URL",
          "DATABASE_BACKUP_URL",
          "DATABASE_RESTORE_URL",
          "DATABASE_BACKUP_ENCRYPTION_KEY",
          "DATABASE_PITR_ENABLED",
          "DATABASE_WAL_ARCHIVE_ENABLED",
          "DATABASE_BACKUP_RETENTION_DAYS",
          "DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES",
          "DATABASE_MIGRATION_URL",
          "DB_MIGRATION_LOCK_TIMEOUT_MS",
          "DB_MIGRATION_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS",
          "DB_MIGRATION_STATEMENT_TIMEOUT_MS",
          "DB_LOCK_TIMEOUT_MS",
          "DATABASE_ROLE_DRILL_URL",
          "REQUIRE_DB_ROLE_DRILL",
          "DB_RUNTIME_ROLE",
          "DB_MIGRATION_ROLE",
          "DB_MIGRATION_LOCK_TIMEOUT_MS",
          "DB_MIGRATION_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS",
          "DB_MIGRATION_STATEMENT_TIMEOUT_MS",
          "DB_BACKUP_ROLE",
          "DB_RESTORE_ROLE",
          "raw stdout/stderr",
          "connection strings",
          "credentials",
          "local absolute paths",
          "database endpoint details",
          "disposable restore database names"
        ]
      }
    ]
  },
  {
    file: "docs/enterprise-deployment.md",
    title: "Deployment runbook documents database promotion evidence",
    checks: [
      {
        name: "deployment-documents-database-promotion-evidence",
        tokens: [
          "npm run verify:enterprise-database-promotion-evidence",
          "database promotion evidence packet",
          "enterprise-database-promotion-evidence-report.json",
          "DATABASE_BACKUP_ENCRYPTION_KEY",
          "DATABASE_PITR_ENABLED",
          "DATABASE_WAL_ARCHIVE_ENABLED",
          "DATABASE_BACKUP_RETENTION_DAYS",
          "DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES",
          "DATABASE_ROLE_DRILL_URL",
          "REQUIRE_DB_ROLE_DRILL",
          "DB_RUNTIME_ROLE",
          "DB_MIGRATION_ROLE",
          "DB_BACKUP_ROLE",
          "DB_RESTORE_ROLE"
        ]
      }
    ]
  },
  {
    file: "docs/enterprise-secops-provenance.md",
    title: "SecOps provenance includes database promotion evidence",
    checks: [
      {
        name: "secops-documents-database-promotion-evidence",
        tokens: [
          "database promotion evidence packet",
          "work/enterprise-database-promotion-evidence-report.json",
          "PostgreSQL backup/restore evidence exists and is redacted",
          "actions/upload-artifact@v4",
          "work/*.json"
        ]
      }
    ]
  },
  {
    file: "docs/enterprise-security-baseline.md",
    title: "Security baseline exposes the database promotion evidence gate",
    checks: [
      {
        name: "security-baseline-database-promotion-evidence",
        tokens: [
          "npm run verify:enterprise-database-promotion-evidence",
          "Database promotion evidence gate",
          "Database and data plane",
          "database promotion evidence packet"
        ]
      }
    ]
  }
];

function missingTokens(contents, tokens) {
  return tokens.filter((token) => !contents?.includes(token));
}

function pushResult(results, name, title, passed, details = {}) {
  results.push({
    details,
    name,
    status: passed ? "passed" : "failed",
    title
  });
}

async function readText(relativePath) {
  try {
    return await fs.readFile(path.join(rootDir, relativePath), "utf8");
  } catch (error) {
    if (error && error.code === "ENOENT") {
      return undefined;
    }

    throw error;
  }
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const results = [];

  for (const relativePath of requiredFiles) {
    const contents = await readText(relativePath);

    pushResult(results, `${relativePath}:exists`, `${relativePath} exists`, Boolean(contents), {
      path: path.join(rootDir, relativePath)
    });
  }

  for (const contract of sourceContracts) {
    const contents = await readText(contract.file);

    pushResult(results, `${contract.file}:exists`, `${contract.title} file exists`, Boolean(contents), {
      path: path.join(rootDir, contract.file)
    });

    if (!contents) {
      continue;
    }

    for (const check of contract.checks) {
      const missing = missingTokens(contents, check.tokens);

      pushResult(results, check.name, `${contract.title}: ${check.name}`, missing.length === 0, {
        file: contract.file,
        missing,
        requiredTokens: check.tokens
      });
    }
  }

  const failed = results.filter((result) => result.status !== "passed");
  const report = {
    generatedAt: new Date().toISOString(),
    ok: failed.length === 0,
    reportPath,
    results,
    summary: {
      failed: failed.length,
      passed: results.length - failed.length,
      total: results.length
    }
  };

  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");

  console.log(
    JSON.stringify(
      {
        ok: report.ok,
        reportPath,
        checks: results.map((result) => ({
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
