import { randomUUID } from "crypto";
import fs from "fs/promises";
import path from "path";
import type { PoolClient } from "pg";
import { buildReleaseProvenance } from "../../scripts/lib/releaseProvenance.mjs";
import { importEnterpriseStateFile } from "./importEnterpriseState";
import {
  loadMigrationFiles,
  type MigrationFile
} from "./migrationFiles";
import { legacyIdToUuid } from "./legacyIds";
import {
  closePostgresPool,
  createPostgresPool,
  getPostgresPool,
  withPostgresClient
} from "./pool";
import {
  evaluateEnterpriseIdentityAuthRaceEvidence,
  verifyEnterpriseIdentityAuthDeprovisionRaces
} from "./enterpriseIdentityAuthRaceVerifier";
import {
  evaluateLegacyInvitationCredentialCutoverEvidence,
  verifyLegacyInvitationCredentialCutover
} from "./legacyInvitationCredentialCutoverVerifier";
import {
  loadDatabaseBackupConfig,
  loadDatabaseMigrationConfig,
  loadDatabaseRoleDrillConfig
} from "./config";
import {
  buildDatabaseObservabilitySnapshot,
  evaluateDatabaseObservabilitySnapshot
} from "./databaseObservabilitySnapshot";
import {
  CRITICAL_TENANT_QUERY_INDEX_CONTRACTS,
  CRITICAL_TENANT_QUERY_PLAN_BUDGETS,
  evaluateCriticalTenantQueryIndexContract,
  evaluateCriticalTenantQueryPlans,
  type CriticalTenantQueryName
} from "./criticalTenantQueryPerformance";
import {
  ENTERPRISE_TENANT_RELATIONSHIP_FOREIGN_KEY_INDEX_CONTRACTS,
  ENTERPRISE_TENANT_RELATIONSHIP_FOREIGN_KEY_INDEX_MIGRATION_CONTRACTS,
  evaluateForeignKeyIndexCoverage,
  evaluateForeignKeyIndexMigrationContract,
  foreignKeyIndexCoverageCatalogSql,
  type ForeignKeyIndexCoverageRow
} from "./foreignKeyIndexCoverage";
import {
  DATA_GOVERNANCE_OPERATIONAL_RECORD_CONTRACTS,
  evaluateDataGovernanceLifecycleStaticContract,
  evaluateDataGovernanceOperationalRecordPayloads,
  type DataGovernanceOperationalRecordRow
} from "./dataGovernanceLifecycleContract";
import {
  migrateToLatest,
  migrationStatus,
  splitMigrationSqlStatements
} from "./migrate";
import {
  evaluateProductionGrantDrift,
  type ProductionBackupPolicyRow,
  type ProductionDefaultPrivilegeRow,
  type ProductionGrantDriftInput,
  type ProductionObjectOwnerRow,
  type ProductionRoleCatalogRow,
  type ProductionRoleMembershipRow,
  type ProductionRoleNames,
  type ProductionRoleScopePrivilegeRow,
  type ProductionTableGrantRow
} from "./productionGrantDrift";
import { syncAiSafetyEvaluations } from "../enterprise/enterprisePostgresGovernanceWrites";
import {
  buildGeneratedResourceMirrorRow,
  upsertResourceMirrorRow
} from "../enterprise/enterprisePostgresLearningWrites";
import { loadState } from "../enterprise/enterpriseRepositoryKernel";
import {
  assertOperationalRecordPayloadDigest,
  OPERATIONAL_COLLECTION_DEFINITIONS,
  OPERATIONAL_SINGLETON_DEFINITIONS,
  operationalRecordPayloadDigest,
  operationalRecordPayloadIntegrityVersion,
  type OperationalRecordRow
} from "../enterprise/enterprisePostgresOperationalRecords";
import {
  POSTGRES_AUXILIARY_READ_MODEL_COVERAGE,
  POSTGRES_SNAPSHOT_READ_MODEL_COVERAGE
} from "../enterprise/enterprisePostgresReadModels";
import type { AiSafetyEvaluation } from "../../src/features/enterprise/types";
import type { GeneratedResource } from "../../src/features/resource-generation/types";

type CheckStatus = "failed" | "passed" | "skipped";

interface ReadinessCheck {
  details?: Record<string, unknown>;
  name: string;
  required: boolean;
  status: CheckStatus;
}

interface StaticDatabaseReadiness {
  checks: ReadinessCheck[];
  migrationCount: number;
  tenantScopedTables: string[];
}

interface LiveDatabaseReadiness {
  checks: ReadinessCheck[];
  database?: string;
  user?: string;
}

interface VerifyOptions {
  applyMigrations: boolean;
  includeImportIdempotency: boolean;
  includeRestoreDrill: boolean;
  requireLive: boolean;
}

interface TableDefinition {
  body: string;
  migration: string;
  name: string;
}

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-database-readiness-report.json");
const packageJsonPath = path.join(rootDir, "package.json");
const databaseConfigPath = path.join(rootDir, "server", "db", "config.ts");
const databaseVerifierPath = path.join(rootDir, "server", "db", "verifyEnterpriseDatabase.ts");
const productionRoleBootstrapPath = path.join(rootDir, "server", "db", "production-role-bootstrap.sql");
const logicalBackupScriptPath = path.join(rootDir, "scripts", "db", "create-logical-backup.mjs");
const logicalRestoreDrillScriptPath = path.join(rootDir, "scripts", "db", "run-logical-restore-drill.mjs");
const apiIdempotencyPruneScriptPath = path.join(rootDir, "scripts", "db", "pruneApiIdempotencyKeys.ts");
const enterpriseEvidenceTenantPath = path.join(rootDir, "scripts", "db", "enterpriseEvidenceTenant.ts");
const databaseOperationsEvidenceScriptPath = path.join(
  rootDir,
  "scripts",
  "db",
  "archiveDatabaseOperationsEvidence.ts"
);
const aiOperationsEvidenceScriptPath = path.join(
  rootDir,
  "scripts",
  "db",
  "archiveAiOperationsEvidence.ts"
);
const migrationRunnerPath = path.join(rootDir, "server", "db", "migrate.ts");
const operationalRecordsPath = path.join(
  rootDir,
  "server",
  "enterprise",
  "enterprisePostgresOperationalRecords.ts"
);
const enterpriseApiIdempotencyPath = path.join(
  rootDir,
  "server",
  "enterprise",
  "enterpriseApiIdempotency.ts"
);
const aiJobRepositoryPath = path.join(rootDir, "server", "ai", "aiJobRepository.ts");
const aiJobPipelinePath = path.join(rootDir, "server", "ai", "aiJobPipeline.ts");
const enterprisePostgresIdentityWritesPath = path.join(
  rootDir,
  "server",
  "enterprise",
  "enterprisePostgresIdentityWrites.ts"
);
const enterprisePostgresGovernanceWritesPath = path.join(
  rootDir,
  "server",
  "enterprise",
  "enterprisePostgresGovernanceWrites.ts"
);
const enterpriseStateImportPath = path.join(rootDir, "server", "db", "importEnterpriseState.ts");
const enterprisePostgresReadModelsPath = path.join(
  rootDir,
  "server",
  "enterprise",
  "enterprisePostgresReadModels.ts"
);
const enterprisePostgresLearningWritesPath = path.join(
  rootDir,
  "server",
  "enterprise",
  "enterprisePostgresLearningWrites.ts"
);
const enterprisePolicyDecisionPath = path.join(
  rootDir,
  "server",
  "enterprise",
  "enterprisePolicyDecision.ts"
);
const enterpriseAiMediaStorageSmokePath = path.join(
  rootDir,
  "scripts",
  "smoke",
  "enterprise-ai-media-storage-smoke.mjs"
);
const aiOutboxDispatcherPath = path.join(rootDir, "server", "ai", "aiOutboxDispatcher.ts");
const aiOutboxDispatcherSmokePath = path.join(
  rootDir,
  "scripts",
  "smoke",
  "enterprise-ai-outbox-dispatcher-smoke.ts"
);
const dataRetentionWorkflowPath = path.join(
  rootDir,
  "server",
  "enterprise",
  "enterpriseDataRetentionWorkflow.ts"
);
const dataExportWorkflowPath = path.join(
  rootDir,
  "server",
  "enterprise",
  "enterpriseDataExportWorkflow.ts"
);
const dataSubjectRequestWorkflowPath = path.join(
  rootDir,
  "server",
  "enterprise",
  "enterpriseDataSubjectRequestMutation.ts"
);
const productionEnvExamplePath = path.join(rootDir, ".env.production.example");
const enterprisePostgresFoundationPath = path.join(rootDir, "docs", "enterprise-postgres-foundation.md");
const deploymentDocPath = path.join(rootDir, "docs", "enterprise-deployment.md");
const enterpriseApiContractDocPath = path.join(rootDir, "docs", "enterprise-api-contract.md");
const productionReadinessPath = path.join(
  rootDir,
  "scripts",
  "verify",
  "enterprise-production-readiness.mjs"
);
const enterpriseTypesPath = path.join(rootDir, "src", "features", "enterprise", "types.ts");
const expectedMigrationNamePattern = /^(\d{3})_[a-z0-9_]+\.sql$/;
const liveCheckHeartbeatIntervalMs = Math.max(
  Number(process.env.DATABASE_READINESS_HEARTBEAT_INTERVAL_MS ?? 60_000),
  5_000
);
const databaseOperationsRunbook = {
  backupPolicy: "managed-postgres-pitr-plus-daily-logical-backup",
  evidence: {
    backupRole: "digentra_backup",
    backupRetentionEnv: "DATABASE_BACKUP_RETENTION_DAYS",
    databaseOperationsEvidenceCommand: "npm run db:archive-ops-evidence",
    databaseOperationsEvidenceScript: "scripts/db/archiveDatabaseOperationsEvidence.ts",
    apiIdempotencyPruneCommand: "npm run db:prune-idempotency",
    apiIdempotencyPruneScript: "scripts/db/pruneApiIdempotencyKeys.ts",
    aiOperationsEvidenceCommand: "npm run db:archive-ai-ops-evidence",
    aiOperationsEvidenceScript: "scripts/db/archiveAiOperationsEvidence.ts",
    operationalRecordPayloadBackfillCommand:
      "npm run db:backfill-operational-record-payload-digests",
    operationalRecordPayloadBackfillScript:
      "scripts/db/backfillOperationalRecordPayloadDigests.ts",
    liveCommand: "npm run db:verify:live",
    logicalBackupCommand: "npm run db:backup:encrypted",
    logicalBackupScript: "scripts/db/create-logical-backup.mjs",
    logicalRestoreDrillCommand: "npm run db:restore-drill",
    logicalRestoreDrillScript: "scripts/db/run-logical-restore-drill.mjs",
    productionGateCommand: "npm run verify:enterprise:postgres",
    reports: [
      "work/ai-operations-evidence-archive-report.json",
      "work/enterprise-database-readiness-report.json",
      "work/enterprise-production-readiness-report.json"
    ],
    roleBootstrapSql: "server/db/production-role-bootstrap.sql",
    encryptedRestoreDrillFlag: "--require-encrypted-backup",
    pitrEnabledEnv: "DATABASE_PITR_ENABLED",
    pitrRpoEnv: "DATABASE_PITR_RPO_MINUTES",
    pitrRtoEnv: "DATABASE_PITR_RTO_MINUTES",
    restoreDrillCadenceEnv: "DATABASE_RESTORE_DRILL_CADENCE_DAYS",
    restoreRole: "digentra_restore",
    roleDrillRequireEnv: "REQUIRE_DB_ROLE_DRILL",
    roleDrillUrlEnv: "DATABASE_ROLE_DRILL_URL",
    walArchiveEnabledEnv: "DATABASE_WAL_ARCHIVE_ENABLED",
    requiredLiveFlags: [
      "--require-live",
      "--apply-migrations",
      "--include-restore-drill",
      "--include-import-idempotency"
    ],
    requiredLiveChecks: [
      "schema-restore-drill",
      "import-idempotency",
      "runtime-generated-resource-mirror",
      "tenant-isolation-runtime",
      "live-database-role-contract",
      "production-role-bootstrap-reconciliation",
      "live-production-grant-drift",
      "disposable-production-role-drill",
      "database-observability-snapshot",
      "audit-log-append-only-postgres",
      "core-foundation-integrity-postgres",
      "tenant-relationship-integrity-postgres",
      "data-governance-lifecycle-postgres",
      "operational-record-payload-digest-postgres",
      "operational-record-payload-digest-coverage-postgres",
      "operational-record-payload-not-null-postgres",
      "operational-record-payload-constraints-postgres",
      "operational-record-lifecycle-integrity-postgres",
      "api-idempotency-request-hash-postgres",
      "outbox-dispatch-state-postgres",
      "outbox-smoke-tenant-hygiene-postgres",
      "webhook-event-integrity-postgres",
      "policy-decision-integrity-postgres",
      "integration-integrity-postgres",
      "identity-access-lifecycle-integrity-postgres",
      "legacy-invitation-credential-cutover-postgres",
      "roster-classroom-lifecycle-integrity-postgres",
      "learning-delivery-lifecycle-integrity-postgres",
      "session-lifecycle-integrity-postgres",
      "ai-model-config-integrity-postgres",
      "ai-provider-credential-integrity-postgres",
      "ai-budget-ledger-integrity-postgres",
      "ai-generation-job-integrity-postgres",
      "media-asset-integrity-postgres",
      "critical-tenant-query-performance-postgres"
    ],
    requiredProductionPostgresChecks: [
      "enterprise-db-live",
      "enterprise-db-logical-restore-drill",
      "enterprise-db-operations-evidence-archive",
      "enterprise-ai-ops-evidence-archive-postgres",
      "enterprise-ai-provider-governance-postgres-smoke",
      "enterprise-ai-ledger-postgres-smoke",
      "enterprise-ai-policy-preflight-postgres-smoke",
      "enterprise-ai-media-storage-postgres-smoke",
      "enterprise-ai-outbox-dispatcher-postgres-smoke",
      "enterprise-ai-operations-postgres-smoke",
      "enterprise-ui-postgres-e2e"
    ]
  },
  rollbackStrategy: "forward-only corrective production migrations",
  backupRetentionDays: 35,
  rpoMinutes: 15,
  rtoMinutes: 30,
  restoreDrillCadenceDays: 30
} as const;
const requiredOperationalCollectionFields = [
  "adminNotifications",
  "approvals",
  "compliancePolicies",
  "dataExports",
  "retentionRuns",
  "dataSubjectRequests",
  "enterpriseIncidents",
  "idpDirectoryEventQueue",
  "idpDirectorySyncJobs",
  "implementationChecklist",
  "launchWorkOrders",
  "lmsSyncRuns",
  "policyViolations",
  "reportExports",
  "reviewTasks",
  "rolePermissions",
  "sessionPolicyExceptionApprovals",
  "rosterImportIssueQueue",
  "rosterImportRuns",
  "rosterSyncJobs",
  "ssoClaimMappings"
];
const requiredOperationalSingletonFields = [
  "analytics",
  "customerSuccessPlan",
  "implementationSummary",
  "launchReadiness",
  "planUsage",
  "tenantHealth"
];

function passed(
  name: string,
  details?: Record<string, unknown>,
  required = true
): ReadinessCheck {
  return { details, name, required, status: "passed" };
}

function failed(
  name: string,
  details?: Record<string, unknown>,
  required = true
): ReadinessCheck {
  return { details, name, required, status: "failed" };
}

function skipped(
  name: string,
  details?: Record<string, unknown>,
  required = false
): ReadinessCheck {
  return { details, name, required, status: "skipped" };
}

function emitReadinessProgress(event: string, details: Record<string, unknown>): void {
  console.log(
    JSON.stringify({
      ...details,
      event,
      generatedAt: new Date().toISOString()
    })
  );
}

async function runLiveReadinessCheck(
  checks: ReadinessCheck[],
  name: string,
  callback: () => Promise<ReadinessCheck>
): Promise<void> {
  const startedAt = Date.now();

  emitReadinessProgress("enterprise-database-live-check-start", { name });

  const heartbeat = setInterval(() => {
    emitReadinessProgress("enterprise-database-live-check-heartbeat", {
      elapsedMs: Date.now() - startedAt,
      name
    });
  }, liveCheckHeartbeatIntervalMs) as ReturnType<typeof setInterval> & {
    unref?: () => void;
  };
  heartbeat.unref?.();

  try {
    const check = await callback();
    checks.push({ ...check, name });
    emitReadinessProgress("enterprise-database-live-check-result", {
      durationMs: Date.now() - startedAt,
      name,
      status: check.status
    });
  } catch (error) {
    const check = failed(name, {
      error: error instanceof Error ? error.message : String(error)
    });
    checks.push(check);
    emitReadinessProgress("enterprise-database-live-check-result", {
      durationMs: Date.now() - startedAt,
      name,
      status: check.status
    });
  } finally {
    clearInterval(heartbeat);
  }
}

function unique<T>(values: T[]): T[] {
  return Array.from(new Set(values));
}

function migrationNumber(migration: MigrationFile): number | undefined {
  const match = migration.name.match(expectedMigrationNamePattern);
  return match ? Number(match[1]) : undefined;
}

function checkMigrationOrder(migrations: MigrationFile[]): ReadinessCheck {
  const invalidNames = migrations
    .filter((migration) => !expectedMigrationNamePattern.test(migration.name))
    .map((migration) => migration.name);
  const numbers = migrations.map(migrationNumber);
  const duplicateNumbers = unique(
    numbers.filter((value, index) => value !== undefined && numbers.indexOf(value) !== index)
  );
  const gaps = numbers.flatMap((value, index) => {
    const expected = index + 1;

    return value === expected ? [] : [{ expected, received: value ?? null }];
  });

  if (invalidNames.length || duplicateNumbers.length || gaps.length) {
    return failed("migration-order", {
      duplicateNumbers,
      gaps,
      invalidNames
    });
  }

  return passed("migration-order", {
    first: migrations[0]?.name,
    last: migrations.at(-1)?.name,
    total: migrations.length
  });
}

function checkMigrationDownSql(migrations: MigrationFile[]): ReadinessCheck {
  const missingDown = migrations
    .filter((migration) => !migration.downSql?.trim())
    .map((migration) => migration.name);

  if (missingDown.length) {
    return failed("migration-down-sql", { missingDown });
  }

  return passed("migration-down-sql", {
    reversibleMigrationCount: migrations.length
  });
}

function checkMigrationChecksums(migrations: MigrationFile[]): ReadinessCheck {
  const duplicateChecksums = unique(
    migrations
      .map((migration) => migration.checksum)
      .filter((checksum, index, checksums) => checksums.indexOf(checksum) !== index)
  );

  if (duplicateChecksums.length) {
    return failed("migration-checksums", { duplicateChecksums });
  }

  return passed("migration-checksums", {
    checksums: migrations.map((migration) => ({
      checksum: migration.checksum,
      name: migration.name
    }))
  });
}

const knownHistoricalExecutableDuplicateMigrationGroups = [
  [
    "111_runtime_role_grant_drift_reconciliation.sql",
    "112_runtime_role_grant_restore_drill_reconciliation.sql"
  ]
];

function compactExecutableSql(sql: string): string {
  return sql
    .replace(/--.*$/gm, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function executableMigrationFingerprint(migration: MigrationFile): string {
  return [
    compactExecutableSql(migration.upSql),
    compactExecutableSql(migration.downSql ?? "")
  ].join("\n-- migrate:down --\n");
}

function sameMigrationGroup(left: string[], right: string[]): boolean {
  if (left.length !== right.length) {
    return false;
  }

  const leftSorted = [...left].sort();
  const rightSorted = [...right].sort();

  return leftSorted.every((value, index) => value === rightSorted[index]);
}

function isKnownHistoricalExecutableDuplicate(names: string[]): boolean {
  return knownHistoricalExecutableDuplicateMigrationGroups.some((group) =>
    sameMigrationGroup(group, names)
  );
}

function checkMigrationExecutableSqlUniqueness(migrations: MigrationFile[]): ReadinessCheck {
  const groups = new Map<string, string[]>();

  for (const migration of migrations) {
    const fingerprint = executableMigrationFingerprint(migration);

    if (!fingerprint.trim()) {
      continue;
    }

    groups.set(fingerprint, [...(groups.get(fingerprint) ?? []), migration.name]);
  }

  const duplicateGroups = Array.from(groups.values())
    .filter((names) => names.length > 1)
    .map((names) => [...names].sort());
  const unexpectedDuplicateGroups = duplicateGroups.filter(
    (names) => !isKnownHistoricalExecutableDuplicate(names)
  );

  if (unexpectedDuplicateGroups.length) {
    return failed("migration-executable-sql-uniqueness", {
      duplicateGroups: unexpectedDuplicateGroups
    });
  }

  return passed("migration-executable-sql-uniqueness", {
    knownHistoricalDuplicates: duplicateGroups.filter(isKnownHistoricalExecutableDuplicate),
    migrationCount: migrations.length
  });
}

async function checkMigrationRunnerFailureSafetyContract(): Promise<ReadinessCheck> {
  const [migrationRunnerSource, runbookSource] = await Promise.all([
    fs.readFile(migrationRunnerPath, "utf8"),
    fs.readFile(enterprisePostgresFoundationPath, "utf8")
  ]);
  const requiredRunnerFragments = [
    "pg_advisory_lock(hashtext($1))",
    "pg_advisory_unlock(hashtext($1))",
    "applyMigrationSessionGuards",
    "set_config('lock_timeout'",
    "set_config('idle_in_transaction_session_timeout'",
    "set_config('statement_timeout'",
    "set_config('search_path'",
    "DB_MIGRATION_LOCK_TIMEOUT_MS",
    "DB_MIGRATION_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS",
    "DB_MIGRATION_STATEMENT_TIMEOUT_MS",
    "dirty BOOLEAN NOT NULL DEFAULT false",
    "ADD COLUMN IF NOT EXISTS dirty BOOLEAN NOT NULL DEFAULT false",
    "dirtyMigrationNames",
    "assertNoDirtyMigrations",
    "assertNoDirtyMigrations(applied)",
    "unknownAppliedMigrationNames",
    "assertNoUnknownAppliedMigrations",
    "assertNoUnknownAppliedMigrations(migrations, applied)",
    "VALUES ($1, $2, 0, TRUE)",
    "dirty = FALSE"
  ];
  const requiredRunbookFragments = [
    "advisory lock",
    "lock timeout",
    "idle-in-transaction timeout",
    "migration statement timeout",
    "search path",
    "dirty migration",
    "dirty=true",
    "dirty=false",
    "unknown applied migration"
  ];
  const missingRunnerFragments = requiredRunnerFragments.filter(
    (fragment) => !migrationRunnerSource.includes(fragment)
  );
  const missingRunbookFragments = requiredRunbookFragments.filter(
    (fragment) => !runbookSource.includes(fragment)
  );

  if (missingRunnerFragments.length || missingRunbookFragments.length) {
    return failed("migration-runner-failure-safety", {
      missingRunnerFragments,
      missingRunbookFragments
    });
  }

  return passed("migration-runner-failure-safety", {
    advisoryLock: true,
    dirtyStateTracking: true,
    failClosedDirtyHistory: true,
    failClosedUnknownHistory: true,
    idleInTransactionTimeout: "DB_MIGRATION_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS",
    lockTimeout: "DB_MIGRATION_LOCK_TIMEOUT_MS",
    searchPath: "public",
    statementTimeout: "DB_MIGRATION_STATEMENT_TIMEOUT_MS"
  });
}

async function readPackageScripts(): Promise<Record<string, string>> {
  const packageSource = await fs.readFile(packageJsonPath, "utf8");
  const packageJson = JSON.parse(packageSource) as { scripts?: unknown };

  if (!packageJson.scripts || typeof packageJson.scripts !== "object") {
    return {};
  }

  return Object.fromEntries(
    Object.entries(packageJson.scripts).filter((entry): entry is [string, string] => {
      return typeof entry[1] === "string";
    })
  );
}

async function checkProductionRoleBootstrapContract(): Promise<ReadinessCheck> {
  const [bootstrapSql, databaseConfigSource, migrationRunnerSource, databaseVerifierSource] =
    await Promise.all([
    fs.readFile(productionRoleBootstrapPath, "utf8"),
    fs.readFile(databaseConfigPath, "utf8"),
    fs.readFile(migrationRunnerPath, "utf8"),
    fs.readFile(databaseVerifierPath, "utf8")
  ]);
  const compactSql = bootstrapSql.replace(/\s+/g, " ").trim();
  const requiredSqlFragments = [
    "CREATE ROLE digentra_owner",
    "CREATE ROLE digentra_migrator",
    "CREATE ROLE digentra_app",
    "CREATE ROLE digentra_backup",
    "CREATE ROLE digentra_restore",
    "CREATE ROLE digentra_role_drill",
    "CREATEROLE NOINHERIT NOBYPASSRLS",
    "ALTER ROLE digentra_migrator LOGIN NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS",
    "ALTER ROLE digentra_app LOGIN NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS",
    "ALTER ROLE digentra_backup LOGIN NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS",
    "ALTER ROLE digentra_restore LOGIN NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS",
    "GRANT CONNECT ON DATABASE digentra_classroom TO digentra_app, digentra_migrator, digentra_backup",
    "GRANT CREATE ON DATABASE digentra_classroom TO digentra_owner",
    "GRANT CONNECT, CREATE ON DATABASE digentra_classroom TO digentra_role_drill WITH GRANT OPTION",
    "REVOKE ALL ON DATABASE digentra_classroom FROM PUBLIC",
    "REVOKE ALL ON DATABASE digentra_classroom FROM digentra_restore",
    "REVOKE ALL ON SCHEMA public FROM digentra_restore",
    "REVOKE CREATE ON SCHEMA public FROM PUBLIC",
    "REVOKE USAGE ON SCHEMA public FROM PUBLIC",
    "GRANT USAGE, CREATE ON SCHEMA public TO digentra_owner",
    "GRANT digentra_owner TO digentra_migrator",
    "REVOKE SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public FROM digentra_app",
    "REVOKE SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public FROM digentra_restore",
    "REVOKE USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public FROM digentra_app",
    "REVOKE USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public FROM digentra_restore",
    "REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM digentra_app",
    "REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM digentra_restore",
    "REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLES FROM digentra_app",
    "REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLES FROM digentra_restore",
    "enterprise_audit_log', ARRAY['SELECT', 'INSERT']::TEXT[]",
    "enterprise_schema_migrations', ARRAY['SELECT']::TEXT[]",
    "enterprise_sessions', ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE']::TEXT[]",
    "enterprise_policy_decisions', ARRAY['SELECT', 'INSERT', 'UPDATE']::TEXT[]",
    "enterprise_user_roles', ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE']::TEXT[]",
    "enterprise_api_idempotency_keys', ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE']::TEXT[]",
    "GRANT SELECT ON ALL TABLES IN SCHEMA public TO digentra_backup",
    "GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO digentra_backup",
    "ALTER TABLE public.%I FORCE ROW LEVEL SECURITY",
    "digentra_backup_full_logical_backup_select",
    "array_to_string(grant_row.privileges, ', ')"
  ];
  const missingSqlFragments = requiredSqlFragments.filter(
    (fragment) => !compactSql.includes(fragment)
  );
  const requiredRunnerFragments = [
    "loadDatabaseMigrationConfig",
    "DB_OWNER_ROLE",
    "SET ROLE",
    "RESET ROLE"
  ];
  const requiredConfigFragments = [
    "DATABASE_MIGRATION_URL",
    "DATABASE_BACKUP_URL",
    "DATABASE_RESTORE_ADMIN_URL",
    "DATABASE_ROLE_DRILL_URL",
    "DB_BACKUP_ROLE",
    "DB_MIGRATION_ROLE",
    "DB_OWNER_ROLE",
    "DB_RESTORE_ROLE",
    "DB_RUNTIME_ROLE",
    "postgresUrlUsername",
    "duplicateRoleAssignments",
    "validateDatabaseRoleIsolation",
    "loadDatabaseBackupConfig",
    "loadDatabaseMigrationConfig",
    "loadDatabaseRoleDrillConfig",
    "backup",
    "role_drill"
  ];
  const requiredVerifierFragments = [
    "loadDatabaseBackupConfig",
    "loadDatabaseMigrationConfig",
    "withBackupPostgresClient",
    "withMigrationPostgresClient",
    "runSchemaRestoreDrill"
  ];
  const missingRunnerFragments = requiredRunnerFragments.filter(
    (fragment) => !migrationRunnerSource.includes(fragment)
  );
  const missingConfigFragments = requiredConfigFragments.filter(
    (fragment) => !databaseConfigSource.includes(fragment)
  );
  const missingVerifierFragments = requiredVerifierFragments.filter(
    (fragment) => !databaseVerifierSource.includes(fragment)
  );

  if (
    missingSqlFragments.length ||
    missingRunnerFragments.length ||
    missingConfigFragments.length ||
    missingVerifierFragments.length
  ) {
    return failed("production-role-bootstrap-contract", {
      missingConfigFragments,
      missingRunnerFragments,
      missingVerifierFragments,
      missingSqlFragments,
      roleBootstrapSql: databaseOperationsRunbook.evidence.roleBootstrapSql
    });
  }

  return passed("production-role-bootstrap-contract", {
    backupRoleIsolationGuard: true,
    migrationRunnerUsesOwnerRole: true,
    migrationRoleIsolationGuard: true,
    readinessRestoreDrillUsesMigrationUrl: true,
    migrationUrlSupported: true,
    roleDrillIsolationGuard: true,
    runtimeRoleIsolationGuard: true,
    roleBootstrapSql: databaseOperationsRunbook.evidence.roleBootstrapSql,
    roles: [
      "digentra_app",
      "digentra_backup",
      "digentra_migrator",
      "digentra_owner",
      "digentra_role_drill",
      "digentra_restore"
    ]
  });
}

async function checkLogicalBackupContract(): Promise<ReadinessCheck> {
  const [backupScriptSource, backupSafetyTestSource, bootstrapSql, productionEnvSource, runbookSource] =
    await Promise.all([
      fs.readFile(logicalBackupScriptPath, "utf8"),
      fs.readFile(path.join(rootDir, "server", "db", "logicalBackupSafety.test.ts"), "utf8"),
      fs.readFile(productionRoleBootstrapPath, "utf8"),
      fs.readFile(productionEnvExamplePath, "utf8"),
      fs.readFile(enterprisePostgresFoundationPath, "utf8")
    ]);
  const scripts = await readPackageScripts();
  const compactSql = bootstrapSql.replace(/\s+/g, " ").trim();
  const backupScripts = {
    "db:backup": scripts["db:backup"] ?? "",
    "db:backup:encrypted": scripts["db:backup:encrypted"] ?? ""
  };
  const requiredScriptFragments = [
    "pg_dump",
    "--format=custom",
    "--enable-row-security",
    "DATABASE_BACKUP_URL",
    "DATABASE_BACKUP_ENCRYPTION_KEY",
    "DATABASE_BACKUP_DRIVER",
    "requireDedicatedBackupUrl",
    "aes-256-gcm",
    "sha256",
    "manifest",
    "restoreDrillCommand",
    "validateRecoveryPolicy",
    "requireExplicitEnv",
    "DATABASE_PITR_ENABLED",
    "DATABASE_WAL_ARCHIVE_ENABLED",
    "DATABASE_PITR_RPO_MINUTES",
    "DATABASE_PITR_RTO_MINUTES",
    "DATABASE_BACKUP_RETENTION_DAYS",
    "DATABASE_RESTORE_DRILL_CADENCE_DAYS",
    "assertLogicalBackupArtifactSafety",
    "managedBackupArtifactDirs",
    "restoreDrillBackupOutputDir",
    "Production or encrypted logical backups must write artifacts under managed database backup directories.",
    "redactLogicalBackupText",
    "logicalBackupEvidencePath",
    "logicalBackupDatabaseSummary",
    "postgresUrlPattern",
    "secretAssignmentPattern",
    "absolutePathPattern",
    ".map(redactLogicalBackupText)",
    "manifestPath: logicalBackupEvidencePath(manifestPath)"
  ];
  const requiredSqlFragments = [
    "CREATE ROLE digentra_backup",
    "ALTER ROLE digentra_backup LOGIN NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS",
    "GRANT CONNECT ON DATABASE digentra_classroom TO digentra_app, digentra_migrator, digentra_backup",
    "GRANT SELECT ON ALL TABLES IN SCHEMA public TO digentra_backup",
    "digentra_backup_full_logical_backup_select",
    "ALTER DEFAULT PRIVILEGES FOR ROLE digentra_owner IN SCHEMA public GRANT SELECT ON TABLES TO digentra_backup"
  ];
  const requiredEnvFragments = [
    "DATABASE_BACKUP_URL",
    "DATABASE_BACKUP_ENCRYPTION_KEY",
    "DATABASE_PITR_ENABLED",
    "DATABASE_WAL_ARCHIVE_ENABLED",
    "DATABASE_PITR_RPO_MINUTES",
    "DATABASE_PITR_RTO_MINUTES",
    "DATABASE_BACKUP_RETENTION_DAYS",
    "DATABASE_RESTORE_DRILL_CADENCE_DAYS",
    "DB_BACKUP_ROLE=\"digentra_backup\""
  ];
  const requiredRunbookFragments = [
    "npm run db:backup:encrypted",
    "DATABASE_BACKUP_URL",
    "DATABASE_BACKUP_ENCRYPTION_KEY",
    "DATABASE_PITR_ENABLED",
    "DATABASE_WAL_ARCHIVE_ENABLED",
    "DATABASE_BACKUP_RETENTION_DAYS",
    "digentra_backup"
  ];
  const requiredSafetyTestFragments = [
    "forbids plaintext and external artifact paths in production backup mode",
    "keeps encrypted backup artifacts under managed backup directories outside production",
    "redacts backup URLs, credentials, and absolute paths before manifest persistence",
    "DATABASE_BACKUP_URL=[redacted]",
    "keeps backup evidence paths workspace-relative or external-basename only",
    "redacts logical backup database summaries before manifest persistence",
    "assertLogicalBackupArtifactSafety",
    "logicalBackupDatabaseSummary"
  ];
  const missingBackupScripts = Object.entries(backupScripts)
    .filter(([, script]) => !script.trim())
    .map(([name]) => name);
  const missingEncryptedTerms = ["--require-encryption"].filter(
    (term) => !backupScripts["db:backup:encrypted"].includes(term)
  );
  const missingScriptFragments = requiredScriptFragments.filter(
    (fragment) => !backupScriptSource.includes(fragment)
  );
  const missingSqlFragments = requiredSqlFragments.filter(
    (fragment) => !compactSql.includes(fragment)
  );
  const missingEnvFragments = requiredEnvFragments.filter(
    (fragment) => !productionEnvSource.includes(fragment)
  );
  const missingRunbookFragments = requiredRunbookFragments.filter(
    (fragment) => !runbookSource.includes(fragment)
  );
  const missingSafetyTestFragments = requiredSafetyTestFragments.filter(
    (fragment) => !backupSafetyTestSource.includes(fragment)
  );

  if (
    missingBackupScripts.length ||
    missingEncryptedTerms.length ||
    missingScriptFragments.length ||
    missingSqlFragments.length ||
    missingEnvFragments.length ||
    missingRunbookFragments.length ||
    missingSafetyTestFragments.length
  ) {
    return failed("logical-backup-contract", {
      missingBackupScripts,
      missingEncryptedTerms,
      missingEnvFragments,
      missingRunbookFragments,
      missingSafetyTestFragments,
      missingScriptFragments,
      missingSqlFragments
    });
  }

  return passed("logical-backup-contract", {
    backupRole: databaseOperationsRunbook.evidence.backupRole,
    backupArtifactPathGuard: true,
    backupManifestRedacted: true,
    backupRetentionDays: databaseOperationsRunbook.backupRetentionDays,
    encryptedBackupRequired: true,
    logicalBackupCommand: databaseOperationsRunbook.evidence.logicalBackupCommand,
    logicalBackupScript: databaseOperationsRunbook.evidence.logicalBackupScript,
    manifestIncludesSha256: true,
    pgDumpFormat: "custom",
    pitrEnabledEnv: databaseOperationsRunbook.evidence.pitrEnabledEnv,
    rpoMinutes: databaseOperationsRunbook.rpoMinutes,
    rtoMinutes: databaseOperationsRunbook.rtoMinutes,
    walArchiveEnabledEnv: databaseOperationsRunbook.evidence.walArchiveEnabledEnv
  });
}

async function checkLogicalRestoreDrillContract(): Promise<ReadinessCheck> {
  const [
    restoreScriptSource,
    restoreSafetyTestSource,
    bootstrapSql,
    productionEnvSource,
    runbookSource,
    readinessSource
  ] = await Promise.all([
    fs.readFile(logicalRestoreDrillScriptPath, "utf8"),
    fs.readFile(path.join(rootDir, "server", "db", "logicalRestoreDrillSafety.test.ts"), "utf8"),
    fs.readFile(productionRoleBootstrapPath, "utf8"),
    fs.readFile(productionEnvExamplePath, "utf8"),
    fs.readFile(enterprisePostgresFoundationPath, "utf8"),
    fs.readFile(productionReadinessPath, "utf8")
  ]);
  const scripts = await readPackageScripts();
  const compactSql = bootstrapSql.replace(/\s+/g, " ").trim();
  const restoreScript = scripts["db:restore-drill"] ?? "";
  const requiredScriptFragments = [
    "pg_restore",
    "CREATE DATABASE",
    "DROP DATABASE",
    "DATABASE_RESTORE_ADMIN_URL",
    "DATABASE_RESTORE_URL",
    "DATABASE_RESTORE_DRIVER",
    "DATABASE_BACKUP_ENCRYPTION_KEY",
    "--require-encryption",
    "manifest-encrypted-dump",
    "temporaryPlaintextDeleted",
    "validateEncryptedBackupRecoveryPolicy",
    "pitrEnabled",
    "walArchiveEnabled",
    "retentionDays",
    "restoreDrillCadenceDays",
    "assertRestoreDrillSafety",
    "parseRestoreDrillSslConfig",
    "redactRestoreDrillText",
    "restoreDrillEvidencePath",
    "restoreDrillDatabaseSummary",
    "Remote PostgreSQL restore drill connections must enable DATABASE_SSL.",
    "Remote PostgreSQL restore drill connections cannot set DATABASE_SSL_REJECT_UNAUTHORIZED=false.",
    "Remote PostgreSQL restore drill connections require DATABASE_CA_CERT or DATABASE_SSL_CA_CERT.",
    "X509Certificate",
    "postgresUrlPattern",
    "secretAssignmentPattern",
    "absolutePathPattern",
    "digentra_restore_drill_[redacted]",
    ".map(redactRestoreDrillText)",
    "reportPath: restoreDrillEvidencePath(reportPath)",
    "--allow-plaintext-backup is not allowed in production restore drill mode.",
    "Production restore drills must use an existing encrypted backup manifest.",
    "--single-transaction",
    "--exit-on-error",
    "enterprise_schema_migrations",
    "pg_policies",
    "digentra_restore_drill_"
  ];
  const requiredSqlFragments = [
    "CREATE ROLE digentra_restore",
    "ALTER ROLE digentra_restore LOGIN NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS",
    "GRANT CONNECT ON DATABASE digentra_classroom TO digentra_app, digentra_migrator, digentra_backup"
  ];
  const requiredEnvFragments = [
    "DATABASE_RESTORE_ADMIN_URL",
    "DATABASE_RESTORE_URL",
    "DB_RESTORE_ROLE=\"digentra_restore\""
  ];
  const requiredRunbookFragments = [
    "npm run db:restore-drill",
    "DATABASE_RESTORE_ADMIN_URL",
    "DATABASE_RESTORE_URL",
    "digentra_restore",
    "disposable database"
  ];
  const requiredReadinessFragments = [
    "enterprise-db-logical-restore-drill",
    "db:restore-drill",
    "DATABASE_BACKUP_ENCRYPTION_KEY",
    databaseOperationsRunbook.evidence.encryptedRestoreDrillFlag
  ];
  const requiredSafetyTestFragments = [
    "forbids plaintext, local backup creation, and retained databases in production",
    "parseRestoreDrillArgs",
    "parseRestoreDrillSslConfig",
    "assertRestoreDrillSafety",
    "resolveRestoreDrillConnectionUrls",
    "requires verified TLS for remote production restore drill PostgreSQL connections",
    "Remote PostgreSQL restore drill connections must enable DATABASE_SSL",
    "DATABASE_SSL_REJECT_UNAUTHORIZED=false",
    "DATABASE_CA_CERT or DATABASE_SSL_CA_CERT",
    "--allow-plaintext-backup is not allowed in production restore drill mode.",
    "DATABASE_RESTORE_ADMIN_URL is required for production restore drills",
    "Production restore drills must use an existing encrypted backup manifest.",
    "--keep-database is not allowed in production restore drill mode.",
    "redacts restore drill URLs, credentials, and absolute paths before report persistence",
    "DATABASE_URL=[redacted]",
    "keeps restore drill evidence paths workspace-relative or external-basename only",
    "redacts restore drill database summaries before report persistence",
    "digentra_restore_drill_[redacted]"
  ];
  const missingRestoreScript = restoreScript.trim() ? [] : ["db:restore-drill"];
  const missingRestoreTerms = ["--create-backup"].filter((term) => !restoreScript.includes(term));
  const missingScriptFragments = requiredScriptFragments.filter(
    (fragment) => !restoreScriptSource.includes(fragment)
  );
  const missingSqlFragments = requiredSqlFragments.filter(
    (fragment) => !compactSql.includes(fragment)
  );
  const missingEnvFragments = requiredEnvFragments.filter(
    (fragment) => !productionEnvSource.includes(fragment)
  );
  const missingRunbookFragments = requiredRunbookFragments.filter(
    (fragment) => !runbookSource.includes(fragment)
  );
  const missingReadinessFragments = requiredReadinessFragments.filter(
    (fragment) => !readinessSource.includes(fragment)
  );
  const missingSafetyTestFragments = requiredSafetyTestFragments.filter(
    (fragment) => !restoreSafetyTestSource.includes(fragment)
  );

  if (
    missingRestoreScript.length ||
    missingRestoreTerms.length ||
    missingScriptFragments.length ||
    missingSqlFragments.length ||
    missingEnvFragments.length ||
    missingRunbookFragments.length ||
    missingReadinessFragments.length ||
    missingSafetyTestFragments.length
  ) {
    return failed("logical-restore-drill-contract", {
      missingEnvFragments,
      missingReadinessFragments,
      missingRestoreScript,
      missingRestoreTerms,
      missingRunbookFragments,
      missingSafetyTestFragments,
      missingScriptFragments,
      missingSqlFragments
    });
  }

  return passed("logical-restore-drill-contract", {
    disposableDatabaseRequired: true,
    encryptedRestoreDrillFlag: databaseOperationsRunbook.evidence.encryptedRestoreDrillFlag,
    logicalRestoreDrillCommand: databaseOperationsRunbook.evidence.logicalRestoreDrillCommand,
    logicalRestoreDrillScript: databaseOperationsRunbook.evidence.logicalRestoreDrillScript,
    pgRestoreSingleTransaction: true,
    plaintextBackupForbiddenInProduction: true,
    restoreReportRedacted: true,
    restoreAdminUrlRequired: true,
    restoreRoleCreatedbForbidden: true,
    restoreRole: databaseOperationsRunbook.evidence.restoreRole
  });
}

async function checkDatabaseOperationsEvidenceContract(): Promise<ReadinessCheck> {
  const [
    archiveScriptSource,
    enterpriseEvidenceTenantSource,
    operationalRecordsSource,
    runbookSource,
    readinessSource
  ] = await Promise.all([
    fs.readFile(databaseOperationsEvidenceScriptPath, "utf8"),
    fs.readFile(enterpriseEvidenceTenantPath, "utf8"),
    fs.readFile(operationalRecordsPath, "utf8"),
    fs.readFile(enterprisePostgresFoundationPath, "utf8"),
    fs.readFile(productionReadinessPath, "utf8")
  ]);
  const scripts = await readPackageScripts();
  const archiveScript = scripts["db:archive-ops-evidence"] ?? "";
  const requiredArchiveFragments = [
    "buildBackupEvidencePayload",
    "buildRestoreDrillEvidencePayload",
    "assertPairedFreshOperationsEvidence",
    "assertFreshEvidence",
    "DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES",
    "--max-age-minutes",
    "manifest-encrypted-dump",
    "temporaryPlaintextDeleted",
    "redactDatabaseOperationsEvidenceText",
    "Database operations evidence summarized without raw stdout, connection strings, credentials, or local absolute paths.",
    "continuity_backup",
    "restore_drill",
    "upsertEnterpriseOperationalRecordsToPostgres",
    "resolveEnterpriseEvidenceTenantExternalKey",
    "parseDatabaseOperationsEvidenceArchiveArgs",
    "allowDefaultTenant: options.dryRun",
    "before archiving database operations evidence to PostgreSQL",
    "database-operations-evidence-archive-report.json"
  ];
  const requiredTenantAuthorityFragments = [
    "resolveEnterpriseEvidenceTenantExternalKey",
    "ENTERPRISE_EVIDENCE_TENANT_ID",
    "ENTERPRISE_RUNTIME_TENANT_ID",
    "EXPO_PUBLIC_ENTERPRISE_TENANT_ID cannot select database operations tenants",
    "tenantExternalKeyPattern"
  ];
  const requiredOperationalFragments = [
    "upsertEnterpriseOperationalRecordToPostgres",
    "upsertEnterpriseOperationalRecordsToPostgres",
    "set_config('app.tenant_id'",
    "upsertOperationalRecord"
  ];
  const requiredRunbookFragments = [
    "npm run db:archive-ops-evidence",
    "DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES",
    "ENTERPRISE_EVIDENCE_TENANT_ID",
    "latest backup/restore drill manifests",
    "enterprise_operational_records",
    "continuityBackups",
    "restoreDrills"
  ];
  const requiredReadinessFragments = [
    "enterprise-db-operations-evidence-archive",
    "db:archive-ops-evidence"
  ];
  const missingArchiveScript = archiveScript.trim() ? [] : ["db:archive-ops-evidence"];
  const missingArchiveTerms = ["tsx", "archiveDatabaseOperationsEvidence.ts"].filter(
    (term) => !archiveScript.includes(term)
  );
  const missingArchiveFragments = requiredArchiveFragments.filter(
    (fragment) => !archiveScriptSource.includes(fragment)
  );
  const missingTenantAuthorityFragments = requiredTenantAuthorityFragments.filter(
    (fragment) => !enterpriseEvidenceTenantSource.includes(fragment)
  );
  const forbiddenArchiveFragments = ["process.env.EXPO_PUBLIC_ENTERPRISE_TENANT_ID"].filter(
    (fragment) => archiveScriptSource.includes(fragment)
  );
  const missingOperationalFragments = requiredOperationalFragments.filter(
    (fragment) => !operationalRecordsSource.includes(fragment)
  );
  const missingRunbookFragments = requiredRunbookFragments.filter(
    (fragment) => !runbookSource.includes(fragment)
  );
  const missingReadinessFragments = requiredReadinessFragments.filter(
    (fragment) => !readinessSource.includes(fragment)
  );

  if (
    missingArchiveScript.length ||
    missingArchiveTerms.length ||
    missingArchiveFragments.length ||
    missingTenantAuthorityFragments.length ||
    forbiddenArchiveFragments.length ||
    missingOperationalFragments.length ||
    missingRunbookFragments.length ||
    missingReadinessFragments.length
  ) {
    return failed("database-operations-evidence-contract", {
      missingArchiveFragments,
      missingArchiveScript,
      missingArchiveTerms,
      forbiddenArchiveFragments,
      missingOperationalFragments,
      missingReadinessFragments,
      missingRunbookFragments,
      missingTenantAuthorityFragments
    });
  }

  return passed("database-operations-evidence-contract", {
    archiveCommand: databaseOperationsRunbook.evidence.databaseOperationsEvidenceCommand,
    archiveScript: databaseOperationsRunbook.evidence.databaseOperationsEvidenceScript,
    evidenceFreshnessEnv: "DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES",
    tenantAuthorityEnv: "ENTERPRISE_EVIDENCE_TENANT_ID",
    encryptedRestoreRequired: true,
    pairedBackupManifestRequired: true,
    recordTypes: ["continuity_backup", "restore_drill"],
    readModelFields: ["continuityBackups", "restoreDrills"]
  });
}

async function checkAiOperationsEvidenceContract(
  migrations: MigrationFile[]
): Promise<ReadinessCheck> {
  const scripts = await readPackageScripts();
  const combinedMigrationSql = migrations.map((migration) => migration.upSql).join("\n");
  const [
    archiveScriptSource,
    enterpriseEvidenceTenantSource,
    postgresFoundationSource,
    productionReadinessSource,
    observabilitySource
  ] = await Promise.all([
    fs.readFile(aiOperationsEvidenceScriptPath, "utf8"),
    fs.readFile(enterpriseEvidenceTenantPath, "utf8"),
    fs.readFile(enterprisePostgresFoundationPath, "utf8"),
    fs.readFile(productionReadinessPath, "utf8"),
    fs.readFile(path.join(rootDir, "docs", "enterprise-observability.md"), "utf8")
  ]);
  const archiveScript = scripts["db:archive-ai-ops-evidence"] ?? "";
  const requiredMigrationFragments = [
    "enterprise_operational_records_record_type_check",
    "ai_evaluation_regression_evidence",
    "ai_provider_failover_evidence",
    "ai_provider_observability_evidence",
    "CREATE INDEX CONCURRENTLY IF NOT EXISTS enterprise_operational_records_ai_evidence_idx"
  ];
  const requiredScriptFragments = [
    "buildAiOperationsEvidenceArchive",
    "buildAiOperationalEvidencePayload",
    "upsertEnterpriseOperationalRecordsToPostgres",
    "without raw stdout or local absolute paths",
    "resolveEnterpriseEvidenceTenantExternalKey",
    "parseAiOperationsEvidenceArchiveArgs",
    "allowDefaultTenant: options.dryRun",
    "before archiving AI operations evidence to PostgreSQL",
    "ai-operations-evidence-archive-report.json"
  ];
  const requiredTenantAuthorityFragments = [
    "resolveEnterpriseEvidenceTenantExternalKey",
    "ENTERPRISE_EVIDENCE_TENANT_ID",
    "ENTERPRISE_RUNTIME_TENANT_ID",
    "EXPO_PUBLIC_ENTERPRISE_TENANT_ID cannot select database operations tenants",
    "tenantExternalKeyPattern"
  ];
  const requiredDocFragments = [
    "AI operations evidence archival",
    "npm run db:archive-ai-ops-evidence",
    "ENTERPRISE_EVIDENCE_TENANT_ID",
    "ai_evaluation_regression_evidence",
    "ai_provider_failover_evidence",
    "ai_provider_observability_evidence"
  ];
  const requiredReadinessFragments = [
    "verify:enterprise-ai-ops-evidence-archive",
    "enterprise-ai-ops-evidence-archive",
    "enterprise-ai-ops-evidence-archive-postgres",
    "db:archive-ai-ops-evidence"
  ];
  const missingArchiveScript = archiveScript.trim() ? [] : ["db:archive-ai-ops-evidence"];
  const missingArchiveTerms = ["tsx", "archiveAiOperationsEvidence.ts"].filter(
    (term) => !archiveScript.includes(term)
  );
  const missingMigrationFragments = requiredMigrationFragments.filter(
    (fragment) => !combinedMigrationSql.includes(fragment)
  );
  const missingScriptFragments = requiredScriptFragments.filter(
    (fragment) => !archiveScriptSource.includes(fragment)
  );
  const missingTenantAuthorityFragments = requiredTenantAuthorityFragments.filter(
    (fragment) => !enterpriseEvidenceTenantSource.includes(fragment)
  );
  const forbiddenArchiveFragments = ["process.env.EXPO_PUBLIC_ENTERPRISE_TENANT_ID"].filter(
    (fragment) => archiveScriptSource.includes(fragment)
  );
  const missingDocFragments = requiredDocFragments.filter(
    (fragment) =>
      !postgresFoundationSource.includes(fragment) && !observabilitySource.includes(fragment)
  );
  const missingReadinessFragments = requiredReadinessFragments.filter(
    (fragment) => !productionReadinessSource.includes(fragment)
  );

  if (
    missingArchiveScript.length ||
    missingArchiveTerms.length ||
    missingMigrationFragments.length ||
    missingScriptFragments.length ||
    missingTenantAuthorityFragments.length ||
    forbiddenArchiveFragments.length ||
    missingDocFragments.length ||
    missingReadinessFragments.length
  ) {
    return failed("ai-operations-evidence-contract", {
      missingArchiveScript,
      missingArchiveTerms,
      forbiddenArchiveFragments,
      missingDocFragments,
      missingMigrationFragments,
      missingReadinessFragments,
      missingScriptFragments,
      missingTenantAuthorityFragments
    });
  }

  return passed("ai-operations-evidence-contract", {
    archiveCommand: databaseOperationsRunbook.evidence.aiOperationsEvidenceCommand,
    archiveScript: databaseOperationsRunbook.evidence.aiOperationsEvidenceScript,
    tenantAuthorityEnv: "ENTERPRISE_EVIDENCE_TENANT_ID",
    index: "enterprise_operational_records_ai_evidence_idx",
    recordTypes: [
      "ai_evaluation_regression_evidence",
      "ai_provider_failover_evidence",
      "ai_provider_observability_evidence"
    ],
    sourceReports: [
      "work/enterprise-ai-eval-failover-report.json",
      "work/enterprise-ai-provider-observability-report.json"
    ]
  });
}

async function checkDataGovernanceLifecycleContract(
  migrations: MigrationFile[]
): Promise<ReadinessCheck> {
  const [
    dataExportWorkflowSource,
    dataSubjectRequestWorkflowSource,
    operationalRecordsSource,
    retentionWorkflowSource
  ] = await Promise.all([
    fs.readFile(dataExportWorkflowPath, "utf8"),
    fs.readFile(dataSubjectRequestWorkflowPath, "utf8"),
    fs.readFile(operationalRecordsPath, "utf8"),
    fs.readFile(dataRetentionWorkflowPath, "utf8")
  ]);
  const evaluation = evaluateDataGovernanceLifecycleStaticContract({
    dataExportWorkflowSource,
    dataSubjectRequestWorkflowSource,
    migrationSql: migrations.map((migration) => migration.upSql).join("\n"),
    operationalCollectionDefinitions: OPERATIONAL_COLLECTION_DEFINITIONS,
    operationalRecordsSource,
    retentionWorkflowSource
  });

  if (evaluation.failures.length) {
    return failed("data-governance-lifecycle-contract", {
      ...evaluation,
      requiredRecordTypes: DATA_GOVERNANCE_OPERATIONAL_RECORD_CONTRACTS.map(
        (contract) => contract.recordType
      )
    });
  }

  return passed("data-governance-lifecycle-contract", {
    payloadJsonbMirror: true,
    requiredRecordTypes: DATA_GOVERNANCE_OPERATIONAL_RECORD_CONTRACTS.map(
      (contract) => contract.recordType
    ),
    retentionLegalHoldSemantics: true,
    workflowAuditSemantics: true
  });
}

async function checkOperationalRecordPayloadIntegrityContract(
  migrations: MigrationFile[]
): Promise<ReadinessCheck> {
  const migrationNames = migrations.map((migration) => migration.name);
  const combinedMigrationSql = migrations.map((migration) => migration.upSql).join("\n");
  const [
    operationalRecordsSource,
    payloadBackfillScriptSource,
    postgresFoundationSource,
    deploymentRunbookSource
  ] = await Promise.all([
      fs.readFile(operationalRecordsPath, "utf8"),
      fs.readFile(
        path.join(rootDir, "scripts", "db", "backfillOperationalRecordPayloadDigests.ts"),
        "utf8"
      ),
      fs.readFile(enterprisePostgresFoundationPath, "utf8"),
      fs.readFile(path.join(rootDir, "docs", "enterprise-deployment.md"), "utf8")
    ]);
  const requiredMigrationNames = [
    "022_operational_record_payload_digest.sql",
    "023_operational_record_payload_digest_index.sql",
    "025_validate_operational_record_payload_digest.sql",
    "026_enforce_operational_record_payload_digest_not_null.sql",
    "094_operational_record_json_secret_boundary.sql"
  ];
  const requiredMigrationFragments = [
    "ADD COLUMN IF NOT EXISTS payload_sha256 TEXT",
    "payload_integrity_version TEXT NOT NULL DEFAULT 'canonical-json-sha256-v1'",
    "enterprise_operational_records_payload_sha256_check",
    "enterprise_operational_records_payload_integrity_version_check",
    "enterprise_operational_records_payload_sha256_not_null",
    "NOT VALID",
    "VALIDATE CONSTRAINT enterprise_operational_records_payload_sha256_check",
    "VALIDATE CONSTRAINT enterprise_operational_records_payload_integrity_version_check",
    "VALIDATE CONSTRAINT enterprise_operational_records_payload_sha256_not_null",
    "ALTER COLUMN payload_sha256 SET NOT NULL",
    "CREATE INDEX CONCURRENTLY IF NOT EXISTS enterprise_operational_records_payload_sha256_idx",
    "enterprise_operational_records_payload_secret_boundary_check",
    "digentra_jsonb_has_sensitive_key(payload)",
    "VALIDATE CONSTRAINT enterprise_operational_records_payload_secret_boundary_check"
  ];
  const requiredSourceFragments = [
    "operationalRecordPayloadDigest",
    "canonicalOperationalRecordPayload",
    "assertOperationalRecordPayloadDigest",
    "Missing operational record payload digest",
    "payload_sha256",
    "payload_integrity_version",
    "canonical-json-sha256-v1",
    "enterpriseJsonForPostgres"
  ];
  const requiredBackfillScriptFragments = [
    "backfillOperationalRecordPayloadDigests",
    "payload_sha256 IS NULL",
    "payload_sha256 IS DISTINCT FROM $2",
    "digestMismatchBefore",
    "DATABASE_BACKUP_URL",
    "set_config('app.tenant_id'",
    "operationalRecordPayloadDigest",
    "operationalRecordPayloadIntegrityVersion",
    "--apply"
  ];
  const requiredDocFragments = [
    "operational record payload digest",
    "db:backfill-operational-record-payload-digests",
    "payload_sha256",
    "canonical-json-sha256-v1",
    "enterprise_operational_records_payload_sha256_idx",
    "enterprise_operational_records_payload_secret_boundary_check",
    "026_enforce_operational_record_payload_digest_not_null.sql",
    "094_operational_record_json_secret_boundary.sql",
    "operational-record-payload-digest-coverage-postgres",
    "operational-record-payload-not-null-postgres",
    "operational-record-payload-constraints-postgres"
  ];
  const missingMigrationNames = requiredMigrationNames.filter(
    (name) => !migrationNames.includes(name)
  );
  const missingMigrationFragments = requiredMigrationFragments.filter(
    (fragment) => !combinedMigrationSql.includes(fragment)
  );
  const missingSourceFragments = requiredSourceFragments.filter(
    (fragment) => !operationalRecordsSource.includes(fragment)
  );
  const missingBackfillScriptFragments = requiredBackfillScriptFragments.filter(
    (fragment) => !payloadBackfillScriptSource.includes(fragment)
  );
  const missingDocFragments = requiredDocFragments.filter(
    (fragment) =>
      !postgresFoundationSource.includes(fragment) && !deploymentRunbookSource.includes(fragment)
  );

  if (
    missingMigrationNames.length ||
    missingMigrationFragments.length ||
    missingBackfillScriptFragments.length ||
    missingSourceFragments.length ||
    missingDocFragments.length
  ) {
    return failed("operational-record-payload-integrity-contract", {
      missingBackfillScriptFragments,
      missingDocFragments,
      missingMigrationFragments,
      missingMigrationNames,
      missingSourceFragments
    });
  }

  return passed("operational-record-payload-integrity-contract", {
    backfillCommand: databaseOperationsRunbook.evidence.operationalRecordPayloadBackfillCommand,
    backfillScript: databaseOperationsRunbook.evidence.operationalRecordPayloadBackfillScript,
    constraintValidationMigration: "025_validate_operational_record_payload_digest.sql",
    digestColumn: "payload_sha256",
    failClosedOnMissingDigest: true,
    forensicIndex: "enterprise_operational_records_payload_sha256_idx",
    integrityVersion: operationalRecordPayloadIntegrityVersion,
    notNullMigration: "026_enforce_operational_record_payload_digest_not_null.sql",
    noMissingDigestLiveGate: "operational-record-payload-digest-coverage-postgres",
    notNullLiveGate: "operational-record-payload-not-null-postgres",
    secretBoundaryConstraint: "enterprise_operational_records_payload_secret_boundary_check",
    secretBoundaryMigration: "094_operational_record_json_secret_boundary.sql",
    rollbackOnlyLiveGate: "operational-record-payload-digest-postgres",
    validatedConstraintLiveGate: "operational-record-payload-constraints-postgres"
  });
}

async function checkOperationalRecordLifecycleIntegrityContract(
  migrations: MigrationFile[]
): Promise<ReadinessCheck> {
  const migrationNames = migrations.map((migration) => migration.name);
  const combinedMigrationSql = migrations.map((migration) => migration.upSql).join("\n");
  const [operationalRecordsSource, postgresFoundationSource, deploymentRunbookSource] =
    await Promise.all([
      fs.readFile(operationalRecordsPath, "utf8"),
      fs.readFile(enterprisePostgresFoundationPath, "utf8"),
      fs.readFile(deploymentDocPath, "utf8")
    ]);
  const requiredMigrationNames = [
    "005_operational_records.sql",
    "052_validate_operational_record_lifecycle_integrity.sql",
    "094_operational_record_json_secret_boundary.sql"
  ];
  const requiredMigrationFragments = [
    "enterprise_operational_records_identity_payload_shape_check",
    "btrim(external_key) <> ''",
    "jsonb_typeof(payload) = 'object'",
    "status ~ '^[a-z][a-z0-9_]{0,63}$'",
    "severity ~ '^[a-z][a-z0-9_]{0,63}$'",
    "enterprise_operational_records_lifecycle_timestamp_check",
    "order_index >= 0",
    "updated_at >= created_at",
    "deleted_at >= created_at",
    "completed_at >= started_at",
    "completed_at >= occurred_at",
    "VALIDATE CONSTRAINT enterprise_operational_records_identity_payload_shape_check",
    "VALIDATE CONSTRAINT enterprise_operational_records_lifecycle_timestamp_check",
    "enterprise_operational_records_payload_secret_boundary_check",
    "digentra_jsonb_has_sensitive_key(payload)",
    "VALIDATE CONSTRAINT enterprise_operational_records_payload_secret_boundary_check"
  ];
  const requiredSourceFragments = [
    "const payload = normalizeJsonPayload(input.payload)",
    "enterpriseJsonForPostgres",
    "statusForRecord(payload)",
    "severityForRecord(payload)",
    "titleForRecord(payload, input.externalKey)",
    "dueAtForRecord(payload)",
    "startedAtForRecord(payload)",
    "completedAtForRecord(payload)",
    "occurredAtForRecord(payload)",
    "payload_sha256",
    "payload_integrity_version"
  ];
  const requiredDocFragments = [
    "enterprise_operational_records_identity_payload_shape_check",
    "enterprise_operational_records_lifecycle_timestamp_check",
    "enterprise_operational_records_payload_secret_boundary_check",
    "operational-record-lifecycle-integrity-postgres",
    "052_validate_operational_record_lifecycle_integrity.sql",
    "094_operational_record_json_secret_boundary.sql"
  ];
  const missingMigrationNames = requiredMigrationNames.filter(
    (name) => !migrationNames.includes(name)
  );
  const missingMigrationFragments = requiredMigrationFragments.filter(
    (fragment) => !combinedMigrationSql.includes(fragment)
  );
  const missingSourceFragments = requiredSourceFragments.filter(
    (fragment) => !operationalRecordsSource.includes(fragment)
  );
  const missingDocFragments = requiredDocFragments.filter(
    (fragment) =>
      !postgresFoundationSource.includes(fragment) && !deploymentRunbookSource.includes(fragment)
  );

  if (
    missingMigrationNames.length ||
    missingMigrationFragments.length ||
    missingSourceFragments.length ||
    missingDocFragments.length
  ) {
    return failed("operational-record-lifecycle-integrity-contract", {
      missingDocFragments,
      missingMigrationFragments,
      missingMigrationNames,
      missingSourceFragments
    });
  }

  return passed("operational-record-lifecycle-integrity-contract", {
    constraints: [
      "enterprise_operational_records_identity_payload_shape_check",
      "enterprise_operational_records_lifecycle_timestamp_check",
      "enterprise_operational_records_payload_secret_boundary_check"
    ],
    liveGate: "operational-record-lifecycle-integrity-postgres",
    migration: "052_validate_operational_record_lifecycle_integrity.sql",
    table: "enterprise_operational_records"
  });
}

async function checkAuditLogAppendOnlyContract(
  migrations: MigrationFile[]
): Promise<ReadinessCheck> {
  const migrationNames = migrations.map((migration) => migration.name);
  const combinedMigrationSql = migrations.map((migration) => migration.upSql).join("\n");
  const [
    postgresFoundationSource,
    deploymentRunbookSource,
    securityBaselineSource,
    identityWritesSource,
    importStateSource
  ] =
    await Promise.all([
      fs.readFile(enterprisePostgresFoundationPath, "utf8"),
      fs.readFile(deploymentDocPath, "utf8"),
      fs.readFile(path.join(rootDir, "docs", "enterprise-security-baseline.md"), "utf8"),
      fs.readFile(path.join(rootDir, "server", "enterprise", "enterprisePostgresIdentityWrites.ts"), "utf8"),
      fs.readFile(path.join(rootDir, "server", "db", "importEnterpriseState.ts"), "utf8")
    ]);
  const requiredMigrationNames = [
    "024_audit_log_append_only.sql",
    "085_enterprise_audit_log_external_key_authority.sql",
    "086_tenant_only_audit_log_rls.sql"
  ];
  const requiredMigrationFragments = [
    "digentra_prevent_audit_log_mutation",
    "enterprise_audit_log_append_only",
    "enterprise_audit_log_external_key_present_check",
    "enterprise_audit_log_external_key_unique",
    "DROP POLICY IF EXISTS enterprise_audit_log_tenant_isolation ON enterprise_audit_log",
    "USING (tenant_id = digentra_current_tenant_id())",
    "WITH CHECK (tenant_id = digentra_current_tenant_id())",
    "BEFORE UPDATE OR DELETE ON enterprise_audit_log",
    "to_jsonb(NEW) IS DISTINCT FROM to_jsonb(OLD)",
    "enterprise_audit_log is append-only"
  ];
  const requiredDocFragments = [
    "append-only audit log",
    "enterprise_audit_log_append_only",
    "085_enterprise_audit_log_external_key_authority.sql",
    "086_tenant_only_audit_log_rls.sql",
    "enterprise_audit_log_external_key_present_check",
    "audit-log-append-only-postgres"
  ];
  const requiredSourceFragments = [
    {
      fragment: "syncAuditLog append-only conflict handling",
      present:
        identityWritesSource.includes("async function syncAuditLog") &&
        identityWritesSource.includes("id, tenant_id, external_key, actor_user_id") &&
        identityWritesSource.includes("auditUuid(entry.id),\n        tenantId,\n        entry.id") &&
        identityWritesSource.includes("ON CONFLICT (id) DO NOTHING")
    },
    {
      fragment: "importAuditLog append-only conflict handling",
      present:
        importStateSource.includes("async function importAuditLog") &&
        importStateSource.includes("id, tenant_id, external_key, actor_user_id") &&
        importStateSource.includes("auditUuid(entry.id),\n        tenantId,\n        entry.id") &&
        importStateSource.includes("ON CONFLICT (id) DO NOTHING")
    }
  ];
  const missingMigrationNames = requiredMigrationNames.filter(
    (name) => !migrationNames.includes(name)
  );
  const missingMigrationFragments = requiredMigrationFragments.filter(
    (fragment) => !combinedMigrationSql.includes(fragment)
  );
  const missingDocFragments = requiredDocFragments.filter(
    (fragment) =>
      !postgresFoundationSource.includes(fragment) &&
      !deploymentRunbookSource.includes(fragment) &&
      !securityBaselineSource.includes(fragment)
  );
  const missingSourceFragments = requiredSourceFragments
    .filter((fragment) => !fragment.present)
    .map((fragment) => fragment.fragment);

  if (
    missingMigrationNames.length ||
    missingMigrationFragments.length ||
    missingDocFragments.length ||
    missingSourceFragments.length
  ) {
    return failed("audit-log-append-only-contract", {
      missingDocFragments,
      missingMigrationFragments,
      missingMigrationNames,
      missingSourceFragments
    });
  }

  return passed("audit-log-append-only-contract", {
    rollbackOnlyLiveGate: "audit-log-append-only-postgres",
    sourceConflictPolicy: "insert-only-do-nothing",
    structuredExternalKey: "enterprise_audit_log.external_key",
    table: "enterprise_audit_log",
    tenantOnlyRlsPolicy: "086_tenant_only_audit_log_rls.sql",
    trigger: "enterprise_audit_log_append_only"
  });
}

async function checkCoreFoundationIntegrityContract(
  migrations: MigrationFile[]
): Promise<ReadinessCheck> {
  const migrationNames = migrations.map((migration) => migration.name);
  const combinedMigrationSql = migrations.map((migration) => migration.upSql).join("\n");
  const [deploymentDocSource, postgresFoundationSource] = await Promise.all([
    fs.readFile(deploymentDocPath, "utf8"),
    fs.readFile(enterprisePostgresFoundationPath, "utf8")
  ]);
  const requiredMigrationNames = [
    "001_enterprise_foundation.sql",
    "024_audit_log_append_only.sql",
    "043_validate_core_foundation_integrity.sql"
  ];
  const requiredMigrationFragments = [
    "enterprise_tenants_foundation_identity_check",
    "jsonb_typeof(settings) = 'object'",
    "enterprise_organization_units_foundation_identity_check",
    "parent_id <> id",
    "enterprise_users_foundation_identity_check",
    "email::TEXT ~*",
    "status <> 'deprovisioned'",
    "enterprise_audit_log_foundation_evidence_check",
    "hash ~ '^[a-f0-9]{64}$'",
    "enterprise_ai_providers_foundation_registry_check",
    "provider_key = lower(provider_key)",
    "VALIDATE CONSTRAINT enterprise_ai_providers_foundation_registry_check"
  ];
  const requiredDocFragments = [
    "enterprise_tenants_foundation_identity_check",
    "enterprise_users_foundation_identity_check",
    "enterprise_audit_log_foundation_evidence_check",
    "enterprise_ai_providers_foundation_registry_check",
    "core-foundation-integrity-postgres"
  ];
  const missingMigrationNames = requiredMigrationNames.filter(
    (name) => !migrationNames.includes(name)
  );
  const missingMigrationFragments = requiredMigrationFragments.filter(
    (fragment) => !combinedMigrationSql.includes(fragment)
  );
  const missingDocFragments = requiredDocFragments.filter(
    (fragment) =>
      !deploymentDocSource.includes(fragment) && !postgresFoundationSource.includes(fragment)
  );

  if (
    missingMigrationNames.length ||
    missingMigrationFragments.length ||
    missingDocFragments.length
  ) {
    return failed("core-foundation-integrity-contract", {
      missingDocFragments,
      missingMigrationFragments,
      missingMigrationNames
    });
  }

  return passed("core-foundation-integrity-contract", {
    constraints: [
      "enterprise_tenants_foundation_identity_check",
      "enterprise_organization_units_foundation_identity_check",
      "enterprise_users_foundation_identity_check",
      "enterprise_audit_log_foundation_evidence_check",
      "enterprise_ai_providers_foundation_registry_check"
    ],
    liveGate: "core-foundation-integrity-postgres",
    migration: "043_validate_core_foundation_integrity.sql",
    tables: [
      "enterprise_tenants",
      "enterprise_organization_units",
      "enterprise_users",
      "enterprise_audit_log",
      "enterprise_ai_providers"
    ]
  });
}

async function checkTenantRelationshipIntegrityContract(
  migrations: MigrationFile[]
): Promise<ReadinessCheck> {
  const migrationNames = migrations.map((migration) => migration.name);
  const combinedMigrationSql = migrations.map((migration) => migration.upSql).join("\n");
  const [deploymentDocSource, postgresFoundationSource] = await Promise.all([
    fs.readFile(deploymentDocPath, "utf8"),
    fs.readFile(enterprisePostgresFoundationPath, "utf8")
  ]);
  const requiredMigrationNames = [
    "021_force_tenant_rls.sql",
    "044_tenant_relationship_org_unit_reference_index.sql",
    "045_tenant_relationship_user_reference_index.sql",
    "046_tenant_relationship_resource_template_reference_index.sql",
    "047_tenant_relationship_resource_reference_index.sql",
    "048_tenant_relationship_assignment_reference_index.sql",
    "049_tenant_relationship_ai_generation_job_reference_index.sql",
    "050_tenant_relationship_ai_provider_credential_reference_index.sql",
    "051_enforce_tenant_relationship_integrity.sql"
  ];
  const requiredMigrationFragments = [
    "-- migrate:no-transaction",
    "CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS enterprise_users_tenant_id_id_uidx",
    "CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS enterprise_assignments_tenant_id_id_uidx",
    "enterprise_users_organization_unit_tenant_fk",
    "FOREIGN KEY (tenant_id, organization_unit_id)",
    "enterprise_assignments_resource_tenant_fk",
    "FOREIGN KEY (tenant_id, resource_id)",
    "enterprise_student_submissions_assignment_tenant_fk",
    "enterprise_sessions_user_tenant_fk",
    "enterprise_ai_provider_credentials_rotated_from_tenant_fk",
    "VALIDATE CONSTRAINT enterprise_ai_provider_credentials_rotated_from_tenant_fk"
  ];
  const requiredDocFragments = [
    "051_enforce_tenant_relationship_integrity.sql",
    "tenant-relationship-integrity-postgres",
    "enterprise_assignments_resource_tenant_fk",
    "enterprise_student_submissions_assignment_tenant_fk"
  ];
  const missingMigrationNames = requiredMigrationNames.filter(
    (name) => !migrationNames.includes(name)
  );
  const missingMigrationFragments = requiredMigrationFragments.filter(
    (fragment) => !combinedMigrationSql.includes(fragment)
  );
  const missingDocFragments = requiredDocFragments.filter(
    (fragment) =>
      !deploymentDocSource.includes(fragment) && !postgresFoundationSource.includes(fragment)
  );

  if (
    missingMigrationNames.length ||
    missingMigrationFragments.length ||
    missingDocFragments.length
  ) {
    return failed("tenant-relationship-integrity-contract", {
      missingDocFragments,
      missingMigrationFragments,
      missingMigrationNames
    });
  }

    return passed("tenant-relationship-integrity-contract", {
    compositeForeignKeys: tenantRelationshipIntegrityConstraintNames.length,
    liveGate: "tenant-relationship-integrity-postgres",
    migration: "051_enforce_tenant_relationship_integrity.sql",
    tenantReferenceIndexes: tenantRelationshipIntegrityUniqueIndexNames.length
  });
}

function checkCriticalTenantQueryPerformanceContract(
  migrations: MigrationFile[]
): ReadinessCheck {
  const evaluation = evaluateCriticalTenantQueryIndexContract({
    migrations: migrations.map((migration) => ({
      name: migration.name,
      upSql: migration.upSql
    }))
  });

  if (evaluation.failures.length) {
    return failed("critical-tenant-query-performance-contract", {
      ...evaluation,
      requiredIndexes: CRITICAL_TENANT_QUERY_INDEX_CONTRACTS.map((contract) => ({
        indexName: contract.indexName,
        migrationName: contract.migrationName,
        tableName: contract.tableName
      }))
    });
  }

  return passed("critical-tenant-query-performance-contract", {
    criticalQueries: CRITICAL_TENANT_QUERY_PLAN_BUDGETS.map((budget) => budget.name),
    indexCount: CRITICAL_TENANT_QUERY_INDEX_CONTRACTS.length,
    indexes: CRITICAL_TENANT_QUERY_INDEX_CONTRACTS.map((contract) => contract.indexName),
    plannerSetting:
      "SET LOCAL enable_seqscan = off; SET LOCAL enable_bitmapscan = off; SET LOCAL enable_sort = off; SET LOCAL enable_incremental_sort = off",
    rollbackOnlyLiveGate: "critical-tenant-query-performance-postgres"
  });
}

function checkTenantRelationshipForeignKeyIndexCoverageContract(
  migrations: MigrationFile[]
): ReadinessCheck {
  const evaluation = evaluateForeignKeyIndexMigrationContract({
    migrations: migrations.map((migration) => ({
      downSql: migration.downSql ?? "",
      name: migration.name,
      noTransaction: migration.noTransaction,
      upSql: migration.upSql
    }))
  });

  if (evaluation.failures.length) {
    return failed("tenant-relationship-fk-index-coverage-contract", {
      ...evaluation,
      requiredIndexes: ENTERPRISE_TENANT_RELATIONSHIP_FOREIGN_KEY_INDEX_MIGRATION_CONTRACTS.map(
        (contract) => ({
          constraintName: contract.constraintName,
          indexName: contract.indexName,
          migrationName: contract.migrationName,
          tableName: contract.tableName
        })
      )
    });
  }

  return passed("tenant-relationship-fk-index-coverage-contract", {
    indexedForeignKeys:
      ENTERPRISE_TENANT_RELATIONSHIP_FOREIGN_KEY_INDEX_CONTRACTS.length,
    liveGate: "tenant-relationship-fk-index-coverage-postgres",
    migrationCount:
      ENTERPRISE_TENANT_RELATIONSHIP_FOREIGN_KEY_INDEX_MIGRATION_CONTRACTS.length,
    migrations:
      ENTERPRISE_TENANT_RELATIONSHIP_FOREIGN_KEY_INDEX_MIGRATION_CONTRACTS.map(
        (contract) => contract.migrationName
      )
  });
}

async function checkStateImportProjectionAtomicityContract(): Promise<ReadinessCheck> {
  const source = await fs.readFile(enterpriseStateImportPath, "utf8");
  const transactionStart = source.indexOf(
    "const result = await withPostgresTransaction(async (client) =>"
  );
  const transactionEnd =
    transactionStart >= 0 ? source.indexOf("}, getPostgresPool());", transactionStart) : -1;
  const requiredFragmentGroups = [
    {
      fragments: [
        "await client.query(\"SELECT set_config('app.tenant_id', $1, true)\", [expectedTenantId])"
      ],
      label: "transaction-local tenant context"
    },
    {
      fragments: [
        "await importAuditLog(client, state.auditLog, tenantId, counts)",
        "importAuditLog(client, state.auditLog, tenantId, counts)"
      ],
      label: "audit log projection"
    },
    {
      fragments: [
        "await mirrorEnterpriseIdentityStateToPostgres(state.snapshot, state.auditLog, client)",
        "mirrorEnterpriseIdentityStateToPostgres(state.snapshot, state.auditLog, client)"
      ],
      label: "identity projection"
    },
    {
      fragments: [
        "await syncEnterpriseOperationalRecordsSnapshotToPostgres(state.snapshot, client)",
        "syncEnterpriseOperationalRecordsSnapshotToPostgres(state.snapshot, client)"
      ],
      label: "operational records projection"
    }
  ];
  const missingFragments = requiredFragmentGroups
    .filter((group) => !group.fragments.some((fragment) => source.includes(fragment)))
    .map((group) => group.label);
  const outsideTransaction = requiredFragmentGroups
    .filter((group) => {
      const index = group.fragments
        .map((fragment) => source.indexOf(fragment))
        .find((fragmentIndex) => fragmentIndex >= 0) ?? -1;

      return index < transactionStart || index > transactionEnd;
    })
    .map((group) => group.label);

  if (
    transactionStart < 0 ||
    transactionEnd < 0 ||
    missingFragments.length ||
    outsideTransaction.length
  ) {
    return failed("state-import-projection-atomicity-contract", {
      missingFragments,
      outsideTransaction,
      transactionBoundaryFound: transactionStart >= 0 && transactionEnd > transactionStart
    });
  }

  return passed("state-import-projection-atomicity-contract", {
    importTransaction: "withPostgresTransaction",
    projections: ["identity", "operational_records"],
    tenantContext: "transaction-local app.tenant_id"
  });
}

async function checkDatabaseOperationsRunbook(
  migrations: MigrationFile[]
): Promise<ReadinessCheck> {
  const scripts = await readPackageScripts();
  const [databaseVerifierSource, productionReadinessSource] = await Promise.all([
    fs.readFile(databaseVerifierPath, "utf8"),
    fs.readFile(productionReadinessPath, "utf8")
  ]);
  const liveScript = scripts["db:verify:live"] ?? "";
  const productionGateScript = scripts["verify:enterprise:postgres"] ?? "";
  const missingScripts = [
    databaseOperationsRunbook.evidence.apiIdempotencyPruneCommand,
    databaseOperationsRunbook.evidence.aiOperationsEvidenceCommand,
    databaseOperationsRunbook.evidence.databaseOperationsEvidenceCommand,
    databaseOperationsRunbook.evidence.liveCommand,
    databaseOperationsRunbook.evidence.logicalBackupCommand,
    databaseOperationsRunbook.evidence.logicalRestoreDrillCommand,
    databaseOperationsRunbook.evidence.operationalRecordPayloadBackfillCommand,
    databaseOperationsRunbook.evidence.productionGateCommand
  ].filter((command) => {
    const scriptName = command.replace("npm run ", "");

    return !scripts[scriptName]?.trim();
  });
  const missingLiveFlags = databaseOperationsRunbook.evidence.requiredLiveFlags.filter(
    (flag) => !liveScript.includes(flag)
  );
  const missingLiveChecks = databaseOperationsRunbook.evidence.requiredLiveChecks.filter(
    (checkName) => !databaseVerifierSource.includes(checkName)
  );
  const missingProductionGateTerms = ["test:unit", "--include-postgres"].filter(
    (term) => !productionGateScript.includes(term)
  );
  const missingProductionPostgresChecks =
    databaseOperationsRunbook.evidence.requiredProductionPostgresChecks.filter(
      (checkName) => !productionReadinessSource.includes(checkName)
    );
  const missingEncryptedRestoreDrillFragments = [
    "DATABASE_BACKUP_ENCRYPTION_KEY",
    databaseOperationsRunbook.evidence.encryptedRestoreDrillFlag
  ].filter((fragment) => !productionReadinessSource.includes(fragment));
  const recoveryPolicyFragments = [
    databaseOperationsRunbook.evidence.pitrEnabledEnv,
    databaseOperationsRunbook.evidence.walArchiveEnabledEnv,
    databaseOperationsRunbook.evidence.pitrRpoEnv,
    databaseOperationsRunbook.evidence.pitrRtoEnv,
    databaseOperationsRunbook.evidence.backupRetentionEnv,
    databaseOperationsRunbook.evidence.restoreDrillCadenceEnv
  ];
  const missingRecoveryPolicyFragments = recoveryPolicyFragments.filter(
    (fragment) =>
      !productionReadinessSource.includes(fragment) ||
      !databaseVerifierSource.includes(fragment)
  );
  const missingRoleDrillFragments = [
    databaseOperationsRunbook.evidence.roleDrillRequireEnv,
    databaseOperationsRunbook.evidence.roleDrillUrlEnv,
    "loadDatabaseRoleDrillConfig"
  ].filter((fragment) => !databaseVerifierSource.includes(fragment));
  const missingProductionRoleDrillFragments = [
    databaseOperationsRunbook.evidence.roleDrillRequireEnv,
    databaseOperationsRunbook.evidence.roleDrillUrlEnv
  ].filter((fragment) => !productionReadinessSource.includes(fragment));
  const missingDownMigrations = migrations
    .filter((migration) => !migration.downSql?.trim())
    .map((migration) => migration.name);
  const invalidObjectives = [
    databaseOperationsRunbook.rpoMinutes > 0 ? undefined : "rpoMinutes",
    databaseOperationsRunbook.rtoMinutes > 0 ? undefined : "rtoMinutes",
    databaseOperationsRunbook.restoreDrillCadenceDays > 0
      ? undefined
      : "restoreDrillCadenceDays",
    databaseOperationsRunbook.backupRetentionDays >= 30 ? undefined : "backupRetentionDays"
  ].filter(Boolean);

  if (
    missingScripts.length ||
    missingLiveFlags.length ||
    missingLiveChecks.length ||
    missingProductionGateTerms.length ||
    missingEncryptedRestoreDrillFragments.length ||
    missingRecoveryPolicyFragments.length ||
    missingProductionPostgresChecks.length ||
    missingProductionRoleDrillFragments.length ||
    missingRoleDrillFragments.length ||
    missingDownMigrations.length ||
    invalidObjectives.length
  ) {
    return failed("database-operations-runbook", {
      invalidObjectives,
      missingDownMigrations,
      missingLiveChecks,
      missingLiveFlags,
      missingProductionGateTerms,
      missingEncryptedRestoreDrillFragments,
      missingRecoveryPolicyFragments,
      missingProductionPostgresChecks,
      missingProductionRoleDrillFragments,
      missingRoleDrillFragments,
      missingScripts
    });
  }

  return passed("database-operations-runbook", {
    apiIdempotencyPruneCommand:
      databaseOperationsRunbook.evidence.apiIdempotencyPruneCommand,
    apiIdempotencyPruneScript:
      databaseOperationsRunbook.evidence.apiIdempotencyPruneScript,
    aiOperationsEvidenceCommand:
      databaseOperationsRunbook.evidence.aiOperationsEvidenceCommand,
    aiOperationsEvidenceScript:
      databaseOperationsRunbook.evidence.aiOperationsEvidenceScript,
    operationalRecordPayloadBackfillCommand:
      databaseOperationsRunbook.evidence.operationalRecordPayloadBackfillCommand,
    operationalRecordPayloadBackfillScript:
      databaseOperationsRunbook.evidence.operationalRecordPayloadBackfillScript,
    backupPolicy: databaseOperationsRunbook.backupPolicy,
    backupRole: databaseOperationsRunbook.evidence.backupRole,
    backupRetentionDays: databaseOperationsRunbook.backupRetentionDays,
    backupRetentionEnv: databaseOperationsRunbook.evidence.backupRetentionEnv,
    databaseOperationsEvidenceCommand:
      databaseOperationsRunbook.evidence.databaseOperationsEvidenceCommand,
    databaseOperationsEvidenceScript:
      databaseOperationsRunbook.evidence.databaseOperationsEvidenceScript,
    evidenceReports: databaseOperationsRunbook.evidence.reports,
    liveCommand: databaseOperationsRunbook.evidence.liveCommand,
    logicalBackupCommand: databaseOperationsRunbook.evidence.logicalBackupCommand,
    logicalBackupScript: databaseOperationsRunbook.evidence.logicalBackupScript,
    logicalRestoreDrillCommand: databaseOperationsRunbook.evidence.logicalRestoreDrillCommand,
    logicalRestoreDrillScript: databaseOperationsRunbook.evidence.logicalRestoreDrillScript,
    productionGateCommand: databaseOperationsRunbook.evidence.productionGateCommand,
    encryptedRestoreDrillFlag: databaseOperationsRunbook.evidence.encryptedRestoreDrillFlag,
    pitrEnabledEnv: databaseOperationsRunbook.evidence.pitrEnabledEnv,
    pitrRpoEnv: databaseOperationsRunbook.evidence.pitrRpoEnv,
    pitrRtoEnv: databaseOperationsRunbook.evidence.pitrRtoEnv,
    restoreDrillCadenceEnv: databaseOperationsRunbook.evidence.restoreDrillCadenceEnv,
    roleBootstrapSql: databaseOperationsRunbook.evidence.roleBootstrapSql,
    roleDrillRequireEnv: databaseOperationsRunbook.evidence.roleDrillRequireEnv,
    roleDrillUrlEnv: databaseOperationsRunbook.evidence.roleDrillUrlEnv,
    walArchiveEnabledEnv: databaseOperationsRunbook.evidence.walArchiveEnabledEnv,
    restoreRole: databaseOperationsRunbook.evidence.restoreRole,
    requiredProductionPostgresChecks:
      databaseOperationsRunbook.evidence.requiredProductionPostgresChecks,
    requiredLiveChecks: databaseOperationsRunbook.evidence.requiredLiveChecks,
    restoreDrillCadenceDays: databaseOperationsRunbook.restoreDrillCadenceDays,
    rollbackStrategy: databaseOperationsRunbook.rollbackStrategy,
    rpoMinutes: databaseOperationsRunbook.rpoMinutes,
    rtoMinutes: databaseOperationsRunbook.rtoMinutes
  });
}

async function checkTransientDataRetentionContract(
  migrations: MigrationFile[]
): Promise<ReadinessCheck> {
  const scripts = await readPackageScripts();
  const combinedMigrationSql = migrations.map((migration) => migration.upSql).join("\n");
  const [
    pruneScriptSource,
    enterpriseEvidenceTenantSource,
    deploymentDocSource,
    apiContractDocSource
  ] = await Promise.all([
    fs.readFile(apiIdempotencyPruneScriptPath, "utf8"),
    fs.readFile(enterpriseEvidenceTenantPath, "utf8"),
    fs.readFile(deploymentDocPath, "utf8"),
    fs.readFile(enterpriseApiContractDocPath, "utf8")
  ]);
  const requiredMigrationFragments = [
    "ALTER TABLE enterprise_api_idempotency_keys",
    "ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ",
    "ALTER COLUMN expires_at SET DEFAULT (now() + interval '30 days')",
    "CREATE INDEX CONCURRENTLY IF NOT EXISTS enterprise_api_idempotency_keys_expiry_idx",
    "WHERE expires_at IS NOT NULL"
  ];
  const requiredScriptFragments = [
    "parsePruneApiIdempotencyArgs",
    "countExpiredInvitationRecoveryCredentials",
    "clearExpiredInvitationRecoveryCredentials",
    "recovery_expires_at <= now()",
    "SET recovery_ciphertext = NULL",
    "recovery_purpose = NULL",
    "recovery_expires_at = NULL",
    "Provide --tenant-id or --all-tenants",
    "status IN ('completed', 'failed')",
    "COALESCE(expires_at, created_at + make_interval(days => $2::int)) <= now()",
    "FOR UPDATE SKIP LOCKED",
    "DELETE FROM enterprise_api_idempotency_keys",
    "options.apply",
    "export async function countExpiredTenantKeys",
    "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
    "SELECT set_config('app.tenant_id', $1, true)",
    "await client.query(\"COMMIT\")",
    "await client.query(\"ROLLBACK\")",
    "resolveEnterpriseEvidenceTenantExternalKey",
    "ENTERPRISE_EVIDENCE_TENANT_ID is also accepted",
    "defaultRetentionDays = 30"
  ];
  const requiredTenantAuthorityFragments = [
    "resolveEnterpriseEvidenceTenantExternalKey",
    "ENTERPRISE_EVIDENCE_TENANT_ID",
    "ENTERPRISE_RUNTIME_TENANT_ID",
    "EXPO_PUBLIC_ENTERPRISE_TENANT_ID cannot select database operations tenants",
    "tenantExternalKeyPattern"
  ];
  const requiredDocFragments = [
    "db:prune-idempotency",
    "Idempotency-Key",
    "ENTERPRISE_EVIDENCE_TENANT_ID",
    "completed/failed idempotency records"
  ];
  const missingMigrationFragments = requiredMigrationFragments.filter(
    (fragment) => !combinedMigrationSql.includes(fragment)
  );
  const missingScriptFragments = requiredScriptFragments.filter(
    (fragment) => !pruneScriptSource.includes(fragment)
  );
  const missingTenantAuthorityFragments = requiredTenantAuthorityFragments.filter(
    (fragment) => !enterpriseEvidenceTenantSource.includes(fragment)
  );
  const forbiddenPruneFragments = ["env.EXPO_PUBLIC_ENTERPRISE_TENANT_ID"].filter((fragment) =>
    pruneScriptSource.includes(fragment)
  );
  const missingDocFragments = requiredDocFragments.filter(
    (fragment) =>
      !deploymentDocSource.includes(fragment) &&
      !apiContractDocSource.includes(fragment)
  );
  const pruneScript = scripts["db:prune-idempotency"] ?? "";

  if (
    pruneScript !== "tsx scripts/db/pruneApiIdempotencyKeys.ts" ||
    missingMigrationFragments.length ||
    missingScriptFragments.length ||
    missingTenantAuthorityFragments.length ||
    forbiddenPruneFragments.length ||
    missingDocFragments.length
  ) {
    return failed("transient-data-retention-contract", {
      actualPruneScript: pruneScript,
      expectedPruneScript: "tsx scripts/db/pruneApiIdempotencyKeys.ts",
      missingDocFragments,
      missingMigrationFragments,
      missingScriptFragments,
      missingTenantAuthorityFragments,
      forbiddenPruneFragments
    });
  }

  return passed("transient-data-retention-contract", {
    credentialRecoveryRetention: "clear-at-expiry-in-tenant-scoped-skip-locked-batches",
    defaultRetentionDays: 30,
    pruneCommand: databaseOperationsRunbook.evidence.apiIdempotencyPruneCommand,
    pruneScript: databaseOperationsRunbook.evidence.apiIdempotencyPruneScript,
    tenantAuthorityEnv: "ENTERPRISE_EVIDENCE_TENANT_ID",
    transientTables: ["enterprise_api_idempotency_keys"]
  });
}

async function checkApiIdempotencyRequestHashContract(
  migrations: MigrationFile[]
): Promise<ReadinessCheck> {
  const migrationNames = migrations.map((migration) => migration.name);
  const combinedMigrationSql = migrations.map((migration) => migration.upSql).join("\n");
  const [idempotencySource, deploymentDocSource, postgresFoundationSource] = await Promise.all([
    fs.readFile(enterpriseApiIdempotencyPath, "utf8"),
    fs.readFile(deploymentDocPath, "utf8"),
    fs.readFile(enterprisePostgresFoundationPath, "utf8")
  ]);
  const requiredMigrationNames = [
    "014_enterprise_api_idempotency_keys.sql",
    "027_validate_api_idempotency_request_hash.sql",
    "099_event_replay_json_secret_boundary.sql",
    "117_invitation_creation_credential_recovery.sql",
    "122_sso_session_credential_recovery.sql"
  ];
  const requiredMigrationFragments = [
    "request_hash TEXT NOT NULL",
    "enterprise_api_idempotency_keys_request_hash_check",
    "CHECK (request_hash ~ '^[a-f0-9]{64}$') NOT VALID",
    "VALIDATE CONSTRAINT enterprise_api_idempotency_keys_request_hash_check",
    "enterprise_api_idempotency_keys_response_secret_boundary_check",
    "digentra_jsonb_has_sensitive_key(response_body)",
    "VALIDATE CONSTRAINT enterprise_api_idempotency_keys_response_secret_boundary_check",
    "enterprise_api_idempotency_keys_recovery_custody_check",
    "operation_key = 'enterprise.invitations.create'",
    "request_path = '/api/enterprise/invitations'",
    "response_body #>> '{result,invitation,status}' = 'pending'",
    "recovery_ciphertext ~ '^v1:[A-Za-z0-9_-]{16}:[A-Za-z0-9_-]{22,}$'",
    "recovery_expires_at <= completed_at + interval '5 minutes'",
    "VALIDATE CONSTRAINT enterprise_api_idempotency_keys_recovery_custody_check",
    "enterprise_api_idempotency_keys_recovery_custody_check_v2",
    "operation_key = 'enterprise.invitations.accept'",
    "request_path = '/api/enterprise/auth/accept-invitation'",
    "recovery_purpose = 'invitation_session_token'",
    "VALIDATE CONSTRAINT enterprise_api_idempotency_keys_recovery_custody_check_v2"
  ];
  const requiredSourceFragments = [
    "enterpriseIdempotencyRequestHash",
    "createHash(\"sha256\")",
    ".digest(\"hex\")",
    "Idempotency key conflicts with a different request payload.",
    "enterpriseJsonStringForPostgres(input.responseBody)"
  ];
  const requiredDocFragments = [
    "enterprise_api_idempotency_keys_request_hash_check",
    "enterprise_api_idempotency_keys_response_secret_boundary_check",
    "api-idempotency-request-hash-postgres",
    "request_hash"
  ];
  const missingMigrationNames = requiredMigrationNames.filter(
    (name) => !migrationNames.includes(name)
  );
  const missingMigrationFragments = requiredMigrationFragments.filter(
    (fragment) => !combinedMigrationSql.includes(fragment)
  );
  const missingSourceFragments = requiredSourceFragments.filter(
    (fragment) => !idempotencySource.includes(fragment)
  );
  const missingDocFragments = requiredDocFragments.filter(
    (fragment) =>
      !deploymentDocSource.includes(fragment) && !postgresFoundationSource.includes(fragment)
  );

  if (
    missingMigrationNames.length ||
    missingMigrationFragments.length ||
    missingSourceFragments.length ||
    missingDocFragments.length
  ) {
    return failed("api-idempotency-request-hash-contract", {
      missingDocFragments,
      missingMigrationFragments,
      missingMigrationNames,
      missingSourceFragments
    });
  }

  return passed("api-idempotency-request-hash-contract", {
    constraint: "enterprise_api_idempotency_keys_request_hash_check",
    hashAlgorithm: "sha256",
    liveGate: "api-idempotency-request-hash-postgres",
    migration: "027_validate_api_idempotency_request_hash.sql",
    secretBoundaryConstraint: "enterprise_api_idempotency_keys_response_secret_boundary_check",
    secretBoundaryMigration: "099_event_replay_json_secret_boundary.sql",
    recoveryCustodyConstraint: "enterprise_api_idempotency_keys_recovery_custody_check",
    recoveryCustodyMigration: "117_invitation_creation_credential_recovery.sql",
    recoveryCustodyExtensionMigration: "122_sso_session_credential_recovery.sql",
    table: "enterprise_api_idempotency_keys"
  });
}

async function checkOutboxDispatchStateContract(
  migrations: MigrationFile[]
): Promise<ReadinessCheck> {
  const migrationNames = migrations.map((migration) => migration.name);
  const combinedMigrationSql = migrations.map((migration) => migration.upSql).join("\n");
  const [repositorySource, dispatcherSource, deploymentDocSource, postgresFoundationSource] =
    await Promise.all([
      fs.readFile(aiJobRepositoryPath, "utf8"),
      fs.readFile(aiOutboxDispatcherPath, "utf8"),
      fs.readFile(deploymentDocPath, "utf8"),
      fs.readFile(enterprisePostgresFoundationPath, "utf8")
    ]);
  const requiredMigrationNames = [
    "006_outbox_dispatch_audit.sql",
    "028_validate_outbox_dispatch_state_machine.sql",
    "099_event_replay_json_secret_boundary.sql"
  ];
  const requiredMigrationFragments = [
    "enterprise_outbox_events_attempts_nonnegative",
    "CHECK (attempts >= 0) NOT VALID",
    "enterprise_outbox_events_state_timestamps_check",
    "status IN ('sent', 'failed')",
    "processed_at IS NOT NULL",
    "status IN ('pending', 'processing')",
    "processed_at IS NULL",
    "enterprise_outbox_events_processing_attempted_check",
    "last_attempted_at IS NOT NULL",
    "enterprise_outbox_events_sent_error_clear_check",
    "last_error IS NULL",
    "VALIDATE CONSTRAINT enterprise_outbox_events_state_timestamps_check",
    "enterprise_outbox_events_payload_secret_boundary_check",
    "digentra_jsonb_has_sensitive_key(payload)",
    "VALIDATE CONSTRAINT enterprise_outbox_events_payload_secret_boundary_check"
  ];
  const requiredRepositoryFragments = [
    "enqueueEnterpriseAiOutboxEvent",
    "enterpriseJsonStringForPostgres(input.payload)",
    "claimAiOutboxEvents",
    "FOR UPDATE SKIP LOCKED",
    "SET status = 'processing'",
    "attempts = events.attempts + 1",
    "last_attempted_at = now()",
    "recordAiOutboxDispatchSuccess",
    "SET status = 'sent'",
    "processed_at = now()",
    "recordAiOutboxDispatchFailure",
    "SET status = CASE WHEN $3::boolean THEN 'failed' ELSE 'pending' END",
    "last_error = $5"
  ];
  const requiredDispatcherFragments = [
    "dispatchEnterpriseAiOutboxBatch",
    "enterpriseAiOutboxRetryDelaySeconds",
    "maxAttempts",
    "outcome: exhausted ? \"failed\" : \"retrying\""
  ];
  const requiredDocFragments = [
    "enterprise_outbox_events_state_timestamps_check",
    "enterprise_outbox_events_payload_secret_boundary_check",
    "outbox-dispatch-state-postgres",
    "enterprise_outbox_events_attempts_nonnegative"
  ];
  const missingMigrationNames = requiredMigrationNames.filter(
    (name) => !migrationNames.includes(name)
  );
  const missingMigrationFragments = requiredMigrationFragments.filter(
    (fragment) => !combinedMigrationSql.includes(fragment)
  );
  const missingRepositoryFragments = requiredRepositoryFragments.filter(
    (fragment) => !repositorySource.includes(fragment)
  );
  const missingDispatcherFragments = requiredDispatcherFragments.filter(
    (fragment) => !dispatcherSource.includes(fragment)
  );
  const missingDocFragments = requiredDocFragments.filter(
    (fragment) =>
      !deploymentDocSource.includes(fragment) && !postgresFoundationSource.includes(fragment)
  );

  if (
    missingMigrationNames.length ||
    missingMigrationFragments.length ||
    missingRepositoryFragments.length ||
    missingDispatcherFragments.length ||
    missingDocFragments.length
  ) {
    return failed("outbox-dispatch-state-contract", {
      missingDispatcherFragments,
      missingDocFragments,
      missingMigrationFragments,
      missingMigrationNames,
      missingRepositoryFragments
    });
  }

  return passed("outbox-dispatch-state-contract", {
    constraints: [
      "enterprise_outbox_events_attempts_nonnegative",
      "enterprise_outbox_events_state_timestamps_check",
      "enterprise_outbox_events_processing_attempted_check",
      "enterprise_outbox_events_sent_error_clear_check",
      "enterprise_outbox_events_payload_secret_boundary_check"
    ],
    liveGate: "outbox-dispatch-state-postgres",
    migration: "028_validate_outbox_dispatch_state_machine.sql",
    secretBoundaryMigration: "099_event_replay_json_secret_boundary.sql",
    table: "enterprise_outbox_events"
  });
}

async function checkOutboxSmokeTenantHygieneContract(
  migrations: MigrationFile[]
): Promise<ReadinessCheck> {
  const migrationNames = migrations.map((migration) => migration.name);
  const [smokeSource, deploymentDocSource, postgresFoundationSource, migrationRunnerSource] =
    await Promise.all([
      fs.readFile(aiOutboxDispatcherSmokePath, "utf8"),
      fs.readFile(deploymentDocPath, "utf8"),
      fs.readFile(enterprisePostgresFoundationPath, "utf8"),
      fs.readFile(migrationRunnerPath, "utf8")
    ]);
  const requiredMigrationNames = [
    "053_prune_outbox_smoke_tenants.sql",
    "054_force_prune_outbox_smoke_tenants.sql"
  ];
  const requiredRunnerFragments = [
    "guardDeprecatedOutboxSmokeTenantPruneMigration",
    "skip-production-noop",
    "deprecated destructive outbox smoke tenant prune migration",
    "Run an audited maintenance workflow with explicit tenant UUID allowlist",
    "dry-run evidence",
    "backup checkpoint",
    "max-row limit",
    "change approval",
    "external_key LIKE 'tenant_outbox_smoke_%'",
    "settings->>'smoke' = 'enterprise-ai-outbox-dispatcher'"
  ];
  const requiredSmokeFragments = [
    "cleanupSeededOutboxEvents",
    "DELETE FROM enterprise_tenants",
    "settings->>'smoke' = 'enterprise-ai-outbox-dispatcher'",
    "finally"
  ];
  const requiredDocFragments = [
    "outbox-smoke-tenant-hygiene-postgres",
    "production no-op",
    "audited maintenance workflow",
    "053_prune_outbox_smoke_tenants.sql",
    "054_force_prune_outbox_smoke_tenants.sql",
    "tenant_outbox_smoke_%"
  ];
  const missingMigrationNames = requiredMigrationNames.filter(
    (name) => !migrationNames.includes(name)
  );
  const missingRunnerFragments = requiredRunnerFragments.filter(
    (fragment) => !migrationRunnerSource.includes(fragment)
  );
  const missingSmokeFragments = requiredSmokeFragments.filter(
    (fragment) => !smokeSource.includes(fragment)
  );
  const missingDocFragments = requiredDocFragments.filter(
    (fragment) =>
      !deploymentDocSource.includes(fragment) && !postgresFoundationSource.includes(fragment)
  );

  if (
    missingMigrationNames.length ||
    missingRunnerFragments.length ||
    missingSmokeFragments.length ||
    missingDocFragments.length
  ) {
    return failed("outbox-smoke-tenant-hygiene-contract", {
      missingDocFragments,
      missingMigrationNames,
      missingRunnerFragments,
      missingSmokeFragments
    });
  }

  return passed("outbox-smoke-tenant-hygiene-contract", {
    deprecatedProductionMigrationGuard:
      "guardDeprecatedOutboxSmokeTenantPruneMigration",
    liveGate: "outbox-smoke-tenant-hygiene-postgres",
    migrations: [
      "053_prune_outbox_smoke_tenants.sql",
      "054_force_prune_outbox_smoke_tenants.sql"
    ],
    predicate:
      "external_key LIKE 'tenant_outbox_smoke_%' AND settings->>'smoke' = 'enterprise-ai-outbox-dispatcher'",
    productionBehavior:
      "normal production migration path records these deprecated cleanup migrations as no-op when zero candidates exist and fails closed when candidate tenants exist",
    smokeScript: "scripts/smoke/enterprise-ai-outbox-dispatcher-smoke.ts",
    table: "enterprise_tenants"
  });
}

async function checkWebhookEventIntegrityContract(
  migrations: MigrationFile[]
): Promise<ReadinessCheck> {
  const migrationNames = migrations.map((migration) => migration.name);
  const combinedMigrationSql = migrations.map((migration) => migration.upSql).join("\n");
  const [repositorySource, deploymentDocSource, postgresFoundationSource] = await Promise.all([
    fs.readFile(aiJobRepositoryPath, "utf8"),
    fs.readFile(deploymentDocPath, "utf8"),
    fs.readFile(enterprisePostgresFoundationPath, "utf8")
  ]);
  const requiredMigrationNames = [
    "001_enterprise_foundation.sql",
    "035_validate_webhook_event_integrity.sql",
    "098_webhook_event_json_secret_boundary.sql"
  ];
  const requiredMigrationFragments = [
    "enterprise_webhook_events_identity_present_check",
    "tenant_id IS NOT NULL",
    "btrim(provider_key) <> ''",
    "btrim(event_type) <> ''",
    "external_event_id IS NULL",
    "btrim(external_event_id) <> ''",
    "enterprise_webhook_events_json_shape_check",
    "jsonb_typeof(headers) = 'object'",
    "jsonb_typeof(payload) = 'object'",
    "enterprise_webhook_events_status_timestamp_check",
    "status = 'received'",
    "processed_at IS NULL",
    "status IN ('processed', 'failed', 'ignored')",
    "processed_at IS NOT NULL",
    "enterprise_webhook_events_processed_order_check",
    "processed_at >= received_at",
    "enterprise_webhook_events_failed_error_check",
    "status <> 'failed'",
    "error_message IS NOT NULL",
    "VALIDATE CONSTRAINT enterprise_webhook_events_failed_error_check",
    "enterprise_webhook_events_secret_boundary_check",
    "digentra_jsonb_has_sensitive_key(headers)",
    "digentra_jsonb_has_sensitive_key(payload)",
    "VALIDATE CONSTRAINT enterprise_webhook_events_secret_boundary_check"
  ];
  const requiredRepositoryFragments = [
    "interface WebhookEventRegistration",
    "INSERT INTO enterprise_webhook_events",
    "VALUES ($1, $2, $3, $4, 'received'",
    "ON CONFLICT DO NOTHING",
    "existingEvent.status === \"processed\" || existingEvent.status === \"ignored\"",
    "existingEvent.tenantId && existingEvent.tenantId !== input.tenantExternalKey",
    "Enterprise webhook replay does not belong to this tenant.",
    "enterpriseJsonStringForPostgres(input.headers)",
    "enterpriseJsonStringForPostgres(input.payload)",
    "enterpriseJsonStringForPostgres({",
    "status = 'received'",
    "processed_at = NULL",
    "processed_at = CASE WHEN $2 IN ('processed', 'failed', 'ignored') THEN now() ELSE processed_at END",
    "error_message = $3"
  ];
  const requiredDocFragments = [
    "enterprise_webhook_events_status_timestamp_check",
    "enterprise_webhook_events_secret_boundary_check",
    "098_webhook_event_json_secret_boundary.sql",
    "webhook-event-integrity-postgres",
    "enterprise_webhook_events_failed_error_check"
  ];
  const missingMigrationNames = requiredMigrationNames.filter(
    (name) => !migrationNames.includes(name)
  );
  const missingMigrationFragments = requiredMigrationFragments.filter(
    (fragment) => !combinedMigrationSql.includes(fragment)
  );
  const missingRepositoryFragments = requiredRepositoryFragments.filter(
    (fragment) => !repositorySource.includes(fragment)
  );
  const missingDocFragments = requiredDocFragments.filter(
    (fragment) =>
      !deploymentDocSource.includes(fragment) && !postgresFoundationSource.includes(fragment)
  );

  if (
    missingMigrationNames.length ||
    missingMigrationFragments.length ||
    missingRepositoryFragments.length ||
    missingDocFragments.length
  ) {
    return failed("webhook-event-integrity-contract", {
      missingDocFragments,
      missingMigrationFragments,
      missingMigrationNames,
      missingRepositoryFragments
    });
  }

  return passed("webhook-event-integrity-contract", {
    constraints: [
      "enterprise_webhook_events_identity_present_check",
      "enterprise_webhook_events_json_shape_check",
      "enterprise_webhook_events_status_timestamp_check",
      "enterprise_webhook_events_processed_order_check",
      "enterprise_webhook_events_failed_error_check",
      "enterprise_webhook_events_secret_boundary_check"
    ],
    liveGate: "webhook-event-integrity-postgres",
    migration: "035_validate_webhook_event_integrity.sql",
    secretBoundaryMigration: "098_webhook_event_json_secret_boundary.sql",
    table: "enterprise_webhook_events"
  });
}

async function checkPolicyDecisionIntegrityContract(
  migrations: MigrationFile[]
): Promise<ReadinessCheck> {
  const migrationNames = migrations.map((migration) => migration.name);
  const combinedMigrationSql = migrations.map((migration) => migration.upSql).join("\n");
  const [
    policyDecisionSource,
    governanceMirrorSource,
    deploymentDocSource,
    postgresFoundationSource
  ] =
    await Promise.all([
      fs.readFile(enterprisePolicyDecisionPath, "utf8"),
      fs.readFile(enterprisePostgresGovernanceWritesPath, "utf8"),
      fs.readFile(deploymentDocPath, "utf8"),
      fs.readFile(enterprisePostgresFoundationPath, "utf8")
    ]);
  const requiredMigrationNames = [
    "001_enterprise_foundation.sql",
    "004_governance_operations_external_keys.sql",
    "036_validate_policy_decision_integrity.sql",
    "100_policy_decision_json_secret_boundary.sql"
  ];
  const requiredMigrationFragments = [
    "enterprise_policy_decisions_identity_present_check",
    "external_key IS NOT NULL",
    "btrim(external_key) <> ''",
    "btrim(action) <> ''",
    "enterprise_policy_decisions_json_evidence_check",
    "jsonb_typeof(reasons) = 'array'",
    "jsonb_array_length(reasons) > 0",
    "jsonb_typeof(context) = 'object'",
    "context ? 'allowed'",
    "context ? 'requiresApproval'",
    "context ? 'legacyId'",
    "enterprise_policy_decisions_effect_severity_check",
    "effect = 'allow'",
    "severity = 'info'",
    "effect = 'require_approval'",
    "severity = 'warning'",
    "effect = 'block'",
    "severity = 'critical'",
    "enterprise_policy_decisions_effect_context_check",
    "context->>'allowed' = 'true'",
    "context->>'requiresApproval' = 'true'",
    "VALIDATE CONSTRAINT enterprise_policy_decisions_effect_context_check",
    "enterprise_policy_decisions_secret_boundary_check",
    "digentra_jsonb_has_sensitive_key(reasons)",
    "digentra_jsonb_has_sensitive_key(context)",
    "VALIDATE CONSTRAINT enterprise_policy_decisions_secret_boundary_check"
  ];
  const requiredPolicyDecisionFragments = [
    "allowed: effect === \"allow\"",
    "requiresApproval: effect === \"require_approval\"",
    "reasons: effects.length",
    "\"Policy check passed.\""
  ];
  const requiredGovernanceMirrorFragments = [
    "INSERT INTO enterprise_policy_decisions",
    "id, tenant_id, external_key, actor_user_id, action, effect, severity",
    "policyDecisionSeverity",
    "decision.effect === \"block\"",
    "decision.requiresApproval",
    "json(decision.reasons ?? [])",
    "legacyDecision: decision",
    "allowed: decision.allowed",
    "requiresApproval: decision.requiresApproval",
    "legacyId: decision.id"
  ];
  const requiredDocFragments = [
    "enterprise_policy_decisions_effect_context_check",
    "enterprise_policy_decisions_secret_boundary_check",
    "policy-decision-integrity-postgres",
    "enterprise_policy_decisions_json_evidence_check"
  ];
  const missingMigrationNames = requiredMigrationNames.filter(
    (name) => !migrationNames.includes(name)
  );
  const missingMigrationFragments = requiredMigrationFragments.filter(
    (fragment) => !combinedMigrationSql.includes(fragment)
  );
  const missingPolicyDecisionFragments = requiredPolicyDecisionFragments.filter(
    (fragment) => !policyDecisionSource.includes(fragment)
  );
  const missingGovernanceMirrorFragments = requiredGovernanceMirrorFragments.filter(
    (fragment) => !governanceMirrorSource.includes(fragment)
  );
  const missingDocFragments = requiredDocFragments.filter(
    (fragment) =>
      !deploymentDocSource.includes(fragment) && !postgresFoundationSource.includes(fragment)
  );

  if (
    missingMigrationNames.length ||
    missingMigrationFragments.length ||
    missingPolicyDecisionFragments.length ||
    missingGovernanceMirrorFragments.length ||
    missingDocFragments.length
  ) {
    return failed("policy-decision-integrity-contract", {
      missingDocFragments,
      missingGovernanceMirrorFragments,
      missingMigrationFragments,
      missingMigrationNames,
      missingPolicyDecisionFragments
    });
  }

  return passed("policy-decision-integrity-contract", {
    constraints: [
      "enterprise_policy_decisions_identity_present_check",
      "enterprise_policy_decisions_json_evidence_check",
      "enterprise_policy_decisions_effect_severity_check",
      "enterprise_policy_decisions_effect_context_check",
      "enterprise_policy_decisions_secret_boundary_check"
    ],
    liveGate: "policy-decision-integrity-postgres",
    migration: "036_validate_policy_decision_integrity.sql",
    secretBoundaryMigration: "100_policy_decision_json_secret_boundary.sql",
    table: "enterprise_policy_decisions"
  });
}

async function checkIntegrationIntegrityContract(
  migrations: MigrationFile[]
): Promise<ReadinessCheck> {
  const migrationNames = migrations.map((migration) => migration.name);
  const combinedMigrationSql = migrations.map((migration) => migration.upSql).join("\n");
  const [governanceMirrorSource, importSource, deploymentDocSource, postgresFoundationSource] =
    await Promise.all([
      fs.readFile(enterprisePostgresGovernanceWritesPath, "utf8"),
      fs.readFile(enterpriseStateImportPath, "utf8"),
      fs.readFile(deploymentDocPath, "utf8"),
      fs.readFile(enterprisePostgresFoundationPath, "utf8")
    ]);
  const requiredMigrationNames = [
    "001_enterprise_foundation.sql",
    "004_governance_operations_external_keys.sql",
    "037_validate_integration_integrity.sql",
    "087_import_snapshot_orphan_lifecycle.sql",
    "088_import_snapshot_orphan_active_indexes.sql",
    "089_import_snapshot_integration_active_index.sql",
    "101_integrations_json_secret_boundary.sql"
  ];
  const requiredMigrationFragments = [
    "enterprise_integrations_identity_present_check",
    "external_key IS NOT NULL",
    "btrim(external_key) <> ''",
    "btrim(provider_key) <> ''",
    "enterprise_integrations_config_object_check",
    "jsonb_typeof(config) = 'object'",
    "enterprise_integrations_config_status_check",
    "NOT (config ? 'status')",
    "config->>'status' = status",
    "enterprise_integrations_connected_config_check",
    "status <> 'connected'",
    "config <> '{}'::JSONB",
    "config ? 'id'",
    "enterprise_integrations_secret_boundary_check",
    "digentra_jsonb_has_sensitive_key(config)",
    "VALIDATE CONSTRAINT enterprise_integrations_secret_boundary_check",
    "enterprise_integrations_lifecycle_timestamps_check",
    "enterprise_integrations_tenant_type_active_idx",
    "deleted_at >= created_at"
  ];
  const requiredWriterFragments = [
    "INSERT INTO enterprise_integrations",
    "id, tenant_id, external_key, integration_type, provider_key, status",
    "config, created_at, updated_at, deleted_at",
    "VALUES ($1, $2, $3, 'lms', $4, $5, $6, now(), now(), NULL)",
    "ON CONFLICT (tenant_id, integration_type, provider_key) DO UPDATE SET",
    "external_key = EXCLUDED.external_key",
    "config = EXCLUDED.config",
    "deleted_at = NULL",
    "UPDATE enterprise_integrations",
    "SET deleted_at = now(), updated_at = now()",
    "json(integration)"
  ];
  const requiredImportFragments = [
    "importIntegrations",
    "INSERT INTO enterprise_integrations",
    "external_key = EXCLUDED.external_key",
    "deleted_at = NULL",
    "pruneRowsMissingFromFullSnapshotImport",
    "json(integration)"
  ];
  const requiredDocFragments = [
    "enterprise_integrations_secret_boundary_check",
    "101_integrations_json_secret_boundary.sql",
    "integration-integrity-postgres",
    "enterprise_integrations_connected_config_check"
  ];
  const missingMigrationNames = requiredMigrationNames.filter(
    (name) => !migrationNames.includes(name)
  );
  const missingMigrationFragments = requiredMigrationFragments.filter(
    (fragment) => !combinedMigrationSql.includes(fragment)
  );
  const missingWriterFragments = requiredWriterFragments.filter(
    (fragment) => !governanceMirrorSource.includes(fragment)
  );
  const missingImportFragments = requiredImportFragments.filter(
    (fragment) => !importSource.includes(fragment)
  );
  const missingDocFragments = requiredDocFragments.filter(
    (fragment) =>
      !deploymentDocSource.includes(fragment) && !postgresFoundationSource.includes(fragment)
  );

  if (
    missingMigrationNames.length ||
    missingMigrationFragments.length ||
    missingWriterFragments.length ||
    missingImportFragments.length ||
    missingDocFragments.length
  ) {
    return failed("integration-integrity-contract", {
      missingDocFragments,
      missingImportFragments,
      missingMigrationFragments,
      missingMigrationNames,
      missingWriterFragments
    });
  }

  return passed("integration-integrity-contract", {
    constraints: [
      "enterprise_integrations_identity_present_check",
      "enterprise_integrations_config_object_check",
      "enterprise_integrations_config_status_check",
      "enterprise_integrations_connected_config_check",
      "enterprise_integrations_secret_boundary_check",
      "enterprise_integrations_lifecycle_timestamps_check"
    ],
    liveGate: "integration-integrity-postgres",
    migration: "037_validate_integration_integrity.sql",
    secretBoundaryMigration: "101_integrations_json_secret_boundary.sql",
    table: "enterprise_integrations"
  });
}

async function checkIdentityAccessLifecycleIntegrityContract(
  migrations: MigrationFile[]
): Promise<ReadinessCheck> {
  const migrationNames = migrations.map((migration) => migration.name);
  const combinedMigrationSql = migrations.map((migration) => migration.upSql).join("\n");
  const [identityWritesSource, readModelSource, deploymentDocSource, postgresFoundationSource] =
    await Promise.all([
      fs.readFile(enterprisePostgresIdentityWritesPath, "utf8"),
      fs.readFile(enterprisePostgresReadModelsPath, "utf8"),
      fs.readFile(deploymentDocPath, "utf8"),
      fs.readFile(enterprisePostgresFoundationPath, "utf8")
    ]);
  const requiredMigrationNames = [
    "001_enterprise_foundation.sql",
    "002_identity_roster_extensions.sql",
    "040_validate_identity_access_lifecycle_integrity.sql",
    "116_invitation_acceptance_code_digest.sql",
    "118_revoke_legacy_pending_invitation_credentials.sql",
    "120_repair_legacy_pending_invitation_credential_revocation.sql"
  ];
  const requiredMigrationFragments = [
    "enterprise_user_roles_grant_actor_check",
    "granted_by_user_id <> user_id",
    "enterprise_invitations_identity_payload_check",
    "enterprise_invitations_token_preview_digest_check",
    "legacy_acceptance_code_entropy_cutover",
    "ALTER TABLE enterprise_invitations NO FORCE ROW LEVEL SECURITY",
    "ALTER TABLE enterprise_invitations FORCE ROW LEVEL SECURITY",
    "encode(digest(upper(btrim(token_preview)), 'sha256'), 'hex')",
    "token_preview ~ '^sha256:[0-9a-f]{64}$'",
    "VALIDATE CONSTRAINT enterprise_invitations_token_preview_digest_check",
    "btrim(email::TEXT) <> ''",
    "jsonb_typeof(roles) = 'array'",
    "roles <@ '[\"school_admin\", \"curriculum_lead\", \"teacher\", \"reviewer\"]'::JSONB",
    "enterprise_invitations_status_timestamp_check",
    "expires_at > created_at",
    "accepted_at <= expires_at",
    "accepted_by_user_id IS NOT NULL",
    "status IN ('pending', 'expired')",
    "enterprise_access_reviews_review_evidence_check",
    "period_start <= period_end",
    "jsonb_typeof(reviewer_roles) = 'array'",
    "reviewer_roles <@ '[\"owner\", \"school_admin\", \"curriculum_lead\", \"teacher\", \"student\", \"reviewer\"]'::JSONB",
    "jsonb_typeof(findings) = 'array'",
    "resolved_finding_count <= jsonb_array_length(findings)",
    "status = 'completed'",
    "completed_at >= created_at",
    "btrim(completion_note) <> ''",
    "VALIDATE CONSTRAINT enterprise_access_reviews_review_evidence_check"
  ];
  const requiredIdentityWriterFragments = [
    "INSERT INTO enterprise_user_roles (tenant_id, user_id, role)",
    "INSERT INTO enterprise_invitations",
    "token_preview, expires_at, accepted_at, revoked_at, metadata",
    "resolveInvitationTokenPreview(invitation)",
    "WHEN $10 = 'revoked' THEN enterprise_invitations.token_preview",
    "INSERT INTO enterprise_access_reviews",
    "resolved_finding_count, completion_note, completed_at",
    "await syncInvitations(client, tenantId, snapshot.invitations)",
    "await syncAccessReviews(client, tenantId, snapshot.accessReviews)"
  ];
  const requiredReadModelFragments = [
    "\"enterprise_user_roles\"",
    "\"enterprise_invitations\"",
    "\"enterprise_access_reviews\"",
    "invitations.accepted_at",
    "invitations.revoked_at",
    "reviews.resolved_finding_count",
    "ORDER BY reviews.period_end DESC"
  ];
  const requiredDocFragments = [
    "enterprise_user_roles_grant_actor_check",
    "enterprise_invitations_status_timestamp_check",
    "identity-access-lifecycle-integrity-postgres"
  ];
  const missingMigrationNames = requiredMigrationNames.filter(
    (name) => !migrationNames.includes(name)
  );
  const missingMigrationFragments = requiredMigrationFragments.filter(
    (fragment) => !combinedMigrationSql.includes(fragment)
  );
  const missingIdentityWriterFragments = requiredIdentityWriterFragments.filter(
    (fragment) => !identityWritesSource.includes(fragment)
  );
  const missingReadModelFragments = requiredReadModelFragments.filter(
    (fragment) => !readModelSource.includes(fragment)
  );
  const missingDocFragments = requiredDocFragments.filter(
    (fragment) =>
      !deploymentDocSource.includes(fragment) && !postgresFoundationSource.includes(fragment)
  );

  if (
    missingMigrationNames.length ||
    missingMigrationFragments.length ||
    missingIdentityWriterFragments.length ||
    missingReadModelFragments.length ||
    missingDocFragments.length
  ) {
    return failed("identity-access-lifecycle-integrity-contract", {
      missingDocFragments,
      missingIdentityWriterFragments,
      missingMigrationFragments,
      missingMigrationNames,
      missingReadModelFragments
    });
  }

  return passed("identity-access-lifecycle-integrity-contract", {
    constraints: [
      "enterprise_user_roles_grant_actor_check",
      "enterprise_invitations_identity_payload_check",
      "enterprise_invitations_token_preview_digest_check",
      "enterprise_invitations_status_timestamp_check",
      "enterprise_access_reviews_review_evidence_check"
    ],
    liveGate: "identity-access-lifecycle-integrity-postgres",
    migration: "040_validate_identity_access_lifecycle_integrity.sql",
    credentialCutoverMigration: "120_repair_legacy_pending_invitation_credential_revocation.sql",
    credentialDigestMigration: "116_invitation_acceptance_code_digest.sql",
    tables: [
      "enterprise_user_roles",
      "enterprise_invitations",
      "enterprise_access_reviews"
    ]
  });
}

async function checkRosterClassroomLifecycleIntegrityContract(
  migrations: MigrationFile[]
): Promise<ReadinessCheck> {
  const migrationNames = migrations.map((migration) => migration.name);
  const combinedMigrationSql = migrations.map((migration) => migration.upSql).join("\n");
  const [
    identityWritesSource,
    operationalRecordsSource,
    readModelSource,
    deploymentDocSource,
    postgresFoundationSource
  ] = await Promise.all([
    fs.readFile(enterprisePostgresIdentityWritesPath, "utf8"),
    fs.readFile(operationalRecordsPath, "utf8"),
    fs.readFile(enterprisePostgresReadModelsPath, "utf8"),
    fs.readFile(deploymentDocPath, "utf8"),
    fs.readFile(enterprisePostgresFoundationPath, "utf8")
  ]);
  const requiredMigrationNames = [
    "002_identity_roster_extensions.sql",
    "005_operational_records.sql",
    "041_validate_roster_classroom_lifecycle_integrity.sql",
    "103_operational_lifecycle_payload_secret_boundary.sql",
    "104_schema_qualify_json_secret_scanner.sql"
  ];
  const requiredMigrationFragments = [
    "enterprise_classrooms_identity_payload_check",
    "btrim(name) <> ''",
    "btrim(grade_level) <> ''",
    "jsonb_typeof(subject_focus) = 'array'",
    "jsonb_typeof(metadata) = 'object'",
    "enterprise_classrooms_lifecycle_timestamp_check",
    "updated_at >= created_at",
    "deleted_at >= created_at",
    "enterprise_operational_records_roster_lifecycle_payload_check",
    "record_type NOT IN",
    "'roster_import_run'",
    "'roster_sync_job'",
    "'roster_sync_run'",
    "'roster_import_issue'",
    "external_key = payload->>'id'",
    "status = payload->>'status'",
    "payload->>'source' IN ('csv', 'sis', 'manual')",
    "payload->>'frequency' IN ('manual', 'hourly', 'daily', 'weekly')",
    "payload->>'issueCount' ~ '^[0-9]+$'",
    "payload->'issue'->>'level' IN ('warning', 'error')",
    "digentra_jsonb_has_sensitive_key(payload)",
    "VALIDATE CONSTRAINT enterprise_operational_records_roster_lifecycle_payload_check"
  ];
  const requiredIdentityWriterFragments = [
    "async function syncClassrooms",
    "INSERT INTO enterprise_classrooms",
    "json(classroom.subjectFocus)",
    "json({",
    "legacyId: classroom.id",
    "await syncClassrooms(client, tenantId, snapshot.classrooms)"
  ];
  const requiredOperationalRecordFragments = [
    "{ field: \"rosterImportIssueQueue\", recordType: \"roster_import_issue\" }",
    "{ field: \"rosterImportRuns\", recordType: \"roster_import_run\" }",
    "{ field: \"rosterSyncJobs\", recordType: \"roster_sync_job\" }",
    "{ field: \"rosterSyncRuns\", recordType: \"roster_sync_run\" }",
    "statusForRecord(payload)",
    "operationalRecordPayloadDigest(payload)"
  ];
  const requiredReadModelFragments = [
    "\"enterprise_classrooms\"",
    "async function readClassrooms",
    "classrooms.subject_focus",
    "WHERE classrooms.tenant_id = $1 AND classrooms.deleted_at IS NULL",
    "classrooms: classroomRows.map((row) => mapClassroom(row, tenantRow.external_key))"
  ];
  const requiredDocFragments = [
    "enterprise_classrooms_identity_payload_check",
    "enterprise_operational_records_roster_lifecycle_payload_check",
    "103_operational_lifecycle_payload_secret_boundary.sql",
    "104_schema_qualify_json_secret_scanner.sql",
    "roster-classroom-lifecycle-integrity-postgres"
  ];
  const missingMigrationNames = requiredMigrationNames.filter(
    (name) => !migrationNames.includes(name)
  );
  const missingMigrationFragments = requiredMigrationFragments.filter(
    (fragment) => !combinedMigrationSql.includes(fragment)
  );
  const missingIdentityWriterFragments = requiredIdentityWriterFragments.filter(
    (fragment) => !identityWritesSource.includes(fragment)
  );
  const missingOperationalRecordFragments = requiredOperationalRecordFragments.filter(
    (fragment) => !operationalRecordsSource.includes(fragment)
  );
  const missingReadModelFragments = requiredReadModelFragments.filter(
    (fragment) => !readModelSource.includes(fragment)
  );
  const missingDocFragments = requiredDocFragments.filter(
    (fragment) =>
      !deploymentDocSource.includes(fragment) && !postgresFoundationSource.includes(fragment)
  );

  if (
    missingMigrationNames.length ||
    missingMigrationFragments.length ||
    missingIdentityWriterFragments.length ||
    missingOperationalRecordFragments.length ||
    missingReadModelFragments.length ||
    missingDocFragments.length
  ) {
    return failed("roster-classroom-lifecycle-integrity-contract", {
      missingDocFragments,
      missingIdentityWriterFragments,
      missingMigrationFragments,
      missingMigrationNames,
      missingOperationalRecordFragments,
      missingReadModelFragments
    });
  }

  return passed("roster-classroom-lifecycle-integrity-contract", {
    constraints: [
      "enterprise_classrooms_identity_payload_check",
      "enterprise_classrooms_lifecycle_timestamp_check",
      "enterprise_operational_records_roster_lifecycle_payload_check"
    ],
    liveGate: "roster-classroom-lifecycle-integrity-postgres",
    migration: "041_validate_roster_classroom_lifecycle_integrity.sql",
    secretBoundaryMigration: "103_operational_lifecycle_payload_secret_boundary.sql",
    secretScannerMigration: "104_schema_qualify_json_secret_scanner.sql",
    recordTypes: [
      "roster_import_issue",
      "roster_import_run",
      "roster_sync_job",
      "roster_sync_run"
    ],
    tables: [
      "enterprise_classrooms",
      "enterprise_operational_records"
    ]
  });
}

async function checkLearningDeliveryLifecycleIntegrityContract(
  migrations: MigrationFile[]
): Promise<ReadinessCheck> {
  const migrationNames = migrations.map((migration) => migration.name);
  const combinedMigrationSql = migrations.map((migration) => migration.upSql).join("\n");
  const [learningWritesSource, readModelSource, deploymentDocSource, postgresFoundationSource] =
    await Promise.all([
      fs.readFile(enterprisePostgresLearningWritesPath, "utf8"),
      fs.readFile(enterprisePostgresReadModelsPath, "utf8"),
      fs.readFile(deploymentDocPath, "utf8"),
      fs.readFile(enterprisePostgresFoundationPath, "utf8")
    ]);
  const requiredMigrationNames = [
    "001_enterprise_foundation.sql",
    "003_learning_external_keys.sql",
    "042_validate_learning_delivery_lifecycle_integrity.sql",
    "055_harden_learning_resource_temporal_integrity.sql",
    "087_import_snapshot_orphan_lifecycle.sql",
    "088_import_snapshot_orphan_active_indexes.sql",
    "089_import_snapshot_integration_active_index.sql",
    "093_learning_json_secret_boundary.sql"
  ];
  const requiredMigrationFragments = [
    "ALTER TABLE enterprise_resources NO FORCE ROW LEVEL SECURITY",
    "ALTER TABLE enterprise_resources FORCE ROW LEVEL SECURITY",
    "enterprise_resource_templates_learning_payload_check",
    "current_version >= 1",
    "jsonb_typeof(template) = 'object'",
    "enterprise_resources_learning_payload_check",
    "input->>'resourceType' = resource_type",
    "external_key = content->>'id'",
    "content ? 'source'",
    "repaired_updated_at",
    "repaired_deleted_at",
    "updated_at >= created_at",
    "deleted_at >= created_at",
    "digentra_enforce_enterprise_resources_temporal_bounds",
    "enterprise_resources_created_at_future_bound",
    "enterprise_assignments_delivery_lifecycle_check",
    "settings ? 'deliveryReadiness'",
    "jsonb_typeof(settings->'studentVisible') = 'boolean'",
    "settings->>'studentCompletionRate' ~ '^(0([.][0-9]+)?|1([.]0+)?)$'",
    "enterprise_student_submissions_review_lifecycle_check",
    "reviewed_at >= submitted_at",
    "reviewed_by_user_id IS NOT NULL",
    "(feedback->>'score')::NUMERIC <= (feedback->>'maxScore')::NUMERIC",
    "VALIDATE CONSTRAINT enterprise_student_submissions_review_lifecycle_check",
    "digentra_jsonb_has_sensitive_key",
    "enterprise_resource_templates_secret_boundary_check",
    "enterprise_resources_secret_boundary_check",
    "enterprise_assignments_secret_boundary_check",
    "enterprise_student_submissions_secret_boundary_check",
    "VALIDATE CONSTRAINT enterprise_resources_secret_boundary_check",
    "rawclaims",
    "webhooksecretconfigured",
    "ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ",
    "enterprise_student_submissions_tenant_active_idx"
  ];
  const requiredLearningWriterFragments = [
    "async function syncResources",
    "async function syncTemplates",
    "async function syncAssignments",
    "async function syncStudentSubmissions",
    "INSERT INTO enterprise_resources",
    "json(resource.input ?? {})",
    "content->>'source' LIKE",
    "INSERT INTO enterprise_assignments",
    "deliveryReadiness: assignment.deliveryReadiness",
    "studentCompletionRate: assignment.studentCompletionRate",
    "INSERT INTO enterprise_student_submissions",
    "deleted_at = NULL",
    "UPDATE enterprise_student_submissions",
    "SET deleted_at = now(), updated_at = now()",
    "responseText: submission.responseText",
    "reviewedAt"
  ];
  const requiredReadModelFragments = [
    "async function readResources",
    "async function readTemplates",
    "async function readAssignments",
    "async function readStudentSubmissions",
    "function mapResource",
    "function mapAssignment",
    "function mapStudentSubmission",
    "assignments.settings",
    "submissions.deleted_at IS NULL",
    "submissions.feedback"
  ];
  const requiredDocFragments = [
    "enterprise_resources_learning_payload_check",
    "enterprise_assignments_delivery_lifecycle_check",
    "enterprise_student_submissions_review_lifecycle_check",
    "learning-delivery-lifecycle-integrity-postgres"
  ];
  const missingMigrationNames = requiredMigrationNames.filter(
    (name) => !migrationNames.includes(name)
  );
  const missingMigrationFragments = requiredMigrationFragments.filter(
    (fragment) => !combinedMigrationSql.includes(fragment)
  );
  const missingLearningWriterFragments = requiredLearningWriterFragments.filter(
    (fragment) => !learningWritesSource.includes(fragment)
  );
  const missingReadModelFragments = requiredReadModelFragments.filter(
    (fragment) => !readModelSource.includes(fragment)
  );
  const missingDocFragments = requiredDocFragments.filter(
    (fragment) =>
      !deploymentDocSource.includes(fragment) && !postgresFoundationSource.includes(fragment)
  );

  if (
    missingMigrationNames.length ||
    missingMigrationFragments.length ||
    missingLearningWriterFragments.length ||
    missingReadModelFragments.length ||
    missingDocFragments.length
  ) {
    return failed("learning-delivery-lifecycle-integrity-contract", {
      missingDocFragments,
      missingLearningWriterFragments,
      missingMigrationFragments,
      missingMigrationNames,
      missingReadModelFragments
    });
  }

  return passed("learning-delivery-lifecycle-integrity-contract", {
    constraints: [
      "enterprise_resource_templates_learning_payload_check",
      "enterprise_resources_learning_payload_check",
      "enterprise_assignments_delivery_lifecycle_check",
      "enterprise_student_submissions_review_lifecycle_check",
      "enterprise_resource_templates_secret_boundary_check",
      "enterprise_resources_secret_boundary_check",
      "enterprise_assignments_secret_boundary_check",
      "enterprise_student_submissions_secret_boundary_check"
    ],
    liveGate: "learning-delivery-lifecycle-integrity-postgres",
    migration: "042_validate_learning_delivery_lifecycle_integrity.sql",
    tables: [
      "enterprise_resource_templates",
      "enterprise_resources",
      "enterprise_assignments",
      "enterprise_student_submissions"
    ]
  });
}

async function checkSessionLifecycleIntegrityContract(
  migrations: MigrationFile[]
): Promise<ReadinessCheck> {
  const migrationNames = migrations.map((migration) => migration.name);
  const combinedMigrationSql = migrations.map((migration) => migration.upSql).join("\n");
  const [
    identityWritesSource,
    importSource,
    operationalRecordsSource,
    readModelSource,
    deploymentDocSource,
    postgresFoundationSource
  ] = await Promise.all([
    fs.readFile(enterprisePostgresIdentityWritesPath, "utf8"),
    fs.readFile(enterpriseStateImportPath, "utf8"),
    fs.readFile(operationalRecordsPath, "utf8"),
    fs.readFile(enterprisePostgresReadModelsPath, "utf8"),
    fs.readFile(deploymentDocPath, "utf8"),
    fs.readFile(enterprisePostgresFoundationPath, "utf8")
  ]);
  const requiredMigrationNames = [
    "001_enterprise_foundation.sql",
    "019_session_policy_exception_record_type.sql",
    "020_session_policy_exception_index.sql",
    "039_validate_session_lifecycle_integrity.sql",
    "103_operational_lifecycle_payload_secret_boundary.sql",
    "104_schema_qualify_json_secret_scanner.sql",
    "058_enterprise_session_token_hash_authority.sql",
    "084_enterprise_sessions_external_key_authority.sql"
  ];
  const requiredMigrationFragments = [
    "ALTER TABLE enterprise_sessions NO FORCE ROW LEVEL SECURITY",
    "ALTER TABLE enterprise_sessions FORCE ROW LEVEL SECURITY",
    "EXCEPTION",
    "enterprise_sessions_external_key_present_check",
    "enterprise_sessions_external_key_unique",
    "enterprise_sessions_identity_present_check",
    "btrim(device_name) <> ''",
    "jsonb_typeof(metadata) = 'object'",
    "enterprise_sessions_time_order_check",
    "last_seen_at >= created_at",
    "expires_at > created_at",
    "revoked_at >= created_at",
    "enterprise_sessions_status_timestamp_check",
    "enterprise_sessions_token_hash_format_check",
    "enterprise_sessions_active_token_hash_idx",
    "token_hash ~ '^sha256:[a-f0-9]{64}$'",
    "status = 'revoked'",
    "status IN ('active', 'expired')",
    "enterprise_session_policy_exception_payload_check",
    "record_type <> 'session_policy_exception_approval'",
    "status = payload->>'status'",
    "external_key = payload->>'id'",
    "payload->>'riskLevel' IN ('medium', 'high', 'critical')",
    "jsonb_array_length(payload->'reasonCodes') > 0",
    "(payload->>'riskScore')::INTEGER BETWEEN 0 AND 100",
    "(payload->>'exceptionTtlHours')::INTEGER BETWEEN 1 AND 168",
    "jsonb_typeof(payload->'privilegedSession') = 'boolean'",
    "jsonb_typeof(payload->'mobileRecoveryRequired') = 'boolean'",
    "payload ? 'exceptionExpiresAt'",
    "digentra_jsonb_has_sensitive_key(payload)",
    "VALIDATE CONSTRAINT enterprise_session_policy_exception_payload_check"
  ];
  const requiredIdentityWriterFragments = [
    "INSERT INTO enterprise_sessions",
    "user_id, external_key, status",
    "created_at, last_seen_at, expires_at, revoked_at, token_hash, metadata",
    "const issuedTokenHash = sessionTokenHashOverride(session.id, options);",
    "token_hash = COALESCE(EXCLUDED.token_hash, enterprise_sessions.token_hash)",
    "sessionTokenHashSource: issuedTokenHash ? \"issued_session_token\" : \"preserved_or_unavailable\"",
    "timestamp(session.lastSeenAt, session.createdAt)",
    "deviceTrustLevel",
    "reauthRequiredAt",
    "legacyId: session.id"
  ];
  const requiredImportFragments = [
    "importSessions",
    "INSERT INTO enterprise_sessions",
    "user_id, external_key, status",
    "created_at, last_seen_at, expires_at, revoked_at, token_hash, metadata",
    "token_hash = COALESCE(EXCLUDED.token_hash, enterprise_sessions.token_hash)",
    "sessionTokenHashSource: \"preserved_or_unavailable\"",
    "timestamp(session.lastSeenAt, session.createdAt)",
    "legacyId: session.id"
  ];
  const requiredOperationalRecordFragments = [
    "{ field: \"sessionPolicyExceptionApprovals\", recordType: \"session_policy_exception_approval\" }",
    "statusForRecord(payload)",
    "dueAtForRecord(payload)",
    "occurredAtForRecord(payload)",
    "operationalRecordPayloadDigest(payload)"
  ];
  const requiredReadModelFragments = [
    "operationalSnapshotField(\"sessionPolicyExceptionApprovals\")",
    "\"enterprise_sessions\"",
    "attachEnterpriseSessionAuthority",
    "sessions.external_key",
    "const sessionExternalKeyAuthority = resolvePostgresTextAuthority(",
    "id: sessionExternalKeyAuthority",
    "sessionId: sessionExternalKeyAuthority",
    "sessions.token_hash",
    "sessions.revoked_at",
    "sessions.metadata",
    "GROUP BY sessions.id, sessions.external_key, users.id, users.external_key, users.email, users.name",
    "ORDER BY sessions.last_seen_at DESC"
  ];
  const requiredDocFragments = [
    "enterprise_sessions_status_timestamp_check",
    "enterprise_session_policy_exception_payload_check",
    "103_operational_lifecycle_payload_secret_boundary.sql",
    "104_schema_qualify_json_secret_scanner.sql",
    "session-lifecycle-integrity-postgres"
  ];
  const missingMigrationNames = requiredMigrationNames.filter(
    (name) => !migrationNames.includes(name)
  );
  const missingMigrationFragments = requiredMigrationFragments.filter(
    (fragment) => !combinedMigrationSql.includes(fragment)
  );
  const missingIdentityWriterFragments = requiredIdentityWriterFragments.filter(
    (fragment) => !identityWritesSource.includes(fragment)
  );
  const missingImportFragments = requiredImportFragments.filter(
    (fragment) => !importSource.includes(fragment)
  );
  const missingOperationalRecordFragments = requiredOperationalRecordFragments.filter(
    (fragment) => !operationalRecordsSource.includes(fragment)
  );
  const missingReadModelFragments = requiredReadModelFragments.filter(
    (fragment) => !readModelSource.includes(fragment)
  );
  const missingDocFragments = requiredDocFragments.filter(
    (fragment) =>
      !deploymentDocSource.includes(fragment) && !postgresFoundationSource.includes(fragment)
  );

  if (
    missingMigrationNames.length ||
    missingMigrationFragments.length ||
    missingIdentityWriterFragments.length ||
    missingImportFragments.length ||
    missingOperationalRecordFragments.length ||
    missingReadModelFragments.length ||
    missingDocFragments.length
  ) {
    return failed("session-lifecycle-integrity-contract", {
      missingDocFragments,
      missingIdentityWriterFragments,
      missingImportFragments,
      missingMigrationFragments,
      missingMigrationNames,
      missingOperationalRecordFragments,
      missingReadModelFragments
    });
  }

  return passed("session-lifecycle-integrity-contract", {
    constraints: [
      "enterprise_sessions_identity_present_check",
      "enterprise_sessions_time_order_check",
      "enterprise_sessions_status_timestamp_check",
      "enterprise_sessions_token_hash_format_check",
      "enterprise_sessions_external_key_present_check",
      "enterprise_session_policy_exception_payload_check"
    ],
    liveGate: "session-lifecycle-integrity-postgres",
    migration: "084_enterprise_sessions_external_key_authority.sql",
    secretBoundaryMigration: "103_operational_lifecycle_payload_secret_boundary.sql",
    secretScannerMigration: "104_schema_qualify_json_secret_scanner.sql",
    tables: [
      "enterprise_sessions",
      "enterprise_operational_records"
    ]
  });
}

async function checkAiModelConfigIntegrityContract(
  migrations: MigrationFile[]
): Promise<ReadinessCheck> {
  const migrationNames = migrations.map((migration) => migration.name);
  const combinedMigrationSql = migrations.map((migration) => migration.upSql).join("\n");
  const [repositorySource, deploymentDocSource, postgresFoundationSource] = await Promise.all([
    fs.readFile(aiJobRepositoryPath, "utf8"),
    fs.readFile(deploymentDocPath, "utf8"),
    fs.readFile(enterprisePostgresFoundationPath, "utf8")
  ]);
  const requiredMigrationNames = [
    "001_enterprise_foundation.sql",
    "038_validate_ai_model_config_integrity.sql",
    "091_ai_model3d_modality.sql",
    "092_validate_ai_model_cost_policy_storage.sql",
    "102_ai_model_config_json_secret_boundary.sql"
  ];
  const requiredMigrationFragments = [
    "enterprise_ai_model_configs_modality_check",
    "'model3d'",
    "enterprise_ai_model_configs_identity_present_check",
    "btrim(provider_key) <> ''",
    "btrim(model_id) <> ''",
    "length(btrim(model_id)) <= 240",
    "btrim(display_name) <> ''",
    "enterprise_ai_model_configs_policy_json_shape_check",
    "jsonb_typeof(capabilities) = 'object'",
    "jsonb_typeof(safety_policy) = 'object'",
    "jsonb_typeof(cost_policy) = 'object'",
    "enterprise_ai_model_configs_approved_policy_evidence_check",
    "status <> 'approved'",
    "safety_policy <> '{}'::JSONB",
    "cost_policy ? 'monthlyBudgetCents'",
    "enterprise_ai_model_configs_cost_policy_numeric_check",
    "NO FORCE ROW LEVEL SECURITY",
    "FORCE ROW LEVEL SECURITY",
    "demo-resource-generator",
    "jsonb_set(",
    "99999999::NUMERIC",
    "cost_policy->>'estimatedCostCents' ~ '^[0-9]+([.][0-9]{1,4})?$'",
    "cost_policy->>'costCentsPerRun' ~ '^[0-9]+([.][0-9]{1,4})?$'",
    "cost_policy->>'monthlyBudgetCents' ~ '^[0-9]+([.][0-9]{1,4})?$'",
    "cost_policy->>'tenantMonthlyBudgetCents' ~ '^[0-9]+([.][0-9]{1,4})?$'",
    "99999999.9999",
    "enterprise_ai_model_configs_secret_boundary_check",
    "digentra_jsonb_has_sensitive_key(capabilities)",
    "digentra_jsonb_has_sensitive_key(safety_policy)",
    "digentra_jsonb_has_sensitive_key(cost_policy)",
    "VALIDATE CONSTRAINT enterprise_ai_model_configs_secret_boundary_check"
  ];
  const requiredRepositoryFragments = [
    "INSERT INTO enterprise_ai_model_configs",
    "tenant_id, provider_key, model_id, display_name, modality, status",
    "capabilities, safety_policy, cost_policy",
    "input.status ?? \"sandbox\"",
    "aiModelPolicyJsonForPersistence(input.capabilities)",
    "aiModelPolicyJsonForPersistence(input.safetyPolicy)",
    "aiModelPolicyJsonForPersistence(input.costPolicy)",
    "costPolicyNumber",
    "AI_COST_POLICY_DECIMAL_STORAGE_PATTERN",
    "Object.prototype.hasOwnProperty.call(policy, key)",
    "must fit NUMERIC(12,4) cents storage",
    "readApprovedAiModelConfig",
    "modelConfig.status !== \"approved\""
  ];
  const requiredDocFragments = [
    "092_validate_ai_model_cost_policy_storage.sql",
    "102_ai_model_config_json_secret_boundary.sql",
    "estimatedCostCents",
    "tenantMonthlyBudgetCents",
    "enterprise_ai_model_configs_secret_boundary_check",
    "ai-model-config-integrity-postgres",
    "enterprise_ai_model_configs_approved_policy_evidence_check"
  ];
  const missingMigrationNames = requiredMigrationNames.filter(
    (name) => !migrationNames.includes(name)
  );
  const missingMigrationFragments = requiredMigrationFragments.filter(
    (fragment) => !combinedMigrationSql.includes(fragment)
  );
  const missingRepositoryFragments = requiredRepositoryFragments.filter(
    (fragment) => !repositorySource.includes(fragment)
  );
  const missingDocFragments = requiredDocFragments.filter(
    (fragment) =>
      !deploymentDocSource.includes(fragment) && !postgresFoundationSource.includes(fragment)
  );

  if (
    missingMigrationNames.length ||
    missingMigrationFragments.length ||
    missingRepositoryFragments.length ||
    missingDocFragments.length
  ) {
    return failed("ai-model-config-integrity-contract", {
      missingDocFragments,
      missingMigrationFragments,
      missingMigrationNames,
      missingRepositoryFragments
    });
  }

  return passed("ai-model-config-integrity-contract", {
    constraints: [
      "enterprise_ai_model_configs_identity_present_check",
      "enterprise_ai_model_configs_policy_json_shape_check",
      "enterprise_ai_model_configs_approved_policy_evidence_check",
      "enterprise_ai_model_configs_cost_policy_numeric_check",
      "enterprise_ai_model_configs_secret_boundary_check"
    ],
    liveGate: "ai-model-config-integrity-postgres",
    migration: "092_validate_ai_model_cost_policy_storage.sql",
    secretBoundaryMigration: "102_ai_model_config_json_secret_boundary.sql",
    table: "enterprise_ai_model_configs"
  });
}

async function checkAiProviderCredentialIntegrityContract(
  migrations: MigrationFile[]
): Promise<ReadinessCheck> {
  const migrationNames = migrations.map((migration) => migration.name);
  const combinedMigrationSql = migrations.map((migration) => migration.upSql).join("\n");
  const [repositorySource, deploymentDocSource, postgresFoundationSource] = await Promise.all([
    fs.readFile(aiJobRepositoryPath, "utf8"),
    fs.readFile(deploymentDocPath, "utf8"),
    fs.readFile(enterprisePostgresFoundationPath, "utf8")
  ]);
  const requiredMigrationNames = [
    "007_ai_provider_governance.sql",
    "013_ai_provider_credential_rotation.sql",
    "029_validate_ai_provider_credential_integrity.sql",
    "030_harden_ai_provider_credential_hash_integrity.sql",
    "096_ai_provider_credential_metadata_secret_boundary.sql",
    "097_ai_provider_credential_metadata_secret_constraint_name.sql"
  ];
  const requiredMigrationFragments = [
    "enterprise_ai_provider_credentials_secret_ref_present",
    "CHECK (btrim(secret_ref) <> '') NOT VALID",
    "enterprise_ai_provider_credentials_encrypted_hash_check",
    "credential_type <> 'encrypted_secret'",
    "secret_hash IS NOT NULL",
    "btrim(secret_hash) <> ''",
    "enterprise_ai_provider_credentials_disabled_at_check",
    "status = 'disabled'",
    "disabled_at IS NOT NULL",
    "status IN ('active', 'rotating')",
    "disabled_at IS NULL",
    "enterprise_ai_provider_credentials_rotation_lineage_check",
    "rotated_from_credential_id IS NULL",
    "rotated_at IS NOT NULL",
    "rotation_reason IS NOT NULL",
    "btrim(rotation_reason) <> ''",
    "enterprise_ai_provider_credentials_json_shape_check",
    "jsonb_typeof(allowed_modalities) = 'array'",
    "jsonb_typeof(metadata) = 'object'",
    "VALIDATE CONSTRAINT enterprise_ai_provider_credentials_json_shape_check",
    "enterprise_ai_provider_credentials_metadata_no_secrets",
    "enterprise_ai_provider_credentials_metadata_secret_boundary_che",
    "digentra_jsonb_has_sensitive_key(metadata)",
    "VALIDATE CONSTRAINT enterprise_ai_provider_credentials_metadata_no_secrets"
  ];
  const requiredRepositoryFragments = [
    "credentialResolutionError",
    "credential.credentialType === \"env\"",
    "credential.credentialType === \"encrypted_secret\" && !credential.secretHash",
    "CASE WHEN $5 = 'disabled' THEN now() ELSE NULL END",
    "disabled_at = CASE",
    "disabled_at = COALESCE(disabled_at, now())",
    "rotated_from_credential_id",
    "allowed_modalities",
    "metadata = metadata || $3::jsonb",
    "enterpriseJsonStringForPostgres(metadata)",
    "enterpriseJsonStringForPostgres({"
  ];
  const requiredDocFragments = [
    "enterprise_ai_provider_credentials_secret_ref_present",
    "enterprise_ai_provider_credentials_metadata_no_secrets",
    "097_ai_provider_credential_metadata_secret_constraint_name.sql",
    "ai-provider-credential-integrity-postgres",
    "enterprise_ai_provider_credentials_json_shape_check"
  ];
  const missingMigrationNames = requiredMigrationNames.filter(
    (name) => !migrationNames.includes(name)
  );
  const missingMigrationFragments = requiredMigrationFragments.filter(
    (fragment) => !combinedMigrationSql.includes(fragment)
  );
  const missingRepositoryFragments = requiredRepositoryFragments.filter(
    (fragment) => !repositorySource.includes(fragment)
  );
  const missingDocFragments = requiredDocFragments.filter(
    (fragment) =>
      !deploymentDocSource.includes(fragment) && !postgresFoundationSource.includes(fragment)
  );

  if (
    missingMigrationNames.length ||
    missingMigrationFragments.length ||
    missingRepositoryFragments.length ||
    missingDocFragments.length
  ) {
    return failed("ai-provider-credential-integrity-contract", {
      missingDocFragments,
      missingMigrationFragments,
      missingMigrationNames,
      missingRepositoryFragments
    });
  }

  return passed("ai-provider-credential-integrity-contract", {
    constraints: [
      "enterprise_ai_provider_credentials_secret_ref_present",
      "enterprise_ai_provider_credentials_encrypted_hash_check",
      "enterprise_ai_provider_credentials_disabled_at_check",
      "enterprise_ai_provider_credentials_rotation_lineage_check",
      "enterprise_ai_provider_credentials_json_shape_check",
      "enterprise_ai_provider_credentials_metadata_no_secrets"
    ],
    liveGate: "ai-provider-credential-integrity-postgres",
    migration: "030_harden_ai_provider_credential_hash_integrity.sql",
    prerequisiteMigration: "029_validate_ai_provider_credential_integrity.sql",
    secretBoundaryMigration: "097_ai_provider_credential_metadata_secret_constraint_name.sql",
    table: "enterprise_ai_provider_credentials"
  });
}

async function checkAiBudgetLedgerIntegrityContract(
  migrations: MigrationFile[]
): Promise<ReadinessCheck> {
  const migrationNames = migrations.map((migration) => migration.name);
  const combinedMigrationSql = migrations.map((migration) => migration.upSql).join("\n");
  const [repositorySource, deploymentDocSource, postgresFoundationSource] = await Promise.all([
    fs.readFile(aiJobRepositoryPath, "utf8"),
    fs.readFile(deploymentDocPath, "utf8"),
    fs.readFile(enterprisePostgresFoundationPath, "utf8")
  ]);
  const requiredMigrationNames = [
    "007_ai_provider_governance.sql",
    "031_validate_ai_budget_ledger_integrity.sql",
    "091_ai_model3d_modality.sql"
  ];
  const requiredMigrationFragments = [
    "enterprise_ai_budget_ledger_modality_check",
    "'model3d'",
    "enterprise_ai_budget_ledger_period_order_check",
    "period_start <= period_end",
    "enterprise_ai_budget_ledger_identity_present_check",
    "btrim(provider_key) <> ''",
    "btrim(model_id) <> ''",
    "enterprise_ai_budget_ledger_metadata_object_check",
    "jsonb_typeof(metadata) = 'object'",
    "enterprise_ai_budget_ledger_released_amount_check",
    "status <> 'released'",
    "amount_cents = 0",
    "VALIDATE CONSTRAINT enterprise_ai_budget_ledger_released_amount_check"
  ];
  const requiredRepositoryFragments = [
    "reserveAiBudget",
    "INSERT INTO enterprise_ai_budget_ledger",
    "status = 'reserved'",
    "period_start = EXCLUDED.period_start",
    "period_end = EXCLUDED.period_end",
    "commitAiBudget",
    "SET status = 'committed'",
    "amount_cents = COALESCE($2, amount_cents)",
    "releaseAiBudget",
    "SET status = 'released'",
    "amount_cents = 0",
    "readAiBudgetUsage",
    "COALESCE(SUM(amount_cents) FILTER (WHERE status = 'committed'), 0)",
    "COALESCE(SUM(amount_cents) FILTER (WHERE status = 'reserved'), 0)"
  ];
  const requiredDocFragments = [
    "enterprise_ai_budget_ledger_period_order_check",
    "ai-budget-ledger-integrity-postgres",
    "enterprise_ai_budget_ledger_released_amount_check"
  ];
  const missingMigrationNames = requiredMigrationNames.filter(
    (name) => !migrationNames.includes(name)
  );
  const missingMigrationFragments = requiredMigrationFragments.filter(
    (fragment) => !combinedMigrationSql.includes(fragment)
  );
  const missingRepositoryFragments = requiredRepositoryFragments.filter(
    (fragment) => !repositorySource.includes(fragment)
  );
  const missingDocFragments = requiredDocFragments.filter(
    (fragment) =>
      !deploymentDocSource.includes(fragment) && !postgresFoundationSource.includes(fragment)
  );

  if (
    missingMigrationNames.length ||
    missingMigrationFragments.length ||
    missingRepositoryFragments.length ||
    missingDocFragments.length
  ) {
    return failed("ai-budget-ledger-integrity-contract", {
      missingDocFragments,
      missingMigrationFragments,
      missingMigrationNames,
      missingRepositoryFragments
    });
  }

  return passed("ai-budget-ledger-integrity-contract", {
    constraints: [
      "enterprise_ai_budget_ledger_period_order_check",
      "enterprise_ai_budget_ledger_identity_present_check",
      "enterprise_ai_budget_ledger_metadata_object_check",
      "enterprise_ai_budget_ledger_released_amount_check"
    ],
    liveGate: "ai-budget-ledger-integrity-postgres",
    migration: "031_validate_ai_budget_ledger_integrity.sql",
    table: "enterprise_ai_budget_ledger"
  });
}

async function checkAiGenerationJobIntegrityContract(
  migrations: MigrationFile[]
): Promise<ReadinessCheck> {
  const migrationNames = migrations.map((migration) => migration.name);
  const combinedMigrationSql = migrations.map((migration) => migration.upSql).join("\n");
  const [
    repositorySource,
    pipelineSource,
    governanceMirrorSource,
    deploymentDocSource,
    postgresFoundationSource
  ] =
    await Promise.all([
      fs.readFile(aiJobRepositoryPath, "utf8"),
      fs.readFile(aiJobPipelinePath, "utf8"),
      fs.readFile(enterprisePostgresGovernanceWritesPath, "utf8"),
      fs.readFile(deploymentDocPath, "utf8"),
      fs.readFile(enterprisePostgresFoundationPath, "utf8")
    ]);
  const requiredMigrationNames = [
    "001_enterprise_foundation.sql",
    "032_validate_ai_generation_job_integrity.sql",
    "095_ai_generation_job_json_secret_boundary.sql"
  ];
  const requiredMigrationFragments = [
    "enterprise_ai_generation_jobs_identity_present_check",
    "btrim(provider_key) <> ''",
    "btrim(model_id) <> ''",
    "enterprise_ai_generation_jobs_json_shape_check",
    "jsonb_typeof(input) = 'object'",
    "jsonb_typeof(output) = 'object'",
    "jsonb_typeof(metadata) = 'object'",
    "enterprise_ai_generation_jobs_cost_latency_nonnegative_check",
    "cost_cents IS NULL OR cost_cents >= 0",
    "latency_ms IS NULL OR latency_ms >= 0",
    "enterprise_ai_generation_jobs_terminal_completed_check",
    "status IN ('succeeded', 'failed', 'cancelled')",
    "completed_at IS NOT NULL",
    "status IN ('queued', 'running')",
    "completed_at IS NULL",
    "enterprise_ai_generation_jobs_completed_after_created_check",
    "completed_at >= created_at",
    "VALIDATE CONSTRAINT enterprise_ai_generation_jobs_completed_after_created_check",
    "enterprise_ai_generation_jobs_secret_boundary_check",
    "digentra_jsonb_has_sensitive_key(input)",
    "digentra_jsonb_has_sensitive_key(output)",
    "digentra_jsonb_has_sensitive_key(metadata)",
    "VALIDATE CONSTRAINT enterprise_ai_generation_jobs_secret_boundary_check"
  ];
  const requiredRepositoryFragments = [
    "createQueuedAiGenerationJob",
    "INSERT INTO enterprise_ai_generation_jobs",
    "VALUES ($1, $2, $3, $4, 'queued'",
    "prompt_hash, input, metadata",
    "markAiGenerationJobSubmitted",
    "status = $2",
    "external_request_id = $3",
    "external_gateway_request_id = $4",
    "completeAiGenerationJob",
    "output = $3",
    "cost_cents = COALESCE($5, cost_cents)",
    "latency_ms = COALESCE($6, latency_ms)",
    "completed_at = now()",
    "markAiGenerationJobFailed",
    "SET status = 'failed'",
    "error_message = $2",
    "completed_at = CASE WHEN $2 IN ('succeeded', 'failed', 'cancelled') THEN now() ELSE completed_at END"
  ];
  const requiredPipelineFragments = [
    "submitEnterpriseAiGenerationJob",
    "const submittedJob = await markAiGenerationJobSubmitted",
    "submissionWithFailover.result",
    "await completeAiGenerationJob",
    "await markAiGenerationJobFailed"
  ];
  const requiredGovernanceMirrorFragments = [
    "syncAiSafetyEvaluations",
    "enterpriseJsonStringForPostgres",
    "created_at = LEAST(enterprise_ai_generation_jobs.created_at, EXCLUDED.created_at)",
    "completed_at = GREATEST(",
    "LEAST(enterprise_ai_generation_jobs.created_at, EXCLUDED.created_at)"
  ];
  const requiredDocFragments = [
    "enterprise_ai_generation_jobs_terminal_completed_check",
    "enterprise_ai_generation_jobs_secret_boundary_check",
    "095_ai_generation_job_json_secret_boundary.sql",
    "ai-generation-job-integrity-postgres",
    "enterprise_ai_generation_jobs_json_shape_check"
  ];
  const missingMigrationNames = requiredMigrationNames.filter(
    (name) => !migrationNames.includes(name)
  );
  const missingMigrationFragments = requiredMigrationFragments.filter(
    (fragment) => !combinedMigrationSql.includes(fragment)
  );
  const missingRepositoryFragments = requiredRepositoryFragments.filter(
    (fragment) => !repositorySource.includes(fragment)
  );
  const missingPipelineFragments = requiredPipelineFragments.filter(
    (fragment) => !pipelineSource.includes(fragment)
  );
  const missingGovernanceMirrorFragments = requiredGovernanceMirrorFragments.filter(
    (fragment) => !governanceMirrorSource.includes(fragment)
  );
  const missingDocFragments = requiredDocFragments.filter(
    (fragment) =>
      !deploymentDocSource.includes(fragment) && !postgresFoundationSource.includes(fragment)
  );

  if (
    missingMigrationNames.length ||
    missingMigrationFragments.length ||
    missingRepositoryFragments.length ||
    missingPipelineFragments.length ||
    missingGovernanceMirrorFragments.length ||
    missingDocFragments.length
  ) {
    return failed("ai-generation-job-integrity-contract", {
      missingDocFragments,
      missingGovernanceMirrorFragments,
      missingMigrationFragments,
      missingMigrationNames,
      missingPipelineFragments,
      missingRepositoryFragments
    });
  }

  return passed("ai-generation-job-integrity-contract", {
    constraints: [
      "enterprise_ai_generation_jobs_identity_present_check",
      "enterprise_ai_generation_jobs_json_shape_check",
      "enterprise_ai_generation_jobs_cost_latency_nonnegative_check",
      "enterprise_ai_generation_jobs_terminal_completed_check",
      "enterprise_ai_generation_jobs_completed_after_created_check",
      "enterprise_ai_generation_jobs_secret_boundary_check"
    ],
    liveGate: "ai-generation-job-integrity-postgres",
    migration: "032_validate_ai_generation_job_integrity.sql",
    secretBoundaryMigration: "095_ai_generation_job_json_secret_boundary.sql",
    table: "enterprise_ai_generation_jobs"
  });
}

async function checkMediaAssetIntegrityContract(
  migrations: MigrationFile[]
): Promise<ReadinessCheck> {
  const migrationNames = migrations.map((migration) => migration.name);
  const combinedMigrationSql = migrations.map((migration) => migration.upSql).join("\n");
  const [repositorySource, mediaStorageSmokeSource, deploymentDocSource, postgresFoundationSource] =
    await Promise.all([
      fs.readFile(aiJobRepositoryPath, "utf8"),
      fs.readFile(enterpriseAiMediaStorageSmokePath, "utf8"),
      fs.readFile(deploymentDocPath, "utf8"),
      fs.readFile(enterprisePostgresFoundationPath, "utf8")
    ]);
  const requiredMigrationNames = [
    "001_enterprise_foundation.sql",
    "033_backfill_media_asset_checksum_integrity.sql",
    "034_validate_media_asset_integrity.sql"
  ];
  const requiredMigrationFragments = [
    "legacy-media-asset-checksum",
    "digest(",
    "ALTER TABLE enterprise_media_assets NO FORCE ROW LEVEL SECURITY",
    "ALTER TABLE enterprise_media_assets FORCE ROW LEVEL SECURITY",
    "enterprise_media_assets_identity_present_check",
    "btrim(storage_key) <> ''",
    "btrim(content_type) <> ''",
    "enterprise_media_assets_byte_size_nonnegative_check",
    "byte_size IS NULL OR byte_size >= 0",
    "enterprise_media_assets_checksum_sha256_check",
    "checksum IS NULL OR checksum ~ '^[a-f0-9]{64}$'",
    "enterprise_media_assets_metadata_object_check",
    "jsonb_typeof(metadata) = 'object'",
    "enterprise_media_assets_lifecycle_deleted_at_check",
    "status = 'deleted'",
    "deleted_at IS NOT NULL",
    "status IN ('available', 'quarantined')",
    "deleted_at IS NULL",
    "VALIDATE CONSTRAINT enterprise_media_assets_lifecycle_deleted_at_check"
  ];
  const requiredRepositoryFragments = [
    "canonicalSha256Checksum",
    "explicit?.match(/^[a-f0-9]{64}$/)",
    "INSERT INTO enterprise_media_assets",
    "storage_key, content_type, byte_size, checksum, status, metadata",
    "VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'available', $9)",
    "checksum = EXCLUDED.checksum",
    "status = 'available'",
    "deleted_at = NULL",
    "SET status = 'quarantined'",
    "SET status = 'deleted'",
    "deleted_at = now()"
  ];
  const requiredSmokeFragments = [
    "function sha256(value)",
    "sha256(marker)"
  ];
  const requiredDocFragments = [
    "enterprise_media_assets_lifecycle_deleted_at_check",
    "media-asset-integrity-postgres",
    "enterprise_media_assets_checksum_sha256_check"
  ];
  const missingMigrationNames = requiredMigrationNames.filter(
    (name) => !migrationNames.includes(name)
  );
  const missingMigrationFragments = requiredMigrationFragments.filter(
    (fragment) => !combinedMigrationSql.includes(fragment)
  );
  const missingRepositoryFragments = requiredRepositoryFragments.filter(
    (fragment) => !repositorySource.includes(fragment)
  );
  const missingSmokeFragments = requiredSmokeFragments.filter(
    (fragment) => !mediaStorageSmokeSource.includes(fragment)
  );
  const missingDocFragments = requiredDocFragments.filter(
    (fragment) =>
      !deploymentDocSource.includes(fragment) && !postgresFoundationSource.includes(fragment)
  );

  if (
    missingMigrationNames.length ||
    missingMigrationFragments.length ||
    missingRepositoryFragments.length ||
    missingSmokeFragments.length ||
    missingDocFragments.length
  ) {
    return failed("media-asset-integrity-contract", {
      missingDocFragments,
      missingMigrationFragments,
      missingMigrationNames,
      missingRepositoryFragments,
      missingSmokeFragments
    });
  }

  return passed("media-asset-integrity-contract", {
    constraints: [
      "enterprise_media_assets_identity_present_check",
      "enterprise_media_assets_byte_size_nonnegative_check",
      "enterprise_media_assets_checksum_sha256_check",
      "enterprise_media_assets_metadata_object_check",
      "enterprise_media_assets_lifecycle_deleted_at_check"
    ],
    liveGate: "media-asset-integrity-postgres",
    migration: "034_validate_media_asset_integrity.sql",
    prerequisiteMigration: "033_backfill_media_asset_checksum_integrity.sql",
    table: "enterprise_media_assets"
  });
}

function checkConcurrentIndexSafety(migrations: MigrationFile[]): ReadinessCheck {
  const concurrentIndexPattern = /\b(?:CREATE|DROP)\s+INDEX\s+CONCURRENTLY\b/gi;
  const concurrentIndexCount = (sql: string | undefined) =>
    [...(sql ?? "").matchAll(concurrentIndexPattern)].length;
  const unsafeMigrations = migrations
    .filter(
      (migration) =>
        !migration.noTransaction &&
        (concurrentIndexCount(migration.upSql) > 0 ||
          concurrentIndexCount(migration.downSql) > 0)
    )
    .map((migration) => migration.name);
  const multiStatementMigrations = migrations
    .filter(
      (migration) =>
        migration.noTransaction &&
        (concurrentIndexCount(migration.upSql) > 1 ||
          concurrentIndexCount(migration.downSql) > 1)
    )
    .map((migration) => ({
      downConcurrentIndexes: concurrentIndexCount(migration.downSql),
      migration: migration.name,
      upConcurrentIndexes: concurrentIndexCount(migration.upSql)
    }));

  if (unsafeMigrations.length || multiStatementMigrations.length) {
    return failed("migration-concurrent-index-safety", {
      multiStatementMigrations,
      unsafeMigrations
    });
  }

  return passed("migration-concurrent-index-safety", {
    concurrentIndexMigrations: migrations
      .filter(
        (migration) =>
          concurrentIndexCount(migration.upSql) > 0 ||
          concurrentIndexCount(migration.downSql) > 0
      )
      .map((migration) => migration.name)
  });
}

function extractTableDefinitions(migrations: MigrationFile[]): TableDefinition[] {
  const tablePattern =
    /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([\s\S]*?)\);/gi;
  const tables: TableDefinition[] = [];

  for (const migration of migrations) {
    for (const match of migration.upSql.matchAll(tablePattern)) {
      tables.push({
        body: match[2],
        migration: migration.name,
        name: match[1]
      });
    }
  }

  return tables;
}

function tenantScopedTablesFromDefinitions(tables: TableDefinition[]): string[] {
  return tables
    .filter((table) => table.name === "enterprise_tenants" || /\btenant_id\b/i.test(table.body))
    .map((table) => table.name)
    .sort();
}

function checkRlsCoverage(
  migrations: MigrationFile[],
  tenantScopedTables: string[]
): ReadinessCheck {
  const combinedSql = migrations.map((migration) => migration.upSql).join("\n");
  const rlsEnabledTables = new Set(
    [...combinedSql.matchAll(/ALTER\s+TABLE\s+([a-zA-Z_][a-zA-Z0-9_]*)\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY/gi)]
      .map((match) => match[1])
  );
  const forceRlsTables = new Set(
    [...combinedSql.matchAll(/ALTER\s+TABLE\s+([a-zA-Z_][a-zA-Z0-9_]*)\s+FORCE\s+ROW\s+LEVEL\s+SECURITY/gi)]
      .map((match) => match[1])
  );
  const policyTables = new Set(
    [...combinedSql.matchAll(/CREATE\s+POLICY\s+[a-zA-Z_][a-zA-Z0-9_]*\s+ON\s+([a-zA-Z_][a-zA-Z0-9_]*)/gi)]
      .map((match) => match[1])
  );
  const missingRls = tenantScopedTables.filter((table) => !rlsEnabledTables.has(table));
  const missingForceRls = tenantScopedTables.filter((table) => !forceRlsTables.has(table));
  const missingPolicies = tenantScopedTables.filter((table) => !policyTables.has(table));

  if (missingRls.length || missingForceRls.length || missingPolicies.length) {
    return failed("migration-rls-coverage", {
      missingForceRls,
      missingPolicies,
      missingRls,
      tenantScopedTables
    });
  }

  return passed("migration-rls-coverage", {
    tenantScopedTables
  });
}

function checkOperationalRecordCoverage(): ReadinessCheck {
  const collectionFields = OPERATIONAL_COLLECTION_DEFINITIONS.map((definition) =>
    String(definition.field)
  );
  const singletonFields = OPERATIONAL_SINGLETON_DEFINITIONS.map((definition) =>
    String(definition.field)
  );
  const missingCollections = requiredOperationalCollectionFields.filter(
    (field) => !collectionFields.includes(field)
  );
  const missingSingletons = requiredOperationalSingletonFields.filter(
    (field) => !singletonFields.includes(field)
  );

  if (missingCollections.length || missingSingletons.length) {
    return failed("operational-record-coverage", {
      missingCollections,
      missingSingletons
    });
  }

  return passed("operational-record-coverage", {
    collections: collectionFields.length,
    requiredCollections: requiredOperationalCollectionFields.length,
    requiredSingletons: requiredOperationalSingletonFields.length,
    singletons: singletonFields.length
  });
}

async function enterpriseSnapshotFields(): Promise<string[]> {
  const source = await fs.readFile(enterpriseTypesPath, "utf8");
  const interfaceMatch = source.match(/export\s+interface\s+EnterpriseSnapshot\s*\{([\s\S]*?)\n\}/);
  const interfaceBody = interfaceMatch?.[1];

  if (!interfaceBody) {
    throw new Error("EnterpriseSnapshot interface could not be found.");
  }

  return [...interfaceBody.matchAll(/^\s+([a-zA-Z_][a-zA-Z0-9_]*)\??:/gm)]
    .map((match) => match[1])
    .sort();
}

async function checkPostgresReadModelCoverage(
  tableDefinitions: TableDefinition[]
): Promise<ReadinessCheck> {
  const snapshotFields = await enterpriseSnapshotFields();
  const snapshotCoverageFields = POSTGRES_SNAPSHOT_READ_MODEL_COVERAGE
    .map((coverage) => String(coverage.field))
    .sort();
  const duplicateCoverageFields = unique(
    snapshotCoverageFields.filter(
      (field, index) => snapshotCoverageFields.indexOf(field) !== index
    )
  );
  const missingSnapshotFields = snapshotFields.filter(
    (field) => !snapshotCoverageFields.includes(field)
  );
  const unknownCoverageFields = snapshotCoverageFields.filter(
    (field) => !snapshotFields.includes(field)
  );
  const migrationTables = new Set(tableDefinitions.map((table) => table.name));
  const sourceTables = unique([
    ...POSTGRES_SNAPSHOT_READ_MODEL_COVERAGE.flatMap((coverage) => coverage.sourceTables),
    ...POSTGRES_AUXILIARY_READ_MODEL_COVERAGE.flatMap((coverage) => coverage.sourceTables)
  ]).sort();
  const missingSourceTables = sourceTables.filter((table) => !migrationTables.has(table));
  const operationalFields = [
    ...OPERATIONAL_COLLECTION_DEFINITIONS,
    ...OPERATIONAL_SINGLETON_DEFINITIONS
  ].map((definition) => String(definition.field));
  const operationalCoverageFields = POSTGRES_SNAPSHOT_READ_MODEL_COVERAGE
    .filter((coverage) => coverage.sourceKind === "operational_record")
    .map((coverage) => String(coverage.field));
  const missingOperationalFields = operationalFields.filter(
    (field) => !operationalCoverageFields.includes(field)
  );
  const unknownOperationalCoverageFields = operationalCoverageFields.filter(
    (field) => !operationalFields.includes(field)
  );

  if (
    duplicateCoverageFields.length ||
    missingSnapshotFields.length ||
    unknownCoverageFields.length ||
    missingSourceTables.length ||
    missingOperationalFields.length ||
    unknownOperationalCoverageFields.length
  ) {
    return failed("postgres-read-model-coverage", {
      duplicateCoverageFields,
      missingOperationalFields,
      missingSnapshotFields,
      missingSourceTables,
      unknownCoverageFields,
      unknownOperationalCoverageFields
    });
  }

  return passed("postgres-read-model-coverage", {
    auxiliaryReadModels: POSTGRES_AUXILIARY_READ_MODEL_COVERAGE.length,
    operationalFields: operationalCoverageFields.length,
    snapshotFields: snapshotCoverageFields.length,
    sourceTables: sourceTables.length
  });
}

export async function buildStaticDatabaseReadiness(): Promise<StaticDatabaseReadiness> {
  const migrations = await loadMigrationFiles();
  const tableDefinitions = extractTableDefinitions(migrations);
  const tenantScopedTables = tenantScopedTablesFromDefinitions(tableDefinitions);

  return {
    checks: [
      checkMigrationOrder(migrations),
      checkMigrationDownSql(migrations),
      checkMigrationChecksums(migrations),
      checkMigrationExecutableSqlUniqueness(migrations),
      await checkMigrationRunnerFailureSafetyContract(),
      await checkDatabaseOperationsRunbook(migrations),
      await checkProductionRoleBootstrapContract(),
      await checkLogicalBackupContract(),
      await checkLogicalRestoreDrillContract(),
      await checkDatabaseOperationsEvidenceContract(),
      await checkAiOperationsEvidenceContract(migrations),
      await checkDataGovernanceLifecycleContract(migrations),
      await checkOperationalRecordPayloadIntegrityContract(migrations),
      await checkOperationalRecordLifecycleIntegrityContract(migrations),
      await checkAuditLogAppendOnlyContract(migrations),
      await checkCoreFoundationIntegrityContract(migrations),
      await checkTenantRelationshipIntegrityContract(migrations),
      await checkStateImportProjectionAtomicityContract(),
      await checkTransientDataRetentionContract(migrations),
      await checkApiIdempotencyRequestHashContract(migrations),
      await checkOutboxDispatchStateContract(migrations),
      await checkOutboxSmokeTenantHygieneContract(migrations),
      await checkWebhookEventIntegrityContract(migrations),
      await checkPolicyDecisionIntegrityContract(migrations),
      await checkIntegrationIntegrityContract(migrations),
      await checkIdentityAccessLifecycleIntegrityContract(migrations),
      await checkRosterClassroomLifecycleIntegrityContract(migrations),
      await checkLearningDeliveryLifecycleIntegrityContract(migrations),
      await checkSessionLifecycleIntegrityContract(migrations),
      await checkAiModelConfigIntegrityContract(migrations),
      await checkAiProviderCredentialIntegrityContract(migrations),
      await checkAiBudgetLedgerIntegrityContract(migrations),
      await checkAiGenerationJobIntegrityContract(migrations),
      await checkMediaAssetIntegrityContract(migrations),
      checkTenantRelationshipForeignKeyIndexCoverageContract(migrations),
      checkCriticalTenantQueryPerformanceContract(migrations),
      checkConcurrentIndexSafety(migrations),
      checkRlsCoverage(migrations, tenantScopedTables),
      checkOperationalRecordCoverage(),
      await checkPostgresReadModelCoverage(tableDefinitions)
    ],
    migrationCount: migrations.length,
    tenantScopedTables
  };
}

async function readLiveDatabaseIdentity(client: PoolClient) {
  const result = await client.query<{
    database_name: string;
    user_name: string;
    version: string;
  }>(
    `
      SELECT
        current_database() AS database_name,
        current_user AS user_name,
        version() AS version
    `
  );

  return result.rows[0];
}

async function checkLiveMigrationStatus(applyMigrations: boolean): Promise<ReadinessCheck> {
  const appliedResult = applyMigrations ? await migrateToLatest() : undefined;
  const status = await migrationStatus();
  const pending = status.filter((migration) => migration.status !== "applied");

  if (pending.length) {
    return failed("live-migration-status", {
      appliedBeforeCheck: appliedResult,
      pending
    });
  }

  return passed("live-migration-status", {
    appliedBeforeCheck: appliedResult,
    total: status.length
  });
}

async function checkProductionRoleBootstrapReconciliation(): Promise<ReadinessCheck> {
  if (!process.env.DATABASE_ROLE_DRILL_URL?.trim()) {
    return envFlagEnabled("REQUIRE_DB_ROLE_DRILL") || isProductionMode()
      ? failed("production-role-bootstrap-reconciliation", {
          reason:
            "DATABASE_ROLE_DRILL_URL is required to reconcile production grants after migrations."
        })
      : skipped("production-role-bootstrap-reconciliation", {
          reason:
            "DATABASE_ROLE_DRILL_URL is not configured for this non-production live check."
        });
  }

  return withRoleDrillPostgresClient(async (client) => {
    try {
      const bootstrapSql = await fs.readFile(productionRoleBootstrapPath, "utf8");
      const missingBootstrapFragments = [
        "CREATE ROLE digentra_role_drill",
        "GRANT CONNECT, CREATE ON DATABASE digentra_classroom TO digentra_role_drill WITH GRANT OPTION"
      ].filter((fragment) => !bootstrapSql.includes(fragment));

      if (missingBootstrapFragments.length) {
        return failed("production-role-bootstrap-reconciliation", {
          missingBootstrapFragments,
          roleBootstrapSql: "server/db/production-role-bootstrap.sql"
        });
      }

      const grantResult = await client.query<{
        owner_can_create_database: boolean;
        owner_can_create_public_schema: boolean;
        role_drill_can_grant_connect: boolean;
        role_drill_can_grant_create: boolean;
      }>(
        `
          SELECT
            has_database_privilege('digentra_owner', current_database(), 'CREATE')
              AS owner_can_create_database,
            has_schema_privilege('digentra_owner', 'public', 'CREATE')
              AS owner_can_create_public_schema,
            has_database_privilege(current_user, current_database(), 'CONNECT WITH GRANT OPTION')
              AS role_drill_can_grant_connect,
            has_database_privilege(current_user, current_database(), 'CREATE WITH GRANT OPTION')
              AS role_drill_can_grant_create
        `
      );
      const grants = grantResult.rows[0];

      if (
        !grants?.owner_can_create_database ||
        !grants.owner_can_create_public_schema ||
        !grants.role_drill_can_grant_connect ||
        !grants.role_drill_can_grant_create
      ) {
        return failed("production-role-bootstrap-reconciliation", {
          connectionSource: roleDrillConnectionSource(),
          grants,
          reason: "Production role bootstrap grants are not reconciled."
        });
      }

      const policyResult = await client.query<{ policy_count: string; table_count: string }>(
        `
          WITH rls_tables AS (
            SELECT c.oid
            FROM pg_class c
            JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'public'
              AND c.relkind IN ('r', 'p')
              AND c.relrowsecurity
              AND (c.relname LIKE 'enterprise_%' OR c.relname LIKE 'digentra_%')
          )
          SELECT
            COUNT(*)::TEXT AS table_count,
            COUNT(p.oid)::TEXT AS policy_count
          FROM rls_tables t
          LEFT JOIN pg_policy p
            ON p.polrelid = t.oid
            AND p.polname = 'digentra_backup_full_logical_backup_select'
        `
      );
      const counts = policyResult.rows[0];
      const tableCount = Number.parseInt(counts?.table_count ?? "0", 10) || 0;
      const policyCount = Number.parseInt(counts?.policy_count ?? "0", 10) || 0;

      if (tableCount !== policyCount) {
        return failed("production-role-bootstrap-reconciliation", {
          backupPolicyCount: policyCount,
          connectionSource: roleDrillConnectionSource(),
          rlsTableCount: tableCount
        });
      }

      return passed("production-role-bootstrap-reconciliation", {
        backupPolicyCount: policyCount,
        connectionSource: roleDrillConnectionSource(),
        reconciliationMode: "admin-bootstrap-state-verified",
        roleBootstrapSql: "server/db/production-role-bootstrap.sql",
        rlsTableCount: tableCount
      });
    } catch (error) {
      return failed("production-role-bootstrap-reconciliation", {
        connectionSource: roleDrillConnectionSource(),
        error: error instanceof Error ? error.message : String(error)
      });
    }
  });
}

async function checkLiveRlsCoverage(tenantScopedTables: string[]): Promise<ReadinessCheck> {
  return withPostgresClient(async (client) => {
    const result = await client.query<{
      force_rls_enabled: boolean;
      policy_count: string;
      rls_enabled: boolean;
      table_name: string;
    }>(
      `
        SELECT
          c.relname AS table_name,
          c.relforcerowsecurity AS force_rls_enabled,
          c.relrowsecurity AS rls_enabled,
          COUNT(p.policyname)::TEXT AS policy_count
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        LEFT JOIN pg_policies p ON p.schemaname = n.nspname AND p.tablename = c.relname
        WHERE n.nspname = 'public'
          AND c.relkind = 'r'
          AND c.relname = ANY($1)
        GROUP BY c.relname, c.relrowsecurity, c.relforcerowsecurity
        ORDER BY c.relname
      `,
      [tenantScopedTables]
    );
    const tableMap = new Map(result.rows.map((row) => [row.table_name, row]));
    const missingTables = tenantScopedTables.filter((table) => !tableMap.has(table));
    const missingRls = result.rows
      .filter((row) => !row.rls_enabled)
      .map((row) => row.table_name);
    const missingForceRls = result.rows
      .filter((row) => !row.force_rls_enabled)
      .map((row) => row.table_name);
    const missingPolicies = result.rows
      .filter((row) => Number(row.policy_count) < 1)
      .map((row) => row.table_name);

    if (
      missingTables.length ||
      missingRls.length ||
      missingForceRls.length ||
      missingPolicies.length
    ) {
      return failed("live-rls-catalog", {
        missingForceRls,
        missingPolicies,
        missingRls,
        missingTables
      });
    }

    return passed("live-rls-catalog", {
      forceRlsTables: result.rows.filter((row) => row.force_rls_enabled).length,
      tenantScopedTables: tenantScopedTables.length
    });
  });
}

async function checkLiveDatabaseRoleContract(
  tenantScopedTables: string[]
): Promise<ReadinessCheck> {
  const expectedRuntimeRole = process.env.DB_RUNTIME_ROLE?.trim();
  const productionMode =
    process.env.APP_ENV === "production" || process.env.NODE_ENV === "production";

  if (!expectedRuntimeRole) {
    return productionMode
      ? failed("live-database-role-contract", {
          reason: "DB_RUNTIME_ROLE is required for production database readiness."
        })
      : skipped("live-database-role-contract", {
          reason: "DB_RUNTIME_ROLE is not configured for this non-production live check."
        });
  }

  return withPostgresClient(async (client) => {
    const roleResult = await client.query<{
      current_user: string;
      rolbypassrls: boolean;
      rolcreaterole: boolean;
      rolsuper: boolean;
    }>(
      `
        SELECT current_user, rolsuper, rolbypassrls, rolcreaterole
        FROM pg_roles
        WHERE rolname = current_user
      `
    );
    const role = roleResult.rows[0];

    if (!role) {
      return failed("live-database-role-contract", {
        expectedRuntimeRole,
        reason: "Current PostgreSQL role could not be inspected."
      });
    }

    const ownershipResult = await client.query<{
      owner_name: string;
      relforcerowsecurity: boolean;
      table_name: string;
    }>(
      `
        SELECT
          c.relname AS table_name,
          pg_get_userbyid(c.relowner) AS owner_name,
          c.relforcerowsecurity
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relkind = 'r'
          AND c.relname = ANY($1)
        ORDER BY c.relname
      `,
      [tenantScopedTables]
    );
    const ownedTenantTablesWithoutForceRls = ownershipResult.rows
      .filter(
        (table) =>
          table.owner_name === role.current_user && !table.relforcerowsecurity
      )
      .map((table) => table.table_name);
    const failures = [
      role.current_user === expectedRuntimeRole ? undefined : "runtime-role-mismatch",
      role.rolsuper ? "runtime-role-is-superuser" : undefined,
      role.rolbypassrls ? "runtime-role-bypasses-rls" : undefined,
      role.rolcreaterole ? "runtime-role-can-create-roles" : undefined,
      ownedTenantTablesWithoutForceRls.length
        ? "runtime-role-owns-tenant-tables-without-force-rls"
        : undefined
    ].filter(Boolean);

    if (failures.length) {
      return failed("live-database-role-contract", {
        currentUser: role.current_user,
        expectedRuntimeRole,
        failures,
        ownedTenantTablesWithoutForceRls,
        rolbypassrls: role.rolbypassrls,
        rolcreaterole: role.rolcreaterole,
        rolsuper: role.rolsuper
      });
    }

    return passed("live-database-role-contract", {
      currentUser: role.current_user,
      expectedRuntimeRole,
      ownedTenantTablesWithoutForceRls,
      tenantScopedTables: tenantScopedTables.length
    });
  });
}

const productionRoleEnvKeys = {
  backup: "DB_BACKUP_ROLE",
  migration: "DB_MIGRATION_ROLE",
  owner: "DB_OWNER_ROLE",
  restore: "DB_RESTORE_ROLE",
  runtime: "DB_RUNTIME_ROLE"
} as const satisfies Record<keyof ProductionRoleNames, string>;

function isProductionMode(): boolean {
  return process.env.APP_ENV === "production" || process.env.NODE_ENV === "production";
}

function productionRoleNamesFromEnv(): {
  configured: string[];
  missing: string[];
  roleNames?: ProductionRoleNames;
} {
  const values = Object.fromEntries(
    Object.entries(productionRoleEnvKeys).map(([key, envKey]) => [
      key,
      process.env[envKey]?.trim() ?? ""
    ])
  ) as Record<keyof ProductionRoleNames, string>;
  const missing = (Object.keys(productionRoleEnvKeys) as (keyof ProductionRoleNames)[])
    .filter((key) => !values[key])
    .map((key) => productionRoleEnvKeys[key]);
  const configured = (Object.keys(productionRoleEnvKeys) as (keyof ProductionRoleNames)[])
    .filter((key) => values[key])
    .map((key) => productionRoleEnvKeys[key]);

  return missing.length
    ? { configured, missing }
    : {
        configured,
        missing,
        roleNames: values
      };
}

function duplicateRoleNames(roleNames: ProductionRoleNames): string[] {
  const names = Object.values(roleNames);

  return unique(names.filter((name, index) => names.indexOf(name) !== index));
}

async function readProductionGrantDriftInput(
  client: PoolClient,
  roleNames: ProductionRoleNames
): Promise<ProductionGrantDriftInput> {
  const roleNameValues = Object.values(roleNames);
  const roles = await client.query<ProductionRoleCatalogRow>(
    `
      SELECT
        rolname,
        rolcanlogin,
        rolsuper,
        rolcreatedb,
        rolcreaterole,
        rolinherit,
        rolbypassrls
      FROM pg_roles
      WHERE rolname = ANY($1::TEXT[])
      ORDER BY rolname
    `,
    [roleNameValues]
  );
  const existingRoles = new Set(roles.rows.map((role) => role.rolname));

  if (roleNameValues.some((roleName) => !existingRoles.has(roleName))) {
    return {
      backupPolicies: [],
      defaultPrivileges: [],
      memberships: [],
      objectOwners: [],
      roleNames,
      roles: roles.rows,
      scopePrivileges: [],
      tableGrants: []
    };
  }

  const memberships = await client.query<ProductionRoleMembershipRow>(
    `
      SELECT
        $1::TEXT AS "memberRole",
        $2::TEXT AS "roleName",
        pg_has_role($1::NAME, $2::NAME, 'member') AS "hasMembership"
    `,
    [roleNames.migration, roleNames.owner]
  );
  const objectOwners = await client.query<ProductionObjectOwnerRow>(
    `
      SELECT
        c.relname AS "objectName",
        CASE c.relkind
          WHEN 'r' THEN 'table'
          WHEN 'p' THEN 'partitioned_table'
          WHEN 'v' THEN 'view'
          WHEN 'm' THEN 'materialized_view'
          WHEN 'S' THEN 'sequence'
          WHEN 'f' THEN 'foreign_table'
          ELSE c.relkind::TEXT
        END AS "objectType",
        pg_get_userbyid(c.relowner) AS "ownerName"
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
        AND (c.relname LIKE 'enterprise_%' OR c.relname LIKE 'digentra_%')
      UNION ALL
      SELECT
        p.oid::REGPROCEDURE::TEXT AS "objectName",
        'function' AS "objectType",
        pg_get_userbyid(p.proowner) AS "ownerName"
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
        AND p.proname LIKE 'digentra_%'
      ORDER BY "objectName"
    `
  );
  const scopePrivileges = await client.query<ProductionRoleScopePrivilegeRow>(
    `
      WITH expected_roles(role_name) AS (
        SELECT unnest($1::TEXT[])
      )
      SELECT
        role_name AS "roleName",
        has_database_privilege(role_name::NAME, current_database(), 'CONNECT') AS "canConnectDatabase",
        has_database_privilege(role_name::NAME, current_database(), 'CREATE') AS "canCreateDatabase",
        has_schema_privilege(role_name::NAME, 'public', 'USAGE') AS "canUseSchema",
        has_schema_privilege(role_name::NAME, 'public', 'CREATE') AS "canCreateSchema"
      FROM expected_roles
      ORDER BY role_name
    `,
    [roleNameValues]
  );
  const tableGrants = await client.query<ProductionTableGrantRow>(
    `
      WITH expected_roles(role_name) AS (
        SELECT unnest($1::TEXT[])
      ),
      application_tables AS (
        SELECT c.oid, c.relname
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relkind IN ('r', 'p')
          AND (c.relname LIKE 'enterprise_%' OR c.relname LIKE 'digentra_%')
      )
      SELECT
        role_name AS "roleName",
        relname AS "tableName",
        has_table_privilege(role_name::NAME, oid, 'SELECT') AS "canSelect",
        has_table_privilege(role_name::NAME, oid, 'INSERT') AS "canInsert",
        has_table_privilege(role_name::NAME, oid, 'UPDATE') AS "canUpdate",
        has_table_privilege(role_name::NAME, oid, 'DELETE') AS "canDelete"
      FROM expected_roles
      CROSS JOIN application_tables
      ORDER BY role_name, relname
    `,
    [roleNameValues]
  );
  const backupPolicies = await client.query<ProductionBackupPolicyRow>(
    `
      WITH backup_role AS (
        SELECT oid AS role_oid
        FROM pg_roles
        WHERE rolname = $1
      ),
      application_tables AS (
        SELECT c.oid, c.relname
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relkind IN ('r', 'p')
          AND c.relrowsecurity
          AND (c.relname LIKE 'enterprise_%' OR c.relname LIKE 'digentra_%')
      )
      SELECT
        relname AS "tableName",
        EXISTS (
          SELECT 1
          FROM pg_policy p
          CROSS JOIN backup_role br
          WHERE p.polrelid = application_tables.oid
            AND p.polname = 'digentra_backup_full_logical_backup_select'
            AND p.polcmd IN ('r', '*')
            AND br.role_oid = ANY(p.polroles)
            AND pg_get_expr(p.polqual, p.polrelid) IN ('true', '(true)')
        ) AS "hasBackupSelectPolicy"
      FROM application_tables
      ORDER BY relname
    `,
    [roleNames.backup]
  );
  const defaultPrivileges = await client.query<ProductionDefaultPrivilegeRow>(
    `
      WITH runtime_role AS (
        SELECT oid AS role_oid
        FROM pg_roles
        WHERE rolname = $2
      )
      SELECT
        pg_get_userbyid(default_acl.defaclrole) AS "grantorRole",
        $2::TEXT AS "granteeRole",
        default_acl.defaclobjtype AS "objectType",
        acl.privilege_type AS "privilegeType"
      FROM pg_default_acl default_acl
      JOIN pg_namespace namespace ON namespace.oid = default_acl.defaclnamespace
      CROSS JOIN runtime_role
      CROSS JOIN LATERAL aclexplode(default_acl.defaclacl) acl
      WHERE namespace.nspname = 'public'
        AND pg_get_userbyid(default_acl.defaclrole) = $1
        AND acl.grantee = runtime_role.role_oid
      ORDER BY "objectType", "privilegeType"
    `,
    [roleNames.owner, roleNames.runtime]
  );

  return {
    backupPolicies: backupPolicies.rows,
    defaultPrivileges: defaultPrivileges.rows,
    memberships: memberships.rows,
    objectOwners: objectOwners.rows,
    roleNames,
    roles: roles.rows,
    scopePrivileges: scopePrivileges.rows,
    tableGrants: tableGrants.rows
  };
}

async function checkLiveProductionGrantDrift(): Promise<ReadinessCheck> {
  const { configured, missing, roleNames } = productionRoleNamesFromEnv();

  if (!roleNames) {
    return isProductionMode()
      ? failed("live-production-grant-drift", {
          configuredRoleEnvKeys: configured,
          missingRoleEnvKeys: missing,
          reason: "Production database grant drift checks require all DB_* role variables."
        })
      : skipped("live-production-grant-drift", {
          configuredRoleEnvKeys: configured,
          missingRoleEnvKeys: missing,
          reason: "Production DB role variables are not fully configured for this non-production live check."
        });
  }

  const duplicateRoles = duplicateRoleNames(roleNames);

  if (duplicateRoles.length) {
    return failed("live-production-grant-drift", {
      duplicateRoles,
      reason: "Production DB roles must be distinct before grant drift can be verified."
    });
  }

  return withPostgresClient(async (client) => {
    const input = await readProductionGrantDriftInput(client, roleNames);
    const report = evaluateProductionGrantDrift(input);

    if (report.failures.length) {
      return failed("live-production-grant-drift", {
        ...report,
        checkedRoles: Object.values(roleNames)
      });
    }

    return passed("live-production-grant-drift", {
      checkedRoles: Object.values(roleNames),
      objectCount: input.objectOwners.length,
      runtimeTableGrantCount: input.tableGrants.filter(
        (grant) => grant.roleName === roleNames.runtime
      ).length,
      backupTableGrantCount: input.tableGrants.filter(
        (grant) => grant.roleName === roleNames.backup
      ).length,
      runtimeDefaultPrivilegeCount: input.defaultPrivileges.filter(
        (privilege) => privilege.granteeRole === roleNames.runtime
      ).length,
      backupPolicyCount: input.backupPolicies.length
    });
  });
}

function envFlagEnabled(name: string): boolean {
  return ["1", "true", "yes", "require", "required"].includes(
    process.env[name]?.trim().toLowerCase() ?? ""
  );
}

function roleDrillConnectionSource(): "DATABASE_ROLE_DRILL_URL" | "DATABASE_URL" {
  return process.env.DATABASE_ROLE_DRILL_URL?.trim()
    ? "DATABASE_ROLE_DRILL_URL"
    : "DATABASE_URL";
}

function backupConnectionSource(): "DATABASE_BACKUP_URL" | "DATABASE_URL" {
  return process.env.DATABASE_BACKUP_URL?.trim() ? "DATABASE_BACKUP_URL" : "DATABASE_URL";
}

async function withBackupPostgresClient<T>(
  callback: (client: PoolClient) => Promise<T>
): Promise<T> {
  if (!process.env.DATABASE_BACKUP_URL?.trim()) {
    return withPostgresClient(callback);
  }

  const pool = createPostgresPool(loadDatabaseBackupConfig());

  try {
    return await withPostgresClient(callback, pool);
  } finally {
    await pool.end();
  }
}

async function withRoleDrillPostgresClient<T>(
  callback: (client: PoolClient) => Promise<T>
): Promise<T> {
  if (!process.env.DATABASE_ROLE_DRILL_URL?.trim()) {
    return withPostgresClient(callback);
  }

  const pool = createPostgresPool(loadDatabaseRoleDrillConfig());

  try {
    return await withPostgresClient(callback, pool);
  } finally {
    await pool.end();
  }
}

async function readDisposableProductionGrantDriftInput(
  client: PoolClient,
  roleNames: ProductionRoleNames,
  schemaName: string,
  tableName: string
): Promise<ProductionGrantDriftInput> {
  const roleNameValues = Object.values(roleNames);
  const roles = await client.query<ProductionRoleCatalogRow>(
    `
      SELECT
        rolname,
        rolcanlogin,
        rolsuper,
        rolcreatedb,
        rolcreaterole,
        rolinherit,
        rolbypassrls
      FROM pg_roles
      WHERE rolname = ANY($1::TEXT[])
      ORDER BY rolname
    `,
    [roleNameValues]
  );
  const memberships = await client.query<ProductionRoleMembershipRow>(
    `
      SELECT
        $1::TEXT AS "memberRole",
        $2::TEXT AS "roleName",
        pg_has_role($1::NAME, $2::NAME, 'member') AS "hasMembership"
    `,
    [roleNames.migration, roleNames.owner]
  );
  const objectOwners = await client.query<ProductionObjectOwnerRow>(
    `
      SELECT
        format('%I.%I', n.nspname, c.relname) AS "objectName",
        CASE c.relkind
          WHEN 'r' THEN 'table'
          WHEN 'p' THEN 'partitioned_table'
          ELSE c.relkind::TEXT
        END AS "objectType",
        pg_get_userbyid(c.relowner) AS "ownerName"
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = $1
        AND c.relkind IN ('r', 'p')
        AND c.relname = $2
      ORDER BY c.relname
    `,
    [schemaName, tableName]
  );
  const scopePrivileges = await client.query<ProductionRoleScopePrivilegeRow>(
    `
      WITH expected_roles(role_name) AS (
        SELECT unnest($1::TEXT[])
      )
      SELECT
        role_name AS "roleName",
        has_database_privilege(role_name::NAME, current_database(), 'CONNECT') AS "canConnectDatabase",
        has_database_privilege(role_name::NAME, current_database(), 'CREATE') AS "canCreateDatabase",
        has_schema_privilege(role_name::NAME, $2, 'USAGE') AS "canUseSchema",
        has_schema_privilege(role_name::NAME, $2, 'CREATE') AS "canCreateSchema"
      FROM expected_roles
      ORDER BY role_name
    `,
    [roleNameValues, schemaName]
  );
  const tableGrants = await client.query<ProductionTableGrantRow>(
    `
      WITH expected_roles(role_name) AS (
        SELECT unnest($1::TEXT[])
      ),
      checked_table AS (
        SELECT c.oid, c.relname
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = $2
          AND c.relkind IN ('r', 'p')
          AND c.relname = $3
      )
      SELECT
        role_name AS "roleName",
        relname AS "tableName",
        has_table_privilege(role_name::NAME, oid, 'SELECT') AS "canSelect",
        has_table_privilege(role_name::NAME, oid, 'INSERT') AS "canInsert",
        has_table_privilege(role_name::NAME, oid, 'UPDATE') AS "canUpdate",
        has_table_privilege(role_name::NAME, oid, 'DELETE') AS "canDelete"
      FROM expected_roles
      CROSS JOIN checked_table
      WHERE role_name = ANY($4::TEXT[])
      ORDER BY role_name, relname
    `,
    [roleNameValues, schemaName, tableName, [roleNames.runtime, roleNames.backup]]
  );
  const backupPolicies = await client.query<ProductionBackupPolicyRow>(
    `
      WITH backup_role AS (
        SELECT oid AS role_oid
        FROM pg_roles
        WHERE rolname = $1
      ),
      checked_table AS (
        SELECT c.oid, c.relname
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = $2
          AND c.relkind IN ('r', 'p')
          AND c.relname = $3
          AND c.relrowsecurity
      )
      SELECT
        relname AS "tableName",
        EXISTS (
          SELECT 1
          FROM pg_policy p
          CROSS JOIN backup_role br
          WHERE p.polrelid = checked_table.oid
            AND p.polname = 'digentra_backup_full_logical_backup_select'
            AND p.polcmd IN ('r', '*')
            AND br.role_oid = ANY(p.polroles)
            AND pg_get_expr(p.polqual, p.polrelid) IN ('true', '(true)')
        ) AS "hasBackupSelectPolicy"
      FROM checked_table
      ORDER BY relname
    `,
    [roleNames.backup, schemaName, tableName]
  );

  return {
    backupPolicies: backupPolicies.rows,
    defaultPrivileges: [],
    memberships: memberships.rows,
    objectOwners: objectOwners.rows,
    roleNames,
    roles: roles.rows,
    scopePrivileges: scopePrivileges.rows,
    tableGrants: tableGrants.rows
  };
}

async function checkDisposableProductionRoleDrill(): Promise<ReadinessCheck> {
  const requireDrill = envFlagEnabled("REQUIRE_DB_ROLE_DRILL");
  const connectionSource = roleDrillConnectionSource();

  return withRoleDrillPostgresClient(async (client) => {
    const sessionRoleResult = await client.query<{
      can_create_database: boolean;
      can_grant_database_connect: boolean;
      can_grant_database_create: boolean;
      current_user: string;
      rolcreaterole: boolean;
      rolsuper: boolean;
    }>(
      `
        SELECT
          current_user,
          rolsuper,
          rolcreaterole,
          has_database_privilege(current_user, current_database(), 'CREATE') AS can_create_database,
          has_database_privilege(
            current_user,
            current_database(),
            'CONNECT WITH GRANT OPTION'
          ) AS can_grant_database_connect,
          has_database_privilege(
            current_user,
            current_database(),
            'CREATE WITH GRANT OPTION'
          ) AS can_grant_database_create
        FROM pg_roles
        WHERE rolname = current_user
      `
    );
    const sessionRole = sessionRoleResult.rows[0];

    if (!sessionRole?.rolsuper && !sessionRole?.rolcreaterole) {
      const details = {
        connectionSource,
        reason:
          "Current PostgreSQL role cannot create disposable roles for the production grant drill.",
        requireDrill,
        sessionRole: sessionRole?.current_user ?? null
      };

      return requireDrill
        ? failed("disposable-production-role-drill", details)
        : skipped("disposable-production-role-drill", details);
    }

    if (!sessionRole.can_grant_database_connect || !sessionRole.can_grant_database_create) {
      const details = {
        canGrantConnect: sessionRole.can_grant_database_connect,
        canGrantCreate: sessionRole.can_grant_database_create,
        connectionSource,
        reason:
          "Current PostgreSQL role cannot grant disposable database privileges for the production grant drill.",
        requireDrill,
        requiredGrant:
          "GRANT CONNECT, CREATE ON DATABASE digentra_classroom TO digentra_role_drill WITH GRANT OPTION",
        roleBootstrapSql: "server/db/production-role-bootstrap.sql",
        sessionRole: sessionRole.current_user
      };

      return requireDrill
        ? failed("disposable-production-role-drill", details)
        : skipped("disposable-production-role-drill", details);
    }

    if (!sessionRole.can_create_database) {
      const details = {
        connectionSource,
        reason:
          "Current PostgreSQL role cannot create disposable schemas for the production grant drill.",
        requireDrill,
        requiredGrant:
          "GRANT CONNECT, CREATE ON DATABASE digentra_classroom TO digentra_role_drill",
        roleBootstrapSql: "server/db/production-role-bootstrap.sql",
        sessionRole: sessionRole.current_user
      };

      return requireDrill
        ? failed("disposable-production-role-drill", details)
        : skipped("disposable-production-role-drill", details);
    }

    const suffix = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const prefix = `dg_role_drill_${suffix}`;
    const roleNames: ProductionRoleNames = {
      backup: `${prefix}_backup`,
      migration: `${prefix}_migrator`,
      owner: `${prefix}_owner`,
      restore: `${prefix}_restore`,
      runtime: `${prefix}_app`
    };
    const schemaName = `${prefix}_schema`;
    const tableName = "digentra_role_drill_objects";
    const qualifiedTableName = `${sqlIdentifier(schemaName)}.${sqlIdentifier(tableName)}`;
    const databaseNameResult = await client.query<{ database_name: string }>(
      "SELECT current_database() AS database_name"
    );
    const databaseName = databaseNameResult.rows[0]?.database_name;

    if (!databaseName) {
      return failed("disposable-production-role-drill", {
        connectionSource,
        reason: "Current database name could not be inspected."
      });
    }

    await client.query("BEGIN");

    try {
      await client.query(`
        CREATE ROLE ${sqlIdentifier(roleNames.owner)}
          NOLOGIN
          NOSUPERUSER
          NOCREATEDB
          NOCREATEROLE
          NOINHERIT
          NOBYPASSRLS
      `);
      await client.query(
        `GRANT ${sqlIdentifier(roleNames.owner)} TO ${sqlIdentifier(sessionRole.current_user)}`
      );
      await client.query(`
        CREATE ROLE ${sqlIdentifier(roleNames.migration)}
          LOGIN
          NOSUPERUSER
          NOCREATEDB
          NOCREATEROLE
          NOINHERIT
          NOBYPASSRLS
      `);
      await client.query(`
        CREATE ROLE ${sqlIdentifier(roleNames.runtime)}
          LOGIN
          NOSUPERUSER
          NOCREATEDB
          NOCREATEROLE
          NOINHERIT
          NOBYPASSRLS
      `);
      await client.query(`
        CREATE ROLE ${sqlIdentifier(roleNames.backup)}
          LOGIN
          NOSUPERUSER
          NOCREATEDB
          NOCREATEROLE
          NOINHERIT
          NOBYPASSRLS
      `);
      await client.query(`
        CREATE ROLE ${sqlIdentifier(roleNames.restore)}
          LOGIN
          NOSUPERUSER
          NOCREATEDB
          NOCREATEROLE
          NOINHERIT
          NOBYPASSRLS
      `);
      const productConnectionRoleIdentifiers = [roleNames.runtime, roleNames.migration, roleNames.backup]
        .map(sqlIdentifier)
        .join(", ");
      await client.query(
        `GRANT CONNECT ON DATABASE ${sqlIdentifier(databaseName)} TO ${productConnectionRoleIdentifiers}`
      );
      await client.query(
        `GRANT CONNECT, CREATE ON DATABASE ${sqlIdentifier(databaseName)} TO ${sqlIdentifier(
          roleNames.owner
        )}`
      );
      await client.query(
        `GRANT ${sqlIdentifier(roleNames.owner)} TO ${sqlIdentifier(roleNames.migration)}`
      );
      await client.query(`SET LOCAL ROLE ${sqlIdentifier(roleNames.owner)}`);
      await client.query(`CREATE SCHEMA ${sqlIdentifier(schemaName)}`);
      await client.query(`REVOKE ALL ON SCHEMA ${sqlIdentifier(schemaName)} FROM PUBLIC`);
      await client.query(
        `GRANT USAGE ON SCHEMA ${sqlIdentifier(schemaName)} TO ${[
          roleNames.runtime,
          roleNames.migration,
          roleNames.backup
        ]
          .map(sqlIdentifier)
          .join(", ")}`
      );
      await client.query(
        `GRANT USAGE, CREATE ON SCHEMA ${sqlIdentifier(schemaName)} TO ${sqlIdentifier(
          roleNames.owner
        )}`
      );
      await client.query(`
        CREATE TABLE ${qualifiedTableName} (
          id UUID PRIMARY KEY,
          tenant_id UUID NOT NULL,
          payload JSONB NOT NULL DEFAULT '{}'::JSONB
        )
      `);
      await client.query(`ALTER TABLE ${qualifiedTableName} ENABLE ROW LEVEL SECURITY`);
      await client.query(`ALTER TABLE ${qualifiedTableName} FORCE ROW LEVEL SECURITY`);
      await client.query(`
        CREATE POLICY digentra_backup_full_logical_backup_select
        ON ${qualifiedTableName}
        FOR SELECT
        TO ${sqlIdentifier(roleNames.backup)}
        USING (true)
      `);
      await client.query(
        `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE ${qualifiedTableName} TO ${sqlIdentifier(
          roleNames.runtime
        )}`
      );
      await client.query(
        `GRANT SELECT ON TABLE ${qualifiedTableName} TO ${sqlIdentifier(roleNames.backup)}`
      );

      const positiveInput = await readDisposableProductionGrantDriftInput(
        client,
        roleNames,
        schemaName,
        tableName
      );
      const positiveReport = evaluateProductionGrantDrift(positiveInput);

      if (positiveReport.failures.length) {
        return failed("disposable-production-role-drill", {
          phase: "expected-grants",
          ...positiveReport
        });
      }

      await client.query(
        `REVOKE UPDATE ON TABLE ${qualifiedTableName} FROM ${sqlIdentifier(roleNames.runtime)}`
      );

      const driftInput = await readDisposableProductionGrantDriftInput(
        client,
        roleNames,
        schemaName,
        tableName
      );
      const driftReport = evaluateProductionGrantDrift(driftInput);

      if (!driftReport.failures.includes("table-grant-drift")) {
        return failed("disposable-production-role-drill", {
          driftReport,
          phase: "intentional-runtime-update-revoke",
          reason: "The production grant drift evaluator did not detect intentional table grant drift."
        });
      }

      await client.query("RESET ROLE");

      return passed("disposable-production-role-drill", {
        checkedRoles: Object.values(roleNames),
        connectionSource,
        driftFailuresDetected: driftReport.failures,
        intentionalDrift: "runtime-update-revoked",
        rollbackOnly: true,
        schemaName,
        sessionRole: sessionRole.current_user,
        tableName
      });
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
    }
  });
}

async function checkRuntimeTenantIsolation(): Promise<ReadinessCheck> {
  return withPostgresClient(async (client) => {
    const checkedTables = ["enterprise_tenants", "enterprise_users"];
    const roleName = `digentra_rls_probe_${Date.now().toString(36)}_${Math.random()
      .toString(36)
      .slice(2, 8)}`;
    const tenantAId = randomUuid();
    const tenantBId = randomUuid();
    const userAId = randomUuid();
    const userBId = randomUuid();
    const crossTenantUserId = randomUuid();

    await client.query("BEGIN");

    try {
      const sessionRoleResult = await client.query<{
        current_user: string;
        rolbypassrls: boolean;
        rolcreaterole: boolean;
        rolsuper: boolean;
      }>(
        `
          SELECT current_user, rolsuper, rolbypassrls, rolcreaterole
          FROM pg_roles
          WHERE rolname = current_user
        `
      );
      const sessionRole = sessionRoleResult.rows[0];
      const tableOwnershipResult = await client.query<{
        owner_name: string;
        relforcerowsecurity: boolean;
        relname: string;
      }>(
        `
          SELECT
            c.relname,
            pg_get_userbyid(c.relowner) AS owner_name,
            c.relforcerowsecurity
          FROM pg_class c
          JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'public'
            AND c.relkind = 'r'
            AND c.relname = ANY($1)
          ORDER BY c.relname
        `,
        [checkedTables]
      );

      if (!sessionRole) {
        return failed("tenant-isolation-runtime", {
          reason: "Current PostgreSQL role could not be inspected."
        });
      }

      const ownerBypassTables = tableOwnershipResult.rows
        .filter(
          (table) =>
            table.owner_name === sessionRole.current_user && !table.relforcerowsecurity
        )
        .map((table) => table.relname);
      const sessionRoleBypassesRls =
        sessionRole.rolsuper || sessionRole.rolbypassrls || ownerBypassTables.length > 0;
      let runtimeRole = sessionRole;
      let probeRoleUsed = false;

      if (sessionRoleBypassesRls) {
        if (!sessionRole.rolsuper && !sessionRole.rolcreaterole) {
          return failed("tenant-isolation-runtime", {
            ownerBypassTables,
            reason:
              "The current PostgreSQL role bypasses RLS and cannot create a rollback-only probe role.",
            sessionRole: sessionRole.current_user
          });
        }

        await client.query(`CREATE ROLE ${sqlIdentifier(roleName)}`);
        await client.query(`GRANT USAGE ON SCHEMA public TO ${sqlIdentifier(roleName)}`);
        await client.query(
          `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${sqlIdentifier(
            roleName
          )}`
        );
        await client.query(`SET LOCAL ROLE ${sqlIdentifier(roleName)}`);

        const probeRoleResult = await client.query<{
          current_user: string;
          rolbypassrls: boolean;
          rolcreaterole: boolean;
          rolsuper: boolean;
        }>(
          `
            SELECT current_user, rolsuper, rolbypassrls, rolcreaterole
            FROM pg_roles
            WHERE rolname = current_user
          `
        );
        runtimeRole = probeRoleResult.rows[0];
        probeRoleUsed = true;
      }

      if (!runtimeRole || runtimeRole.rolsuper || runtimeRole.rolbypassrls) {
        return failed("tenant-isolation-runtime", {
          reason: "Runtime tenant isolation role can bypass row-level security.",
          runtimeRole,
          sessionRole: sessionRole.current_user
        });
      }

      const insertTenant = async (tenantId: string, externalKey: string) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
        await client.query(
          `
            INSERT INTO enterprise_tenants (
              id, external_key, name, status, plan, billing_status, region, settings
            )
            VALUES ($1, $2, $3, 'implementation', 'enterprise', 'trialing', 'us', $4)
          `,
          [
            tenantId,
            externalKey,
            `RLS runtime verification ${externalKey}`,
            { smoke: "tenant-isolation-runtime" }
          ]
        );
      };
      const insertUser = async (tenantId: string, userId: string, externalKey: string) => {
        await client.query(
          `
            INSERT INTO enterprise_users (
              id, tenant_id, external_key, email, name, user_type, status, metadata
            )
            VALUES ($1, $2, $3, $4, $5, 'staff', 'active', $6)
          `,
          [
            userId,
            tenantId,
            externalKey,
            `${externalKey}@rls-smoke.invalid`,
            `RLS runtime user ${externalKey}`,
            { smoke: "tenant-isolation-runtime" }
          ]
        );
      };

      await insertTenant(tenantAId, "tenant_rls_runtime_a");
      await insertUser(tenantAId, userAId, "user_rls_runtime_a");
      await insertTenant(tenantBId, "tenant_rls_runtime_b");
      await insertUser(tenantBId, userBId, "user_rls_runtime_b");

      await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantAId]);
      const visibleTenants = await client.query<{ count: string }>(
        "SELECT COUNT(*)::TEXT AS count FROM enterprise_tenants WHERE id = ANY($1::uuid[])",
        [[tenantAId, tenantBId]]
      );
      const visibleUsers = await client.query<{ count: string }>(
        "SELECT COUNT(*)::TEXT AS count FROM enterprise_users WHERE id = ANY($1::uuid[])",
        [[userAId, userBId]]
      );
      const crossTenantUpdate = await client.query(
        "UPDATE enterprise_users SET name = 'RLS leak' WHERE id = $1",
        [userBId]
      );

      await client.query("SAVEPOINT tenant_isolation_cross_insert");
      let crossTenantInsertBlocked = false;

      try {
        await insertUser(tenantBId, crossTenantUserId, "user_rls_runtime_cross_tenant");
      } catch {
        crossTenantInsertBlocked = true;
        await client.query("ROLLBACK TO SAVEPOINT tenant_isolation_cross_insert");
      }

      const tenantVisibleCount = Number(visibleTenants.rows[0]?.count ?? 0);
      const userVisibleCount = Number(visibleUsers.rows[0]?.count ?? 0);
      const crossTenantUpdatedRows = crossTenantUpdate.rowCount ?? 0;

      await client.query("SELECT set_config('app.tenant_id', '', true)");
      const visibleWithoutTenant = await client.query<{ count: string }>(
        "SELECT COUNT(*)::TEXT AS count FROM enterprise_users WHERE id = ANY($1::uuid[])",
        [[userAId, userBId]]
      );
      const visibleWithoutTenantCount = Number(visibleWithoutTenant.rows[0]?.count ?? 0);

      if (
        tenantVisibleCount !== 1 ||
        userVisibleCount !== 1 ||
        crossTenantUpdatedRows !== 0 ||
        !crossTenantInsertBlocked ||
        visibleWithoutTenantCount !== 0
      ) {
        return failed("tenant-isolation-runtime", {
          crossTenantInsertBlocked,
          crossTenantUpdatedRows,
          tenantVisibleCount,
          userVisibleCount,
          visibleWithoutTenantCount
        });
      }

      return passed("tenant-isolation-runtime", {
        checkedTables,
        crossTenantInsertBlocked,
        crossTenantUpdatedRows,
        ownerBypassTables,
        probeRoleUsed,
        rollbackOnly: true,
        runtimeRole: runtimeRole.current_user,
        sessionRole: sessionRole.current_user,
        tenantVisibleCount,
        userVisibleCount,
        visibleWithoutTenantCount
      });
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
    }
  });
}

function restoreDrillSchemaName(): string {
  return `enterprise_restore_drill_${Date.now()}_${Math.random()
    .toString(16)
    .slice(2, 10)}`;
}

function sqlIdentifier(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

export function rewriteMigrationSqlForSchemaRestoreDrill(
  sql: string,
  restoreSchemaIdentifier: string
): string {
  return sql
    .replace(/\bpublic\./giu, `${restoreSchemaIdentifier}.`)
    .replace(/\bSCHEMA\s+public\b/giu, `SCHEMA ${restoreSchemaIdentifier}`);
}

const postgresRoleIdentifierPattern = /^[a-z_][a-z0-9_]{2,62}$/;

function sqlRoleIdentifier(value: string, envKey: string): string {
  if (!postgresRoleIdentifierPattern.test(value)) {
    throw new Error(`${envKey} must be a valid PostgreSQL role identifier.`);
  }

  return sqlIdentifier(value);
}

async function maybeSetReadinessOwnerRole(client: PoolClient): Promise<string | undefined> {
  const ownerRole = process.env.DB_OWNER_ROLE?.trim();

  if (!ownerRole) {
    return undefined;
  }

  const currentRole = await client.query<{ current_user: string }>("SELECT current_user");

  if (currentRole.rows[0]?.current_user === ownerRole) {
    return undefined;
  }

  await client.query(`SET ROLE ${sqlRoleIdentifier(ownerRole, "DB_OWNER_ROLE")}`);
  return ownerRole;
}

async function withMigrationPostgresClient<T>(
  callback: (client: PoolClient, ownerRole?: string) => Promise<T>
): Promise<T> {
  const pool = createPostgresPool(loadDatabaseMigrationConfig());
  let client: PoolClient | undefined;
  let ownerRole: string | undefined;

  try {
    client = await pool.connect();
    ownerRole = await maybeSetReadinessOwnerRole(client);
    return await callback(client, ownerRole);
  } finally {
    if (ownerRole && client) {
      await client.query("RESET ROLE").catch(() => undefined);
    }

    client?.release();
    await pool.end();
  }
}

function randomUuid(): string {
  return randomUUID();
}

async function runSchemaRestoreDrill(): Promise<ReadinessCheck> {
  const migrations = await loadMigrationFiles();

  const runRestoreDrillMigrationSql = async (
    client: PoolClient,
    migration: MigrationFile,
    sql: string,
    schemaIdentifier: string
  ) => {
    const restoreSql = rewriteMigrationSqlForSchemaRestoreDrill(sql, schemaIdentifier);

    if (migration.noTransaction) {
      for (const statement of splitMigrationSqlStatements(restoreSql)) {
        await client.query(statement);
      }
      return;
    }

    await client.query(restoreSql);
  };

  return withMigrationPostgresClient(async (client, ownerRole) => {
    const schema = restoreDrillSchemaName();
    const migrationIdentity = await readLiveDatabaseIdentity(client);

    try {
      await client.query(`CREATE SCHEMA ${schema}`);
      await client.query(`SET search_path TO ${schema}, public`);

      for (const migration of migrations) {
        await runRestoreDrillMigrationSql(client, migration, migration.upSql, schema);
      }

      const tableCountResult = await client.query<{ count: string }>(
        `
          SELECT COUNT(*)::TEXT AS count
          FROM information_schema.tables
          WHERE table_schema = $1 AND table_type = 'BASE TABLE'
        `,
        [schema]
      );
      const tableCountAfterUp = Number(tableCountResult.rows[0]?.count ?? 0);

      for (const migration of [...migrations].reverse()) {
        if (!migration.downSql) {
          throw new Error(`${migration.name} does not define a down migration.`);
        }

        await runRestoreDrillMigrationSql(client, migration, migration.downSql, schema);
      }

      const remainingTablesResult = await client.query<{ count: string }>(
        `
          SELECT COUNT(*)::TEXT AS count
          FROM information_schema.tables
          WHERE table_schema = $1 AND table_type = 'BASE TABLE'
        `,
        [schema]
      );
      const remainingTablesAfterDown = Number(remainingTablesResult.rows[0]?.count ?? 0);

      if (tableCountAfterUp < 1 || remainingTablesAfterDown !== 0) {
        return failed("schema-restore-drill", {
          remainingTablesAfterDown,
          reverseMigrationCount: migrations.length,
          rollbackStrategy: databaseOperationsRunbook.rollbackStrategy,
          schema,
          tableCountAfterUp
        });
      }

      return passed("schema-restore-drill", {
        currentUser: migrationIdentity.user_name,
        migrationUrlUsed: true,
        migrations: migrations.length,
        ownerRole: ownerRole ?? null,
        reverseMigrationCount: migrations.length,
        rollbackStrategy: databaseOperationsRunbook.rollbackStrategy,
        schema,
        tableCountAfterUp
      });
    } finally {
      await client.query("RESET search_path").catch(() => undefined);
      await client.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`).catch(() => undefined);
    }
  });
}

async function enterpriseTableCounts(tenantId: string): Promise<Record<string, number>> {
  return withPostgresClient(async (client) => {
    await client.query("BEGIN");

    try {
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);

      const tables = await client.query<{ table_name: string }>(
        `
          SELECT table_name
          FROM information_schema.tables
          WHERE table_schema = 'public'
            AND table_type = 'BASE TABLE'
            AND table_name LIKE 'enterprise_%'
            AND table_name <> 'enterprise_schema_migrations'
          ORDER BY table_name
        `
      );
      const counts: Record<string, number> = {};

      for (const { table_name: tableName } of tables.rows) {
        const result = await client.query<{ count: string }>(
          `SELECT COUNT(*)::TEXT AS count FROM ${tableName}`
        );
        counts[tableName] = Number(result.rows[0]?.count ?? 0);
      }

      await client.query("COMMIT");

      return counts;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    }
  });
}

async function checkImportIdempotency(): Promise<ReadinessCheck> {
  const firstImport = await importEnterpriseStateFile();
  const firstCounts = await enterpriseTableCounts(firstImport.tenantId);
  const secondImport = await importEnterpriseStateFile();
  const secondCounts = await enterpriseTableCounts(secondImport.tenantId);
  const changedTables = Object.keys(secondCounts)
    .filter((table) => firstCounts[table] !== secondCounts[table])
    .map((table) => ({
      afterFirstImport: firstCounts[table],
      afterSecondImport: secondCounts[table],
      table
    }));

  if (changedTables.length) {
    return failed("import-idempotency", {
      changedTables,
      firstImport,
      secondImport
    });
  }

  return passed("import-idempotency", {
    firstImport,
    secondImport,
    tableCounts: secondCounts
  });
}

async function readVerificationTenantContext(): Promise<{
  externalKey: string;
  id: string;
}> {
  const state = await loadState({ bypassCache: true });
  const externalKey = state.snapshot.tenant.id;

  return {
    externalKey,
    id: legacyIdToUuid("enterprise_tenant", externalKey)
  };
}

async function readVerificationTenant(
  client: PoolClient
): Promise<{ external_key: string; id: string } | undefined> {
  const expectedTenant = await readVerificationTenantContext();

  await client.query("SELECT set_config('app.tenant_id', $1, true)", [expectedTenant.id]);

  const tenantResult = await client.query<{
    external_key: string;
    id: string;
  }>(
    `
      SELECT id, external_key
      FROM enterprise_tenants
      WHERE id = $1
        AND external_key = $2
        AND deleted_at IS NULL
      LIMIT 1
    `,
    [expectedTenant.id, expectedTenant.externalKey]
  );

  return tenantResult.rows[0];
}

function verificationGeneratedResource(now = new Date().toISOString()): GeneratedResource {
  return {
    id: `verify_runtime_resource_${Date.now()}`,
    title: "Runtime Generated Resource Mirror Check",
    gradeLevel: "Grade 6",
    subject: "Science",
    resourceType: "Quiz",
    sections: [
      {
        heading: "Verification",
        body: "This resource is inserted inside a rollback-only readiness transaction."
      }
    ],
    createdAt: now,
    governance: {
      evaluationId: `verify_runtime_eval_${Date.now()}`,
      status: "cleared",
      riskLevel: "low",
      checkedAt: now,
      modelProvider: "demo",
      teacherReviewRequired: true,
      flags: [],
      provenance: {
        promptPolicyVersion: "digentra-resource-policy-2026-06",
        source: "structured_prompt",
        inputFingerprint: `verify_runtime_${Date.now()}`
      },
      safetyNotice: "Teacher review required.",
      copyrightNotice: "Use within classroom policy."
    },
    input: {
      colorMode: "black_white",
      detailLevel: "standard",
      difficulty: "medium",
      gradeLevel: "Grade 6",
      includeAnswerKey: true,
      questionCount: 3,
      resourceType: "quiz",
      subject: "science",
      topic: "Runtime generated resource mirror check",
      visualStyle: "clean"
    }
  };
}

function verificationAiSafetyEvaluation(
  resource: GeneratedResource,
  actorExternalKey: string,
  tenantExternalKey: string
): AiSafetyEvaluation {
  if (!resource.governance) {
    throw new Error("Verification resource is missing governance metadata.");
  }

  return {
    id: resource.governance.evaluationId,
    tenantId: tenantExternalKey,
    resourceId: resource.id,
    resourceTitle: resource.title,
    resourceType: resource.resourceType,
    subject: resource.subject,
    gradeLevel: resource.gradeLevel,
    status: resource.governance.status,
    riskLevel: resource.governance.riskLevel,
    flags: resource.governance.flags,
    teacherReviewRequired: resource.governance.teacherReviewRequired,
    checkedAt: resource.governance.checkedAt,
    generatedById: actorExternalKey,
    generatedByName: "Runtime Verification",
    modelProvider: resource.governance.modelProvider,
    promptPolicyVersion: resource.governance.provenance.promptPolicyVersion,
    inputFingerprint: resource.governance.provenance.inputFingerprint,
    sourceTopic: resource.input.topic
  };
}

async function checkRuntimeGeneratedResourceMirror(): Promise<ReadinessCheck> {
  return withPostgresClient(async (client) => {
    await client.query("BEGIN");

    try {
      const tenant = await readVerificationTenant(client);

      if (!tenant) {
        return failed("runtime-generated-resource-mirror", {
          reason: "No enterprise tenant was available after state import."
        });
      }

      const actorResult = await client.query<{ external_key: string }>(
        `
          SELECT external_key
          FROM enterprise_users
          WHERE tenant_id = $1
            AND user_type = 'staff'
            AND status = 'active'
            AND external_key IS NOT NULL
          ORDER BY created_at ASC
          LIMIT 1
        `,
        [tenant.id]
      );
      const actorExternalKey = actorResult.rows[0]?.external_key;

      if (!actorExternalKey) {
        return failed("runtime-generated-resource-mirror", {
          reason: "No active staff actor was available after state import.",
          tenantExternalKey: tenant.external_key
        });
      }

      const resource = verificationGeneratedResource();
      const evaluation = verificationAiSafetyEvaluation(
        resource,
        actorExternalKey,
        tenant.external_key
      );

      await upsertResourceMirrorRow(
        client,
        tenant.id,
        buildGeneratedResourceMirrorRow(resource, { id: actorExternalKey })
      );
      await syncAiSafetyEvaluations(client, tenant.id, [evaluation]);

      const resourceResult = await client.query<{
        resource_count: string;
        status: string | null;
      }>(
        `
          SELECT COUNT(*)::TEXT AS resource_count, MAX(status) AS status
          FROM enterprise_resources
          WHERE tenant_id = $1
            AND external_key = $2
            AND content->>'source' = 'runtime:generation'
            AND deleted_at IS NULL
        `,
        [tenant.id, resource.id]
      );
      const jobResult = await client.query<{ job_count: string; status: string | null }>(
        `
          SELECT COUNT(*)::TEXT AS job_count, MAX(status) AS status
          FROM enterprise_ai_generation_jobs
          WHERE tenant_id = $1
            AND external_key = $2
            AND metadata ? 'aiSafetyEvaluationId'
        `,
        [tenant.id, evaluation.id]
      );
      const resourceCount = Number(resourceResult.rows[0]?.resource_count ?? 0);
      const jobCount = Number(jobResult.rows[0]?.job_count ?? 0);

      if (
        resourceCount !== 1 ||
        resourceResult.rows[0]?.status !== "ready" ||
        jobCount !== 1 ||
        jobResult.rows[0]?.status !== "succeeded"
      ) {
        return failed("runtime-generated-resource-mirror", {
          jobCount,
          jobStatus: jobResult.rows[0]?.status,
          resourceCount,
          resourceStatus: resourceResult.rows[0]?.status
        });
      }

      return passed("runtime-generated-resource-mirror", {
        jobStatus: jobResult.rows[0]?.status,
        resourceStatus: resourceResult.rows[0]?.status,
        rollbackOnly: true,
        source: "runtime:generation"
      });
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
    }
  });
}

interface DataGovernanceVerificationRecord {
  completedAt: string;
  externalKey: string;
  occurredAt: string;
  payload: Record<string, unknown>;
  recordType: string;
  status: string;
  title: string;
}

function verificationDataGovernanceRecords(input: {
  now: string;
  suffix: string;
  tenantExternalKey: string;
}): DataGovernanceVerificationRecord[] {
  const exportKey = `verify_data_export_${input.suffix}`;
  const retentionKey = `verify_retention_run_${input.suffix}`;
  const dsrKey = `verify_dsr_${input.suffix}`;

  return [
    {
      completedAt: input.now,
      externalKey: exportKey,
      occurredAt: input.now,
      payload: {
        completedAt: input.now,
        createdAt: input.now,
        downloadUrl: `digentra://exports/${input.tenantExternalKey}/${exportKey}.json`,
        format: "json",
        id: exportKey,
        recordCount: 1,
        requestedById: "runtime_privacy_verifier",
        requestedByName: "Runtime Privacy Verifier",
        scope: "students",
        status: "completed",
        tenantId: input.tenantExternalKey
      },
      recordType: "data_export",
      status: "completed",
      title: "Runtime data export lifecycle verification"
    },
    {
      completedAt: input.now,
      externalKey: retentionKey,
      occurredAt: input.now,
      payload: {
        completedAt: input.now,
        createdAt: input.now,
        cutoffDate: "2026-05-19T00:00:00.000Z",
        id: retentionKey,
        legalHoldEnabled: true,
        legalHoldReason: "Runtime legal hold verification",
        mode: "apply",
        removed: {
          auditLog: 0,
          expiredInvitations: 0,
          expiredSessions: 0,
          policyDecisions: 0,
          policyViolations: 0
        },
        retentionDays: 30,
        startedById: "runtime_privacy_verifier",
        startedByName: "Runtime Privacy Verifier",
        status: "completed",
        summary: {
          auditLog: 1,
          expiredInvitations: 1,
          expiredSessions: 1,
          policyDecisions: 1,
          policyViolations: 1
        },
        tenantId: input.tenantExternalKey
      },
      recordType: "data_retention_run",
      status: "completed",
      title: "Runtime retention lifecycle verification"
    },
    {
      completedAt: input.now,
      externalKey: dsrKey,
      occurredAt: input.now,
      payload: {
        createdAt: "2026-06-17T00:00:00.000Z",
        id: dsrKey,
        requestType: "export",
        requesterName: "Runtime Parent Reviewer",
        resolvedAt: input.now,
        resolvedByName: "Runtime Privacy Verifier",
        status: "fulfilled",
        studentId: "runtime_student_verifier",
        studentName: "Runtime Student Verifier",
        tenantId: input.tenantExternalKey,
        updatedAt: input.now
      },
      recordType: "data_subject_request",
      status: "fulfilled",
      title: "Runtime DSR lifecycle verification"
    }
  ];
}

async function checkLiveDataGovernanceLifecyclePostgres(): Promise<ReadinessCheck> {
  return withPostgresClient(async (client) => {
    await client.query("BEGIN");

    try {
      const tenant = await readVerificationTenant(client);

      if (!tenant) {
        return failed("data-governance-lifecycle-postgres", {
          reason: "No enterprise tenant was available after state import."
        });
      }

      const now = new Date().toISOString();
      const suffix = `${Date.now()}_${randomUUID().slice(0, 8)}`;
      const records = verificationDataGovernanceRecords({
        now,
        suffix,
        tenantExternalKey: tenant.external_key
      });

      for (const [index, record] of records.entries()) {
        const payloadSha256 = operationalRecordPayloadDigest(record.payload);

        await client.query(
          `
            INSERT INTO enterprise_operational_records (
              id, tenant_id, external_key, record_type, status, title,
              order_index, completed_at, occurred_at, payload, payload_sha256,
              payload_integrity_version, created_at, updated_at, deleted_at
            )
            VALUES (
              $1, $2, $3, $4, $5, $6, $7, $8::TIMESTAMPTZ, $9::TIMESTAMPTZ,
              $10::JSONB, $11, $12, now(), now(), NULL
            )
          `,
          [
            randomUuid(),
            tenant.id,
            record.externalKey,
            record.recordType,
            record.status,
            record.title,
            index,
            record.completedAt,
            record.occurredAt,
            JSON.stringify(record.payload),
            payloadSha256,
            operationalRecordPayloadIntegrityVersion
          ]
        );
      }

      const result = await client.query<DataGovernanceOperationalRecordRow>(
        `
          SELECT external_key, record_type, status, completed_at, occurred_at, payload
          FROM enterprise_operational_records
          WHERE tenant_id = $1
            AND external_key = ANY($2::TEXT[])
            AND deleted_at IS NULL
          ORDER BY record_type, external_key
        `,
        [tenant.id, records.map((record) => record.externalKey)]
      );
      const expectedExternalKeys = new Set(records.map((record) => record.externalKey));
      const returnedExternalKeys = new Set(result.rows.map((row) => row.external_key));
      const missingExternalKeys = [...expectedExternalKeys].filter(
        (externalKey) => !returnedExternalKeys.has(externalKey)
      );
      const evaluation = evaluateDataGovernanceOperationalRecordPayloads(result.rows);

      if (missingExternalKeys.length || evaluation.failures.length) {
        return failed("data-governance-lifecycle-postgres", {
          ...evaluation,
          missingExternalKeys
        });
      }

      return passed("data-governance-lifecycle-postgres", {
        checkedRecordTypes: evaluation.checkedRecordTypes,
        rollbackOnly: true,
        tenantExternalKey: tenant.external_key,
        validatedRecords: evaluation.checkedRecords
      });
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
    }
  });
}

async function checkOperationalRecordPayloadDigestPostgres(): Promise<ReadinessCheck> {
  return withPostgresClient(async (client) => {
    await client.query("BEGIN");

    try {
      const tenant = await readVerificationTenant(client);

      if (!tenant) {
        return failed("operational-record-payload-digest-postgres", {
          reason: "No enterprise tenant was available after state import."
        });
      }

      const now = new Date().toISOString();
      const externalKey = `payload_digest_verifier_${Date.now()}_${randomUUID().slice(0, 8)}`;
      const payload = {
        createdAt: now,
        id: externalKey,
        status: "completed",
        tenantId: tenant.external_key,
        verification: {
          alpha: 1,
          beta: 2
        }
      };
      const payloadDigest = operationalRecordPayloadDigest(payload);

      await client.query(
        `
          INSERT INTO enterprise_operational_records (
            id, tenant_id, external_key, record_type, status, title, order_index,
            completed_at, occurred_at, payload, payload_sha256,
            payload_integrity_version, created_at, updated_at, deleted_at
          )
          VALUES (
            $1, $2, $3, 'service_health_check', 'completed',
            'Operational record payload digest verification', 0,
            $4::TIMESTAMPTZ, $4::TIMESTAMPTZ, $5::JSONB, $6, $7, now(), now(), NULL
          )
        `,
        [
          randomUuid(),
          tenant.id,
          externalKey,
          now,
          JSON.stringify(payload),
          payloadDigest,
          operationalRecordPayloadIntegrityVersion
        ]
      );

      const inserted = await client.query<OperationalRecordRow>(
        `
          SELECT external_key, record_type, payload, payload_sha256, payload_integrity_version
          FROM enterprise_operational_records
          WHERE tenant_id = $1
            AND external_key = $2
            AND deleted_at IS NULL
          LIMIT 1
        `,
        [tenant.id, externalKey]
      );
      const insertedRow = inserted.rows[0];

      if (!insertedRow) {
        return failed("operational-record-payload-digest-postgres", {
          reason: "Inserted digest verification record was not readable."
        });
      }

      assertOperationalRecordPayloadDigest(insertedRow);

      await client.query(
        `
          UPDATE enterprise_operational_records
          SET payload = payload || '{"tampered": true}'::JSONB,
              updated_at = now()
          WHERE tenant_id = $1
            AND external_key = $2
        `,
        [tenant.id, externalKey]
      );

      const tampered = await client.query<OperationalRecordRow>(
        `
          SELECT external_key, record_type, payload, payload_sha256, payload_integrity_version
          FROM enterprise_operational_records
          WHERE tenant_id = $1
            AND external_key = $2
            AND deleted_at IS NULL
          LIMIT 1
        `,
        [tenant.id, externalKey]
      );
      let tamperDetected = false;

      try {
        assertOperationalRecordPayloadDigest(tampered.rows[0] as OperationalRecordRow);
      } catch (error) {
        tamperDetected = error instanceof Error && /payload digest mismatch/.test(error.message);
      }

      if (!tamperDetected) {
        return failed("operational-record-payload-digest-postgres", {
          reason: "Tampered operational record payload was not detected."
        });
      }

      return passed("operational-record-payload-digest-postgres", {
        digestColumn: "payload_sha256",
        integrityVersion: operationalRecordPayloadIntegrityVersion,
        rollbackOnly: true,
        tamperDetected,
        tenantExternalKey: tenant.external_key
      });
    } catch (error) {
      return failed("operational-record-payload-digest-postgres", {
        error: error instanceof Error ? error.message : String(error)
      });
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
    }
  });
}

async function checkOperationalRecordPayloadDigestCoveragePostgres(): Promise<ReadinessCheck> {
  const tenants = await withBackupPostgresClient(async (client) => {
    const result = await client.query<{
      external_key: string;
      id: string;
    }>(
      `
        SELECT id, external_key
        FROM enterprise_tenants
        WHERE deleted_at IS NULL
        ORDER BY external_key ASC
      `
    );

    return result.rows;
  });

  if (!tenants.length) {
    return failed("operational-record-payload-digest-coverage-postgres", {
      connectionSource: backupConnectionSource(),
      reason: "No tenants were visible to the backup inventory connection."
    });
  }

  return withPostgresClient(async (client) => {
    let badVersionRecords = 0;
    let digestMismatchRecords = 0;
    let missingDigestRecords = 0;
    let totalRecords = 0;
    const mismatchByRecordType = new Map<string, { mismatchedDigest: number; total: number }>();
    const missingByRecordType = new Map<string, { missingDigest: number; total: number }>();

    try {
      for (const tenant of tenants) {
        await client.query("SELECT set_config('app.tenant_id', $1, false)", [tenant.id]);
        const coverageResult = await client.query<{
          bad_version_count: string;
          missing_digest_count: string;
          total_count: string;
        }>(
          `
            SELECT
              COUNT(*)::TEXT AS total_count,
              COUNT(*) FILTER (WHERE payload_sha256 IS NULL)::TEXT AS missing_digest_count,
              COUNT(*) FILTER (
                WHERE payload_integrity_version IS DISTINCT FROM $1
              )::TEXT AS bad_version_count
            FROM enterprise_operational_records
            WHERE tenant_id = $2
          `,
          [operationalRecordPayloadIntegrityVersion, tenant.id]
        );
        const coverage = coverageResult.rows[0];

        badVersionRecords += Number.parseInt(coverage?.bad_version_count ?? "0", 10) || 0;
        missingDigestRecords += Number.parseInt(coverage?.missing_digest_count ?? "0", 10) || 0;
        totalRecords += Number.parseInt(coverage?.total_count ?? "0", 10) || 0;

        const tenantMissingRecordTypes = await client.query<{
          missing_digest_count: string;
          record_type: string;
          total_count: string;
        }>(
        `
          SELECT
            record_type,
            COUNT(*)::TEXT AS total_count,
            COUNT(*) FILTER (WHERE payload_sha256 IS NULL)::TEXT AS missing_digest_count
          FROM enterprise_operational_records
          WHERE tenant_id = $1
          GROUP BY record_type
          HAVING COUNT(*) FILTER (WHERE payload_sha256 IS NULL) > 0
          ORDER BY COUNT(*) FILTER (WHERE payload_sha256 IS NULL) DESC, record_type ASC
        `,
          [tenant.id]
        );

        for (const row of tenantMissingRecordTypes.rows) {
          const current = missingByRecordType.get(row.record_type) ?? {
            missingDigest: 0,
            total: 0
          };

          current.missingDigest += Number.parseInt(row.missing_digest_count, 10) || 0;
          current.total += Number.parseInt(row.total_count, 10) || 0;
          missingByRecordType.set(row.record_type, current);
        }

        const digestRows = await client.query<{
          external_key: string;
          payload: unknown;
          payload_sha256: string | null;
          record_type: string;
        }>(
          `
            SELECT external_key, record_type, payload, payload_sha256
            FROM enterprise_operational_records
            WHERE tenant_id = $1
              AND deleted_at IS NULL
          `,
          [tenant.id]
        );

        for (const row of digestRows.rows) {
          if (row.payload_sha256 === operationalRecordPayloadDigest(row.payload)) {
            continue;
          }

          digestMismatchRecords += 1;
          const current = mismatchByRecordType.get(row.record_type) ?? {
            mismatchedDigest: 0,
            total: 0
          };

          current.mismatchedDigest += 1;
          current.total += 1;
          mismatchByRecordType.set(row.record_type, current);
        }
      }

      if (missingDigestRecords || badVersionRecords || digestMismatchRecords) {
        return failed("operational-record-payload-digest-coverage-postgres", {
          badVersionRecords,
          backfillCommand:
            databaseOperationsRunbook.evidence.operationalRecordPayloadBackfillCommand,
          connectionSource: backupConnectionSource(),
          digestMismatchRecords,
          integrityVersion: operationalRecordPayloadIntegrityVersion,
          missingDigestRecords,
          tenantCount: tenants.length,
          topMismatchedRecordTypes: [...mismatchByRecordType.entries()]
            .map(([recordType, coverage]) => ({
              recordType,
              ...coverage
            }))
            .sort((left, right) => right.mismatchedDigest - left.mismatchedDigest)
            .slice(0, 10),
          topMissingRecordTypes: [...missingByRecordType.entries()]
            .map(([recordType, coverage]) => ({
              recordType,
              ...coverage
            }))
            .sort((left, right) => right.missingDigest - left.missingDigest)
            .slice(0, 10),
          totalRecords
        });
      }

      return passed("operational-record-payload-digest-coverage-postgres", {
        badVersionRecords,
        connectionSource: backupConnectionSource(),
        digestMismatchRecords,
        integrityVersion: operationalRecordPayloadIntegrityVersion,
        missingDigestRecords,
        tenantCount: tenants.length,
        totalRecords
      });
    } finally {
      await client.query("SELECT set_config('app.tenant_id', '', false)").catch(() => undefined);
    }
  });
}

async function checkOperationalRecordPayloadNotNullPostgres(): Promise<ReadinessCheck> {
  return withPostgresClient(async (client) => {
    const result = await client.query<{
      attnotnull: boolean;
      is_nullable: string;
    }>(
      `
        SELECT
          attr.attnotnull,
          col.is_nullable
        FROM pg_attribute attr
        JOIN pg_class rel ON rel.oid = attr.attrelid
        JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
        JOIN information_schema.columns col
          ON col.table_schema = nsp.nspname
         AND col.table_name = rel.relname
         AND col.column_name = attr.attname
        WHERE nsp.nspname = 'public'
          AND rel.relname = 'enterprise_operational_records'
          AND attr.attname = 'payload_sha256'
          AND attr.attnum > 0
          AND NOT attr.attisdropped
        LIMIT 1
      `
    );
    const column = result.rows[0];

    if (!column || !column.attnotnull || column.is_nullable !== "NO") {
      return failed("operational-record-payload-not-null-postgres", {
        attnotnull: column?.attnotnull ?? false,
        column: "payload_sha256",
        isNullable: column?.is_nullable ?? "missing",
        table: "enterprise_operational_records"
      });
    }

    return passed("operational-record-payload-not-null-postgres", {
      attnotnull: true,
      column: "payload_sha256",
      isNullable: "NO",
      table: "enterprise_operational_records"
    });
  });
}

const operationalRecordPayloadConstraintNames = [
  "enterprise_operational_records_payload_sha256_check",
  "enterprise_operational_records_payload_integrity_version_check",
  "enterprise_operational_records_payload_sha256_not_null",
  "enterprise_operational_records_payload_secret_boundary_check"
] as const;

async function checkOperationalRecordPayloadConstraintsPostgres(): Promise<ReadinessCheck> {
  return withPostgresClient(async (client) => {
    const result = await client.query<{
      constraint_name: string;
      constraint_type: string;
      definition: string;
      validated: boolean;
    }>(
      `
        SELECT
          con.conname AS constraint_name,
          con.contype AS constraint_type,
          pg_get_constraintdef(con.oid) AS definition,
          con.convalidated AS validated
        FROM pg_constraint con
        JOIN pg_class rel ON rel.oid = con.conrelid
        JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
        WHERE nsp.nspname = 'public'
          AND rel.relname = 'enterprise_operational_records'
          AND con.conname = ANY($1::TEXT[])
        ORDER BY con.conname
      `,
      [operationalRecordPayloadConstraintNames]
    );
    const rowsByName = new Map(result.rows.map((row) => [row.constraint_name, row]));
    const missingConstraints = operationalRecordPayloadConstraintNames.filter(
      (name) => !rowsByName.has(name)
    );
    const unvalidatedConstraints = result.rows
      .filter((row) => row.constraint_type !== "c" || !row.validated)
      .map((row) => ({
        constraintName: row.constraint_name,
        constraintType: row.constraint_type,
        validated: row.validated
      }));
    const missingDefinitionFragments = [
      {
        constraintName: "enterprise_operational_records_payload_sha256_not_null",
        fragment: "payload_sha256 IS NOT NULL"
      },
      {
        constraintName: "enterprise_operational_records_payload_sha256_check",
        fragment: "payload_sha256"
      },
      {
        constraintName: "enterprise_operational_records_payload_integrity_version_check",
        fragment: "payload_integrity_version"
      },
      {
        constraintName: "enterprise_operational_records_payload_secret_boundary_check",
        fragment: "digentra_jsonb_has_sensitive_key"
      }
    ].filter((requirement) => {
      const row = rowsByName.get(requirement.constraintName);

      return !row?.definition.includes(requirement.fragment);
    });

    if (
      missingConstraints.length ||
      unvalidatedConstraints.length ||
      missingDefinitionFragments.length
    ) {
      return failed("operational-record-payload-constraints-postgres", {
        missingConstraints,
        missingDefinitionFragments,
        unvalidatedConstraints
      });
    }

    return passed("operational-record-payload-constraints-postgres", {
      constraints: [...operationalRecordPayloadConstraintNames],
      convalidated: true,
      table: "enterprise_operational_records"
    });
  });
}

const operationalRecordLifecycleIntegrityConstraintNames = [
  "enterprise_operational_records_identity_payload_shape_check",
  "enterprise_operational_records_lifecycle_timestamp_check",
  "enterprise_operational_records_payload_secret_boundary_check"
] as const;

async function expectOperationalRecordLifecycleInvalidStateBlocked(input: {
  client: PoolClient;
  completedAt?: string | null;
  createdAt?: string;
  deletedAt?: string | null;
  externalKey?: string;
  name: string;
  occurredAt?: string | null;
  orderIndex?: number;
  payload?: unknown;
  relatedEntityId?: string | null;
  relatedEntityType?: string | null;
  severity?: string | null;
  startedAt?: string | null;
  status?: string | null;
  tenantId: string;
  title?: string | null;
  updatedAt?: string;
}): Promise<{ blocked: boolean; error?: string; name: string }> {
  const savepoint = `op_lifecycle_invalid_${input.name}`;
  await input.client.query(`SAVEPOINT ${savepoint}`);

  try {
    const payload = input.payload ?? {
      id: input.externalKey ?? `op_lifecycle_${input.name}`,
      status: input.status ?? "ready"
    };

    await input.client.query(
      `
        INSERT INTO enterprise_operational_records (
          id, tenant_id, external_key, record_type, status, title, severity,
          related_entity_type, related_entity_id, order_index, started_at,
          completed_at, occurred_at, payload, payload_sha256,
          payload_integrity_version, created_at, updated_at, deleted_at
        )
        VALUES (
          $1, $2, $3, 'tenant_health', $4, $5, $6, $7, $8, $9,
          $10::TIMESTAMPTZ, $11::TIMESTAMPTZ, $12::TIMESTAMPTZ, $13::JSONB,
          $14, $15, $16::TIMESTAMPTZ, $17::TIMESTAMPTZ, $18::TIMESTAMPTZ
        )
      `,
      [
        randomUuid(),
        input.tenantId,
        input.externalKey ?? `op_lifecycle_${randomUUID()}`,
        input.status ?? "ready",
        input.title === undefined ? "Operational lifecycle verification" : input.title,
        input.severity ?? "info",
        input.relatedEntityType ?? "enterprise_verification",
        input.relatedEntityId ?? `verification_${randomUUID()}`,
        input.orderIndex ?? 0,
        input.startedAt ?? null,
        input.completedAt ?? null,
        input.occurredAt ?? "2026-06-18T10:00:00.000Z",
        JSON.stringify(payload),
        operationalRecordPayloadDigest(payload),
        operationalRecordPayloadIntegrityVersion,
        input.createdAt ?? "2026-06-18T10:00:00.000Z",
        input.updatedAt ?? "2026-06-18T10:00:00.000Z",
        input.deletedAt ?? null
      ]
    );
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return { blocked: false, name: input.name };
  } catch (error) {
    const postgresErrorCode =
      typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: string }).code
        : undefined;
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return {
      blocked: postgresErrorCode === "23514",
      error: error instanceof Error ? error.message : String(error),
      name: input.name
    };
  } finally {
    await input.client.query(`RELEASE SAVEPOINT ${savepoint}`).catch(() => undefined);
  }
}

async function checkOperationalRecordLifecycleIntegrityPostgres(): Promise<ReadinessCheck> {
  return withPostgresClient(async (client) => {
    await client.query("BEGIN");

    try {
      const result = await client.query<{
        constraint_name: string;
        constraint_type: string;
        definition: string;
        validated: boolean;
      }>(
        `
          SELECT
            con.conname AS constraint_name,
            con.contype AS constraint_type,
            pg_get_constraintdef(con.oid) AS definition,
            con.convalidated AS validated
          FROM pg_constraint con
          JOIN pg_class rel ON rel.oid = con.conrelid
          JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
          WHERE nsp.nspname = 'public'
            AND rel.relname = 'enterprise_operational_records'
            AND con.conname = ANY($1::TEXT[])
          ORDER BY con.conname
        `,
        [operationalRecordLifecycleIntegrityConstraintNames]
      );
      const rowsByName = new Map(result.rows.map((row) => [row.constraint_name, row]));
      const missingConstraints = operationalRecordLifecycleIntegrityConstraintNames.filter(
        (name) => !rowsByName.has(name)
      );
      const unvalidatedConstraints = result.rows
        .filter((row) => row.constraint_type !== "c" || !row.validated)
        .map((row) => ({
          constraintName: row.constraint_name,
          constraintType: row.constraint_type,
          validated: row.validated
        }));
      const missingDefinitionFragments = [
        {
          constraintName: "enterprise_operational_records_identity_payload_shape_check",
          fragment: "btrim(external_key)"
        },
        {
          constraintName: "enterprise_operational_records_identity_payload_shape_check",
          fragment: "jsonb_typeof(payload)"
        },
        {
          constraintName: "enterprise_operational_records_identity_payload_shape_check",
          fragment: "status"
        },
        {
          constraintName: "enterprise_operational_records_lifecycle_timestamp_check",
          fragment: "order_index >= 0"
        },
        {
          constraintName: "enterprise_operational_records_lifecycle_timestamp_check",
          fragment: "completed_at >= started_at"
        },
        {
          constraintName: "enterprise_operational_records_payload_secret_boundary_check",
          fragment: "digentra_jsonb_has_sensitive_key"
        }
      ].filter((requirement) => {
        const row = rowsByName.get(requirement.constraintName);

        return !row?.definition.includes(requirement.fragment);
      });

      if (
        missingConstraints.length ||
        unvalidatedConstraints.length ||
        missingDefinitionFragments.length
      ) {
        return failed("operational-record-lifecycle-integrity-postgres", {
          missingConstraints,
          missingDefinitionFragments,
          unvalidatedConstraints
        });
      }

      const tokenHashIndexResult = await client.query<{ indexname: string; indexdef: string }>(
        `
          SELECT indexname, indexdef
          FROM pg_indexes
          WHERE schemaname = 'public'
            AND tablename = 'enterprise_sessions'
            AND indexname = 'enterprise_sessions_active_token_hash_idx'
          LIMIT 1
        `
      );
      const tokenHashIndex = tokenHashIndexResult.rows[0];

      if (
        !tokenHashIndex ||
        !tokenHashIndex.indexdef.includes("tenant_id") ||
        !tokenHashIndex.indexdef.includes("token_hash") ||
        !tokenHashIndex.indexdef.includes("status = 'active'")
      ) {
        return failed("session-lifecycle-integrity-postgres", {
          missingIndex: "enterprise_sessions_active_token_hash_idx",
          tokenHashIndex
        });
      }

      const tenant = await readVerificationTenant(client);

      if (!tenant) {
        return failed("operational-record-lifecycle-integrity-postgres", {
          reason: "No enterprise tenant was available after state import."
        });
      }

      await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant.id]);

      const invalidCases = [
        await expectOperationalRecordLifecycleInvalidStateBlocked({
          client,
          externalKey: "   ",
          name: "blank_external_key",
          tenantId: tenant.id
        }),
        await expectOperationalRecordLifecycleInvalidStateBlocked({
          client,
          name: "blank_title",
          tenantId: tenant.id,
          title: "   "
        }),
        await expectOperationalRecordLifecycleInvalidStateBlocked({
          client,
          name: "payload_not_object",
          payload: [],
          tenantId: tenant.id
        }),
        await expectOperationalRecordLifecycleInvalidStateBlocked({
          client,
          name: "payload_secret_key",
          payload: {
            id: "op_secret_boundary",
            metadata: {
              apiKey: "must-not-store",
              clientSecret: "must-not-store",
              rawClaims: {
                id_token: "must-not-store"
              }
            },
            status: "ready"
          },
          tenantId: tenant.id
        }),
        await expectOperationalRecordLifecycleInvalidStateBlocked({
          client,
          name: "status_free_form",
          status: "needs review now",
          tenantId: tenant.id
        }),
        await expectOperationalRecordLifecycleInvalidStateBlocked({
          client,
          name: "severity_free_form",
          severity: "sev one",
          tenantId: tenant.id
        }),
        await expectOperationalRecordLifecycleInvalidStateBlocked({
          client,
          name: "negative_order_index",
          orderIndex: -1,
          tenantId: tenant.id
        }),
        await expectOperationalRecordLifecycleInvalidStateBlocked({
          client,
          completedAt: "2026-06-18T10:59:59.000Z",
          name: "completed_before_started",
          startedAt: "2026-06-18T11:00:00.000Z",
          tenantId: tenant.id
        }),
        await expectOperationalRecordLifecycleInvalidStateBlocked({
          client,
          completedAt: "2026-06-18T09:59:59.000Z",
          name: "completed_before_occurred",
          occurredAt: "2026-06-18T10:00:00.000Z",
          tenantId: tenant.id
        }),
        await expectOperationalRecordLifecycleInvalidStateBlocked({
          client,
          name: "updated_before_created",
          tenantId: tenant.id,
          updatedAt: "2026-06-18T09:59:59.000Z"
        }),
        await expectOperationalRecordLifecycleInvalidStateBlocked({
          client,
          deletedAt: "2026-06-18T09:59:59.000Z",
          name: "deleted_before_created",
          tenantId: tenant.id
        })
      ];
      const unblockedInvalidCases = invalidCases.filter((invalidCase) => !invalidCase.blocked);

      if (unblockedInvalidCases.length) {
        return failed("operational-record-lifecycle-integrity-postgres", {
          invalidCases
        });
      }

      return passed("operational-record-lifecycle-integrity-postgres", {
        constraints: [...operationalRecordLifecycleIntegrityConstraintNames],
        convalidated: true,
        invalidCasesBlocked: invalidCases.map((invalidCase) => invalidCase.name),
        rollbackOnly: true,
        table: "enterprise_operational_records",
        tenantExternalKey: tenant.external_key
      });
    } catch (error) {
      return failed("operational-record-lifecycle-integrity-postgres", {
        error: error instanceof Error ? error.message : String(error)
      });
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
    }
  });
}

async function expectApiIdempotencyInvalidRowBlocked(input: {
  actorUserId?: string | null;
  client: PoolClient;
  completedAt?: string | null;
  name: string;
  operationKey?: string;
  recoveryCiphertext?: string | null;
  recoveryExpiresAt?: string | null;
  recoveryPurpose?: string | null;
  requestHash: string;
  requestMethod?: string;
  requestPath?: string;
  responseBody?: Record<string, unknown>;
  responseStatus?: number | null;
  status: "completed" | "failed" | "processing";
  tenantId: string;
}): Promise<{ blocked: boolean; error?: string; name: string }> {
  const savepoint = `api_idempotency_invalid_${input.name}`;
  await input.client.query(`SAVEPOINT ${savepoint}`);

  try {
    await input.client.query(
      `
        INSERT INTO enterprise_api_idempotency_keys (
          id, tenant_id, actor_user_id, operation_key, idempotency_key,
          request_hash, request_method, request_path, status, locked_until,
          response_status, response_body, completed_at,
          recovery_ciphertext, recovery_purpose, recovery_expires_at
        )
        VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8,
          $9, now() + interval '30 seconds', $10, $11::JSONB, $12,
          $13, $14, $15
        )
      `,
      [
        randomUuid(),
        input.tenantId,
        input.actorUserId ?? null,
        input.operationKey ?? `verify-api-idempotency-${input.name}`,
        `verify_${input.name}_${Date.now()}_${randomUUID().slice(0, 8)}`,
        input.requestHash,
        input.requestMethod ?? "POST",
        input.requestPath ?? "/enterprise/ai/jobs",
        input.status,
        input.responseStatus ?? null,
        input.responseBody ? JSON.stringify(input.responseBody) : null,
        input.completedAt ?? null,
        input.recoveryCiphertext ?? null,
        input.recoveryPurpose ?? null,
        input.recoveryExpiresAt ?? null
      ]
    );
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return { blocked: false, name: input.name };
  } catch (error) {
    const postgresErrorCode =
      typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: string }).code
        : undefined;
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return {
      blocked: postgresErrorCode === "23514",
      error: error instanceof Error ? error.message : String(error),
      name: input.name
    };
  } finally {
    await input.client.query(`RELEASE SAVEPOINT ${savepoint}`).catch(() => undefined);
  }
}

async function checkApiIdempotencyRequestHashPostgres(): Promise<ReadinessCheck> {
  return withPostgresClient(async (client) => {
    await client.query("BEGIN");

    try {
      const constraintNames = [
        "enterprise_api_idempotency_keys_request_hash_check",
        "enterprise_api_idempotency_keys_response_secret_boundary_check",
        "enterprise_api_idempotency_keys_recovery_custody_check"
      ];
      const constraintResult = await client.query<{
        constraint_name: string;
        constraint_type: string;
        definition: string;
        validated: boolean;
      }>(
        `
          SELECT
            con.conname AS constraint_name,
            con.contype AS constraint_type,
            pg_get_constraintdef(con.oid) AS definition,
            con.convalidated AS validated
          FROM pg_constraint con
          JOIN pg_class rel ON rel.oid = con.conrelid
          JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
          WHERE nsp.nspname = 'public'
            AND rel.relname = 'enterprise_api_idempotency_keys'
            AND con.conname = ANY($1::TEXT[])
          ORDER BY con.conname
        `,
        [constraintNames]
      );
      const rowsByName = new Map(
        constraintResult.rows.map((row) => [row.constraint_name, row])
      );
      const requestHashConstraint = rowsByName.get(
        "enterprise_api_idempotency_keys_request_hash_check"
      );
      const secretBoundaryConstraint = rowsByName.get(
        "enterprise_api_idempotency_keys_response_secret_boundary_check"
      );
      const recoveryCustodyConstraint = rowsByName.get(
        "enterprise_api_idempotency_keys_recovery_custody_check"
      );
      const missingConstraints = constraintNames.filter((name) => !rowsByName.has(name));
      const unvalidatedConstraints = constraintResult.rows
        .filter((row) => row.constraint_type !== "c" || !row.validated)
        .map((row) => ({
          constraintName: row.constraint_name,
          constraintType: row.constraint_type,
          validated: row.validated
        }));
      const missingDefinitionFragments = [
        {
          constraintName: "enterprise_api_idempotency_keys_request_hash_check",
          constraint: requestHashConstraint,
          fragment: "^[a-f0-9]{64}$"
        },
        {
          constraintName: "enterprise_api_idempotency_keys_response_secret_boundary_check",
          constraint: secretBoundaryConstraint,
          fragment: "digentra_jsonb_has_sensitive_key"
        },
        {
          constraintName: "enterprise_api_idempotency_keys_recovery_custody_check",
          constraint: recoveryCustodyConstraint,
          fragment: "enterprise.invitations.create"
        },
        {
          constraintName: "enterprise_api_idempotency_keys_recovery_custody_check",
          constraint: recoveryCustodyConstraint,
          fragment: "/api/enterprise/invitations"
        },
        {
          constraintName: "enterprise_api_idempotency_keys_recovery_custody_check",
          constraint: recoveryCustodyConstraint,
          fragment: "invitation_acceptance_code"
        }
      ].filter((requirement) => !requirement.constraint?.definition.includes(requirement.fragment));

      if (
        missingConstraints.length ||
        unvalidatedConstraints.length ||
        missingDefinitionFragments.length
      ) {
        return failed("api-idempotency-request-hash-postgres", {
          missingConstraints,
          missingDefinitionFragments: missingDefinitionFragments.map((requirement) => ({
            constraintName: requirement.constraintName,
            fragment: requirement.fragment
          })),
          unvalidatedConstraints
        });
      }

      const tenant = await readVerificationTenant(client);

      if (!tenant) {
        return failed("api-idempotency-request-hash-postgres", {
          reason: "No enterprise tenant was available after state import."
        });
      }

      const invalidHashCase = await expectApiIdempotencyInvalidRowBlocked({
        client,
        name: "request_hash",
        requestHash: "not-a-sha256-digest",
        status: "processing",
        tenantId: tenant.id
      });
      const responseSecretCase = await expectApiIdempotencyInvalidRowBlocked({
        client,
        name: "response_secret",
        requestHash: "0".repeat(64),
        responseBody: { apiKey: "verify-idempotency-response-secret" },
        responseStatus: 202,
        status: "completed",
        tenantId: tenant.id
      });

      const actorResult = await client.query<{ id: string }>(
        `
          SELECT id
          FROM enterprise_users
          WHERE tenant_id = $1
            AND deleted_at IS NULL
          ORDER BY created_at, id
          LIMIT 1
        `,
        [tenant.id]
      );
      const actor = actorResult.rows[0];

      if (!actor) {
        return failed("api-idempotency-request-hash-postgres", {
          reason: "No enterprise actor was available for invitation recovery verification."
        });
      }

      const completedAt = "2026-07-14T08:00:00.000Z";
      const validCiphertext = `v1:${"A".repeat(16)}:${"B".repeat(43)}`;
      const recoveryResponseBody = {
        result: {
          invitation: {
            id: "verify_invitation_recovery",
            status: "pending"
          }
        },
        success: true
      };
      const recoveryBase = {
        actorUserId: actor.id,
        client,
        completedAt,
        operationKey: "enterprise.invitations.create",
        recoveryCiphertext: validCiphertext,
        recoveryExpiresAt: "2026-07-14T08:04:00.000Z",
        recoveryPurpose: "invitation_acceptance_code",
        requestHash: "1".repeat(64),
        requestMethod: "POST",
        requestPath: "/api/enterprise/invitations",
        responseBody: recoveryResponseBody,
        responseStatus: 201,
        status: "completed" as const,
        tenantId: tenant.id
      };
      const validRecoveryCase = await expectApiIdempotencyInvalidRowBlocked({
        ...recoveryBase,
        name: "recovery_valid"
      });
      const recoveryInvalidCases = [
        await expectApiIdempotencyInvalidRowBlocked({
          ...recoveryBase,
          name: "recovery_missing_actor",
          actorUserId: null
        }),
        await expectApiIdempotencyInvalidRowBlocked({
          ...recoveryBase,
          name: "recovery_plaintext",
          recoveryCiphertext: "00112233445566778899AABBCCDDEEFF"
        }),
        await expectApiIdempotencyInvalidRowBlocked({
          ...recoveryBase,
          name: "recovery_wrong_path",
          requestPath: "/api/enterprise/other"
        }),
        await expectApiIdempotencyInvalidRowBlocked({
          ...recoveryBase,
          name: "recovery_too_long",
          recoveryExpiresAt: "2026-07-14T08:06:00.000Z"
        }),
        await expectApiIdempotencyInvalidRowBlocked({
          ...recoveryBase,
          name: "recovery_extra_response_field",
          responseBody: {
            ...recoveryResponseBody,
            snapshot: { tenantId: tenant.external_key }
          }
        })
      ];

      if (
        !invalidHashCase.blocked ||
        !responseSecretCase.blocked ||
        validRecoveryCase.blocked ||
        recoveryInvalidCases.some((invalidCase) => !invalidCase.blocked)
      ) {
        return failed("api-idempotency-request-hash-postgres", {
          invalidCases: [invalidHashCase, responseSecretCase, ...recoveryInvalidCases],
          validRecoveryCase
        });
      }

      return passed("api-idempotency-request-hash-postgres", {
        convalidated: true,
        constraints: constraintNames,
        invalidCasesBlocked: [
          invalidHashCase.name,
          responseSecretCase.name,
          ...recoveryInvalidCases.map((invalidCase) => invalidCase.name)
        ],
        recoveryCustodyConstraint:
          "enterprise_api_idempotency_keys_recovery_custody_check",
        validRecoveryCaseAccepted: true,
        table: "enterprise_api_idempotency_keys",
        tenantExternalKey: tenant.external_key
      });
    } catch (error) {
      return failed("api-idempotency-request-hash-postgres", {
        error: error instanceof Error ? error.message : String(error)
      });
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
    }
  });
}

const outboxDispatchStateConstraintNames = [
  "enterprise_outbox_events_attempts_nonnegative",
  "enterprise_outbox_events_state_timestamps_check",
  "enterprise_outbox_events_processing_attempted_check",
  "enterprise_outbox_events_sent_error_clear_check",
  "enterprise_outbox_events_payload_secret_boundary_check"
] as const;

async function expectOutboxInvalidStateBlocked(input: {
  attempts: number;
  client: PoolClient;
  lastAttemptedAt: string | null;
  lastError: string | null;
  name: string;
  payload?: Record<string, unknown>;
  processedAt: string | null;
  status: "failed" | "pending" | "processing" | "sent";
  tenantId: string;
}): Promise<{ blocked: boolean; error?: string; name: string }> {
  const savepoint = `outbox_invalid_${input.name}`;
  await input.client.query(`SAVEPOINT ${savepoint}`);

  try {
    await input.client.query(
      `
        INSERT INTO enterprise_outbox_events (
          id, tenant_id, aggregate_type, aggregate_id, event_type, payload,
          status, attempts, available_at, created_at, processed_at,
          last_attempted_at, last_error
        )
        VALUES (
          $1, $2, 'verification', NULL, 'verify.outbox.invalid_state',
          $8::JSONB, $3, $4, now(), now(), $5::TIMESTAMPTZ,
          $6::TIMESTAMPTZ, $7
        )
      `,
      [
        randomUuid(),
        input.tenantId,
        input.status,
        input.attempts,
        input.processedAt,
        input.lastAttemptedAt,
        input.lastError,
        JSON.stringify(input.payload ?? {})
      ]
    );
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return { blocked: false, name: input.name };
  } catch (error) {
    const postgresErrorCode =
      typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: string }).code
        : undefined;
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return {
      blocked: postgresErrorCode === "23514",
      error: error instanceof Error ? error.message : String(error),
      name: input.name
    };
  } finally {
    await input.client.query(`RELEASE SAVEPOINT ${savepoint}`).catch(() => undefined);
  }
}

async function checkOutboxDispatchStatePostgres(): Promise<ReadinessCheck> {
  return withPostgresClient(async (client) => {
    await client.query("BEGIN");

    try {
      const result = await client.query<{
        constraint_name: string;
        constraint_type: string;
        definition: string;
        validated: boolean;
      }>(
        `
          SELECT
            con.conname AS constraint_name,
            con.contype AS constraint_type,
            pg_get_constraintdef(con.oid) AS definition,
            con.convalidated AS validated
          FROM pg_constraint con
          JOIN pg_class rel ON rel.oid = con.conrelid
          JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
          WHERE nsp.nspname = 'public'
            AND rel.relname = 'enterprise_outbox_events'
            AND con.conname = ANY($1::TEXT[])
          ORDER BY con.conname
        `,
        [outboxDispatchStateConstraintNames]
      );
      const rowsByName = new Map(result.rows.map((row) => [row.constraint_name, row]));
      const missingConstraints = outboxDispatchStateConstraintNames.filter(
        (name) => !rowsByName.has(name)
      );
      const unvalidatedConstraints = result.rows
        .filter((row) => row.constraint_type !== "c" || !row.validated)
        .map((row) => ({
          constraintName: row.constraint_name,
          constraintType: row.constraint_type,
          validated: row.validated
        }));
      const missingDefinitionFragments = [
        {
          constraintName: "enterprise_outbox_events_attempts_nonnegative",
          fragment: "attempts >= 0"
        },
        {
          constraintName: "enterprise_outbox_events_state_timestamps_check",
          fragment: "processed_at IS NOT NULL"
        },
        {
          constraintName: "enterprise_outbox_events_processing_attempted_check",
          fragment: "last_attempted_at IS NOT NULL"
        },
        {
          constraintName: "enterprise_outbox_events_sent_error_clear_check",
          fragment: "last_error IS NULL"
        },
        {
          constraintName: "enterprise_outbox_events_payload_secret_boundary_check",
          fragment: "digentra_jsonb_has_sensitive_key"
        }
      ].filter((requirement) => {
        const row = rowsByName.get(requirement.constraintName);

        return !row?.definition.includes(requirement.fragment);
      });

      if (
        missingConstraints.length ||
        unvalidatedConstraints.length ||
        missingDefinitionFragments.length
      ) {
        return failed("outbox-dispatch-state-postgres", {
          missingConstraints,
          missingDefinitionFragments,
          unvalidatedConstraints
        });
      }

      const tenant = await readVerificationTenant(client);

      if (!tenant) {
        return failed("outbox-dispatch-state-postgres", {
          reason: "No enterprise tenant was available after state import."
        });
      }

      const now = new Date().toISOString();
      const invalidCaseInputs: Omit<Parameters<typeof expectOutboxInvalidStateBlocked>[0], "client" | "tenantId">[] = [
        {
          attempts: -1,
          lastAttemptedAt: null,
          lastError: null,
          name: "negative_attempts",
          processedAt: null,
          status: "pending"
        },
        {
          attempts: 1,
          lastAttemptedAt: now,
          lastError: null,
          name: "sent_without_processed_at",
          processedAt: null,
          status: "sent"
        },
        {
          attempts: 1,
          lastAttemptedAt: null,
          lastError: null,
          name: "processing_without_last_attempted_at",
          processedAt: null,
          status: "processing"
        },
        {
          attempts: 1,
          lastAttemptedAt: now,
          lastError: "sent events must clear dispatch errors",
          name: "sent_with_last_error",
          processedAt: now,
          status: "sent"
        },
        {
          attempts: 0,
          lastAttemptedAt: null,
          lastError: null,
          name: "payload_secret_key",
          payload: {
            apiKey: "verify-outbox-payload-secret"
          },
          processedAt: null,
          status: "pending"
        }
      ];
      const invalidCases: Awaited<ReturnType<typeof expectOutboxInvalidStateBlocked>>[] = [];

      for (const invalidCaseInput of invalidCaseInputs) {
        invalidCases.push(
          await expectOutboxInvalidStateBlocked({
            ...invalidCaseInput,
            client,
            tenantId: tenant.id
          })
        );
      }
      const unblockedInvalidCases = invalidCases.filter((invalidCase) => !invalidCase.blocked);

      if (unblockedInvalidCases.length) {
        return failed("outbox-dispatch-state-postgres", {
          invalidCases
        });
      }

      return passed("outbox-dispatch-state-postgres", {
        constraints: [...outboxDispatchStateConstraintNames],
        convalidated: true,
        invalidCasesBlocked: invalidCases.map((invalidCase) => invalidCase.name),
        rollbackOnly: true,
        table: "enterprise_outbox_events",
        tenantExternalKey: tenant.external_key
      });
    } catch (error) {
      return failed("outbox-dispatch-state-postgres", {
        error: error instanceof Error ? error.message : String(error)
      });
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
    }
  });
}

async function checkOutboxSmokeTenantHygienePostgres(): Promise<ReadinessCheck> {
  const connectionSource = backupConnectionSource();

  return withBackupPostgresClient(async (client) => {
    try {
      const result = await client.query<{
        created_at: Date | string;
        external_key: string;
        smoke_marker: string | null;
      }>(
        `
          SELECT external_key, created_at, settings->>'smoke' AS smoke_marker
          FROM enterprise_tenants
          WHERE external_key LIKE 'tenant_outbox_smoke_%'
            AND settings->>'smoke' = 'enterprise-ai-outbox-dispatcher'
            AND deleted_at IS NULL
          ORDER BY created_at DESC
          LIMIT 20
        `
      );

      if (result.rows.length) {
        return failed("outbox-smoke-tenant-hygiene-postgres", {
          connectionSource,
          staleSmokeTenants: result.rows
        });
      }

      return passed("outbox-smoke-tenant-hygiene-postgres", {
        cleanupMigration: "054_force_prune_outbox_smoke_tenants.sql",
        connectionSource,
        predicate:
          "external_key LIKE 'tenant_outbox_smoke_%' AND settings->>'smoke' = 'enterprise-ai-outbox-dispatcher'",
        staleSmokeTenantCount: 0,
        table: "enterprise_tenants"
      });
    } catch (error) {
      return failed("outbox-smoke-tenant-hygiene-postgres", {
        error: error instanceof Error ? error.message : String(error)
      });
    }
  });
}

const webhookEventIntegrityConstraintNames = [
  "enterprise_webhook_events_identity_present_check",
  "enterprise_webhook_events_json_shape_check",
  "enterprise_webhook_events_status_timestamp_check",
  "enterprise_webhook_events_processed_order_check",
  "enterprise_webhook_events_failed_error_check",
  "enterprise_webhook_events_secret_boundary_check"
] as const;

async function expectWebhookEventInvalidStateBlocked(input: {
  client: PoolClient;
  errorMessage: string | null;
  eventType: string;
  externalEventId: string | null;
  headers: unknown;
  name: string;
  payload: unknown;
  processedAt: string | null;
  providerKey: string;
  receivedAt: string;
  status: "failed" | "ignored" | "processed" | "received";
  tenantId: string | null;
}): Promise<{ blocked: boolean; error?: string; name: string }> {
  const savepoint = `webhook_event_invalid_${input.name}`;
  await input.client.query(`SAVEPOINT ${savepoint}`);

  try {
    await input.client.query(
      `
        INSERT INTO enterprise_webhook_events (
          id, tenant_id, provider_key, event_type, external_event_id, status,
          headers, payload, error_message, received_at, processed_at
        )
        VALUES (
          $1, $2, $3, $4, $5, $6,
          $7::JSONB, $8::JSONB, $9, $10::TIMESTAMPTZ, $11::TIMESTAMPTZ
        )
      `,
      [
        randomUuid(),
        input.tenantId,
        input.providerKey,
        input.eventType,
        input.externalEventId,
        input.status,
        JSON.stringify(input.headers),
        JSON.stringify(input.payload),
        input.errorMessage,
        input.receivedAt,
        input.processedAt
      ]
    );
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return { blocked: false, name: input.name };
  } catch (error) {
    const postgresErrorCode =
      typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: string }).code
        : undefined;
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return {
      blocked: postgresErrorCode === "23514",
      error: error instanceof Error ? error.message : String(error),
      name: input.name
    };
  } finally {
    await input.client.query(`RELEASE SAVEPOINT ${savepoint}`).catch(() => undefined);
  }
}

async function checkWebhookEventIntegrityPostgres(): Promise<ReadinessCheck> {
  return withPostgresClient(async (client) => {
    await client.query("BEGIN");

    try {
      const result = await client.query<{
        constraint_name: string;
        constraint_type: string;
        definition: string;
        validated: boolean;
      }>(
        `
          SELECT
            con.conname AS constraint_name,
            con.contype AS constraint_type,
            pg_get_constraintdef(con.oid) AS definition,
            con.convalidated AS validated
          FROM pg_constraint con
          JOIN pg_class rel ON rel.oid = con.conrelid
          JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
          WHERE nsp.nspname = 'public'
            AND rel.relname = 'enterprise_webhook_events'
            AND con.conname = ANY($1::TEXT[])
          ORDER BY con.conname
        `,
        [webhookEventIntegrityConstraintNames]
      );
      const rowsByName = new Map(result.rows.map((row) => [row.constraint_name, row]));
      const missingConstraints = webhookEventIntegrityConstraintNames.filter(
        (name) => !rowsByName.has(name)
      );
      const unvalidatedConstraints = result.rows
        .filter((row) => row.constraint_type !== "c" || !row.validated)
        .map((row) => ({
          constraintName: row.constraint_name,
          constraintType: row.constraint_type,
          validated: row.validated
        }));
      const missingDefinitionFragments = [
        {
          constraintName: "enterprise_webhook_events_identity_present_check",
          fragment: "btrim(provider_key)"
        },
        {
          constraintName: "enterprise_webhook_events_json_shape_check",
          fragment: "jsonb_typeof(headers)"
        },
        {
          constraintName: "enterprise_webhook_events_status_timestamp_check",
          fragment: "processed_at IS NOT NULL"
        },
        {
          constraintName: "enterprise_webhook_events_processed_order_check",
          fragment: "processed_at >= received_at"
        },
        {
          constraintName: "enterprise_webhook_events_failed_error_check",
          fragment: "error_message IS NOT NULL"
        },
        {
          constraintName: "enterprise_webhook_events_secret_boundary_check",
          fragment: "digentra_jsonb_has_sensitive_key"
        }
      ].filter((requirement) => {
        const row = rowsByName.get(requirement.constraintName);

        return !row?.definition.includes(requirement.fragment);
      });

      if (
        missingConstraints.length ||
        unvalidatedConstraints.length ||
        missingDefinitionFragments.length
      ) {
        return failed("webhook-event-integrity-postgres", {
          missingConstraints,
          missingDefinitionFragments,
          unvalidatedConstraints
        });
      }

      const tenant = await readVerificationTenant(client);

      if (!tenant) {
        return failed("webhook-event-integrity-postgres", {
          reason: "No enterprise tenant was available after state import."
        });
      }

      const receivedAt = "2026-06-01T12:00:00.000Z";
      const processedAt = "2026-06-01T12:01:00.000Z";
      const baseInvalidWebhookInput = {
        errorMessage: null,
        eventType: "fal.queue.result",
        externalEventId: `verification-${randomUUID()}`,
        headers: {},
        payload: { event: "verification" },
        processedAt: null,
        providerKey: "fal",
        receivedAt,
        status: "received" as const,
        tenantId: tenant.id
      };
      const invalidCaseInputs: Omit<
        Parameters<typeof expectWebhookEventInvalidStateBlocked>[0],
        "client"
      >[] = [
        {
          ...baseInvalidWebhookInput,
          name: "missing_tenant",
          tenantId: null
        },
        {
          ...baseInvalidWebhookInput,
          name: "blank_provider_key",
          providerKey: "   "
        },
        {
          ...baseInvalidWebhookInput,
          eventType: "   ",
          name: "blank_event_type"
        },
        {
          ...baseInvalidWebhookInput,
          externalEventId: "   ",
          name: "blank_external_event_id"
        },
        {
          ...baseInvalidWebhookInput,
          headers: [],
          name: "headers_not_object"
        },
        {
          ...baseInvalidWebhookInput,
          name: "payload_not_object",
          payload: []
        },
        {
          ...baseInvalidWebhookInput,
          name: "processed_without_processed_at",
          status: "processed"
        },
        {
          ...baseInvalidWebhookInput,
          name: "received_with_processed_at",
          processedAt
        },
        {
          ...baseInvalidWebhookInput,
          name: "processed_before_received",
          processedAt: "2026-06-01T11:59:00.000Z",
          status: "processed"
        },
        {
          ...baseInvalidWebhookInput,
          name: "failed_without_error",
          processedAt,
          status: "failed"
        },
        {
          ...baseInvalidWebhookInput,
          errorMessage: "   ",
          name: "failed_blank_error",
          processedAt,
          status: "failed"
        },
        {
          ...baseInvalidWebhookInput,
          headers: {
            authorization: "Bearer raw-webhook-header-token"
          },
          name: "headers_secret_key"
        },
        {
          ...baseInvalidWebhookInput,
          name: "payload_raw_claims",
          payload: {
            event: "verification",
            rawClaims: {
              id_token: "raw-webhook-payload-token"
            }
          }
        }
      ];
      const invalidCases: Awaited<
        ReturnType<typeof expectWebhookEventInvalidStateBlocked>
      >[] = [];

      for (const invalidCaseInput of invalidCaseInputs) {
        invalidCases.push(
          await expectWebhookEventInvalidStateBlocked({
            ...invalidCaseInput,
            client
          })
        );
      }
      const unblockedInvalidCases = invalidCases.filter((invalidCase) => !invalidCase.blocked);

      if (unblockedInvalidCases.length) {
        return failed("webhook-event-integrity-postgres", {
          invalidCases
        });
      }

      return passed("webhook-event-integrity-postgres", {
        constraints: [...webhookEventIntegrityConstraintNames],
        convalidated: true,
        invalidCasesBlocked: invalidCases.map((invalidCase) => invalidCase.name),
        rollbackOnly: true,
        table: "enterprise_webhook_events",
        tenantExternalKey: tenant.external_key
      });
    } catch (error) {
      return failed("webhook-event-integrity-postgres", {
        error: error instanceof Error ? error.message : String(error)
      });
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
    }
  });
}

const policyDecisionIntegrityConstraintNames = [
  "enterprise_policy_decisions_identity_present_check",
  "enterprise_policy_decisions_json_evidence_check",
  "enterprise_policy_decisions_effect_severity_check",
  "enterprise_policy_decisions_effect_context_check",
  "enterprise_policy_decisions_secret_boundary_check"
] as const;

async function expectPolicyDecisionInvalidStateBlocked(input: {
  action: string;
  client: PoolClient;
  context: unknown;
  effect: "allow" | "block" | "require_approval";
  externalKey: string | null;
  name: string;
  reasons: unknown;
  severity: "critical" | "info" | "warning";
  tenantId: string;
}): Promise<{ blocked: boolean; error?: string; name: string }> {
  const savepoint = `policy_decision_invalid_${input.name}`;
  await input.client.query(`SAVEPOINT ${savepoint}`);

  try {
    await input.client.query(
      `
        INSERT INTO enterprise_policy_decisions (
          id, tenant_id, external_key, action, effect, severity, reasons,
          context, created_at
        )
        VALUES (
          $1, $2, $3, $4, $5, $6, $7::JSONB,
          $8::JSONB, now()
        )
      `,
      [
        randomUuid(),
        input.tenantId,
        input.externalKey,
        input.action,
        input.effect,
        input.severity,
        JSON.stringify(input.reasons),
        JSON.stringify(input.context)
      ]
    );
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return { blocked: false, name: input.name };
  } catch (error) {
    const postgresErrorCode =
      typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: string }).code
        : undefined;
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return {
      blocked: postgresErrorCode === "23514",
      error: error instanceof Error ? error.message : String(error),
      name: input.name
    };
  } finally {
    await input.client.query(`RELEASE SAVEPOINT ${savepoint}`).catch(() => undefined);
  }
}

async function checkPolicyDecisionIntegrityPostgres(): Promise<ReadinessCheck> {
  return withPostgresClient(async (client) => {
    await client.query("BEGIN");

    try {
      const result = await client.query<{
        constraint_name: string;
        constraint_type: string;
        definition: string;
        validated: boolean;
      }>(
        `
          SELECT
            con.conname AS constraint_name,
            con.contype AS constraint_type,
            pg_get_constraintdef(con.oid) AS definition,
            con.convalidated AS validated
          FROM pg_constraint con
          JOIN pg_class rel ON rel.oid = con.conrelid
          JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
          WHERE nsp.nspname = 'public'
            AND rel.relname = 'enterprise_policy_decisions'
            AND con.conname = ANY($1::TEXT[])
          ORDER BY con.conname
        `,
        [policyDecisionIntegrityConstraintNames]
      );
      const rowsByName = new Map(result.rows.map((row) => [row.constraint_name, row]));
      const missingConstraints = policyDecisionIntegrityConstraintNames.filter(
        (name) => !rowsByName.has(name)
      );
      const unvalidatedConstraints = result.rows
        .filter((row) => row.constraint_type !== "c" || !row.validated)
        .map((row) => ({
          constraintName: row.constraint_name,
          constraintType: row.constraint_type,
          validated: row.validated
        }));
      const missingDefinitionFragments = [
        {
          constraintName: "enterprise_policy_decisions_identity_present_check",
          fragment: "btrim(action)"
        },
        {
          constraintName: "enterprise_policy_decisions_json_evidence_check",
          fragment: "jsonb_array_length(reasons) > 0"
        },
        {
          constraintName: "enterprise_policy_decisions_effect_severity_check",
          fragment: "severity = 'critical'"
        },
        {
          constraintName: "enterprise_policy_decisions_effect_context_check",
          fragment: "(context ->> 'requiresApproval'::text) = 'true'::text"
        },
        {
          constraintName: "enterprise_policy_decisions_secret_boundary_check",
          fragment: "digentra_jsonb_has_sensitive_key"
        }
      ].filter((requirement) => {
        const row = rowsByName.get(requirement.constraintName);

        return !row?.definition.includes(requirement.fragment);
      });

      if (
        missingConstraints.length ||
        unvalidatedConstraints.length ||
        missingDefinitionFragments.length
      ) {
        return failed("policy-decision-integrity-postgres", {
          missingConstraints,
          missingDefinitionFragments,
          unvalidatedConstraints
        });
      }

      const tenant = await readVerificationTenant(client);

      if (!tenant) {
        return failed("policy-decision-integrity-postgres", {
          reason: "No enterprise tenant was available after state import."
        });
      }

      const validContext = (legacyId: string) => ({
        allowed: true,
        entityType: "resource",
        legacyId,
        requiresApproval: false,
        ruleIds: []
      });
      const baseExternalKey = `policy_decision_verification_${randomUUID()}`;
      const baseInvalidDecisionInput = {
        action: "assignment.create",
        context: validContext(baseExternalKey),
        effect: "allow" as const,
        externalKey: baseExternalKey,
        reasons: ["Policy check passed."],
        severity: "info" as const,
        tenantId: tenant.id
      };
      const invalidCaseInputs: Omit<
        Parameters<typeof expectPolicyDecisionInvalidStateBlocked>[0],
        "client"
      >[] = [
        {
          ...baseInvalidDecisionInput,
          externalKey: null,
          name: "missing_external_key"
        },
        {
          ...baseInvalidDecisionInput,
          externalKey: "   ",
          name: "blank_external_key"
        },
        {
          ...baseInvalidDecisionInput,
          action: "   ",
          name: "blank_action"
        },
        {
          ...baseInvalidDecisionInput,
          name: "reasons_not_array",
          reasons: {}
        },
        {
          ...baseInvalidDecisionInput,
          name: "empty_reasons",
          reasons: []
        },
        {
          ...baseInvalidDecisionInput,
          context: [],
          name: "context_not_object"
        },
        {
          ...baseInvalidDecisionInput,
          context: {
            allowed: true,
            legacyId: baseExternalKey,
            ruleIds: []
          },
          name: "context_missing_requires_approval"
        },
        {
          ...baseInvalidDecisionInput,
          name: "allow_warning_severity",
          severity: "warning"
        },
        {
          ...baseInvalidDecisionInput,
          effect: "require_approval",
          name: "approval_non_warning_severity",
          severity: "critical"
        },
        {
          ...baseInvalidDecisionInput,
          effect: "block",
          name: "block_info_severity",
          severity: "info"
        },
        {
          ...baseInvalidDecisionInput,
          context: {
            allowed: false,
            entityType: "resource",
            legacyId: baseExternalKey,
            requiresApproval: false,
            ruleIds: []
          },
          name: "allow_context_denied"
        },
        {
          ...baseInvalidDecisionInput,
          context: {
            allowed: false,
            entityType: "resource",
            legacyId: baseExternalKey,
            requiresApproval: false,
            ruleIds: []
          },
          effect: "require_approval",
          name: "approval_context_not_requires",
          severity: "warning"
        },
        {
          ...baseInvalidDecisionInput,
          context: {
            allowed: true,
            entityType: "resource",
            legacyId: baseExternalKey,
            requiresApproval: false,
            ruleIds: []
          },
          effect: "block",
          name: "block_context_allowed",
          severity: "critical"
        },
        {
          ...baseInvalidDecisionInput,
          name: "reasons_secret_key",
          reasons: [
            {
              apiKey: "verify-policy-reason-secret"
            }
          ]
        },
        {
          ...baseInvalidDecisionInput,
          context: {
            ...validContext(baseExternalKey),
            rawClaims: {
              id_token: "verify-policy-context-token"
            }
          },
          name: "context_raw_claims"
        }
      ];
      const invalidCases: Awaited<
        ReturnType<typeof expectPolicyDecisionInvalidStateBlocked>
      >[] = [];

      for (const invalidCaseInput of invalidCaseInputs) {
        invalidCases.push(
          await expectPolicyDecisionInvalidStateBlocked({
            ...invalidCaseInput,
            client
          })
        );
      }
      const unblockedInvalidCases = invalidCases.filter((invalidCase) => !invalidCase.blocked);

      if (unblockedInvalidCases.length) {
        return failed("policy-decision-integrity-postgres", {
          invalidCases
        });
      }

      return passed("policy-decision-integrity-postgres", {
        constraints: [...policyDecisionIntegrityConstraintNames],
        convalidated: true,
        invalidCasesBlocked: invalidCases.map((invalidCase) => invalidCase.name),
        rollbackOnly: true,
        table: "enterprise_policy_decisions",
        tenantExternalKey: tenant.external_key
      });
    } catch (error) {
      return failed("policy-decision-integrity-postgres", {
        error: error instanceof Error ? error.message : String(error)
      });
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
    }
  });
}

const integrationIntegrityConstraintNames = [
  "enterprise_integrations_identity_present_check",
  "enterprise_integrations_config_object_check",
  "enterprise_integrations_config_status_check",
  "enterprise_integrations_connected_config_check",
  "enterprise_integrations_secret_boundary_check",
  "enterprise_integrations_lifecycle_timestamps_check"
] as const;

async function expectIntegrationInvalidStateBlocked(input: {
  client: PoolClient;
  config: unknown;
  externalKey: string | null;
  integrationType: "ai_provider" | "billing" | "lms" | "sis" | "sso" | "storage";
  name: string;
  providerKey: string;
  status: "connected" | "disabled" | "needs_attention" | "not_connected";
  tenantId: string;
}): Promise<{ blocked: boolean; error?: string; name: string }> {
  const savepoint = `integration_invalid_${input.name}`;
  await input.client.query(`SAVEPOINT ${savepoint}`);

  try {
    await input.client.query(
      `
        INSERT INTO enterprise_integrations (
          id, tenant_id, external_key, integration_type, provider_key, status,
          config, created_at, updated_at
        )
        VALUES (
          $1, $2, $3, $4, $5, $6,
          $7::JSONB, now(), now()
        )
      `,
      [
        randomUuid(),
        input.tenantId,
        input.externalKey,
        input.integrationType,
        input.providerKey,
        input.status,
        JSON.stringify(input.config)
      ]
    );
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return { blocked: false, name: input.name };
  } catch (error) {
    const postgresErrorCode =
      typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: string }).code
        : undefined;
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return {
      blocked: postgresErrorCode === "23514",
      error: error instanceof Error ? error.message : String(error),
      name: input.name
    };
  } finally {
    await input.client.query(`RELEASE SAVEPOINT ${savepoint}`).catch(() => undefined);
  }
}

async function checkIntegrationIntegrityPostgres(): Promise<ReadinessCheck> {
  return withPostgresClient(async (client) => {
    await client.query("BEGIN");

    try {
      const result = await client.query<{
        constraint_name: string;
        constraint_type: string;
        definition: string;
        validated: boolean;
      }>(
        `
          SELECT
            con.conname AS constraint_name,
            con.contype AS constraint_type,
            pg_get_constraintdef(con.oid) AS definition,
            con.convalidated AS validated
          FROM pg_constraint con
          JOIN pg_class rel ON rel.oid = con.conrelid
          JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
          WHERE nsp.nspname = 'public'
            AND rel.relname = 'enterprise_integrations'
            AND con.conname = ANY($1::TEXT[])
          ORDER BY con.conname
        `,
        [integrationIntegrityConstraintNames]
      );
      const rowsByName = new Map(result.rows.map((row) => [row.constraint_name, row]));
      const missingConstraints = integrationIntegrityConstraintNames.filter(
        (name) => !rowsByName.has(name)
      );
      const unvalidatedConstraints = result.rows
        .filter((row) => row.constraint_type !== "c" || !row.validated)
        .map((row) => ({
          constraintName: row.constraint_name,
          constraintType: row.constraint_type,
          validated: row.validated
        }));
      const missingDefinitionFragments = [
        {
          constraintName: "enterprise_integrations_identity_present_check",
          fragment: "btrim(provider_key)"
        },
        {
          constraintName: "enterprise_integrations_config_object_check",
          fragment: "jsonb_typeof(config)"
        },
        {
          constraintName: "enterprise_integrations_config_status_check",
          fragment: "config ? 'status'"
        },
        {
          constraintName: "enterprise_integrations_connected_config_check",
          fragment: "config <> '{}'::jsonb"
        },
        {
          constraintName: "enterprise_integrations_secret_boundary_check",
          fragment: "digentra_jsonb_has_sensitive_key"
        },
        {
          constraintName: "enterprise_integrations_lifecycle_timestamps_check",
          fragment: "deleted_at >= created_at"
        }
      ].filter((requirement) => {
        const row = rowsByName.get(requirement.constraintName);

        return !row?.definition.includes(requirement.fragment);
      });

      if (
        missingConstraints.length ||
        unvalidatedConstraints.length ||
        missingDefinitionFragments.length
      ) {
        return failed("integration-integrity-postgres", {
          missingConstraints,
          missingDefinitionFragments,
          unvalidatedConstraints
        });
      }

      const tenant = await readVerificationTenant(client);

      if (!tenant) {
        return failed("integration-integrity-postgres", {
          reason: "No enterprise tenant was available after state import."
        });
      }

      const baseExternalKey = `integration_verification_${randomUUID()}`;
      const baseConfig = {
        id: baseExternalKey,
        name: "Verification LMS",
        status: "connected"
      };
      const baseInvalidIntegrationInput = {
        config: baseConfig,
        externalKey: baseExternalKey,
        integrationType: "lms" as const,
        providerKey: baseExternalKey,
        status: "connected" as const,
        tenantId: tenant.id
      };
      const invalidCaseInputs: Omit<
        Parameters<typeof expectIntegrationInvalidStateBlocked>[0],
        "client"
      >[] = [
        {
          ...baseInvalidIntegrationInput,
          externalKey: null,
          name: "missing_external_key"
        },
        {
          ...baseInvalidIntegrationInput,
          externalKey: "   ",
          name: "blank_external_key"
        },
        {
          ...baseInvalidIntegrationInput,
          name: "blank_provider_key",
          providerKey: "   "
        },
        {
          ...baseInvalidIntegrationInput,
          config: [],
          name: "config_not_object"
        },
        {
          ...baseInvalidIntegrationInput,
          config: {
            ...baseConfig,
            status: "connected"
          },
          name: "config_status_mismatch",
          status: "needs_attention"
        },
        {
          ...baseInvalidIntegrationInput,
          config: {},
          name: "connected_empty_config"
        },
        {
          ...baseInvalidIntegrationInput,
          config: {
            name: "Verification LMS",
            status: "connected"
          },
          name: "connected_missing_id"
        },
        {
          ...baseInvalidIntegrationInput,
          config: {
            id: "   ",
            name: "Verification LMS",
            status: "connected"
          },
          name: "connected_blank_id"
        },
        {
          ...baseInvalidIntegrationInput,
          config: {
            ...baseConfig,
            secret: "must-not-store"
          },
          name: "top_level_secret"
        },
        {
          ...baseInvalidIntegrationInput,
          config: {
            ...baseConfig,
            clientSecret: "must-not-store"
          },
          name: "top_level_client_secret"
        },
        {
          ...baseInvalidIntegrationInput,
          config: {
            ...baseConfig,
            oauth: {
              clientSecret: "must-not-store"
            }
          },
          name: "nested_client_secret"
        },
        {
          ...baseInvalidIntegrationInput,
          config: {
            ...baseConfig,
            rawClaims: {
              id_token: "must-not-store"
            }
          },
          name: "nested_raw_claims"
        }
      ];
      const invalidCases: Awaited<
        ReturnType<typeof expectIntegrationInvalidStateBlocked>
      >[] = [];

      for (const invalidCaseInput of invalidCaseInputs) {
        invalidCases.push(
          await expectIntegrationInvalidStateBlocked({
            ...invalidCaseInput,
            client
          })
        );
      }
      const unblockedInvalidCases = invalidCases.filter((invalidCase) => !invalidCase.blocked);

      if (unblockedInvalidCases.length) {
        return failed("integration-integrity-postgres", {
          invalidCases
        });
      }

      return passed("integration-integrity-postgres", {
        constraints: [...integrationIntegrityConstraintNames],
        convalidated: true,
        invalidCasesBlocked: invalidCases.map((invalidCase) => invalidCase.name),
        rollbackOnly: true,
        table: "enterprise_integrations",
        tenantExternalKey: tenant.external_key
      });
    } catch (error) {
      return failed("integration-integrity-postgres", {
        error: error instanceof Error ? error.message : String(error)
      });
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
    }
  });
}

const identityAccessLifecycleIntegrityConstraintNames = [
  "enterprise_user_roles_grant_actor_check",
  "enterprise_invitations_identity_payload_check",
  "enterprise_invitations_token_preview_digest_check",
  "enterprise_invitations_status_timestamp_check",
  "enterprise_access_reviews_review_evidence_check"
] as const;

async function expectRoleGrantInvalidStateBlocked(input: {
  client: PoolClient;
  name: string;
  role: "curriculum_lead" | "owner" | "reviewer" | "school_admin" | "student" | "teacher";
  tenantId: string;
  userId: string;
}): Promise<{ blocked: boolean; error?: string; name: string }> {
  const savepoint = `role_grant_invalid_${input.name}`;
  await input.client.query(`SAVEPOINT ${savepoint}`);

  try {
    await input.client.query(
      `
        INSERT INTO enterprise_user_roles (
          tenant_id, user_id, role, granted_by_user_id, granted_at
        )
        VALUES ($1, $2, $3, $2, now())
      `,
      [
        input.tenantId,
        input.userId,
        input.role
      ]
    );
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return { blocked: false, name: input.name };
  } catch (error) {
    const postgresErrorCode =
      typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: string }).code
        : undefined;
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return {
      blocked: postgresErrorCode === "23514",
      error: error instanceof Error ? error.message : String(error),
      name: input.name
    };
  } finally {
    await input.client.query(`RELEASE SAVEPOINT ${savepoint}`).catch(() => undefined);
  }
}

async function expectInvitationInvalidStateBlocked(input: {
  acceptedAt: string | null;
  acceptedByUserId: string | null;
  client: PoolClient;
  createdAt: string;
  email: string;
  expiresAt: string;
  name: string;
  revokedAt: string | null;
  roles: unknown;
  status: "accepted" | "expired" | "pending" | "revoked";
  tenantId: string;
  tokenPreview: string;
  userId: string;
}): Promise<{ blocked: boolean; error?: string; name: string }> {
  const savepoint = `invitation_invalid_${input.name}`;
  await input.client.query(`SAVEPOINT ${savepoint}`);

  try {
    await input.client.query(
      `
        INSERT INTO enterprise_invitations (
          id, tenant_id, invited_by_user_id, accepted_by_user_id, external_key,
          email, name, roles, status, token_preview, expires_at, accepted_at,
          revoked_at, metadata, created_at
        )
        VALUES (
          $1, $2, $3, $4, $5, $6, 'Verification Invitation',
          $7::JSONB, $8, $9, $10::TIMESTAMPTZ, $11::TIMESTAMPTZ,
          $12::TIMESTAMPTZ, $13::JSONB, $14::TIMESTAMPTZ
        )
      `,
      [
        randomUuid(),
        input.tenantId,
        input.userId,
        input.acceptedByUserId,
        `invitation_verification_${randomUUID()}`,
        input.email,
        JSON.stringify(input.roles),
        input.status,
        input.tokenPreview,
        input.expiresAt,
        input.acceptedAt,
        input.revokedAt,
        JSON.stringify({ legacyId: "invitation_verification" }),
        input.createdAt
      ]
    );
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return { blocked: false, name: input.name };
  } catch (error) {
    const postgresErrorCode =
      typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: string }).code
        : undefined;
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return {
      blocked: postgresErrorCode === "23514",
      error: error instanceof Error ? error.message : String(error),
      name: input.name
    };
  } finally {
    await input.client.query(`RELEASE SAVEPOINT ${savepoint}`).catch(() => undefined);
  }
}

async function expectAccessReviewInvalidStateBlocked(input: {
  client: PoolClient;
  completedAt: string | null;
  completionNote: string | null;
  createdAt: string;
  findings: unknown;
  name: string;
  periodEnd: string;
  periodStart: string;
  resolvedFindingCount: number | null;
  reviewerName: string;
  reviewerRoles: unknown;
  status: "completed" | "open";
  tenantId: string;
  userId: string;
}): Promise<{ blocked: boolean; error?: string; name: string }> {
  const savepoint = `access_review_invalid_${input.name}`;
  await input.client.query(`SAVEPOINT ${savepoint}`);

  try {
    await input.client.query(
      `
        INSERT INTO enterprise_access_reviews (
          id, tenant_id, reviewer_user_id, external_key, status,
          period_start, period_end, reviewer_name, reviewer_roles,
          total_staff_accounts, total_student_accounts, active_sessions,
          privileged_accounts, deprovisioned_accounts, findings,
          resolved_finding_count, completion_note, completed_at, created_at
        )
        VALUES (
          $1, $2, $3, $4, $5, $6::TIMESTAMPTZ, $7::TIMESTAMPTZ,
          $8, $9::JSONB, 10, 100, 4, 2, 1, $10::JSONB,
          $11, $12, $13::TIMESTAMPTZ, $14::TIMESTAMPTZ
        )
      `,
      [
        randomUuid(),
        input.tenantId,
        input.userId,
        `access_review_verification_${randomUUID()}`,
        input.status,
        input.periodStart,
        input.periodEnd,
        input.reviewerName,
        JSON.stringify(input.reviewerRoles),
        JSON.stringify(input.findings),
        input.resolvedFindingCount,
        input.completionNote,
        input.completedAt,
        input.createdAt
      ]
    );
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return { blocked: false, name: input.name };
  } catch (error) {
    const postgresErrorCode =
      typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: string }).code
        : undefined;
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return {
      blocked: postgresErrorCode === "23514",
      error: error instanceof Error ? error.message : String(error),
      name: input.name
    };
  } finally {
    await input.client.query(`RELEASE SAVEPOINT ${savepoint}`).catch(() => undefined);
  }
}

async function checkIdentityAccessLifecycleIntegrityPostgres(): Promise<ReadinessCheck> {
  return withPostgresClient(async (client) => {
    await client.query("BEGIN");

    try {
      const result = await client.query<{
        constraint_name: string;
        constraint_type: string;
        definition: string;
        validated: boolean;
      }>(
        `
          SELECT
            con.conname AS constraint_name,
            con.contype AS constraint_type,
            pg_get_constraintdef(con.oid) AS definition,
            con.convalidated AS validated
          FROM pg_constraint con
          JOIN pg_class rel ON rel.oid = con.conrelid
          JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
          WHERE nsp.nspname = 'public'
            AND con.conname = ANY($1::TEXT[])
          ORDER BY con.conname
        `,
        [identityAccessLifecycleIntegrityConstraintNames]
      );
      const rowsByName = new Map(result.rows.map((row) => [row.constraint_name, row]));
      const missingConstraints = identityAccessLifecycleIntegrityConstraintNames.filter(
        (name) => !rowsByName.has(name)
      );
      const unvalidatedConstraints = result.rows
        .filter((row) => row.constraint_type !== "c" || !row.validated)
        .map((row) => ({
          constraintName: row.constraint_name,
          constraintType: row.constraint_type,
          validated: row.validated
        }));
      const missingDefinitionFragments = [
        {
          constraintName: "enterprise_user_roles_grant_actor_check",
          fragment: "granted_by_user_id <> user_id"
        },
        {
          constraintName: "enterprise_invitations_identity_payload_check",
          fragment: "jsonb_typeof(roles)"
        },
        {
          constraintName: "enterprise_invitations_token_preview_digest_check",
          fragment: "token_preview ~"
        },
        {
          constraintName: "enterprise_invitations_status_timestamp_check",
          fragment: "accepted_by_user_id IS NOT NULL"
        },
        {
          constraintName: "enterprise_access_reviews_review_evidence_check",
          fragment: "period_start <= period_end"
        },
        {
          constraintName: "enterprise_access_reviews_review_evidence_check",
          fragment: "resolved_finding_count <= jsonb_array_length(findings)"
        }
      ].filter((requirement) => {
        const row = rowsByName.get(requirement.constraintName);

        return !row?.definition.includes(requirement.fragment);
      });

      if (
        missingConstraints.length ||
        unvalidatedConstraints.length ||
        missingDefinitionFragments.length
      ) {
        return failed("identity-access-lifecycle-integrity-postgres", {
          missingConstraints,
          missingDefinitionFragments,
          unvalidatedConstraints
        });
      }

      const tenant = await readVerificationTenant(client);

      if (!tenant) {
        return failed("identity-access-lifecycle-integrity-postgres", {
          reason: "No enterprise tenant was available after state import."
        });
      }

      const userResult = await client.query<{ id: string }>(
        `
          SELECT id
          FROM enterprise_users
          WHERE tenant_id = $1
            AND deleted_at IS NULL
          ORDER BY created_at, id
          LIMIT 1
        `,
        [tenant.id]
      );
      const userId = userResult.rows[0]?.id;

      if (!userId) {
        return failed("identity-access-lifecycle-integrity-postgres", {
          reason: "No enterprise user was available after state import."
        });
      }

      const roleVerificationUserId = randomUuid();
      const roleVerificationExternalKey = `role_grant_verification_${randomUUID()}`;
      await client.query(
        `
          INSERT INTO enterprise_users (
            id, tenant_id, external_key, email, name, user_type, status, metadata
          )
          VALUES (
            $1, $2, $3, $4, 'Role Grant Verification User', 'staff', 'active',
            '{}'::JSONB
          )
        `,
        [
          roleVerificationUserId,
          tenant.id,
          roleVerificationExternalKey,
          `${roleVerificationExternalKey}@example.edu`
        ]
      );

      const roleInvalidCases = [
        await expectRoleGrantInvalidStateBlocked({
          client,
          name: "self_granted_role",
          role: "reviewer",
          tenantId: tenant.id,
          userId: roleVerificationUserId
        })
      ];
      const baseInvitationInput = {
        acceptedAt: null,
        acceptedByUserId: null,
        createdAt: "2026-06-18T10:00:00.000Z",
        email: "verify.identity@example.edu",
        expiresAt: "2026-06-25T10:00:00.000Z",
        revokedAt: null,
        roles: ["teacher"],
        status: "pending" as const,
        tokenPreview: `sha256:${"0".repeat(64)}`,
        userId
      };
      const invitationInputs: Omit<
        Parameters<typeof expectInvitationInvalidStateBlocked>[0],
        "client" | "tenantId"
      >[] = [
        {
          ...baseInvitationInput,
          name: "blank_email",
          email: "   "
        },
        {
          ...baseInvitationInput,
          name: "blank_token_preview",
          tokenPreview: "   "
        },
        {
          ...baseInvitationInput,
          name: "plaintext_token_preview",
          tokenPreview: "tok_verification"
        },
        {
          ...baseInvitationInput,
          name: "roles_not_array",
          roles: {}
        },
        {
          ...baseInvitationInput,
          name: "empty_roles",
          roles: []
        },
        {
          ...baseInvitationInput,
          name: "invalid_invitation_role",
          roles: ["owner"]
        },
        {
          ...baseInvitationInput,
          expiresAt: "2026-06-18T10:00:00.000Z",
          name: "expires_not_after_created"
        },
        {
          ...baseInvitationInput,
          name: "accepted_missing_user",
          acceptedAt: "2026-06-18T11:00:00.000Z",
          status: "accepted"
        },
        {
          ...baseInvitationInput,
          acceptedAt: "2026-06-26T10:00:00.000Z",
          acceptedByUserId: userId,
          name: "accepted_after_expiry",
          status: "accepted"
        },
        {
          ...baseInvitationInput,
          name: "revoked_missing_timestamp",
          status: "revoked"
        },
        {
          ...baseInvitationInput,
          name: "pending_with_accepted_at",
          acceptedAt: "2026-06-18T11:00:00.000Z"
        }
      ];
      const invitationInvalidCases: Awaited<
        ReturnType<typeof expectInvitationInvalidStateBlocked>
      >[] = [];

      for (const invalidCaseInput of invitationInputs) {
        invitationInvalidCases.push(
          await expectInvitationInvalidStateBlocked({
            ...invalidCaseInput,
            client,
            tenantId: tenant.id
          })
        );
      }

      const baseReviewInput = {
        completedAt: null,
        completionNote: null,
        createdAt: "2026-06-18T10:00:00.000Z",
        findings: [
          {
            id: "finding_1",
            issue: "Verification finding",
            severity: "warning"
          }
        ],
        periodEnd: "2026-06-18T10:00:00.000Z",
        periodStart: "2026-05-18T10:00:00.000Z",
        resolvedFindingCount: null,
        reviewerName: "Verification Reviewer",
        reviewerRoles: ["owner"],
        status: "open" as const,
        userId
      };
      const accessReviewInputs: Omit<
        Parameters<typeof expectAccessReviewInvalidStateBlocked>[0],
        "client" | "tenantId"
      >[] = [
        {
          ...baseReviewInput,
          name: "blank_reviewer_name",
          reviewerName: "   "
        },
        {
          ...baseReviewInput,
          name: "period_start_after_end",
          periodStart: "2026-06-19T10:00:00.000Z"
        },
        {
          ...baseReviewInput,
          name: "reviewer_roles_not_array",
          reviewerRoles: {}
        },
        {
          ...baseReviewInput,
          name: "empty_reviewer_roles",
          reviewerRoles: []
        },
        {
          ...baseReviewInput,
          name: "findings_not_array",
          findings: {}
        },
        {
          ...baseReviewInput,
          name: "completed_missing_note",
          completedAt: "2026-06-18T12:00:00.000Z",
          resolvedFindingCount: 1,
          status: "completed"
        },
        {
          ...baseReviewInput,
          name: "open_with_completed_at",
          completedAt: "2026-06-18T12:00:00.000Z"
        },
        {
          ...baseReviewInput,
          name: "resolved_count_exceeds_findings",
          completedAt: "2026-06-18T12:00:00.000Z",
          completionNote: "Completed verification review.",
          resolvedFindingCount: 2,
          status: "completed"
        }
      ];
      const accessReviewInvalidCases: Awaited<
        ReturnType<typeof expectAccessReviewInvalidStateBlocked>
      >[] = [];

      for (const invalidCaseInput of accessReviewInputs) {
        accessReviewInvalidCases.push(
          await expectAccessReviewInvalidStateBlocked({
            ...invalidCaseInput,
            client,
            tenantId: tenant.id
          })
        );
      }

      const invalidCases = [
        ...roleInvalidCases,
        ...invitationInvalidCases,
        ...accessReviewInvalidCases
      ];
      const unblockedInvalidCases = invalidCases.filter((invalidCase) => !invalidCase.blocked);

      if (unblockedInvalidCases.length) {
        return failed("identity-access-lifecycle-integrity-postgres", {
          invalidCases
        });
      }

      return passed("identity-access-lifecycle-integrity-postgres", {
        constraints: [...identityAccessLifecycleIntegrityConstraintNames],
        convalidated: true,
        invalidCasesBlocked: invalidCases.map((invalidCase) => invalidCase.name),
        rollbackOnly: true,
        tables: [
          "enterprise_user_roles",
          "enterprise_invitations",
          "enterprise_access_reviews"
        ],
        tenantExternalKey: tenant.external_key
      });
    } catch (error) {
      return failed("identity-access-lifecycle-integrity-postgres", {
        error: error instanceof Error ? error.message : String(error)
      });
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
    }
  });
}

async function checkLegacyInvitationCredentialCutoverPostgres(): Promise<ReadinessCheck> {
  return withMigrationPostgresClient(async (client) => {
    await client.query("BEGIN");

    try {
      const migration = (await loadMigrationFiles()).find(
        ({ name }) =>
          name === "120_repair_legacy_pending_invitation_credential_revocation.sql"
      );

      if (!migration) {
        return failed("legacy-invitation-credential-cutover-postgres", {
          failureCode: "credential_cutover_migration_missing"
        });
      }

      const evidence = await verifyLegacyInvitationCredentialCutover({
        client,
        migrationUpSql: migration.upSql
      });
      const evaluation = evaluateLegacyInvitationCredentialCutoverEvidence(evidence);

      if (!evaluation.valid) {
        return failed("legacy-invitation-credential-cutover-postgres", {
          failures: evaluation.failures,
          forceRowLevelSecurity: evidence.forceRowLevelSecurity,
          tenants: evidence.tenants
        });
      }

      return passed("legacy-invitation-credential-cutover-postgres", {
        forceRowLevelSecurity: true,
        migration:
          "120_repair_legacy_pending_invitation_credential_revocation.sql",
        rollbackOnly: true,
        tenantScopedFixtureCount: evidence.tenants.length,
        tenantVisibilityCounts: evidence.tenants.map(
          ({ tenantLabel, visibleFixtureCount }) => ({
            tenantLabel,
            visibleFixtureCount
          })
        )
      });
    } catch (error) {
      const postgresCode =
        typeof error === "object" && error !== null && "code" in error
          ? (error as { code?: string }).code
          : undefined;

      return failed("legacy-invitation-credential-cutover-postgres", {
        failureCode: "credential_cutover_execution_failed",
        postgresCode: postgresCode ?? null
      });
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
    }
  });
}

async function checkIdentityAuthDeprovisionRacePostgres(): Promise<ReadinessCheck> {
  const tenant = await withPostgresClient(async (client) => {
    await client.query("BEGIN");

    try {
      return await readVerificationTenant(client);
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
    }
  });

  if (!tenant) {
    return failed("identity-auth-deprovision-race-postgres", {
      failureCode: "verification_tenant_unavailable"
    });
  }

  try {
    const fixturePool = createPostgresPool(loadDatabaseRoleDrillConfig());

    try {
      const evidence = await verifyEnterpriseIdentityAuthDeprovisionRaces({
        fixturePool,
        runtimePool: getPostgresPool(),
        tenantExternalKey: tenant.external_key,
        tenantId: tenant.id
      });
      const evaluation = evaluateEnterpriseIdentityAuthRaceEvidence(evidence);

      if (!evaluation.valid) {
        return failed("identity-auth-deprovision-race-postgres", {
          failures: evaluation.failures,
          scenarios: evidence.scenarios.map((scenario) => ({
            authErrorStatus: scenario.authErrorStatus,
            authRejected: scenario.authRejected,
            invitationStatus: scenario.invitationStatus,
            lockObserved: scenario.lockObserved,
            name: scenario.name,
            sessionCount: scenario.sessionCount,
            userDeprovisionedAtPresent: scenario.userDeprovisionedAtPresent,
            userStatus: scenario.userStatus
          }))
        });
      }

      return passed("identity-auth-deprovision-race-postgres", {
        cleanupRequired: true,
        committedDeprovisionObserved: true,
        scenarios: evidence.scenarios.map((scenario) => scenario.name),
        tenantScoped: true,
        twoTransactionLockObserved: evidence.scenarios.every(
          (scenario) => scenario.lockObserved
        )
      });
    } finally {
      await fixturePool.end();
    }
  } catch {
    return failed("identity-auth-deprovision-race-postgres", {
      failureCode: "identity_auth_race_execution_failed"
    });
  }
}

const rosterClassroomLifecycleIntegrityConstraintNames = [
  "enterprise_classrooms_identity_payload_check",
  "enterprise_classrooms_lifecycle_timestamp_check",
  "enterprise_operational_records_roster_lifecycle_payload_check"
] as const;

async function expectClassroomInvalidStateBlocked(input: {
  classroomName: string;
  client: PoolClient;
  createdAt: string;
  deletedAt: string | null;
  externalKey: string | null;
  gradeLevel: string;
  metadata: unknown;
  name: string;
  subjectFocus: unknown;
  tenantId: string;
  updatedAt: string;
}): Promise<{ blocked: boolean; error?: string; name: string }> {
  const savepoint = `classroom_invalid_${input.name}`;
  await input.client.query(`SAVEPOINT ${savepoint}`);

  try {
    await input.client.query(
      `
        INSERT INTO enterprise_classrooms (
          id, tenant_id, external_key, name, grade_level, student_count,
          subject_focus, status, metadata, created_at, updated_at, deleted_at
        )
        VALUES (
          $1, $2, $3, $4, $5, 0, $6::JSONB, 'active', $7::JSONB,
          $8::TIMESTAMPTZ, $9::TIMESTAMPTZ, $10::TIMESTAMPTZ
        )
      `,
      [
        randomUuid(),
        input.tenantId,
        input.externalKey,
        input.classroomName,
        input.gradeLevel,
        JSON.stringify(input.subjectFocus),
        JSON.stringify(input.metadata),
        input.createdAt,
        input.updatedAt,
        input.deletedAt
      ]
    );
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return { blocked: false, name: input.name };
  } catch (error) {
    const postgresErrorCode =
      typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: string }).code
        : undefined;
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return {
      blocked: postgresErrorCode === "23514",
      error: error instanceof Error ? error.message : String(error),
      name: input.name
    };
  } finally {
    await input.client.query(`RELEASE SAVEPOINT ${savepoint}`).catch(() => undefined);
  }
}

async function expectRosterOperationalRecordInvalidStateBlocked(input: {
  client: PoolClient;
  externalKey: string;
  name: string;
  payload: Record<string, unknown>;
  recordType: "roster_import_issue" | "roster_import_run" | "roster_sync_job" | "roster_sync_run";
  status: string | null;
  tenantId: string;
}): Promise<{ blocked: boolean; error?: string; name: string }> {
  const savepoint = `roster_op_invalid_${input.name}`;
  await input.client.query(`SAVEPOINT ${savepoint}`);

  try {
    await input.client.query(
      `
        INSERT INTO enterprise_operational_records (
          id, tenant_id, external_key, record_type, status, title, order_index,
          payload, payload_sha256, payload_integrity_version
        )
        VALUES (
          $1, $2, $3, $4, $5, 'Roster lifecycle verification', 0,
          $6::JSONB, $7, $8
        )
      `,
      [
        randomUuid(),
        input.tenantId,
        input.externalKey,
        input.recordType,
        input.status,
        JSON.stringify(input.payload),
        operationalRecordPayloadDigest(input.payload),
        operationalRecordPayloadIntegrityVersion
      ]
    );
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return { blocked: false, name: input.name };
  } catch (error) {
    const postgresErrorCode =
      typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: string }).code
        : undefined;
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return {
      blocked: postgresErrorCode === "23514",
      error: error instanceof Error ? error.message : String(error),
      name: input.name
    };
  } finally {
    await input.client.query(`RELEASE SAVEPOINT ${savepoint}`).catch(() => undefined);
  }
}

function rosterImportSummaryFixture(): Record<string, number> {
  return {
    classroomsSkipped: 0,
    classroomsToCreate: 1,
    conflicts: 0,
    errors: 0,
    studentsSkipped: 0,
    studentsToCreate: 0,
    teachersSkipped: 0,
    teachersToCreate: 1,
    warnings: 0
  };
}

async function checkRosterClassroomLifecycleIntegrityPostgres(): Promise<ReadinessCheck> {
  return withPostgresClient(async (client) => {
    await client.query("BEGIN");

    try {
      const result = await client.query<{
        constraint_name: string;
        constraint_type: string;
        definition: string;
        validated: boolean;
      }>(
        `
          SELECT
            con.conname AS constraint_name,
            con.contype AS constraint_type,
            pg_get_constraintdef(con.oid) AS definition,
            con.convalidated AS validated
          FROM pg_constraint con
          JOIN pg_class rel ON rel.oid = con.conrelid
          JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
          WHERE nsp.nspname = 'public'
            AND con.conname = ANY($1::TEXT[])
          ORDER BY con.conname
        `,
        [rosterClassroomLifecycleIntegrityConstraintNames]
      );
      const rowsByName = new Map(result.rows.map((row) => [row.constraint_name, row]));
      const missingConstraints = rosterClassroomLifecycleIntegrityConstraintNames.filter(
        (name) => !rowsByName.has(name)
      );
      const unvalidatedConstraints = result.rows
        .filter((row) => row.constraint_type !== "c" || !row.validated)
        .map((row) => ({
          constraintName: row.constraint_name,
          constraintType: row.constraint_type,
          validated: row.validated
        }));
      const missingDefinitionFragments = [
        {
          constraintName: "enterprise_classrooms_identity_payload_check",
          fragment: "jsonb_typeof(subject_focus)"
        },
        {
          constraintName: "enterprise_classrooms_lifecycle_timestamp_check",
          fragment: "updated_at >= created_at"
        },
        {
          constraintName: "enterprise_operational_records_roster_lifecycle_payload_check",
          fragment: "roster_import_run"
        },
        {
          constraintName: "enterprise_operational_records_roster_lifecycle_payload_check",
          fragment: "roster_sync_job"
        },
        {
          constraintName: "enterprise_operational_records_roster_lifecycle_payload_check",
          fragment: "digentra_jsonb_has_sensitive_key"
        }
      ].filter((requirement) => {
        const row = rowsByName.get(requirement.constraintName);

        return !row?.definition.includes(requirement.fragment);
      });

      if (
        missingConstraints.length ||
        unvalidatedConstraints.length ||
        missingDefinitionFragments.length
      ) {
        return failed("roster-classroom-lifecycle-integrity-postgres", {
          missingConstraints,
          missingDefinitionFragments,
          unvalidatedConstraints
        });
      }

      const tenant = await readVerificationTenant(client);

      if (!tenant) {
        return failed("roster-classroom-lifecycle-integrity-postgres", {
          reason: "No enterprise tenant was available after state import."
        });
      }

      const createdAt = "2026-06-18T10:00:00.000Z";
      const updatedAt = "2026-06-18T11:00:00.000Z";
      const classroomBase = {
        classroomName: "Verification Classroom",
        client,
        createdAt,
        deletedAt: null,
        externalKey: `classroom_verification_${randomUUID()}`,
        gradeLevel: "Grade 5",
        metadata: {
          legacyId: "classroom_verification"
        },
        subjectFocus: ["math"],
        tenantId: tenant.id,
        updatedAt
      };
      const classroomInvalidCases = [
        await expectClassroomInvalidStateBlocked({
          ...classroomBase,
          name: "blank_external_key",
          externalKey: "   "
        }),
        await expectClassroomInvalidStateBlocked({
          ...classroomBase,
          name: "blank_classroom_name",
          classroomName: "   "
        }),
        await expectClassroomInvalidStateBlocked({
          ...classroomBase,
          name: "blank_grade_level",
          gradeLevel: "   "
        }),
        await expectClassroomInvalidStateBlocked({
          ...classroomBase,
          name: "subject_focus_not_array",
          subjectFocus: {}
        }),
        await expectClassroomInvalidStateBlocked({
          ...classroomBase,
          name: "metadata_not_object",
          metadata: []
        }),
        await expectClassroomInvalidStateBlocked({
          ...classroomBase,
          name: "updated_before_created",
          updatedAt: "2026-06-18T09:59:59.000Z"
        }),
        await expectClassroomInvalidStateBlocked({
          ...classroomBase,
          name: "deleted_before_created",
          deletedAt: "2026-06-18T09:59:59.000Z"
        })
      ];
      const importRunId = `roster_import_run_verification_${randomUUID()}`;
      const importRunMissingSummaryId = `roster_import_run_no_summary_${randomUUID()}`;
      const syncJobId = `roster_sync_job_verification_${randomUUID()}`;
      const syncRunId = `roster_sync_run_verification_${randomUUID()}`;
      const issueId = `roster_import_issue_verification_${randomUUID()}`;
      const baseImportRunPayload = {
        createdAt,
        id: importRunId,
        issues: [],
        mode: "apply",
        requestedById: "verification_user",
        requestedByName: "Verification User",
        source: "csv",
        status: "applied",
        summary: rosterImportSummaryFixture(),
        tenantId: tenant.external_key
      };
      const operationalInvalidCases = [
        await expectRosterOperationalRecordInvalidStateBlocked({
          client,
          externalKey: `mismatched_${importRunId}`,
          name: "roster_external_key_mismatch",
          payload: baseImportRunPayload,
          recordType: "roster_import_run",
          status: "applied",
          tenantId: tenant.id
        }),
        await expectRosterOperationalRecordInvalidStateBlocked({
          client,
          externalKey: importRunId,
          name: "roster_status_mismatch",
          payload: baseImportRunPayload,
          recordType: "roster_import_run",
          status: "blocked",
          tenantId: tenant.id
        }),
        await expectRosterOperationalRecordInvalidStateBlocked({
          client,
          externalKey: importRunMissingSummaryId,
          name: "roster_import_missing_summary",
          payload: {
            ...baseImportRunPayload,
            id: importRunMissingSummaryId,
            summary: undefined
          },
          recordType: "roster_import_run",
          status: "applied",
          tenantId: tenant.id
        }),
        await expectRosterOperationalRecordInvalidStateBlocked({
          client,
          externalKey: importRunId,
          name: "roster_import_secret_payload",
          payload: {
            ...baseImportRunPayload,
            apiKey: "should-not-persist"
          },
          recordType: "roster_import_run",
          status: "applied",
          tenantId: tenant.id
        }),
        await expectRosterOperationalRecordInvalidStateBlocked({
          client,
          externalKey: importRunId,
          name: "roster_import_nested_secret_payload",
          payload: {
            ...baseImportRunPayload,
            providerRuntime: {
              clientSecret: "should-not-persist"
            }
          },
          recordType: "roster_import_run",
          status: "applied",
          tenantId: tenant.id
        }),
        await expectRosterOperationalRecordInvalidStateBlocked({
          client,
          externalKey: syncJobId,
          name: "roster_sync_job_manual_source",
          payload: {
            enabled: true,
            frequency: "daily",
            id: syncJobId,
            mode: "apply",
            providerName: "Verification SIS",
            samplePayload: {},
            source: "manual",
            status: "scheduled",
            tenantId: tenant.external_key,
            updatedAt
          },
          recordType: "roster_sync_job",
          status: "scheduled",
          tenantId: tenant.id
        }),
        await expectRosterOperationalRecordInvalidStateBlocked({
          client,
          externalKey: syncRunId,
          name: "roster_sync_run_bad_issue_count",
          payload: {
            completedAt: updatedAt,
            id: syncRunId,
            issueCount: "many",
            jobId: syncJobId,
            mode: "apply",
            providerName: "Verification SIS",
            source: "sis",
            startedAt: createdAt,
            status: "failed",
            summary: rosterImportSummaryFixture(),
            tenantId: tenant.external_key
          },
          recordType: "roster_sync_run",
          status: "failed",
          tenantId: tenant.id
        }),
        await expectRosterOperationalRecordInvalidStateBlocked({
          client,
          externalKey: issueId,
          name: "roster_issue_invalid_level",
          payload: {
            createdAt,
            id: issueId,
            importRunId,
            issue: {
              level: "critical",
              message: "Verification issue",
              rowIndex: 0,
              rowType: "student"
            },
            status: "open",
            tenantId: tenant.external_key
          },
          recordType: "roster_import_issue",
          status: "open",
          tenantId: tenant.id
        }),
        await expectRosterOperationalRecordInvalidStateBlocked({
          client,
          externalKey: issueId,
          name: "roster_issue_resolved_without_evidence",
          payload: {
            createdAt,
            id: issueId,
            importRunId,
            issue: {
              level: "error",
              message: "Verification issue",
              rowIndex: 0,
              rowType: "student"
            },
            status: "resolved",
            tenantId: tenant.external_key
          },
          recordType: "roster_import_issue",
          status: "resolved",
          tenantId: tenant.id
        })
      ];
      const invalidCases = [
        ...classroomInvalidCases,
        ...operationalInvalidCases
      ];
      const unblockedInvalidCases = invalidCases.filter((invalidCase) => !invalidCase.blocked);

      if (unblockedInvalidCases.length) {
        return failed("roster-classroom-lifecycle-integrity-postgres", {
          invalidCases
        });
      }

      return passed("roster-classroom-lifecycle-integrity-postgres", {
        constraints: [...rosterClassroomLifecycleIntegrityConstraintNames],
        convalidated: true,
        invalidCasesBlocked: invalidCases.map((invalidCase) => invalidCase.name),
        recordTypes: [
          "roster_import_issue",
          "roster_import_run",
          "roster_sync_job",
          "roster_sync_run"
        ],
        rollbackOnly: true,
        tables: [
          "enterprise_classrooms",
          "enterprise_operational_records"
        ],
        tenantExternalKey: tenant.external_key
      });
    } catch (error) {
      return failed("roster-classroom-lifecycle-integrity-postgres", {
        error: error instanceof Error ? error.message : String(error)
      });
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
    }
  });
}

const learningDeliveryLifecycleIntegrityConstraintNames = [
  "enterprise_resource_templates_learning_payload_check",
  "enterprise_resources_learning_payload_check",
  "enterprise_assignments_delivery_lifecycle_check",
  "enterprise_student_submissions_review_lifecycle_check",
  "enterprise_resource_templates_secret_boundary_check",
  "enterprise_resources_secret_boundary_check",
  "enterprise_assignments_secret_boundary_check",
  "enterprise_student_submissions_secret_boundary_check"
] as const;

const learningResourceTemporalTriggerName = "enterprise_resources_temporal_bounds";

async function expectLearningTemplateInvalidStateBlocked(input: {
  client: PoolClient;
  createdAt: string;
  currentVersion: number;
  deletedAt: string | null;
  externalKey: string | null;
  governance: unknown;
  name: string;
  template: unknown;
  templateName: string;
  tenantId: string;
  updatedAt: string;
}): Promise<{ blocked: boolean; error?: string; name: string }> {
  const savepoint = `learning_template_invalid_${input.name}`;
  await input.client.query(`SAVEPOINT ${savepoint}`);

  try {
    await input.client.query(
      `
        INSERT INTO enterprise_resource_templates (
          id, tenant_id, external_key, name, visibility, lifecycle_status,
          current_version, template, governance, created_at, updated_at, deleted_at
        )
        VALUES (
          $1, $2, $3, $4, 'school', 'needs_review', $5,
          $6::JSONB, $7::JSONB, $8::TIMESTAMPTZ, $9::TIMESTAMPTZ, $10::TIMESTAMPTZ
        )
      `,
      [
        randomUuid(),
        input.tenantId,
        input.externalKey,
        input.templateName,
        input.currentVersion,
        JSON.stringify(input.template),
        JSON.stringify(input.governance),
        input.createdAt,
        input.updatedAt,
        input.deletedAt
      ]
    );
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return { blocked: false, name: input.name };
  } catch (error) {
    const postgresErrorCode =
      typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: string }).code
        : undefined;
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return {
      blocked: postgresErrorCode === "23514",
      error: error instanceof Error ? error.message : String(error),
      name: input.name
    };
  } finally {
    await input.client.query(`RELEASE SAVEPOINT ${savepoint}`).catch(() => undefined);
  }
}

async function expectLearningResourceInvalidStateBlocked(input: {
  client: PoolClient;
  content: unknown;
  createdAt: string;
  deletedAt: string | null;
  externalKey: string | null;
  gradeLevel: string;
  governance: unknown;
  input: unknown;
  name: string;
  resourceType: string;
  subject: string;
  tenantId: string;
  title: string;
  updatedAt: string;
  userId: string;
}): Promise<{ blocked: boolean; error?: string; name: string }> {
  const savepoint = `learning_resource_invalid_${input.name}`;
  await input.client.query(`SAVEPOINT ${savepoint}`);

  try {
    await input.client.query(
      `
        INSERT INTO enterprise_resources (
          id, tenant_id, external_key, created_by_user_id, title, resource_type,
          subject, grade_level, status, input, content, governance, created_at,
          updated_at, deleted_at
        )
        VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, 'ready',
          $9::JSONB, $10::JSONB, $11::JSONB,
          $12::TIMESTAMPTZ, $13::TIMESTAMPTZ, $14::TIMESTAMPTZ
        )
      `,
      [
        randomUuid(),
        input.tenantId,
        input.externalKey,
        input.userId,
        input.title,
        input.resourceType,
        input.subject,
        input.gradeLevel,
        JSON.stringify(input.input),
        JSON.stringify(input.content),
        JSON.stringify(input.governance),
        input.createdAt,
        input.updatedAt,
        input.deletedAt
      ]
    );
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return { blocked: false, name: input.name };
  } catch (error) {
    const postgresErrorCode =
      typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: string }).code
        : undefined;
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return {
      blocked: postgresErrorCode === "23514",
      error: error instanceof Error ? error.message : String(error),
      name: input.name
    };
  } finally {
    await input.client.query(`RELEASE SAVEPOINT ${savepoint}`).catch(() => undefined);
  }
}

async function expectLearningAssignmentInvalidStateBlocked(input: {
  client: PoolClient;
  createdAt: string;
  deletedAt: string | null;
  deliveryStatus: string;
  dueAt: string | null;
  externalKey: string | null;
  name: string;
  resourceId: string;
  settings: unknown;
  status: string;
  tenantId: string;
  title: string;
  updatedAt: string;
  userId: string;
}): Promise<{ blocked: boolean; error?: string; name: string }> {
  const savepoint = `learning_assignment_invalid_${input.name}`;
  await input.client.query(`SAVEPOINT ${savepoint}`);

  try {
    await input.client.query(
      `
        INSERT INTO enterprise_assignments (
          id, tenant_id, external_key, resource_id, created_by_user_id, title,
          status, delivery_status, due_at, settings, created_at, updated_at, deleted_at
        )
        VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9::TIMESTAMPTZ,
          $10::JSONB, $11::TIMESTAMPTZ, $12::TIMESTAMPTZ, $13::TIMESTAMPTZ
        )
      `,
      [
        randomUuid(),
        input.tenantId,
        input.externalKey,
        input.resourceId,
        input.userId,
        input.title,
        input.status,
        input.deliveryStatus,
        input.dueAt,
        JSON.stringify(input.settings),
        input.createdAt,
        input.updatedAt,
        input.deletedAt
      ]
    );
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return { blocked: false, name: input.name };
  } catch (error) {
    const postgresErrorCode =
      typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: string }).code
        : undefined;
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return {
      blocked: postgresErrorCode === "23514",
      error: error instanceof Error ? error.message : String(error),
      name: input.name
    };
  } finally {
    await input.client.query(`RELEASE SAVEPOINT ${savepoint}`).catch(() => undefined);
  }
}

async function expectLearningSubmissionInvalidStateBlocked(input: {
  assignmentId: string;
  client: PoolClient;
  createdAt: string;
  externalKey: string | null;
  feedback: unknown;
  name: string;
  response: unknown;
  reviewedAt: string | null;
  reviewedByUserId: string | null;
  status: string;
  studentUserId: string;
  submittedAt: string | null;
  tenantId: string;
  updatedAt: string;
}): Promise<{ blocked: boolean; error?: string; name: string }> {
  const savepoint = `learning_submission_invalid_${input.name}`;
  await input.client.query(`SAVEPOINT ${savepoint}`);

  try {
    await input.client.query(
      `
        INSERT INTO enterprise_student_submissions (
          id, tenant_id, external_key, assignment_id, student_user_id,
          reviewed_by_user_id, status, response, feedback, submitted_at,
          reviewed_at, created_at, updated_at
        )
        VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8::JSONB, $9::JSONB,
          $10::TIMESTAMPTZ, $11::TIMESTAMPTZ, $12::TIMESTAMPTZ, $13::TIMESTAMPTZ
        )
      `,
      [
        randomUuid(),
        input.tenantId,
        input.externalKey,
        input.assignmentId,
        input.studentUserId,
        input.reviewedByUserId,
        input.status,
        JSON.stringify(input.response),
        JSON.stringify(input.feedback),
        input.submittedAt,
        input.reviewedAt,
        input.createdAt,
        input.updatedAt
      ]
    );
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return { blocked: false, name: input.name };
  } catch (error) {
    const postgresErrorCode =
      typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: string }).code
        : undefined;
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return {
      blocked: postgresErrorCode === "23514",
      error: error instanceof Error ? error.message : String(error),
      name: input.name
    };
  } finally {
    await input.client.query(`RELEASE SAVEPOINT ${savepoint}`).catch(() => undefined);
  }
}

async function seedLearningDeliveryVerificationRows(input: {
  client: PoolClient;
  createdAt: string;
  dueAt: string;
  tenantId: string;
  updatedAt: string;
}): Promise<{
  assignmentId: string;
  resourceId: string;
  reviewerUserId: string;
  studentUserId: string;
  userId: string;
}> {
  const userId = randomUuid();
  const studentUserId = randomUuid();
  const reviewerUserId = randomUuid();
  const resourceId = randomUuid();
  const assignmentId = randomUuid();
  const resourceExternalKey = `learning_resource_verification_${randomUUID()}`;
  const assignmentExternalKey = `learning_assignment_verification_${randomUUID()}`;
  const resourceInput = {
    colorMode: "color",
    detailLevel: "standard",
    difficulty: "medium",
    gradeLevel: "Grade 5",
    includeAnswerKey: true,
    questionCount: 5,
    resourceType: "worksheet",
    subject: "general",
    topic: "Verification",
    visualStyle: "clean"
  };

  await input.client.query(
    `
      INSERT INTO enterprise_users (
        id, tenant_id, external_key, email, name, user_type, status, metadata,
        created_at, updated_at
      )
      VALUES
        ($1, $4, $5, $6, 'Learning Verification Teacher', 'staff', 'active', '{}'::JSONB, now(), now()),
        ($2, $4, $7, $8, 'Learning Verification Student', 'student', 'active', '{}'::JSONB, now(), now()),
        ($3, $4, $9, $10, 'Learning Verification Reviewer', 'staff', 'active', '{}'::JSONB, now(), now())
    `,
    [
      userId,
      studentUserId,
      reviewerUserId,
      input.tenantId,
      `learning_teacher_${randomUUID()}`,
      `learning.teacher.${randomUUID()}@example.edu`,
      `learning_student_${randomUUID()}`,
      `learning.student.${randomUUID()}@example.edu`,
      `learning_reviewer_${randomUUID()}`,
      `learning.reviewer.${randomUUID()}@example.edu`
    ]
  );
  await input.client.query(
    `
      INSERT INTO enterprise_resources (
        id, tenant_id, external_key, created_by_user_id, title, resource_type,
        subject, grade_level, status, input, content, governance, created_at, updated_at
      )
      VALUES (
        $1, $2, $3, $4, 'Learning Verification Resource', 'worksheet',
        'general', 'Grade 5', 'ready', $5::JSONB, $6::JSONB, '{}'::JSONB,
        $7::TIMESTAMPTZ, $8::TIMESTAMPTZ
      )
    `,
    [
      resourceId,
      input.tenantId,
      resourceExternalKey,
      userId,
      JSON.stringify(resourceInput),
      JSON.stringify({
        createdAt: input.createdAt,
        gradeLevel: "Grade 5",
        id: resourceExternalKey,
        input: resourceInput,
        resourceType: "worksheet",
        sections: [],
        source: "verification",
        subject: "general",
        title: "Learning Verification Resource"
      }),
      input.createdAt,
      input.updatedAt
    ]
  );
  await input.client.query(
    `
      INSERT INTO enterprise_assignments (
        id, tenant_id, external_key, resource_id, created_by_user_id, title,
        status, delivery_status, due_at, settings, created_at, updated_at
      )
      VALUES (
        $1, $2, $3, $4, $5, 'Learning Verification Assignment',
        'assigned', 'delivered', $6::TIMESTAMPTZ, $7::JSONB,
        $8::TIMESTAMPTZ, $9::TIMESTAMPTZ
      )
    `,
    [
      assignmentId,
      input.tenantId,
      assignmentExternalKey,
      resourceId,
      userId,
      input.dueAt,
      JSON.stringify({
        classroomId: "learning_classroom_verification",
        deliveryReadiness: {
          blockers: [],
          status: "delivered",
          warnings: []
        },
        studentCompletionRate: 0,
        studentVisible: true
      }),
      input.createdAt,
      input.updatedAt
    ]
  );

  return {
    assignmentId,
    resourceId,
    reviewerUserId,
    studentUserId,
    userId
  };
}

async function checkLearningDeliveryLifecycleIntegrityPostgres(): Promise<ReadinessCheck> {
  return withPostgresClient(async (client) => {
    await client.query("BEGIN");

    try {
      const result = await client.query<{
        constraint_name: string;
        constraint_type: string;
        definition: string;
        validated: boolean;
      }>(
        `
          SELECT
            con.conname AS constraint_name,
            con.contype AS constraint_type,
            pg_get_constraintdef(con.oid) AS definition,
            con.convalidated AS validated
          FROM pg_constraint con
          JOIN pg_class rel ON rel.oid = con.conrelid
          JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
          WHERE nsp.nspname = 'public'
            AND con.conname = ANY($1::TEXT[])
          ORDER BY con.conname
        `,
        [learningDeliveryLifecycleIntegrityConstraintNames]
      );
      const rowsByName = new Map(result.rows.map((row) => [row.constraint_name, row]));
      const missingConstraints = learningDeliveryLifecycleIntegrityConstraintNames.filter(
        (name) => !rowsByName.has(name)
      );
      const unvalidatedConstraints = result.rows
        .filter((row) => row.constraint_type !== "c" || !row.validated)
        .map((row) => ({
          constraintName: row.constraint_name,
          constraintType: row.constraint_type,
          validated: row.validated
        }));
      const missingDefinitionFragments = [
        {
          constraintName: "enterprise_resources_learning_payload_check",
          fragment: "resource_type"
        },
        {
          constraintName: "enterprise_resources_learning_payload_check",
          fragment: "updated_at >= created_at"
        },
        {
          constraintName: "enterprise_resources_learning_payload_check",
          fragment: "deleted_at >= created_at"
        },
        {
          constraintName: "enterprise_assignments_delivery_lifecycle_check",
          fragment: "studentCompletionRate"
        },
        {
          constraintName: "enterprise_student_submissions_review_lifecycle_check",
          fragment: "reviewed_at >= submitted_at"
        },
        {
          constraintName: "enterprise_student_submissions_review_lifecycle_check",
          fragment: "deleted_at >= created_at"
        },
        {
          constraintName: "enterprise_resource_templates_secret_boundary_check",
          fragment: "digentra_jsonb_has_sensitive_key"
        },
        {
          constraintName: "enterprise_resources_secret_boundary_check",
          fragment: "digentra_jsonb_has_sensitive_key"
        },
        {
          constraintName: "enterprise_assignments_secret_boundary_check",
          fragment: "digentra_jsonb_has_sensitive_key"
        },
        {
          constraintName: "enterprise_student_submissions_secret_boundary_check",
          fragment: "digentra_jsonb_has_sensitive_key"
        }
      ].filter((requirement) => {
        const row = rowsByName.get(requirement.constraintName);

        return !row?.definition.includes(requirement.fragment);
      });

      if (
        missingConstraints.length ||
        unvalidatedConstraints.length ||
        missingDefinitionFragments.length
      ) {
        return failed("learning-delivery-lifecycle-integrity-postgres", {
          missingConstraints,
          missingDefinitionFragments,
          unvalidatedConstraints
        });
      }

      const triggerResult = await client.query<{ trigger_name: string }>(
        `
          SELECT trigger_name
          FROM information_schema.triggers
          WHERE event_object_schema = 'public'
            AND event_object_table = 'enterprise_resources'
            AND trigger_name = $1
          LIMIT 1
        `,
        [learningResourceTemporalTriggerName]
      );

      if (!triggerResult.rows.length) {
        return failed("learning-delivery-lifecycle-integrity-postgres", {
          missingTrigger: learningResourceTemporalTriggerName
        });
      }

      const tenant = await readVerificationTenant(client);

      if (!tenant) {
        return failed("learning-delivery-lifecycle-integrity-postgres", {
          reason: "No enterprise tenant was available after state import."
        });
      }

      const createdAt = "2026-06-18T10:00:00.000Z";
      const updatedAt = "2026-06-18T11:00:00.000Z";
      const dueAt = "2026-06-25T10:00:00.000Z";
      const seed = await seedLearningDeliveryVerificationRows({
        client,
        createdAt,
        dueAt,
        tenantId: tenant.id,
        updatedAt
      });
      const templateBase = {
        client,
        createdAt,
        currentVersion: 1,
        deletedAt: null,
        externalKey: `learning_template_verification_${randomUUID()}`,
        governance: {
          governanceStatus: "needs_review"
        },
        template: {
          id: "learning_template_verification"
        },
        templateName: "Learning Verification Template",
        tenantId: tenant.id,
        updatedAt
      };
      const resourceInput = {
        colorMode: "color",
        detailLevel: "standard",
        difficulty: "medium",
        gradeLevel: "Grade 5",
        includeAnswerKey: true,
        questionCount: 5,
        resourceType: "worksheet",
        subject: "general",
        topic: "Verification",
        visualStyle: "clean"
      };
      const resourceExternalKey = `learning_resource_invalid_${randomUUID()}`;
      const resourceContent = {
        createdAt,
        gradeLevel: "Grade 5",
        id: resourceExternalKey,
        input: resourceInput,
        resourceType: "worksheet",
        sections: [],
        source: "verification",
        subject: "general",
        title: "Learning Verification Resource"
      };
      const resourceBase = {
        client,
        content: resourceContent,
        createdAt,
        deletedAt: null,
        externalKey: resourceExternalKey,
        governance: {},
        gradeLevel: "Grade 5",
        input: resourceInput,
        resourceType: "worksheet",
        subject: "general",
        tenantId: tenant.id,
        title: "Learning Verification Resource",
        updatedAt,
        userId: seed.userId
      };
      const assignmentBase = {
        client,
        createdAt,
        deletedAt: null,
        deliveryStatus: "delivered",
        dueAt,
        externalKey: `learning_assignment_invalid_${randomUUID()}`,
        resourceId: seed.resourceId,
        settings: {
          classroomId: "learning_classroom_verification",
          deliveryReadiness: {
            blockers: [],
            status: "delivered",
            warnings: []
          },
          studentCompletionRate: 0.5,
          studentVisible: true
        },
        status: "assigned",
        tenantId: tenant.id,
        title: "Learning Verification Assignment",
        updatedAt,
        userId: seed.userId
      };
      const submissionBase = {
        assignmentId: seed.assignmentId,
        client,
        createdAt,
        externalKey: `learning_submission_invalid_${randomUUID()}`,
        feedback: {},
        response: {
          responseText: "Student response"
        },
        reviewedAt: null,
        reviewedByUserId: null,
        status: "submitted",
        studentUserId: seed.studentUserId,
        submittedAt: updatedAt,
        tenantId: tenant.id,
        updatedAt
      };
      const invalidCases = [
        await expectLearningTemplateInvalidStateBlocked({
          ...templateBase,
          name: "blank_template_name",
          templateName: "   "
        }),
        await expectLearningTemplateInvalidStateBlocked({
          ...templateBase,
          name: "template_version_zero",
          currentVersion: 0
        }),
        await expectLearningTemplateInvalidStateBlocked({
          ...templateBase,
          name: "template_payload_not_object",
          template: []
        }),
        await expectLearningTemplateInvalidStateBlocked({
          ...templateBase,
          name: "template_secret_key",
          template: {
            ...templateBase.template,
            nested: {
              clientSecret: "must-not-store"
            }
          }
        }),
        await expectLearningTemplateInvalidStateBlocked({
          ...templateBase,
          name: "template_updated_before_created",
          updatedAt: "2026-06-18T09:59:59.000Z"
        }),
        await expectLearningResourceInvalidStateBlocked({
          ...resourceBase,
          name: "resource_missing_content_source",
          content: {
            ...resourceContent,
            source: undefined
          }
        }),
        await expectLearningResourceInvalidStateBlocked({
          ...resourceBase,
          name: "resource_input_type_mismatch",
          input: {
            ...resourceInput,
            resourceType: "quiz"
          }
        }),
        await expectLearningResourceInvalidStateBlocked({
          ...resourceBase,
          name: "resource_content_id_mismatch",
          content: {
            ...resourceContent,
            id: "different_resource_id"
          }
        }),
        await expectLearningResourceInvalidStateBlocked({
          ...resourceBase,
          name: "resource_blank_grade_level",
          gradeLevel: "   "
        }),
        await expectLearningResourceInvalidStateBlocked({
          ...resourceBase,
          name: "resource_updated_before_created",
          updatedAt: "2026-06-18T09:59:59.000Z"
        }),
        await expectLearningResourceInvalidStateBlocked({
          ...resourceBase,
          input: {
            ...resourceInput,
            nested: {
              apiKey: "must-not-store"
            }
          },
          name: "resource_input_secret_key"
        }),
        await expectLearningResourceInvalidStateBlocked({
          ...resourceBase,
          content: {
            ...resourceContent,
            rawClaims: {
              id_token: "must-not-store"
            }
          },
          name: "resource_content_raw_claims"
        }),
        await expectLearningResourceInvalidStateBlocked({
          ...resourceBase,
          content: {
            ...resourceContent,
            createdAt: "2099-01-01T00:00:00.000Z"
          },
          createdAt: "2099-01-01T00:00:00.000Z",
          name: "resource_future_created_at",
          updatedAt: "2099-01-01T00:00:00.000Z"
        }),
        await expectLearningAssignmentInvalidStateBlocked({
          ...assignmentBase,
          name: "assignment_missing_due_at",
          dueAt: null
        }),
        await expectLearningAssignmentInvalidStateBlocked({
          ...assignmentBase,
          name: "assignment_missing_classroom_id",
          settings: {
            ...assignmentBase.settings,
            classroomId: "   "
          }
        }),
        await expectLearningAssignmentInvalidStateBlocked({
          ...assignmentBase,
          name: "assignment_bad_completion_rate",
          settings: {
            ...assignmentBase.settings,
            studentCompletionRate: 1.4
          }
        }),
        await expectLearningAssignmentInvalidStateBlocked({
          ...assignmentBase,
          name: "assignment_settings_session_token",
          settings: {
            ...assignmentBase.settings,
            nested: {
              sessionToken: "must-not-store"
            }
          }
        }),
        await expectLearningAssignmentInvalidStateBlocked({
          ...assignmentBase,
          name: "assignment_delivered_not_visible",
          settings: {
            ...assignmentBase.settings,
            studentVisible: false
          }
        }),
        await expectLearningAssignmentInvalidStateBlocked({
          ...assignmentBase,
          name: "assignment_closed_status_mismatch",
          deliveryStatus: "closed",
          status: "assigned"
        }),
        await expectLearningSubmissionInvalidStateBlocked({
          ...submissionBase,
          name: "submission_submitted_missing_timestamp",
          submittedAt: null
        }),
        await expectLearningSubmissionInvalidStateBlocked({
          ...submissionBase,
          name: "submission_blank_response",
          response: {
            responseText: "   "
          }
        }),
        await expectLearningSubmissionInvalidStateBlocked({
          ...submissionBase,
          feedback: {
            maxScore: 10,
            score: 8
          },
          name: "submission_reviewed_missing_reviewer",
          reviewedAt: "2026-06-18T12:00:00.000Z",
          status: "reviewed"
        }),
        await expectLearningSubmissionInvalidStateBlocked({
          ...submissionBase,
          feedback: {
            maxScore: 10,
            score: 12
          },
          name: "submission_score_exceeds_max",
          reviewedAt: "2026-06-18T12:00:00.000Z",
          reviewedByUserId: seed.reviewerUserId,
          status: "reviewed"
        }),
        await expectLearningSubmissionInvalidStateBlocked({
          ...submissionBase,
          feedback: {
            maxScore: 10,
            score: 7
          },
          name: "submission_returned_missing_feedback",
          reviewedAt: "2026-06-18T12:00:00.000Z",
          reviewedByUserId: seed.reviewerUserId,
          status: "returned"
        }),
        await expectLearningSubmissionInvalidStateBlocked({
          ...submissionBase,
          feedback: {
            feedback: "Safe feedback",
            webhookSecret: "must-not-store"
          },
          name: "submission_feedback_webhook_secret",
          reviewedAt: "2026-06-18T12:00:00.000Z",
          reviewedByUserId: seed.reviewerUserId,
          status: "returned"
        }),
        await expectLearningSubmissionInvalidStateBlocked({
          ...submissionBase,
          name: "submission_not_started_with_submitted_at",
          status: "not_started"
        })
      ];
      const unblockedInvalidCases = invalidCases.filter((invalidCase) => !invalidCase.blocked);

      if (unblockedInvalidCases.length) {
        return failed("learning-delivery-lifecycle-integrity-postgres", {
          invalidCases
        });
      }

      return passed("learning-delivery-lifecycle-integrity-postgres", {
        constraints: [...learningDeliveryLifecycleIntegrityConstraintNames],
        convalidated: true,
        invalidCasesBlocked: invalidCases.map((invalidCase) => invalidCase.name),
        rollbackOnly: true,
        tables: [
          "enterprise_resource_templates",
          "enterprise_resources",
          "enterprise_assignments",
          "enterprise_student_submissions"
        ],
        tenantExternalKey: tenant.external_key,
        trigger: learningResourceTemporalTriggerName
      });
    } catch (error) {
      return failed("learning-delivery-lifecycle-integrity-postgres", {
        error: error instanceof Error ? error.message : String(error)
      });
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
    }
  });
}

const coreFoundationIntegrityConstraintNames = [
  "enterprise_tenants_foundation_identity_check",
  "enterprise_organization_units_foundation_identity_check",
  "enterprise_users_foundation_identity_check",
  "enterprise_audit_log_foundation_evidence_check",
  "enterprise_ai_providers_foundation_registry_check"
] as const;

function canonicalAuditHash(): string {
  return `${randomUUID().replace(/-/g, "")}${randomUUID().replace(/-/g, "")}`;
}

async function expectCoreFoundationInvalidStateBlocked(input: {
  client: PoolClient;
  name: string;
  statement: string;
  tenantContextId?: string;
  values: unknown[];
}): Promise<{ blocked: boolean; error?: string; name: string }> {
  const savepoint = `core_foundation_invalid_${input.name}`;
  await input.client.query(`SAVEPOINT ${savepoint}`);

  try {
    if (input.tenantContextId) {
      await input.client.query("SELECT set_config('app.tenant_id', $1, true)", [
        input.tenantContextId
      ]);
    }

    await input.client.query(input.statement, input.values);
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return { blocked: false, name: input.name };
  } catch (error) {
    const postgresErrorCode =
      typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: string }).code
        : undefined;
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return {
      blocked: postgresErrorCode === "23514",
      error: error instanceof Error ? error.message : String(error),
      name: input.name
    };
  } finally {
    await input.client.query(`RELEASE SAVEPOINT ${savepoint}`).catch(() => undefined);
  }
}

async function checkCoreFoundationIntegrityPostgres(): Promise<ReadinessCheck> {
  return withPostgresClient(async (client) => {
    await client.query("BEGIN");

    try {
      const result = await client.query<{
        constraint_name: string;
        constraint_type: string;
        definition: string;
        validated: boolean;
      }>(
        `
          SELECT
            con.conname AS constraint_name,
            con.contype AS constraint_type,
            pg_get_constraintdef(con.oid) AS definition,
            con.convalidated AS validated
          FROM pg_constraint con
          JOIN pg_class rel ON rel.oid = con.conrelid
          JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
          WHERE nsp.nspname = 'public'
            AND con.conname = ANY($1::TEXT[])
          ORDER BY con.conname
        `,
        [coreFoundationIntegrityConstraintNames]
      );
      const rowsByName = new Map(result.rows.map((row) => [row.constraint_name, row]));
      const missingConstraints = coreFoundationIntegrityConstraintNames.filter(
        (name) => !rowsByName.has(name)
      );
      const unvalidatedConstraints = result.rows
        .filter((row) => row.constraint_type !== "c" || !row.validated)
        .map((row) => ({
          constraintName: row.constraint_name,
          constraintType: row.constraint_type,
          validated: row.validated
        }));
      const missingDefinitionFragments = [
        {
          constraintName: "enterprise_tenants_foundation_identity_check",
          fragment: "jsonb_typeof(settings)"
        },
        {
          constraintName: "enterprise_organization_units_foundation_identity_check",
          fragment: "parent_id <> id"
        },
        {
          constraintName: "enterprise_users_foundation_identity_check",
          fragment: "deprovisioned_at IS NOT NULL"
        },
        {
          constraintName: "enterprise_audit_log_foundation_evidence_check",
          fragment: "hash ~"
        },
        {
          constraintName: "enterprise_ai_providers_foundation_registry_check",
          fragment: "provider_key = lower(provider_key)"
        }
      ].filter((requirement) => {
        const row = rowsByName.get(requirement.constraintName);

        return !row?.definition.includes(requirement.fragment);
      });

      if (
        missingConstraints.length ||
        unvalidatedConstraints.length ||
        missingDefinitionFragments.length
      ) {
        return failed("core-foundation-integrity-postgres", {
          missingConstraints,
          missingDefinitionFragments,
          unvalidatedConstraints
        });
      }

      const tenant = await readVerificationTenant(client);

      if (!tenant) {
        return failed("core-foundation-integrity-postgres", {
          reason: "No enterprise tenant was available after state import."
        });
      }

      const createdAt = "2026-06-18T10:00:00.000Z";
      const updatedAt = "2026-06-18T11:00:00.000Z";
      const invalidTenantIdWithBlankExternalKey = randomUuid();
      const invalidTenantIdWithBadSettings = randomUuid();
      const tenantStatement = `
        INSERT INTO enterprise_tenants (
          id, external_key, name, status, plan, billing_status, region, settings,
          created_at, updated_at, deleted_at
        )
        VALUES (
          $1, $2, $3, 'implementation', 'pilot', 'trialing', $4, $5::JSONB,
          $6::TIMESTAMPTZ, $7::TIMESTAMPTZ, NULL
        )
      `;
      const orgUnitStatement = `
        INSERT INTO enterprise_organization_units (
          id, tenant_id, parent_id, external_key, name, type, status, domain,
          grade_bands, settings, created_at, updated_at, deleted_at
        )
        VALUES (
          $1, $2, $3, $4, $5, 'school', 'active', $6,
          $7::JSONB, $8::JSONB, $9::TIMESTAMPTZ, $10::TIMESTAMPTZ, NULL
        )
      `;
      const userStatement = `
        INSERT INTO enterprise_users (
          id, tenant_id, organization_unit_id, external_key, email, name,
          user_type, status, metadata, created_at, updated_at,
          deprovisioned_at, deleted_at
        )
        VALUES (
          $1, $2, NULL, $3, $4, $5, 'staff', $6, $7::JSONB,
          $8::TIMESTAMPTZ, $9::TIMESTAMPTZ, $10::TIMESTAMPTZ, NULL
        )
      `;
      const auditStatement = `
        INSERT INTO enterprise_audit_log (
          id, tenant_id, actor_user_id, request_id, action, entity_type,
          entity_id, ip_address, user_agent, metadata, previous_hash, hash,
          created_at
        )
        VALUES (
          $1, $2, NULL, $3, $4, $5, $6, NULL, $7, $8::JSONB, $9, $10,
          $11::TIMESTAMPTZ
        )
      `;
      const providerStatement = `
        INSERT INTO enterprise_ai_providers (
          id, provider_key, display_name, status, base_url, config,
          created_at, updated_at
        )
        VALUES (
          $1, $2, $3, 'sandbox', $4, $5::JSONB,
          $6::TIMESTAMPTZ, $7::TIMESTAMPTZ
        )
      `;
      const selfParentOrgId = randomUuid();
      const invalidCases = [
        await expectCoreFoundationInvalidStateBlocked({
          client,
          name: "tenant_blank_external_key",
          statement: tenantStatement,
          tenantContextId: invalidTenantIdWithBlankExternalKey,
          values: [
            invalidTenantIdWithBlankExternalKey,
            "   ",
            "Core Foundation Invalid Tenant",
            "global",
            JSON.stringify({}),
            createdAt,
            updatedAt
          ]
        }),
        await expectCoreFoundationInvalidStateBlocked({
          client,
          name: "tenant_settings_not_object",
          statement: tenantStatement,
          tenantContextId: invalidTenantIdWithBadSettings,
          values: [
            invalidTenantIdWithBadSettings,
            `core_tenant_invalid_${randomUUID()}`,
            "Core Foundation Invalid Tenant",
            "global",
            JSON.stringify([]),
            createdAt,
            updatedAt
          ]
        }),
        await expectCoreFoundationInvalidStateBlocked({
          client,
          name: "org_unit_grade_bands_not_array",
          statement: orgUnitStatement,
          values: [
            randomUuid(),
            tenant.id,
            null,
            `core_org_invalid_${randomUUID()}`,
            "Core Foundation Invalid School",
            "school.example.edu",
            JSON.stringify({ band: "K-5" }),
            JSON.stringify({}),
            createdAt,
            updatedAt
          ]
        }),
        await expectCoreFoundationInvalidStateBlocked({
          client,
          name: "org_unit_self_parent",
          statement: orgUnitStatement,
          values: [
            selfParentOrgId,
            tenant.id,
            selfParentOrgId,
            `core_org_self_parent_${randomUUID()}`,
            "Core Foundation Self Parent School",
            "school.example.edu",
            JSON.stringify([]),
            JSON.stringify({}),
            createdAt,
            updatedAt
          ]
        }),
        await expectCoreFoundationInvalidStateBlocked({
          client,
          name: "user_blank_name",
          statement: userStatement,
          values: [
            randomUuid(),
            tenant.id,
            `core_user_invalid_${randomUUID()}`,
            `core.user.${randomUUID()}@example.edu`,
            "   ",
            "active",
            JSON.stringify({}),
            createdAt,
            updatedAt,
            null
          ]
        }),
        await expectCoreFoundationInvalidStateBlocked({
          client,
          name: "user_bad_email_shape",
          statement: userStatement,
          values: [
            randomUuid(),
            tenant.id,
            `core_user_bad_email_${randomUUID()}`,
            "not-an-email",
            "Core Foundation Invalid User",
            "active",
            JSON.stringify({}),
            createdAt,
            updatedAt,
            null
          ]
        }),
        await expectCoreFoundationInvalidStateBlocked({
          client,
          name: "user_deprovisioned_missing_timestamp",
          statement: userStatement,
          values: [
            randomUuid(),
            tenant.id,
            `core_user_deprovisioned_${randomUUID()}`,
            `core.deprovisioned.${randomUUID()}@example.edu`,
            "Core Foundation Invalid User",
            "deprovisioned",
            JSON.stringify({}),
            createdAt,
            updatedAt,
            null
          ]
        }),
        await expectCoreFoundationInvalidStateBlocked({
          client,
          name: "audit_blank_action",
          statement: auditStatement,
          values: [
            randomUuid(),
            tenant.id,
            `core_audit_request_${randomUUID()}`,
            "   ",
            "tenant",
            tenant.id,
            "verification",
            JSON.stringify({ evidence: "core-foundation" }),
            "GENESIS",
            canonicalAuditHash(),
            createdAt
          ]
        }),
        await expectCoreFoundationInvalidStateBlocked({
          client,
          name: "audit_bad_hash",
          statement: auditStatement,
          values: [
            randomUuid(),
            tenant.id,
            `core_audit_request_${randomUUID()}`,
            "core.foundation.verify",
            "tenant",
            tenant.id,
            "verification",
            JSON.stringify({ evidence: "core-foundation" }),
            "GENESIS",
            "bad_hash",
            createdAt
          ]
        }),
        await expectCoreFoundationInvalidStateBlocked({
          client,
          name: "audit_metadata_not_object",
          statement: auditStatement,
          values: [
            randomUuid(),
            tenant.id,
            `core_audit_request_${randomUUID()}`,
            "core.foundation.verify",
            "tenant",
            tenant.id,
            "verification",
            JSON.stringify([]),
            "GENESIS",
            canonicalAuditHash(),
            createdAt
          ]
        }),
        await expectCoreFoundationInvalidStateBlocked({
          client,
          name: "provider_key_not_lowercase",
          statement: providerStatement,
          values: [
            randomUuid(),
            `CoreProvider_${randomUUID().replace(/-/g, "")}`,
            "Core Foundation Provider",
            "https://provider.example.com",
            JSON.stringify({ mode: "verification" }),
            createdAt,
            updatedAt
          ]
        }),
        await expectCoreFoundationInvalidStateBlocked({
          client,
          name: "provider_http_base_url",
          statement: providerStatement,
          values: [
            randomUuid(),
            `core_provider_http_${randomUUID().replace(/-/g, "")}`,
            "Core Foundation Provider",
            "http://provider.example.com",
            JSON.stringify({ mode: "verification" }),
            createdAt,
            updatedAt
          ]
        }),
        await expectCoreFoundationInvalidStateBlocked({
          client,
          name: "provider_config_not_object",
          statement: providerStatement,
          values: [
            randomUuid(),
            `core_provider_config_${randomUUID().replace(/-/g, "")}`,
            "Core Foundation Provider",
            "https://provider.example.com",
            JSON.stringify([]),
            createdAt,
            updatedAt
          ]
        })
      ];
      const unblockedInvalidCases = invalidCases.filter((invalidCase) => !invalidCase.blocked);

      if (unblockedInvalidCases.length) {
        return failed("core-foundation-integrity-postgres", {
          invalidCases
        });
      }

      return passed("core-foundation-integrity-postgres", {
        constraints: [...coreFoundationIntegrityConstraintNames],
        convalidated: true,
        invalidCasesBlocked: invalidCases.map((invalidCase) => invalidCase.name),
        legacyAuditGenesisPreviousHashAllowed: true,
        rollbackOnly: true,
        tables: [
          "enterprise_tenants",
          "enterprise_organization_units",
          "enterprise_users",
          "enterprise_audit_log",
          "enterprise_ai_providers"
        ],
        tenantExternalKey: tenant.external_key
      });
    } catch (error) {
      return failed("core-foundation-integrity-postgres", {
        error: error instanceof Error ? error.message : String(error)
      });
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
    }
  });
}

const tenantRelationshipIntegrityUniqueIndexNames = [
  "enterprise_organization_units_tenant_id_id_uidx",
  "enterprise_users_tenant_id_id_uidx",
  "enterprise_resource_templates_tenant_id_id_uidx",
  "enterprise_resources_tenant_id_id_uidx",
  "enterprise_assignments_tenant_id_id_uidx",
  "enterprise_ai_generation_jobs_tenant_id_id_uidx",
  "enterprise_ai_provider_credentials_tenant_id_id_uidx"
] as const;

const tenantRelationshipIntegrityRelationships = [
  {
    childColumn: "parent_id",
    childTable: "enterprise_organization_units",
    constraintName: "enterprise_organization_units_parent_tenant_fk",
    parentTable: "enterprise_organization_units"
  },
  {
    childColumn: "organization_unit_id",
    childTable: "enterprise_users",
    constraintName: "enterprise_users_organization_unit_tenant_fk",
    parentTable: "enterprise_organization_units"
  },
  {
    childColumn: "user_id",
    childTable: "enterprise_user_roles",
    constraintName: "enterprise_user_roles_user_tenant_fk",
    parentTable: "enterprise_users"
  },
  {
    childColumn: "granted_by_user_id",
    childTable: "enterprise_user_roles",
    constraintName: "enterprise_user_roles_granted_by_tenant_fk",
    parentTable: "enterprise_users"
  },
  {
    childColumn: "owner_user_id",
    childTable: "enterprise_resource_templates",
    constraintName: "enterprise_resource_templates_owner_tenant_fk",
    parentTable: "enterprise_users"
  },
  {
    childColumn: "created_by_user_id",
    childTable: "enterprise_resources",
    constraintName: "enterprise_resources_created_by_tenant_fk",
    parentTable: "enterprise_users"
  },
  {
    childColumn: "template_id",
    childTable: "enterprise_resources",
    constraintName: "enterprise_resources_template_tenant_fk",
    parentTable: "enterprise_resource_templates"
  },
  {
    childColumn: "created_by_user_id",
    childTable: "enterprise_assignments",
    constraintName: "enterprise_assignments_created_by_tenant_fk",
    parentTable: "enterprise_users"
  },
  {
    childColumn: "organization_unit_id",
    childTable: "enterprise_assignments",
    constraintName: "enterprise_assignments_organization_unit_tenant_fk",
    parentTable: "enterprise_organization_units"
  },
  {
    childColumn: "resource_id",
    childTable: "enterprise_assignments",
    constraintName: "enterprise_assignments_resource_tenant_fk",
    parentTable: "enterprise_resources"
  },
  {
    childColumn: "assignment_id",
    childTable: "enterprise_student_submissions",
    constraintName: "enterprise_student_submissions_assignment_tenant_fk",
    parentTable: "enterprise_assignments"
  },
  {
    childColumn: "student_user_id",
    childTable: "enterprise_student_submissions",
    constraintName: "enterprise_student_submissions_student_tenant_fk",
    parentTable: "enterprise_users"
  },
  {
    childColumn: "reviewed_by_user_id",
    childTable: "enterprise_student_submissions",
    constraintName: "enterprise_student_submissions_reviewer_tenant_fk",
    parentTable: "enterprise_users"
  },
  {
    childColumn: "requested_by_user_id",
    childTable: "enterprise_ai_generation_jobs",
    constraintName: "enterprise_ai_generation_jobs_requested_by_tenant_fk",
    parentTable: "enterprise_users"
  },
  {
    childColumn: "created_by_user_id",
    childTable: "enterprise_media_assets",
    constraintName: "enterprise_media_assets_created_by_tenant_fk",
    parentTable: "enterprise_users"
  },
  {
    childColumn: "generation_job_id",
    childTable: "enterprise_media_assets",
    constraintName: "enterprise_media_assets_generation_job_tenant_fk",
    parentTable: "enterprise_ai_generation_jobs"
  },
  {
    childColumn: "actor_user_id",
    childTable: "enterprise_audit_log",
    constraintName: "enterprise_audit_log_actor_tenant_fk",
    parentTable: "enterprise_users"
  },
  {
    childColumn: "actor_user_id",
    childTable: "enterprise_policy_decisions",
    constraintName: "enterprise_policy_decisions_actor_tenant_fk",
    parentTable: "enterprise_users"
  },
  {
    childColumn: "organization_unit_id",
    childTable: "enterprise_classrooms",
    constraintName: "enterprise_classrooms_organization_unit_tenant_fk",
    parentTable: "enterprise_organization_units"
  },
  {
    childColumn: "teacher_user_id",
    childTable: "enterprise_classrooms",
    constraintName: "enterprise_classrooms_teacher_tenant_fk",
    parentTable: "enterprise_users"
  },
  {
    childColumn: "organization_unit_id",
    childTable: "enterprise_invitations",
    constraintName: "enterprise_invitations_organization_unit_tenant_fk",
    parentTable: "enterprise_organization_units"
  },
  {
    childColumn: "invited_by_user_id",
    childTable: "enterprise_invitations",
    constraintName: "enterprise_invitations_invited_by_tenant_fk",
    parentTable: "enterprise_users"
  },
  {
    childColumn: "accepted_by_user_id",
    childTable: "enterprise_invitations",
    constraintName: "enterprise_invitations_accepted_by_tenant_fk",
    parentTable: "enterprise_users"
  },
  {
    childColumn: "reviewer_user_id",
    childTable: "enterprise_access_reviews",
    constraintName: "enterprise_access_reviews_reviewer_tenant_fk",
    parentTable: "enterprise_users"
  },
  {
    childColumn: "organization_unit_id",
    childTable: "enterprise_operational_records",
    constraintName: "enterprise_operational_records_organization_unit_tenant_fk",
    parentTable: "enterprise_organization_units"
  },
  {
    childColumn: "generation_job_id",
    childTable: "enterprise_ai_budget_ledger",
    constraintName: "enterprise_ai_budget_ledger_generation_job_tenant_fk",
    parentTable: "enterprise_ai_generation_jobs"
  },
  {
    childColumn: "actor_user_id",
    childTable: "enterprise_api_idempotency_keys",
    constraintName: "enterprise_api_idempotency_keys_actor_tenant_fk",
    parentTable: "enterprise_users"
  },
  {
    childColumn: "user_id",
    childTable: "enterprise_sessions",
    constraintName: "enterprise_sessions_user_tenant_fk",
    parentTable: "enterprise_users"
  },
  {
    childColumn: "rotated_from_credential_id",
    childTable: "enterprise_ai_provider_credentials",
    constraintName: "enterprise_ai_provider_credentials_rotated_from_tenant_fk",
    parentTable: "enterprise_ai_provider_credentials"
  }
] as const;

const tenantRelationshipIntegrityConstraintNames = tenantRelationshipIntegrityRelationships.map(
  (relationship) => relationship.constraintName
);

function tenantRelationshipIntegrityDriftSql(): string {
  return tenantRelationshipIntegrityRelationships
    .map(
      (relationship) => `
        SELECT
          '${relationship.constraintName}' AS constraint_name,
          count(*)::INTEGER AS violations
        FROM ${relationship.childTable} child
        JOIN ${relationship.parentTable} parent
          ON parent.id = child.${relationship.childColumn}
        WHERE child.${relationship.childColumn} IS NOT NULL
          AND child.tenant_id IS NOT NULL
          AND parent.tenant_id IS DISTINCT FROM child.tenant_id
      `
    )
    .join("\nUNION ALL\n");
}

async function expectTenantRelationshipInvalidStateBlocked(input: {
  client: PoolClient;
  name: string;
  statement: string;
  tenantContextId: string;
  values: unknown[];
}): Promise<{ blocked: boolean; error?: string; name: string }> {
  const savepoint = `tenant_relationship_invalid_${input.name}`;
  await input.client.query(`SAVEPOINT ${savepoint}`);

  try {
    await input.client.query("SELECT set_config('app.tenant_id', $1, true)", [
      input.tenantContextId
    ]);
    await input.client.query(input.statement, input.values);
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return { blocked: false, name: input.name };
  } catch (error) {
    const postgresErrorCode =
      typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: string }).code
        : undefined;
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return {
      blocked: postgresErrorCode === "23503",
      error: error instanceof Error ? error.message : String(error),
      name: input.name
    };
  } finally {
    await input.client.query(`RELEASE SAVEPOINT ${savepoint}`).catch(() => undefined);
  }
}

async function seedTenantRelationshipVerificationRows(input: {
  client: PoolClient;
  createdAt: string;
  tenantAId: string;
  tenantBId: string;
  updatedAt: string;
}): Promise<{
  assignmentAId: string;
  credentialBId: string;
  orgAId: string;
  orgBId: string;
  resourceBId: string;
  userAId: string;
  userBId: string;
}> {
  const tenantAExternalKey = `tenant_relationship_a_${randomUUID()}`;
  const tenantBExternalKey = `tenant_relationship_b_${randomUUID()}`;
  const orgAId = randomUuid();
  const orgBId = randomUuid();
  const userAId = randomUuid();
  const userBId = randomUuid();
  const resourceAId = randomUuid();
  const resourceBId = randomUuid();
  const assignmentAId = randomUuid();
  const credentialBId = randomUuid();
  const resourceInput = {
    colorMode: "color",
    detailLevel: "standard",
    difficulty: "medium",
    gradeLevel: "Grade 5",
    includeAnswerKey: true,
    questionCount: 5,
    resourceType: "worksheet",
    subject: "general",
    topic: "Tenant relationship verification",
    visualStyle: "clean"
  };

  for (const [tenantId, externalKey, name] of [
    [input.tenantAId, tenantAExternalKey, "Tenant Relationship A"],
    [input.tenantBId, tenantBExternalKey, "Tenant Relationship B"]
  ]) {
    await input.client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    await input.client.query(
      `
        INSERT INTO enterprise_tenants (
          id, external_key, name, status, plan, billing_status, region, settings,
          created_at, updated_at
        )
        VALUES (
          $1, $2, $3, 'implementation', 'pilot', 'trialing', 'global', '{}'::JSONB,
          $4::TIMESTAMPTZ, $5::TIMESTAMPTZ
        )
      `,
      [tenantId, externalKey, name, input.createdAt, input.updatedAt]
    );
  }

  for (const [tenantId, orgId, externalKey, name] of [
    [input.tenantAId, orgAId, `tenant_relationship_org_a_${randomUUID()}`, "School A"],
    [input.tenantBId, orgBId, `tenant_relationship_org_b_${randomUUID()}`, "School B"]
  ]) {
    await input.client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    await input.client.query(
      `
        INSERT INTO enterprise_organization_units (
          id, tenant_id, external_key, name, type, status, grade_bands, settings,
          created_at, updated_at
        )
        VALUES (
          $1, $2, $3, $4, 'school', 'active', '[]'::JSONB, '{}'::JSONB,
          $5::TIMESTAMPTZ, $6::TIMESTAMPTZ
        )
      `,
      [orgId, tenantId, externalKey, name, input.createdAt, input.updatedAt]
    );
  }

  for (const [tenantId, orgId, userId, externalKey, email, name] of [
    [
      input.tenantAId,
      orgAId,
      userAId,
      `tenant_relationship_user_a_${randomUUID()}`,
      `tenant.relationship.a.${randomUUID()}@example.edu`,
      "Teacher A"
    ],
    [
      input.tenantBId,
      orgBId,
      userBId,
      `tenant_relationship_user_b_${randomUUID()}`,
      `tenant.relationship.b.${randomUUID()}@example.edu`,
      "Teacher B"
    ]
  ]) {
    await input.client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    await input.client.query(
      `
        INSERT INTO enterprise_users (
          id, tenant_id, organization_unit_id, external_key, email, name,
          user_type, status, metadata, created_at, updated_at
        )
        VALUES (
          $1, $2, $3, $4, $5, $6, 'staff', 'active', '{}'::JSONB,
          $7::TIMESTAMPTZ, $8::TIMESTAMPTZ
        )
      `,
      [userId, tenantId, orgId, externalKey, email, name, input.createdAt, input.updatedAt]
    );
  }

  for (const [tenantId, userId, resourceId, externalKey, title] of [
    [
      input.tenantAId,
      userAId,
      resourceAId,
      `tenant_relationship_resource_a_${randomUUID()}`,
      "Tenant Relationship Resource A"
    ],
    [
      input.tenantBId,
      userBId,
      resourceBId,
      `tenant_relationship_resource_b_${randomUUID()}`,
      "Tenant Relationship Resource B"
    ]
  ]) {
    const resourceContent = {
      createdAt: input.createdAt,
      gradeLevel: "Grade 5",
      id: externalKey,
      resourceType: "worksheet",
      sections: [],
      source: "tenant-relationship-verification",
      subject: "general",
      title
    };
    await input.client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    await input.client.query(
      `
        INSERT INTO enterprise_resources (
          id, tenant_id, external_key, created_by_user_id, title, resource_type,
          subject, grade_level, status, input, content, governance, created_at, updated_at
        )
        VALUES (
          $1, $2, $3, $4, $5, 'worksheet', 'general', 'Grade 5', 'ready',
          $6::JSONB, $7::JSONB, '{}'::JSONB, $8::TIMESTAMPTZ, $9::TIMESTAMPTZ
        )
      `,
      [
        resourceId,
        tenantId,
        externalKey,
        userId,
        title,
        JSON.stringify(resourceInput),
        JSON.stringify(resourceContent),
        input.createdAt,
        input.updatedAt
      ]
    );
  }

  await input.client.query("SELECT set_config('app.tenant_id', $1, true)", [input.tenantAId]);
  await input.client.query(
    `
      INSERT INTO enterprise_assignments (
        id, tenant_id, resource_id, created_by_user_id, organization_unit_id,
        external_key, title, status, delivery_status, due_at, settings,
        created_at, updated_at
      )
      VALUES (
        $1, $2, $3, $4, $5, $6, 'Tenant Relationship Assignment A',
        'assigned', 'delivered', $7::TIMESTAMPTZ, $8::JSONB,
        $9::TIMESTAMPTZ, $10::TIMESTAMPTZ
      )
    `,
    [
      assignmentAId,
      input.tenantAId,
      resourceAId,
      userAId,
      orgAId,
      `tenant_relationship_assignment_a_${randomUUID()}`,
      "2026-06-25T10:00:00.000Z",
      JSON.stringify({
        classroomId: "tenant_relationship_classroom_a",
        deliveryReadiness: {
          blockers: [],
          status: "delivered",
          warnings: []
        },
        studentCompletionRate: 0,
        studentVisible: true
      }),
      input.createdAt,
      input.updatedAt
    ]
  );

  await input.client.query("SELECT set_config('app.tenant_id', $1, true)", [input.tenantBId]);
  await input.client.query(
    `
      INSERT INTO enterprise_ai_provider_credentials (
        id, tenant_id, provider_key, external_key, display_name, status,
        credential_type, secret_ref, allowed_modalities, metadata,
        created_at, updated_at
      )
      VALUES (
        $1, $2, 'openai', $3, 'Tenant Relationship Credential B', 'active',
        'env', 'OPENAI_API_KEY', '[]'::JSONB, '{}'::JSONB,
        $4::TIMESTAMPTZ, $5::TIMESTAMPTZ
      )
    `,
    [
      credentialBId,
      input.tenantBId,
      `tenant_relationship_credential_b_${randomUUID()}`,
      input.createdAt,
      input.updatedAt
    ]
  );

  return {
    assignmentAId,
    credentialBId,
    orgAId,
    orgBId,
    resourceBId,
    userAId,
    userBId
  };
}

async function checkTenantRelationshipIntegrityPostgres(): Promise<ReadinessCheck> {
  return withMigrationPostgresClient(async (client) => {
    await client.query("BEGIN");

    try {
      const constraintResult = await client.query<{
        constraint_name: string;
        constraint_type: string;
        definition: string;
        validated: boolean;
      }>(
        `
          SELECT
            con.conname AS constraint_name,
            con.contype AS constraint_type,
            pg_get_constraintdef(con.oid) AS definition,
            con.convalidated AS validated
          FROM pg_constraint con
          JOIN pg_class rel ON rel.oid = con.conrelid
          JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
          WHERE nsp.nspname = 'public'
            AND con.conname = ANY($1::TEXT[])
          ORDER BY con.conname
        `,
        [tenantRelationshipIntegrityConstraintNames]
      );
      const rowsByName = new Map(
        constraintResult.rows.map((row) => [row.constraint_name, row])
      );
      const missingConstraints = tenantRelationshipIntegrityConstraintNames.filter(
        (name) => !rowsByName.has(name)
      );
      const unvalidatedConstraints = constraintResult.rows
        .filter((row) => row.constraint_type !== "f" || !row.validated)
        .map((row) => ({
          constraintName: row.constraint_name,
          constraintType: row.constraint_type,
          validated: row.validated
        }));
      const missingDefinitionFragments = [
        {
          constraintName: "enterprise_assignments_resource_tenant_fk",
          fragment: "FOREIGN KEY (tenant_id, resource_id)"
        },
        {
          constraintName: "enterprise_student_submissions_assignment_tenant_fk",
          fragment: "FOREIGN KEY (tenant_id, assignment_id)"
        },
        {
          constraintName: "enterprise_sessions_user_tenant_fk",
          fragment: "FOREIGN KEY (tenant_id, user_id)"
        }
      ].filter((requirement) => {
        const row = rowsByName.get(requirement.constraintName);

        return !row?.definition.includes(requirement.fragment);
      });
      const indexResult = await client.query<{ indexname: string }>(
        `
          SELECT indexname
          FROM pg_indexes
          WHERE schemaname = 'public'
            AND indexname = ANY($1::TEXT[])
          ORDER BY indexname
        `,
        [tenantRelationshipIntegrityUniqueIndexNames]
      );
      const existingIndexes = new Set(indexResult.rows.map((row) => row.indexname));
      const missingIndexes = tenantRelationshipIntegrityUniqueIndexNames.filter(
        (name) => !existingIndexes.has(name)
      );
      const driftResult = await client.query<{
        constraint_name: string;
        violations: number;
      }>(tenantRelationshipIntegrityDriftSql());
      const driftViolations = driftResult.rows.filter((row) => Number(row.violations) > 0);

      if (
        missingConstraints.length ||
        unvalidatedConstraints.length ||
        missingDefinitionFragments.length ||
        missingIndexes.length ||
        driftViolations.length
      ) {
        return failed("tenant-relationship-integrity-postgres", {
          driftViolations,
          missingConstraints,
          missingDefinitionFragments,
          missingIndexes,
          unvalidatedConstraints
        });
      }

      const createdAt = "2026-06-18T10:00:00.000Z";
      const updatedAt = "2026-06-18T11:00:00.000Z";
      const tenantAId = randomUuid();
      const tenantBId = randomUuid();
      const seed = await seedTenantRelationshipVerificationRows({
        client,
        createdAt,
        tenantAId,
        tenantBId,
        updatedAt
      });
      const invalidCases = [
        await expectTenantRelationshipInvalidStateBlocked({
          client,
          name: "user_org_unit_cross_tenant",
          statement: `
            INSERT INTO enterprise_users (
              id, tenant_id, organization_unit_id, external_key, email, name,
              user_type, status, metadata, created_at, updated_at
            )
            VALUES (
              $1, $2, $3, $4, $5, 'Cross Tenant User', 'staff', 'active',
              '{}'::JSONB, $6::TIMESTAMPTZ, $7::TIMESTAMPTZ
            )
          `,
          tenantContextId: tenantAId,
          values: [
            randomUuid(),
            tenantAId,
            seed.orgBId,
            `tenant_relationship_invalid_user_${randomUUID()}`,
            `tenant.relationship.invalid.${randomUUID()}@example.edu`,
            createdAt,
            updatedAt
          ]
        }),
        await expectTenantRelationshipInvalidStateBlocked({
          client,
          name: "assignment_resource_cross_tenant",
          statement: `
            INSERT INTO enterprise_assignments (
              id, tenant_id, resource_id, created_by_user_id, organization_unit_id,
              external_key, title, status, delivery_status, due_at, settings,
              created_at, updated_at
            )
            VALUES (
              $1, $2, $3, $4, $5, $6, 'Cross Tenant Assignment',
              'assigned', 'delivered', $7::TIMESTAMPTZ, $8::JSONB,
              $9::TIMESTAMPTZ, $10::TIMESTAMPTZ
            )
          `,
          tenantContextId: tenantAId,
          values: [
            randomUuid(),
            tenantAId,
            seed.resourceBId,
            seed.userAId,
            seed.orgAId,
            `tenant_relationship_invalid_assignment_${randomUUID()}`,
            "2026-06-25T10:00:00.000Z",
            JSON.stringify({
              classroomId: "tenant_relationship_classroom_invalid",
              deliveryReadiness: {
                blockers: [],
                status: "delivered",
                warnings: []
              },
              studentCompletionRate: 0,
              studentVisible: true
            }),
            createdAt,
            updatedAt
          ]
        }),
        await expectTenantRelationshipInvalidStateBlocked({
          client,
          name: "submission_student_cross_tenant",
          statement: `
            INSERT INTO enterprise_student_submissions (
              id, tenant_id, assignment_id, student_user_id, external_key, status,
              response, feedback, submitted_at, created_at, updated_at
            )
            VALUES (
              $1, $2, $3, $4, $5, 'submitted',
              $6::JSONB, '{}'::JSONB, $7::TIMESTAMPTZ,
              $8::TIMESTAMPTZ, $9::TIMESTAMPTZ
            )
          `,
          tenantContextId: tenantAId,
          values: [
            randomUuid(),
            tenantAId,
            seed.assignmentAId,
            seed.userBId,
            `tenant_relationship_invalid_submission_${randomUUID()}`,
            JSON.stringify({
              responseText: "Cross tenant student response"
            }),
            updatedAt,
            createdAt,
            updatedAt
          ]
        }),
        await expectTenantRelationshipInvalidStateBlocked({
          client,
          name: "session_user_cross_tenant",
          statement: `
            INSERT INTO enterprise_sessions (
              id, tenant_id, user_id, external_key, status, device_name, ip_address, user_agent,
              created_at, last_seen_at, expires_at, metadata
            )
            VALUES (
              $1, $2, $3, $4, 'active', 'cross-tenant-device',
              '192.0.2.44'::inet, 'tenant-relationship-verifier',
              $5::TIMESTAMPTZ, $6::TIMESTAMPTZ, $7::TIMESTAMPTZ, '{}'::JSONB
            )
          `,
          tenantContextId: tenantAId,
          values: [
            randomUuid(),
            tenantAId,
            seed.userBId,
            `tenant_relationship_invalid_session_${randomUUID()}`,
            createdAt,
            updatedAt,
            "2026-06-25T11:00:00.000Z"
          ]
        }),
        await expectTenantRelationshipInvalidStateBlocked({
          client,
          name: "credential_rotation_cross_tenant",
          statement: `
            INSERT INTO enterprise_ai_provider_credentials (
              id, tenant_id, provider_key, external_key, display_name, status,
              credential_type, secret_ref, allowed_modalities, metadata,
              rotated_from_credential_id, rotated_at, rotation_reason,
              created_at, updated_at
            )
            VALUES (
              $1, $2, 'openai', $3, 'Cross Tenant Credential', 'active',
              'env', 'OPENAI_API_KEY', '[]'::JSONB, '{}'::JSONB,
              $4, $5::TIMESTAMPTZ, 'tenant relationship verification',
              $6::TIMESTAMPTZ, $7::TIMESTAMPTZ
            )
          `,
          tenantContextId: tenantAId,
          values: [
            randomUuid(),
            tenantAId,
            `tenant_relationship_invalid_credential_${randomUUID()}`,
            seed.credentialBId,
            updatedAt,
            createdAt,
            updatedAt
          ]
        })
      ];
      const unblockedInvalidCases = invalidCases.filter((invalidCase) => !invalidCase.blocked);

      if (unblockedInvalidCases.length) {
        return failed("tenant-relationship-integrity-postgres", {
          invalidCases
        });
      }

      return passed("tenant-relationship-integrity-postgres", {
        compositeForeignKeys: tenantRelationshipIntegrityConstraintNames.length,
        driftViolations: 0,
        invalidCasesBlocked: invalidCases.map((invalidCase) => invalidCase.name),
        rollbackOnly: true,
        tenantReferenceIndexes: tenantRelationshipIntegrityUniqueIndexNames.length
      });
    } catch (error) {
      return failed("tenant-relationship-integrity-postgres", {
        error: error instanceof Error ? error.message : String(error)
      });
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
    }
  });
}

const sessionLifecycleIntegrityConstraintNames = [
  "enterprise_sessions_identity_present_check",
  "enterprise_sessions_time_order_check",
  "enterprise_sessions_status_timestamp_check",
  "enterprise_sessions_token_hash_format_check",
  "enterprise_session_policy_exception_payload_check"
] as const;

async function expectSessionInvalidStateBlocked(input: {
  client: PoolClient;
  createdAt: string;
  deviceName: string;
  expiresAt: string;
  lastSeenAt: string;
  metadata: unknown;
  name: string;
  revokedAt: string | null;
  status: "active" | "expired" | "revoked";
  tenantId: string;
  userId: string;
}): Promise<{ blocked: boolean; error?: string; name: string }> {
  const savepoint = `session_invalid_${input.name}`;
  await input.client.query(`SAVEPOINT ${savepoint}`);

  try {
    await input.client.query(
      `
        INSERT INTO enterprise_sessions (
          id, tenant_id, user_id, status, device_name, ip_address, user_agent,
          created_at, last_seen_at, expires_at, revoked_at, metadata
        )
        VALUES (
          $1, $2, $3, $4, $5, '192.0.2.10'::inet, 'verification',
          $6::TIMESTAMPTZ, $7::TIMESTAMPTZ, $8::TIMESTAMPTZ, $9::TIMESTAMPTZ,
          $10::JSONB
        )
      `,
      [
        randomUuid(),
        input.tenantId,
        input.userId,
        input.status,
        input.deviceName,
        input.createdAt,
        input.lastSeenAt,
        input.expiresAt,
        input.revokedAt,
        JSON.stringify(input.metadata)
      ]
    );
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return { blocked: false, name: input.name };
  } catch (error) {
    const postgresErrorCode =
      typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: string }).code
        : undefined;
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return {
      blocked: postgresErrorCode === "23514",
      error: error instanceof Error ? error.message : String(error),
      name: input.name
    };
  } finally {
    await input.client.query(`RELEASE SAVEPOINT ${savepoint}`).catch(() => undefined);
  }
}

async function expectSessionPolicyExceptionInvalidStateBlocked(input: {
  client: PoolClient;
  dueAt: string;
  externalKey: string;
  name: string;
  occurredAt: string;
  payload: unknown;
  severity: string | null;
  status: string | null;
  tenantId: string;
}): Promise<{ blocked: boolean; error?: string; name: string }> {
  const savepoint = `spe_invalid_${input.name}`;
  await input.client.query(`SAVEPOINT ${savepoint}`);

  try {
    await input.client.query(
      `
        INSERT INTO enterprise_operational_records (
          id, tenant_id, external_key, record_type, status, title, severity,
          order_index, due_at, occurred_at, payload, payload_sha256,
          payload_integrity_version
        )
        VALUES (
          $1, $2, $3, 'session_policy_exception_approval', $4,
          'Session policy exception verification', $5, 0,
          $6::TIMESTAMPTZ, $7::TIMESTAMPTZ, $8::JSONB, $9, $10
        )
      `,
      [
        randomUuid(),
        input.tenantId,
        input.externalKey,
        input.status,
        input.severity,
        input.dueAt,
        input.occurredAt,
        JSON.stringify(input.payload),
        operationalRecordPayloadDigest(input.payload),
        operationalRecordPayloadIntegrityVersion
      ]
    );
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return { blocked: false, name: input.name };
  } catch (error) {
    const postgresErrorCode =
      typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: string }).code
        : undefined;
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return {
      blocked: postgresErrorCode === "23514",
      error: error instanceof Error ? error.message : String(error),
      name: input.name
    };
  } finally {
    await input.client.query(`RELEASE SAVEPOINT ${savepoint}`).catch(() => undefined);
  }
}

async function checkSessionLifecycleIntegrityPostgres(): Promise<ReadinessCheck> {
  return withPostgresClient(async (client) => {
    await client.query("BEGIN");

    try {
      const result = await client.query<{
        constraint_name: string;
        constraint_type: string;
        definition: string;
        validated: boolean;
      }>(
        `
          SELECT
            con.conname AS constraint_name,
            con.contype AS constraint_type,
            pg_get_constraintdef(con.oid) AS definition,
            con.convalidated AS validated
          FROM pg_constraint con
          JOIN pg_class rel ON rel.oid = con.conrelid
          JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
          WHERE nsp.nspname = 'public'
            AND (
              (
                rel.relname = 'enterprise_sessions'
                AND con.conname = ANY($1::TEXT[])
              )
              OR (
                rel.relname = 'enterprise_operational_records'
                AND con.conname = 'enterprise_session_policy_exception_payload_check'
              )
            )
          ORDER BY con.conname
        `,
        [sessionLifecycleIntegrityConstraintNames]
      );
      const rowsByName = new Map(result.rows.map((row) => [row.constraint_name, row]));
      const missingConstraints = sessionLifecycleIntegrityConstraintNames.filter(
        (name) => !rowsByName.has(name)
      );
      const unvalidatedConstraints = result.rows
        .filter((row) => row.constraint_type !== "c" || !row.validated)
        .map((row) => ({
          constraintName: row.constraint_name,
          constraintType: row.constraint_type,
          validated: row.validated
        }));
      const missingDefinitionFragments = [
        {
          constraintName: "enterprise_sessions_identity_present_check",
          fragment: "btrim(device_name)"
        },
        {
          constraintName: "enterprise_sessions_time_order_check",
          fragment: "last_seen_at >= created_at"
        },
        {
          constraintName: "enterprise_sessions_status_timestamp_check",
          fragment: "revoked_at IS NOT NULL"
        },
        {
          constraintName: "enterprise_sessions_token_hash_format_check",
          fragment: "sha256"
        },
        {
          constraintName: "enterprise_session_policy_exception_payload_check",
          fragment: "session_policy_exception_approval"
        },
        {
          constraintName: "enterprise_session_policy_exception_payload_check",
          fragment: "exceptionExpiresAt"
        },
        {
          constraintName: "enterprise_session_policy_exception_payload_check",
          fragment: "digentra_jsonb_has_sensitive_key"
        }
      ].filter((requirement) => {
        const row = rowsByName.get(requirement.constraintName);

        return !row?.definition.includes(requirement.fragment);
      });

      if (
        missingConstraints.length ||
        unvalidatedConstraints.length ||
        missingDefinitionFragments.length
      ) {
        return failed("session-lifecycle-integrity-postgres", {
          missingConstraints,
          missingDefinitionFragments,
          unvalidatedConstraints
        });
      }

      const tenant = await readVerificationTenant(client);

      if (!tenant) {
        return failed("session-lifecycle-integrity-postgres", {
          reason: "No enterprise tenant was available after state import."
        });
      }

      const userResult = await client.query<{ id: string }>(
        `
          SELECT id
          FROM enterprise_users
          WHERE tenant_id = $1
            AND deleted_at IS NULL
          ORDER BY created_at, id
          LIMIT 1
        `,
        [tenant.id]
      );
      const userId = userResult.rows[0]?.id;

      if (!userId) {
        return failed("session-lifecycle-integrity-postgres", {
          reason: "No enterprise user was available after state import."
        });
      }

      const baseSessionInput = {
        createdAt: "2026-06-18T10:00:00.000Z",
        deviceName: "Verification browser",
        expiresAt: "2026-06-19T10:00:00.000Z",
        lastSeenAt: "2026-06-18T10:05:00.000Z",
        metadata: {
          legacyId: "session_verification",
          roles: ["owner"]
        },
        revokedAt: null,
        status: "active" as const
      };
      const invalidSessionInputs: Omit<
        Parameters<typeof expectSessionInvalidStateBlocked>[0],
        "client" | "tenantId" | "userId"
      >[] = [
        {
          ...baseSessionInput,
          deviceName: "   ",
          name: "blank_device_name"
        },
        {
          ...baseSessionInput,
          metadata: [],
          name: "metadata_not_object"
        },
        {
          ...baseSessionInput,
          lastSeenAt: "2026-06-18T09:59:00.000Z",
          name: "last_seen_before_created"
        },
        {
          ...baseSessionInput,
          expiresAt: "2026-06-18T10:00:00.000Z",
          name: "expires_not_after_created"
        },
        {
          ...baseSessionInput,
          name: "revoked_missing_timestamp",
          status: "revoked"
        },
        {
          ...baseSessionInput,
          name: "active_with_revoked_timestamp",
          revokedAt: "2026-06-18T10:10:00.000Z"
        },
        {
          ...baseSessionInput,
          name: "expired_with_revoked_timestamp",
          revokedAt: "2026-06-18T10:10:00.000Z",
          status: "expired"
        },
        {
          ...baseSessionInput,
          name: "revoked_before_created",
          revokedAt: "2026-06-18T09:59:00.000Z",
          status: "revoked"
        }
      ];
      const sessionInvalidCases: Awaited<
        ReturnType<typeof expectSessionInvalidStateBlocked>
      >[] = [];

      for (const invalidCaseInput of invalidSessionInputs) {
        sessionInvalidCases.push(
          await expectSessionInvalidStateBlocked({
            ...invalidCaseInput,
            client,
            tenantId: tenant.id,
            userId
          })
        );
      }

      const baseApprovalId = `session_policy_exception_verification_${randomUUID()}`;
      const basePolicyPayload = {
        createdAt: "2026-06-18T10:00:00.000Z",
        deviceName: "Verification browser",
        exceptionTtlHours: 8,
        id: baseApprovalId,
        ipAddress: "192.0.2.10",
        mobileRecoveryRequired: true,
        privilegedSession: true,
        reasonCodes: ["reauth_due", "untrusted_device"],
        recommendedAction: "Review session policy exception.",
        requestedById: "user_001",
        requestedByName: "Verification Owner",
        reviewDueAt: "2026-06-18T12:00:00.000Z",
        riskLevel: "critical",
        riskScore: 100,
        sessionId: "session_verification",
        status: "pending",
        userId: "user_001",
        userName: "Verification User"
      };
      const basePolicyInput = {
        dueAt: "2026-06-18T12:00:00.000Z",
        externalKey: baseApprovalId,
        occurredAt: "2026-06-18T10:00:00.000Z",
        payload: basePolicyPayload,
        severity: "critical",
        status: "pending"
      };
      const invalidPolicyInputs: Omit<
        Parameters<typeof expectSessionPolicyExceptionInvalidStateBlocked>[0],
        "client" | "tenantId"
      >[] = [
        {
          ...basePolicyInput,
          name: "payload_not_object",
          payload: []
        },
        {
          ...basePolicyInput,
          name: "status_mismatch",
          status: "approved"
        },
        {
          ...basePolicyInput,
          name: "missing_session_id",
          payload: {
            ...basePolicyPayload,
            sessionId: undefined
          }
        },
        {
          ...basePolicyInput,
          name: "empty_reason_codes",
          payload: {
            ...basePolicyPayload,
            reasonCodes: []
          }
        },
        {
          ...basePolicyInput,
          name: "risk_score_out_of_range",
          payload: {
            ...basePolicyPayload,
            riskScore: 101
          }
        },
        {
          ...basePolicyInput,
          name: "exception_ttl_zero",
          payload: {
            ...basePolicyPayload,
            exceptionTtlHours: 0
          }
        },
        {
          ...basePolicyInput,
          name: "terminal_missing_reviewed_at",
          payload: {
            ...basePolicyPayload,
            status: "rejected"
          },
          status: "rejected"
        },
        {
          ...basePolicyInput,
          name: "approved_missing_exception_expiry",
          payload: {
            ...basePolicyPayload,
            reviewedAt: "2026-06-18T10:30:00.000Z",
            reviewedById: "user_001",
            reviewedByName: "Verification Owner",
            status: "approved"
          },
          status: "approved"
        },
        {
          ...basePolicyInput,
          name: "top_level_client_secret",
          payload: {
            ...basePolicyPayload,
            clientSecret: "must-not-store"
          }
        },
        {
          ...basePolicyInput,
          name: "nested_policy_exception_secret",
          payload: {
            ...basePolicyPayload,
            providerRuntime: {
              clientSecret: "must-not-store"
            }
          }
        }
      ];
      const policyInvalidCases: Awaited<
        ReturnType<typeof expectSessionPolicyExceptionInvalidStateBlocked>
      >[] = [];

      for (const invalidCaseInput of invalidPolicyInputs) {
        policyInvalidCases.push(
          await expectSessionPolicyExceptionInvalidStateBlocked({
            ...invalidCaseInput,
            client,
            tenantId: tenant.id
          })
        );
      }

      const invalidCases = [...sessionInvalidCases, ...policyInvalidCases];
      const unblockedInvalidCases = invalidCases.filter((invalidCase) => !invalidCase.blocked);

      if (unblockedInvalidCases.length) {
        return failed("session-lifecycle-integrity-postgres", {
          invalidCases
        });
      }

      return passed("session-lifecycle-integrity-postgres", {
        constraints: [...sessionLifecycleIntegrityConstraintNames],
        convalidated: true,
        invalidCasesBlocked: invalidCases.map((invalidCase) => invalidCase.name),
        rollbackOnly: true,
        tokenHashIndex: "enterprise_sessions_active_token_hash_idx",
        tables: [
          "enterprise_sessions",
          "enterprise_operational_records"
        ],
        tenantExternalKey: tenant.external_key
      });
    } catch (error) {
      return failed("session-lifecycle-integrity-postgres", {
        error: error instanceof Error ? error.message : String(error)
      });
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
    }
  });
}

const aiModelConfigIntegrityConstraintNames = [
  "enterprise_ai_model_configs_identity_present_check",
  "enterprise_ai_model_configs_policy_json_shape_check",
  "enterprise_ai_model_configs_approved_policy_evidence_check",
  "enterprise_ai_model_configs_cost_policy_numeric_check",
  "enterprise_ai_model_configs_secret_boundary_check"
] as const;

async function expectAiModelConfigInvalidStateBlocked(input: {
  capabilities: unknown;
  client: PoolClient;
  costPolicy: unknown;
  displayName: string;
  modelId: string;
  modality: "audio" | "embedding" | "image" | "model3d" | "multimodal" | "text" | "video";
  name: string;
  providerKey: string;
  safetyPolicy: unknown;
  status: "approved" | "disabled" | "sandbox";
  tenantId: string;
}): Promise<{ blocked: boolean; error?: string; name: string }> {
  const savepoint = `ai_model_config_invalid_${input.name}`;
  await input.client.query(`SAVEPOINT ${savepoint}`);

  try {
    await input.client.query(
      `
        INSERT INTO enterprise_ai_model_configs (
          id, tenant_id, provider_key, model_id, display_name, modality, status,
          capabilities, safety_policy, cost_policy
        )
        VALUES (
          $1, $2, $3, $4, $5, $6, $7,
          $8::JSONB, $9::JSONB, $10::JSONB
        )
      `,
      [
        randomUuid(),
        input.tenantId,
        input.providerKey,
        input.modelId,
        input.displayName,
        input.modality,
        input.status,
        JSON.stringify(input.capabilities),
        JSON.stringify(input.safetyPolicy),
        JSON.stringify(input.costPolicy)
      ]
    );
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return { blocked: false, name: input.name };
  } catch (error) {
    const postgresErrorCode =
      typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: string }).code
        : undefined;
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return {
      blocked: postgresErrorCode === "23514",
      error: error instanceof Error ? error.message : String(error),
      name: input.name
    };
  } finally {
    await input.client.query(`RELEASE SAVEPOINT ${savepoint}`).catch(() => undefined);
  }
}

async function checkAiModelConfigIntegrityPostgres(): Promise<ReadinessCheck> {
  return withPostgresClient(async (client) => {
    await client.query("BEGIN");

    try {
      const result = await client.query<{
        constraint_name: string;
        constraint_type: string;
        definition: string;
        validated: boolean;
      }>(
        `
          SELECT
            con.conname AS constraint_name,
            con.contype AS constraint_type,
            pg_get_constraintdef(con.oid) AS definition,
            con.convalidated AS validated
          FROM pg_constraint con
          JOIN pg_class rel ON rel.oid = con.conrelid
          JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
          WHERE nsp.nspname = 'public'
            AND rel.relname = 'enterprise_ai_model_configs'
            AND con.conname = ANY($1::TEXT[])
          ORDER BY con.conname
        `,
        [aiModelConfigIntegrityConstraintNames]
      );
      const rowsByName = new Map(result.rows.map((row) => [row.constraint_name, row]));
      const missingConstraints = aiModelConfigIntegrityConstraintNames.filter(
        (name) => !rowsByName.has(name)
      );
      const unvalidatedConstraints = result.rows
        .filter((row) => row.constraint_type !== "c" || !row.validated)
        .map((row) => ({
          constraintName: row.constraint_name,
          constraintType: row.constraint_type,
          validated: row.validated
        }));
      const missingDefinitionFragments = [
        {
          constraintName: "enterprise_ai_model_configs_identity_present_check",
          fragment: "btrim(model_id)"
        },
        {
          constraintName: "enterprise_ai_model_configs_policy_json_shape_check",
          fragment: "jsonb_typeof(capabilities)"
        },
        {
          constraintName: "enterprise_ai_model_configs_approved_policy_evidence_check",
          fragment: "monthlyBudgetCents"
        },
        {
          constraintName: "enterprise_ai_model_configs_cost_policy_numeric_check",
          fragment: "estimatedCostCents"
        },
        {
          constraintName: "enterprise_ai_model_configs_cost_policy_numeric_check",
          fragment: "99999999.9999"
        },
        {
          constraintName: "enterprise_ai_model_configs_secret_boundary_check",
          fragment: "digentra_jsonb_has_sensitive_key"
        }
      ].filter((requirement) => {
        const row = rowsByName.get(requirement.constraintName);

        return !row?.definition.includes(requirement.fragment);
      });

      if (
        missingConstraints.length ||
        unvalidatedConstraints.length ||
        missingDefinitionFragments.length
      ) {
        return failed("ai-model-config-integrity-postgres", {
          missingConstraints,
          missingDefinitionFragments,
          unvalidatedConstraints
        });
      }

      const tenant = await readVerificationTenant(client);

      if (!tenant) {
        return failed("ai-model-config-integrity-postgres", {
          reason: "No enterprise tenant was available after state import."
        });
      }

      const providerResult = await client.query<{ provider_key: string }>(
        `
          SELECT provider_key
          FROM enterprise_ai_providers
          WHERE provider_key IN ('openai', 'fal')
          ORDER BY provider_key
          LIMIT 1
        `
      );
      const providerKey = providerResult.rows[0]?.provider_key;

      if (!providerKey) {
        return failed("ai-model-config-integrity-postgres", {
          reason: "No enterprise AI provider was available after state import."
        });
      }

      const baseModelId = `verification-model-${randomUUID()}`;
      const baseInvalidModelConfigInput = {
        capabilities: {
          structuredResourceJson: true
        },
        costPolicy: {
          costCentsPerRun: 0,
          monthlyBudgetCents: 1000
        },
        displayName: "Verification AI model",
        modality: "text" as const,
        modelId: baseModelId,
        safetyPolicy: {
          aiSafetyEvaluationRequired: true
        },
        status: "approved" as const
      };
      const invalidCaseInputs: Omit<
        Parameters<typeof expectAiModelConfigInvalidStateBlocked>[0],
        "client" | "providerKey" | "tenantId"
      >[] = [
        {
          ...baseInvalidModelConfigInput,
          modelId: "   ",
          name: "blank_model_id"
        },
        {
          ...baseInvalidModelConfigInput,
          modelId: "x".repeat(241),
          name: "model_id_too_long"
        },
        {
          ...baseInvalidModelConfigInput,
          displayName: "   ",
          name: "blank_display_name"
        },
        {
          ...baseInvalidModelConfigInput,
          capabilities: [],
          name: "capabilities_not_object"
        },
        {
          ...baseInvalidModelConfigInput,
          name: "safety_policy_not_object",
          safetyPolicy: []
        },
        {
          ...baseInvalidModelConfigInput,
          costPolicy: [],
          name: "cost_policy_not_object"
        },
        {
          ...baseInvalidModelConfigInput,
          name: "approved_empty_safety_policy",
          safetyPolicy: {}
        },
        {
          ...baseInvalidModelConfigInput,
          costPolicy: {
            costCentsPerRun: 0
          },
          name: "approved_missing_monthly_budget"
        },
        {
          ...baseInvalidModelConfigInput,
          costPolicy: {
            costCentsPerRun: 0,
            monthlyBudgetCents: "not-a-number"
          },
          name: "monthly_budget_nonnumeric"
        },
        {
          ...baseInvalidModelConfigInput,
          costPolicy: {
            costCentsPerRun: 0,
            monthlyBudgetCents: -1
          },
          name: "monthly_budget_negative"
        },
        {
          ...baseInvalidModelConfigInput,
          costPolicy: {
            costCentsPerRun: -1,
            monthlyBudgetCents: 1000
          },
          name: "cost_per_run_negative"
        },
        {
          ...baseInvalidModelConfigInput,
          capabilities: {
            secret: "must-not-store"
          },
          name: "top_level_capabilities_secret"
        },
        {
          ...baseInvalidModelConfigInput,
          capabilities: {
            providerRuntime: {
              clientSecret: "must-not-store"
            },
            structuredResourceJson: true
          },
          name: "nested_capabilities_client_secret"
        },
        {
          ...baseInvalidModelConfigInput,
          name: "top_level_safety_client_secret",
          safetyPolicy: {
            clientSecret: "must-not-store"
          }
        },
        {
          ...baseInvalidModelConfigInput,
          name: "nested_safety_raw_claims",
          safetyPolicy: {
            aiSafetyEvaluationRequired: true,
            evidence: {
              rawClaims: {
                id_token: "must-not-store"
              }
            }
          }
        },
        {
          ...baseInvalidModelConfigInput,
          costPolicy: {
            monthlyBudgetCents: 1000,
            token: "must-not-store"
          },
          name: "top_level_cost_token"
        },
        {
          ...baseInvalidModelConfigInput,
          costPolicy: {
            costCentsPerRun: 0,
            monthlyBudgetCents: 1000,
            providerRuntime: {
              accessToken: "must-not-store"
            }
          },
          name: "nested_cost_access_token"
        }
      ];
      const invalidCases: Awaited<
        ReturnType<typeof expectAiModelConfigInvalidStateBlocked>
      >[] = [];

      for (const invalidCaseInput of invalidCaseInputs) {
        invalidCases.push(
          await expectAiModelConfigInvalidStateBlocked({
            ...invalidCaseInput,
            client,
            providerKey,
            tenantId: tenant.id
          })
        );
      }
      const unblockedInvalidCases = invalidCases.filter((invalidCase) => !invalidCase.blocked);

      if (unblockedInvalidCases.length) {
        return failed("ai-model-config-integrity-postgres", {
          invalidCases
        });
      }

      return passed("ai-model-config-integrity-postgres", {
        constraints: [...aiModelConfigIntegrityConstraintNames],
        convalidated: true,
        invalidCasesBlocked: invalidCases.map((invalidCase) => invalidCase.name),
        rollbackOnly: true,
        table: "enterprise_ai_model_configs",
        tenantExternalKey: tenant.external_key
      });
    } catch (error) {
      return failed("ai-model-config-integrity-postgres", {
        error: error instanceof Error ? error.message : String(error)
      });
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
    }
  });
}

const aiProviderCredentialIntegrityConstraintNames = [
  "enterprise_ai_provider_credentials_secret_ref_present",
  "enterprise_ai_provider_credentials_encrypted_hash_check",
  "enterprise_ai_provider_credentials_disabled_at_check",
  "enterprise_ai_provider_credentials_rotation_lineage_check",
  "enterprise_ai_provider_credentials_json_shape_check",
  "enterprise_ai_provider_credentials_metadata_no_secrets"
] as const;

async function expectAiProviderCredentialInvalidStateBlocked(input: {
  allowedModalities: unknown;
  client: PoolClient;
  credentialType: "encrypted_secret" | "env" | "external_vault";
  disabledAt: string | null;
  metadata: unknown;
  name: string;
  providerKey: string;
  rotatedAt: string | null;
  rotatedFromCredentialId: string | null;
  rotationReason: string | null;
  secretHash: string | null;
  secretRef: string;
  status: "active" | "disabled" | "rotating";
  tenantId: string;
}): Promise<{ blocked: boolean; error?: string; name: string }> {
  const savepoint = `ai_provider_credential_invalid_${input.name}`;
  await input.client.query(`SAVEPOINT ${savepoint}`);

  try {
    await input.client.query(
      `
        INSERT INTO enterprise_ai_provider_credentials (
          id, tenant_id, provider_key, external_key, display_name, status,
          credential_type, secret_ref, secret_hash, allowed_modalities, metadata,
          rotated_from_credential_id, rotation_reason, rotated_at, disabled_at
        )
        VALUES (
          $1, $2, $3, $4, 'Invalid provider credential verification',
          $5, $6, $7, $8, $9::JSONB, $10::JSONB, $11::UUID,
          $12, $13::TIMESTAMPTZ, $14::TIMESTAMPTZ
        )
      `,
      [
        randomUuid(),
        input.tenantId,
        input.providerKey,
        `invalid_${input.name}`,
        input.status,
        input.credentialType,
        input.secretRef,
        input.secretHash,
        JSON.stringify(input.allowedModalities),
        JSON.stringify(input.metadata),
        input.rotatedFromCredentialId,
        input.rotationReason,
        input.rotatedAt,
        input.disabledAt
      ]
    );
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return { blocked: false, name: input.name };
  } catch (error) {
    const postgresErrorCode =
      typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: string }).code
        : undefined;
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return {
      blocked: postgresErrorCode === "23514",
      error: error instanceof Error ? error.message : String(error),
      name: input.name
    };
  } finally {
    await input.client.query(`RELEASE SAVEPOINT ${savepoint}`).catch(() => undefined);
  }
}

async function checkAiProviderCredentialIntegrityPostgres(): Promise<ReadinessCheck> {
  return withPostgresClient(async (client) => {
    await client.query("BEGIN");

    try {
      const result = await client.query<{
        constraint_name: string;
        constraint_type: string;
        definition: string;
        validated: boolean;
      }>(
        `
          SELECT
            con.conname AS constraint_name,
            con.contype AS constraint_type,
            pg_get_constraintdef(con.oid) AS definition,
            con.convalidated AS validated
          FROM pg_constraint con
          JOIN pg_class rel ON rel.oid = con.conrelid
          JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
          WHERE nsp.nspname = 'public'
            AND rel.relname = 'enterprise_ai_provider_credentials'
            AND con.conname = ANY($1::TEXT[])
          ORDER BY con.conname
        `,
        [aiProviderCredentialIntegrityConstraintNames]
      );
      const rowsByName = new Map(result.rows.map((row) => [row.constraint_name, row]));
      const missingConstraints = aiProviderCredentialIntegrityConstraintNames.filter(
        (name) => !rowsByName.has(name)
      );
      const unvalidatedConstraints = result.rows
        .filter((row) => row.constraint_type !== "c" || !row.validated)
        .map((row) => ({
          constraintName: row.constraint_name,
          constraintType: row.constraint_type,
          validated: row.validated
        }));
      const missingDefinitionFragments = [
        {
          constraintName: "enterprise_ai_provider_credentials_secret_ref_present",
          fragment: "btrim(secret_ref)"
        },
        {
          constraintName: "enterprise_ai_provider_credentials_encrypted_hash_check",
          fragment: "btrim(secret_hash)"
        },
        {
          constraintName: "enterprise_ai_provider_credentials_disabled_at_check",
          fragment: "disabled_at IS NOT NULL"
        },
        {
          constraintName: "enterprise_ai_provider_credentials_rotation_lineage_check",
          fragment: "rotation_reason IS NOT NULL"
        },
        {
          constraintName: "enterprise_ai_provider_credentials_json_shape_check",
          fragment: "jsonb_typeof(allowed_modalities)"
        },
        {
          constraintName: "enterprise_ai_provider_credentials_metadata_no_secrets",
          fragment: "digentra_jsonb_has_sensitive_key(metadata)"
        }
      ].filter((requirement) => {
        const row = rowsByName.get(requirement.constraintName);

        return !row?.definition.includes(requirement.fragment);
      });

      if (
        missingConstraints.length ||
        unvalidatedConstraints.length ||
        missingDefinitionFragments.length
      ) {
        return failed("ai-provider-credential-integrity-postgres", {
          missingConstraints,
          missingDefinitionFragments,
          unvalidatedConstraints
        });
      }

      const tenant = await readVerificationTenant(client);

      if (!tenant) {
        return failed("ai-provider-credential-integrity-postgres", {
          reason: "No enterprise tenant was available after state import."
        });
      }

      const providerResult = await client.query<{ provider_key: string }>(
        `
          SELECT provider_key
          FROM enterprise_ai_providers
          WHERE provider_key IN ('openai', 'fal')
          ORDER BY provider_key
          LIMIT 1
        `
      );
      const providerKey = providerResult.rows[0]?.provider_key;

      if (!providerKey) {
        return failed("ai-provider-credential-integrity-postgres", {
          reason: "No enterprise AI provider was available after state import."
        });
      }

      const sourceCredentialId = randomUuid();
      await client.query(
        `
          INSERT INTO enterprise_ai_provider_credentials (
            id, tenant_id, provider_key, external_key, display_name, status,
            credential_type, secret_ref, secret_hash, allowed_modalities, metadata
          )
          VALUES (
            $1, $2, $3, 'verification_source', 'Verification source credential',
            'active', 'env', 'OPENAI_API_KEY', NULL, '[]'::JSONB, '{}'::JSONB
          )
        `,
        [sourceCredentialId, tenant.id, providerKey]
      );

      const now = new Date().toISOString();
      const baseInvalidCredentialInput = {
        allowedModalities: [],
        credentialType: "env" as const,
        disabledAt: null,
        metadata: {},
        rotatedAt: null,
        rotatedFromCredentialId: null,
        rotationReason: null,
        secretHash: null,
        secretRef: "OPENAI_API_KEY",
        status: "active" as const
      };
      const invalidCaseInputs: Omit<
        Parameters<typeof expectAiProviderCredentialInvalidStateBlocked>[0],
        "client" | "providerKey" | "tenantId"
      >[] = [
        {
          ...baseInvalidCredentialInput,
          name: "blank_secret_ref",
          secretRef: "   "
        },
        {
          ...baseInvalidCredentialInput,
          credentialType: "encrypted_secret",
          name: "encrypted_secret_missing_hash",
          secretRef: "vault://openai/verification"
        },
        {
          ...baseInvalidCredentialInput,
          credentialType: "encrypted_secret",
          name: "encrypted_secret_blank_hash",
          secretHash: "   ",
          secretRef: "vault://openai/verification"
        },
        {
          ...baseInvalidCredentialInput,
          name: "disabled_without_disabled_at",
          status: "disabled"
        },
        {
          ...baseInvalidCredentialInput,
          disabledAt: now,
          name: "active_with_disabled_at"
        },
        {
          ...baseInvalidCredentialInput,
          name: "rotation_without_audit_fields",
          rotatedFromCredentialId: sourceCredentialId
        },
        {
          ...baseInvalidCredentialInput,
          name: "rotation_without_reason",
          rotatedAt: now,
          rotatedFromCredentialId: sourceCredentialId
        },
        {
          ...baseInvalidCredentialInput,
          allowedModalities: {},
          name: "modalities_not_array"
        },
        {
          ...baseInvalidCredentialInput,
          metadata: [],
          name: "metadata_not_object"
        },
        {
          ...baseInvalidCredentialInput,
          metadata: {
            apiKey: "sk-live-provider-credential-secret"
          },
          name: "metadata_secret_key"
        },
        {
          ...baseInvalidCredentialInput,
          metadata: {
            rawClaims: {
              id_token: "raw-live-provider-credential-token"
            }
          },
          name: "metadata_raw_claims"
        }
      ];
      const invalidCases: Awaited<
        ReturnType<typeof expectAiProviderCredentialInvalidStateBlocked>
      >[] = [];

      for (const invalidCaseInput of invalidCaseInputs) {
        invalidCases.push(
          await expectAiProviderCredentialInvalidStateBlocked({
            ...invalidCaseInput,
            client,
            providerKey,
            tenantId: tenant.id
          })
        );
      }
      const unblockedInvalidCases = invalidCases.filter((invalidCase) => !invalidCase.blocked);

      if (unblockedInvalidCases.length) {
        return failed("ai-provider-credential-integrity-postgres", {
          invalidCases
        });
      }

      return passed("ai-provider-credential-integrity-postgres", {
        constraints: [...aiProviderCredentialIntegrityConstraintNames],
        convalidated: true,
        invalidCasesBlocked: invalidCases.map((invalidCase) => invalidCase.name),
        rollbackOnly: true,
        table: "enterprise_ai_provider_credentials",
        tenantExternalKey: tenant.external_key
      });
    } catch (error) {
      return failed("ai-provider-credential-integrity-postgres", {
        error: error instanceof Error ? error.message : String(error)
      });
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
    }
  });
}

const aiBudgetLedgerIntegrityConstraintNames = [
  "enterprise_ai_budget_ledger_period_order_check",
  "enterprise_ai_budget_ledger_identity_present_check",
  "enterprise_ai_budget_ledger_metadata_object_check",
  "enterprise_ai_budget_ledger_released_amount_check"
] as const;

async function expectAiBudgetLedgerInvalidStateBlocked(input: {
  amountCents: number;
  client: PoolClient;
  metadata: unknown;
  modelId: string;
  name: string;
  periodEnd: string;
  periodStart: string;
  providerKey: string;
  status: "committed" | "released" | "reserved";
  tenantId: string;
}): Promise<{ blocked: boolean; error?: string; name: string }> {
  const savepoint = `ai_budget_ledger_invalid_${input.name}`;
  await input.client.query(`SAVEPOINT ${savepoint}`);

  try {
    await input.client.query(
      `
        INSERT INTO enterprise_ai_budget_ledger (
          id, tenant_id, provider_key, model_id, modality, amount_cents,
          status, period_start, period_end, metadata
        )
        VALUES (
          $1, $2, $3, $4, 'text', $5, $6, $7::DATE, $8::DATE, $9::JSONB
        )
      `,
      [
        randomUuid(),
        input.tenantId,
        input.providerKey,
        input.modelId,
        input.amountCents,
        input.status,
        input.periodStart,
        input.periodEnd,
        JSON.stringify(input.metadata)
      ]
    );
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return { blocked: false, name: input.name };
  } catch (error) {
    const postgresErrorCode =
      typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: string }).code
        : undefined;
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return {
      blocked: postgresErrorCode === "23514",
      error: error instanceof Error ? error.message : String(error),
      name: input.name
    };
  } finally {
    await input.client.query(`RELEASE SAVEPOINT ${savepoint}`).catch(() => undefined);
  }
}

async function checkAiBudgetLedgerIntegrityPostgres(): Promise<ReadinessCheck> {
  return withPostgresClient(async (client) => {
    await client.query("BEGIN");

    try {
      const result = await client.query<{
        constraint_name: string;
        constraint_type: string;
        definition: string;
        validated: boolean;
      }>(
        `
          SELECT
            con.conname AS constraint_name,
            con.contype AS constraint_type,
            pg_get_constraintdef(con.oid) AS definition,
            con.convalidated AS validated
          FROM pg_constraint con
          JOIN pg_class rel ON rel.oid = con.conrelid
          JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
          WHERE nsp.nspname = 'public'
            AND rel.relname = 'enterprise_ai_budget_ledger'
            AND con.conname = ANY($1::TEXT[])
          ORDER BY con.conname
        `,
        [aiBudgetLedgerIntegrityConstraintNames]
      );
      const rowsByName = new Map(result.rows.map((row) => [row.constraint_name, row]));
      const missingConstraints = aiBudgetLedgerIntegrityConstraintNames.filter(
        (name) => !rowsByName.has(name)
      );
      const unvalidatedConstraints = result.rows
        .filter((row) => row.constraint_type !== "c" || !row.validated)
        .map((row) => ({
          constraintName: row.constraint_name,
          constraintType: row.constraint_type,
          validated: row.validated
        }));
      const missingDefinitionFragments = [
        {
          constraintName: "enterprise_ai_budget_ledger_period_order_check",
          fragment: "period_start <= period_end"
        },
        {
          constraintName: "enterprise_ai_budget_ledger_identity_present_check",
          fragment: "btrim(model_id)"
        },
        {
          constraintName: "enterprise_ai_budget_ledger_metadata_object_check",
          fragment: "jsonb_typeof(metadata)"
        },
        {
          constraintName: "enterprise_ai_budget_ledger_released_amount_check",
          fragment: "amount_cents = (0)::numeric"
        }
      ].filter((requirement) => {
        const row = rowsByName.get(requirement.constraintName);

        return !row?.definition.includes(requirement.fragment);
      });

      if (
        missingConstraints.length ||
        unvalidatedConstraints.length ||
        missingDefinitionFragments.length
      ) {
        return failed("ai-budget-ledger-integrity-postgres", {
          missingConstraints,
          missingDefinitionFragments,
          unvalidatedConstraints
        });
      }

      const tenant = await readVerificationTenant(client);

      if (!tenant) {
        return failed("ai-budget-ledger-integrity-postgres", {
          reason: "No enterprise tenant was available after state import."
        });
      }

      const providerResult = await client.query<{ provider_key: string }>(
        `
          SELECT provider_key
          FROM enterprise_ai_providers
          WHERE provider_key IN ('openai', 'fal')
          ORDER BY provider_key
          LIMIT 1
        `
      );
      const providerKey = providerResult.rows[0]?.provider_key;

      if (!providerKey) {
        return failed("ai-budget-ledger-integrity-postgres", {
          reason: "No enterprise AI provider was available after state import."
        });
      }

      const baseInvalidLedgerInput = {
        amountCents: 1,
        metadata: {},
        modelId: "verification-model",
        periodEnd: "2026-06-30",
        periodStart: "2026-06-01",
        status: "reserved" as const
      };
      const invalidCaseInputs: Omit<
        Parameters<typeof expectAiBudgetLedgerInvalidStateBlocked>[0],
        "client" | "providerKey" | "tenantId"
      >[] = [
        {
          ...baseInvalidLedgerInput,
          name: "period_start_after_period_end",
          periodEnd: "2026-06-01",
          periodStart: "2026-06-30"
        },
        {
          ...baseInvalidLedgerInput,
          modelId: "   ",
          name: "blank_model_id"
        },
        {
          ...baseInvalidLedgerInput,
          metadata: [],
          name: "metadata_not_object"
        },
        {
          ...baseInvalidLedgerInput,
          amountCents: 1,
          name: "released_with_nonzero_amount",
          status: "released"
        }
      ];
      const invalidCases: Awaited<
        ReturnType<typeof expectAiBudgetLedgerInvalidStateBlocked>
      >[] = [];

      for (const invalidCaseInput of invalidCaseInputs) {
        invalidCases.push(
          await expectAiBudgetLedgerInvalidStateBlocked({
            ...invalidCaseInput,
            client,
            providerKey,
            tenantId: tenant.id
          })
        );
      }
      const unblockedInvalidCases = invalidCases.filter((invalidCase) => !invalidCase.blocked);

      if (unblockedInvalidCases.length) {
        return failed("ai-budget-ledger-integrity-postgres", {
          invalidCases
        });
      }

      return passed("ai-budget-ledger-integrity-postgres", {
        constraints: [...aiBudgetLedgerIntegrityConstraintNames],
        convalidated: true,
        invalidCasesBlocked: invalidCases.map((invalidCase) => invalidCase.name),
        rollbackOnly: true,
        table: "enterprise_ai_budget_ledger",
        tenantExternalKey: tenant.external_key
      });
    } catch (error) {
      return failed("ai-budget-ledger-integrity-postgres", {
        error: error instanceof Error ? error.message : String(error)
      });
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
    }
  });
}

const aiGenerationJobIntegrityConstraintNames = [
  "enterprise_ai_generation_jobs_identity_present_check",
  "enterprise_ai_generation_jobs_json_shape_check",
  "enterprise_ai_generation_jobs_cost_latency_nonnegative_check",
  "enterprise_ai_generation_jobs_terminal_completed_check",
  "enterprise_ai_generation_jobs_completed_after_created_check",
  "enterprise_ai_generation_jobs_secret_boundary_check"
] as const;

async function expectAiGenerationJobInvalidStateBlocked(input: {
  client: PoolClient;
  completedAt: string | null;
  costCents: number | null;
  createdAt: string;
  inputPayload: unknown;
  latencyMs: number | null;
  metadata: unknown;
  modelId: string;
  name: string;
  output: unknown | null;
  providerKey: string;
  status: "cancelled" | "failed" | "queued" | "running" | "succeeded";
  tenantId: string;
}): Promise<{ blocked: boolean; error?: string; name: string }> {
  const savepoint = `ai_generation_job_invalid_${input.name}`;
  await input.client.query(`SAVEPOINT ${savepoint}`);

  try {
    await input.client.query(
      `
        INSERT INTO enterprise_ai_generation_jobs (
          id, tenant_id, provider_key, model_id, status, input, output,
          cost_cents, latency_ms, metadata, created_at, completed_at
        )
        VALUES (
          $1, $2, $3, $4, $5, $6::JSONB, $7::JSONB,
          $8, $9, $10::JSONB, $11::TIMESTAMPTZ, $12::TIMESTAMPTZ
        )
      `,
      [
        randomUuid(),
        input.tenantId,
        input.providerKey,
        input.modelId,
        input.status,
        JSON.stringify(input.inputPayload),
        input.output === null ? null : JSON.stringify(input.output),
        input.costCents,
        input.latencyMs,
        JSON.stringify(input.metadata),
        input.createdAt,
        input.completedAt
      ]
    );
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return { blocked: false, name: input.name };
  } catch (error) {
    const postgresErrorCode =
      typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: string }).code
        : undefined;
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return {
      blocked: postgresErrorCode === "23514",
      error: error instanceof Error ? error.message : String(error),
      name: input.name
    };
  } finally {
    await input.client.query(`RELEASE SAVEPOINT ${savepoint}`).catch(() => undefined);
  }
}

async function checkAiGenerationJobIntegrityPostgres(): Promise<ReadinessCheck> {
  return withPostgresClient(async (client) => {
    await client.query("BEGIN");

    try {
      const result = await client.query<{
        constraint_name: string;
        constraint_type: string;
        definition: string;
        validated: boolean;
      }>(
        `
          SELECT
            con.conname AS constraint_name,
            con.contype AS constraint_type,
            pg_get_constraintdef(con.oid) AS definition,
            con.convalidated AS validated
          FROM pg_constraint con
          JOIN pg_class rel ON rel.oid = con.conrelid
          JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
          WHERE nsp.nspname = 'public'
            AND rel.relname = 'enterprise_ai_generation_jobs'
            AND con.conname = ANY($1::TEXT[])
          ORDER BY con.conname
        `,
        [aiGenerationJobIntegrityConstraintNames]
      );
      const rowsByName = new Map(result.rows.map((row) => [row.constraint_name, row]));
      const missingConstraints = aiGenerationJobIntegrityConstraintNames.filter(
        (name) => !rowsByName.has(name)
      );
      const unvalidatedConstraints = result.rows
        .filter((row) => row.constraint_type !== "c" || !row.validated)
        .map((row) => ({
          constraintName: row.constraint_name,
          constraintType: row.constraint_type,
          validated: row.validated
        }));
      const missingDefinitionFragments = [
        {
          constraintName: "enterprise_ai_generation_jobs_identity_present_check",
          fragment: "btrim(model_id)"
        },
        {
          constraintName: "enterprise_ai_generation_jobs_json_shape_check",
          fragment: "jsonb_typeof(input)"
        },
        {
          constraintName: "enterprise_ai_generation_jobs_cost_latency_nonnegative_check",
          fragment: "latency_ms >= 0"
        },
        {
          constraintName: "enterprise_ai_generation_jobs_terminal_completed_check",
          fragment: "completed_at IS NOT NULL"
        },
        {
          constraintName: "enterprise_ai_generation_jobs_completed_after_created_check",
          fragment: "completed_at >= created_at"
        },
        {
          constraintName: "enterprise_ai_generation_jobs_secret_boundary_check",
          fragment: "digentra_jsonb_has_sensitive_key"
        }
      ].filter((requirement) => {
        const row = rowsByName.get(requirement.constraintName);

        return !row?.definition.includes(requirement.fragment);
      });

      if (
        missingConstraints.length ||
        unvalidatedConstraints.length ||
        missingDefinitionFragments.length
      ) {
        return failed("ai-generation-job-integrity-postgres", {
          missingConstraints,
          missingDefinitionFragments,
          unvalidatedConstraints
        });
      }

      const tenant = await readVerificationTenant(client);

      if (!tenant) {
        return failed("ai-generation-job-integrity-postgres", {
          reason: "No enterprise tenant was available after state import."
        });
      }

      const providerResult = await client.query<{ provider_key: string }>(
        `
          SELECT provider_key
          FROM enterprise_ai_providers
          WHERE provider_key IN ('openai', 'fal')
          ORDER BY provider_key
          LIMIT 1
        `
      );
      const providerKey = providerResult.rows[0]?.provider_key;

      if (!providerKey) {
        return failed("ai-generation-job-integrity-postgres", {
          reason: "No enterprise AI provider was available after state import."
        });
      }

      const createdAt = "2026-06-01T12:00:00.000Z";
      const completedAt = "2026-06-01T12:01:00.000Z";
      const baseInvalidJobInput = {
        completedAt: null,
        costCents: null,
        createdAt,
        inputPayload: { prompt: "verification" },
        latencyMs: null,
        metadata: {},
        modelId: "verification-model",
        output: null,
        status: "queued" as const
      };
      const invalidCaseInputs: Omit<
        Parameters<typeof expectAiGenerationJobInvalidStateBlocked>[0],
        "client" | "providerKey" | "tenantId"
      >[] = [
        {
          ...baseInvalidJobInput,
          modelId: "   ",
          name: "blank_model_id"
        },
        {
          ...baseInvalidJobInput,
          inputPayload: [],
          name: "input_not_object"
        },
        {
          ...baseInvalidJobInput,
          name: "output_not_object",
          output: []
        },
        {
          ...baseInvalidJobInput,
          metadata: [],
          name: "metadata_not_object"
        },
        {
          ...baseInvalidJobInput,
          costCents: -1,
          name: "negative_cost"
        },
        {
          ...baseInvalidJobInput,
          latencyMs: -1,
          name: "negative_latency"
        },
        {
          ...baseInvalidJobInput,
          name: "terminal_without_completed_at",
          status: "succeeded"
        },
        {
          ...baseInvalidJobInput,
          completedAt,
          name: "queued_with_completed_at"
        },
        {
          ...baseInvalidJobInput,
          completedAt: "2026-06-01T11:59:00.000Z",
          name: "completed_before_created",
          status: "failed"
        },
        {
          ...baseInvalidJobInput,
          inputPayload: {
            prompt: "verification",
            apiKey: "must-not-store"
          },
          name: "input_secret_key"
        },
        {
          ...baseInvalidJobInput,
          name: "output_raw_claims",
          output: {
            rawClaims: {
              id_token: "must-not-store"
            }
          }
        },
        {
          ...baseInvalidJobInput,
          metadata: {
            sessionToken: "must-not-store"
          },
          name: "metadata_session_token"
        }
      ];
      const invalidCases: Awaited<
        ReturnType<typeof expectAiGenerationJobInvalidStateBlocked>
      >[] = [];

      for (const invalidCaseInput of invalidCaseInputs) {
        invalidCases.push(
          await expectAiGenerationJobInvalidStateBlocked({
            ...invalidCaseInput,
            client,
            providerKey,
            tenantId: tenant.id
          })
        );
      }
      const unblockedInvalidCases = invalidCases.filter((invalidCase) => !invalidCase.blocked);

      if (unblockedInvalidCases.length) {
        return failed("ai-generation-job-integrity-postgres", {
          invalidCases
        });
      }

      return passed("ai-generation-job-integrity-postgres", {
        constraints: [...aiGenerationJobIntegrityConstraintNames],
        convalidated: true,
        invalidCasesBlocked: invalidCases.map((invalidCase) => invalidCase.name),
        rollbackOnly: true,
        table: "enterprise_ai_generation_jobs",
        tenantExternalKey: tenant.external_key
      });
    } catch (error) {
      return failed("ai-generation-job-integrity-postgres", {
        error: error instanceof Error ? error.message : String(error)
      });
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
    }
  });
}

const mediaAssetIntegrityConstraintNames = [
  "enterprise_media_assets_identity_present_check",
  "enterprise_media_assets_byte_size_nonnegative_check",
  "enterprise_media_assets_checksum_sha256_check",
  "enterprise_media_assets_metadata_object_check",
  "enterprise_media_assets_lifecycle_deleted_at_check"
] as const;

async function expectMediaAssetInvalidStateBlocked(input: {
  byteSize: number | null;
  checksum: string | null;
  client: PoolClient;
  contentType: string;
  deletedAt: string | null;
  metadata: unknown;
  name: string;
  status: "available" | "deleted" | "quarantined";
  storageKey: string;
  tenantId: string;
}): Promise<{ blocked: boolean; error?: string; name: string }> {
  const savepoint = `media_asset_invalid_${input.name}`;
  await input.client.query(`SAVEPOINT ${savepoint}`);

  try {
    await input.client.query(
      `
        INSERT INTO enterprise_media_assets (
          id, tenant_id, storage_provider, storage_key, content_type,
          byte_size, checksum, status, metadata, deleted_at
        )
        VALUES (
          $1, $2, 'r2', $3, $4,
          $5, $6, $7, $8::JSONB, $9::TIMESTAMPTZ
        )
      `,
      [
        randomUuid(),
        input.tenantId,
        input.storageKey,
        input.contentType,
        input.byteSize,
        input.checksum,
        input.status,
        JSON.stringify(input.metadata),
        input.deletedAt
      ]
    );
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return { blocked: false, name: input.name };
  } catch (error) {
    const postgresErrorCode =
      typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: string }).code
        : undefined;
    await input.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);

    return {
      blocked: postgresErrorCode === "23514",
      error: error instanceof Error ? error.message : String(error),
      name: input.name
    };
  } finally {
    await input.client.query(`RELEASE SAVEPOINT ${savepoint}`).catch(() => undefined);
  }
}

async function checkMediaAssetIntegrityPostgres(): Promise<ReadinessCheck> {
  return withPostgresClient(async (client) => {
    await client.query("BEGIN");

    try {
      const result = await client.query<{
        constraint_name: string;
        constraint_type: string;
        definition: string;
        validated: boolean;
      }>(
        `
          SELECT
            con.conname AS constraint_name,
            con.contype AS constraint_type,
            pg_get_constraintdef(con.oid) AS definition,
            con.convalidated AS validated
          FROM pg_constraint con
          JOIN pg_class rel ON rel.oid = con.conrelid
          JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
          WHERE nsp.nspname = 'public'
            AND rel.relname = 'enterprise_media_assets'
            AND con.conname = ANY($1::TEXT[])
          ORDER BY con.conname
        `,
        [mediaAssetIntegrityConstraintNames]
      );
      const rowsByName = new Map(result.rows.map((row) => [row.constraint_name, row]));
      const missingConstraints = mediaAssetIntegrityConstraintNames.filter(
        (name) => !rowsByName.has(name)
      );
      const unvalidatedConstraints = result.rows
        .filter((row) => row.constraint_type !== "c" || !row.validated)
        .map((row) => ({
          constraintName: row.constraint_name,
          constraintType: row.constraint_type,
          validated: row.validated
        }));
      const missingDefinitionFragments = [
        {
          constraintName: "enterprise_media_assets_identity_present_check",
          fragment: "btrim(storage_key)"
        },
        {
          constraintName: "enterprise_media_assets_byte_size_nonnegative_check",
          fragment: "byte_size >= 0"
        },
        {
          constraintName: "enterprise_media_assets_checksum_sha256_check",
          fragment: "checksum ~"
        },
        {
          constraintName: "enterprise_media_assets_metadata_object_check",
          fragment: "jsonb_typeof(metadata)"
        },
        {
          constraintName: "enterprise_media_assets_lifecycle_deleted_at_check",
          fragment: "deleted_at IS NOT NULL"
        }
      ].filter((requirement) => {
        const row = rowsByName.get(requirement.constraintName);

        return !row?.definition.includes(requirement.fragment);
      });

      if (
        missingConstraints.length ||
        unvalidatedConstraints.length ||
        missingDefinitionFragments.length
      ) {
        return failed("media-asset-integrity-postgres", {
          missingConstraints,
          missingDefinitionFragments,
          unvalidatedConstraints
        });
      }

      const tenant = await readVerificationTenant(client);

      if (!tenant) {
        return failed("media-asset-integrity-postgres", {
          reason: "No enterprise tenant was available after state import."
        });
      }

      const deletedAt = "2026-06-01T12:01:00.000Z";
      const baseInvalidAssetInput = {
        byteSize: 4096,
        checksum: "a".repeat(64),
        contentType: "image/png",
        deletedAt: null,
        metadata: {},
        status: "available" as const,
        storageKey: `ai/verification/${randomUUID()}.png`
      };
      const invalidCaseInputs: Omit<
        Parameters<typeof expectMediaAssetInvalidStateBlocked>[0],
        "client" | "tenantId"
      >[] = [
        {
          ...baseInvalidAssetInput,
          name: "blank_storage_key",
          storageKey: "   "
        },
        {
          ...baseInvalidAssetInput,
          contentType: "   ",
          name: "blank_content_type"
        },
        {
          ...baseInvalidAssetInput,
          byteSize: -1,
          name: "negative_byte_size"
        },
        {
          ...baseInvalidAssetInput,
          checksum: "sha256:not-canonical",
          name: "invalid_checksum"
        },
        {
          ...baseInvalidAssetInput,
          metadata: [],
          name: "metadata_not_object"
        },
        {
          ...baseInvalidAssetInput,
          name: "deleted_without_deleted_at",
          status: "deleted"
        },
        {
          ...baseInvalidAssetInput,
          deletedAt,
          name: "available_with_deleted_at"
        },
        {
          ...baseInvalidAssetInput,
          deletedAt,
          name: "quarantined_with_deleted_at",
          status: "quarantined"
        }
      ];
      const invalidCases: Awaited<
        ReturnType<typeof expectMediaAssetInvalidStateBlocked>
      >[] = [];

      for (const invalidCaseInput of invalidCaseInputs) {
        invalidCases.push(
          await expectMediaAssetInvalidStateBlocked({
            ...invalidCaseInput,
            client,
            tenantId: tenant.id
          })
        );
      }
      const unblockedInvalidCases = invalidCases.filter((invalidCase) => !invalidCase.blocked);

      if (unblockedInvalidCases.length) {
        return failed("media-asset-integrity-postgres", {
          invalidCases
        });
      }

      return passed("media-asset-integrity-postgres", {
        constraints: [...mediaAssetIntegrityConstraintNames],
        convalidated: true,
        invalidCasesBlocked: invalidCases.map((invalidCase) => invalidCase.name),
        rollbackOnly: true,
        table: "enterprise_media_assets",
        tenantExternalKey: tenant.external_key
      });
    } catch (error) {
      return failed("media-asset-integrity-postgres", {
        error: error instanceof Error ? error.message : String(error)
      });
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
    }
  });
}

async function expectAuditMutationBlocked(
  client: PoolClient,
  operationName: string,
  sql: string,
  values: unknown[]
): Promise<{ blocked: boolean; enforcement: "permission" | "trigger" | "none"; error?: string }> {
  const savepointName = `audit_${operationName}_blocked`;

  await client.query(`SAVEPOINT ${savepointName}`);

  try {
    await client.query(sql, values);
    await client.query(`ROLLBACK TO SAVEPOINT ${savepointName}`);
    await client.query(`RELEASE SAVEPOINT ${savepointName}`);
    return { blocked: false, enforcement: "none" };
  } catch (error) {
    await client.query(`ROLLBACK TO SAVEPOINT ${savepointName}`).catch(() => undefined);
    await client.query(`RELEASE SAVEPOINT ${savepointName}`).catch(() => undefined);
    const postgresErrorCode =
      typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: string }).code
        : undefined;
    const errorMessage = error instanceof Error ? error.message : String(error);

    if (postgresErrorCode === "42501" && /enterprise_audit_log/.test(errorMessage)) {
      return { blocked: true, enforcement: "permission", error: errorMessage };
    }

    if (/enterprise_audit_log is append-only/.test(errorMessage)) {
      return { blocked: true, enforcement: "trigger", error: errorMessage };
    }

    return { blocked: false, enforcement: "none", error: errorMessage };
  }
}

async function checkAuditLogAppendOnlyPostgres(): Promise<ReadinessCheck> {
  return withPostgresClient(async (client) => {
    await client.query("BEGIN");

    try {
      const tenant = await readVerificationTenant(client);

      if (!tenant) {
        return failed("audit-log-append-only-postgres", {
          reason: "No enterprise tenant was available after state import."
        });
      }

      const auditId = randomUuid();
      const now = new Date().toISOString();
      const hash = canonicalAuditHash();
      const policyResult = await client.query<{
        policy_name: string;
        using_expression: string | null;
        with_check_expression: string | null;
      }>(
        `
          SELECT
            pol.polname AS policy_name,
            pg_get_expr(pol.polqual, pol.polrelid) AS using_expression,
            pg_get_expr(pol.polwithcheck, pol.polrelid) AS with_check_expression
          FROM pg_policy pol
          JOIN pg_class rel ON rel.oid = pol.polrelid
          JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
          WHERE nsp.nspname = 'public'
            AND rel.relname = 'enterprise_audit_log'
            AND pol.polname = 'enterprise_audit_log_tenant_isolation'
        `
      );
      const auditPolicy = policyResult.rows[0];
      const auditPolicyExpressions = [
        auditPolicy?.using_expression ?? "",
        auditPolicy?.with_check_expression ?? ""
      ];
      const tenantOnlyPolicy =
        auditPolicyExpressions.every((expression) =>
          expression.includes("tenant_id = digentra_current_tenant_id()")
        ) &&
        auditPolicyExpressions.every((expression) => !expression.includes("tenant_id IS NULL"));

      if (!auditPolicy || !tenantOnlyPolicy) {
        return failed("audit-log-append-only-postgres", {
          policyName: auditPolicy?.policy_name,
          reason: "enterprise_audit_log_tenant_isolation must be tenant-only and must not expose tenant_id IS NULL rows.",
          usingExpression: auditPolicy?.using_expression,
          withCheckExpression: auditPolicy?.with_check_expression
        });
      }

      await client.query(
        `
          INSERT INTO enterprise_audit_log (
            id, tenant_id, external_key, actor_user_id, request_id, action, entity_type,
            entity_id, ip_address, user_agent, metadata, previous_hash, hash,
            created_at
          )
          VALUES (
            $1::UUID, $2::UUID, $3, NULL, $4,
            'database.audit.append_only.verifier', 'enterprise_audit_log', $8,
            NULL, 'digentra-db-verifier', $5::JSONB, 'GENESIS', $6,
            $7::TIMESTAMPTZ
          )
        `,
        [
          auditId,
          tenant.id,
          `audit_append_only_${auditId}`,
          `request_${auditId}`,
          JSON.stringify({
            purpose: "rollback-only audit append-only verification",
            tenantExternalKey: tenant.external_key
          }),
          hash,
          now,
          auditId
        ]
      );

      const privilegeResult = await client.query<{
        can_delete: boolean;
        can_update: boolean;
      }>(
        `
          SELECT
            has_table_privilege(current_user, 'public.enterprise_audit_log', 'UPDATE')
              AS can_update,
            has_table_privilege(current_user, 'public.enterprise_audit_log', 'DELETE')
              AS can_delete
        `
      );
      const auditPrivileges = privilegeResult.rows[0];
      let noOpUpdateAllowed = false;

      if (auditPrivileges?.can_update) {
        await client.query(
          `
            UPDATE enterprise_audit_log
            SET metadata = metadata
            WHERE id = $1
          `,
          [auditId]
        );
        noOpUpdateAllowed = true;
      }

      const updateBlocked = await expectAuditMutationBlocked(
        client,
        "update",
        `
          UPDATE enterprise_audit_log
          SET metadata = metadata || '{"tampered": true}'::JSONB
          WHERE id = $1
        `,
        [auditId]
      );
      const deleteBlocked = await expectAuditMutationBlocked(
        client,
        "delete",
        `
          DELETE FROM enterprise_audit_log
          WHERE id = $1
        `,
        [auditId]
      );

      if (!updateBlocked.blocked || !deleteBlocked.blocked) {
        return failed("audit-log-append-only-postgres", {
          deleteBlocked,
          updateBlocked
        });
      }

      return passed("audit-log-append-only-postgres", {
        deleteBlocked,
        noOpUpdateAllowed,
        rollbackOnly: true,
        structuredExternalKey: true,
        tenantOnlyRlsPolicy: true,
        tenantExternalKey: tenant.external_key,
        trigger: "enterprise_audit_log_append_only",
        runtimePrivileges: {
          canDelete: Boolean(auditPrivileges?.can_delete),
          canUpdate: Boolean(auditPrivileges?.can_update)
        },
        updateBlocked
      });
    } catch (error) {
      return failed("audit-log-append-only-postgres", {
        error: error instanceof Error ? error.message : String(error)
      });
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
    }
  });
}

interface CriticalTenantQueryPerformanceTenant {
  externalKey: string;
  id: string;
}

interface ExplainAnalyzeRow {
  "QUERY PLAN": unknown;
}

async function readCriticalTenantQueryPerformanceTenant(
  client: PoolClient
): Promise<CriticalTenantQueryPerformanceTenant | undefined> {
  const tenant = await readVerificationTenant(client);

  return tenant
    ? { externalKey: tenant.external_key, id: tenant.id }
    : undefined;
}

async function prepareCriticalTenantQueryPerformanceFixtures(
  client: PoolClient,
  tenant: CriticalTenantQueryPerformanceTenant,
  suffix: string
): Promise<void> {
  const resourceId = randomUuid();

  await client.query(
    `
	      INSERT INTO enterprise_resources (
	        id, tenant_id, external_key, title, resource_type, subject, grade_level,
	        status, input, content, governance, created_at, updated_at, deleted_at
	      )
	      VALUES (
	        $1, $2, $3, 'Performance fixture resource', 'quiz', 'science',
	        'Grade 6', 'ready',
	        '{"resourceType":"quiz","subject":"science"}'::JSONB,
	        jsonb_build_object(
	          'id', $3::TEXT,
	          'source', 'runtime:generation',
	          'createdAt', now()::TEXT
	        ),
	        '{}'::JSONB, now(), now(), NULL
	      )
    `,
    [resourceId, tenant.id, `perf_resource_anchor_${suffix}`]
  );
  await client.query(
    `
      INSERT INTO enterprise_assignments (
        id, tenant_id, resource_id, external_key, title, status, delivery_status,
        due_at, settings, created_at, updated_at, deleted_at
      )
      SELECT
        gen_random_uuid(),
        $1::UUID,
        $2::UUID,
        'perf_assignment_' || $3::TEXT || '_' || series::TEXT,
        'Performance assignment ' || series::TEXT,
	        'assigned',
	        'ready',
	        now() + (series || ' minutes')::INTERVAL,
	        jsonb_build_object(
	          'classroomId', 'performance_classroom',
	          'deliveryReadiness', jsonb_build_object(
	            'blockers', jsonb_build_array(),
	            'status', 'ready',
	            'warnings', jsonb_build_array()
	          ),
	          'studentCompletionRate', 0,
	          'studentVisible', false
	        ),
	        now() - (series || ' minutes')::INTERVAL,
	        now(),
        CASE WHEN series % 25 = 0 THEN now() ELSE NULL END
      FROM generate_series(1, 1600) AS series
    `,
    [tenant.id, resourceId, suffix]
  );
  await client.query(
    `
      INSERT INTO enterprise_resources (
        id, tenant_id, external_key, title, resource_type, subject, grade_level,
        status, input, content, governance, created_at, updated_at, deleted_at
      )
      SELECT
        gen_random_uuid(),
        $1::UUID,
	        'perf_generated_resource_' || $2::TEXT || '_' || series::TEXT,
	        'Performance generated resource ' || series::TEXT,
	        'quiz',
	        'science',
	        'Grade 6',
	        'ready',
	        '{"resourceType":"quiz","subject":"science"}'::JSONB,
	        jsonb_build_object(
	          'id', 'perf_generated_resource_' || $2::TEXT || '_' || series::TEXT,
	          'source', CASE WHEN series % 2 = 0 THEN 'runtime:generation' ELSE 'import' END,
	          'createdAt', (now() - (series || ' minutes')::INTERVAL)::TEXT
	        ),
	        '{}'::JSONB,
        now() - (series || ' minutes')::INTERVAL,
        now(),
        CASE WHEN series % 40 = 0 THEN now() ELSE NULL END
      FROM generate_series(1, 1600) AS series
    `,
    [tenant.id, suffix]
  );

  const operationalRecordFixtures = Array.from({ length: 1800 }, (_, index) => {
    const series = index + 1;
    const externalKey = `perf_data_governance_record_${suffix}_${series}`;
    const payload = {
      createdAt: new Date().toISOString(),
      id: externalKey,
      status: "completed",
      tenantId: tenant.externalKey
    };

    return {
      external_key: externalKey,
      payload,
      payload_sha256: operationalRecordPayloadDigest(payload),
      record_type:
        series % 3 === 0
          ? "data_export"
          : series % 3 === 1
            ? "data_retention_run"
            : "data_subject_request",
      series
    };
  });

  await client.query(
    `
      WITH fixture_rows AS (
        SELECT *
        FROM jsonb_to_recordset($1::JSONB) AS fixture(
          series INTEGER,
          external_key TEXT,
          record_type TEXT,
          payload JSONB,
          payload_sha256 TEXT
        )
      )
      INSERT INTO enterprise_operational_records (
        id, tenant_id, external_key, record_type, status, title, order_index,
        completed_at, occurred_at, payload, payload_sha256,
        payload_integrity_version, created_at, updated_at, deleted_at
      )
      SELECT
        gen_random_uuid(),
        $2::UUID,
        fixture.external_key,
        fixture.record_type,
        'completed',
        'Performance data governance record ' || series::TEXT,
        series,
        now() - (series || ' minutes')::INTERVAL,
        now() - (series || ' minutes')::INTERVAL,
        fixture.payload,
        fixture.payload_sha256,
        $3,
        now() - (series || ' minutes')::INTERVAL,
        now(),
        CASE WHEN series % 50 = 0 THEN now() ELSE NULL END
      FROM fixture_rows AS fixture
    `,
    [JSON.stringify(operationalRecordFixtures), tenant.id, operationalRecordPayloadIntegrityVersion]
  );

  await client.query("ANALYZE enterprise_assignments");
  await client.query("ANALYZE enterprise_resources");
  await client.query("ANALYZE enterprise_operational_records");
}

async function explainAnalyze(
  client: PoolClient,
  sql: string,
  values: unknown[]
): Promise<unknown> {
  const result = await client.query<ExplainAnalyzeRow>(
    `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${sql}`,
    values
  );

  return result.rows[0]?.["QUERY PLAN"];
}

async function readCriticalTenantQueryPlans(
  client: PoolClient,
  tenantId: string
): Promise<
  {
    budget: (typeof CRITICAL_TENANT_QUERY_PLAN_BUDGETS)[number];
    explain: unknown;
  }[]
> {
  const budgetsByName = new Map<CriticalTenantQueryName, (typeof CRITICAL_TENANT_QUERY_PLAN_BUDGETS)[number]>(
    CRITICAL_TENANT_QUERY_PLAN_BUDGETS.map((budget) => [budget.name, budget])
  );
  const assignmentDueList = await explainAnalyze(
    client,
    `
      SELECT id, external_key, title, status, delivery_status, due_at, created_at
      FROM enterprise_assignments
      WHERE tenant_id = $1 AND deleted_at IS NULL
      ORDER BY due_at ASC NULLS LAST, created_at DESC
      LIMIT 50
    `,
    [tenantId]
  );
  const generatedResourceHistory = await explainAnalyze(
    client,
    `
      SELECT id, external_key, title, resource_type, subject, grade_level, created_at
      FROM enterprise_resources
      WHERE tenant_id = $1
        AND deleted_at IS NULL
        AND content->>'source' = 'runtime:generation'
      ORDER BY content->>'source', created_at DESC, title
      LIMIT 50
    `,
    [tenantId]
  );
  const dataGovernanceOperationalRecords = await explainAnalyze(
    client,
    `
      SELECT external_key, record_type, status, completed_at, occurred_at
      FROM enterprise_operational_records
      WHERE tenant_id = $1
        AND deleted_at IS NULL
        AND record_type = $2::TEXT
      ORDER BY record_type, order_index, occurred_at DESC NULLS LAST, updated_at DESC
      LIMIT 300
    `,
    [tenantId, "data_subject_request"]
  );

  return [
    {
      budget: requiredBudget(budgetsByName, "assignment-due-list"),
      explain: assignmentDueList
    },
    {
      budget: requiredBudget(budgetsByName, "generated-resource-history"),
      explain: generatedResourceHistory
    },
    {
      budget: requiredBudget(budgetsByName, "data-governance-operational-records"),
      explain: dataGovernanceOperationalRecords
    }
  ];
}

function requiredBudget(
  budgetsByName: Map<CriticalTenantQueryName, (typeof CRITICAL_TENANT_QUERY_PLAN_BUDGETS)[number]>,
  name: CriticalTenantQueryName
): (typeof CRITICAL_TENANT_QUERY_PLAN_BUDGETS)[number] {
  const budget = budgetsByName.get(name);

  if (!budget) {
    throw new Error(`Critical tenant query budget ${name} was not registered.`);
  }

  return budget;
}

async function checkCriticalTenantQueryPerformancePostgres(): Promise<ReadinessCheck> {
  return withPostgresClient(async (client) => {
    await client.query("BEGIN");

    try {
      const tenant = await readCriticalTenantQueryPerformanceTenant(client);

      if (!tenant) {
        return failed("critical-tenant-query-performance-postgres", {
          reason: "No enterprise tenant was available after state import."
        });
      }

      await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant.id]);
      await client.query("SET LOCAL statement_timeout = '5s'");
      await client.query("SET LOCAL enable_seqscan = off");
      await client.query("SET LOCAL enable_bitmapscan = off");
      await client.query("SET LOCAL enable_sort = off");
      await client.query("SET LOCAL enable_incremental_sort = off");

      const suffix = `${Date.now()}_${randomUUID().slice(0, 8)}`;
      await prepareCriticalTenantQueryPerformanceFixtures(client, tenant, suffix);

      const plans = await readCriticalTenantQueryPlans(client, tenant.id);
      const evaluation = evaluateCriticalTenantQueryPlans(plans);

      if (evaluation.failures.length) {
        return failed("critical-tenant-query-performance-postgres", {
          ...evaluation,
          plannerSettings: {
            enableBitmapScan: false,
            enableIncrementalSort: false,
            enableSeqScan: false,
            enableSort: false,
            statementTimeout: "5s"
          },
          tenantExternalKey: tenant.externalKey
        });
      }

      return passed("critical-tenant-query-performance-postgres", {
        budgets: plans.map(({ budget }) => ({
          expectedIndexNames: budget.expectedIndexNames,
          maxActualTotalMs: budget.maxActualTotalMs,
          name: budget.name
        })),
        checkedQueries: evaluation.checkedQueries,
        fixtureRows: {
          assignments: 1600,
          dataGovernanceOperationalRecords: 1800,
          generatedResources: 1600
        },
        plannerSettings: {
          enableBitmapScan: false,
          enableIncrementalSort: false,
          enableSeqScan: false,
          enableSort: false,
          statementTimeout: "5s"
        },
        rollbackOnly: true,
        tenantExternalKey: tenant.externalKey
      });
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
    }
  });
}

async function checkTenantRelationshipForeignKeyIndexCoveragePostgres(): Promise<ReadinessCheck> {
  return withMigrationPostgresClient(async (client) => {
    const result = await client.query<ForeignKeyIndexCoverageRow>(
      foreignKeyIndexCoverageCatalogSql(),
      [
        ENTERPRISE_TENANT_RELATIONSHIP_FOREIGN_KEY_INDEX_CONTRACTS.map(
          (contract) => contract.constraintName
        )
      ]
    );
    const evaluation = evaluateForeignKeyIndexCoverage({ rows: result.rows });

    if (evaluation.failures.length) {
      return failed("tenant-relationship-fk-index-coverage-postgres", {
        ...evaluation,
        rows: result.rows
      });
    }

    return passed("tenant-relationship-fk-index-coverage-postgres", {
      checkedConstraints: evaluation.checkedConstraints,
      coveringIndexCount: result.rows.reduce(
        (count, row) => count + row.coveringIndexNames.length,
        0
      ),
      indexes: result.rows.flatMap((row) => row.coveringIndexNames).sort(),
      rollbackOnly: false
    });
  });
}

async function checkDatabaseObservabilitySnapshot(
  expectedMigrationCount: number,
  tenantScopedTables: string[]
): Promise<ReadinessCheck> {
  return withPostgresClient(async (client) => {
    const snapshot = await buildDatabaseObservabilitySnapshot(client, tenantScopedTables);
    const evaluation = evaluateDatabaseObservabilitySnapshot(snapshot, {
      expectedMigrationCount,
      tenantScopedTables
    });

    if (evaluation.failures.length) {
      return failed("database-observability-snapshot", {
        ...evaluation,
        snapshot
      });
    }

    return passed("database-observability-snapshot", {
      activity: snapshot.activity,
      appliedMigrations: snapshot.migrationHistory.appliedCount,
      indexHealth: snapshot.indexHealth,
      latestMigrationAppliedAt: snapshot.migrationHistory.latestAppliedAt,
      rlsPolicyHealth: snapshot.rlsPolicyHealth,
      runtimeSettings: snapshot.runtimeSettings,
      tableStatsCount: snapshot.tableStats.length,
      tenantScopedTables: tenantScopedTables.length
    });
  });
}

async function buildLiveDatabaseReadiness(
  options: VerifyOptions,
  tenantScopedTables: string[],
  expectedMigrationCount: number
): Promise<LiveDatabaseReadiness> {
  const checks: ReadinessCheck[] = [];

  if (!process.env.DATABASE_URL?.trim()) {
    checks.push(
      options.requireLive
        ? failed("live-database", {
            reason: "DATABASE_URL is required for live database readiness."
          })
        : skipped("live-database", {
            reason: "DATABASE_URL is not configured; static migration checks still ran."
          })
    );

    return { checks };
  }

  return withPostgresClient(async (client) => {
    const identity = await readLiveDatabaseIdentity(client);

    checks.push(
      passed("live-database", {
        database: identity.database_name,
        user: identity.user_name,
        version: identity.version
      })
    );
    await runLiveReadinessCheck(checks, "live-migration-status", () =>
      checkLiveMigrationStatus(options.applyMigrations)
    );
    await runLiveReadinessCheck(
      checks,
      "production-role-bootstrap-reconciliation",
      checkProductionRoleBootstrapReconciliation
    );
    await runLiveReadinessCheck(checks, "live-rls-catalog", () =>
      checkLiveRlsCoverage(tenantScopedTables)
    );
    await runLiveReadinessCheck(checks, "live-database-role-contract", () =>
      checkLiveDatabaseRoleContract(tenantScopedTables)
    );
    await runLiveReadinessCheck(
      checks,
      "live-production-grant-drift",
      checkLiveProductionGrantDrift
    );
    await runLiveReadinessCheck(
      checks,
      "disposable-production-role-drill",
      checkDisposableProductionRoleDrill
    );
    await runLiveReadinessCheck(
      checks,
      "tenant-isolation-runtime",
      checkRuntimeTenantIsolation
    );
    await runLiveReadinessCheck(checks, "database-observability-snapshot", () =>
      checkDatabaseObservabilitySnapshot(expectedMigrationCount, tenantScopedTables)
    );

    if (options.includeRestoreDrill) {
      await runLiveReadinessCheck(checks, "schema-restore-drill", runSchemaRestoreDrill);
      await runLiveReadinessCheck(
        checks,
        "live-production-grant-drift-after-restore",
        checkLiveProductionGrantDrift
      );
    }

    if (options.includeImportIdempotency) {
      await runLiveReadinessCheck(checks, "import-idempotency", checkImportIdempotency);
      await runLiveReadinessCheck(
        checks,
        "audit-log-append-only-postgres",
        checkAuditLogAppendOnlyPostgres
      );
      await runLiveReadinessCheck(
        checks,
        "core-foundation-integrity-postgres",
        checkCoreFoundationIntegrityPostgres
      );
      await runLiveReadinessCheck(
        checks,
        "tenant-relationship-integrity-postgres",
        checkTenantRelationshipIntegrityPostgres
      );
      await runLiveReadinessCheck(
        checks,
        "tenant-relationship-fk-index-coverage-postgres",
        checkTenantRelationshipForeignKeyIndexCoveragePostgres
      );
      await runLiveReadinessCheck(
        checks,
        "data-governance-lifecycle-postgres",
        checkLiveDataGovernanceLifecyclePostgres
      );
      await runLiveReadinessCheck(
        checks,
        "operational-record-payload-digest-postgres",
        checkOperationalRecordPayloadDigestPostgres
      );
      await runLiveReadinessCheck(
        checks,
        "operational-record-payload-digest-coverage-postgres",
        checkOperationalRecordPayloadDigestCoveragePostgres
      );
      await runLiveReadinessCheck(
        checks,
        "operational-record-payload-not-null-postgres",
        checkOperationalRecordPayloadNotNullPostgres
      );
      await runLiveReadinessCheck(
        checks,
        "operational-record-payload-constraints-postgres",
        checkOperationalRecordPayloadConstraintsPostgres
      );
      await runLiveReadinessCheck(
        checks,
        "operational-record-lifecycle-integrity-postgres",
        checkOperationalRecordLifecycleIntegrityPostgres
      );
      await runLiveReadinessCheck(
        checks,
        "api-idempotency-request-hash-postgres",
        checkApiIdempotencyRequestHashPostgres
      );
      await runLiveReadinessCheck(
        checks,
        "outbox-dispatch-state-postgres",
        checkOutboxDispatchStatePostgres
      );
      await runLiveReadinessCheck(
        checks,
        "outbox-smoke-tenant-hygiene-postgres",
        checkOutboxSmokeTenantHygienePostgres
      );
      await runLiveReadinessCheck(
        checks,
        "webhook-event-integrity-postgres",
        checkWebhookEventIntegrityPostgres
      );
      await runLiveReadinessCheck(
        checks,
        "policy-decision-integrity-postgres",
        checkPolicyDecisionIntegrityPostgres
      );
      await runLiveReadinessCheck(
        checks,
        "integration-integrity-postgres",
        checkIntegrationIntegrityPostgres
      );
      await runLiveReadinessCheck(
        checks,
        "identity-access-lifecycle-integrity-postgres",
        checkIdentityAccessLifecycleIntegrityPostgres
      );
      await runLiveReadinessCheck(
        checks,
        "legacy-invitation-credential-cutover-postgres",
        checkLegacyInvitationCredentialCutoverPostgres
      );
      await runLiveReadinessCheck(
        checks,
        "identity-auth-deprovision-race-postgres",
        checkIdentityAuthDeprovisionRacePostgres
      );
      await runLiveReadinessCheck(
        checks,
        "roster-classroom-lifecycle-integrity-postgres",
        checkRosterClassroomLifecycleIntegrityPostgres
      );
      await runLiveReadinessCheck(
        checks,
        "learning-delivery-lifecycle-integrity-postgres",
        checkLearningDeliveryLifecycleIntegrityPostgres
      );
      await runLiveReadinessCheck(
        checks,
        "session-lifecycle-integrity-postgres",
        checkSessionLifecycleIntegrityPostgres
      );
      await runLiveReadinessCheck(
        checks,
        "ai-model-config-integrity-postgres",
        checkAiModelConfigIntegrityPostgres
      );
      await runLiveReadinessCheck(
        checks,
        "ai-provider-credential-integrity-postgres",
        checkAiProviderCredentialIntegrityPostgres
      );
      await runLiveReadinessCheck(
        checks,
        "ai-budget-ledger-integrity-postgres",
        checkAiBudgetLedgerIntegrityPostgres
      );
      await runLiveReadinessCheck(
        checks,
        "ai-generation-job-integrity-postgres",
        checkAiGenerationJobIntegrityPostgres
      );
      await runLiveReadinessCheck(
        checks,
        "media-asset-integrity-postgres",
        checkMediaAssetIntegrityPostgres
      );
      await runLiveReadinessCheck(
        checks,
        "critical-tenant-query-performance-postgres",
        checkCriticalTenantQueryPerformancePostgres
      );
      await runLiveReadinessCheck(
        checks,
        "runtime-generated-resource-mirror",
        checkRuntimeGeneratedResourceMirror
      );
    }

    return {
      checks,
      database: identity.database_name,
      user: identity.user_name
    };
  });
}

function parseOptions(): VerifyOptions {
  const args = new Set(process.argv.slice(2));

  return {
    applyMigrations: args.has("--apply-migrations"),
    includeImportIdempotency: args.has("--include-import-idempotency"),
    includeRestoreDrill: args.has("--include-restore-drill"),
    requireLive: args.has("--require-live")
  };
}

function readinessOk(checks: ReadinessCheck[]): boolean {
  return checks.every((check) => check.status === "passed" || !check.required);
}

async function writeReport(report: unknown): Promise<void> {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });
  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
}

async function main(): Promise<void> {
  const options = parseOptions();
  const staticReadiness = await buildStaticDatabaseReadiness();
  const liveReadiness = await buildLiveDatabaseReadiness(
    options,
    staticReadiness.tenantScopedTables,
    staticReadiness.migrationCount
  );
  const checks = [...staticReadiness.checks, ...liveReadiness.checks];
  const report = {
    generatedAt: new Date().toISOString(),
    ok: readinessOk(checks),
    options,
    releaseProvenance: buildReleaseProvenance({
      rootDir,
      tool: "server/db/verifyEnterpriseDatabase.ts"
    }),
    reportPath,
    summary: {
      failed: checks.filter((check) => check.status === "failed").length,
      passed: checks.filter((check) => check.status === "passed").length,
      skipped: checks.filter((check) => check.status === "skipped").length,
      total: checks.length
    },
    static: {
      migrationCount: staticReadiness.migrationCount,
      tenantScopedTables: staticReadiness.tenantScopedTables.length
    },
    live: {
      database: liveReadiness.database,
      user: liveReadiness.user
    },
    checks
  };

  await writeReport(report);
  console.log(JSON.stringify(report, null, 2));

  if (!report.ok) {
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main()
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    })
    .finally(async () => {
      await closePostgresPool();
    });
}
