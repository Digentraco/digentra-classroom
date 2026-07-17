import { describe, expect, it } from "vitest";
import {
  buildStaticDatabaseReadiness,
  rewriteMigrationSqlForSchemaRestoreDrill
} from "./verifyEnterpriseDatabase";

describe("enterprise database readiness verifier", () => {
  it("rewrites restore-drill migration SQL away from live public schema grants", () => {
    const rewritten = rewriteMigrationSqlForSchemaRestoreDrill(
      `
        GRANT SELECT ON TABLE public.enterprise_schema_migrations TO digentra_app;
        REVOKE SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public FROM digentra_app;
        ALTER DEFAULT PRIVILEGES FOR ROLE digentra_owner IN SCHEMA public
          GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO digentra_app;
        IF public.digentra_jsonb_has_sensitive_key(entry_value) THEN
          RAISE EXCEPTION 'blocked';
        END IF;
      `,
      '"digentra_restore_drill_test"'
    );

    expect(rewritten).toContain('"digentra_restore_drill_test".enterprise_schema_migrations');
    expect(rewritten).toContain('SCHEMA "digentra_restore_drill_test"');
    expect(rewritten).toContain('"digentra_restore_drill_test".digentra_jsonb_has_sensitive_key');
    expect(rewritten).not.toContain("SCHEMA public");
    expect(rewritten).not.toContain("public.");
  });

  it("proves migration order, reversibility, concurrent index safety, checksums, and tenant RLS coverage statically", async () => {
    const readiness = await buildStaticDatabaseReadiness();

    expect(readiness.migrationCount).toBeGreaterThanOrEqual(5);
    expect(readiness.checks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "migration-order", status: "passed" }),
        expect.objectContaining({ name: "migration-down-sql", status: "passed" }),
        expect.objectContaining({ name: "migration-checksums", status: "passed" }),
        expect.objectContaining({
          details: expect.objectContaining({
            knownHistoricalDuplicates: expect.arrayContaining([
              [
                "111_runtime_role_grant_drift_reconciliation.sql",
                "112_runtime_role_grant_restore_drill_reconciliation.sql"
              ]
            ])
          }),
          name: "migration-executable-sql-uniqueness",
          status: "passed"
        }),
        expect.objectContaining({
          details: expect.objectContaining({
            advisoryLock: true,
            dirtyStateTracking: true,
            failClosedDirtyHistory: true,
            failClosedUnknownHistory: true,
            idleInTransactionTimeout: "DB_MIGRATION_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS",
            lockTimeout: "DB_MIGRATION_LOCK_TIMEOUT_MS",
            searchPath: "public",
            statementTimeout: "DB_MIGRATION_STATEMENT_TIMEOUT_MS"
          }),
          name: "migration-runner-failure-safety",
          status: "passed"
        }),
        expect.objectContaining({
          details: expect.objectContaining({
            apiIdempotencyPruneCommand: "npm run db:prune-idempotency",
            apiIdempotencyPruneScript: "scripts/db/pruneApiIdempotencyKeys.ts",
            aiOperationsEvidenceCommand: "npm run db:archive-ai-ops-evidence",
            aiOperationsEvidenceScript: "scripts/db/archiveAiOperationsEvidence.ts",
            backupPolicy: "managed-postgres-pitr-plus-daily-logical-backup",
            backupRetentionDays: 35,
            backupRetentionEnv: "DATABASE_BACKUP_RETENTION_DAYS",
            backupRole: "digentra_backup",
            databaseOperationsEvidenceCommand: "npm run db:archive-ops-evidence",
            databaseOperationsEvidenceScript: "scripts/db/archiveDatabaseOperationsEvidence.ts",
            liveCommand: "npm run db:verify:live",
            logicalBackupCommand: "npm run db:backup:encrypted",
            logicalBackupScript: "scripts/db/create-logical-backup.mjs",
            logicalRestoreDrillCommand: "npm run db:restore-drill",
            logicalRestoreDrillScript: "scripts/db/run-logical-restore-drill.mjs",
            operationalRecordPayloadBackfillCommand:
              "npm run db:backfill-operational-record-payload-digests",
            operationalRecordPayloadBackfillScript:
              "scripts/db/backfillOperationalRecordPayloadDigests.ts",
            productionGateCommand: "npm run verify:enterprise:postgres",
            encryptedRestoreDrillFlag: "--require-encrypted-backup",
            pitrEnabledEnv: "DATABASE_PITR_ENABLED",
            pitrRpoEnv: "DATABASE_PITR_RPO_MINUTES",
            pitrRtoEnv: "DATABASE_PITR_RTO_MINUTES",
            restoreDrillCadenceEnv: "DATABASE_RESTORE_DRILL_CADENCE_DAYS",
            roleBootstrapSql: "server/db/production-role-bootstrap.sql",
            roleDrillRequireEnv: "REQUIRE_DB_ROLE_DRILL",
            roleDrillUrlEnv: "DATABASE_ROLE_DRILL_URL",
            walArchiveEnabledEnv: "DATABASE_WAL_ARCHIVE_ENABLED",
            restoreRole: "digentra_restore",
            requiredProductionPostgresChecks: expect.arrayContaining([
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
            ]),
            requiredLiveChecks: expect.arrayContaining([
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
            ]),
            rollbackStrategy: "forward-only corrective production migrations",
            rpoMinutes: 15,
            rtoMinutes: 30
          }),
          name: "database-operations-runbook",
          status: "passed"
        }),
        expect.objectContaining({
          details: expect.objectContaining({
            backupRoleIsolationGuard: true,
            migrationRunnerUsesOwnerRole: true,
            migrationRoleIsolationGuard: true,
            migrationUrlSupported: true,
            roleDrillIsolationGuard: true,
            runtimeRoleIsolationGuard: true,
            roleBootstrapSql: "server/db/production-role-bootstrap.sql",
            roles: expect.arrayContaining([
              "digentra_app",
              "digentra_backup",
              "digentra_migrator",
              "digentra_owner",
              "digentra_restore"
            ])
          }),
          name: "production-role-bootstrap-contract",
          status: "passed"
        }),
        expect.objectContaining({
          details: expect.objectContaining({
            backupArtifactPathGuard: true,
            backupManifestRedacted: true,
            backupRole: "digentra_backup",
            backupRetentionDays: 35,
            encryptedBackupRequired: true,
            logicalBackupCommand: "npm run db:backup:encrypted",
            logicalBackupScript: "scripts/db/create-logical-backup.mjs",
            manifestIncludesSha256: true,
            pgDumpFormat: "custom",
            pitrEnabledEnv: "DATABASE_PITR_ENABLED",
            rpoMinutes: 15,
            rtoMinutes: 30,
            walArchiveEnabledEnv: "DATABASE_WAL_ARCHIVE_ENABLED"
          }),
          name: "logical-backup-contract",
          status: "passed"
        }),
        expect.objectContaining({
          details: expect.objectContaining({
            disposableDatabaseRequired: true,
            logicalRestoreDrillCommand: "npm run db:restore-drill",
            logicalRestoreDrillScript: "scripts/db/run-logical-restore-drill.mjs",
            pgRestoreSingleTransaction: true,
            plaintextBackupForbiddenInProduction: true,
            encryptedRestoreDrillFlag: "--require-encrypted-backup",
            restoreRole: "digentra_restore"
          }),
          name: "logical-restore-drill-contract",
          status: "passed"
        }),
        expect.objectContaining({
          details: expect.objectContaining({
            archiveCommand: "npm run db:archive-ops-evidence",
            archiveScript: "scripts/db/archiveDatabaseOperationsEvidence.ts",
            encryptedRestoreRequired: true,
            evidenceFreshnessEnv: "DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES",
            pairedBackupManifestRequired: true,
            tenantAuthorityEnv: "ENTERPRISE_EVIDENCE_TENANT_ID",
            recordTypes: expect.arrayContaining(["continuity_backup", "restore_drill"]),
            readModelFields: expect.arrayContaining(["continuityBackups", "restoreDrills"])
          }),
          name: "database-operations-evidence-contract",
          status: "passed"
        }),
        expect.objectContaining({
          details: expect.objectContaining({
            archiveCommand: "npm run db:archive-ai-ops-evidence",
            archiveScript: "scripts/db/archiveAiOperationsEvidence.ts",
            index: "enterprise_operational_records_ai_evidence_idx",
            tenantAuthorityEnv: "ENTERPRISE_EVIDENCE_TENANT_ID",
            recordTypes: expect.arrayContaining([
              "ai_evaluation_regression_evidence",
              "ai_provider_failover_evidence",
              "ai_provider_observability_evidence"
            ]),
            sourceReports: expect.arrayContaining([
              "work/enterprise-ai-eval-failover-report.json",
              "work/enterprise-ai-provider-observability-report.json"
            ])
          }),
          name: "ai-operations-evidence-contract",
          status: "passed"
        }),
        expect.objectContaining({
          details: expect.objectContaining({
            payloadJsonbMirror: true,
            requiredRecordTypes: expect.arrayContaining([
              "data_export",
              "data_retention_run",
              "data_subject_request"
            ]),
            retentionLegalHoldSemantics: true,
            workflowAuditSemantics: true
          }),
          name: "data-governance-lifecycle-contract",
          status: "passed"
        }),
        expect.objectContaining({
          details: expect.objectContaining({
            backfillCommand: "npm run db:backfill-operational-record-payload-digests",
            backfillScript: "scripts/db/backfillOperationalRecordPayloadDigests.ts",
            constraintValidationMigration: "025_validate_operational_record_payload_digest.sql",
            digestColumn: "payload_sha256",
            failClosedOnMissingDigest: true,
            forensicIndex: "enterprise_operational_records_payload_sha256_idx",
            integrityVersion: "canonical-json-sha256-v1",
            notNullMigration: "026_enforce_operational_record_payload_digest_not_null.sql",
            noMissingDigestLiveGate: "operational-record-payload-digest-coverage-postgres",
            notNullLiveGate: "operational-record-payload-not-null-postgres",
            rollbackOnlyLiveGate: "operational-record-payload-digest-postgres",
            validatedConstraintLiveGate: "operational-record-payload-constraints-postgres"
          }),
          name: "operational-record-payload-integrity-contract",
          status: "passed"
        }),
        expect.objectContaining({
          details: expect.objectContaining({
            constraints: expect.arrayContaining([
              "enterprise_operational_records_identity_payload_shape_check",
              "enterprise_operational_records_lifecycle_timestamp_check"
            ]),
            liveGate: "operational-record-lifecycle-integrity-postgres",
            migration: "052_validate_operational_record_lifecycle_integrity.sql",
            table: "enterprise_operational_records"
          }),
          name: "operational-record-lifecycle-integrity-contract",
          status: "passed"
        }),
        expect.objectContaining({
          details: expect.objectContaining({
            rollbackOnlyLiveGate: "audit-log-append-only-postgres",
            sourceConflictPolicy: "insert-only-do-nothing",
            table: "enterprise_audit_log",
            tenantOnlyRlsPolicy: "086_tenant_only_audit_log_rls.sql",
            trigger: "enterprise_audit_log_append_only"
          }),
          name: "audit-log-append-only-contract",
          status: "passed"
        }),
        expect.objectContaining({
          details: expect.objectContaining({
            credentialRecoveryRetention:
              "clear-at-expiry-in-tenant-scoped-skip-locked-batches",
            defaultRetentionDays: 30,
            pruneCommand: "npm run db:prune-idempotency",
            pruneScript: "scripts/db/pruneApiIdempotencyKeys.ts",
            tenantAuthorityEnv: "ENTERPRISE_EVIDENCE_TENANT_ID",
            transientTables: expect.arrayContaining(["enterprise_api_idempotency_keys"])
          }),
          name: "transient-data-retention-contract",
          status: "passed"
        }),
        expect.objectContaining({
          details: expect.objectContaining({
            constraint: "enterprise_api_idempotency_keys_request_hash_check",
            hashAlgorithm: "sha256",
            liveGate: "api-idempotency-request-hash-postgres",
            migration: "027_validate_api_idempotency_request_hash.sql",
            recoveryCustodyConstraint:
              "enterprise_api_idempotency_keys_recovery_custody_check",
            recoveryCustodyMigration:
              "117_invitation_creation_credential_recovery.sql",
            recoveryCustodyExtensionMigration:
              "122_sso_session_credential_recovery.sql",
            secretBoundaryConstraint:
              "enterprise_api_idempotency_keys_response_secret_boundary_check",
            secretBoundaryMigration: "099_event_replay_json_secret_boundary.sql",
            table: "enterprise_api_idempotency_keys"
          }),
          name: "api-idempotency-request-hash-contract",
          status: "passed"
        }),
        expect.objectContaining({
          details: expect.objectContaining({
            constraints: expect.arrayContaining([
              "enterprise_outbox_events_attempts_nonnegative",
              "enterprise_outbox_events_state_timestamps_check",
              "enterprise_outbox_events_processing_attempted_check",
              "enterprise_outbox_events_sent_error_clear_check",
              "enterprise_outbox_events_payload_secret_boundary_check"
            ]),
            liveGate: "outbox-dispatch-state-postgres",
            migration: "028_validate_outbox_dispatch_state_machine.sql",
            secretBoundaryMigration: "099_event_replay_json_secret_boundary.sql",
            table: "enterprise_outbox_events"
          }),
          name: "outbox-dispatch-state-contract",
          status: "passed"
        }),
        expect.objectContaining({
          details: expect.objectContaining({
            deprecatedProductionMigrationGuard:
              "guardDeprecatedOutboxSmokeTenantPruneMigration",
            liveGate: "outbox-smoke-tenant-hygiene-postgres",
            migrations: expect.arrayContaining([
              "053_prune_outbox_smoke_tenants.sql",
              "054_force_prune_outbox_smoke_tenants.sql"
            ]),
            predicate:
              "external_key LIKE 'tenant_outbox_smoke_%' AND settings->>'smoke' = 'enterprise-ai-outbox-dispatcher'",
            productionBehavior:
              "normal production migration path records these deprecated cleanup migrations as no-op when zero candidates exist and fails closed when candidate tenants exist",
            smokeScript: "scripts/smoke/enterprise-ai-outbox-dispatcher-smoke.ts",
            table: "enterprise_tenants"
          }),
          name: "outbox-smoke-tenant-hygiene-contract",
          status: "passed"
        }),
        expect.objectContaining({
          details: expect.objectContaining({
            constraints: expect.arrayContaining([
              "enterprise_webhook_events_identity_present_check",
              "enterprise_webhook_events_json_shape_check",
              "enterprise_webhook_events_status_timestamp_check",
              "enterprise_webhook_events_processed_order_check",
              "enterprise_webhook_events_failed_error_check",
              "enterprise_webhook_events_secret_boundary_check"
            ]),
            liveGate: "webhook-event-integrity-postgres",
            migration: "035_validate_webhook_event_integrity.sql",
            secretBoundaryMigration: "098_webhook_event_json_secret_boundary.sql",
            table: "enterprise_webhook_events"
          }),
          name: "webhook-event-integrity-contract",
          status: "passed"
        }),
        expect.objectContaining({
          details: expect.objectContaining({
            constraints: expect.arrayContaining([
              "enterprise_policy_decisions_identity_present_check",
              "enterprise_policy_decisions_json_evidence_check",
              "enterprise_policy_decisions_effect_severity_check",
              "enterprise_policy_decisions_effect_context_check",
              "enterprise_policy_decisions_secret_boundary_check"
            ]),
            liveGate: "policy-decision-integrity-postgres",
            migration: "036_validate_policy_decision_integrity.sql",
            secretBoundaryMigration: "100_policy_decision_json_secret_boundary.sql",
            table: "enterprise_policy_decisions"
          }),
          name: "policy-decision-integrity-contract",
          status: "passed"
        }),
        expect.objectContaining({
          details: expect.objectContaining({
            constraints: expect.arrayContaining([
              "enterprise_integrations_identity_present_check",
              "enterprise_integrations_config_object_check",
              "enterprise_integrations_config_status_check",
              "enterprise_integrations_connected_config_check",
              "enterprise_integrations_secret_boundary_check"
            ]),
            liveGate: "integration-integrity-postgres",
            migration: "037_validate_integration_integrity.sql",
            secretBoundaryMigration: "101_integrations_json_secret_boundary.sql",
            table: "enterprise_integrations"
          }),
          name: "integration-integrity-contract",
          status: "passed"
        }),
        expect.objectContaining({
          details: expect.objectContaining({
            constraints: expect.arrayContaining([
              "enterprise_user_roles_grant_actor_check",
              "enterprise_invitations_identity_payload_check",
              "enterprise_invitations_token_preview_digest_check",
              "enterprise_invitations_status_timestamp_check",
              "enterprise_access_reviews_review_evidence_check"
            ]),
            liveGate: "identity-access-lifecycle-integrity-postgres",
            migration: "040_validate_identity_access_lifecycle_integrity.sql",
            credentialCutoverMigration:
              "120_repair_legacy_pending_invitation_credential_revocation.sql",
            credentialDigestMigration: "116_invitation_acceptance_code_digest.sql",
            tables: expect.arrayContaining([
              "enterprise_user_roles",
              "enterprise_invitations",
              "enterprise_access_reviews"
            ])
          }),
          name: "identity-access-lifecycle-integrity-contract",
          status: "passed"
        }),
        expect.objectContaining({
          details: expect.objectContaining({
            constraints: expect.arrayContaining([
              "enterprise_classrooms_identity_payload_check",
              "enterprise_classrooms_lifecycle_timestamp_check",
              "enterprise_operational_records_roster_lifecycle_payload_check"
            ]),
            liveGate: "roster-classroom-lifecycle-integrity-postgres",
            migration: "041_validate_roster_classroom_lifecycle_integrity.sql",
            secretBoundaryMigration: "103_operational_lifecycle_payload_secret_boundary.sql",
            recordTypes: expect.arrayContaining([
              "roster_import_issue",
              "roster_import_run",
              "roster_sync_job",
              "roster_sync_run"
            ]),
            tables: expect.arrayContaining([
              "enterprise_classrooms",
              "enterprise_operational_records"
            ])
          }),
          name: "roster-classroom-lifecycle-integrity-contract",
          status: "passed"
        }),
        expect.objectContaining({
          details: expect.objectContaining({
            constraints: expect.arrayContaining([
              "enterprise_resource_templates_learning_payload_check",
              "enterprise_resources_learning_payload_check",
              "enterprise_assignments_delivery_lifecycle_check",
              "enterprise_student_submissions_review_lifecycle_check"
            ]),
            liveGate: "learning-delivery-lifecycle-integrity-postgres",
            migration: "042_validate_learning_delivery_lifecycle_integrity.sql",
            tables: expect.arrayContaining([
              "enterprise_resource_templates",
              "enterprise_resources",
              "enterprise_assignments",
              "enterprise_student_submissions"
            ])
          }),
          name: "learning-delivery-lifecycle-integrity-contract",
          status: "passed"
        }),
        expect.objectContaining({
          details: expect.objectContaining({
            constraints: expect.arrayContaining([
              "enterprise_tenants_foundation_identity_check",
              "enterprise_organization_units_foundation_identity_check",
              "enterprise_users_foundation_identity_check",
              "enterprise_audit_log_foundation_evidence_check",
              "enterprise_ai_providers_foundation_registry_check"
            ]),
            liveGate: "core-foundation-integrity-postgres",
            migration: "043_validate_core_foundation_integrity.sql",
            tables: expect.arrayContaining([
              "enterprise_tenants",
              "enterprise_organization_units",
              "enterprise_users",
              "enterprise_audit_log",
              "enterprise_ai_providers"
            ])
          }),
          name: "core-foundation-integrity-contract",
          status: "passed"
        }),
        expect.objectContaining({
          details: expect.objectContaining({
            compositeForeignKeys: 29,
            liveGate: "tenant-relationship-integrity-postgres",
            migration: "051_enforce_tenant_relationship_integrity.sql",
            tenantReferenceIndexes: 7
          }),
          name: "tenant-relationship-integrity-contract",
          status: "passed"
        }),
        expect.objectContaining({
          details: expect.objectContaining({
            constraints: expect.arrayContaining([
              "enterprise_sessions_identity_present_check",
              "enterprise_sessions_time_order_check",
              "enterprise_sessions_status_timestamp_check",
              "enterprise_sessions_token_hash_format_check",
              "enterprise_sessions_external_key_present_check",
              "enterprise_session_policy_exception_payload_check"
            ]),
            liveGate: "session-lifecycle-integrity-postgres",
            migration: "084_enterprise_sessions_external_key_authority.sql",
            secretBoundaryMigration: "103_operational_lifecycle_payload_secret_boundary.sql",
            tables: expect.arrayContaining([
              "enterprise_sessions",
              "enterprise_operational_records"
            ])
          }),
          name: "session-lifecycle-integrity-contract",
          status: "passed"
        }),
        expect.objectContaining({
          details: expect.objectContaining({
            constraints: expect.arrayContaining([
              "enterprise_ai_model_configs_identity_present_check",
              "enterprise_ai_model_configs_policy_json_shape_check",
              "enterprise_ai_model_configs_approved_policy_evidence_check",
              "enterprise_ai_model_configs_cost_policy_numeric_check",
              "enterprise_ai_model_configs_secret_boundary_check"
            ]),
            liveGate: "ai-model-config-integrity-postgres",
            migration: "092_validate_ai_model_cost_policy_storage.sql",
            secretBoundaryMigration: "102_ai_model_config_json_secret_boundary.sql",
            table: "enterprise_ai_model_configs"
          }),
          name: "ai-model-config-integrity-contract",
          status: "passed"
        }),
        expect.objectContaining({
          details: expect.objectContaining({
            constraints: expect.arrayContaining([
              "enterprise_ai_provider_credentials_secret_ref_present",
              "enterprise_ai_provider_credentials_encrypted_hash_check",
              "enterprise_ai_provider_credentials_disabled_at_check",
              "enterprise_ai_provider_credentials_rotation_lineage_check",
              "enterprise_ai_provider_credentials_json_shape_check",
              "enterprise_ai_provider_credentials_metadata_no_secrets"
            ]),
            liveGate: "ai-provider-credential-integrity-postgres",
            migration: "030_harden_ai_provider_credential_hash_integrity.sql",
            prerequisiteMigration: "029_validate_ai_provider_credential_integrity.sql",
            secretBoundaryMigration: "097_ai_provider_credential_metadata_secret_constraint_name.sql",
            table: "enterprise_ai_provider_credentials"
          }),
          name: "ai-provider-credential-integrity-contract",
          status: "passed"
        }),
        expect.objectContaining({
          details: expect.objectContaining({
            constraints: expect.arrayContaining([
              "enterprise_ai_budget_ledger_period_order_check",
              "enterprise_ai_budget_ledger_identity_present_check",
              "enterprise_ai_budget_ledger_metadata_object_check",
              "enterprise_ai_budget_ledger_released_amount_check"
            ]),
            liveGate: "ai-budget-ledger-integrity-postgres",
            migration: "031_validate_ai_budget_ledger_integrity.sql",
            table: "enterprise_ai_budget_ledger"
          }),
          name: "ai-budget-ledger-integrity-contract",
          status: "passed"
        }),
        expect.objectContaining({
          details: expect.objectContaining({
            constraints: expect.arrayContaining([
              "enterprise_ai_generation_jobs_identity_present_check",
              "enterprise_ai_generation_jobs_json_shape_check",
              "enterprise_ai_generation_jobs_cost_latency_nonnegative_check",
              "enterprise_ai_generation_jobs_terminal_completed_check",
              "enterprise_ai_generation_jobs_completed_after_created_check"
            ]),
            liveGate: "ai-generation-job-integrity-postgres",
            migration: "032_validate_ai_generation_job_integrity.sql",
            table: "enterprise_ai_generation_jobs"
          }),
          name: "ai-generation-job-integrity-contract",
          status: "passed"
        }),
        expect.objectContaining({
          details: expect.objectContaining({
            constraints: expect.arrayContaining([
              "enterprise_media_assets_identity_present_check",
              "enterprise_media_assets_byte_size_nonnegative_check",
              "enterprise_media_assets_checksum_sha256_check",
              "enterprise_media_assets_metadata_object_check",
              "enterprise_media_assets_lifecycle_deleted_at_check"
            ]),
            liveGate: "media-asset-integrity-postgres",
            migration: "034_validate_media_asset_integrity.sql",
            prerequisiteMigration: "033_backfill_media_asset_checksum_integrity.sql",
            table: "enterprise_media_assets"
          }),
          name: "media-asset-integrity-contract",
          status: "passed"
        }),
        expect.objectContaining({
          details: expect.objectContaining({
            criticalQueries: expect.arrayContaining([
              "assignment-due-list",
              "generated-resource-history",
              "data-governance-operational-records"
            ]),
            indexCount: 5,
            indexes: expect.arrayContaining([
              "enterprise_assignments_due_read_idx",
              "enterprise_resources_history_source_idx",
              "enterprise_operational_records_snapshot_order_idx",
              "enterprise_outbox_events_tenant_status_available_idx",
              "enterprise_webhook_events_tenant_status_received_idx"
            ]),
            rollbackOnlyLiveGate: "critical-tenant-query-performance-postgres"
          }),
          name: "critical-tenant-query-performance-contract",
          status: "passed"
        }),
        expect.objectContaining({
          details: expect.objectContaining({
            importTransaction: "withPostgresTransaction",
            projections: expect.arrayContaining(["identity", "operational_records"]),
            tenantContext: "transaction-local app.tenant_id"
          }),
          name: "state-import-projection-atomicity-contract",
          status: "passed"
        }),
        expect.objectContaining({
          details: expect.objectContaining({
            concurrentIndexMigrations: expect.arrayContaining([
              "008_compliance_policy_lifecycle_indexes.sql",
              "009_compliance_policy_payload_gin.sql",
              "010_assignment_due_read_index.sql",
              "011_resource_history_source_index.sql",
              "012_operational_record_snapshot_order_index.sql",
              "018_ai_operations_evidence_index.sql",
              "023_operational_record_payload_digest_index.sql"
            ])
          }),
          name: "migration-concurrent-index-safety",
          status: "passed"
        }),
        expect.objectContaining({ name: "migration-rls-coverage", status: "passed" }),
        expect.objectContaining({
          details: expect.objectContaining({
            requiredCollections: expect.any(Number),
            requiredSingletons: 6
          }),
          name: "operational-record-coverage",
          status: "passed"
        }),
        expect.objectContaining({
          details: expect.objectContaining({
            auxiliaryReadModels: 2,
            operationalFields: expect.any(Number),
            snapshotFields: expect.any(Number),
            sourceTables: expect.any(Number)
          }),
          name: "postgres-read-model-coverage",
          status: "passed"
        })
      ])
    );
    expect(readiness.tenantScopedTables).toEqual(
      expect.arrayContaining([
        "enterprise_assignments",
        "enterprise_operational_records",
        "enterprise_tenants",
        "enterprise_users"
      ])
    );
  });
});
