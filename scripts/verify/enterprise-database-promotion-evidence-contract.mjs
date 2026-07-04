import fs from "node:fs/promises";
import { createReadStream } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { parse as parseYaml } from "yaml";
import {
  buildReleaseProvenance,
  RELEASE_PROVENANCE_SCHEMA
} from "../lib/releaseProvenance.mjs";
import {
  buildDatabaseProviderRecoveryEvidenceGate,
  DEFAULT_DATABASE_PROVIDER_RECOVERY_EVIDENCE_PATH
} from "../lib/databaseProviderRecoveryEvidence.mjs";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-database-promotion-evidence-report.json");
const msPerDay = 24 * 60 * 60 * 1000;

const databasePromotionEvidenceBehaviorTestFiles = [
  "server/db/backupKeyCustodyEvidence.test.ts",
  "server/db/databaseProviderRecoveryEvidence.test.ts",
  "server/db/databasePromotionEvidence.test.ts",
  "server/db/enterpriseProductionReadinessReport.test.ts",
  "server/db/databaseOperationsEvidenceArchive.test.ts",
  "server/db/logicalBackupSafety.test.ts",
  "server/db/logicalRestoreDrillSafety.test.ts"
];

const requiredFiles = [
  "scripts/lib/releaseProvenance.mjs",
  "scripts/lib/releaseProvenance.d.mts",
  "scripts/lib/databaseProviderRecoveryEvidence.mjs",
  "scripts/lib/backupKeyCustodyEvidence.mjs",
  "package.json",
  "scripts/dev/run-with-env-file.mjs",
  "server/db/verifyEnterpriseDatabase.ts",
  "scripts/db/create-logical-backup.mjs",
  "scripts/db/run-logical-restore-drill.mjs",
  "scripts/db/write-provider-recovery-evidence-from-env.mjs",
  "scripts/db/write-backup-key-custody-evidence-from-env.mjs",
  "scripts/db/archiveDatabaseOperationsEvidence.ts",
  "scripts/db/archiveAiOperationsEvidence.ts",
  "scripts/verify/enterprise-production-readiness.mjs",
  "scripts/verify/refresh-enterprise-database-promotion-evidence.mjs",
  "scripts/verify/enterprise-database-provider-recovery-evidence-contract.mjs",
  "scripts/verify/enterprise-backup-key-custody-contract.mjs",
  "scripts/verify/enterprise-database-completion-contract.mjs",
  ".github/workflows/enterprise-readiness.yml",
  "docs/enterprise-postgres-foundation.md",
  "docs/enterprise-deployment.md",
  "docs/enterprise-secops-provenance.md",
  "docs/enterprise-security-baseline.md",
  "server/db/databaseProviderRecoveryEvidence.test.ts",
  "server/db/backupKeyCustodyEvidence.test.ts",
  "server/db/databasePromotionEvidence.test.ts",
  "server/db/enterpriseProductionReadinessReport.test.ts",
  "server/db/databaseOperationsEvidenceArchive.test.ts",
  "server/db/logicalBackupSafety.test.ts",
  "server/db/logicalRestoreDrillSafety.test.ts"
];

const sourceContracts = [
  {
    file: "scripts/lib/releaseProvenance.mjs",
    title: "Release provenance helper records source and CI identity",
    checks: [
      {
        name: "release-provenance-helper-contract",
        tokens: [
          "RELEASE_PROVENANCE_SCHEMA",
          "digentra-release-provenance-v1",
          "GITHUB_SHA",
          "GITHUB_REF_NAME",
          "GITHUB_RUN_ID",
          "GITHUB_RUN_ATTEMPT",
          "GITHUB_WORKFLOW",
          "git",
          "status",
          "package-lock.json",
          "packageLockSha256"
        ]
      }
    ]
  },
  {
    file: "package.json",
    title: "Database promotion evidence commands are exposed",
    checks: [
      {
        name: "database-promotion-package-scripts",
        tokens: [
          "\"verify:enterprise-database-provider-recovery-evidence\": \"node scripts/verify/enterprise-database-provider-recovery-evidence-contract.mjs\"",
          "\"verify:enterprise-database-promotion-evidence\": \"node scripts/verify/enterprise-database-promotion-evidence-contract.mjs\"",
          "\"db:verify\": \"npm run typecheck && node --import tsx server/db/verifyEnterpriseDatabase.ts\"",
          "\"db:verify:live\": \"npm run typecheck && node --import tsx server/db/verifyEnterpriseDatabase.ts --require-live --apply-migrations --include-restore-drill --include-import-idempotency\"",
          "\"verify:enterprise-db\": \"npm run db:verify && npm run verify:enterprise-database-completion\"",
          "\"verify:enterprise:postgres\": \"ENTERPRISE_STATE_BACKEND=file npm run test:unit && ENTERPRISE_STATE_BACKEND=file npm run smoke:enterprise && ENTERPRISE_STATE_BACKEND=postgres node scripts/verify/enterprise-production-readiness.mjs --include-postgres\"",
          "\"db:backup:encrypted\": \"node scripts/db/create-logical-backup.mjs --require-encryption\"",
          "\"db:restore-drill\": \"node scripts/db/run-logical-restore-drill.mjs --create-backup\"",
          "\"db:archive-ops-evidence\": \"tsx scripts/db/archiveDatabaseOperationsEvidence.ts\"",
          "\"db:archive-ai-ops-evidence\": \"tsx scripts/db/archiveAiOperationsEvidence.ts\"",
          "\"db:provider-recovery-evidence:write\": \"node scripts/db/write-provider-recovery-evidence-from-env.mjs\"",
          "\"db:backup-key-custody-evidence:write\": \"node scripts/db/write-backup-key-custody-evidence-from-env.mjs\"",
          "\"verify:enterprise-backup-key-custody\": \"node scripts/verify/enterprise-backup-key-custody-contract.mjs\"",
          "\"verify:enterprise-backup-key-custody:env\": \"node scripts/verify/enterprise-backup-key-custody-contract.mjs --current-env\""
        ]
      }
    ]
  },
  {
    file: "scripts/lib/backupKeyCustodyEvidence.mjs",
    title: "Backup key custody evidence validates KMS ownership, rotation, and recovery control",
    checks: [
      {
        name: "backup-key-custody-evidence-lib",
        tokens: [
          "digentra-backup-key-custody-evidence-v1",
          "DEFAULT_BACKUP_KEY_CUSTODY_EVIDENCE_PATH",
          "buildBackupKeyCustodyEvidenceGate",
          "kms-rotation-not-enabled",
          "missing-custodian-role:",
          "separation-of-duties-not-enforced",
          "invalid-backup-evidence-command",
          "secret-like-key"
        ]
      }
    ]
  },
  {
    file: "scripts/verify/enterprise-backup-key-custody-contract.mjs",
    title: "Backup key custody has a current-environment release gate",
    checks: [
      {
        name: "backup-key-custody-evidence-verifier",
        tokens: [
          "ENTERPRISE_BACKUP_KEY_CUSTODY_EVIDENCE_PATH",
          "backup-key-custody-evidence-valid",
          "enterprise-backup-key-custody-report.json",
          "buildReleaseProvenance",
          "--current-env"
        ]
      }
    ]
  },
  {
    file: "scripts/db/write-provider-recovery-evidence-from-env.mjs",
    title: "Provider recovery evidence materialization avoids stdout secret leaks",
    checks: [
      {
        name: "database-provider-recovery-evidence-materializer",
        tokens: [
          "ENTERPRISE_DATABASE_PROVIDER_RECOVERY_EVIDENCE_JSON",
          "resolveDatabaseProviderRecoveryEvidencePath",
          "DEFAULT_DATABASE_PROVIDER_RECOVERY_EVIDENCE_PATH",
          "JSON.parse",
          "buildReleaseProvenance",
          "releaseProvenance",
          "path: resolved.relativePath",
          "redactedError"
        ]
      }
    ]
  },
  {
    file: "scripts/lib/databaseProviderRecoveryEvidence.mjs",
    title: "Provider recovery evidence contract validates managed PITR and WAL posture",
    checks: [
      {
        name: "database-provider-recovery-evidence-lib",
        tokens: [
          "digentra-database-provider-recovery-evidence-v1",
          "DEFAULT_DATABASE_PROVIDER_RECOVERY_EVIDENCE_PATH",
          "buildDatabaseProviderRecoveryEvidenceGate",
          "resolveDatabaseProviderRecoveryEvidencePath",
          "latest-restorable-time-outside-rpo",
          "provider-retention-below-policy",
          "wal-archive-not-enabled",
          "secret-like-key",
          "source.evidenceArtifacts"
        ]
      }
    ]
  },
  {
    file: "scripts/verify/enterprise-database-provider-recovery-evidence-contract.mjs",
    title: "Provider recovery evidence has a standalone release gate",
    checks: [
      {
        name: "database-provider-recovery-evidence-verifier",
        tokens: [
          "ENTERPRISE_DATABASE_PROVIDER_RECOVERY_EVIDENCE_PATH",
          "DATABASE_PROVIDER_RECOVERY_RETENTION_DAYS",
          "DATABASE_PITR_RPO_MINUTES",
          "DATABASE_PITR_RTO_MINUTES",
          "provider-recovery-evidence-valid",
          "enterprise-database-provider-recovery-evidence-report.json",
          "buildReleaseProvenance"
        ]
      }
    ]
  },
  {
    file: "scripts/dev/run-with-env-file.mjs",
    title: "Promotion evidence env runner fails fast when provider recovery evidence is missing",
    checks: [
      {
        name: "database-promotion-env-runner-requires-provider-recovery-json",
        tokens: [
          "requiredDatabasePromotionEnvKeys",
          "ENTERPRISE_DATABASE_PROVIDER_RECOVERY_EVIDENCE_JSON",
          "Missing required environment keys for this command"
        ]
      }
    ]
  },
  {
    file: "scripts/verify/refresh-enterprise-database-promotion-evidence.mjs",
    title: "Promotion evidence refresh materializes provider recovery proof before final approval",
    checks: [
      {
        name: "database-promotion-refresh-provider-recovery-chain",
        tokens: [
          "db:provider-recovery-evidence:write",
          "verify:enterprise-database-provider-recovery-evidence",
          "verify:enterprise-database-promotion-evidence",
          "requiredDatabasePromotionEnvKeys",
          "database provider recovery evidence materialization",
          "database provider recovery evidence semantic gate"
        ]
      }
    ]
  },
  {
    file: "server/db/verifyEnterpriseDatabase.ts",
    title: "Database readiness reports carry release provenance",
    checks: [
      {
        name: "database-readiness-release-provenance",
        tokens: [
          "buildReleaseProvenance",
          "releaseProvenance",
          "server/db/verifyEnterpriseDatabase.ts"
        ]
      }
    ]
  },
  {
    file: "scripts/db/create-logical-backup.mjs",
    title: "Logical backup manifests carry release provenance",
    checks: [
      {
        name: "logical-backup-release-provenance",
        tokens: [
          "buildReleaseProvenance",
          "releaseProvenance",
          "scripts/db/create-logical-backup.mjs"
        ]
      }
    ]
  },
  {
    file: "scripts/db/run-logical-restore-drill.mjs",
    title: "Restore drill reports carry release provenance",
    checks: [
      {
        name: "restore-drill-release-provenance",
        tokens: [
          "buildReleaseProvenance",
          "releaseProvenance",
          "scripts/db/run-logical-restore-drill.mjs"
        ]
      }
    ]
  },
  {
    file: "scripts/db/archiveDatabaseOperationsEvidence.ts",
    title: "Database operations archive carries release provenance",
    checks: [
      {
        name: "database-operations-archive-release-provenance",
        tokens: [
          "buildReleaseProvenance",
          "releaseProvenance",
          "scripts/db/archiveDatabaseOperationsEvidence.ts",
          "restoreDrillNextDueAt",
          "restoreDrillCadenceDaysFromManifest",
          "restoreDrillCadenceDays",
          "nextDueAt"
        ]
      }
    ]
  },
  {
    file: "scripts/db/archiveAiOperationsEvidence.ts",
    title: "AI operations archive carries release provenance",
    checks: [
      {
        name: "ai-operations-archive-release-provenance",
        tokens: [
          "buildReleaseProvenance",
          "releaseProvenance",
          "scripts/db/archiveAiOperationsEvidence.ts"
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
          "buildReleaseProvenance",
          "releaseProvenance",
          "const promotionEvidenceCheck",
          "buildDatabasePromotionEligibility",
          "buildPromotionEvidenceSemanticGate",
          "databasePromotionEligibility",
          "databasePromotionApproved",
          "livePostgresPrerequisitesPassed",
          "promotionEvidencePassed",
          "promotionEvidenceGate",
          "requiredDatabasePromotionEvidenceCheckNames",
          "live-postgres-profile-required",
          "evidence-pending",
          "generated-restore-drill-report-valid",
          "generated-backup-restore-artifact-link-valid",
          "generated-encrypted-backup-artifact-integrity-valid",
          "generated-restore-drill-cadence-valid",
          "generated-provider-recovery-evidence-valid",
          "promotion-evidence-semantic-",
          "writeReadinessReport(report)",
          "results.push(await runCheckWithProgress(promotionEvidenceCheck))",
          "enterprise-readiness-check-start",
          "enterprise-readiness-check-heartbeat",
          "postgresProfileStaticCheckEnv",
          "ENTERPRISE_STATE_BACKEND=postgres",
          "DATABASE_PITR_ENABLED",
          "DATABASE_WAL_ARCHIVE_ENABLED",
          "DATABASE_BACKUP_RETENTION_DAYS",
          "DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES",
          "DB_MIGRATION_LOCK_TIMEOUT_MS",
          "DB_MIGRATION_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS",
          "DB_MIGRATION_STATEMENT_TIMEOUT_MS",
          "DB_LOCK_TIMEOUT_MS",
          "createEnvironmentCheckResult",
          "DATABASE_URL=<set>",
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
    file: "server/db/enterpriseProductionReadinessReport.test.ts",
    title: "Production readiness database promotion eligibility is unit covered",
    checks: [
      {
        name: "database-promotion-eligibility-tests",
        tokens: [
          "does not approve database promotion for local file-backed readiness",
          "does not approve database promotion for local readiness even when evidence is syntactically valid",
          "marks live PostgreSQL prerequisites as evidence-pending before promotion evidence runs",
          "approves database promotion only after live prerequisites and promotion evidence pass",
          "keeps promotion blocked when the promotion evidence packet fails",
          "keeps promotion blocked when a passed evidence process omits restore proof checks",
          "keeps promotion blocked when provider recovery evidence is missing",
          "keeps promotion blocked when restore evidence is present but failed",
          "live-postgres-profile-required",
          "promotion-evidence-not-run",
          "generated-provider-recovery-evidence-valid",
          "promotion-evidence-semantic-missing-required-evidence-checks",
          "promotion-evidence-semantic-failed-required-evidence-checks",
          "databasePromotionApproved: true",
          "status: \"approved\"",
          "status: \"not-eligible\""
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
          "buildReleaseProvenance",
          "releaseProvenance",
          "work/enterprise-database-promotion-evidence-report.json"
        ]
      }
    ]
  },
  {
    file: ".github/workflows/enterprise-readiness.yml",
    title: "CI preserves PostgreSQL evidence while protected production owns final promotion",
    checks: [
      {
        name: "ci-postgres-evidence-protected-promotion-boundary",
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
          "ENTERPRISE_STATE_BACKEND",
          "ENTERPRISE_RUNTIME_TENANT_ID",
          "ENTERPRISE_EVIDENCE_TENANT_ID",
          "DATABASE_PITR_ENABLED",
          "DATABASE_WAL_ARCHIVE_ENABLED",
          "DATABASE_PROVIDER_RECOVERY_RETENTION_DAYS",
          "ENTERPRISE_DATABASE_PROVIDER_RECOVERY_EVIDENCE_PATH",
          "ENTERPRISE_DATABASE_PROVIDER_RECOVERY_EVIDENCE_JSON",
          "ENTERPRISE_BACKUP_KEY_CUSTODY_EVIDENCE_PATH",
          "ENTERPRISE_BACKUP_KEY_CUSTODY_EVIDENCE_JSON",
          "DATABASE_PITR_RPO_MINUTES",
          "DATABASE_PITR_RTO_MINUTES",
          "DATABASE_BACKUP_RETENTION_DAYS",
          "DATABASE_RESTORE_DRILL_CADENCE_DAYS",
          "DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES",
          "DATABASE_MIGRATION_URL",
          "DATABASE_RESTORE_URL",
          "DATABASE_RESTORE_ADMIN_URL",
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
          "Run enterprise unit regression suite",
          "Run enterprise smoke evidence",
          "Run PostgreSQL production readiness gate",
          "node scripts/verify/enterprise-production-readiness.mjs --include-postgres",
          "Run enterprise database completion evidence",
          "npm run verify:enterprise-database-completion",
          "Run encrypted PostgreSQL backup evidence",
          "npm run db:backup:encrypted",
          "Run encrypted PostgreSQL restore drill evidence",
          "npm run db:restore-drill -- --require-encrypted-backup",
          "Archive database operations evidence",
          "npm run db:archive-ops-evidence",
          "Archive AI operations evidence",
          "npm run db:archive-ai-ops-evidence",
          "Materialize production database provider recovery evidence",
          "Verify production database provider recovery evidence",
          "npm run verify:enterprise-database-provider-recovery-evidence",
          "Materialize production backup key custody evidence",
          "npm run db:backup-key-custody-evidence:write",
          "Verify production backup key custody evidence",
          "npm run verify:enterprise-backup-key-custody:env",
          "Verify production database promotion evidence packet",
          "npm run verify:enterprise-database-promotion-evidence",
          "production-database-release-evidence:",
          "environment: database-production",
          "secrets.PRODUCTION_DATABASE_URL",
          "secrets.PRODUCTION_DATABASE_MIGRATION_URL",
          "secrets.PRODUCTION_DATABASE_BACKUP_URL",
          "secrets.PRODUCTION_DATABASE_RESTORE_URL",
          "secrets.PRODUCTION_DATABASE_RESTORE_ADMIN_URL",
          "secrets.PRODUCTION_DATABASE_ROLE_DRILL_URL",
          "secrets.PRODUCTION_DATABASE_BACKUP_ENCRYPTION_KEY",
          "secrets.PRODUCTION_BACKUP_KEY_CUSTODY_EVIDENCE_JSON",
          "Verify live production PostgreSQL readiness",
          "Run production PostgreSQL readiness gate",
          "Create encrypted production PostgreSQL backup evidence",
          "Run encrypted production PostgreSQL restore drill evidence",
          "Verify production backup key custody evidence",
          "Verify production database promotion evidence packet",
          "- production-database-release-evidence",
          "npm run verify:enterprise-secops-provenance",
          "actions/upload-artifact@v4",
          "work/*.json",
          "work/**/*.json"
        ]
      }
    ]
  },
  {
    file: "server/db/databaseProviderRecoveryEvidence.test.ts",
    title: "Provider recovery evidence guard is unit covered",
    checks: [
      {
        name: "database-provider-recovery-evidence-tests",
        tokens: [
          "accepts provider-backed PITR/WAL evidence with fresh latest restorable time",
          "rejects stale provider evidence and expired manifests",
          "rejects latest restorable time outside the RPO window",
          "rejects disabled PITR or WAL archival",
          "rejects raw provider secrets, endpoints, and connection strings",
          "rejects provider evidence without digest-pinned source artifacts",
          "buildDatabaseProviderRecoveryEvidenceGate",
          "resolveDatabaseProviderRecoveryEvidencePath"
        ]
      }
    ]
  },
  {
    file: "server/db/backupKeyCustodyEvidence.test.ts",
    title: "Backup key custody evidence guard is unit covered",
    checks: [
      {
        name: "backup-key-custody-evidence-tests",
        tokens: [
          "accepts fresh KMS-backed key custody, rotation, ownership, and recovery evidence",
          "rejects raw backup keys, connection strings, and secret-bearing fields",
          "rejects stale evidence, future capture times, and expired approvals",
          "rejects missing custodians, disabled rotation, and stale drills",
          "rejects weak recovery ownership and missing separation of duties",
          "rejects backup evidence commands that do not run the real encrypted backup and restore gates",
          "buildBackupKeyCustodyEvidenceGate",
          "resolveBackupKeyCustodyEvidencePath"
        ]
      }
    ]
  },
  {
    file: "server/db/databasePromotionEvidence.test.ts",
    title: "Database promotion evidence path guard is unit covered",
    checks: [
      {
        name: "database-promotion-evidence-path-guard-tests",
        tokens: [
          "accepts JSON evidence artifacts under the workspace work directory",
          "rejects promotion evidence paths outside work",
          "rejects non-local or non-JSON promotion evidence paths",
          "uses the latest nested evidence timestamp for promotion freshness",
          "marks promotion evidence artifacts stale when they exceed the max age",
          "uses DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES for promotion freshness",
          "requires every promotion artifact to carry matching release provenance",
          "rejects promotion evidence artifacts from a different git head",
          "rejects promotion evidence artifacts that do not match the current git head",
          "marks generated report gate evidence valid when every item passes",
          "rejects generated report threshold bypasses with failed items",
          "rejects generated report summary count mismatches",
          "rejects generated reports with missing summary counts",
          "rejects generated reports with missing or duplicate item names",
          "buildGeneratedReportGateEvidence",
          "marks restore drill cadence evidence valid before the next due date",
          "marks restore drill cadence evidence overdue after the next due date",
          "rejects mismatched restore drill next due evidence",
          "buildRestoreDrillCadenceEvidence",
          "marks linked backup manifest, restore report, and archive evidence valid",
          "rejects manipulated restore evidence that no longer points to the backup manifest",
          "buildBackupRestoreArtifactLinkEvidence",
          "marks encrypted backup artifacts valid only when the file exists and matches the manifest",
          "rejects missing encrypted backup artifacts",
          "rejects encrypted backup artifacts whose bytes no longer match the manifest",
          "buildBackupArtifactIntegrityEvidence",
          "writes immutable promotion evidence history snapshots",
          "rejects duplicate promotion evidence history snapshots",
          "Promotion evidence path must stay under work/.",
          "Promotion evidence path must be a JSON artifact.",
          "Promotion evidence path must be a local JSON artifact."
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
          "work/enterprise-database-provider-recovery-evidence.json",
          "work/database-backups",
          "work/database-restore-drills",
          "work/database-operations-evidence-archive-report.json",
          "work/ai-operations-evidence-archive-report.json",
          "ENTERPRISE_STATE_BACKEND=postgres",
          "DATABASE_URL",
          "DATABASE_BACKUP_URL",
          "DATABASE_RESTORE_URL",
          "DATABASE_RESTORE_ADMIN_URL",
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
          "disposable restore database names",
          "generated-evidence-artifact-digests-valid",
          "generated-evidence-artifact-freshness-valid",
          "generated-evidence-artifact-provenance-valid",
          "generated-backup-restore-artifact-link-valid",
          "generated-encrypted-backup-artifact-integrity-valid",
          "generated-provider-recovery-evidence-valid",
          "generated-promotion-evidence-history-valid",
          "database-promotion-evidence-history",
          "releaseProvenance",
          "DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES",
          "DATABASE_RESTORE_DRILL_CADENCE_DAYS",
          "generated-restore-drill-cadence-valid",
          "generated-backup-restore-artifact-link-valid",
          "generated-encrypted-backup-artifact-integrity-valid",
          "restoreDrill.nextDueAt",
          "unique check names plus summary counts present and matching the item list",
          "fixed numeric `summary.passed`",
          "under `work/`",
          "digest-pinned",
          "digentra-database-provider-recovery-evidence-v1",
          "latest restorable time",
          "DATABASE_PROVIDER_RECOVERY_RETENTION_DAYS"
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
          "DATABASE_PROVIDER_RECOVERY_RETENTION_DAYS",
          "ENTERPRISE_DATABASE_PROVIDER_RECOVERY_EVIDENCE_PATH",
          "ENTERPRISE_DATABASE_PROVIDER_RECOVERY_EVIDENCE_JSON",
          "DATABASE_ROLE_DRILL_URL",
          "REQUIRE_DB_ROLE_DRILL",
          "DB_RUNTIME_ROLE",
          "DB_MIGRATION_ROLE",
          "DB_BACKUP_ROLE",
          "DB_RESTORE_ROLE",
          "local JSON files under `work/`",
          "SHA-256 digests",
          "database-promotion-evidence-history",
          "releaseProvenance",
          "DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES",
          "DATABASE_RESTORE_DRILL_CADENCE_DAYS",
          "generated-restore-drill-cadence-valid",
          "generated-provider-recovery-evidence-valid",
          "generated-encrypted-backup-artifact-integrity-valid",
          "restoreDrill.nextDueAt",
          "digentra-database-provider-recovery-evidence-v1",
          "unique check names plus summary counts present and matching the item list",
          "fixed numeric `summary.passed`"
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
          "artifact path scoping",
          "SHA-256 digest pinning",
          "freshness enforcement",
          "restore drill cadence enforcement",
          "generated-backup-restore-artifact-link-valid",
          "generated-encrypted-backup-artifact-integrity-valid",
          "unique check names plus summary counts present and matching the item list",
          "fixed numeric `summary.passed`",
          "same source revision",
          "database-promotion-evidence-history",
          "releaseProvenance",
          "actions/upload-artifact@v4",
          "work/*.json",
          "work/**/*.json"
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
          "Database backup artifact integrity",
          "database promotion evidence packet"
        ]
      }
    ]
  }
];

function missingTokens(contents, tokens) {
  return tokens.filter((token) => !contents?.includes(token));
}

function outputTail(output, maxLines = 80) {
  if (!output) {
    return "";
  }

  return output
    .split(/\r?\n/)
    .slice(-maxLines)
    .join("\n")
    .trim();
}

function redactProcessOutput(output) {
  return output
    .replace(/postgres(?:ql)?:\/\/[^\s"']+/giu, "postgres://[redacted]")
    .replace(
      /(database_(?:url|backup_url|restore_url|backup_encryption_key)|authorization|cookie|set-cookie|token|secret)[:=]\s*[^\s,'"<>]+/giu,
      "$1=[REDACTED]"
    )
    .replace(/bearer\s+[a-z0-9._~+/=-]+/giu, "Bearer [REDACTED]");
}

function runVitestBehaviorTests(testFiles) {
  const command = process.platform === "win32" ? "npm.cmd" : "npm";
  const args = ["exec", "--", "vitest", "run", ...testFiles, "--reporter=verbose"];
  const startedAt = Date.now();
  const result = spawnSync(command, args, {
    cwd: rootDir,
    encoding: "utf8",
    env: {
      ...process.env,
      CI: "true",
      NODE_ENV: "test"
    },
    maxBuffer: 1024 * 1024 * 10
  });
  const output = redactProcessOutput([result.stdout, result.stderr].filter(Boolean).join("\n"));

  return {
    command: `${command} ${args.join(" ")}`,
    durationMs: Date.now() - startedAt,
    error: result.error ? result.error.message : null,
    exitCode: result.status,
    outputTail: outputTail(output),
    signal: result.signal,
    testFiles
  };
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

function workflowJobs(workflowText) {
  try {
    const parsed = parseYaml(workflowText ?? "");
    const jobs = parsed?.jobs;

    return jobs && typeof jobs === "object" ? jobs : {};
  } catch (error) {
    return {
      __parseError: error instanceof Error ? error.message : String(error)
    };
  }
}

function workflowSteps(job) {
  return Array.isArray(job?.steps) ? job.steps : [];
}

function stepName(step) {
  return typeof step?.name === "string" ? step.name : "";
}

function stepRun(step) {
  return typeof step?.run === "string" ? step.run : "";
}

function indexOfStep(steps, predicate) {
  return steps.findIndex((step) => predicate(stepName(step), stepRun(step), step));
}

function hasEnvKey(job, key) {
  return Boolean(job?.env && Object.prototype.hasOwnProperty.call(job.env, key));
}

function ordered(indices) {
  return (
    indices.every((index) => index >= 0) &&
    indices.every((index, position) => position === 0 || indices[position - 1] < index)
  );
}

export function validateEnterpriseReadinessDatabasePromotionWorkflow(workflowText) {
  const issues = [];
  const jobs = workflowJobs(workflowText);

  if (jobs.__parseError) {
    return {
      issues: [`workflow-yaml-parse-failed:${jobs.__parseError}`],
      valid: false
    };
  }

  const readiness = jobs.readiness;
  const production = jobs["production-database-release-evidence"];
  const cloudflareDeployment = jobs["cloudflare-protected-deployment"];

  if (!readiness) {
    issues.push("missing-readiness-job");
  }

  if (!production) {
    issues.push("missing-production-database-release-evidence-job");
  }

  const readinessSteps = workflowSteps(readiness);
  const productionSteps = workflowSteps(production);
  const readinessPromotionIndex = indexOfStep(
    readinessSteps,
    (name, run) =>
      name === "Verify database promotion evidence packet" ||
      run.includes("verify:enterprise-database-promotion-evidence")
  );

  if (readinessPromotionIndex >= 0) {
    issues.push("unprotected-readiness-runs-production-promotion-evidence");
  }

  const readinessEvidenceIndices = [
    indexOfStep(readinessSteps, (name) => name === "Run live PostgreSQL verifier"),
    indexOfStep(readinessSteps, (name) => name === "Run enterprise unit regression suite"),
    indexOfStep(readinessSteps, (name) => name === "Run enterprise smoke evidence"),
    indexOfStep(readinessSteps, (name) => name === "Run PostgreSQL production readiness gate"),
    indexOfStep(readinessSteps, (name) => name === "Run enterprise database completion evidence"),
    indexOfStep(readinessSteps, (name) => name === "Run encrypted PostgreSQL backup evidence"),
    indexOfStep(readinessSteps, (name) => name === "Run encrypted PostgreSQL restore drill evidence"),
    indexOfStep(readinessSteps, (name) => name === "Archive database operations evidence"),
    indexOfStep(readinessSteps, (name) => name === "Archive AI operations evidence")
  ];

  if (!ordered(readinessEvidenceIndices)) {
    issues.push("readiness-postgres-evidence-chain-missing-or-out-of-order");
  }

  if (!String(production?.if ?? "").includes("workflow_dispatch")) {
    issues.push("production-database-evidence-job-not-manual");
  }

  if (!String(production?.if ?? "").includes("confirm_cloudflare_production")) {
    issues.push("production-database-evidence-job-missing-confirmation-input");
  }

  if (production?.environment !== "database-production") {
    issues.push("production-database-evidence-job-missing-protected-environment");
  }

  for (const key of [
    "DATABASE_URL",
    "DATABASE_MIGRATION_URL",
    "DATABASE_BACKUP_URL",
    "DATABASE_RESTORE_URL",
    "DATABASE_RESTORE_ADMIN_URL",
    "DATABASE_ROLE_DRILL_URL",
    "DATABASE_BACKUP_ENCRYPTION_KEY",
    "ENTERPRISE_DATABASE_PROVIDER_RECOVERY_EVIDENCE_JSON",
    "ENTERPRISE_DATABASE_PROVIDER_RECOVERY_EVIDENCE_PATH",
    "ENTERPRISE_BACKUP_KEY_CUSTODY_EVIDENCE_JSON",
    "ENTERPRISE_BACKUP_KEY_CUSTODY_EVIDENCE_PATH"
  ]) {
    if (!hasEnvKey(production, key)) {
      issues.push(`production-database-evidence-env-missing:${key}`);
    }
  }

  const productionEvidenceIndices = [
    indexOfStep(productionSteps, (name) => name === "Verify live production PostgreSQL readiness"),
    indexOfStep(productionSteps, (name) => name === "Run enterprise unit regression suite"),
    indexOfStep(productionSteps, (name) => name === "Run enterprise smoke evidence"),
    indexOfStep(productionSteps, (name) => name === "Run production PostgreSQL readiness gate"),
    indexOfStep(productionSteps, (name) => name === "Run production database completion evidence"),
    indexOfStep(productionSteps, (name) => name === "Create encrypted production PostgreSQL backup evidence"),
    indexOfStep(productionSteps, (name) => name === "Run encrypted production PostgreSQL restore drill evidence"),
    indexOfStep(productionSteps, (name) => name === "Archive production database operations evidence"),
    indexOfStep(productionSteps, (name) => name === "Archive production AI operations evidence"),
    indexOfStep(productionSteps, (name) => name === "Materialize production database provider recovery evidence"),
    indexOfStep(productionSteps, (name) => name === "Verify production database provider recovery evidence"),
    indexOfStep(productionSteps, (name) => name === "Materialize production backup key custody evidence"),
    indexOfStep(productionSteps, (name) => name === "Verify production backup key custody evidence"),
    indexOfStep(productionSteps, (name) => name === "Verify production database promotion evidence packet")
  ];

  if (!ordered(productionEvidenceIndices)) {
    issues.push("production-database-evidence-chain-missing-or-out-of-order");
  }

  const promotionStep = productionSteps[productionEvidenceIndices.at(-1)];

  if (!stepRun(promotionStep).includes("verify:enterprise-database-promotion-evidence")) {
    issues.push("production-database-evidence-promotion-command-missing");
  }

  const needs = Array.isArray(cloudflareDeployment?.needs)
    ? cloudflareDeployment.needs
    : Object.values(cloudflareDeployment?.needs ?? {});

  if (!needs.includes("production-database-release-evidence")) {
    issues.push("cloudflare-protected-deployment-missing-database-release-need");
  }

  return {
    issues,
    productionEvidenceIndices,
    readinessEvidenceIndices,
    readinessPromotionIndex,
    valid: issues.length === 0
  };
}

function isPathInside(parentPath, childPath) {
  const relativePath = path.relative(parentPath, childPath);

  return Boolean(
    relativePath === "" || (!relativePath.startsWith("..") && !path.isAbsolute(relativePath))
  );
}

export function resolvePromotionEvidencePath(evidencePath, options = {}) {
  const baseRoot = options.rootDir ?? rootDir;
  const evidenceRoot = path.join(baseRoot, "work");

  if (typeof evidencePath !== "string" || !evidencePath.trim()) {
    return {
      error: "Promotion evidence path is required."
    };
  }

  const trimmedPath = evidencePath.trim();

  if (/^[a-z][a-z0-9+.-]*:\/\//iu.test(trimmedPath)) {
    return {
      error: "Promotion evidence path must be a local JSON artifact."
    };
  }

  const absolutePath = path.isAbsolute(trimmedPath)
    ? path.normalize(trimmedPath)
    : path.resolve(baseRoot, trimmedPath);

  if (!isPathInside(evidenceRoot, absolutePath)) {
    return {
      error: "Promotion evidence path must stay under work/.",
      path: absolutePath
    };
  }

  if (path.extname(absolutePath) !== ".json") {
    return {
      error: "Promotion evidence path must be a JSON artifact.",
      path: absolutePath
    };
  }

  return {
    path: absolutePath,
    relativePath: path.relative(baseRoot, absolutePath).split(path.sep).join("/")
  };
}

function fileSha256(contents) {
  return `sha256:${createHash("sha256").update(contents).digest("hex")}`;
}

async function fileBinaryDigest(filePath) {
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

async function readJson(relativePath) {
  const contents = await readText(relativePath);

  if (!contents) {
    return {
      data: undefined,
      error: "missing",
      path: path.join(rootDir, relativePath)
    };
  }

  try {
    return {
      data: JSON.parse(contents),
      error: undefined,
      path: path.join(rootDir, relativePath),
      relativePath,
      sha256: fileSha256(contents)
    };
  } catch (error) {
    return {
      data: undefined,
      error: error instanceof Error ? error.message : String(error),
      path: path.join(rootDir, relativePath),
      relativePath,
      sha256: fileSha256(contents)
    };
  }
}

async function readJsonPath(evidencePath) {
  const resolved = resolvePromotionEvidencePath(evidencePath);

  if (resolved.error) {
    return {
      data: undefined,
      error: resolved.error,
      path: resolved.path,
      relativePath: undefined
    };
  }

  try {
    const contents = await fs.readFile(resolved.path, "utf8");

    return {
      data: JSON.parse(contents),
      error: undefined,
      path: resolved.path,
      relativePath: resolved.relativePath,
      sha256: fileSha256(contents)
    };
  } catch (error) {
    return {
      data: undefined,
      error: error instanceof Error ? error.message : String(error),
      path: resolved.path,
      relativePath: resolved.relativePath
    };
  }
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function namedStatusPassed(items, name) {
  return asArray(items).some((item) => item?.name === name && item.status === "passed");
}

function missingPassedNames(items, names) {
  return names.filter((name) => !namedStatusPassed(items, name));
}

function generatedReportItems(report) {
  if (Array.isArray(report?.checks)) {
    return report.checks;
  }

  return asArray(report?.results);
}

export function buildGeneratedReportGateEvidence(report, options = {}) {
  const items = generatedReportItems(report);
  const ignoredItemNames = new Set(
    asArray(options.ignoredItemNames)
      .filter((name) => typeof name === "string" && name.trim())
      .map((name) => name.trim())
  );
  const allowedSkippedItemNames = new Set(
    asArray(options.allowedSkippedItemNames)
      .filter((name) => typeof name === "string" && name.trim())
      .map((name) => name.trim())
  );
  const allowOptionalSkippedItems = options.allowOptionalSkippedItems === true;
  const evaluatedItems = items.filter((item) => {
    const name = typeof item?.name === "string" ? item.name.trim() : "";

    return !ignoredItemNames.has(name);
  });
  const requiredPassedNames = options.requiredPassedNames ?? [];
  const requiredSummaryFields = options.requiredSummaryFields ?? ["failed", "passed", "total"];
  const missingRequiredPassedNames = missingPassedNames(evaluatedItems, requiredPassedNames);
  const missingItemNameIndexes = evaluatedItems
    .map((item, index) => ({
      index,
      name: item?.name
    }))
    .filter((item) => typeof item.name !== "string" || !item.name.trim())
    .map((item) => item.index);
  const itemNameCounts = evaluatedItems.reduce((counts, item) => {
    const name = typeof item?.name === "string" ? item.name.trim() : "";

    if (name) {
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }

    return counts;
  }, new Map());
  const duplicateItemNames = Array.from(itemNameCounts.entries())
    .filter(([, count]) => count > 1)
    .map(([name]) => name);
  const isAllowedSkippedItem = (item) => {
    if (item?.status !== "skipped" || item.required !== false) {
      return false;
    }

    const name = typeof item?.name === "string" ? item.name.trim() : "";

    return allowOptionalSkippedItems || allowedSkippedItemNames.has(name);
  };
  const failedItems = evaluatedItems
    .filter((item) => item?.status !== "passed" && !isAllowedSkippedItem(item))
    .map((item) => ({
      name: item?.name,
      required: item?.required,
      status: item?.status
    }));
  const summaryPassedItems = items.filter((item) => item?.status === "passed");
  const summarySkippedItems = items.filter((item) => item?.status === "skipped");
  const summaryFailedItems = items.filter(
    (item) => item?.status !== "passed" && item?.status !== "skipped"
  );
  const summaryFailedRequiredItems = items.filter(
    (item) => item?.required !== false && item?.status !== "passed"
  );
  const summary = report?.summary ?? {};
  const missingSummaryFields = requiredSummaryFields.filter(
    (field) => !Number.isInteger(summary[field])
  );
  const summaryMismatches = [];

  if (!report) {
    return {
      missingRequiredPassedNames,
      status: "missing-report"
    };
  }

  if (report.ok !== true) {
    return {
      failedItems,
      missingRequiredPassedNames,
      reportOk: report.ok,
      status: "report-not-ok",
      summary
    };
  }

  if (!items.length) {
    return {
      missingRequiredPassedNames,
      status: "missing-report-items",
      summary
    };
  }

  if (missingItemNameIndexes.length || duplicateItemNames.length) {
    return {
      duplicateItemNames,
      ignoredItemNames: Array.from(ignoredItemNames),
      missingItemNameIndexes,
      missingRequiredPassedNames,
      status: "invalid-report-item-names",
      summary,
      totalItems: evaluatedItems.length
    };
  }

  if (missingSummaryFields.length) {
    return {
      ignoredItemNames: Array.from(ignoredItemNames),
      missingRequiredPassedNames,
      missingSummaryFields,
      status: "missing-summary-counts",
      summary,
      totalItems: evaluatedItems.length
    };
  }

  if (Number.isInteger(summary.total) && summary.total !== items.length) {
    summaryMismatches.push({
      actual: items.length,
      expected: summary.total,
      field: "summary.total"
    });
  }

  if (Number.isInteger(summary.passed) && summary.passed !== summaryPassedItems.length) {
    summaryMismatches.push({
      actual: summaryPassedItems.length,
      expected: summary.passed,
      field: "summary.passed"
    });
  }

  if (Number.isInteger(summary.skipped) && summary.skipped !== summarySkippedItems.length) {
    summaryMismatches.push({
      actual: summarySkippedItems.length,
      expected: summary.skipped,
      field: "summary.skipped"
    });
  }

  if (Number.isInteger(summary.failed) && summary.failed !== summaryFailedItems.length) {
    summaryMismatches.push({
      actual: summaryFailedItems.length,
      expected: summary.failed,
      field: "summary.failed"
    });
  }

  if (Number.isInteger(summary.failedRequired) && summary.failedRequired !== summaryFailedRequiredItems.length) {
    summaryMismatches.push({
      actual: summaryFailedRequiredItems.length,
      expected: summary.failedRequired,
      field: "summary.failedRequired"
    });
  }

  if (failedItems.length) {
    return {
      failedItems,
      ignoredItemNames: Array.from(ignoredItemNames),
      missingRequiredPassedNames,
      status: "failed-report-items",
      summary,
      summaryMismatches
    };
  }

  if (missingRequiredPassedNames.length) {
    return {
      ignoredItemNames: Array.from(ignoredItemNames),
      missingRequiredPassedNames,
      status: "missing-required-passed-items",
      summary,
      totalItems: evaluatedItems.length
    };
  }

  if (summaryMismatches.length) {
    return {
      ignoredItemNames: Array.from(ignoredItemNames),
      missingRequiredPassedNames,
      status: "summary-count-mismatch",
      summary,
      summaryMismatches,
      totalItems: evaluatedItems.length
    };
  }

  return {
    ignoredItemNames: Array.from(ignoredItemNames),
    missingRequiredPassedNames,
    status: "valid",
    summary,
    totalItems: evaluatedItems.length
  };
}

function hasRecordType(writes, recordType) {
  return asArray(writes).some((write) => write?.recordType === recordType);
}

function hasSha256(value) {
  return typeof value === "string" && /^sha256:[a-f0-9]{64}$/u.test(value);
}

function hasRawSha256(value) {
  return typeof value === "string" && /^[a-f0-9]{64}$/u.test(value);
}

function normalizeEvidencePath(value) {
  if (typeof value !== "string" || !value.trim()) {
    return undefined;
  }

  const trimmed = value.trim();

  if (/^[a-z][a-z0-9+.-]*:\/\//iu.test(trimmed)) {
    return trimmed;
  }

  const absolutePath = path.isAbsolute(trimmed)
    ? path.normalize(trimmed)
    : path.resolve(rootDir, trimmed);
  const relativePath = path.relative(rootDir, absolutePath);

  if (
    relativePath &&
    !relativePath.startsWith("..") &&
    !path.isAbsolute(relativePath)
  ) {
    return relativePath.split(path.sep).join("/");
  }

  return trimmed.split(path.sep).join("/");
}

function sameEvidencePath(actual, expected) {
  const normalizedActual = normalizeEvidencePath(actual);
  const normalizedExpected = normalizeEvidencePath(expected);

  return Boolean(
    normalizedActual &&
      normalizedExpected &&
      normalizedActual === normalizedExpected
  );
}

function resolveManagedBackupArtifactPath(artifactPath, options = {}) {
  if (typeof artifactPath !== "string" || !artifactPath.trim()) {
    return {
      issue: "missing-encrypted-backup-artifact-path"
    };
  }

  const trimmed = artifactPath.trim();

  if (/^[a-z][a-z0-9+.-]*:\/\//iu.test(trimmed)) {
    return {
      issue: "encrypted-backup-artifact-path-not-local",
      relativePath: trimmed
    };
  }

  const baseRoot = options.rootDir ?? rootDir;
  const absolutePath = path.isAbsolute(trimmed)
    ? path.normalize(trimmed)
    : path.resolve(baseRoot, trimmed);
  const relativePath = path.relative(baseRoot, absolutePath);

  if (!relativePath || relativePath.startsWith("..") || path.isAbsolute(relativePath)) {
    return {
      issue: "encrypted-backup-artifact-path-outside-workspace",
      path: absolutePath
    };
  }

  const normalizedRelativePath = relativePath.split(path.sep).join("/");
  const managedBackupPath =
    normalizedRelativePath.startsWith("work/database-backups/") ||
    normalizedRelativePath.startsWith("work/database-restore-drills/backups/");

  if (!managedBackupPath) {
    return {
      issue: "encrypted-backup-artifact-path-outside-managed-backup-dir",
      path: absolutePath,
      relativePath: normalizedRelativePath
    };
  }

  return {
    path: absolutePath,
    relativePath: normalizedRelativePath
  };
}

export async function buildBackupArtifactIntegrityEvidence(input = {}, options = {}) {
  const encryptedDump = input.backupManifest?.files?.encryptedDump;
  const issues = [];
  const resolved = resolveManagedBackupArtifactPath(encryptedDump?.path, options);

  if (!input.backupManifest) {
    issues.push("missing-backup-manifest");
  }

  if (!encryptedDump) {
    issues.push("missing-encrypted-dump");
  }

  if (resolved.issue) {
    issues.push(resolved.issue);
  }

  if (!hasRawSha256(encryptedDump?.sha256)) {
    issues.push("invalid-encrypted-dump-sha256");
  }

  if (!(Number(encryptedDump?.byteSize) > 0)) {
    issues.push("invalid-encrypted-dump-byte-size");
  }

  let artifact;

  if (resolved.path) {
    try {
      const stat = await fs.stat(resolved.path);

      if (!stat.isFile()) {
        issues.push("encrypted-backup-artifact-not-file");
      } else {
        artifact = await fileBinaryDigest(resolved.path);
      }
    } catch (error) {
      issues.push(
        error?.code === "ENOENT"
          ? "encrypted-backup-artifact-missing"
          : "encrypted-backup-artifact-unreadable"
      );
    }
  }

  if (artifact && Number(encryptedDump?.byteSize) !== artifact.byteSize) {
    issues.push("encrypted-backup-artifact-byte-size-mismatch");
  }

  if (artifact && encryptedDump?.sha256 !== artifact.sha256) {
    issues.push("encrypted-backup-artifact-sha256-mismatch");
  }

  return {
    artifact: artifact
      ? {
          byteSize: artifact.byteSize,
          sha256: `sha256:${artifact.sha256}`
        }
      : undefined,
    expected: encryptedDump
      ? {
          byteSize: encryptedDump.byteSize,
          path: resolved.relativePath ?? normalizeEvidencePath(encryptedDump.path),
          sha256: hasRawSha256(encryptedDump.sha256)
            ? `sha256:${encryptedDump.sha256}`
            : encryptedDump.sha256
        }
      : undefined,
    issues,
    path: resolved.relativePath,
    status: issues.length ? "invalid" : "valid"
  };
}

export function buildRestoreCorrectnessEvidence(input = {}, options = {}) {
  const restoreReport = input.restoreReport ?? {};
  const databaseOperationsArchive = input.databaseOperationsArchive ?? {};
  const evidence = restoreReport.evidence ?? {};
  const migrationChecksumParity = evidence.migrationChecksumParity ?? {};
  const tenantSampleIntegrity = evidence.tenantSampleIntegrity ?? {};
  const appSmoke = evidence.appSmoke ?? {};
  const restoreTiming = evidence.restoreTiming ?? {};
  const maxRtoMinutes = options.maxRtoMinutes ?? positiveIntegerEnv("DATABASE_PITR_RTO_MINUTES", 30);
  const issues = [
    input.restoreReport ? undefined : "missing-restore-report",
    restoreReport.ok === true ? undefined : "restore-report-not-ok",
    asArray(restoreReport.failures).length === 0 ? undefined : "restore-report-has-failures",
    restoreReport.backup?.encryptedSource === true ? undefined : "restore-backup-not-encrypted",
    restoreReport.backup?.temporaryPlaintextDeleted === true
      ? undefined
      : "restore-temporary-plaintext-not-deleted",
    restoreReport.backup?.manifestPath === databaseOperationsArchive.backupManifestPath
      ? undefined
      : "restore-backup-manifest-path-mismatch",
    restoreReport.database?.created === true ? undefined : "restore-database-not-created",
    restoreReport.database?.dropped === true ? undefined : "restore-database-not-dropped",
    evidence.tableCount >= 26 ? undefined : "restored-enterprise-table-count-too-low",
    evidence.migrationCount >= 51 ? undefined : "restored-migration-count-too-low",
    evidence.rlsEnabledTables >= 24 ? undefined : "restored-rls-enabled-table-count-too-low",
    evidence.policyCount >= 48 ? undefined : "restored-rls-policy-count-too-low",
    migrationChecksumParity.status === "valid"
      ? undefined
      : "restore-migration-checksum-parity-invalid",
    migrationChecksumParity.expectedCount >= 51
      ? undefined
      : "restore-migration-checksum-catalog-too-small",
    migrationChecksumParity.matchedCount === migrationChecksumParity.expectedCount &&
    migrationChecksumParity.expectedCount === migrationChecksumParity.appliedCount
      ? undefined
      : "restore-migration-checksum-count-mismatch",
    tenantSampleIntegrity.status === "valid"
      ? undefined
      : "restore-tenant-sample-integrity-invalid",
    tenantSampleIntegrity.nonDeletedTenantCount > 0
      ? undefined
      : "restore-tenant-sample-empty",
    asArray(tenantSampleIntegrity.samples).length > 0
      ? undefined
      : "restore-tenant-sample-missing",
    appSmoke.status === "valid" ? undefined : "restore-app-smoke-invalid",
    restoreTiming.status === "valid" ? undefined : "restore-rto-invalid",
    Number(restoreTiming.rtoMinutes) > 0 ? undefined : "restore-rto-missing",
    Number(restoreTiming.rtoMinutes) <= maxRtoMinutes ? undefined : "restore-rto-exceeds-target"
  ].filter(Boolean);

  return {
    appSmokeStatus: appSmoke.status,
    issues,
    maxRtoMinutes,
    migrationChecksumParity: {
      appliedCount: migrationChecksumParity.appliedCount,
      expectedCount: migrationChecksumParity.expectedCount,
      matchedCount: migrationChecksumParity.matchedCount,
      status: migrationChecksumParity.status
    },
    restoreTiming: {
      rtoMinutes: restoreTiming.rtoMinutes,
      rtoTargetMinutes: restoreTiming.rtoTargetMinutes,
      status: restoreTiming.status
    },
    status: issues.length ? "invalid" : "valid",
    tenantSampleIntegrity: {
      nonDeletedTenantCount: tenantSampleIntegrity.nonDeletedTenantCount,
      sampleCount: asArray(tenantSampleIntegrity.samples).length,
      status: tenantSampleIntegrity.status
    }
  };
}

function positiveIntegerEnv(name, fallback, env = process.env) {
  const value = env[name]?.trim();

  if (!value) {
    return fallback;
  }

  const parsed = Number(value);

  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function collectEvidenceTimestamps(value, timestamps = []) {
  if (!value || typeof value !== "object") {
    return timestamps;
  }

  if (Array.isArray(value)) {
    value.forEach((item) => collectEvidenceTimestamps(item, timestamps));
    return timestamps;
  }

  for (const [key, child] of Object.entries(value)) {
    if (
      /(?:generated|created|completed|tested|archived|started|captured)At$/u.test(key) &&
      typeof child === "string"
    ) {
      const timestampMs = Date.parse(child);

      if (Number.isFinite(timestampMs)) {
        timestamps.push({ key, timestamp: child, timestampMs });
      }
    } else if (child && typeof child === "object") {
      collectEvidenceTimestamps(child, timestamps);
    }
  }

  return timestamps;
}

export function latestPromotionEvidenceTimestamp(data) {
  const timestamps = collectEvidenceTimestamps(data);

  return timestamps.reduce(
    (latest, item) => (!latest || item.timestampMs > latest.timestampMs ? item : latest),
    undefined
  );
}

export function promotionEvidenceMaxAgeMinutes(env = process.env) {
  return positiveIntegerEnv("DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES", 60, env);
}

export function buildPromotionEvidenceFreshness(artifacts, options = {}) {
  const nowMs = Date.parse(options.now ?? new Date().toISOString());
  const maxAgeMinutes = options.maxAgeMinutes ?? promotionEvidenceMaxAgeMinutes();
  const maxAgeMs = maxAgeMinutes * 60 * 1000;
  const maxFutureSkewMs = 5 * 60 * 1000;

  return {
    artifacts: artifacts.map((artifact) => {
      const latest = latestPromotionEvidenceTimestamp(artifact.data);
      const pathLabel = artifact.relativePath ?? artifact.path;

      if (!artifact.data || artifact.error) {
        return {
          path: pathLabel,
          status: "missing"
        };
      }

      if (!latest) {
        return {
          path: pathLabel,
          status: "missing-timestamp"
        };
      }

      const ageMinutes = Math.max(0, (nowMs - latest.timestampMs) / 60000);
      const status =
        latest.timestampMs - nowMs > maxFutureSkewMs || nowMs - latest.timestampMs > maxAgeMs
          ? "stale"
          : "fresh";

      return {
        ageMinutes: Number(ageMinutes.toFixed(2)),
        path: pathLabel,
        status,
        timestamp: latest.timestamp,
        timestampField: latest.key
      };
    }),
    maxAgeMinutes
  };
}

export function buildBackupRestoreArtifactLinkEvidence(input = {}) {
  const backupManifest = input.backupManifest ?? {};
  const databaseOperationsArchive = input.databaseOperationsArchive ?? {};
  const restoreReport = input.restoreReport ?? {};
  const encryptedDump = backupManifest.files?.encryptedDump;
  const backupManifestPath =
    input.backupManifestPath ??
    input.backupManifestArtifact?.relativePath ??
    databaseOperationsArchive.backupManifestPath;
  const restoreReportPath =
    input.restoreReportPath ??
    input.restoreReportArtifact?.relativePath ??
    databaseOperationsArchive.restoreReportPath;
  const issues = [];

  if (!input.backupManifest) {
    issues.push("missing-backup-manifest");
  }

  if (!input.restoreReport) {
    issues.push("missing-restore-report");
  }

  if (!input.databaseOperationsArchive) {
    issues.push("missing-database-operations-archive");
  }

  if (!backupManifestPath) {
    issues.push("missing-backup-manifest-path");
  }

  if (!restoreReportPath) {
    issues.push("missing-restore-report-path");
  }

  if (!encryptedDump) {
    issues.push("missing-encrypted-dump");
  } else {
    if (encryptedDump.encryption?.algorithm !== "aes-256-gcm") {
      issues.push("invalid-encryption-algorithm");
    }

    if (!hasRawSha256(encryptedDump.sha256)) {
      issues.push("invalid-encrypted-dump-sha256");
    }

    if (!(Number(encryptedDump.byteSize) > 0)) {
      issues.push("invalid-encrypted-dump-byte-size");
    }

    if (!encryptedDump.path) {
      issues.push("missing-encrypted-dump-path");
    }
  }

  if (backupManifest.files?.dump?.path) {
    issues.push("plaintext-dump-present");
  }

  if (
    databaseOperationsArchive.backupManifestPath &&
    backupManifestPath &&
    !sameEvidencePath(databaseOperationsArchive.backupManifestPath, backupManifestPath)
  ) {
    issues.push("archive-backup-manifest-path-mismatch");
  }

  if (
    databaseOperationsArchive.restoreReportPath &&
    restoreReportPath &&
    !sameEvidencePath(databaseOperationsArchive.restoreReportPath, restoreReportPath)
  ) {
    issues.push("archive-restore-report-path-mismatch");
  }

  if (databaseOperationsArchive.backup?.status !== "completed") {
    issues.push("archive-backup-not-completed");
  }

  if (databaseOperationsArchive.backup?.encrypted !== true) {
    issues.push("archive-backup-not-encrypted");
  }

  if (
    encryptedDump?.sha256 &&
    databaseOperationsArchive.backup?.checksum !== `sha256:${encryptedDump.sha256}`
  ) {
    issues.push("archive-backup-checksum-mismatch");
  }

  if (databaseOperationsArchive.restoreDrill?.status !== "passed") {
    issues.push("archive-restore-drill-not-passed");
  }

  if (
    databaseOperationsArchive.backup?.id &&
    databaseOperationsArchive.restoreDrill?.backupRunId !== databaseOperationsArchive.backup.id
  ) {
    issues.push("archive-restore-drill-backup-run-mismatch");
  }

  if (!hasRecordType(databaseOperationsArchive.writes, "continuity_backup")) {
    issues.push("missing-continuity-backup-write");
  }

  if (!hasRecordType(databaseOperationsArchive.writes, "restore_drill")) {
    issues.push("missing-restore-drill-write");
  }

  const restoreBackup = restoreReport.backup;

  if (!restoreBackup) {
    issues.push("missing-restore-backup-evidence");
  } else {
    if (restoreBackup.encryptedSource !== true) {
      issues.push("restore-backup-not-encrypted-source");
    }

    if (restoreBackup.source !== "manifest-encrypted-dump") {
      issues.push("restore-backup-source-not-manifest-encrypted-dump");
    }

    if (restoreBackup.temporaryPlaintextDeleted !== true) {
      issues.push("restore-temporary-plaintext-not-deleted");
    }

    if (restoreBackup.path) {
      issues.push("restore-report-exposes-plaintext-backup-path");
    }

    if (!hasRawSha256(restoreBackup.sha256)) {
      issues.push("invalid-restore-backup-sha256");
    }

    if (backupManifestPath && !sameEvidencePath(restoreBackup.manifestPath, backupManifestPath)) {
      issues.push("restore-backup-manifest-path-mismatch");
    }

    if (
      encryptedDump?.path &&
      !sameEvidencePath(restoreBackup.encryptedPath, encryptedDump.path)
    ) {
      issues.push("restore-backup-encrypted-path-mismatch");
    }

    if (
      Number.isFinite(restoreBackup.byteSize) &&
      Number.isFinite(encryptedDump?.byteSize) &&
      Number(restoreBackup.byteSize) !== Number(encryptedDump.byteSize)
    ) {
      issues.push("restore-backup-byte-size-mismatch");
    }
  }

  if (restoreReport.ok !== true || asArray(restoreReport.failures).length > 0) {
    issues.push("restore-report-not-ok");
  }

  if (restoreReport.database?.created !== true || restoreReport.database?.dropped !== true) {
    issues.push("restore-database-not-disposable");
  }

  return {
    backupChecksum: databaseOperationsArchive.backup?.checksum,
    backupManifestPath: normalizeEvidencePath(backupManifestPath),
    encryptedDumpPath: normalizeEvidencePath(encryptedDump?.path),
    issues,
    restoreBackupEncryptedPath: normalizeEvidencePath(restoreBackup?.encryptedPath),
    restoreBackupManifestPath: normalizeEvidencePath(restoreBackup?.manifestPath),
    restoreReportPath: normalizeEvidencePath(restoreReportPath),
    status: issues.length ? "invalid" : "valid"
  };
}

export function buildRestoreDrillCadenceEvidence(input = {}, options = {}) {
  const backupManifest = input.backupManifest ?? {};
  const databaseOperationsArchive = input.databaseOperationsArchive ?? {};
  const restoreReport = input.restoreReport ?? {};
  const cadenceDays = Number(backupManifest.restoreDrillCadenceDays);
  const testedAt =
    databaseOperationsArchive.restoreDrill?.testedAt ??
    restoreReport.createdAt;
  const testedAtMs = Date.parse(testedAt ?? "");
  const now = options.now ?? new Date().toISOString();
  const nowMs = Date.parse(now);
  const recordedNextDueAt = databaseOperationsArchive.restoreDrill?.nextDueAt;
  const recordedCadenceDays = Number(
    databaseOperationsArchive.restoreDrill?.restoreDrillCadenceDays ??
      databaseOperationsArchive.restoreDrillCadenceDays
  );

  if (!Number.isInteger(cadenceDays) || cadenceDays <= 0 || cadenceDays > 30) {
    return {
      cadenceDays: backupManifest.restoreDrillCadenceDays,
      status: "invalid-cadence-days"
    };
  }

  if (!Number.isFinite(testedAtMs)) {
    return {
      cadenceDays,
      status: "missing-tested-at",
      testedAt
    };
  }

  if (!Number.isFinite(nowMs)) {
    return {
      cadenceDays,
      now,
      status: "invalid-now",
      testedAt
    };
  }

  const expectedNextDueAt = new Date(testedAtMs + cadenceDays * msPerDay).toISOString();

  if (recordedNextDueAt !== expectedNextDueAt) {
    return {
      cadenceDays,
      expectedNextDueAt,
      recordedNextDueAt,
      status: recordedNextDueAt ? "mismatched-next-due-at" : "missing-next-due-at",
      testedAt
    };
  }

  if (recordedCadenceDays !== cadenceDays) {
    return {
      cadenceDays,
      expectedCadenceDays: cadenceDays,
      recordedCadenceDays,
      recordedNextDueAt,
      status: "mismatched-cadence-days",
      testedAt
    };
  }

  if (nowMs > Date.parse(expectedNextDueAt)) {
    return {
      cadenceDays,
      expectedNextDueAt,
      now: new Date(nowMs).toISOString(),
      recordedNextDueAt,
      status: "overdue",
      testedAt
    };
  }

  return {
    cadenceDays,
    expectedNextDueAt,
    now: new Date(nowMs).toISOString(),
    recordedNextDueAt,
    status: "valid",
    testedAt
  };
}

function releaseProvenanceIdentity(provenance) {
  return {
    ciJob: provenance.ci?.job ?? null,
    ciProvider: provenance.ci?.provider ?? null,
    ciRef: provenance.ci?.ref ?? null,
    ciRunAttempt: provenance.ci?.runAttempt ?? null,
    ciRunId: provenance.ci?.runId ?? null,
    ciWorkflow: provenance.ci?.workflow ?? null,
    dirtyWorktree: provenance.source?.dirtyWorktree,
    gitBranch: provenance.source?.gitBranch ?? null,
    gitHead: provenance.source?.gitHead,
    packageLockSha256: provenance.source?.packageLockSha256,
    schema: provenance.schema
  };
}

function isReleaseProvenance(value) {
  return (
    value &&
    typeof value === "object" &&
    value.schema === RELEASE_PROVENANCE_SCHEMA &&
    typeof value.source?.dirtyWorktree === "boolean" &&
    typeof value.source?.gitHead === "string" &&
    /^[a-f0-9]{40}$/u.test(value.source.gitHead) &&
    hasSha256(value.source?.packageLockSha256) &&
    (value.ci?.provider === "github-actions" || value.ci?.provider === "local")
  );
}

export function promotionEvidenceProvenanceFingerprint(provenance) {
  if (!isReleaseProvenance(provenance)) {
    return undefined;
  }

  return JSON.stringify(releaseProvenanceIdentity(provenance));
}

export function buildPromotionEvidenceProvenance(artifacts, options = {}) {
  const currentFingerprint = promotionEvidenceProvenanceFingerprint(options.currentProvenance);
  let expectedFingerprint = currentFingerprint;
  let expectedIdentity = currentFingerprint
    ? releaseProvenanceIdentity(options.currentProvenance)
    : undefined;

  return {
    artifacts: artifacts.map((artifact) => {
      const pathLabel = artifact.relativePath ?? artifact.path;

      if (!artifact.data || artifact.error) {
        return {
          path: pathLabel,
          status: "missing"
        };
      }

      const provenance = artifact.data.releaseProvenance;
      const fingerprint = promotionEvidenceProvenanceFingerprint(provenance);

      if (!provenance) {
        return {
          path: pathLabel,
          status: "missing-provenance"
        };
      }

      if (!fingerprint) {
        return {
          path: pathLabel,
          status: "invalid-provenance"
        };
      }

      if (!expectedFingerprint) {
        expectedFingerprint = fingerprint;
        expectedIdentity = releaseProvenanceIdentity(provenance);
      }

      return {
        identity: releaseProvenanceIdentity(provenance),
        path: pathLabel,
        status: fingerprint === expectedFingerprint ? "matched" : "mismatched"
      };
    }),
    currentIdentity: options.currentProvenance
      ? releaseProvenanceIdentity(options.currentProvenance)
      : undefined,
    currentStatus: options.currentProvenance
      ? currentFingerprint
        ? "valid"
        : "invalid-current-provenance"
      : "not-enforced",
    expectedIdentity
  };
}

function artifactDigestDetails(reports) {
  return reports.map((report) => ({
    path: report.relativePath ?? report.path,
    sha256: report.sha256
  }));
}

function safeEvidenceSegment(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .slice(0, 96);
}

export function buildPromotionEvidenceHistoryArtifact(report, options = {}) {
  const generatedAt = report?.generatedAt;
  const gitHead = report?.releaseProvenance?.source?.gitHead;

  if (typeof generatedAt !== "string" || !Number.isFinite(Date.parse(generatedAt))) {
    return {
      error: "Promotion evidence history requires a valid generatedAt timestamp.",
      status: "invalid"
    };
  }

  if (typeof gitHead !== "string" || !/^[a-f0-9]{40}$/u.test(gitHead)) {
    return {
      error: "Promotion evidence history requires releaseProvenance.source.gitHead.",
      status: "invalid"
    };
  }

  const timestampSegment = safeEvidenceSegment(generatedAt.replace(/[:.]/gu, "-"));
  const relativePath =
    options.relativePath ??
    `work/database-promotion-evidence-history/${gitHead.slice(0, 12)}-${timestampSegment}.json`;
  const snapshot = {
    archivedAt: options.archivedAt ?? new Date().toISOString(),
    immutable: {
      overwritePolicy: "fail-if-exists",
      writeMode: "create-only"
    },
    promotionReport: report,
    releaseProvenance: report.releaseProvenance,
    schema: "digentra-promotion-evidence-history-v1"
  };
  const contents = `${JSON.stringify(snapshot, null, 2)}\n`;

  return {
    contents,
    relativePath,
    schema: snapshot.schema,
    sha256: fileSha256(contents),
    snapshot,
    status: "ready"
  };
}

export async function writePromotionEvidenceHistory(report, options = {}) {
  const baseRoot = options.rootDir ?? rootDir;
  const historyRoot =
    options.historyRoot ?? path.join(baseRoot, "work", "database-promotion-evidence-history");
  const artifact = buildPromotionEvidenceHistoryArtifact(report, options);

  if (artifact.status !== "ready") {
    return artifact;
  }

  const absolutePath = path.resolve(baseRoot, artifact.relativePath);

  if (!isPathInside(historyRoot, absolutePath)) {
    return {
      error: "Promotion evidence history path must stay under work/database-promotion-evidence-history/.",
      relativePath: artifact.relativePath,
      status: "invalid"
    };
  }

  try {
    await fs.mkdir(path.dirname(absolutePath), { recursive: true });
    await fs.writeFile(absolutePath, artifact.contents, { flag: "wx" });
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : String(error),
      relativePath: artifact.relativePath,
      sha256: artifact.sha256,
      status: "write-failed"
    };
  }

  return {
    immutable: artifact.snapshot.immutable,
    relativePath: artifact.relativePath,
    schema: artifact.schema,
    sha256: artifact.sha256,
    status: "written"
  };
}

function pushJsonExists(results, name, title, report) {
  pushResult(results, name, title, Boolean(report.data) && !report.error, {
    error: report.error,
    path: report.path
  });
}

async function pushGeneratedEvidenceChecks(results) {
  const readinessReport = await readJson("work/enterprise-database-readiness-report.json");
  const completionReport = await readJson("work/enterprise-database-completion-report.json");
  const productionReport = await readJson("work/enterprise-production-readiness-report.json");
  const databaseOperationsArchive = await readJson(
    "work/database-operations-evidence-archive-report.json"
  );
  const aiOperationsArchive = await readJson("work/ai-operations-evidence-archive-report.json");
  const providerRecoveryEvidence = await readJsonPath(
    process.env.ENTERPRISE_DATABASE_PROVIDER_RECOVERY_EVIDENCE_PATH?.trim() ||
      DEFAULT_DATABASE_PROVIDER_RECOVERY_EVIDENCE_PATH
  );

  pushJsonExists(
    results,
    "generated-database-readiness-report-exists",
    "Generated database readiness report exists",
    readinessReport
  );
  pushJsonExists(
    results,
    "generated-database-completion-report-exists",
    "Generated database completion report exists",
    completionReport
  );
  pushJsonExists(
    results,
    "generated-production-readiness-report-exists",
    "Generated production readiness report exists",
    productionReport
  );
  pushJsonExists(
    results,
    "generated-database-operations-archive-exists",
    "Generated database operations evidence archive exists",
    databaseOperationsArchive
  );
  pushJsonExists(
    results,
    "generated-ai-operations-archive-exists",
    "Generated AI operations evidence archive exists",
    aiOperationsArchive
  );
  pushJsonExists(
    results,
    "generated-provider-recovery-evidence-exists",
    "Generated provider recovery evidence exists",
    providerRecoveryEvidence
  );

  const readinessChecks = [
    "live-migration-status",
    "live-rls-catalog",
    "live-database-role-contract",
    "disposable-production-role-drill",
    "schema-restore-drill",
    "core-foundation-integrity-postgres",
    "tenant-relationship-integrity-postgres",
    "operational-record-lifecycle-integrity-postgres",
    "outbox-smoke-tenant-hygiene-postgres"
  ];
  const readinessGateEvidence = buildGeneratedReportGateEvidence(readinessReport.data, {
    requiredPassedNames: readinessChecks
  });

  pushResult(
    results,
    "generated-database-readiness-report-valid",
    "Generated database readiness report proves live PostgreSQL readiness",
    Boolean(readinessReport.data) &&
      readinessReport.data.ok === true &&
      readinessReport.data.options?.requireLive === true &&
      readinessReport.data.options?.applyMigrations === true &&
      readinessReport.data.options?.includeRestoreDrill === true &&
      readinessReport.data.options?.includeImportIdempotency === true &&
      readinessGateEvidence.status === "valid",
    {
      gateEvidence: readinessGateEvidence,
      options: readinessReport.data?.options,
      path: readinessReport.path,
      summary: readinessReport.data?.summary
    }
  );

  const completionGateEvidence = buildGeneratedReportGateEvidence(completionReport.data);

  pushResult(
    results,
    "generated-database-completion-report-valid",
    "Generated database completion report proves the database contract is complete",
    Boolean(completionReport.data) &&
      completionReport.data.ok === true &&
      completionGateEvidence.status === "valid",
    {
      gateEvidence: completionGateEvidence,
      path: completionReport.path,
      summary: completionReport.data?.summary
    }
  );

  const requiredProductionChecks = [
    "postgres-live-env",
    "enterprise-db-live",
    "enterprise-db-logical-restore-drill",
    "enterprise-db-operations-evidence-archive",
    "enterprise-ai-ops-evidence-archive-postgres",
    "enterprise-ui-postgres-e2e"
  ];
  const missingProductionChecks = missingPassedNames(
    productionReport.data?.results,
    requiredProductionChecks
  );
  const productionGateEvidence = buildGeneratedReportGateEvidence(productionReport.data, {
    allowedSkippedItemNames: ["npm-audit"],
    ignoredItemNames: ["enterprise-database-promotion-evidence"],
    requiredPassedNames: requiredProductionChecks,
    requiredSummaryFields: ["failedRequired", "passed", "skipped", "total"]
  });
  const databasePromotionEligibility = productionReport.data?.databasePromotionEligibility;
  const productionPromotionStateValid =
    databasePromotionEligibility?.livePostgresPrerequisitesPassed === true &&
    (
      (
        databasePromotionEligibility.status === "evidence-pending" &&
        databasePromotionEligibility.databasePromotionApproved === false
      ) ||
      (
        databasePromotionEligibility.status === "approved" &&
        databasePromotionEligibility.databasePromotionApproved === true &&
        databasePromotionEligibility.promotionEvidencePassed === true &&
        databasePromotionEligibility.promotionEvidenceGate?.status === "valid"
      )
    );

  pushResult(
    results,
    "generated-production-readiness-report-valid",
    "Generated production readiness report proves live PostgreSQL promotion checks",
    Boolean(productionReport.data) &&
      productionReport.data.ok === true &&
      productionReport.data.includePostgres === true &&
      productionPromotionStateValid &&
      productionReport.data.summary?.failedRequired === 0 &&
      productionGateEvidence.status === "valid",
    {
      databasePromotionEligibility,
      gateEvidence: productionGateEvidence,
      missingProductionChecks,
      path: productionReport.path,
      summary: productionReport.data?.summary
    }
  );

  pushResult(
    results,
    "generated-database-operations-archive-valid",
    "Generated database operations archive proves backup and restore evidence was persisted",
    Boolean(databaseOperationsArchive.data) &&
      databaseOperationsArchive.data.ok === true &&
      databaseOperationsArchive.data.dryRun === false &&
      databaseOperationsArchive.data.backup?.status === "completed" &&
      databaseOperationsArchive.data.backup?.encrypted === true &&
      databaseOperationsArchive.data.restoreDrill?.status === "passed" &&
      hasRecordType(databaseOperationsArchive.data.writes, "continuity_backup") &&
      hasRecordType(databaseOperationsArchive.data.writes, "restore_drill") &&
      typeof databaseOperationsArchive.data.backupManifestPath === "string" &&
      typeof databaseOperationsArchive.data.restoreReportPath === "string",
    {
      backupManifestPath: databaseOperationsArchive.data?.backupManifestPath,
      path: databaseOperationsArchive.path,
      restoreReportPath: databaseOperationsArchive.data?.restoreReportPath,
      writeRecordTypes: asArray(databaseOperationsArchive.data?.writes).map((write) => write.recordType)
    }
  );

  const backupManifest = databaseOperationsArchive.data?.backupManifestPath
    ? await readJsonPath(databaseOperationsArchive.data.backupManifestPath)
    : { data: undefined, error: "missing backupManifestPath", path: undefined };

  pushJsonExists(
    results,
    "generated-encrypted-backup-manifest-exists",
    "Generated encrypted backup manifest exists",
    backupManifest
  );

  pushResult(
    results,
    "generated-encrypted-backup-manifest-valid",
    "Generated encrypted backup manifest proves encrypted PITR-ready backup policy",
    Boolean(backupManifest.data) &&
      backupManifest.data.pitrEnabled === true &&
      backupManifest.data.walArchiveEnabled === true &&
      backupManifest.data.retentionDays >= 35 &&
      backupManifest.data.rpoMinutes <= 15 &&
      backupManifest.data.rtoMinutes <= 30 &&
      backupManifest.data.restoreDrillCadenceDays > 0 &&
      backupManifest.data.restoreDrillCadenceDays <= 30 &&
      backupManifest.data.files?.encryptedDump?.byteSize > 0 &&
      backupManifest.data.files?.encryptedDump?.encryption?.algorithm === "aes-256-gcm" &&
      hasSha256(`sha256:${backupManifest.data.files?.encryptedDump?.sha256 ?? ""}`) &&
      typeof backupManifest.data.files?.encryptedDump?.path === "string" &&
      backupManifest.data.files.encryptedDump.path.endsWith(".enc"),
    {
      encryptionAlgorithm: backupManifest.data?.files?.encryptedDump?.encryption?.algorithm,
      path: backupManifest.path,
      retentionDays: backupManifest.data?.retentionDays,
      restoreDrillCadenceDays: backupManifest.data?.restoreDrillCadenceDays,
      rpoMinutes: backupManifest.data?.rpoMinutes,
      rtoMinutes: backupManifest.data?.rtoMinutes
    }
  );

  const providerRecoveryGate = buildDatabaseProviderRecoveryEvidenceGate(
    providerRecoveryEvidence.data,
    {
      maxAgeMinutes: databaseOperationsArchive.data?.evidenceMaxAgeMinutes,
      maxRpoMinutes: positiveIntegerEnv("DATABASE_PITR_RPO_MINUTES", 15),
      maxRtoMinutes: positiveIntegerEnv("DATABASE_PITR_RTO_MINUTES", 30),
      minProviderRetentionDays: positiveIntegerEnv(
        "DATABASE_PROVIDER_RECOVERY_RETENTION_DAYS",
        7
      ),
      productDatabaseName:
        process.env.DATABASE_PRODUCT_DATABASE_NAME ?? backupManifest.data?.databaseName
    }
  );

  pushResult(
    results,
    "generated-provider-recovery-evidence-valid",
    "Generated provider evidence proves managed PITR, WAL archival, retention, latest restorable time, RPO, and RTO",
    providerRecoveryGate.status === "valid",
    {
      path: providerRecoveryEvidence.path,
      providerRecoveryGate
    }
  );

  const restoreReport = databaseOperationsArchive.data?.restoreReportPath
    ? await readJsonPath(databaseOperationsArchive.data.restoreReportPath)
    : { data: undefined, error: "missing restoreReportPath", path: undefined };

  pushJsonExists(
    results,
    "generated-restore-drill-report-exists",
    "Generated restore drill report exists",
    restoreReport
  );

  const restoreCorrectness = buildRestoreCorrectnessEvidence(
    {
      databaseOperationsArchive: databaseOperationsArchive.data,
      restoreReport: restoreReport.data
    },
    {
      maxRtoMinutes: positiveIntegerEnv("DATABASE_PITR_RTO_MINUTES", 30)
    }
  );

  pushResult(
    results,
    "generated-restore-drill-report-valid",
    "Generated restore drill report proves disposable encrypted restore correctness",
    restoreCorrectness.status === "valid",
    {
      evidence: restoreReport.data?.evidence
        ? {
            appSmokeStatus: restoreReport.data.evidence.appSmoke?.status,
            migrationChecksumParity:
              restoreReport.data.evidence.migrationChecksumParity?.status,
            migrationCount: restoreReport.data.evidence.migrationCount,
            policyCount: restoreReport.data.evidence.policyCount,
            restoreRtoMinutes: restoreReport.data.evidence.restoreTiming?.rtoMinutes,
            rlsEnabledTables: restoreReport.data.evidence.rlsEnabledTables,
            tableCount: restoreReport.data.evidence.tableCount,
            tenantSampleIntegrity:
              restoreReport.data.evidence.tenantSampleIntegrity?.status
          }
        : undefined,
      path: restoreReport.path,
      restoreCorrectness,
      temporaryPlaintextDeleted: restoreReport.data?.backup?.temporaryPlaintextDeleted
    }
  );

  const backupRestoreLink = buildBackupRestoreArtifactLinkEvidence({
    backupManifest: backupManifest.data,
    backupManifestArtifact: backupManifest,
    databaseOperationsArchive: databaseOperationsArchive.data,
    restoreReport: restoreReport.data,
    restoreReportArtifact: restoreReport
  });

  pushResult(
    results,
    "generated-backup-restore-artifact-link-valid",
    "Generated backup manifest, restore drill, and operations archive are mutually linked",
    backupRestoreLink.status === "valid",
    backupRestoreLink
  );

  const backupArtifactIntegrity = await buildBackupArtifactIntegrityEvidence({
    backupManifest: backupManifest.data
  });

  pushResult(
    results,
    "generated-encrypted-backup-artifact-integrity-valid",
    "Generated encrypted backup artifact exists and matches the manifest SHA-256",
    backupArtifactIntegrity.status === "valid",
    backupArtifactIntegrity
  );

  const restoreDrillCadence = buildRestoreDrillCadenceEvidence({
    backupManifest: backupManifest.data,
    databaseOperationsArchive: databaseOperationsArchive.data,
    restoreReport: restoreReport.data
  });

  pushResult(
    results,
    "generated-restore-drill-cadence-valid",
    "Generated restore drill evidence is inside the configured cadence window",
    restoreDrillCadence.status === "valid",
    restoreDrillCadence
  );

  const requiredAiEvidence = [
    "evaluationRegression",
    "providerFailover",
    "providerObservability"
  ];
  const missingAiEvidence = requiredAiEvidence.filter((name) => {
    const evidence = aiOperationsArchive.data?.evidence?.[name];

    return (
      !evidence ||
      evidence.status !== "passed" ||
      typeof evidence.releaseGate !== "string" ||
      !hasSha256(evidence.sourceReport?.sha256)
    );
  });

  pushResult(
    results,
    "generated-ai-operations-archive-valid",
    "Generated AI operations archive proves provider evidence was persisted",
    Boolean(aiOperationsArchive.data) &&
      aiOperationsArchive.data.ok === true &&
      aiOperationsArchive.data.dryRun === false &&
      hasRecordType(aiOperationsArchive.data.writes, "ai_evaluation_regression_evidence") &&
      hasRecordType(aiOperationsArchive.data.writes, "ai_provider_failover_evidence") &&
      hasRecordType(aiOperationsArchive.data.writes, "ai_provider_observability_evidence") &&
      missingAiEvidence.length === 0,
    {
      missingAiEvidence,
      path: aiOperationsArchive.path,
      writeRecordTypes: asArray(aiOperationsArchive.data?.writes).map((write) => write.recordType)
    }
  );

  const evidenceArtifacts = [
    readinessReport,
    completionReport,
    productionReport,
    databaseOperationsArchive,
    aiOperationsArchive,
    providerRecoveryEvidence,
    backupManifest,
    restoreReport
  ];

  pushResult(
    results,
    "generated-evidence-artifact-digests-valid",
    "Generated evidence artifacts are workspace-scoped and digest-pinned",
    evidenceArtifacts.every(
      (artifact) => artifact.data && !artifact.error && hasSha256(artifact.sha256)
    ),
    {
      evidenceArtifacts: artifactDigestDetails(evidenceArtifacts)
    }
  );

  const freshness = buildPromotionEvidenceFreshness(evidenceArtifacts, {
    maxAgeMinutes: databaseOperationsArchive.data?.evidenceMaxAgeMinutes
  });

  pushResult(
    results,
    "generated-evidence-artifact-freshness-valid",
    "Generated evidence artifacts are fresh for promotion approval",
    freshness.artifacts.every((artifact) => artifact.status === "fresh"),
    {
      evidenceArtifacts: freshness.artifacts,
      maxAgeMinutes: freshness.maxAgeMinutes
    }
  );

  const provenance = buildPromotionEvidenceProvenance(evidenceArtifacts, {
    currentProvenance: buildReleaseProvenance({
      rootDir,
      tool: "scripts/verify/enterprise-database-promotion-evidence-contract.mjs"
    })
  });

  pushResult(
    results,
    "generated-evidence-artifact-provenance-valid",
    "Generated evidence artifacts share the same release provenance",
    provenance.currentStatus === "valid" &&
      provenance.artifacts.every((artifact) => artifact.status === "matched"),
    {
      currentIdentity: provenance.currentIdentity,
      currentStatus: provenance.currentStatus,
      evidenceArtifacts: provenance.artifacts,
      expectedIdentity: provenance.expectedIdentity
    }
  );
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const results = [];
  const databasePromotionEvidenceBehaviorTestRun = runVitestBehaviorTests(databasePromotionEvidenceBehaviorTestFiles);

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

  const workflowBoundary = validateEnterpriseReadinessDatabasePromotionWorkflow(
    await readText(".github/workflows/enterprise-readiness.yml")
  );

  pushResult(
    results,
    "database-promotion-protected-workflow-boundary",
    "Database promotion evidence runs only in the protected production database job after provider recovery evidence",
    workflowBoundary.valid,
    workflowBoundary
  );

  pushResult(
    results,
    "database-promotion-evidence-behavior-tests",
    "Database promotion evidence verifier executes backup, restore, archive, and promotion eligibility behavior tests",
    databasePromotionEvidenceBehaviorTestRun.exitCode === 0 &&
      !databasePromotionEvidenceBehaviorTestRun.signal &&
      !databasePromotionEvidenceBehaviorTestRun.error,
    databasePromotionEvidenceBehaviorTestRun
  );

  await pushGeneratedEvidenceChecks(results);

  const failedBeforeHistory = results.filter((result) => result.status !== "passed");
  const baseReport = {
    generatedAt: new Date().toISOString(),
    ok: failedBeforeHistory.length === 0,
    releaseProvenance: buildReleaseProvenance({
      rootDir,
      tool: "scripts/verify/enterprise-database-promotion-evidence-contract.mjs"
    }),
    reportPath,
    results,
    summary: {
      failed: failedBeforeHistory.length,
      passed: results.length - failedBeforeHistory.length,
      total: results.length
    }
  };

  const historyArtifact = await writePromotionEvidenceHistory(baseReport);

  pushResult(
    results,
    "generated-promotion-evidence-history-valid",
    "Generated promotion evidence report has an immutable history snapshot",
    historyArtifact.status === "written" &&
      hasSha256(historyArtifact.sha256) &&
      historyArtifact.relativePath?.startsWith("work/database-promotion-evidence-history/") &&
      historyArtifact.immutable?.writeMode === "create-only" &&
      historyArtifact.immutable?.overwritePolicy === "fail-if-exists",
    {
      historyArtifact
    }
  );

  const failed = results.filter((result) => result.status !== "passed");
  const report = {
    ...baseReport,
    historyArtifact,
    ok: failed.length === 0,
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

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
