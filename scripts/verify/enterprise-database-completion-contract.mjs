import fs from "node:fs/promises";
import path from "node:path";
import { buildReleaseProvenance } from "../lib/releaseProvenance.mjs";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-database-completion-report.json");

const requiredFiles = [
  "server/db/config.ts",
  "server/db/migrate.ts",
  "server/db/migrations/001_enterprise_foundation.sql",
  "server/db/migrations/005_operational_records.sql",
  "server/db/migrations/007_ai_provider_governance.sql",
  "server/db/migrations/013_ai_provider_credential_rotation.sql",
  "server/db/migrations/014_enterprise_api_idempotency_keys.sql",
  "server/db/migrations/015_api_idempotency_retention.sql",
  "server/db/migrations/016_api_idempotency_retention_index.sql",
  "server/db/migrations/017_ai_operations_evidence_record_types.sql",
  "server/db/migrations/018_ai_operations_evidence_index.sql",
  "server/db/migrations/019_session_policy_exception_record_type.sql",
  "server/db/migrations/020_session_policy_exception_index.sql",
  "server/db/migrations/021_force_tenant_rls.sql",
  "server/db/migrations/022_operational_record_payload_digest.sql",
  "server/db/migrations/023_operational_record_payload_digest_index.sql",
  "server/db/migrations/024_audit_log_append_only.sql",
  "server/db/migrations/025_validate_operational_record_payload_digest.sql",
  "server/db/migrations/026_enforce_operational_record_payload_digest_not_null.sql",
  "server/db/migrations/027_validate_api_idempotency_request_hash.sql",
  "server/db/migrations/028_validate_outbox_dispatch_state_machine.sql",
  "server/db/migrations/029_validate_ai_provider_credential_integrity.sql",
  "server/db/migrations/030_harden_ai_provider_credential_hash_integrity.sql",
  "server/db/migrations/031_validate_ai_budget_ledger_integrity.sql",
  "server/db/migrations/032_validate_ai_generation_job_integrity.sql",
  "server/db/migrations/033_backfill_media_asset_checksum_integrity.sql",
  "server/db/migrations/034_validate_media_asset_integrity.sql",
  "server/db/migrations/035_validate_webhook_event_integrity.sql",
  "server/db/migrations/036_validate_policy_decision_integrity.sql",
  "server/db/migrations/037_validate_integration_integrity.sql",
  "server/db/migrations/038_validate_ai_model_config_integrity.sql",
  "server/db/migrations/039_validate_session_lifecycle_integrity.sql",
  "server/db/migrations/040_validate_identity_access_lifecycle_integrity.sql",
  "server/db/migrations/041_validate_roster_classroom_lifecycle_integrity.sql",
  "server/db/migrations/042_validate_learning_delivery_lifecycle_integrity.sql",
  "server/db/migrations/043_validate_core_foundation_integrity.sql",
  "server/db/migrations/044_tenant_relationship_org_unit_reference_index.sql",
  "server/db/migrations/045_tenant_relationship_user_reference_index.sql",
  "server/db/migrations/046_tenant_relationship_resource_template_reference_index.sql",
  "server/db/migrations/047_tenant_relationship_resource_reference_index.sql",
  "server/db/migrations/048_tenant_relationship_assignment_reference_index.sql",
  "server/db/migrations/049_tenant_relationship_ai_generation_job_reference_index.sql",
  "server/db/migrations/050_tenant_relationship_ai_provider_credential_reference_index.sql",
  "server/db/migrations/051_enforce_tenant_relationship_integrity.sql",
  "server/db/migrations/052_validate_operational_record_lifecycle_integrity.sql",
  "server/db/migrations/053_prune_outbox_smoke_tenants.sql",
  "server/db/migrations/054_force_prune_outbox_smoke_tenants.sql",
  "server/db/production-role-bootstrap.sql",
  "server/db/pool.ts",
  "server/db/pool.test.ts",
  "server/db/databaseReadiness.ts",
  "server/db/databaseReadiness.test.ts",
  "server/enterprise/enterpriseStatePersistence.ts",
  "server/enterprise/enterpriseStatePersistence.test.ts",
  "server/api/readinessResponse.ts",
  "server/api/readinessResponse.test.ts",
  "server/db/verifyEnterpriseDatabase.ts",
  "server/db/verifyEnterpriseDatabase.test.ts",
  "server/db/databasePromotionEvidence.test.ts",
  "server/db/logicalBackupSafety.test.ts",
  "server/db/logicalRestoreDrillSafety.test.ts",
  "server/enterprise/enterpriseRuntimeBackend.ts",
  "server/enterprise/enterpriseRuntimeBackend.test.ts",
  "server/enterprise/enterprisePostgresReadModels.ts",
  "server/enterprise/enterprisePostgresReadModels.test.ts",
  "server/db/enterpriseEvidenceTenant.test.ts",
  "server/enterprise/enterpriseStateStore.ts",
  "server/enterprise/enterpriseStateStore.test.ts",
  "scripts/db/create-logical-backup.mjs",
  "scripts/db/run-logical-restore-drill.mjs",
  "scripts/db/archiveDatabaseOperationsEvidence.ts",
  "scripts/db/archiveAiOperationsEvidence.ts",
  "scripts/db/enterpriseEvidenceTenant.ts",
  "scripts/db/backfillOperationalRecordPayloadDigests.ts",
  "scripts/db/pruneApiIdempotencyKeys.ts",
  "scripts/verify/enterprise-database-promotion-evidence-contract.mjs",
  ".github/workflows/enterprise-readiness.yml",
  "docs/enterprise-postgres-foundation.md",
  "docs/enterprise-deployment.md",
  "docs/enterprise-security-baseline.md"
];

const sourceContracts = [
  {
    file: "package.json",
    title: "Database release commands are wired into the enterprise package scripts",
    checks: [
      {
        name: "database-command-surface",
        tokens: [
          "\"db:migrate\": \"tsx server/db/migrate.ts up\"",
          "\"db:migrate:status\": \"tsx server/db/migrate.ts status\"",
          "\"db:verify\": \"tsx server/db/verifyEnterpriseDatabase.ts\"",
          "\"db:verify:live\": \"tsx server/db/verifyEnterpriseDatabase.ts --require-live --apply-migrations --include-restore-drill --include-import-idempotency\"",
          "\"db:backup:encrypted\": \"node scripts/db/create-logical-backup.mjs --require-encryption\"",
          "\"db:restore-drill\": \"node scripts/db/run-logical-restore-drill.mjs --create-backup\"",
          "\"db:archive-ops-evidence\": \"tsx scripts/db/archiveDatabaseOperationsEvidence.ts\"",
          "\"db:archive-ai-ops-evidence\": \"tsx scripts/db/archiveAiOperationsEvidence.ts\"",
          "\"db:backfill-operational-record-payload-digests\": \"tsx scripts/db/backfillOperationalRecordPayloadDigests.ts\"",
          "\"db:prune-idempotency\": \"tsx scripts/db/pruneApiIdempotencyKeys.ts\""
        ]
      },
      {
        name: "database-completion-gate-command",
        tokens: [
          "\"verify:enterprise-database-completion\": \"node scripts/verify/enterprise-database-completion-contract.mjs\"",
          "\"verify:enterprise-database-promotion-evidence\": \"node scripts/verify/enterprise-database-promotion-evidence-contract.mjs\"",
          "\"verify:enterprise-db\": \"npm run db:verify && npm run verify:enterprise-database-completion\"",
          "\"verify:enterprise:postgres\": \"ENTERPRISE_STATE_BACKEND=file npm run test:unit && ENTERPRISE_STATE_BACKEND=postgres node scripts/verify/enterprise-production-readiness.mjs --include-postgres\""
        ]
      }
    ]
  },
  {
    file: "scripts/verify/enterprise-database-promotion-evidence-contract.mjs",
    title: "Database promotion evidence gate path-scopes and digest-pins generated evidence",
    checks: [
      {
        name: "database-promotion-evidence-path-and-digest-guard",
        tokens: [
          "resolvePromotionEvidencePath",
          "Promotion evidence path must stay under work/.",
          "Promotion evidence path must be a JSON artifact.",
          "fileSha256",
          "generated-evidence-artifact-digests-valid",
          "buildPromotionEvidenceFreshness",
          "generated-evidence-artifact-freshness-valid",
          "buildPromotionEvidenceProvenance",
          "generated-evidence-artifact-provenance-valid",
          "buildPromotionEvidenceHistoryArtifact",
          "writePromotionEvidenceHistory",
          "generated-promotion-evidence-history-valid",
          "database-promotion-evidence-history",
          "flag: \"wx\"",
          "releaseProvenance",
          "currentProvenance",
          "currentStatus",
          "DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES",
          "evidenceArtifacts",
          "pathToFileURL"
        ]
      }
    ]
  },
  {
    file: "server/db/databasePromotionEvidence.test.ts",
    title: "Database promotion evidence path guard has unit coverage",
    checks: [
      {
        name: "database-promotion-evidence-path-guard-tests",
        tokens: [
          "accepts JSON evidence artifacts under the workspace work directory",
          "rejects promotion evidence paths outside work",
          "rejects non-local or non-JSON promotion evidence paths",
          "marks promotion evidence artifacts stale when they exceed the max age",
          "uses DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES for promotion freshness",
          "requires every promotion artifact to carry matching release provenance",
          "rejects promotion evidence artifacts from a different git head",
          "rejects promotion evidence artifacts that do not match the current git head",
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
    file: "scripts/db/create-logical-backup.mjs",
    title: "Logical backup manifest redacts sensitive production evidence",
    checks: [
      {
        name: "logical-backup-manifest-redaction",
        tokens: [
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
          "manifestPath: logicalBackupEvidencePath(manifestPath)",
          "pathToFileURL"
        ]
      }
    ]
  },
  {
    file: "server/db/logicalBackupSafety.test.ts",
    title: "Logical backup manifest redaction has unit coverage",
    checks: [
      {
        name: "logical-backup-manifest-redaction-tests",
        tokens: [
          "forbids plaintext and external artifact paths in production backup mode",
          "keeps encrypted backup artifacts under managed backup directories outside production",
          "redacts backup URLs, credentials, and absolute paths before manifest persistence",
          "DATABASE_BACKUP_URL=[redacted]",
          "keeps backup evidence paths workspace-relative or external-basename only",
          "redacts logical backup database summaries before manifest persistence",
          "assertLogicalBackupArtifactSafety",
          "logicalBackupDatabaseSummary"
        ]
      }
    ]
  },
  {
    file: "server/db/databaseReadiness.ts",
    title: "Runtime database readiness fails closed on migration and tenant RLS drift",
    checks: [
      {
        name: "runtime-database-readiness-drift-coverage",
        tokens: [
          "buildRuntimeDatabaseReadinessEvidence",
          "evaluateRuntimeDatabaseReadinessEvidence",
          "enterprise_schema_migrations",
          "information_schema.columns",
          "pending-applied-migrations",
          "dirty-migration-history",
          "tenant-table-rls-disabled",
          "tenant-table-force-rls-missing",
          "tenant-table-policy-missing",
          "missingForceRlsTables",
          "statement-timeout-disabled",
          "lock-timeout-disabled",
          "idle-in-transaction-timeout-disabled"
        ]
      }
    ]
  },
  {
    file: "server/db/databaseReadiness.test.ts",
    title: "Runtime database readiness has fail-closed unit coverage",
    checks: [
      {
        name: "runtime-database-readiness-test-coverage",
        tokens: [
          "evaluateRuntimeDatabaseReadinessEvidence",
          "fails closed when runtime evidence shows migration drift",
          "missing-tenant-scoped-tables",
          "tenant-table-force-rls-missing",
          "tenant-table-policy-missing",
          "lock-timeout-disabled",
          "idle-in-transaction-timeout-disabled"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseStatePersistence.ts",
    title: "Enterprise state persistence keeps additive snapshot fields backward compatible",
    checks: [
      {
        name: "enterprise-state-additive-partition-defaults",
        tokens: [
          "BACKWARD_COMPATIBLE_SNAPSHOT_FIELD_DEFAULTS",
          "sessionPolicyExceptionApprovals",
          "assertSnapshotPartitionCoverage(snapshot)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseStatePersistence.test.ts",
    title: "Enterprise state persistence has backward compatibility coverage",
    checks: [
      {
        name: "enterprise-state-additive-partition-defaults-test",
        tokens: [
          "backfills additive snapshot partition fields for older partitioned manifests",
          "delete learning.sessionPolicyExceptionApprovals",
          "sessionPolicyExceptionApprovals"
        ]
      }
    ]
  },
  {
    file: "server/api/readinessResponse.ts",
    title: "Production readiness responses redact database internals",
    checks: [
      {
        name: "runtime-database-readiness-response-redaction",
        tokens: [
          "sanitizeReadinessCheckForResponse",
          "sanitizeReadinessChecksForResponse",
          "Database readiness details are redacted in production.",
          "forceRlsTableCount",
          "missingForceRlsTableCount",
          "missingPolicyTableCount",
          "missingRlsTableCount",
          "statementTimeoutConfigured"
        ]
      }
    ]
  },
  {
    file: "server/api/readinessResponse.test.ts",
    title: "Production readiness response redaction has unit coverage",
    checks: [
      {
        name: "runtime-database-readiness-redaction-test-coverage",
        tokens: [
          "redacts database internals from production readiness responses",
          "not.toContain(\"enterprise_assignments\")",
          "not.toContain(\"enterprise_audit_log\")",
          "not.toContain(\"digentra_classroom_prod\")",
          "Database readiness details are redacted in production."
        ]
      }
    ]
  },
  {
    file: "server/api/generate-resource.ts",
    title: "Runtime endpoints use sanitized readiness checks",
    checks: [
      {
        name: "runtime-endpoints-use-sanitized-database-readiness",
        tokens: [
          "sanitizeReadinessCheckForResponse(database, runtimeConfig.isProduction)",
          "sanitizeReadinessChecksForResponse(checks, runtimeConfig.isProduction)"
        ]
      }
    ]
  },
  {
    file: "scripts/db/archiveDatabaseOperationsEvidence.ts",
    title: "Database operations evidence archival redacts sensitive backup and restore details",
    checks: [
      {
        name: "database-operations-evidence-redaction",
        tokens: [
          "redactDatabaseOperationsEvidenceText",
          "postgresUrlPattern",
          "secretAssignmentPattern",
          "archiveEvidencePath",
          "Database operations evidence summarized without raw stdout, connection strings, credentials, or local absolute paths."
        ]
      }
    ]
  },
  {
    file: "server/db/databaseOperationsEvidenceArchive.test.ts",
    title: "Database operations evidence redaction has unit coverage",
    checks: [
      {
        name: "database-operations-evidence-redaction-test-coverage",
        tokens: [
          "redacts database operation paths, connection strings, and target names before archival",
          "DATABASE_URL=[redacted]",
          "not.toContain(\"/Users/operator\")",
          "not.toContain(\"digentra_restore_drill_prod_secret_12345678\")"
        ]
      }
    ]
  },
  {
    file: "scripts/db/enterpriseEvidenceTenant.ts",
    title: "Database operations tenant authority is server-side",
    checks: [
      {
        name: "database-operations-server-side-tenant-resolver",
        tokens: [
          "resolveEnterpriseEvidenceTenantExternalKey",
          "ENTERPRISE_EVIDENCE_TENANT_ID",
          "ENTERPRISE_RUNTIME_TENANT_ID",
          "EXPO_PUBLIC_ENTERPRISE_TENANT_ID cannot select database operations tenants",
          "tenantExternalKeyPattern",
          "allowDefaultTenant"
        ]
      }
    ]
  },
  {
    file: "scripts/db/archiveDatabaseOperationsEvidence.ts",
    title: "Database operations evidence archival uses server-side tenant authority",
    checks: [
      {
        name: "database-operations-evidence-server-tenant-authority",
        tokens: [
          "resolveEnterpriseEvidenceTenantExternalKey",
          "explicitTenantExternalKey",
          "parseDatabaseOperationsEvidenceArchiveArgs",
          "allowDefaultTenant: options.dryRun",
          "before archiving database operations evidence to PostgreSQL"
        ],
        forbiddenTokens: ["process.env.EXPO_PUBLIC_ENTERPRISE_TENANT_ID"]
      }
    ]
  },
  {
    file: "scripts/db/archiveAiOperationsEvidence.ts",
    title: "AI operations evidence archival uses server-side tenant authority",
    checks: [
      {
        name: "ai-operations-evidence-server-tenant-authority",
        tokens: [
          "resolveEnterpriseEvidenceTenantExternalKey",
          "explicitTenantExternalKey",
          "parseAiOperationsEvidenceArchiveArgs",
          "allowDefaultTenant: options.dryRun",
          "before archiving AI operations evidence to PostgreSQL"
        ],
        forbiddenTokens: ["process.env.EXPO_PUBLIC_ENTERPRISE_TENANT_ID"]
      }
    ]
  },
  {
    file: "scripts/db/pruneApiIdempotencyKeys.ts",
    title: "API idempotency pruning uses server-side tenant authority",
    checks: [
      {
        name: "api-idempotency-prune-server-tenant-authority",
        tokens: [
          "resolveEnterpriseEvidenceTenantExternalKey",
          "ENTERPRISE_EVIDENCE_TENANT_ID is also accepted",
          "explicitTenantExternalKey"
        ],
        forbiddenTokens: ["env.EXPO_PUBLIC_ENTERPRISE_TENANT_ID"]
      }
    ]
  },
  {
    file: "server/db/enterpriseEvidenceTenant.test.ts",
    title: "Database operations tenant authority has unit coverage",
    checks: [
      {
        name: "database-operations-tenant-authority-tests",
        tokens: [
          "uses only server-side tenant authorities for database operations",
          "does not trust public frontend tenant identifiers for database operations",
          "fails closed when production has only public frontend tenant authority",
          "requires an explicit server-side tenant when defaults are disabled"
        ]
      }
    ]
  },
  {
    file: "server/db/databaseOperationsEvidenceArchive.test.ts",
    title: "Database operations evidence write-mode tenant authority has unit coverage",
    checks: [
      {
        name: "database-operations-evidence-write-mode-tenant-authority-tests",
        tokens: [
          "requires explicit tenant authority before writing database operations evidence",
          "parseDatabaseOperationsEvidenceArchiveArgs",
          "before archiving database operations evidence to PostgreSQL"
        ]
      }
    ]
  },
  {
    file: "server/db/archiveAiOperationsEvidence.test.ts",
    title: "AI operations evidence write-mode tenant authority has unit coverage",
    checks: [
      {
        name: "ai-operations-evidence-write-mode-tenant-authority-tests",
        tokens: [
          "requires explicit tenant authority before writing AI operations evidence",
          "parseAiOperationsEvidenceArchiveArgs",
          "before archiving AI operations evidence to PostgreSQL"
        ]
      }
    ]
  },
  {
    file: "scripts/db/run-logical-restore-drill.mjs",
    title: "Logical restore drill forbids unsafe production plaintext restores",
    checks: [
      {
        name: "logical-restore-drill-production-safety",
        tokens: [
          "assertRestoreDrillSafety",
          "isProductionRestoreMode",
          "--allow-plaintext-backup is not allowed in production restore drill mode.",
          "Production restore drills must use an existing encrypted backup manifest.",
          "--keep-database is not allowed in production restore drill mode.",
          "pathToFileURL",
          "redactRestoreDrillText",
          "restoreDrillEvidencePath",
          "restoreDrillDatabaseSummary",
          "postgresUrlPattern",
          "secretAssignmentPattern",
          "absolutePathPattern",
          "digentra_restore_drill_[redacted]",
          ".map(redactRestoreDrillText)",
          "reportPath: restoreDrillEvidencePath(reportPath)"
        ]
      }
    ]
  },
  {
    file: "server/db/logicalRestoreDrillSafety.test.ts",
    title: "Logical restore drill production safety has unit coverage",
    checks: [
      {
        name: "logical-restore-drill-production-safety-tests",
        tokens: [
          "forbids plaintext, local backup creation, and retained databases in production",
          "parseRestoreDrillArgs",
          "assertRestoreDrillSafety",
          "--allow-plaintext-backup is not allowed in production restore drill mode.",
          "Production restore drills must use an existing encrypted backup manifest.",
          "--keep-database is not allowed in production restore drill mode.",
          "redacts restore drill URLs, credentials, and absolute paths before report persistence",
          "DATABASE_URL=[redacted]",
          "keeps restore drill evidence paths workspace-relative or external-basename only",
          "redacts restore drill database summaries before report persistence",
          "digentra_restore_drill_[redacted]"
        ]
      }
    ]
  },
  {
    file: "server/db/verifyEnterpriseDatabase.ts",
    title: "Database readiness proves static and live production controls",
    checks: [
      {
        name: "database-static-readiness-coverage",
        tokens: [
          "migration-order",
          "migration-down-sql",
          "migration-checksums",
          "migration-runner-failure-safety",
          "DB_MIGRATION_LOCK_TIMEOUT_MS",
          "DB_MIGRATION_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS",
          "DB_MIGRATION_STATEMENT_TIMEOUT_MS",
          "set_config('search_path'",
          "production-role-bootstrap-contract",
          "logical-backup-contract",
          "logical-restore-drill-contract",
          "--require-encrypted-backup",
          "DATABASE_PITR_ENABLED",
          "DATABASE_WAL_ARCHIVE_ENABLED",
          "DATABASE_BACKUP_RETENTION_DAYS",
          "DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES",
          "database-operations-evidence-contract",
          "ai-operations-evidence-contract",
          "data-governance-lifecycle-contract",
          "operational-record-payload-integrity-contract",
          "operational-record-lifecycle-integrity-contract",
          "052_validate_operational_record_lifecycle_integrity.sql",
          "enterprise_operational_records_identity_payload_shape_check",
          "enterprise_operational_records_lifecycle_timestamp_check",
          "audit-log-append-only-contract",
          "core-foundation-integrity-contract",
          "tenant-relationship-integrity-contract",
          "transient-data-retention-contract",
          "api-idempotency-request-hash-contract",
          "outbox-dispatch-state-contract",
          "outbox-smoke-tenant-hygiene-contract",
          "053_prune_outbox_smoke_tenants.sql",
          "054_force_prune_outbox_smoke_tenants.sql",
          "cleanupSeededOutboxEvents",
          "tenant_outbox_smoke_%",
          "webhook-event-integrity-contract",
          "policy-decision-integrity-contract",
          "integration-integrity-contract",
          "identity-access-lifecycle-integrity-contract",
          "roster-classroom-lifecycle-integrity-contract",
          "learning-delivery-lifecycle-integrity-contract",
          "session-lifecycle-integrity-contract",
          "ai-model-config-integrity-contract",
          "ai-provider-credential-integrity-contract",
          "ai-budget-ledger-integrity-contract",
          "ai-generation-job-integrity-contract",
          "media-asset-integrity-contract",
          "critical-tenant-query-performance-contract",
          "migration-concurrent-index-safety",
          "migration-rls-coverage",
          "operational-record-coverage",
          "postgres-read-model-coverage"
        ]
      },
      {
        name: "database-live-readiness-coverage",
        tokens: [
          "schema-restore-drill",
          "import-idempotency",
          "runtime-generated-resource-mirror",
          "tenant-isolation-runtime",
          "live-database-role-contract",
          "live-production-grant-drift",
          "disposable-production-role-drill",
          "DATABASE_ROLE_DRILL_URL",
          "REQUIRE_DB_ROLE_DRILL",
          "loadDatabaseRoleDrillConfig",
          "connectionSource",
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
          "roster-classroom-lifecycle-integrity-postgres",
          "learning-delivery-lifecycle-integrity-postgres",
          "session-lifecycle-integrity-postgres",
          "ai-model-config-integrity-postgres",
          "ai-provider-credential-integrity-postgres",
          "ai-budget-ledger-integrity-postgres",
          "ai-generation-job-integrity-postgres",
          "media-asset-integrity-postgres",
          "critical-tenant-query-performance-postgres"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRuntimeBackend.ts",
    title: "Enterprise runtime backend fails closed to PostgreSQL in production",
    checks: [
      {
        name: "runtime-postgres-authority-guard",
        tokens: [
          "isEnterpriseProductionRuntime",
          "APP_ENV",
          "CLOUDFLARE_ENV",
          "DEPLOYMENT_TARGET",
          "NODE_ENV",
          "backend !== \"postgres\"",
          "ENTERPRISE_STATE_BACKEND must be \\\"postgres\\\" for enterprise production runtime."
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRuntimeBackend.test.ts",
    title: "Enterprise runtime backend authority guard has unit coverage",
    checks: [
      {
        name: "runtime-postgres-authority-guard-test",
        tokens: [
          "requires PostgreSQL authority in enterprise production runtime",
          "APP_ENV: \"production\"",
          "CLOUDFLARE_ENV: \"production\"",
          "DEPLOYMENT_TARGET: \"cloudflare\"",
          "NODE_ENV: \"production\"",
          "keeps NODE_ENV-only production checks available for local runtime smokes"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseStateStore.ts",
    title: "File state store cannot bypass production PostgreSQL authority",
    checks: [
      {
        name: "state-store-postgres-authority-guard",
        tokens: [
          "resolveEnterpriseStateBackend",
          "EnterpriseRuntimeEnvironment",
          "environment = process.env",
          "assertFileStateBackendAllowed",
          "assertFileStateBackendAllowed();"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseStateStore.test.ts",
    title: "File state store authority boundary has unit coverage",
    checks: [
      {
        name: "state-store-postgres-authority-guard-test",
        tokens: [
          "fails closed before using file-backed state as production authority",
          "allows the local state store as a seed/import bridge under PostgreSQL production authority",
          "APP_ENV: \"production\"",
          "ENTERPRISE_STATE_BACKEND: \"file\"",
          "ENTERPRISE_STATE_BACKEND: \"postgres\""
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterprisePostgresReadModels.ts",
    title: "PostgreSQL read models use server-side tenant authority",
    checks: [
      {
        name: "postgres-read-model-server-tenant-authority",
        tokens: [
          "PostgresReadModelEnvironment",
          "ENTERPRISE_RUNTIME_TENANT_ID",
          "resolvePostgresReadTenantExternalKey",
          "TENANT_EXTERNAL_KEY_PATTERN",
          "ENTERPRISE_RUNTIME_TENANT_ID must be a server-side tenant external key.",
          "const tenantExternalKey = resolvePostgresReadTenantExternalKey(baseSnapshot)",
          "withPostgresReadTransaction",
          "return withPostgresReadTransaction(async (client) =>"
        ],
        forbiddenTokens: [
          "EXPO_PUBLIC_ENTERPRISE_TENANT_ID",
          "withPostgresTransaction"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterprisePostgresReadModels.test.ts",
    title: "PostgreSQL read model tenant authority has unit coverage",
    checks: [
      {
        name: "postgres-read-model-server-tenant-authority-test",
        tokens: [
          "uses only the server-side runtime tenant override for PostgreSQL read models",
          "does not trust public frontend tenant identifiers for server-side PostgreSQL reads",
          "fails closed on invalid server-side tenant keys",
          "ENTERPRISE_RUNTIME_TENANT_ID",
          "EXPO_PUBLIC_ENTERPRISE_TENANT_ID"
        ]
      }
    ]
  },
  {
    file: "server/db/pool.ts",
    title: "PostgreSQL transaction helper preserves composite projection atomicity",
    checks: [
      {
        name: "postgres-nested-transaction-unit-of-work",
        tokens: [
          "AsyncLocalStorage",
          "transactionClientStorage",
          "activeTransactionClient",
          "runPostgresTransaction",
          "beginStatement",
          "\"BEGIN READ ONLY\"",
          "withPostgresReadTransaction",
          "return callback(activeTransactionClient)",
          "transactionClientStorage.run(client, () => callback(client))",
          "BEGIN",
          "COMMIT",
          "ROLLBACK"
        ]
      }
    ]
  },
  {
    file: "server/db/pool.test.ts",
    title: "PostgreSQL transaction helper has nested unit-of-work coverage",
    checks: [
      {
        name: "postgres-nested-transaction-unit-of-work-test",
        tokens: [
          "reuses the active transaction client for nested unit-of-work calls",
          "rolls back the outer transaction once when a nested unit-of-work fails",
          "opens top-level PostgreSQL read models in read-only transactions",
          "reuses an active write transaction when read models run inside a projection unit of work",
          "rolls back a read-only transaction once when a read model fails",
          "expect(innerClient).toBe(outerClient)",
          "[\"BEGIN\", \"SELECT 1\", \"COMMIT\"]",
          "[\"BEGIN\", \"SELECT before_failure\", \"ROLLBACK\"]",
          "[\"BEGIN READ ONLY\", \"SELECT read_model\", \"COMMIT\"]",
          "\"SELECT before_read_failure\""
        ]
      }
    ]
  },
  {
    file: "server/db/migrate.ts",
    title: "Migration runner fails closed and preserves production migration integrity",
    checks: [
      {
        name: "migration-runner-integrity",
        tokens: [
          "pg_advisory_lock(hashtext($1))",
          "dirty BOOLEAN NOT NULL DEFAULT false",
          "assertNoDirtyMigrations",
          "assertNoUnknownAppliedMigrations",
          "assertNoChecksumDrift",
          "DB_OWNER_ROLE",
          "SET ROLE",
          "RESET ROLE"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterprisePostgresGovernanceWrites.ts",
    title: "Governance PostgreSQL projection is a single transaction unit of work",
    checks: [
      {
        name: "governance-projection-transaction-boundary",
        tokens: [
          "mirrorEnterpriseGovernanceStateToPostgres",
          "await withPostgresTransaction(async () =>",
          "await mirrorEnterpriseIdentityStateToPostgres(snapshot, auditLog)",
          "await syncEnterpriseGovernanceSnapshotToPostgres(snapshot)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterprisePostgresLearningWrites.ts",
    title: "Learning PostgreSQL projection is a single transaction unit of work",
    checks: [
      {
        name: "learning-projection-transaction-boundary",
        tokens: [
          "mirrorEnterpriseLearningStateToPostgres",
          "await withPostgresTransaction(async () =>",
          "await mirrorEnterpriseIdentityStateToPostgres(snapshot, auditLog)",
          "await syncLearningSnapshot(snapshot, tenantId)",
          "await syncEnterpriseGovernanceSnapshotToPostgres(snapshot)",
          "await syncEnterpriseOperationalRecordsSnapshotToPostgres(snapshot)",
          "maybeMirrorGeneratedResourceToPostgres",
          "await syncAiSafetyEvaluations(client, tenantId, [evaluation])"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterprisePostgresOperationalRecords.ts",
    title: "Operational PostgreSQL projection is a single transaction unit of work",
    checks: [
      {
        name: "operational-projection-transaction-boundary",
        tokens: [
          "mirrorEnterpriseOperationalStateToPostgres",
          "return withPostgresTransaction(async () =>",
          "await mirrorEnterpriseGovernanceStateToPostgres(snapshot, auditLog)",
          "return syncEnterpriseOperationalRecordsSnapshotToPostgres(snapshot)"
        ]
      }
    ]
  },
  {
    file: "server/db/importEnterpriseState.ts",
    title: "Enterprise state import is a single transaction unit of work",
    checks: [
      {
        name: "state-import-projection-transaction-boundary",
        tokens: [
          "const result = await withPostgresTransaction(async (client) =>",
          "await client.query(\"SELECT set_config('app.tenant_id', $1, true)\", [expectedTenantId])",
          "await importAuditLog(client, state.auditLog, counts)",
          "await mirrorEnterpriseIdentityStateToPostgres(state.snapshot, state.auditLog)",
          "await syncEnterpriseOperationalRecordsSnapshotToPostgres(state.snapshot)",
          "return result"
        ]
      }
    ]
  },
  {
    file: "server/db/productionGrantDrift.ts",
    title: "Production grant drift verifies backup RLS export coverage",
    checks: [
      {
        name: "production-grant-drift-backup-rls-policy",
        tokens: [
          "ProductionBackupPolicyRow",
          "backupPolicies",
          "backupPolicyDrift",
          "hasBackupSelectPolicy",
          "backup-rls-policy-drift"
        ]
      }
    ]
  },
  {
    file: "server/db/verifyEnterpriseDatabase.ts",
    title: "Live production grant drift reads backup RLS policies",
    checks: [
      {
        name: "live-production-grant-drift-backup-rls-catalog",
        tokens: [
          "pg_policy",
          "digentra_backup_full_logical_backup_select",
          "pg_get_expr(p.polqual, p.polrelid)",
          "backupPolicyCount"
        ]
      }
    ]
  },
  {
    file: "server/db/production-role-bootstrap.sql",
    title: "Production PostgreSQL roles are least-privilege and separated",
    checks: [
      {
        name: "production-role-separation",
        tokens: [
          "CREATE ROLE digentra_owner",
          "CREATE ROLE digentra_migrator",
          "CREATE ROLE digentra_app",
          "CREATE ROLE digentra_backup",
          "CREATE ROLE digentra_restore",
          "NOBYPASSRLS",
          "REVOKE ALL ON DATABASE digentra_classroom FROM PUBLIC",
          "GRANT CREATE ON DATABASE digentra_classroom TO digentra_owner",
          "GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO digentra_app",
          "GRANT SELECT ON ALL TABLES IN SCHEMA public TO digentra_backup",
          "FORCE ROW LEVEL SECURITY",
          "digentra_backup_full_logical_backup_select"
        ]
      }
    ]
  },
  {
    file: "scripts/verify/enterprise-production-readiness.mjs",
    title: "Enterprise production readiness includes database completion",
    checks: [
      {
        name: "production-readiness-database-gates",
        tokens: [
          "verify:enterprise-db",
          "verify:enterprise-database-promotion-evidence",
          "enterprise-db",
          "staticDatabaseContractEnv",
          "Enterprise database readiness static contract",
          "const promotionEvidenceCheck",
          "writeReadinessReport(report)",
          "results.push(await runCheck(promotionEvidenceCheck))",
          "enterprise-database-promotion-evidence",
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
    file: ".github/workflows/enterprise-readiness.yml",
    title: "CI runs the PostgreSQL enterprise release gate",
    checks: [
      {
        name: "ci-postgres-release-gate",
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
          "DB_RUNTIME_ROLE",
          "DB_MIGRATION_ROLE",
          "DB_OWNER_ROLE",
          "DB_BACKUP_ROLE",
          "DB_RESTORE_ROLE",
          "DATABASE_ROLE_DRILL_URL",
          "REQUIRE_DB_ROLE_DRILL",
          "digentra_app",
          "digentra_migrator",
          "digentra_backup",
          "digentra_restore",
          "npm run verify:enterprise:postgres",
          "actions/upload-artifact@v4",
          "work/*.json"
        ]
      }
    ]
  },
  {
    file: "docs/enterprise-postgres-foundation.md",
    title: "PostgreSQL foundation documents database completion gates",
    checks: [
      {
        name: "postgres-foundation-completion-doc",
        tokens: [
          "Database completion gate",
          "npm run verify:enterprise-database-completion",
          "npm run verify:enterprise-database-promotion-evidence",
          "npm run verify:enterprise-db",
          "npm run verify:enterprise:postgres",
          "Database Promotion Evidence Gate",
          "work/enterprise-database-promotion-evidence-report.json",
          "generated-database-readiness-report-valid",
          "generated-production-readiness-report-valid",
          "generated-encrypted-backup-manifest-valid",
          "generated-restore-drill-report-valid",
          "generated-restore-drill-cadence-valid",
          "restoreDrill.nextDueAt",
          "DATABASE_RESTORE_DRILL_CADENCE_DAYS",
          "052_validate_operational_record_lifecycle_integrity.sql",
          "053_prune_outbox_smoke_tenants.sql",
          "054_force_prune_outbox_smoke_tenants.sql",
          "enterprise_operational_records_identity_payload_shape_check",
          "enterprise_operational_records_lifecycle_timestamp_check",
          "operational-record-lifecycle-integrity-postgres",
          "outbox-smoke-tenant-hygiene-postgres",
          "migration ordering",
          "row-level-security coverage",
          "logical backup",
          "logical restore drill",
          "AI operations evidence archival",
          "transient data retention",
          "runtime database readiness",
          "backup-rls-policy-drift",
          "production readiness response redaction",
          "database operations evidence redaction",
          "production role bootstrap",
          "ENTERPRISE_STATE_BACKEND=postgres",
          "DATABASE_ROLE_DRILL_URL",
          "REQUIRE_DB_ROLE_DRILL",
          "file-backed state remains",
          "not the authoritative runtime",
          "mirror paths are transition import/sync",
          "not a production source of truth",
          "file-backed state store also checks the same backend authority",
          "additive snapshot partition defaults"
        ]
      }
    ]
  },
  {
    file: "docs/enterprise-security-baseline.md",
    title: "Enterprise security baseline exposes database completion as a release gate",
    checks: [
      {
        name: "security-baseline-database-completion",
        tokens: [
          "npm run verify:enterprise-database-completion",
          "npm run verify:enterprise-database-promotion-evidence",
          "npm run verify:enterprise-db",
          "Database promotion evidence gate",
          "Live PostgreSQL production profile",
          "Database and data plane",
          "Database retention"
        ]
      }
    ]
  }
];

function missingTokens(contents, tokens) {
  return tokens.filter((token) => !contents.includes(token));
}

function pushResult(results, name, title, passed, details = {}) {
  results.push({
    details,
    name,
    status: passed ? "passed" : "failed",
    title
  });
}

async function readText(filePath) {
  try {
    return await fs.readFile(filePath, "utf8");
  } catch (error) {
    if (error && error.code === "ENOENT") {
      return undefined;
    }

    throw error;
  }
}

async function listMigrationFiles() {
  const migrationDir = path.join(rootDir, "server", "db", "migrations");
  const entries = await fs.readdir(migrationDir, { withFileTypes: true });

  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".sql"))
    .map((entry) => entry.name)
    .sort();
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const results = [];

  for (const relativePath of requiredFiles) {
    const absolutePath = path.join(rootDir, relativePath);
    const contents = await readText(absolutePath);

    pushResult(results, `${relativePath}:exists`, `${relativePath} exists`, Boolean(contents), {
      path: absolutePath
    });
  }

  const migrationFiles = await listMigrationFiles();
  const expectedLatestMigration = "054_force_prune_outbox_smoke_tenants.sql";
  const migrationNumbers = migrationFiles.map((file) => Number(file.slice(0, 3)));
  const missingMigrationNumbers = Array.from(
    { length: Math.max(...migrationNumbers, 0) },
    (_, index) => index + 1
  ).filter((number) => !migrationNumbers.includes(number));

  pushResult(
    results,
    "database-migration-sequence-complete",
    "Database migrations are sequential through the latest enterprise data-plane gate",
      migrationFiles.length >= 51 &&
      migrationFiles.at(-1) === expectedLatestMigration &&
      missingMigrationNumbers.length === 0,
    {
      expectedLatestMigration,
      latestMigration: migrationFiles.at(-1),
      migrationCount: migrationFiles.length,
      missingMigrationNumbers
    }
  );

  for (const [contractIndex, contract] of sourceContracts.entries()) {
    const absolutePath = path.join(rootDir, contract.file);
    const contents = await readText(absolutePath);
    const sourceContractExistsName =
      `${contract.file}:source-contract-${contract.checks[0]?.name ?? contractIndex}-exists`;

    pushResult(
      results,
      sourceContractExistsName,
      `${contract.title} file exists`,
      Boolean(contents),
      {
        path: absolutePath
      }
    );

    if (!contents) {
      continue;
    }

    for (const check of contract.checks) {
      const missing = missingTokens(contents, check.tokens);
      const forbidden = check.forbiddenTokens?.filter((token) => contents.includes(token)) ?? [];

      pushResult(results, check.name, `${contract.title}: ${check.name}`, missing.length === 0 && forbidden.length === 0, {
        file: contract.file,
        forbidden,
        missing,
        forbiddenTokens: check.forbiddenTokens ?? [],
        requiredTokens: check.tokens
      });
    }
  }

  const failed = results.filter((result) => result.status !== "passed");
  const report = {
    generatedAt: new Date().toISOString(),
    ok: failed.length === 0,
    releaseProvenance: buildReleaseProvenance({
      rootDir,
      tool: "scripts/verify/enterprise-database-completion-contract.mjs"
    }),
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
