import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { buildEnvFileRuntimeEnv, loadEnvFile } from "../dev/run-with-env-file.mjs";
import { buildLocalPostgresEnv } from "../dev/run-with-local-postgres-env.mjs";
import { buildReleaseProvenance } from "../lib/releaseProvenance.mjs";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-database-completion-report.json");
export const databaseCompletionBehaviorTestFiles = [
  "server/db/verifyEnterpriseDatabase.test.ts",
  "server/db/enterpriseDatabaseCompletionContract.test.ts",
  "server/db/enterpriseIdentityAuthRaceVerifier.test.ts",
  "server/db/enterpriseIdentityAuthRaceContract.test.ts",
  "server/db/legacyInvitationCredentialCutoverVerifier.test.ts",
  "server/enterprise/enterpriseApprovalValidation.test.ts",
  "server/enterprise/enterpriseAiPolicyPreflightValidation.test.ts",
  "server/enterprise/enterpriseAiSafetyValidation.test.ts",
  "server/enterprise/enterpriseDataGovernanceValidation.test.ts",
  "server/enterprise/enterprisePostgresReadModels.test.ts",
  "server/enterprise/enterpriseRepositoryReadModels.test.ts",
  "server/enterprise/enterpriseIdentityAccessValidation.test.ts",
  "server/enterprise/enterpriseIncidentValidation.test.ts",
  "server/enterprise/enterpriseLearningValidation.test.ts",
  "server/enterprise/enterpriseLaunchReadinessValidation.test.ts",
  "server/enterprise/enterpriseLaunchWorkOrderValidation.test.ts",
  "server/enterprise/enterpriseOperationsValidation.test.ts",
  "server/enterprise/enterprisePolicyValidation.test.ts",
  "server/enterprise/enterpriseReportValidation.test.ts",
  "server/enterprise/enterpriseRepositoryIdentityAccess.test.ts",
  "server/enterprise/enterpriseRepositoryIdpDirectory.test.ts",
  "server/enterprise/enterpriseIdpDirectoryEventLifecycle.test.ts",
  "server/enterprise/enterpriseRbacMutation.test.ts",
  "server/enterprise/enterpriseRbacValidation.test.ts",
  "server/db/databaseCredentialIsolationEvidenceContract.test.ts",
  "server/enterprise/enterpriseSessionAuthority.test.ts",
  "server/enterprise/enterpriseSessionAuthorityEvidenceBuilder.test.ts",
  "server/enterprise/enterpriseSsoValidation.test.ts",
  "server/enterprise/enterpriseTemporalValidation.test.ts",
  "server/enterprise/enterpriseTenantAdminValidation.test.ts",
  "server/enterprise/enterpriseTenantSettingsValidation.test.ts",
  "server/enterprise/enterpriseTemplateLineage.test.ts",
  "server/enterprise/enterpriseTemplateValidation.test.ts",
  "server/enterprise/enterpriseSessionTokens.test.ts",
  "server/enterprise/enterpriseSmokeUtilsProcessLifecycle.test.ts",
  "server/enterprise/enterpriseE2eChildProcessLifecycle.test.ts",
  "server/enterprise/enterpriseNodeRuntimeContract.test.ts",
  "server/enterprise/authorization.test.ts",
  "server/enterprise/enterpriseRepositoryKernelPostgresAuthority.test.ts"
];
export const dataGovernancePrivacyBehaviorTestFiles = [
  "server/enterprise/enterpriseDataExportWorkflow.test.ts",
  "server/enterprise/enterpriseDataRetentionWorkflow.test.ts",
  "server/enterprise/enterpriseDataSubjectRequestMutation.test.ts",
  "server/enterprise/enterpriseDataGovernanceReadiness.test.ts",
  "server/enterprise/enterpriseRepositoryDataGovernance.test.ts",
  "server/api/enterpriseDataGovernanceRoutes.test.ts"
];
export const releaseSecurityBehaviorTestFiles = [
  "server/enterprise/enterpriseSignedArtifactsContract.test.ts",
  "server/enterprise/cloudflareProtectedDeploymentContract.test.ts",
  "src/features/enterprise/enterpriseApiRuntime.test.ts"
];
export const apiBoundaryBehaviorTestFiles = [
  "server/api/apiServerLifecycle.test.ts",
  "server/api/generate-resource.lifecycle.test.ts",
  "server/api/enterpriseRouteAuthCoverage.test.ts",
  "server/api/enterpriseRouteUtils.test.ts",
  "server/enterprise/enterprisePostgresGovernanceWrites.test.ts",
  "server/enterprise/enterpriseHttpSecurityHeadersContract.test.ts",
  "server/enterprise/enterpriseSessionCookies.test.ts",
  "server/enterprise/enterpriseLiveResponseRedactionEvidenceContract.test.ts",
  "src/features/enterprise/enterpriseApiResponse.test.ts",
  "src/features/resource-generation/parseGeneratedResource.test.ts",
  "src/features/resource-generation/resourceApi.test.ts",
  "server/api/readinessResponse.test.ts"
];
export const frontendCredentialRedactionBehaviorTestFiles = [
  "src/features/enterprise/enterpriseApiAiJobs.test.ts",
  "src/features/enterprise/enterpriseUiSecretRedaction.test.ts"
];
export const frontendIdpWebhookSecretRedactionBehaviorTestFiles = [
  "src/features/enterprise/enterpriseLocalIdpDirectorySyncJobUpsert.test.ts",
  "src/features/enterprise/enterpriseLocalSnapshotDefaults.test.ts",
  "src/features/enterprise/enterpriseIdpDirectoryResponses.test.ts",
  "src/features/enterprise/enterpriseLocalIdpDirectorySyncJobs.test.ts",
  "src/features/enterprise/enterpriseLocalIdpDirectoryEventRetry.test.ts"
];
export const routeSecretRedactionBehaviorTestFiles = [
  "server/enterprise/enterpriseSnapshotScope.test.ts",
  "server/api/enterpriseAiRoutes.test.ts",
  "server/api/enterpriseGovernanceRoutes.test.ts",
  "server/api/enterpriseIdentityAccessRoutes.test.ts",
  "server/api/enterpriseRosterRoutes.test.ts",
  "server/api/enterpriseDataGovernanceRoutes.test.ts",
  "server/api/enterpriseLaunchOperationsRoutes.test.ts",
  "server/api/enterpriseTemplateRoutes.test.ts",
  "server/api/enterpriseOverviewRoutes.test.ts",
  "server/api/enterpriseLearningOperationsRoutes.test.ts"
];
export const databaseOperationsEvidenceBehaviorTestFiles = [
  "server/db/databasePromotionEvidence.test.ts",
  "server/db/databaseCredentialIsolationEvidenceContract.test.ts",
  "server/db/enterpriseProductionReadinessReport.test.ts",
  "server/db/logicalBackupSafety.test.ts",
  "server/db/logicalRestoreDrillSafety.test.ts",
  "server/db/databaseReadiness.test.ts",
  "server/db/databaseOperationsEvidenceArchive.test.ts",
  "server/db/enterpriseEvidenceTenant.test.ts",
  "server/db/archiveAiOperationsEvidence.test.ts"
];
export const secopsEvidenceBehaviorTestFiles = [
  "server/enterprise/enterpriseSastSarifContract.test.ts",
  "server/enterprise/enterpriseSecopsProvenanceContract.test.ts",
  "server/enterprise/enterpriseTabletopIncidentDrillContract.test.ts",
  "server/enterprise/cloudflareLiveEdgeEvidenceContract.test.ts"
];
export const mobileReleaseBehaviorTestFiles = [
  "src/config/appConfig.test.ts",
  "src/features/enterprise/enterpriseMobileReleaseReadiness.test.ts",
  "src/features/enterprise/enterpriseApiRuntime.test.ts",
  "server/db/mobileReleaseEvidenceContract.test.ts"
];
export const runtimeE2eEvidenceBehaviorTestFiles = [
  "server/enterprise/enterpriseRuntimeE2eEvidenceContract.test.ts"
];
export const observabilityEvidenceBehaviorTestFiles = [
  "server/enterprise/enterpriseObservabilityEvidenceContract.test.ts"
];

export const databaseCompletionPackageScriptEvidence = Object.freeze({
  enterpriseNodeRuntime: "verify:enterprise-node-runtime",
  webUiReadModelSmoke: "test:e2e:enterprise-ui",
  enterpriseWorkerRuntimeBrowser: "test:e2e:enterprise-worker-runtime",
  webUiCrossWorkflow: "test:e2e:enterprise-ui-cross-workflow",
  webUiRoleJourney: "test:e2e:enterprise-role-journey",
  webUiSessionTenantOperation: "test:e2e:enterprise-session-tenant-operation",
  enterpriseCrossWorkflowUi: "verify:enterprise-cross-workflow-ui",
  enterpriseRoleJourneyUi: "verify:enterprise-role-journey-ui",
  enterpriseSessionTenantOperationUi: "verify:enterprise-session-tenant-operation-ui",
  enterpriseAccessControlUi: "verify:enterprise-access-control-ui",
  enterpriseRosterManagementUi: "verify:enterprise-roster-management-ui",
  enterpriseAssignmentManagementUi: "verify:enterprise-assignment-management-ui",
  enterpriseDataGovernanceUi: "verify:enterprise-data-governance-ui",
  enterpriseReportsUi: "verify:enterprise-reports-ui",
  enterpriseBillingUi: "verify:enterprise-billing-ui",
  enterpriseDistrictLaunchUi: "verify:enterprise-district-launch-ui",
  enterpriseCompliancePolicyUi: "verify:enterprise-compliance-policy-ui",
  enterpriseAdminCommandCenterUi: "verify:enterprise-admin-command-center-ui",
  enterpriseSecuritySettingsUi: "verify:enterprise-security-settings-ui",
  enterpriseRouteAuthCoverage: "verify:enterprise-route-auth",
  enterpriseObjectAuthorization: "verify:enterprise-object-auth",
  enterpriseWebhookReplay: "verify:enterprise-webhook-replay",
  enterpriseIdempotencyKeys: "verify:enterprise-idempotency-keys",
  enterpriseIdentityAuthRace: "verify:enterprise-identity-auth-race",
  enterpriseProviderCredentialRotation: "verify:enterprise-provider-credential-rotation",
  enterpriseIntegrationAllowlist: "verify:enterprise-integration-allowlist",
  enterpriseOutboxWebhookSigning: "verify:enterprise-outbox-webhook-signing",
  enterpriseDistributedRateLimit: "verify:enterprise-distributed-rate-limit",
  enterpriseApiLifecycle: "verify:enterprise-api-lifecycle",
  enterpriseWebSessionCookie: "verify:enterprise-web-session-cookie",
  enterpriseHttpSecurityHeaders: "verify:enterprise-http-security-headers",
  enterpriseObservabilityPrivacy: "verify:enterprise-observability-privacy",
  enterpriseObservabilityEvidence: "verify:enterprise-observability-evidence",
  cloudflareApiWorker: "verify:cloudflare-api-worker",
  enterpriseAiProviderResilience: "verify:enterprise-ai-provider-resilience",
  enterpriseAiWorker: "verify:enterprise-ai-worker",
  enterpriseAiProviderObservability: "verify:enterprise-ai-provider-observability",
  enterpriseAiEvalFailover: "verify:enterprise-ai-eval-failover",
  enterpriseAiOpsEvidenceArchive: "verify:enterprise-ai-ops-evidence-archive",
  enterpriseAiOpsEvidenceAccess: "verify:enterprise-ai-ops-evidence-access"
});

export const databaseCompletionLocalPostgresPackageScriptEvidence = Object.freeze({
  webUiPostgresReadModelSmoke: "test:e2e:enterprise-ui:postgres"
});

export const databaseCompletionNamedBehaviorEvidence = Object.freeze({
  ssoSessionTransaction: Object.freeze({
    testFile: "server/enterprise/enterpriseRepositoryIdentityAccess.test.ts",
    testName: "writes production SSO sessions through PostgreSQL identity authority without JSON mutation"
  }),
  signedArtifactVerifier: Object.freeze({
    testFile: "server/enterprise/enterpriseSignedArtifactsContract.test.ts",
    testName: "rejects self-asserted attestation booleans without verifier output"
  }),
  signedArtifactTimestampEntry: Object.freeze({
    testFile: "server/enterprise/enterpriseSignedArtifactsContract.test.ts",
    testName: "rejects verifier output that stitches timestamp value and source trust across entries"
  }),
  runtimeHttpsEnforcement: Object.freeze({
    testFile: "src/features/enterprise/enterpriseApiRuntime.test.ts",
    testName: "fails closed before sending non-HTTPS production enterprise requests"
  }),
  cloudflareLiveEdgeRouteBinding: Object.freeze({
    testFile: "server/enterprise/cloudflareLiveEdgeEvidenceContract.test.ts",
    testName: "rejects live edge observations that are not bound to the production route host"
  }),
  cloudflareLiveEdgeRoutePattern: Object.freeze({
    testFile: "server/enterprise/cloudflareLiveEdgeEvidenceContract.test.ts",
    testName: "rejects live edge observations outside the declared production route pattern"
  }),
  postgresReadModelCrossTenant: Object.freeze({
    testFile: "server/enterprise/enterprisePostgresReadModels.test.ts",
    testName: "fails closed when a cross-tenant session user fixture loses user authority"
  })
});

export const requiredFiles = [
  ".node-version",
  "mise.toml",
  "server/db/config.ts",
  "server/db/config.test.ts",
  "server/db/migrate.ts",
  "server/db/migrate.test.ts",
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
  "server/db/migrations/055_harden_learning_resource_temporal_integrity.sql",
  "server/db/migrations/056_outbox_events_tenant_status_index.sql",
  "server/db/migrations/057_webhook_events_tenant_status_index.sql",
  "server/db/migrations/058_enterprise_session_token_hash_authority.sql",
  "server/db/migrations/059_role_permission_operational_record_type.sql",
  "server/db/migrations/060_fk_index_users_org_unit.sql",
  "server/db/migrations/061_fk_index_user_roles_granted_by.sql",
  "server/db/migrations/062_fk_index_resource_templates_owner.sql",
  "server/db/migrations/063_fk_index_resources_created_by.sql",
  "server/db/migrations/064_fk_index_resources_template.sql",
  "server/db/migrations/065_fk_index_assignments_created_by.sql",
  "server/db/migrations/066_fk_index_assignments_org_unit.sql",
  "server/db/migrations/067_fk_index_assignments_resource.sql",
  "server/db/migrations/068_fk_index_submissions_student.sql",
  "server/db/migrations/069_fk_index_submissions_reviewer.sql",
  "server/db/migrations/070_fk_index_ai_jobs_requested_by.sql",
  "server/db/migrations/071_fk_index_media_assets_created_by.sql",
  "server/db/migrations/072_fk_index_media_assets_generation_job.sql",
  "server/db/migrations/073_fk_index_audit_log_actor.sql",
  "server/db/migrations/074_fk_index_policy_decisions_actor.sql",
  "server/db/migrations/075_fk_index_classrooms_org_unit.sql",
  "server/db/migrations/076_fk_index_invitations_org_unit.sql",
  "server/db/migrations/077_fk_index_invitations_invited_by.sql",
  "server/db/migrations/078_fk_index_invitations_accepted_by.sql",
  "server/db/migrations/079_fk_index_access_reviews_reviewer.sql",
  "server/db/migrations/080_fk_index_operational_records_org_unit.sql",
  "server/db/migrations/081_fk_index_ai_budget_generation_job.sql",
  "server/db/migrations/082_fk_index_api_idempotency_actor.sql",
  "server/db/migrations/083_fk_index_ai_credentials_rotated_from.sql",
  "server/db/migrations/084_enterprise_sessions_external_key_authority.sql",
  "server/db/migrations/085_enterprise_audit_log_external_key_authority.sql",
  "server/db/migrations/086_tenant_only_audit_log_rls.sql",
  "server/db/migrations/087_import_snapshot_orphan_lifecycle.sql",
  "server/db/migrations/088_import_snapshot_orphan_active_indexes.sql",
  "server/db/migrations/089_import_snapshot_integration_active_index.sql",
  "server/db/migrations/090_ai_provider_google_and_openai_image_defaults.sql",
  "server/db/migrations/091_ai_model3d_modality.sql",
  "server/db/migrations/092_validate_ai_model_cost_policy_storage.sql",
  "server/db/migrations/093_learning_json_secret_boundary.sql",
  "server/db/migrations/094_operational_record_json_secret_boundary.sql",
  "server/db/migrations/095_ai_generation_job_json_secret_boundary.sql",
  "server/db/migrations/096_ai_provider_credential_metadata_secret_boundary.sql",
  "server/db/migrations/097_ai_provider_credential_metadata_secret_constraint_name.sql",
  "server/db/migrations/098_webhook_event_json_secret_boundary.sql",
  "server/db/migrations/099_event_replay_json_secret_boundary.sql",
  "server/db/migrations/100_policy_decision_json_secret_boundary.sql",
  "server/db/migrations/101_integrations_json_secret_boundary.sql",
  "server/db/migrations/102_ai_model_config_json_secret_boundary.sql",
  "server/db/migrations/103_operational_lifecycle_payload_secret_boundary.sql",
  "server/db/migrations/104_schema_qualify_json_secret_scanner.sql",
  "server/db/migrations/105_enterprise_distributed_rate_limit_counters.sql",
  "server/db/migrations/106_runtime_role_least_privilege_grants.sql",
  "server/db/migrations/107_runtime_session_import_update_grant.sql",
  "server/db/migrations/108_runtime_policy_decision_import_update_grant.sql",
  "server/db/migrations/109_runtime_schema_migration_observability_grant.sql",
  "server/db/migrations/110_operational_usage_report_period_indexes.sql",
  "server/db/migrations/111_runtime_role_grant_drift_reconciliation.sql",
  "server/db/migrations/112_runtime_role_grant_restore_drill_reconciliation.sql",
  "server/db/migrations/113_idp_directory_webhook_secret_authority.sql",
  "server/db/migrations/114_idp_directory_webhook_secret_grant_reconciliation.sql",
  "server/db/migrations/115_backup_role_rls_policy_reconciliation.sql",
  "server/db/migrations/116_invitation_acceptance_code_digest.sql",
  "server/db/migrations/117_invitation_creation_credential_recovery.sql",
  "server/db/migrations/118_revoke_legacy_pending_invitation_credentials.sql",
  "server/db/migrations/119_runtime_role_user_roles_row_lock_grant.sql",
  "server/db/migrations/120_repair_legacy_pending_invitation_credential_revocation.sql",
  "server/db/migrations/121_api_idempotency_lease_generation.sql",
  "server/db/migrations/122_sso_session_credential_recovery.sql",
  "server/db/ssoSessionCredentialRecoveryMigration.test.ts",
  "server/db/enterpriseIdentityAuthRaceVerifier.ts",
  "server/db/enterpriseIdentityAuthRaceVerifier.test.ts",
  "server/db/enterpriseIdentityAuthRaceContract.test.ts",
  "server/db/legacyInvitationCredentialCutoverVerifier.ts",
  "server/db/legacyInvitationCredentialCutoverVerifier.test.ts",
  "scripts/verify/checks/enterprise-identity-auth-race.mjs",
  "scripts/verify/enterprise-identity-auth-race-contract.mjs",
  "server/db/foreignKeyIndexCoverage.ts",
  "server/db/foreignKeyIndexCoverage.test.ts",
  "server/db/production-role-bootstrap.sql",
  "server/db/pool.ts",
  "server/db/pool.test.ts",
  "server/db/databaseReadiness.ts",
  "server/db/databaseReadiness.test.ts",
  "server/enterprise/enterpriseStatePersistence.ts",
  "server/enterprise/enterpriseStatePersistence.test.ts",
  "server/api/readinessResponse.ts",
  "server/api/readinessResponse.test.ts",
  "server/api/enterpriseRouteAuthCoverage.test.ts",
  "server/api/enterpriseRouteUtils.ts",
  "server/api/enterpriseRouteUtils.test.ts",
  "server/ai/aiOutboxEventRepository.test.ts",
  "server/ai/aiWebhookEventRepository.test.ts",
  "server/enterprise/enterpriseApiIdempotencyPersistence.test.ts",
  "src/features/enterprise/enterpriseAiJobs.ts",
  "src/features/enterprise/enterpriseApiAiJobs.ts",
  "src/screens/AiOperationsScreen.tsx",
  "src/screens/SecuritySettingsScreen.tsx",
  "server/db/verifyEnterpriseDatabase.ts",
  "server/db/verifyEnterpriseDatabase.test.ts",
  "server/db/enterpriseDatabaseCompletionContract.test.ts",
  "server/db/importEnterpriseState.test.ts",
  "server/db/databasePromotionEvidence.test.ts",
  "server/db/enterpriseProductionReadinessReport.test.ts",
  "server/db/logicalBackupSafety.test.ts",
  "server/db/logicalRestoreDrillSafety.test.ts",
  "server/config/productionRuntime.ts",
  "server/config/productionRuntime.test.ts",
  "server/enterprise/enterpriseRuntimeBackend.ts",
  "server/enterprise/enterpriseRuntimeBackend.test.ts",
  "server/enterprise/enterpriseHttpSecurityHeadersContract.test.ts",
  "server/enterprise/enterpriseSessionCookies.ts",
  "server/enterprise/enterpriseSessionCookies.test.ts",
  "server/enterprise/enterpriseLiveResponseRedactionEvidenceContract.test.ts",
  "server/enterprise/authorization.ts",
  "server/enterprise/authorization.test.ts",
  "server/enterprise/enterpriseRbacValidation.ts",
  "server/enterprise/enterpriseRbacValidation.test.ts",
  "server/enterprise/enterpriseSsoValidation.ts",
  "server/enterprise/enterpriseSsoValidation.test.ts",
  "server/enterprise/enterpriseSsoJwt.ts",
  "server/enterprise/enterpriseSsoJwt.test.ts",
  "server/enterprise/enterpriseSessionTokens.ts",
  "server/enterprise/enterpriseSessionTokens.test.ts",
  "server/enterprise/enterpriseSessionAuthority.ts",
  "server/enterprise/enterpriseSessionAuthority.test.ts",
  "server/enterprise/enterpriseTemporalValidation.ts",
  "server/enterprise/enterpriseTemporalValidation.test.ts",
  "server/enterprise/enterpriseSessionPolicy.ts",
  "server/enterprise/enterpriseSessionPolicy.test.ts",
  "server/enterprise/enterpriseRepositoryKernel.ts",
  "server/enterprise/enterprisePostgresAuthoritativeState.ts",
  "server/enterprise/enterpriseRepositoryKernelPostgresAuthority.test.ts",
  "server/enterprise/enterprisePostgresReadModels.ts",
  "server/enterprise/enterprisePostgresReadModels.test.ts",
  "server/enterprise/enterpriseDataGovernanceValidation.ts",
  "server/enterprise/enterpriseDataGovernanceValidation.test.ts",
  "server/enterprise/enterpriseDataGovernanceReadiness.ts",
  "server/enterprise/enterpriseDataGovernanceReadiness.test.ts",
  "server/enterprise/enterpriseRepositoryDataGovernance.ts",
  "server/enterprise/enterpriseAiSafetyValidation.ts",
  "server/enterprise/enterpriseAiSafetyValidation.test.ts",
  "server/enterprise/enterpriseLearningValidation.ts",
  "server/enterprise/enterpriseLearningValidation.test.ts",
  "server/enterprise/enterpriseApprovalValidation.ts",
  "server/enterprise/enterpriseApprovalValidation.test.ts",
  "server/enterprise/enterpriseTemplateValidation.ts",
  "server/enterprise/enterpriseTemplateValidation.test.ts",
  "server/enterprise/enterpriseOperationsValidation.ts",
  "server/enterprise/enterpriseOperationsValidation.test.ts",
  "server/enterprise/enterpriseTenantAdminValidation.ts",
  "server/enterprise/enterpriseTenantAdminValidation.test.ts",
  "server/enterprise/enterpriseTenantSettingsValidation.ts",
  "server/enterprise/enterpriseTenantSettingsValidation.test.ts",
  "server/enterprise/enterpriseIdentityAccessValidation.ts",
  "server/enterprise/enterpriseIdentityAccessValidation.test.ts",
  "server/enterprise/enterpriseReportValidation.ts",
  "server/enterprise/enterpriseReportValidation.test.ts",
  "server/enterprise/enterpriseReportExport.ts",
  "server/enterprise/enterpriseReportExport.test.ts",
  "server/enterprise/enterpriseRepositoryAssignments.ts",
  "server/enterprise/enterpriseRepositoryIdentityAccess.ts",
  "server/enterprise/enterpriseRepositoryIdentityAccess.test.ts",
  "server/enterprise/enterpriseSsoSessionPipeline.ts",
  "server/enterprise/enterpriseSsoSessionPipeline.test.ts",
  "server/enterprise/enterpriseAiPolicyPreflightValidation.ts",
  "server/enterprise/enterpriseAiPolicyPreflightValidation.test.ts",
  "server/enterprise/enterpriseIdpDirectoryReadinessWorkflow.ts",
  "server/enterprise/enterpriseIdpDirectoryReadinessWorkflow.test.ts",
  "server/enterprise/enterpriseLaunchReadinessValidation.ts",
  "server/enterprise/enterpriseLaunchReadinessValidation.test.ts",
  "server/enterprise/enterpriseRenewalReadinessWorkflow.ts",
  "server/enterprise/enterpriseRenewalReadinessWorkflow.test.ts",
  "server/enterprise/enterpriseLaunchWorkOrderValidation.ts",
  "server/enterprise/enterpriseLaunchWorkOrderValidation.test.ts",
  "server/enterprise/enterprisePolicyValidation.ts",
  "server/enterprise/enterprisePolicyValidation.test.ts",
  "server/enterprise/enterpriseCompliancePolicyMutation.ts",
  "server/enterprise/enterpriseCompliancePolicyMutation.test.ts",
  "server/enterprise/enterpriseIncidentValidation.ts",
  "server/enterprise/enterpriseIncidentValidation.test.ts",
  "server/enterprise/enterpriseRiskRemediation.ts",
  "server/enterprise/enterpriseRiskRemediation.test.ts",
  "server/db/enterpriseEvidenceTenant.test.ts",
  "server/enterprise/enterpriseStateStore.ts",
  "server/enterprise/enterpriseStateStore.test.ts",
  "scripts/db/create-logical-backup.mjs",
  "scripts/db/run-logical-restore-drill.mjs",
  "scripts/db/archiveDatabaseOperationsEvidence.ts",
  "scripts/db/archiveAiOperationsEvidence.ts",
  "scripts/db/buildDatabaseCredentialIsolationEvidence.ts",
  "scripts/db/write-provider-recovery-evidence-from-env.mjs",
  "scripts/db/enterpriseEvidenceTenant.ts",
  "scripts/db/backfillOperationalRecordPayloadDigests.ts",
  "scripts/db/pruneApiIdempotencyKeys.ts",
  "scripts/e2e/enterprise-ui-read-model-smoke.mjs",
  "scripts/e2e/enterprise-child-process-lifecycle.mjs",
  "scripts/verify/enterprise-node-runtime-contract.mjs",
  "scripts/verify/enterprise-database-promotion-evidence-contract.mjs",
  "scripts/verify/enterprise-database-provider-recovery-evidence-contract.mjs",
  "scripts/verify/enterprise-database-credential-isolation-evidence-contract.mjs",
  "scripts/verify/enterprise-route-auth-coverage.mjs",
  "scripts/verify/enterprise-web-session-cookie-contract.mjs",
  "scripts/verify/enterprise-http-security-headers-contract.mjs",
  "scripts/verify/enterprise-live-response-redaction-contract.mjs",
  "scripts/verify/enterprise-node-api-artifact-contract.mjs",
  "scripts/verify/scan-node-api-image.mjs",
  "scripts/build/build-api.mjs",
  "scripts/verify/enterprise-signed-artifacts-contract.mjs",
  "Dockerfile.api",
  "wrangler.api.jsonc",
  ".dockerignore",
  "tsconfig.server.json",
  "server/api/apiServerLifecycle.ts",
  "server/api/apiServerLifecycle.test.ts",
  "server/api/generate-resource.lifecycle.test.ts",
  "server/enterprise/enterpriseSignedArtifactsContract.test.ts",
  "server/enterprise/cloudflareProtectedDeploymentContract.test.ts",
  "src/features/enterprise/enterpriseApiRuntime.ts",
  "src/features/enterprise/enterpriseApiRuntime.test.ts",
  ".github/workflows/enterprise-readiness.yml",
  "docs/enterprise-postgres-foundation.md",
  "docs/enterprise-deployment.md",
  "docs/enterprise-security-baseline.md"
];

export const sourceContracts = [
  {
    file: "server/db/migrations/116_invitation_acceptance_code_digest.sql",
    title: "Invitation acceptance credentials are irreversibly reduced to validated SHA-256 authorities",
    checks: [
      {
        name: "invitation-acceptance-code-digest-authority",
        tokens: [
          "ALTER TABLE enterprise_invitations NO FORCE ROW LEVEL SECURITY",
          "UPDATE enterprise_invitations",
          "encode(digest(upper(btrim(token_preview)), 'sha256'), 'hex')",
          "ALTER TABLE enterprise_invitations FORCE ROW LEVEL SECURITY",
          "ADD CONSTRAINT enterprise_invitations_token_preview_digest_check",
          "CHECK (token_preview ~ '^sha256:[0-9a-f]{64}$') NOT VALID",
          "VALIDATE CONSTRAINT enterprise_invitations_token_preview_digest_check",
          "plaintext invitation acceptance codes cannot be restored from digests"
        ],
        forbiddenTokens: [
          "-- migrate:no-transaction",
          "SET token_preview = btrim(token_preview)",
          "DROP CONSTRAINT IF EXISTS enterprise_invitations_token_preview_digest_check"
        ]
      }
    ]
  },
  {
    file: "server/db/migrations/118_revoke_legacy_pending_invitation_credentials.sql",
    title: "Legacy low-entropy pending invitation credentials are revoked by an append-only cutover",
    checks: [
      {
        name: "legacy-pending-invitation-credential-revocation",
        tokens: [
          "UPDATE enterprise_invitations",
          "status = 'revoked'",
          "revoked_at = COALESCE(revoked_at, statement_timestamp())",
          "legacy_acceptance_code_entropy_cutover",
          "'credentialReissueRequired', true",
          "'credentialRevokedAt', statement_timestamp()",
          "updated_at = statement_timestamp()",
          "statement_timestamp()",
          "WHERE status = 'pending'",
          "intentionally not reversed; revoked low-entropy invitation credentials cannot be made trustworthy again"
        ],
        forbiddenTokens: [
          "-- migrate:no-transaction",
          "SET status = 'pending'",
          "'credentialReissueRequired', false"
        ]
      }
    ]
  },
  {
    file: "server/db/migrations/119_runtime_role_user_roles_row_lock_grant.sql",
    title: "Runtime role can take the tenant-scoped user-role row locks required by authorization",
    checks: [
      {
        name: "runtime-role-user-roles-row-lock-grant",
        tokens: [
          "to_regrole('digentra_app')",
          "to_regclass('public.enterprise_user_roles')",
          "GRANT UPDATE ON TABLE public.enterprise_user_roles TO digentra_app",
          "SELECT ... FOR UPDATE",
          "rollback remains fail-closed"
        ],
        forbiddenTokens: [
          "GRANT ALL",
          "BYPASSRLS",
          "GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES",
          "REVOKE UPDATE ON TABLE public.enterprise_user_roles FROM digentra_app"
        ]
      }
    ]
  },
  {
    file: "server/db/migrations/120_repair_legacy_pending_invitation_credential_revocation.sql",
    title: "Legacy invitation cutover repairs FORCE-RLS owner visibility without leaving RLS disabled",
    checks: [
      {
        name: "legacy-pending-invitation-force-rls-repair",
        tokens: [
          "ALTER TABLE enterprise_invitations NO FORCE ROW LEVEL SECURITY",
          "UPDATE enterprise_invitations",
          "status = 'revoked'",
          "legacy_acceptance_code_entropy_cutover",
          "WHERE status = 'pending'",
          "ALTER TABLE enterprise_invitations FORCE ROW LEVEL SECURITY",
          "EXCEPTION",
          "WHEN OTHERS THEN",
          "RAISE",
          "intentionally not reversed; revoked low-entropy invitation credentials cannot be made trustworthy again"
        ],
        forbiddenTokens: [
          "-- migrate:no-transaction",
          "SET status = 'pending'",
          "'credentialReissueRequired', false"
        ]
      }
    ]
  },
  {
    file: "server/db/migrations/121_api_idempotency_lease_generation.sql",
    title: "API idempotency leases carry a monotonic database-enforced fencing generation",
    checks: [
      {
        name: "api-idempotency-lease-generation-fencing",
        tokens: [
          "ADD COLUMN lease_generation BIGINT NOT NULL DEFAULT 1",
          "enterprise_api_idempotency_keys_lease_generation_check",
          "CHECK (lease_generation > 0) NOT VALID",
          "VALIDATE CONSTRAINT enterprise_api_idempotency_keys_lease_generation_check"
        ],
        forbiddenTokens: [
          "-- migrate:no-transaction",
          "DEFAULT 0",
          "CHECK (lease_generation >= 0)"
        ]
      }
    ]
  },
  {
    file: "server/db/migrations/117_invitation_creation_credential_recovery.sql",
    title: "Invitation creation recovery is encrypted, short-lived, and bound to exact idempotency authority",
    checks: [
      {
        name: "invitation-creation-credential-recovery-custody",
        tokens: [
          "ADD COLUMN recovery_ciphertext TEXT",
          "enterprise_api_idempotency_keys_recovery_custody_check",
          "actor_user_id IS NOT NULL",
          "operation_key = 'enterprise.invitations.create'",
          "request_method = 'POST'",
          "request_path = '/api/enterprise/invitations'",
          "response_status = 201",
          "response_body = jsonb_build_object(",
          "response_body #>> '{result,invitation,status}' = 'pending'",
          "recovery_purpose = 'invitation_acceptance_code'",
          "recovery_expires_at <= completed_at + interval '5 minutes'",
          "VALIDATE CONSTRAINT enterprise_api_idempotency_keys_recovery_custody_check",
          "enterprise_api_idempotency_keys_recovery_expiry_idx"
        ],
        forbiddenTokens: [
          "recovery_expires_at <= created_at + interval '15 minutes'",
          "acceptanceCode",
          "tokenPreview",
          "operation_key = 'enterprise.invitations.accept'",
          "recovery_purpose = 'invitation_session_token'"
        ]
      }
    ]
  },
  {
    file: "server/db/migrations/122_sso_session_credential_recovery.sql",
    title: "Invitation acceptance and SSO recovery extend custody through a validated append-only constraint transition",
    checks: [
      {
        name: "sso-session-credential-recovery-custody",
        tokens: [
          "enterprise_api_idempotency_keys_recovery_custody_check_v2",
          "operation_key = 'enterprise.invitations.create'",
          "operation_key = 'enterprise.invitations.accept'",
          "operation_key = 'enterprise.sso.sessions.create'",
          "request_path = '/api/enterprise/auth/accept-invitation'",
          "request_path = '/api/enterprise/auth/sso-session'",
          "recovery_purpose = 'invitation_acceptance_code'",
          "recovery_purpose = 'invitation_session_token'",
          "recovery_purpose = 'sso_session_token'",
          "VALIDATE CONSTRAINT enterprise_api_idempotency_keys_recovery_custody_check_v2",
          "DROP CONSTRAINT enterprise_api_idempotency_keys_recovery_custody_check",
          "RENAME CONSTRAINT enterprise_api_idempotency_keys_recovery_custody_check_v2 TO enterprise_api_idempotency_keys_recovery_custody_check"
        ],
        forbiddenTokens: [
          "-- migrate:no-transaction",
          "sessionToken",
          "raw_token",
          "bearer"
        ]
      }
    ]
  },
  {
    file: "package.json",
    title: "Database release commands are wired into the enterprise package scripts",
    checks: [
      {
        name: "database-command-surface",
        tokens: [
          "\"db:migrate\": \"tsx server/db/migrate.ts up\"",
          "\"db:migrate:status\": \"tsx server/db/migrate.ts status\"",
          "\"db:verify\": \"npm run typecheck && node --import tsx server/db/verifyEnterpriseDatabase.ts\"",
          "\"db:verify:live\": \"npm run typecheck && node --import tsx server/db/verifyEnterpriseDatabase.ts --require-live --apply-migrations --include-restore-drill --include-import-idempotency\"",
          "\"db:backup:encrypted\": \"node scripts/db/create-logical-backup.mjs --require-encryption\"",
          "\"db:restore-drill\": \"node scripts/db/run-logical-restore-drill.mjs --create-backup\"",
          "\"db:archive-ops-evidence\": \"tsx scripts/db/archiveDatabaseOperationsEvidence.ts\"",
          "\"db:archive-ai-ops-evidence\": \"tsx scripts/db/archiveAiOperationsEvidence.ts\"",
          "\"db:credential-isolation-live-evidence\": \"tsx scripts/db/buildDatabaseCredentialIsolationEvidence.ts\"",
          "\"db:provider-recovery-evidence:write\": \"node scripts/db/write-provider-recovery-evidence-from-env.mjs\"",
          "\"db:backfill-operational-record-payload-digests\": \"tsx scripts/db/backfillOperationalRecordPayloadDigests.ts\"",
          "\"db:prune-idempotency\": \"tsx scripts/db/pruneApiIdempotencyKeys.ts\""
        ]
      },
      {
        name: "database-completion-gate-command",
        tokens: [
          "\"verify:enterprise-database-completion\": \"node scripts/verify/enterprise-database-completion-contract.mjs\"",
          "\"verify:enterprise-node-runtime\": \"node scripts/verify/enterprise-node-runtime-contract.mjs\"",
          "\"verify:enterprise-database-provider-recovery-evidence\": \"node scripts/verify/enterprise-database-provider-recovery-evidence-contract.mjs\"",
          "\"verify:enterprise-database-promotion-evidence\": \"node scripts/verify/enterprise-database-promotion-evidence-contract.mjs\"",
          "\"verify:enterprise-database-credential-isolation-live-evidence\": \"node scripts/verify/enterprise-database-credential-isolation-evidence-contract.mjs\"",
          "\"verify:enterprise-database-credential-isolation-live-evidence:env\": \"node scripts/verify/enterprise-database-credential-isolation-evidence-contract.mjs --current-env\"",
          "\"verify:enterprise-api-lifecycle\": \"node scripts/verify/enterprise-api-lifecycle-contract.mjs\"",
          "\"verify:cloudflare-api-worker\": \"node scripts/verify/cloudflare-api-worker-contract.mjs\"",
          "\"verify:enterprise-identity-auth-race\": \"node scripts/verify/enterprise-identity-auth-race-contract.mjs\"",
          "\"deploy:cloudflare-api:dry-run\": \"CLOUDFLARE_ENV=production wrangler versions upload --config wrangler.api.jsonc --env production --name digentra-classroom-api-production --dry-run --outdir work/cloudflare-api-worker-dry-run\"",
          "\"verify:enterprise-db\": \"npm run db:verify && npm run verify:enterprise-database-completion\"",
          "\"verify:enterprise:postgres\": \"ENTERPRISE_STATE_BACKEND=file npm run test:unit && ENTERPRISE_STATE_BACKEND=file npm run smoke:enterprise && ENTERPRISE_STATE_BACKEND=postgres node scripts/verify/enterprise-production-readiness.mjs --include-postgres\""
        ]
      }
    ]
  },
  {
    file: "scripts/verify/enterprise-identity-auth-race-contract.mjs",
    title: "Identity auth race evidence is AST, typechecker, behavior, and package-script bound",
    checks: [
      {
        name: "identity-auth-race-contract-verifier",
        tokens: [
          "analyzeEnterpriseIdentityAuthRaceSources",
          "analyzeEnterpriseIdentityAuthRaceTypeOwnership",
          "enterpriseIdentityAuthRaceBehaviorTestFiles",
          "evaluateEnterpriseIdentityAuthRaceContract",
          "enterprise-identity-auth-race-contract-report.json",
          "outputSha256",
          "behavior_process_failed",
          "identity-auth-race-ast-ownership",
          "identity-auth-race-typechecker-ownership"
        ],
        forbiddenTokens: ["outputTail", "stdout:", "stderr:"]
      }
    ]
  },
  {
    file: "scripts/verify/checks/enterprise-identity-auth-race.mjs",
    title: "Identity auth race ownership rejects runtime and fixture authority drift",
    checks: [
      {
        name: "identity-auth-race-ast-typechecker-gate",
        tokens: [
          "runtime_writer_call_missing",
          "runtime_pool_connection_count_invalid",
          "postgres_lock_observation_missing",
          "race_cleanup_not_finally_owned",
          "fixture_pool_authority_invalid",
          "runtime_pool_authority_invalid",
          "race_evidence_redaction_invalid",
          "invitation_revoke_digest_preservation_missing",
          "getTypeChecker",
          "resolvedSymbolFile"
        ]
      }
    ]
  },
  {
    file: "scripts/verify/enterprise-node-runtime-contract.mjs",
    title: "Local npm, lockfile, and enterprise CI share one fail-closed Node runtime authority",
    checks: [
      {
        name: "enterprise-node-runtime-authority",
        tokens: [
          "canonicalNodeRuntimeVersion = \"22.23.1\"",
          "canonicalNodeRuntimeMajor = 22",
          "runtime-version-mismatch",
          "package-engine-mismatch",
          "package-dev-engine-missing",
          "lockfile-engine-mismatch",
          "node-version-file-mismatch",
          "mise-node-version-mismatch",
          "workflow-node-version-mismatch",
          "enterprise-node-runtime-report.json"
        ]
      }
    ]
  },
  {
    file: "scripts/e2e/enterprise-child-process-lifecycle.mjs",
    title: "Enterprise E2E child processes fail closed on exit codes and termination signals",
    checks: [
      {
        name: "enterprise-e2e-child-process-lifecycle-authority",
        tokens: [
          "exitCode === null && signalCode === null",
          "exited early with signal ${state.signalCode}",
          "assertChildProcessRunning(child, label)",
          "async function fetchWithDeadline(fetchImpl, url, timeoutMs)",
          "const controller = new AbortController();",
          "return await Promise.race([",
          "signalChildProcessTree(child, \"SIGKILL\"",
          "killProcessGroup(-child.pid, signal)",
          "spawnSync(\"taskkill\", args",
          "child.once(\"close\", finish)",
          "did not exit after SIGKILL",
          "await sleep(pollIntervalMs)",
          "assertChildProcessRunning(child, label);"
        ],
        forbiddenTokens: ["child.killed"]
      }
    ]
  },
  ...[
    ["read-model", "scripts/e2e/enterprise-ui-read-model-smoke.mjs"],
    ["cross-workflow", "scripts/e2e/enterprise-ui-cross-workflow-sweep.mjs"],
    ["role-journey", "scripts/e2e/enterprise-role-journey-sweep.mjs"],
    ["session-tenant-operation", "scripts/e2e/enterprise-session-tenant-operation-sweep.mjs"],
    ["worker-runtime", "scripts/e2e/enterprise-worker-runtime-browser-smoke.mjs"]
  ].map(([name, file]) => ({
    file,
    title: `${name} E2E harness delegates child-process ownership to the shared lifecycle module`,
    checks: [
      {
        name: `enterprise-e2e-${name}-child-process-ownership`,
        tokens: [
          "./enterprise-child-process-lifecycle.mjs",
          "stopChildProcessTree",
          "waitForChildProcessUrl",
          "detached: canSignalProcessGroup",
          "EXPO_NO_DOTENV: \"1\""
        ],
        forbiddenTokens: [
          "async function waitForUrl(",
          "function stopProcess(",
          "function signalChild(",
          "child.exitCode !== null",
          "child.exitCode === null"
        ]
      }
    ]
  })),
  {
    file: "scripts/e2e/enterprise-ui-read-model-smoke.mjs",
    title: "PostgreSQL UI read-model smoke writes a persistent evidence artifact",
    checks: [
      {
        name: "postgres-ui-read-model-smoke-persistent-evidence-artifact",
        tokens: [
          "enterprise-ui-read-model-smoke-postgres-report.json",
          "expectedEndpointCount: results.reduce(",
          "observedEndpointCount: results.reduce(",
          "postgres: {",
          "databaseUrlConfigured: Boolean(process.env.DATABASE_URL?.trim())",
          "prepared: preparePostgres",
          "required: requirePostgres",
          "const surfaceFilters = parseSurfaceFilters(argv)",
          "surfaceFilter: [...surfaceFilters]",
          "surfaceCount: results.length",
          "await fs.writeFile(reportPath"
        ]
      }
    ]
  },
  {
    file: "server/db/config.ts",
    title: "Database runtime configuration enforces role isolation before opening pools",
    checks: [
      {
        name: "database-config-role-isolation",
        tokens: [
          "type DatabaseConnectionPurpose",
          "postgresUrlUsername",
          "configuredRoleNames",
          "duplicateRoleAssignments",
          "connectionUrlLabel",
          "validateDatabaseRoleIsolation",
          "DB_BACKUP_ROLE",
          "DB_MIGRATION_ROLE",
          "DB_OWNER_ROLE",
          "DB_RESTORE_ROLE",
          "DB_RUNTIME_ROLE",
          "DATABASE_PRODUCT_DATABASE_NAME",
          "DATABASE_BACKUP_URL",
          "DATABASE_ROLE_DRILL_URL",
          "loadDatabaseBackupConfig",
          "loadDatabaseMigrationConfig",
          "loadDatabaseRoleDrillConfig",
          "validateDatabaseProductBoundary",
          "Digentra Classroom cannot share a logical database with another Digentra product",
          "backup",
          "role_drill",
          "DB role variables must be distinct",
          "cannot authenticate as"
        ]
      }
    ]
  },
  {
    file: "server/db/config.test.ts",
    title: "Database runtime role isolation has negative unit coverage",
    checks: [
      {
        name: "database-config-role-isolation-tests",
        tokens: [
          "accepts distinct runtime, migration, backup, restore, and owner roles",
          "rejects DATABASE_URL when it authenticates as the backup role",
          "rejects backup connections that reuse the runtime role",
          "rejects migration connections that reuse the runtime role",
          "rejects role drill connections that reuse a managed application role",
          "rejects duplicate DB role variables",
          "rejects a Digentra product database when Classroom requires its own logical database",
          "DB role variables must be distinct"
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
          "fileBinaryDigest",
          "generated-evidence-artifact-digests-valid",
          "buildBackupArtifactIntegrityEvidence",
          "generated-encrypted-backup-artifact-integrity-valid",
          "encrypted-backup-artifact-sha256-mismatch",
          "buildRestoreCorrectnessEvidence",
          "generated-restore-drill-report-valid",
          "restore-migration-checksum-parity-invalid",
          "restore-tenant-sample-integrity-invalid",
          "restore-app-smoke-invalid",
          "restore-rto-invalid",
          "buildPromotionEvidenceFreshness",
          "generated-evidence-artifact-freshness-valid",
          "buildPromotionEvidenceProvenance",
          "generated-evidence-artifact-provenance-valid",
          "generated-backup-restore-artifact-link-valid",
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
          "requires migration checksum parity, tenant sample integrity, app smoke, and measured RTO",
          "rejects restore reports that only prove broad shape without correctness evidence",
          "rejects checksum mismatch and RTO overrun even when the restore completed",
          "Promotion evidence path must stay under work/.",
          "Promotion evidence path must be a JSON artifact.",
          "Promotion evidence path must be a local JSON artifact."
        ]
      }
    ]
  },
  {
    file: "server/db/enterpriseProductionReadinessReport.test.ts",
    title: "Production readiness database promotion eligibility has unit coverage",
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
          "keeps promotion blocked when restore evidence is present but failed",
          "live-postgres-profile-required",
          "promotion-evidence-not-run",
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
    file: "server/legacy/legacyExpressApi.ts",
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
          "parseRestoreDrillSslConfig",
          "resolveRestoreDrillConnectionUrls",
          "isProductionRestoreMode",
          "Remote PostgreSQL restore drill connections must enable DATABASE_SSL.",
          "Remote PostgreSQL restore drill connections cannot set DATABASE_SSL_REJECT_UNAUTHORIZED=false.",
          "Remote PostgreSQL restore drill connections require DATABASE_CA_CERT or DATABASE_SSL_CA_CERT.",
          "X509Certificate",
          "DATABASE_RESTORE_ADMIN_URL is required for production restore drills",
          "--allow-plaintext-backup is not allowed in production restore drill mode.",
          "Production restore drills must use an existing encrypted backup manifest.",
          "--keep-database is not allowed in production restore drill mode.",
          "pathToFileURL",
          "redactRestoreDrillText",
          "restoreDrillEvidencePath",
          "restoreDrillDatabaseSummary",
          "buildMigrationChecksumParityEvidence",
          "buildRestoreTimingEvidence",
          "validateEvidence",
          "migrationChecksumParity",
          "tenantSampleIntegrity",
          "appSmoke",
          "restoreTiming",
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
          "parseRestoreDrillSslConfig",
          "assertRestoreDrillSafety",
          "resolveRestoreDrillConnectionUrls",
          "requires verified TLS for remote production restore drill PostgreSQL connections",
          "Remote PostgreSQL restore drill connections must enable DATABASE_SSL",
          "DATABASE_SSL_REJECT_UNAUTHORIZED=false",
          "DATABASE_CA_CERT or DATABASE_SSL_CA_CERT",
          "DATABASE_RESTORE_ADMIN_URL is required for production restore drills",
          "--allow-plaintext-backup is not allowed in production restore drill mode.",
          "Production restore drills must use an existing encrypted backup manifest.",
          "--keep-database is not allowed in production restore drill mode.",
          "redacts restore drill URLs, credentials, and absolute paths before report persistence",
          "DATABASE_URL=[redacted]",
          "keeps restore drill evidence paths workspace-relative or external-basename only",
          "redacts restore drill database summaries before report persistence",
          "requires restored migration checksums to match the immutable migration catalog",
          "records measured restore RTO and fails when the drill exceeds the target",
          "rejects restored database evidence without checksum, tenant sample, app smoke, and RTO proof",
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
          "085_enterprise_audit_log_external_key_authority.sql",
          "enterprise_audit_log_external_key_present_check",
          "enterprise_audit_log_external_key_unique",
          "086_tenant_only_audit_log_rls.sql",
          "USING (tenant_id = digentra_current_tenant_id())",
          "WITH CHECK (tenant_id = digentra_current_tenant_id())",
          "core-foundation-integrity-contract",
          "tenant-relationship-integrity-contract",
          "transient-data-retention-contract",
          "api-idempotency-request-hash-contract",
          "outbox-dispatch-state-contract",
          "outbox-smoke-tenant-hygiene-contract",
          "053_prune_outbox_smoke_tenants.sql",
          "054_force_prune_outbox_smoke_tenants.sql",
          "guardDeprecatedOutboxSmokeTenantPruneMigration",
          "skip-production-noop",
          "deprecated destructive outbox smoke tenant prune migration",
          "cleanupSeededOutboxEvents",
          "tenant_outbox_smoke_%",
          "webhook-event-integrity-contract",
          "policy-decision-integrity-contract",
          "enterprise_policy_decisions_secret_boundary_check",
          "integration-integrity-contract",
          "101_integrations_json_secret_boundary.sql",
          "102_ai_model_config_json_secret_boundary.sql",
          "103_operational_lifecycle_payload_secret_boundary.sql",
          "104_schema_qualify_json_secret_scanner.sql",
          "identity-access-lifecycle-integrity-contract",
          "roster-classroom-lifecycle-integrity-contract",
          "learning-delivery-lifecycle-integrity-contract",
          "session-lifecycle-integrity-contract",
          "058_enterprise_session_token_hash_authority.sql",
          "084_enterprise_sessions_external_key_authority.sql",
          "enterprise_sessions_external_key_present_check",
          "enterprise_sessions_external_key_unique",
          "enterprise_sessions_token_hash_format_check",
          "enterprise_sessions_active_token_hash_idx",
          "ai-model-config-integrity-contract",
          "ai-provider-credential-integrity-contract",
          "ai-budget-ledger-integrity-contract",
          "ai-generation-job-integrity-contract",
          "media-asset-integrity-contract",
          "tenant-relationship-fk-index-coverage-contract",
          "checkTenantRelationshipForeignKeyIndexCoverageContract",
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
          "production-role-bootstrap-reconciliation",
          "live-production-grant-drift",
          "disposable-production-role-drill",
          "DATABASE_ROLE_DRILL_URL",
          "productionRoleBootstrapPath",
          "REQUIRE_DB_ROLE_DRILL",
          "loadDatabaseRoleDrillConfig",
          "connectionSource",
          "database-observability-snapshot",
          "runRestoreDrillMigrationSql",
          "if (migration.noTransaction) {",
          "splitMigrationSqlStatements(restoreSql)",
          "audit-log-append-only-postgres",
          "core-foundation-integrity-postgres",
          "tenant-relationship-integrity-postgres",
          "tenant-relationship-fk-index-coverage-postgres",
          "checkTenantRelationshipForeignKeyIndexCoveragePostgres",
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
        ]
      }
    ]
  },
  {
    file: "server/db/foreignKeyIndexCoverage.ts",
    title: "Tenant relationship foreign keys have child-side index contracts and live catalog coverage",
    checks: [
      {
        name: "tenant-relationship-fk-index-coverage-module",
        tokens: [
          "ENTERPRISE_TENANT_RELATIONSHIP_FOREIGN_KEY_INDEX_CONTRACTS",
          "ENTERPRISE_TENANT_RELATIONSHIP_FOREIGN_KEY_INDEX_MIGRATION_CONTRACTS",
          "evaluateForeignKeyIndexMigrationContract",
          "evaluateForeignKeyIndexCoverage",
          "foreignKeyIndexCoverageCatalogSql",
          "under-indexed-foreign-keys",
          "missing-foreign-key-index-migrations",
          "index_info.indisvalid",
          "index_info.indisready",
          "index_info.indnkeyatts",
          "string_to_array(index_info.indkey::TEXT, ' ')",
          "create index concurrently if not exists",
          "DROP INDEX CONCURRENTLY IF EXISTS"
        ]
      }
    ]
  },
  {
    file: "server/db/foreignKeyIndexCoverage.test.ts",
    title: "Tenant relationship foreign key index coverage has static and live-evaluation unit tests",
    checks: [
      {
        name: "tenant-relationship-fk-index-coverage-tests",
        tokens: [
          "accepts one concurrent child-side FK index per migration contract",
          "flags missing, unsafe, and irreversible FK index migrations",
          "accepts live catalog rows when every tenant relationship FK has a covering index",
          "accepts PostgreSQL text-array catalog values when pg returns arrays as strings",
          "flags missing constraints, column drift, and uncovered FK indexes",
          "queries PostgreSQL for valid leading-prefix FK indexes"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseSsoJwt.ts",
    title: "Enterprise SSO sessions require verified JWT identity authority in production",
    checks: [
      {
        name: "enterprise-sso-jwt-authority",
        tokens: [
          "shouldRequireEnterpriseSsoJwtProof",
          "resolveEnterpriseSsoSessionInputFromJwt",
          "verifyEnterpriseSsoJwt",
          "safeJwtProof(request.header(\"x-digentra-sso-jwt\"))",
          "Enterprise SSO JWT proof is required.",
          "Enterprise SSO JWT proof is malformed.",
          "Enterprise SSO JWT signature is invalid.",
          "Enterprise SSO JWT issuer is invalid.",
          "Enterprise SSO JWT audience is invalid.",
          "Enterprise SSO JWT tenant claim is invalid.",
          "ENTERPRISE_SSO_JWT_PUBLIC_KEY",
          "ENTERPRISE_SSO_JWKS_JSON",
          "REQUIRE_ENTERPRISE_SSO_JWT_TENANT_CLAIM"
        ],
        forbiddenTokens: ["alg === \"none\" &&"]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseSsoJwt.test.ts",
    title: "Enterprise SSO JWT authority has spoofing and expiry regression coverage",
    checks: [
      {
        name: "enterprise-sso-jwt-authority-tests",
        tokens: [
          "derives session input from verified JWT claims instead of spoofable body claims",
          "accepts bearer SSO JWT proof and rejects missing strict proof",
          "rejects malformed SSO JWT proofs before header or body fallback",
          "rejects expired, wrong-audience, and cross-tenant SSO JWTs",
          "rejects unsigned algorithms and invalid signatures",
          "keeps legacy claim body input available outside strict SSO JWT mode"
        ]
      }
    ]
  },
  {
    file: "server/api/enterpriseIdentityAccessRoutes.test.ts",
    title: "SSO session route proves body identity spoofing cannot bypass JWT authority",
    checks: [
      {
        name: "enterprise-sso-route-jwt-authority-tests",
        tokens: [
          "requires verified SSO JWT proof before creating strict SSO sessions",
          "passes verified SSO JWT claims into SSO session creation instead of spoofable body identity",
          "attacker@school.example",
          "teacher.verified@school.example"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/authorization.ts",
    title: "Runtime session authorization uses PostgreSQL-backed token authority",
    checks: [
      {
        name: "runtime-session-postgres-authority",
        tokens: [
          "shouldRequirePostgresEnterpriseSessionAuthority",
          "getEnterpriseSessionAuthorityRecord",
          "verifyEnterpriseSessionTokenHash",
          "shouldRequireEnterpriseSession",
          "enterpriseRequestIdPattern",
          "sanitizedEnterpriseRequestId",
          "sanitizedEnterpriseRequestId(request.header(\"x-digentra-request-id\"))",
          "randomUUID",
          "generatedEnterpriseRequestIds",
          "generatedEnterpriseRequestId(request)",
          "enterpriseUserAgentMaxLength",
          "enterpriseSensitiveEvidencePattern",
          "redactEnterpriseKnownCredentialText(value, enterpriseRedactedEvidenceValue)",
          "sanitizedEnterpriseUserAgent(request.header(\"user-agent\"))",
          "enterpriseSessionProofMaxLength",
          "enterpriseSessionProofPattern",
          "sanitizedEnterpriseSessionProof(request.header(\"x-digentra-session-token\"))",
          "sanitizedEnterpriseSessionProof(enterpriseSessionTokenFromCookie(request))",
          "sanitizedEnterpriseSessionProof(bearerMatch?.[1])",
          "enterpriseIdentityHeaderPattern",
          "enterpriseIdentityHeader(",
          "requestActorUserId",
          "requestSessionId",
          "requestRoleOverride",
          "Invalid enterprise actor header.",
          "Invalid enterprise tenant header.",
          "Invalid enterprise session header.",
          "Invalid enterprise role header.",
          "assertRequestActorHeaderMatchesSession",
          "PostgreSQL enterprise session authority is required.",
          "Enterprise session token hash is missing.",
          "Enterprise session does not match requested actor.",
          "authority.status !== \"active\"",
          "authority.revokedAt",
          "authority.tenantId !== session.tenantId",
          "authority.userId !== session.userId"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseSessionTokens.ts",
    title: "Runtime session tokens are signed and persisted only as SHA-256 authority hashes",
    checks: [
      {
        name: "runtime-session-token-hash-authority",
        tokens: [
          "ENTERPRISE_SESSION_TOKEN_SECRET",
          "ENTERPRISE_SESSION_TOKEN_AUDIENCE",
          "shouldRequireSignedEnterpriseSessionProof",
          "enterpriseSessionTokenHash",
          "verifyEnterpriseSessionTokenHash",
          "enterpriseSessionTokenAudience",
          "reason: \"audience\"",
          "sha256:",
          "timingSafeEqual"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/authorization.test.ts",
    title: "Runtime session authorization rejects missing, mismatched, revoked, and cross-tenant database authority",
    checks: [
      {
        name: "runtime-session-postgres-authority-tests",
        tokens: [
          "requires PostgreSQL session authority when postgres-backed auth is enabled",
          "accepts signed session proofs only when PostgreSQL token authority matches",
          "derives strict session actors from the signed session subject without trusting actor headers",
          "rejects actor identity headers that conflict with a strict session subject",
          "rejects role override headers by default and even when enabled in production",
          "rejects unrecognized and privilege-escalating role override headers",
          "rejects malformed role override headers before feature flag or role matching",
          "does not normalize malformed actor headers into privileged identities",
          "rejects malformed tenant headers before request context or actor resolution",
          "rejects malformed session id headers before session lookup or proof verification",
          "Invalid enterprise actor header.",
          "Invalid enterprise tenant header.",
          "Invalid enterprise session header.",
          "Invalid enterprise role header.",
          "preserves valid bounded request ids for context and actor audit evidence",
          "does not carry unsafe request ids into context or actor audit evidence",
          "raw-request-id-token",
          "generates stable unique fallback request ids per request for audit correlation",
          "vi.spyOn(Date, \"now\").mockReturnValue",
          "preserves bounded printable user agents for context and actor audit evidence",
          "does not carry unsafe user agents into context or actor audit evidence",
          "raw-user-agent-token",
          "FAL_KEY",
          "accepts Authorization bearer session proofs when header and cookie tokens are absent",
          "rejects malformed session proofs before cookie or bearer fallback",
          "raw-session-proof-token",
          "rejects signed proofs when PostgreSQL token hashes are missing or mismatched",
          "rejects PostgreSQL authority for expired, revoked, or cross-tenant sessions"
        ]
      }
    ]
  },
  {
    file: "server/config/productionRuntime.ts",
    title: "Central production runtime classifier treats Node and deployment signals as production",
    checks: [
      {
        name: "central-production-runtime-classifier",
        tokens: [
          "evaluateProductionRuntime",
          "APP_ENV",
          "CLOUDFLARE_ENV",
          "DEPLOYMENT_TARGET",
          "NODE_ENV",
          "NODE_ENV=production",
          "DEPLOYMENT_TARGET=cloudflare-production"
        ]
      }
    ]
  },
  {
    file: "server/config/productionRuntime.test.ts",
    title: "Central production runtime classifier has unit coverage",
    checks: [
      {
        name: "central-production-runtime-classifier-test",
        tokens: [
          "treats NODE_ENV=production as a production runtime by itself",
          "APP_ENV: \"production\"",
          "CLOUDFLARE_ENV: \"production\"",
          "DEPLOYMENT_TARGET: \"cloudflare-production\"",
          "DEPLOYMENT_TARGET: \"cloudflare\"",
          "NODE_ENV: \"production\""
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
          "isProductionRuntime",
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
          "NODE_ENV: \"production\"",
          "APP_ENV: \"production\"",
          "CLOUDFLARE_ENV: \"production\"",
          "DEPLOYMENT_TARGET: \"cloudflare\"",
          "ENTERPRISE_STATE_BACKEND must be \\\"postgres\\\""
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
          "assertFileStateBackendAllowed();",
          "assertFileStateMutationAllowed",
          "File-backed enterprise mutations are disabled"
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
          "allows only local state reads as a seed/import bridge under PostgreSQL production authority",
          "File-backed enterprise mutations are disabled",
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
          "isEnterpriseProductionRuntime",
          "ENTERPRISE_RUNTIME_TENANT_ID",
          "resolvePostgresReadTenantExternalKey",
          "resolvePostgresRootUserAuthorityRow",
          "resolvePostgresUserRoleAuthority",
          "resolvePostgresReferenceAuthority",
          "resolvePostgresSettingsStringAuthority",
          "resolvePostgresBooleanSettingAuthority",
          "resolvePostgresObjectSettingAuthority",
          "resolvePostgresCompletionRateAuthority",
          "resolvePostgresOptionalStringSettingAuthority",
          "resolvePostgresOptionalStringArraySettingAuthority",
          "resolvePostgresOptionalObjectSettingAuthority",
          "resolvePostgresTextAuthority",
          "resolvePostgresPositiveIntegerAuthority",
          "resolvePostgresOptionalNumberAuthority",
          "resolvePostgresOptionalStringArrayAuthority",
          "resolvePostgresRequiredNumberAuthority",
          "resolvePostgresConditionalTextAuthority",
          "resolvePostgresConditionalNumberAuthority",
          "resolvePostgresConditionalTimestampAuthority",
          "resolvePostgresConditionalReferenceAuthority",
          "resolvePostgresEntityAuthority",
          "resolvePostgresTimestampAuthority",
          "resolvePostgresAssignmentResourceType",
          "resolvePostgresTemplateResourceTypeAuthority",
          "resolvePostgresTemplateSubjectAuthority",
          "resolvePostgresTemplateGovernanceStatusAuthority",
          "resolvePostgresResourceTypeAuthority",
          "resolvePostgresResourceSubjectAuthority",
          "resolvePostgresAiSafetyRequesterAuthority",
          "resolvePostgresSessionUserIdAuthority",
          "resolvePostgresInvitationInviterAuthority",
          "resolvePostgresClassroomTeacherAuthority",
          "resolvePostgresAccessReviewReviewerAuthority",
          "resolvePostgresAuditActorAuthority",
          "resolvePostgresAssignmentStatusAuthority",
          "resolvePostgresAssignmentDeliveryStatusAuthority",
          "resolvePostgresSeatStatusAuthority",
          "resolvePostgresStudentAccountStatusAuthority",
          "resolvePostgresTenantPlanAuthority",
          "resolvePostgresTenantStatusAuthority",
          "resolvePostgresBillingStatusAuthority",
          "resolvePostgresWorkspaceModeAuthority",
          "TENANT_EXTERNAL_KEY_PATTERN",
          "ENTERPRISE_RUNTIME_TENANT_ID is required for production PostgreSQL read models.",
          "ENTERPRISE_RUNTIME_TENANT_ID must be a server-side tenant external key.",
          "PostgreSQL enterprise root user authority is required for snapshot hydration.",
          "PostgreSQL enterprise root user email authority is required for snapshot hydration.",
          "PostgreSQL enterprise root user workspace-mode authority is required for snapshot hydration.",
          "PostgreSQL enterprise root user role authority is required for snapshot hydration.",
          "PostgreSQL enterprise tenant billing-status authority is required for snapshot hydration.",
          "PostgreSQL enterprise tenant contract-start-at authority is required for snapshot hydration.",
          "PostgreSQL enterprise tenant data-region authority is required for snapshot hydration.",
          "PostgreSQL enterprise tenant plan authority is required for snapshot hydration.",
          "PostgreSQL enterprise tenant primary-domain authority is required for snapshot hydration.",
          "PostgreSQL enterprise tenant renewal-at authority is required for snapshot hydration.",
          "PostgreSQL enterprise tenant status authority is required for snapshot hydration.",
          "PostgreSQL enterprise access-review reviewer authority is required for snapshot hydration.",
          "PostgreSQL enterprise audit actor authority is required for snapshot hydration.",
          "PostgreSQL enterprise audit actor name authority is required for snapshot hydration.",
          "PostgreSQL enterprise classroom teacher authority is required for snapshot hydration.",
          "PostgreSQL enterprise invitation inviter authority is required for snapshot hydration.",
          "PostgreSQL enterprise invitation inviter name authority is required for snapshot hydration.",
          "PostgreSQL enterprise staff user role authority is required for snapshot hydration.",
          "PostgreSQL enterprise staff user email authority is required for snapshot hydration.",
          "PostgreSQL enterprise staff user status authority is required for snapshot hydration.",
          "PostgreSQL enterprise session user authority is required for snapshot hydration.",
          "PostgreSQL enterprise session user name authority is required for snapshot hydration.",
          "PostgreSQL enterprise session user role authority is required for snapshot hydration.",
          "PostgreSQL enterprise student account status authority is required for snapshot hydration.",
          "PostgreSQL enterprise student classroom authority is required for snapshot hydration.",
          "PostgreSQL enterprise student grade-level authority is required for snapshot hydration.",
          "PostgreSQL enterprise template owner authority is required for snapshot hydration.",
          "PostgreSQL enterprise template resource authority is required for snapshot hydration.",
          "PostgreSQL enterprise template resource type authority is required for snapshot hydration.",
          "PostgreSQL enterprise template subject authority is required for snapshot hydration.",
          "PostgreSQL enterprise resource type authority is required for snapshot hydration.",
          "PostgreSQL enterprise resource subject authority is required for snapshot hydration.",
          "PostgreSQL enterprise template grade band authority is required for snapshot hydration.",
          "PostgreSQL enterprise template governance status authority is required for snapshot hydration.",
          "PostgreSQL enterprise template owner name authority is required for snapshot hydration.",
          "PostgreSQL enterprise AI safety requester authority is required for snapshot hydration.",
          "PostgreSQL enterprise AI safety requester name authority is required for snapshot hydration.",
          "PostgreSQL enterprise assignment classroom authority is required for snapshot hydration.",
          "PostgreSQL enterprise assignment title authority is required for snapshot hydration.",
          "PostgreSQL enterprise assignment status authority is required for snapshot hydration.",
          "PostgreSQL enterprise assignment delivery status authority is required for snapshot hydration.",
          "PostgreSQL enterprise assignment due date authority is required for snapshot hydration.",
          "PostgreSQL enterprise assignment student visibility authority is required for snapshot hydration.",
          "PostgreSQL enterprise assignment delivery readiness authority is required for snapshot hydration.",
          "PostgreSQL enterprise assignment student completion rate authority is required for snapshot hydration.",
          "PostgreSQL enterprise assignment organization unit authority is required for snapshot hydration.",
          "PostgreSQL enterprise assignment resource authority is required for snapshot hydration.",
          "PostgreSQL enterprise assignment resource type authority is required for snapshot hydration.",
          "PostgreSQL enterprise submission assignment authority is required for snapshot hydration.",
          "PostgreSQL enterprise submission assignment classroom authority is required for snapshot hydration.",
          "PostgreSQL enterprise submission student authority is required for snapshot hydration.",
          "PostgreSQL enterprise submission student name authority is required for snapshot hydration.",
          "PostgreSQL enterprise submission reviewer authority is required for snapshot hydration.",
          "PostgreSQL enterprise submission reviewer name authority is required for snapshot hydration.",
          "const tenantExternalKey = resolvePostgresReadTenantExternalKey(baseSnapshot)",
          "const rootUserRow = resolvePostgresRootUserAuthorityRow(baseSnapshot, userRows)",
          "tenant: mapTenant(tenantRow)",
          "legalName: optionalString(settings.legalName)",
          "plan: resolvePostgresTenantPlanAuthority(row.plan)",
          "status: resolvePostgresTenantStatusAuthority(row.status)",
          "billingStatus: resolvePostgresBillingStatusAuthority(row.billing_status)",
          "primaryDomain: resolvePostgresTextAuthority(settings.primaryDomain, \"tenant primary domain\")",
          "dataRegion: resolvePostgresTextAuthority(row.region, \"tenant data region\")",
          "seatLimit: resolvePostgresRequiredNumberAuthority(settings.seatLimit",
          "studentLimit: resolvePostgresRequiredNumberAuthority(",
          "contractStartAt: resolvePostgresTimestampAuthority(",
          "renewalAt: resolvePostgresTimestampAuthority(",
          "email: resolvePostgresTextAuthority(row.email, \"root user email\")",
          "mode: resolvePostgresWorkspaceModeAuthority(metadata.mode)",
          "branding: resolvePostgresObjectSettingAuthority<EnterpriseSnapshot[\"branding\"]>",
          "exportPolicy: resolvePostgresObjectSettingAuthority<EnterpriseSnapshot[\"exportPolicy\"]>",
          "launchOperationsPolicy:",
          "resolvePostgresObjectSettingAuthority<EnterpriseSnapshot[\"launchOperationsPolicy\"]>",
          "securityPolicy: resolvePostgresObjectSettingAuthority<EnterpriseSnapshot[\"securityPolicy\"]>",
          "sso: resolvePostgresObjectSettingAuthority<EnterpriseSnapshot[\"sso\"]>",
          "tenant branding",
          "tenant export policy",
          "tenant launch operations policy",
          "tenant security policy",
          "tenant sso configuration",
          "resolvePostgresCompliancePoliciesAuthority",
          "PostgreSQL enterprise compliance policy authority is required for snapshot hydration.",
          "const operationalCompliancePolicies = resolvePostgresCompliancePoliciesAuthority(",
          "fallbackPolicies: []",
          "policies: operationalCompliancePolicies",
          "resolvePostgresOperationalSingletonAuthority",
          "PostgreSQL enterprise ${authorityName} operational-record authority is required for snapshot hydration.",
          "analytics: resolvePostgresOperationalSingletonAuthority<EnterpriseSnapshot[\"analytics\"]>",
          "resolvePostgresOperationalSingletonAuthority<EnterpriseSnapshot[\"customerSuccessPlan\"]>",
          "resolvePostgresOperationalSingletonAuthority<EnterpriseSnapshot[\"implementationSummary\"]>",
          "resolvePostgresOperationalSingletonAuthority<EnterpriseSnapshot[\"launchReadiness\"]>",
          "planUsage: resolvePostgresOperationalSingletonAuthority<EnterpriseSnapshot[\"planUsage\"]>",
          "resolvePostgresOperationalSingletonAuthority<EnterpriseSnapshot[\"tenantHealth\"]>",
          "resolvePostgresOperationalCollectionAuthorities",
          "PostgreSQL enterprise ${String(definition.field)} operational-record collection authority is required for snapshot hydration.",
          "const operationalCollections = resolvePostgresOperationalCollectionAuthorities(",
          "...operationalCollections",
          "resolvePostgresRolePermissionsAuthority",
          "PostgreSQL enterprise role-permission operational-record authority is required for snapshot hydration.",
          "rolePermissions: resolvePostgresRolePermissionsAuthority(",
          "roles: resolvePostgresUserRoleAuthority(row.roles, \"staff user\")",
          "roles: resolvePostgresUserRoleAuthority(row.roles, \"session user\")",
          "sessions.external_key",
          "const sessionExternalKeyAuthority = resolvePostgresTextAuthority(",
          "id: sessionExternalKeyAuthority",
          "sessionId: sessionExternalKeyAuthority",
          "users.id::text AS user_id",
          "GROUP BY sessions.id, sessions.external_key, users.id, users.external_key, users.email, users.name",
          "const sessionUserIdAuthority = resolvePostgresSessionUserIdAuthority(row)",
          "userId: sessionUserIdAuthority",
          "userName: resolvePostgresTextAuthority(row.user_name, \"session user name\")",
          "userEmail: optionalString(row.user_email)",
          "invited_by.id::text AS invited_by_user_id",
          "invited_by.name AS invited_by_name",
          "const invitationInviterAuthority = resolvePostgresInvitationInviterAuthority(row)",
          "invitedById: invitationInviterAuthority.id",
          "invitedByName: invitationInviterAuthority.name",
          "teachers.id::text AS teacher_user_id",
          "const classroomTeacherAuthority = resolvePostgresClassroomTeacherAuthority(row)",
          "teacherId: classroomTeacherAuthority",
          "reviewers.id::text AS reviewer_user_id",
          "const accessReviewReviewerAuthority = resolvePostgresAccessReviewReviewerAuthority(row)",
          "reviewerId: accessReviewReviewerAuthority",
          "audit.external_key",
          "id: row.external_key ?? row.id",
          "WHERE audit.tenant_id = $1",
          "audit.actor_user_id::text AS actor_user_id",
          "const auditActorAuthority = resolvePostgresAuditActorAuthority(row)",
          "actorId: auditActorAuthority.id",
          "actorName: auditActorAuthority.name",
          "COALESCE(users.email::text, duplicate_email_owner.email::text) AS email",
          "duplicate_email_owner.external_key = NULLIF(btrim(users.metadata->>'duplicateEmailOwnerId'), '')",
          "email: resolvePostgresTextAuthority(row.email, \"staff user email\")",
          "resolvePostgresSeatStatusAuthority(row.status)",
          "resolvePostgresStudentAccountStatusAuthority(row.status)",
          "gradeLevel: resolvePostgresTextAuthority(metadata.gradeLevel, \"student grade level\")",
          "classroomId: resolvePostgresTextAuthority(metadata.classroomId, \"student classroom\")",
          "resourcesCreated: resolvePostgresOptionalNumberAuthority(",
          "activeAssignments: resolvePostgresOptionalNumberAuthority(",
          "users.metadata, users.deprovisioned_at",
          "const templateResourceAuthority = storedTemplate.resource",
          "storedTemplate.resourceType ?? templateResourceAuthority?.input?.resourceType",
          "storedTemplate.subject ?? templateResourceAuthority?.input?.subject",
          "storedTemplate.gradeBand ?? templateResourceAuthority?.gradeLevel",
          "const templateResourceTypeAuthority = resolvePostgresTemplateResourceTypeAuthority(",
          "const templateSubjectAuthority = resolvePostgresTemplateSubjectAuthority(",
          "const templateGradeBandAuthority = resolvePostgresTextAuthority(",
          "const templateGovernanceStatusAuthority =",
          "resolvePostgresTemplateGovernanceStatusAuthority(",
          "const templateUsageCountAuthority = resolvePostgresOptionalNumberAuthority(",
          "const templateTagsAuthority = resolvePostgresOptionalStringArraySettingAuthority(",
          "const templateOwnerNameAuthority = resolvePostgresTextAuthority(",
          "version: resolvePostgresPositiveIntegerAuthority(row.current_version, \"template version\")",
          "resourceType: templateResourceTypeAuthority",
          "subject: templateSubjectAuthority",
          "gradeBand: templateGradeBandAuthority",
          "governanceStatus: templateGovernanceStatusAuthority",
          "approved: row.lifecycle_status === \"published\"",
          "usageCount: templateUsageCountAuthority",
          "tags: templateTagsAuthority",
          "resource: templateResourceAuthority",
          "createdAt: isoFrom(row.created_at)",
          "createdById: resolvePostgresReferenceAuthority(row.owner_external_key, \"template owner\")",
          "createdByName: templateOwnerNameAuthority",
          "const resourceTitleAuthority = resolvePostgresTextAuthority(row.title, \"resource title\")",
          "const resourceGradeLevelAuthority = resolvePostgresTextAuthority(",
          "const resourceSubjectAuthority = resolvePostgresResourceSubjectAuthority(row.subject)",
          "const resourceTypeAuthority = resolvePostgresResourceTypeAuthority(row.resource_type)",
          "const resourceCreatedAtAuthority = resolvePostgresTimestampAuthority(",
          "id: row.external_key ?? row.id",
          "title: resourceTitleAuthority",
          "gradeLevel: resourceGradeLevelAuthority",
          "subject: resourceSubjectAuthority",
          "resourceType: resourceTypeAuthority",
          "createdAt: resourceCreatedAtAuthority",
          "const classroomAuthority = resolvePostgresSettingsStringAuthority(",
          "const dueAtAuthority = resolvePostgresTimestampAuthority(row.due_at, \"assignment due date\")",
          "const studentVisibleAuthority = resolvePostgresBooleanSettingAuthority(",
          "const deliveryReadinessAuthority =",
          "resolvePostgresObjectSettingAuthority<Assignment[\"deliveryReadiness\"]>",
          "const studentCompletionRateAuthority = resolvePostgresCompletionRateAuthority(",
          "const resourceAuthority = resolvePostgresEntityAuthority(",
          "const resourceTypeAuthority = resolvePostgresAssignmentResourceType(resourceAuthority)",
          "const organizationUnitAuthority = resolvePostgresConditionalReferenceAuthority(",
          "id: row.external_key ?? row.id",
          "title: resolvePostgresTextAuthority(row.title, \"assignment title\")",
          "status: resolvePostgresAssignmentStatusAuthority(row.status)",
          "deliveryStatus: resolvePostgresAssignmentDeliveryStatusAuthority(row.delivery_status)",
          "classroomId: classroomAuthority",
          "dueAt: dueAtAuthority",
          "studentVisible: studentVisibleAuthority",
          "deliveryReadiness: deliveryReadinessAuthority",
          "studentCompletionRate: studentCompletionRateAuthority",
          "resource: resourceAuthority",
          "resourceType: resourceTypeAuthority",
          "organizationUnitId: organizationUnitAuthority",
          "approvalId: resolvePostgresOptionalStringSettingAuthority(",
          "approvalStatus: resolvePostgresOptionalStringSettingAuthority(",
          "policyDecisionId: resolvePostgresOptionalStringSettingAuthority(",
          "standardIds: resolvePostgresOptionalStringArraySettingAuthority(",
          "rubric: resolvePostgresOptionalObjectSettingAuthority<Assignment[\"rubric\"]>(",
          "lmsSyncStatus: resolvePostgresOptionalStringSettingAuthority(",
          "lmsIntegrationId: resolvePostgresOptionalStringSettingAuthority(",
          "lmsName: resolvePostgresOptionalStringSettingAuthority(",
          "lmsSyncedAt: resolvePostgresOptionalStringSettingAuthority(",
          "lmsExternalUrl: resolvePostgresOptionalStringSettingAuthority(",
          "(assignments.organization_unit_id IS NOT NULL) AS has_organization_unit_reference",
          "const assignmentAuthority = resolvePostgresReferenceAuthority(",
          "const studentAuthority = resolvePostgresReferenceAuthority(",
          "const reviewerAuthority = resolvePostgresConditionalReferenceAuthority(",
          "const studentNameAuthority = resolvePostgresTextAuthority(",
          "const reviewerNameAuthority = resolvePostgresConditionalTextAuthority(",
          "const responseTextAuthority = resolvePostgresConditionalTextAuthority(",
          "const submittedAtAuthority = resolvePostgresConditionalTimestampAuthority(",
          "const reviewedAtAuthority = resolvePostgresConditionalTimestampAuthority(",
          "const scoreAuthority = resolvePostgresConditionalNumberAuthority(",
          "const maxScoreAuthority = resolvePostgresConditionalNumberAuthority(",
          "const feedbackAuthority = resolvePostgresConditionalTextAuthority(",
          "PostgreSQL enterprise submission score authority cannot exceed max score for snapshot hydration.",
          "assignmentId: assignmentAuthority",
          "studentId: studentAuthority",
          "studentName: studentNameAuthority",
          "reviewedById: reviewerAuthority",
          "reviewedByName: reviewerNameAuthority",
          "responseText: responseTextAuthority",
          "submittedAt: submittedAtAuthority",
          "reviewedAt: reviewedAtAuthority",
          "score: scoreAuthority",
          "maxScore: maxScoreAuthority",
          "feedback: feedbackAuthority",
          "returnedAt: status === \"returned\" ? reviewedAtAuthority : undefined",
          "resolvePostgresIntegrationStatusAuthority",
          "resolvePostgresLmsIntegrationNameAuthority",
          "PostgreSQL enterprise integration status authority conflicts with config for snapshot hydration.",
          "function mapIntegration(row: IntegrationRow): LmsIntegration",
          "const status = resolvePostgresIntegrationStatusAuthority(row.status)",
          "name: resolvePostgresLmsIntegrationNameAuthority(config.name)",
          "description: resolvePostgresTextAuthority(",
          "integrations: integrationRows.map(mapIntegration)",
          "resolvePostgresAiSafetyStatusAuthority",
          "resolvePostgresAiSafetyRiskLevelAuthority",
          "resolvePostgresAiModelProviderAuthority",
          "resolvePostgresAiSafetyFlagsAuthority",
          "resolvePostgresPolicyActionAuthority",
          "resolvePostgresPolicyDecisionActorAuthority",
          "resolvePostgresPolicyEffectAuthority",
          "resolvePostgresPolicyEntityTypeAuthority",
          "resolvePostgresStringArrayAuthority",
          "resolvePostgresBooleanAuthority",
          "PostgreSQL enterprise policy decision allowed authority conflicts with effect for snapshot hydration.",
          "PostgreSQL enterprise policy decision approval authority conflicts with effect for snapshot hydration.",
          "PostgreSQL enterprise policy decision actor authority is required for snapshot hydration.",
          "PostgreSQL enterprise policy decision actor name authority is required for snapshot hydration.",
          "PostgreSQL enterprise AI safety resource authority is required",
          "PostgreSQL enterprise AI safety resource title authority is required",
          "mapAiSafetyEvaluation(row, tenantRow.external_key)",
          "mapPolicyDecision(row, tenantRow.external_key)",
          "status: resolvePostgresAiSafetyStatusAuthority(output.status)",
          "jobs.requested_by_user_id::text AS requested_by_user_id",
          "const requesterAuthority = resolvePostgresAiSafetyRequesterAuthority(row)",
          "generatedById: requesterAuthority.id",
          "generatedByName: requesterAuthority.name",
          "resourceId: resolvePostgresReferenceAuthority(",
          "output.resourceId,",
          "resourceTitle: resolvePostgresTextAuthority(",
          "output.resourceTitle,",
          "riskLevel: resolvePostgresAiSafetyRiskLevelAuthority(output.riskLevel)",
          "flags: resolvePostgresAiSafetyFlagsAuthority(output.flags)",
          "teacherReviewRequired: resolvePostgresBooleanAuthority(",
          "modelProvider: resolvePostgresAiModelProviderAuthority(row.provider_key)",
          "action: resolvePostgresPolicyActionAuthority(row.action)",
          "decisions.actor_user_id::text AS actor_user_id",
          "const policyDecisionActorAuthority = resolvePostgresPolicyDecisionActorAuthority(row)",
          "effect,",
          "allowed,",
          "requiresApproval,",
          "requestId: optionalString(context.requestId)",
          "actorId: policyDecisionActorAuthority.id",
          "actorName: policyDecisionActorAuthority.name",
          "entityType: resolvePostgresPolicyEntityTypeAuthority(context.entityType)",
          "entityId: optionalString(context.entityId)",
          "ruleIds: resolvePostgresStringArrayAuthority(",
          "reasons: resolvePostgresStringArrayAuthority(",
          "withPostgresReadTransaction",
          "return withPostgresReadTransaction(async (client) =>"
        ],
        forbiddenTokens: [
          "EXPO_PUBLIC_ENTERPRISE_TENANT_ID",
          "withPostgresTransaction",
          "...baseAssignment",
          "...legacyAssignment",
          "const legacyAssignment =",
          "baseTeacher",
          "baseStudent",
          "const baseTeachers =",
          "const baseStudents =",
          "...base.tenant",
          "base.tenant.",
          "base.email",
          "base.mode",
          "objectSetting(",
          "baseSnapshot.branding",
          "baseSnapshot.exportPolicy",
          "baseSnapshot.launchOperationsPolicy",
          "baseSnapshot.securityPolicy",
          "baseSnapshot.sso",
          "baseSnapshot.compliancePolicies",
          "fallbackPolicies: baseSnapshot",
          "baseSnapshot.analytics",
          "baseSnapshot.customerSuccessPlan",
          "baseSnapshot.implementationSummary",
          "baseSnapshot.launchReadiness",
          "baseSnapshot.planUsage",
          "baseSnapshot.tenantHealth",
          "baseSnapshot.rolePermissions",
          "...baseSnapshot",
          "...operationalSnapshotPatch",
          "resolvePostgresApplicationPolicyRolePermissionsAuthority",
          "baseIntegration",
          "baseIntegrations",
          "baseEvaluation",
          "baseDecision",
          "baseAiSafetyEvaluations",
          "basePolicyDecisions",
          "...output",
          "...legacyDecision",
          "...config",
          "row.external_key ?? metadata.aiSafetyEvaluationId ?? row.external_request_id ?? row.id",
          "optionalString(row.requested_by_external_key) ??",
          "optionalString(output.generatedById)",
          "optionalString(output.generatedByName)",
          "output.resourceId ?? metadata.resourceId",
          "output.resourceTitle ?? metadata.resourceTitle",
          "row.email ?? metadata.originalEmail",
          "studentName: row.student_name ?? \"Unknown student\"",
          "const legacyId = optionalString(metadata.legacyId) ?? row.id",
          "sessionId: legacyId",
          "optionalString(feedback.reviewedByName)",
          "row.external_key ?? context.legacyId ?? legacyDecision.id ?? row.id",
          "const legacyDecision = asRecord(context.legacyDecision)",
          "optionalString(legacyDecision.requestId)",
          "row.actor_external_key ?? legacyDecision.actorId",
          "row.actor_name ?? context.actorName ?? legacyDecision.actorName",
          "context.entityType ?? legacyDecision.entityType",
          "optionalString(legacyDecision.entityId)",
          "actorId: row.actor_external_key ?? optionalString(metadata.legacyActorId) ?? \"system\"",
          "actorName: row.actor_name ?? \"System\"",
          "id: optionalString(metadata.legacyId) ?? row.id",
          "WHERE audit.tenant_id = $1 OR audit.tenant_id IS NULL",
          "function maybeLegacyAuditEntry",
          "metadata.legacyAuditEntry",
          "return legacyAuditEntry"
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
          "requires server-side tenant authority for production PostgreSQL reads",
          "does not trust public frontend tenant identifiers for server-side PostgreSQL reads",
          "fails closed on invalid server-side tenant keys",
          "fails closed instead of falling back to the JSON snapshot root user",
          "fails closed when the PostgreSQL root user has no valid role authority",
          "fails closed instead of falling back to JSON tenant plan",
          "fails closed instead of falling back to JSON tenant status",
          "fails closed instead of falling back to JSON tenant billing status",
          "fails closed instead of falling back to JSON root user workspace mode",
          "fails closed instead of falling back to JSON tenant numeric limits",
          "fails closed instead of falling back to JSON tenant branding settings",
          "fails closed instead of falling back to JSON tenant SSO settings",
          "fails closed instead of falling back to JSON compliance policies when records are absent",
          "fails closed instead of falling back to JSON compliance policies when records are malformed",
          "fails closed instead of falling back to JSON analytics when the operational record is absent",
          "fails closed instead of falling back to JSON tenant health when the operational record is malformed",
          "fails closed instead of falling back to JSON operational collections when a collection is absent",
          "fails closed when the operational-record role matrix is empty",
          "does not spread the JSON base snapshot into PostgreSQL hydration",
          "fails closed instead of falling back to JSON integration status",
          "fails closed instead of falling back to JSON integration name",
          "fails closed instead of falling back to JSON AI safety status",
          "fails closed instead of falling back to JSON AI safety flags",
          "fails closed instead of falling back to AI safety metadata resource identity",
          "fails closed instead of falling back to AI safety metadata resource title",
          "fails closed instead of falling back to AI safety output requester names",
          "fails closed instead of falling back to JSON policy decision action",
          "fails closed instead of falling back to JSON policy decision effect",
          "fails closed instead of falling back to JSON policy decision entity type",
          "fails closed instead of falling back to JSON policy decision booleans",
          "fails closed instead of falling back to JSON policy decision reasons",
          "hydrates legacy policy decision actor metadata when no actor FK exists",
          "hydrates legacy policy decision actor metadata from legacy decision context",
          "preserves explicit system policy decisions when no actor FK or legacy actor exists",
          "fails closed instead of falling back to legacy policy decision actor names",
          "fails closed instead of falling back to default staff roles",
          "fails closed instead of falling back to session metadata roles",
          "fails closed instead of falling back to session metadata user identity",
          "fails closed instead of falling back to invitation metadata inviter identity",
          "fails closed instead of falling back to invitation metadata inviter name",
          "fails closed instead of rendering a classroom with an empty teacher id",
          "fails closed instead of rendering an access review with an empty reviewer id",
          "fails closed instead of falling back to audit metadata actor names",
          "does not use audit metadata actor fallback payloads in PostgreSQL audit hydration",
          "fails closed instead of falling back to JSON template owner identity",
          "fails closed when a cross-tenant template owner fixture loses owner authority",
          "uses PostgreSQL template text authority values",
          "fails closed instead of falling back to JSON template grade band",
          "uses PostgreSQL template positive integer authority values",
          "fails closed instead of falling back to JSON template version",
          "does not fall back to JSON template usage count when authority is absent",
          "fails closed on malformed template usage count authority",
          "does not fall back to JSON template tags when authority is absent",
          "fails closed on malformed template tags authority",
          "fails closed instead of falling back to JSON template resource type",
          "fails closed instead of falling back to JSON template subject",
          "does not use JSON resource content payloads over PostgreSQL resource authority",
          "uses PostgreSQL resource type and subject authority values",
          "fails closed instead of falling back to JSON resource content type",
          "fails closed instead of falling back to JSON resource content subject",
          "fails closed instead of falling back to JSON template governance status",
          "fails closed instead of falling back to JSON assignment status",
          "fails closed instead of falling back to JSON assignment delivery status",
          "fails closed instead of falling back to JSON staff user status",
          "fails closed instead of falling back to JSON student account status",
          "does not spread JSON assignment fallback payloads into PostgreSQL assignment hydration",
          "fails closed when a cross-tenant assignment relationship fixture loses resource or organization authority",
          "does not use JSON teacher/student fallback payloads in PostgreSQL roster hydration",
          "tenant-scopes organization and actor relationship authority",
          "AND parent.tenant_id = unit.tenant_id",
          "AND parent.deleted_at IS NULL",
          "AND org.tenant_id = users.tenant_id",
          "AND org.tenant_id = classrooms.tenant_id",
          "AND org.tenant_id = invitations.tenant_id",
          "AND invited_by.tenant_id = invitations.tenant_id",
          "AND invited_by.deleted_at IS NULL",
          "AND accepted_by.tenant_id = invitations.tenant_id",
          "AND accepted_by.deleted_at IS NULL",
          "AND reviewers.tenant_id = reviews.tenant_id",
          "AND reviewers.deleted_at IS NULL",
          "AND requesters.tenant_id = jobs.tenant_id",
          "AND requesters.deleted_at IS NULL",
          "AND actors.tenant_id = decisions.tenant_id",
          "AND tenants.deleted_at IS NULL",
          "AND users.tenant_id = audit.tenant_id",
          "does not use JSON session metadata fallback payloads in PostgreSQL session hydration",
          "fails closed when a cross-tenant session user fixture loses user authority",
          "AND users.tenant_id = sessions.tenant_id",
          "AND users.deleted_at IS NULL",
          "does not use JSON invitation metadata fallback payloads in PostgreSQL invitation hydration",
          "does not use empty teacher fallback payloads in PostgreSQL classroom hydration",
          "fails closed when a cross-tenant classroom teacher fixture loses teacher authority",
          "AND teachers.tenant_id = classrooms.tenant_id",
          "AND teachers.deleted_at IS NULL",
          "does not use empty reviewer fallback payloads in PostgreSQL access-review hydration",
          "does not use JSON tenant/root-user fallback payloads in PostgreSQL hydration",
          "does not use JSON integration fallback payloads in PostgreSQL integration hydration",
          "does not use JSON AI-safety/policy fallback payloads in PostgreSQL governance hydration",
          "does not use JSON compliance-policy fallback payloads in PostgreSQL governance hydration",
          "does not use JSON operational singleton fallback payloads in PostgreSQL hydration",
          "fails closed instead of falling back to JSON assignment classroom identity",
          "fails closed instead of falling back to JSON assignment due date",
          "fails closed instead of falling back to JSON assignment student visibility",
          "fails closed instead of falling back to JSON assignment delivery readiness",
          "fails closed instead of falling back to JSON assignment student completion rate",
          "does not fall back to JSON assignment approval identity when authority is absent",
          "does not fall back to JSON assignment standards when authority is absent",
          "does not fall back to JSON assignment rubric when authority is absent",
          "fails closed on malformed optional string setting authority",
          "fails closed on malformed optional string-array setting authority",
          "fails closed on malformed optional object setting authority",
          "fails closed instead of falling back to JSON assignment organization-unit identity",
          "fails closed instead of falling back to JSON assignment resource type",
          "fails closed instead of falling back to JSON submission assignment classroom identity",
          "fails closed instead of falling back to JSON submission assignment identity",
          "fails closed instead of falling back to JSON submission student identity",
          "fails closed instead of falling back to JSON submission reviewer identity",
          "does not fall back to JSON submission response text when not required",
          "fails closed instead of falling back to JSON submission response text",
          "fails closed instead of falling back to JSON returned-submission feedback text",
          "fails closed instead of falling back to placeholder submission student names",
          "fails closed instead of falling back to feedback reviewer names",
          "does not use placeholder or feedback fallback names in PostgreSQL submission hydration",
          "fails closed when a cross-tenant submission relationship fixture loses assignment, student, or reviewer authority",
          "does not fall back to JSON submission reviewed-at when not required",
          "fails closed instead of falling back to JSON submission submitted-at",
          "does not fall back to JSON submission score when not required",
          "fails closed instead of falling back to JSON submission score",
          "fails closed instead of falling back to JSON submission max score",
          "fails closed instead of falling back to JSON assignment resource content",
          "fails closed instead of falling back to JSON template resource content",
          "ENTERPRISE_RUNTIME_TENANT_ID",
          "APP_ENV: \"production\"",
          "DEPLOYMENT_TARGET: \"cloudflare\"",
          "NODE_ENV: \"production\"",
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
          "\"BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY\"",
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
          "\"BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY\"",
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
          "splitMigrationSqlStatements",
          "if (migration.noTransaction) {",
          "for (const statement of splitMigrationSqlStatements(sql))",
          "DB_OWNER_ROLE",
          "SET ROLE",
          "RESET ROLE"
        ]
      }
    ]
  },
  {
    file: "server/db/migrate.test.ts",
    title: "Migration runner transaction safety has regression coverage",
    checks: [
      {
        name: "migration-runner-no-transaction-split-tests",
        tokens: [
          "splits no-transaction migrations so concurrent indexes run outside implicit multi-statement transactions",
          "CREATE INDEX CONCURRENTLY",
          "DROP INDEX CONCURRENTLY",
          "RAISE NOTICE 'keeps semicolons inside dollar blocks';",
          "expect(statements).toHaveLength(4)"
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
          "enterpriseJsonStringForPostgres",
          "await withPostgresTransaction(async (transactionClient) =>",
          "await withPostgresTransaction(async (client) =>",
          "await mirrorEnterpriseIdentityStateToPostgres(snapshot, auditLog, client)",
          "await syncEnterpriseGovernanceSnapshotToPostgres(snapshot, client)"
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
          "await withPostgresTransaction(async (client) =>",
          "await mirrorEnterpriseIdentityStateToPostgres(snapshot, auditLog, client)",
          "await syncLearningSnapshot(snapshot, tenantId, client)",
          "await syncEnterpriseGovernanceSnapshotToPostgres(snapshot, client)",
          "await syncEnterpriseOperationalRecordsSnapshotToPostgres(snapshot, client)",
          "maybeMirrorGeneratedResourceToPostgres",
          "await syncAiSafetyEvaluations(client, tenantId, [evaluation])"
        ]
      },
      {
        name: "learning-generated-resource-postgres-auditlog-authority",
        tokens: [
          "auditLog?: AuditLogEntry[]",
          "const auditLogForMirror = auditLog ?? []",
          "await syncAuditLog(client, tenantId, auditLogForMirror)",
          "await upsertResourceMirrorRow(",
          "await syncAiSafetyEvaluations(client, tenantId, [evaluation])"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterprisePostgresAuthoritativeState.ts",
    title: "PostgreSQL-authoritative state adapter prevents production JSON writeback",
    checks: [
      {
        name: "postgres-authoritative-state-adapter",
        tokens: [
          "createPostgresAuthoritativeStateAdapter",
          "enterpriseStateFileFromPostgresSnapshot",
          "loadPostgresAuthoritativeRepositoryState",
          "assertNoEnterprisePostgresMirrorFailures",
          "getPostgresEnterpriseSnapshot",
          "getPostgresEnterpriseAuditLog",
          "replaceSnapshot: (snapshot: EnterpriseSnapshot) => void",
          "replaceSnapshot: (snapshot) => {",
          "updatedAt: new Date().toISOString()",
          "previousAuditIds",
          "auditLog: newAuditLog",
          "await input.persist({"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepositoryKernel.ts",
    title: "Kernel production write helpers use PostgreSQL-authoritative adapters",
    checks: [
      {
        name: "kernel-postgres-authoritative-write-adapters",
        tokens: [
          "shouldUsePostgresAuthoritativeKernelWrites",
          "createPostgresOperationalStateAdapter",
          "createPostgresGovernanceStateAdapter",
          "mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog)",
          "mirrorEnterpriseGovernanceStateToPostgres(snapshot, auditLog)",
          "postgresState?.loadState ?? loadState",
          "postgresState?.updateState ?? updateState"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepositoryKernelPostgresAuthority.test.ts",
    title: "Kernel PostgreSQL-authoritative production writes have unit coverage",
    checks: [
      {
        name: "kernel-postgres-authoritative-write-adapter-tests",
        tokens: [
          "records policy decisions through PostgreSQL governance authority in production",
          "records blocked session attempts through PostgreSQL operational authority in production",
          "records plan limit violations through PostgreSQL operational authority in production",
          "expect(mirrorEnterpriseOperationalStateToPostgres).toHaveBeenCalledTimes(1)",
          "expect(mirrorEnterpriseGovernanceStateToPostgres).toHaveBeenCalledTimes(1)"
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
          "return withPostgresTransaction(async (client) =>",
          "await mirrorEnterpriseGovernanceStateToPostgres(snapshot, auditLog, client)",
          "return syncEnterpriseOperationalRecordsSnapshotToPostgres(snapshot, client)"
        ]
      },
      {
        name: "operational-projection-payload-validation",
        tokens: [
          "assertOperationalRecordPayloadObject",
          "assertOperationalSnapshotMirrorPayloads",
          "assertOperationalRecordsUpsertInput",
          "stable external key",
          "Operational collection",
          "assertOperationalSnapshotMirrorPayloads(snapshot);",
          "assertOperationalRecordsUpsertInput(input);",
          "operationalCollectionRecordTypes.has(row.record_type)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterprisePostgresOperationalRecords.test.ts",
    title: "Operational PostgreSQL projection payload validation has fail-closed unit coverage",
    checks: [
      {
        name: "operational-projection-payload-validation-tests",
        tokens: [
          "accepts the current operational snapshot mirror payload shape",
          "rejects non-array operational collections before mirror writes",
          "rejects primitive operational collection records before mirror writes",
          "rejects operational collection records without stable external keys",
          "rejects primitive operational singleton payloads before mirror writes",
          "rejects public operational upserts with invalid payload objects before transactions",
          "rejects persisted operational read-model payloads without object shape",
          "rejects persisted operational read-model payloads with mismatched stable external keys",
          "assertOperationalSnapshotMirrorPayloads",
          "assertOperationalRecordsUpsertInput"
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
          "importAuditLog(client, state.auditLog, tenantId, counts)",
          "mirrorEnterpriseIdentityStateToPostgres(state.snapshot, state.auditLog, client)",
          "syncEnterpriseOperationalRecordsSnapshotToPostgres(state.snapshot, client)",
          "return result"
        ]
      },
      {
        name: "state-import-validation-before-database-work",
        tokens: [
          "validateEnterpriseStateImportInput",
          "enterpriseStateImportBoundarySchema",
          "enterpriseSnapshotPartitionCoverage",
          "assertImportTenantScope",
          "assertImportTemporalIntegrity",
          "assertImportCreatedTimestamp",
          "assertImportTimestamp",
          "Enterprise state import input is invalid",
          "Enterprise state import tenant scope is invalid",
          "Enterprise state import temporal integrity is invalid",
          "const state = validateEnterpriseStateImportInput(await readStateForImport(stateFilePath));",
          "await migrateToLatest();"
        ]
      },
      {
        name: "state-import-full-snapshot-orphan-reconciliation",
        tokens: [
          "collectSnapshotImportActiveDatabaseIds",
          "function placeholderResourceCreatedAt",
          "snapshot.tenant.contractStartAt",
          "pruneRowsMissingFromFullSnapshotImport",
          "softDeleteRowsMissingFromFullSnapshotImport",
          "UPDATE ${input.tableName}",
          "SET deleted_at = now(), updated_at = now()",
          "AND deleted_at IS NULL",
          "AND NOT (id = ANY($2::uuid[]))",
          "deleted_at = NULL",
          "pruneRowsMissingFromFullSnapshotImport(client, state.snapshot, tenantId)"
        ]
      }
    ]
  },
  {
    file: "server/db/importEnterpriseState.test.ts",
    title: "Enterprise state import validation has fail-closed unit coverage",
    checks: [
      {
        name: "state-import-validation-tests",
        tokens: [
          "accepts the normalized enterprise state shape used by imports",
          "rejects unexpected root import fields before database work",
          "rejects unexpected nested identity fields before projection writes",
          "rejects cross-tenant scoped rows before import migration or transaction work",
          "rejects future snapshot update timestamps before import migration or transaction work",
          "rejects organization-unit updates before creation before import transaction work",
          "rejects session last-seen timestamps before creation before import SQL work",
          "rejects future generated-resource creation timestamps before import SQL work",
          "collects active database ids for full-snapshot import reconciliation",
          "soft-deletes current-state rows missing from a full snapshot import",
          "does not use assignment due dates as placeholder resource creation timestamps",
          "enterprise_audit_log",
          "enterprise_policy_decisions",
          "validateEnterpriseStateImportInput"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseLearningValidation.ts",
    title: "Learning workflows validate assignment, submission, and LMS inputs before state access",
    checks: [
      {
        name: "learning-domain-validation-boundaries",
        tokens: [
          "validateCreateAssignmentInput",
          "validateLearningWorkflowActor",
          "validateUpdateAssignmentDeliveryInput",
          "validateUpsertAssignmentRubricInput",
          "validateCreateStudentSubmissionInput",
          "validateReadStudentAssignmentsInput",
          "validateReviewStudentSubmissionInput",
          "validateSyncAssignmentToLmsInput",
          "validateRetryLmsSyncRunInput",
          "validateHardenEnterpriseLmsReadinessInput",
          "Enterprise assignment creation input is invalid",
          "Enterprise learning workflow actor is invalid",
          "Enterprise assignment delivery input is invalid",
          "Enterprise assignment rubric input is invalid",
          "Enterprise student submission creation input is invalid",
          "Enterprise student assignments read input is invalid",
          "Enterprise student submission review input is invalid",
          "Enterprise LMS assignment sync input is invalid",
          "Enterprise LMS sync retry input is invalid",
          "Enterprise LMS readiness hardening input is invalid",
          "score must be less than or equal to maxScore"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseAssignmentCreation.ts",
    title: "Assignment creation workflow uses validated learning request input",
    checks: [
      {
        name: "assignment-creation-validation-before-state-access",
        tokens: [
          "const request = validateCreateAssignmentInput(input.request);",
          "const actor = validateDirectAssignmentCreationActor(input.actor);",
          "Enterprise assignment creation actor is invalid",
          "const currentState = usePostgresAuthoritativePersistence",
          "(item) => item.id === request.classroomId",
          "resourceId: request.resource.id"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseAssignmentDelivery.ts",
    title: "Assignment delivery workflow uses validated learning request input",
    checks: [
      {
        name: "assignment-delivery-validation-before-state-access",
        tokens: [
          "const request = validateUpdateAssignmentDeliveryInput(input.request);",
          "const currentState = usePostgresAuthoritativePersistence",
          "request,",
          "action: request.action"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseAssignmentRubricNormalization.ts",
    title: "Assignment rubric workflow uses validated learning request input",
    checks: [
      {
        name: "assignment-rubric-validation-before-state-access",
        tokens: [
          "const request = validateUpsertAssignmentRubricInput(input.request);",
          "const actor = validateAssignmentRubricUpsertActor(input.actor);",
          "Enterprise assignment rubric actor is invalid",
          "const currentState = usePostgresAuthoritativePersistence",
          "assignmentRubricRequestedStandardIds(request)",
          "input: request"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseStudentSubmissionNormalization.ts",
    title: "Student submission workflows use validated learning request input",
    checks: [
      {
        name: "student-submission-validation-before-state-access",
        tokens: [
          "const request = validateCreateStudentSubmissionInput(input.request);",
          "const request = validateReviewStudentSubmissionInput(input.request);",
          "const currentState = usePostgresAuthoritativePersistence",
          "request,",
          "returned: request.returnToStudent"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseStudentAssignments.ts",
    title: "Student assignment read workflow validates student id before state and audit work",
    checks: [
      {
        name: "student-assignment-read-validation-before-state-access",
        tokens: [
          "const request = validateReadStudentAssignmentsInput({",
          "studentId: input.studentId",
          "const currentState = await input.dependencies.loadState();",
          "(item) => item.id === request.studentId",
          "request.studentId,"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseLmsSync.ts",
    title: "LMS sync workflows use validated learning request input before state access",
    checks: [
      {
        name: "lms-sync-validation-before-state-access",
        tokens: [
          "const request = validateSyncAssignmentToLmsInput(input.request);",
          "const usePostgresAuthoritativePersistence = assertLmsSyncMutationAuthority({",
          "operation: \"assignment sync\",",
          "const currentState = usePostgresAuthoritativePersistence",
          "const request = validateRetryLmsSyncRunInput(input.request);",
          "operation: \"sync retry\",",
          "persistLmsSyncMutationToPostgres: input.dependencies.persistLmsSyncMutationToPostgres",
          "request,",
          "assignmentId: request.assignmentId",
          "\"assignment.lms_sync.retry\"",
          "\"assignment.lms_synced\""
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseLmsReadinessWorkflow.ts",
    title: "LMS readiness workflows use validated learning request input before state access",
    checks: [
      {
        name: "lms-readiness-validation-before-state-access",
        tokens: [
          "const request = validateHardenEnterpriseLmsReadinessInput(input.request);",
          "function assertLmsReadinessSnapshotTenantScoped",
          "persistLmsReadinessMutationToPostgres?:",
          "function shouldUsePostgresAuthoritativeLmsReadinessHardening",
          "function assertLmsReadinessWorkflowAuthority",
          "function assertLmsReadinessHardeningAuthority",
          "PostgreSQL-authoritative LMS readiness hardening requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "const usePostgresAuthoritativePersistence =",
          "let currentState = usePostgresAuthoritativePersistence || input.baseSnapshot",
          "currentState = usePostgresAuthoritativePersistence || input.baseSnapshot",
          "baseAuditLog?: EnterpriseStateFile[\"auditLog\"];",
          "let evidenceAuditLog = input.baseAuditLog ?? currentState?.auditLog ?? [];",
          "assertLmsReadinessSnapshotTenantScoped(",
          "request.retryFailedRuns !== false",
          "request.syncDeliveredAssignments !== false",
          "request.completeChecklist !== false",
          "const retriedSnapshot = await input.dependencies.retryLmsSyncRun(",
          "const syncedSnapshot = await input.dependencies.syncAssignmentToLms(",
          "const checklistSnapshot = await input.dependencies.updateImplementationChecklistItem(",
          "integrationId: request.integrationId",
          "workflow.snapshot",
          "await input.dependencies.persistLmsReadinessMutationToPostgres!({",
          "evidenceAuditLog = [...auditLog, ...evidenceAuditLog];",
          "finalSnapshot",
          "request"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseAssignmentCreation.test.ts",
    title: "Assignment creation boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "assignment-creation-validation-tests",
        tokens: [
          "rejects malformed assignment creation input before state access",
          "rejects malformed assignment creation actors before state access or policy work",
          "persists production assignment creation through PostgreSQL authority without file state access",
          "requires PostgreSQL authority before production assignment creation state access",
          "loadState should not run for invalid assignment input",
          "loadState should not run for invalid assignment creation actor",
          "Enterprise assignment creation actor is invalid",
          "Production assignment creation must not load JSON state.",
          "Production assignment creation must not mutate JSON state.",
          "PostgreSQL-authoritative assignment creation requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "persistAssignmentCreationToPostgres",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseAssignmentCreation.ts",
    title: "Assignment creation workflow uses PostgreSQL-authoritative production persistence",
    checks: [
      {
        name: "assignment-creation-postgres-authoritative-persistence",
        tokens: [
          "persistAssignmentCreationToPostgres?:",
          "function shouldUsePostgresAuthoritativeAssignmentCreationPersistence",
          "function assertAssignmentCreationPersistenceAuthority",
          "PostgreSQL-authoritative assignment creation requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "const usePostgresAuthoritativePersistence = assertAssignmentCreationPersistenceAuthority({",
          "const currentState = usePostgresAuthoritativePersistence",
          "await input.dependencies.persistAssignmentCreationToPostgres!",
          "input.dependencies.assertTenantScoped(actor, persistedAssignment.tenantId)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseAssignmentDelivery.test.ts",
    title: "Assignment delivery boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "assignment-delivery-validation-tests",
        tokens: [
          "rejects malformed assignment delivery input before state access",
          "persists production assignment delivery through PostgreSQL authority without file state access",
          "requires PostgreSQL authority before production assignment delivery state access",
          "loadState should not run for invalid assignment delivery input",
          "Production assignment delivery must not load JSON state.",
          "Production assignment delivery must not mutate JSON state.",
          "PostgreSQL-authoritative assignment delivery update requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "persistAssignmentDeliveryMutationToPostgres",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseAssignmentDelivery.ts",
    title: "Assignment delivery workflow uses PostgreSQL-authoritative production persistence",
    checks: [
      {
        name: "assignment-delivery-postgres-authoritative-persistence",
        tokens: [
          "persistAssignmentDeliveryMutationToPostgres?:",
          "function shouldUsePostgresAuthoritativeAssignmentDeliveryPersistence",
          "function assertAssignmentDeliveryPersistenceAuthority",
          "PostgreSQL-authoritative assignment delivery update requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "const usePostgresAuthoritativePersistence = assertAssignmentDeliveryPersistenceAuthority({",
          "const currentState = usePostgresAuthoritativePersistence",
          "await input.dependencies.persistAssignmentDeliveryMutationToPostgres!",
          "input.dependencies.assertTenantScoped(input.actor, persistedAssignment.tenantId)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseAssignmentRubricNormalization.test.ts",
    title: "Assignment rubric boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "assignment-rubric-validation-tests",
        tokens: [
          "rejects malformed rubric input before state access",
          "rejects malformed rubric actors before state access or PostgreSQL persistence",
          "persists production assignment rubrics through PostgreSQL authority without file state access",
          "requires PostgreSQL authority before production assignment rubric state access",
          "loadState should not run for invalid rubric input",
          "loadState should not run for invalid rubric actor",
          "Enterprise assignment rubric actor is invalid",
          "Production assignment rubric must not load JSON state.",
          "Production assignment rubric must not mutate JSON state.",
          "PostgreSQL-authoritative assignment rubric upsert requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "persistAssignmentRubricMutationToPostgres",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseAssignmentRubricNormalization.ts",
    title: "Assignment rubric workflow uses PostgreSQL-authoritative production persistence",
    checks: [
      {
        name: "assignment-rubric-postgres-authoritative-persistence",
        tokens: [
          "persistAssignmentRubricMutationToPostgres?:",
          "function shouldUsePostgresAuthoritativeAssignmentRubricPersistence",
          "function assertAssignmentRubricPersistenceAuthority",
          "PostgreSQL-authoritative assignment rubric upsert requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "const usePostgresAuthoritativePersistence = assertAssignmentRubricPersistenceAuthority({",
          "const currentState = usePostgresAuthoritativePersistence",
          "await input.dependencies.persistAssignmentRubricMutationToPostgres!",
          "input.dependencies.assertTenantScoped(actor, persistedAssignment.tenantId)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseStudentSubmissionNormalization.test.ts",
    title: "Student submission boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "student-submission-validation-tests",
        tokens: [
          "rejects malformed student submission creation input before state access",
          "rejects malformed student submission review input before state access",
          "persists production student submission mutations through PostgreSQL authority without file state access",
          "requires PostgreSQL authority before production student submission state access",
          "loadState should not run for invalid submission input",
          "loadState should not run for invalid submission review input",
          "Production student submission must not load JSON state.",
          "Production student submission must not mutate JSON state.",
          "PostgreSQL-authoritative student submission creation requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "persistStudentSubmissionMutationToPostgres",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseStudentSubmissionNormalization.ts",
    title: "Student submission workflows use PostgreSQL-authoritative production persistence",
    checks: [
      {
        name: "student-submission-postgres-authoritative-persistence",
        tokens: [
          "persistStudentSubmissionMutationToPostgres?:",
          "function shouldUsePostgresAuthoritativeStudentSubmissionPersistence",
          "function assertStudentSubmissionPersistenceAuthority",
          "PostgreSQL-authoritative ${input.operation} requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "operation: \"student submission creation\"",
          "operation: \"student submission review\"",
          "const usePostgresAuthoritativePersistence = assertStudentSubmissionPersistenceAuthority({",
          "const currentState = usePostgresAuthoritativePersistence",
          "await input.dependencies.persistStudentSubmissionMutationToPostgres!",
          "input.dependencies.assertTenantScoped(input.actor, persistedSubmission.tenantId)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseStudentAssignments.test.ts",
    title: "Student assignment read boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "student-assignment-read-validation-tests",
        tokens: [
          "rejects malformed student assignment read input before state access",
          "loadState should not run for invalid student assignment read input",
          "studentId: \"../student_escape\\u0000\"",
          "Enterprise student assignments read input is invalid",
          "expect(workflowDependencies.loadState).not.toHaveBeenCalled()",
          "expect(workflowDependencies.applyPolicyDecision).not.toHaveBeenCalled()",
          "expect(workflowDependencies.assertPolicyAllowed).not.toHaveBeenCalled()",
          "expect(workflowDependencies.assertTenantScoped).not.toHaveBeenCalled()",
          "expect(workflowDependencies.updateState).not.toHaveBeenCalled()",
          "expect(workflowDependencies.createAuditLogEntry).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseLmsSync.test.ts",
    title: "LMS sync boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "lms-sync-validation-tests",
        tokens: [
          "rejects malformed direct LMS sync input before state access",
          "rejects malformed LMS sync retry input before state access",
          "persists production direct LMS sync through PostgreSQL authority without file mutation",
          "requires PostgreSQL authority before production LMS sync state access",
          "assignmentId: \"../assignment_unit\"",
          "runId: \"../lms_run_unit\"",
          "tenantId: \"tenant_escape\"",
          "Enterprise LMS assignment sync input is invalid",
          "Enterprise LMS sync retry input is invalid",
          "PostgreSQL-authoritative LMS assignment sync requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "persistLmsSyncMutationToPostgres",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(assertTenantScoped).not.toHaveBeenCalled()",
          "expect(createAuditLogEntry).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseLmsReadinessWorkflow.test.ts",
    title: "LMS readiness boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "lms-readiness-validation-tests",
        tokens: [
          "rejects malformed LMS readiness workflow input before state access",
          "rejects malformed enterprise LMS readiness input before state or evidence work",
          "rejects cross-tenant LMS readiness base snapshots before child mutations",
          "rejects cross-tenant LMS retry snapshots before assignment sync",
          "rejects cross-tenant LMS assignment sync snapshots before checklist completion",
          "rejects cross-tenant LMS checklist snapshots before workflow completion",
          "rejects cross-tenant enterprise LMS final state before evidence packets",
          "persists production enterprise LMS readiness through PostgreSQL authority without file mutation",
          "requires PostgreSQL authority before production LMS readiness state access",
          "completeChecklist: \"yes\"",
          "integrationId: \"../integration_unit\"",
          "note: \"Unsafe\\u0000note\"",
          "tenantId: \"tenant_escape\"",
          "Enterprise LMS readiness hardening input is invalid",
          "PostgreSQL-authoritative LMS readiness hardening requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "persistLmsReadinessMutationToPostgres",
          "Production LMS readiness must not load JSON state.",
          "Production LMS readiness must not mutate JSON state.",
          "cross-tenant LMS readiness baseline rejected",
          "cross-tenant LMS retry snapshot rejected",
          "cross-tenant LMS sync snapshot rejected",
          "cross-tenant LMS checklist snapshot rejected",
          "cross-tenant enterprise LMS final state rejected",
          "expect(dependencies.loadState).not.toHaveBeenCalled()",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(assertTenantScoped).not.toHaveBeenCalled()",
          "expect(dependencies.retryLmsSyncRun).not.toHaveBeenCalled()",
          "expect(dependencies.syncAssignmentToLms).not.toHaveBeenCalled()",
          "expect(dependencies.updateImplementationChecklistItem).not.toHaveBeenCalled()",
          "expect(createAuditLogEntry).not.toHaveBeenCalled()",
          "expect(buildEnterpriseProcurementReadinessPacket).not.toHaveBeenCalled()",
          "expect(buildEnterpriseTrustEvidencePacket).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepositoryLmsSync.ts",
    title: "LMS sync repository uses PostgreSQL-authoritative production learning persistence",
    checks: [
      {
        name: "lms-sync-repository-postgres-authoritative-writer",
        tokens: [
          "mirrorEnterpriseLearningStateToPostgres",
          "isEnterpriseProductionRuntime",
          "shouldUsePostgresEnterpriseState",
          "function shouldUsePostgresAuthoritativeLmsSyncWrites",
          "persistLmsSyncMutationToPostgres: async ({ auditLog, snapshot }) =>",
          "await mirrorEnterpriseLearningStateToPostgres(snapshot, auditLog)",
          "if (shouldUsePostgresAuthoritativeLmsSyncWrites()) {",
          "return snapshot;",
          "return maybeMirrorEnterpriseLearningSnapshotToPostgres(snapshot)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.ts",
    title: "LMS readiness repository uses PostgreSQL-authoritative production learning persistence",
    checks: [
      {
        name: "lms-readiness-repository-postgres-authoritative-writer",
        tokens: [
          "mirrorEnterpriseLearningStateToPostgres",
          "isEnterpriseProductionRuntime",
          "shouldUsePostgresEnterpriseState",
          "function shouldUsePostgresAuthoritativeLmsReadinessWrites",
          "baseAuditLog: shouldUsePostgresAuthoritativeLmsReadinessWrites()",
          "persistLmsReadinessMutationToPostgres: async ({ auditLog, snapshot }) =>",
          "await mirrorEnterpriseLearningStateToPostgres(snapshot, auditLog)",
          "if (shouldUsePostgresAuthoritativeLmsReadinessWrites()) {",
          "return result;",
          "return maybeMirrorEnterpriseOperationalResultToPostgres(result)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseApprovalValidation.ts",
    title: "Approval workflows validate submission and status inputs before state access",
    checks: [
      {
        name: "approval-domain-validation-boundaries",
        tokens: [
          "validateCreateApprovalRequestInput",
          "validateUpdateApprovalStatusInput",
          "Enterprise approval submission input is invalid",
          "Enterprise approval status input is invalid",
          "Approval identifiers must be stable safe identifiers.",
          "templateVersionId is required for template version approval requests."
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseApprovalWorkflow.ts",
    title: "Approval workflows use validated request and status input",
    checks: [
      {
        name: "approval-workflow-validation-before-state-access",
        tokens: [
          "const request = validateCreateApprovalRequestInput(input.request);",
          "const { approvalId, status } = validateUpdateApprovalStatusInput({",
          "persistApprovalSubmissionToPostgres?:",
          "persistApprovalStatusUpdateToPostgres?:",
          "function shouldUsePostgresAuthoritativeApprovalSubmissionPersistence",
          "function assertApprovalSubmissionPersistenceAuthority",
          "function shouldUsePostgresAuthoritativeApprovalStatusPersistence",
          "function assertApprovalStatusPersistenceAuthority",
          "PostgreSQL-authoritative approval submission requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "PostgreSQL-authoritative approval status update requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "const usePostgresAuthoritativePersistence =",
          "const currentState = usePostgresAuthoritativePersistence",
          "await input.dependencies.persistApprovalSubmissionToPostgres!",
          "await input.dependencies.persistApprovalStatusUpdateToPostgres!",
          "(approval) => approval.id === approvalId",
          "resourceId: request.resource.id"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseApprovalWorkflow.test.ts",
    title: "Approval boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "approval-workflow-validation-tests",
        tokens: [
          "rejects malformed approval submission input before state access",
          "rejects malformed approval status input before state access",
          "persists production approval submissions through PostgreSQL authority without file state access",
          "requires PostgreSQL authority before production approval submission state access",
          "persists production approval status updates through PostgreSQL authority without file mutation",
          "requires PostgreSQL authority before production approval status state access",
          "Production approval submission must not load JSON state.",
          "Production approval submission must not mutate JSON state.",
          "PostgreSQL-authoritative approval submission requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "persistApprovalSubmissionToPostgres",
          "Production approval status update must not load JSON state.",
          "Production approval status update must not mutate JSON state.",
          "PostgreSQL-authoritative approval status update requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "persistApprovalStatusUpdateToPostgres",
          "loadState should not run for invalid approval submission input",
          "loadState should not run for invalid approval status input",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepositoryAssignments.ts",
    title: "Assignment repositories use PostgreSQL-authoritative production learning persistence",
    checks: [
      {
        name: "assignment-repository-postgres-authoritative-writer",
        tokens: [
          "mirrorEnterpriseLearningStateToPostgres",
          "isEnterpriseProductionRuntime",
          "shouldUsePostgresEnterpriseState",
          "function shouldUsePostgresAuthoritativeAssignmentWrites",
          "async function persistEnterpriseAssignmentMutationToPostgres",
          "await mirrorEnterpriseLearningStateToPostgres(input.snapshot, input.auditLog)",
          "persistStudentSubmissionMutationToPostgres:",
          "persistAssignmentRubricMutationToPostgres:",
          "persistAssignmentCreationToPostgres: persistEnterpriseAssignmentMutationToPostgres",
          "persistAssignmentDeliveryMutationToPostgres:",
          "persistApprovalSubmissionToPostgres: persistEnterpriseAssignmentMutationToPostgres",
          "if (shouldUsePostgresAuthoritativeAssignmentWrites()) {",
          "if (!shouldUsePostgresAuthoritativeAssignmentWrites()) {",
          "return maybeMirrorEnterpriseLearningSnapshotToPostgres(snapshot)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepositoryAssignments.test.ts",
    title: "Assignment repository PostgreSQL authority has routing coverage",
    checks: [
      {
        name: "assignment-repository-postgres-authoritative-tests",
        tokens: [
          "routes production assignment writes through PostgreSQL authority without mirror fallback",
          "persistStudentSubmissionMutationToPostgres",
          "persistAssignmentRubricMutationToPostgres",
          "persistAssignmentCreationToPostgres",
          "persistAssignmentDeliveryMutationToPostgres",
          "persistApprovalSubmissionToPostgres",
          "mirrorEnterpriseLearningStateToPostgres",
          "maybeMirrorEnterpriseLearningSnapshotToPostgres",
          "expect(mirrorEnterpriseLearningStateToPostgres).toHaveBeenCalledTimes(6)",
          "expect(maybeMirrorEnterpriseLearningSnapshotToPostgres).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepositoryAssignments.ts",
    title: "Approval status repository uses PostgreSQL-authoritative production persistence",
    checks: [
      {
        name: "approval-status-repository-postgres-authoritative-writer",
        tokens: [
          "mirrorEnterpriseOperationalStateToPostgres",
          "isEnterpriseProductionRuntime",
          "shouldUsePostgresEnterpriseState",
          "function shouldUsePostgresAuthoritativeApprovalStatusWrites",
          "persistApprovalStatusUpdateToPostgres: async ({ auditLog, snapshot }) =>",
          "await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog)",
          "if (shouldUsePostgresAuthoritativeApprovalStatusWrites()) {",
          "return snapshot;",
          "return maybeMirrorEnterpriseLearningSnapshotToPostgres(snapshot)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseTemplateValidation.ts",
    title: "Template workflows validate publication, versioning, governance, usage, assignment, and lineage inputs before state access",
    checks: [
      {
        name: "template-domain-validation-boundaries",
        tokens: [
          "validatePublishTemplateInput",
          "validateUseTemplateInput",
          "validateUpdateTemplateGovernanceInput",
          "validateCreateTemplateVersionInput",
          "validateRollbackTemplateVersionInput",
          "validateTemplateAssignmentPipelineInput",
          "validateTemplateLineageTemplateId",
          "Enterprise template publication input is invalid",
          "Enterprise template usage input is invalid",
          "Enterprise template governance input is invalid",
          "Enterprise template version creation input is invalid",
          "Enterprise template rollback input is invalid",
          "Enterprise template assignment input is invalid",
          "Enterprise template lineage input is invalid",
          "lmsIntegrationId requires syncToLms to be true."
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseTemplateLineage.ts",
    title: "Template lineage workflow validates template identifiers before state access",
    checks: [
      {
        name: "template-lineage-validation-before-state-access",
        tokens: [
          "validateTemplateLineageTemplateId",
          "const templateId = validateTemplateLineageTemplateId(input.templateId);",
          "const state = await input.dependencies.loadState();",
          "(item) => item.id === templateId"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseTemplateLineage.test.ts",
    title: "Template lineage boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "template-lineage-validation-tests",
        tokens: [
          "rejects malformed template lineage ids before state access",
          "Template lineage must not load state for malformed ids.",
          "template_unit/../../tenant_escape",
          "expect(loadState).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseTemplatePublication.ts",
    title: "Template publication workflow uses validated request input",
    checks: [
      {
        name: "template-publication-validation-before-state-access",
        tokens: [
          "const request = validatePublishTemplateInput(input.request);",
          "persistTemplatePublicationToPostgres?:",
          "function shouldUsePostgresAuthoritativeTemplatePublicationPersistence",
          "function assertTemplatePublicationPersistenceAuthority",
          "PostgreSQL-authoritative template publication requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "const currentState = usePostgresAuthoritativePersistence",
          "await input.dependencies.persistTemplatePublicationToPostgres!",
          "(item) => item.id === request.approvalId",
          "publishInput: request"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseTemplateVersioning.ts",
    title: "Template version workflows use validated request input",
    checks: [
      {
        name: "template-version-validation-before-state-access",
        tokens: [
          "const request = validateCreateTemplateVersionInput(input.request);",
          "const request = validateRollbackTemplateVersionInput(input.request);",
          "persistTemplateVersionMutationToPostgres?:",
          "function shouldUsePostgresAuthoritativeTemplateVersionPersistence",
          "function assertTemplateVersionPersistenceAuthority",
          "PostgreSQL-authoritative ${input.operation} requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "operation: \"template version creation\"",
          "operation: \"template version rollback\"",
          "const currentState = usePostgresAuthoritativePersistence",
          "await input.dependencies.persistTemplateVersionMutationToPostgres!",
          "(item) => item.id === request.id",
          "(version) => version.id === request.versionId"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseTemplateGovernanceMutation.ts",
    title: "Template governance workflow uses validated request input",
    checks: [
      {
        name: "template-governance-validation-before-state-access",
        tokens: [
          "const request = validateUpdateTemplateGovernanceInput(input.request);",
          "persistTemplateGovernanceUpdateToPostgres?:",
          "function shouldUsePostgresAuthoritativeTemplateGovernancePersistence",
          "function assertTemplateGovernancePersistenceAuthority",
          "PostgreSQL-authoritative template governance update requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "const currentState = usePostgresAuthoritativePersistence",
          "await input.dependencies.persistTemplateGovernanceUpdateToPostgres!",
          "findTemplateOrThrow(baselineSnapshot, request.id)",
          "request,"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseTemplateUsageMutation.ts",
    title: "Template usage workflow uses validated request input",
    checks: [
      {
        name: "template-usage-validation-before-state-access",
        tokens: [
          "const request = validateUseTemplateInput(input.request);",
          "persistTemplateUsageToPostgres?:",
          "function shouldUsePostgresAuthoritativeTemplateUsagePersistence",
          "function assertTemplateUsagePersistenceAuthority",
          "PostgreSQL-authoritative template usage requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "const currentState = usePostgresAuthoritativePersistence",
          "await input.dependencies.persistTemplateUsageToPostgres!",
          "findTemplateOrThrow(baselineSnapshot, request.id)",
          "request,"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseTemplateAssignmentPipeline.ts",
    title: "Template assignment workflow uses validated request input",
    checks: [
      {
        name: "template-assignment-validation-before-state-access",
        tokens: [
          "const request = validateTemplateAssignmentPipelineInput(input.request);",
          "persistTemplateAssignmentCreationToPostgres?:",
          "function shouldUsePostgresAuthoritativeTemplateAssignmentPersistence",
          "function assertTemplateAssignmentPersistenceAuthority",
          "PostgreSQL-authoritative template assignment creation requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "const currentState = usePostgresAuthoritativePersistence",
          "await input.dependencies.persistTemplateAssignmentCreationToPostgres!",
          "(item) => item.id === request.templateId",
          "(item) => item.id === request.classroomId",
          "request,"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseTemplatePublication.test.ts",
    title: "Template publication validation has fail-closed unit coverage",
    checks: [
      {
        name: "template-publication-validation-tests",
        tokens: [
          "rejects malformed template publication input before state access",
          "loadState should not run for invalid template publication input",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseTemplateVersioning.test.ts",
    title: "Template version validation has fail-closed unit coverage",
    checks: [
      {
        name: "template-version-validation-tests",
        tokens: [
          "rejects malformed template version creation input before state access",
          "rejects malformed template rollback input before state access",
          "loadState should not run for invalid template version input",
          "loadState should not run for invalid template rollback input",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseTemplateGovernanceMutation.test.ts",
    title: "Template governance validation has fail-closed unit coverage",
    checks: [
      {
        name: "template-governance-validation-tests",
        tokens: [
          "rejects malformed template governance input before state access",
          "loadState should not run for invalid template governance input",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseTemplateUsageMutation.test.ts",
    title: "Template usage validation has fail-closed unit coverage",
    checks: [
      {
        name: "template-usage-validation-tests",
        tokens: [
          "rejects malformed template usage input before state access",
          "loadState should not run for invalid template usage input",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseTemplateAssignmentPipeline.test.ts",
    title: "Template assignment validation has fail-closed unit coverage",
    checks: [
      {
        name: "template-assignment-validation-tests",
        tokens: [
          "rejects malformed template assignment input before state access",
          "loadState should not run for invalid template assignment input",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepositoryTemplates.ts",
    title: "Template repositories use PostgreSQL-authoritative production learning persistence",
    checks: [
      {
        name: "template-repository-postgres-authoritative-writer",
        tokens: [
          "mirrorEnterpriseLearningStateToPostgres",
          "isEnterpriseProductionRuntime",
          "shouldUsePostgresEnterpriseState",
          "function shouldUsePostgresAuthoritativeTemplateWrites",
          "async function persistEnterpriseTemplateMutationToPostgres",
          "await mirrorEnterpriseLearningStateToPostgres(input.snapshot, input.auditLog)",
          "persistTemplateAssignmentCreationToPostgres:",
          "persistTemplateVersionMutationToPostgres: persistEnterpriseTemplateMutationToPostgres",
          "persistTemplatePublicationToPostgres: persistEnterpriseTemplateMutationToPostgres",
          "persistTemplateUsageToPostgres: persistEnterpriseTemplateMutationToPostgres",
          "persistTemplateGovernanceUpdateToPostgres: persistEnterpriseTemplateMutationToPostgres",
          "if (shouldUsePostgresAuthoritativeTemplateWrites()) {",
          "return maybeMirrorEnterpriseLearningResultToPostgres(result)",
          "return maybeMirrorEnterpriseLearningSnapshotToPostgres(snapshot)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepositoryTemplates.test.ts",
    title: "Template repository PostgreSQL authority has routing coverage",
    checks: [
      {
        name: "template-repository-postgres-authoritative-tests",
        tokens: [
          "routes production template writes through PostgreSQL authority without mirror fallback",
          "persistTemplateAssignmentCreationToPostgres",
          "persistTemplateVersionMutationToPostgres",
          "persistTemplatePublicationToPostgres",
          "persistTemplateUsageToPostgres",
          "persistTemplateGovernanceUpdateToPostgres",
          "mirrorEnterpriseLearningStateToPostgres",
          "maybeMirrorEnterpriseLearningResultToPostgres",
          "maybeMirrorEnterpriseLearningSnapshotToPostgres",
          "expect(mirrorEnterpriseLearningStateToPostgres).toHaveBeenCalledTimes(6)",
          "expect(maybeMirrorEnterpriseLearningResultToPostgres).not.toHaveBeenCalled()",
          "expect(maybeMirrorEnterpriseLearningSnapshotToPostgres).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseOperationsValidation.ts",
    title: "Operational workflows validate curriculum, customer success, checklist, and status inputs before state access",
    checks: [
      {
        name: "operations-domain-validation-boundaries",
        tokens: [
          "validateCreateCurriculumStandardInput",
          "validateUpdateCurriculumStandardInput",
          "validateUpdateCustomerSuccessMilestoneInput",
          "validateUpdateImplementationChecklistItemInput",
          "validateUpdateRosterImportIssueInput",
          "validateUpdateAdminNotificationInput",
          "validateCreateRiskRemediationPlanInput",
          "validateEnterpriseOperationsActor",
          "Enterprise operations actor is invalid",
          "Enterprise curriculum standard input is invalid",
          "Enterprise curriculum standard update input is invalid",
          "Enterprise customer success milestone input is invalid",
          "Enterprise implementation checklist input is invalid",
          "Enterprise roster import issue input is invalid",
          "Enterprise admin notification input is invalid",
          "Enterprise risk remediation plan input is invalid",
          "Risk remediation riskIds must be unique.",
          "Enterprise operations identifiers must be stable safe identifiers.",
          "Enterprise operations text cannot contain unsafe control characters."
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseCurriculumStandardMutation.ts",
    title: "Curriculum standard workflows use validated request input",
    checks: [
      {
        name: "curriculum-standard-validation-before-state-access",
        tokens: [
          "const request = validateCreateCurriculumStandardInput(input.request);",
          "const request = validateUpdateCurriculumStandardInput(input.request);",
          "persistCurriculumStandardMutationToPostgres",
          "function shouldUsePostgresAuthoritativeCurriculumStandardPersistence",
          "function assertCurriculumStandardPersistenceAuthority",
          "PostgreSQL-authoritative curriculum standard ${input.operation} requires a PostgreSQL-backed base snapshot.",
          "PostgreSQL-authoritative curriculum standard persistence is required before curriculum standard ${input.operation} in production.",
          "const usePostgresAuthoritativePersistence =",
          ": await input.dependencies.loadState();",
          "await input.dependencies.persistCurriculumStandardMutationToPostgres!",
          "const code = normalizeCurriculumStandardCode(request.code);",
          "findCurriculumStandardOrThrow(baselineSnapshot, request.id)",
          "standard.id === request.id ? updated : standard"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseCustomerSuccessMutation.ts",
    title: "Customer success workflows use validated request input and PostgreSQL-authoritative production persistence",
    checks: [
      {
        name: "customer-success-milestone-validation-before-state-access",
        tokens: [
          "persistCustomerSuccessMutationToPostgres?:",
          "function shouldUsePostgresAuthoritativeCustomerSuccessMutation",
          "function assertCustomerSuccessMutationAuthority",
          "PostgreSQL-authoritative ${input.operation} requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "const usePostgresAuthoritativePersistence =",
          "await input.dependencies.persistCustomerSuccessMutationToPostgres!",
          "\"tenant.health.reviewed\"",
          "const request = validateUpdateCustomerSuccessMilestoneInput(input.request);",
          "operation: \"customer success milestone update\"",
          "const currentState = usePostgresAuthoritativePersistence",
          "findCustomerSuccessMilestoneOrThrow(baselineSnapshot, request.id)",
          "milestone.id === request.id ? updatedMilestone : milestone",
          "customerSuccessMilestoneUpdatedAuditMetadata(request)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseImplementationChecklistMutation.ts",
    title: "Implementation checklist workflow uses validated request input",
    checks: [
      {
        name: "implementation-checklist-validation-before-state-access",
        tokens: [
          "const request = validateUpdateImplementationChecklistItemInput(input.request);",
          "persistImplementationChecklistUpdateToPostgres?:",
          "function shouldUsePostgresAuthoritativeImplementationChecklistPersistence",
          "function assertImplementationChecklistPersistenceAuthority",
          "PostgreSQL-authoritative implementation checklist update requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "const usePostgresAuthoritativePersistence =",
          "const currentState = usePostgresAuthoritativePersistence",
          "await input.dependencies.persistImplementationChecklistUpdateToPostgres!",
          "findImplementationChecklistItemOrThrow(",
          "request.id",
          "item.id === request.id",
          "implementationChecklistItemUpdatedAuditMetadata({"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseOperationalStatusMutation.ts",
    title: "Operational status workflows use validated actor/request input, tenant authority, and PostgreSQL-authoritative admin notification persistence",
    checks: [
      {
        name: "operational-status-validation-before-state-access",
        tokens: [
          "const request = validateUpdateRosterImportIssueInput(input.request);",
          "const request = validateUpdateAdminNotificationInput(input.request);",
          "const actor = validateOperationalStatusMutationActor(input.actor);",
          "function validateOperationalStatusMutationActor",
          "Enterprise operational status actor is invalid",
          "function assertOperationalStatusSnapshotTenantScoped",
          "Roster import issue base snapshot",
          "Roster import issue baseline snapshot",
          "Roster import issue live snapshot",
          "Persisted roster import issue snapshot",
          "Admin notification base snapshot",
          "Admin notification baseline snapshot",
          "Admin notification live snapshot",
          "Persisted admin notification snapshot",
          "persistRosterImportIssueStatusUpdateToPostgres?: (input: {",
          "persistAdminNotificationStatusUpdateToPostgres?: (input: {",
          "function shouldUsePostgresAuthoritativeRosterImportIssueStatusUpdate",
          "function assertRosterImportIssueStatusUpdateAuthority",
          "PostgreSQL-authoritative roster import issue status update requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "function shouldUsePostgresAuthoritativeAdminNotificationStatusUpdate",
          "function assertAdminNotificationStatusUpdateAuthority",
          "PostgreSQL-authoritative admin notification status update requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "const usePostgresAuthoritativePersistence =",
          "const usePostgresAuthoritativePersistence = assertAdminNotificationStatusUpdateAuthority({",
          "const currentState = usePostgresAuthoritativePersistence",
          "await input.dependencies.persistRosterImportIssueStatusUpdateToPostgres!({",
          "await input.dependencies.persistAdminNotificationStatusUpdateToPostgres!({",
          "findRosterImportIssueOrThrow(baselineSnapshot, request.id)",
          "findAdminNotificationOrThrow(",
          "input.dependencies.assertTenantScoped(actor, issue.tenantId);",
          "input.dependencies.assertTenantScoped(actor, liveIssue.tenantId);",
          "input.dependencies.assertTenantScoped(actor, notification.tenantId);",
          "input.dependencies.assertTenantScoped(actor, liveNotification.tenantId);",
          "item.id === request.id ? updatedIssue : item",
          "item.id === request.id ? updatedNotification : item"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRiskRemediation.ts",
    title: "Risk remediation plan creation uses validated actor/request input, tenant authority, and PostgreSQL-authoritative production persistence",
    checks: [
      {
        name: "risk-remediation-validation-before-state-access",
        tokens: [
          "const request = validateCreateRiskRemediationPlanInput(input.request);",
          "const actor = validateRiskRemediationActor(input.actor);",
          "function validateRiskRemediationActor",
          "Enterprise risk remediation actor is invalid",
          "Risk remediation base snapshot",
          "Risk remediation live snapshot",
          "Persisted risk remediation snapshot",
          "persistRiskRemediationPlanToPostgres?: (input: {",
          "function shouldUsePostgresAuthoritativeRiskRemediationPlanPersistence",
          "function assertPostgresRiskRemediationPersistenceAuthority",
          "PostgreSQL-authoritative risk remediation plan creation requires a PostgreSQL-backed base snapshot.",
          "PostgreSQL-authoritative risk remediation plan creation requires a PostgreSQL persistence adapter.",
          "const usePostgresAuthoritativePersistence = assertPostgresRiskRemediationPersistenceAuthority(input);",
          "await input.dependencies.persistRiskRemediationPlanToPostgres({",
          "assertRiskRemediationSnapshotTenantScoped(",
          "const state = await input.dependencies.updateState((stateToUpdate) => {",
          "planInput: request",
          "note: request.note",
          "\"risk.remediation_plan.created\""
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseCurriculumStandardMutation.test.ts",
    title: "Curriculum standard validation has fail-closed unit coverage",
    checks: [
      {
        name: "curriculum-standard-validation-tests",
        tokens: [
          "rejects malformed curriculum standard creation input before state access",
          "rejects malformed curriculum standard update input before state access",
          "persists production curriculum standard creation through PostgreSQL authority without file mutation",
          "persists production curriculum standard updates through PostgreSQL authority without file mutation",
          "requires a PostgreSQL-backed base snapshot for production curriculum standard creation",
          "requires a PostgreSQL-backed base snapshot for production curriculum standard updates",
          "Production curriculum standard create must not load JSON state.",
          "Production curriculum standard create must not update JSON state.",
          "Production curriculum standard update must not load JSON state.",
          "Production curriculum standard update must not update JSON state.",
          "persistCurriculumStandardMutationToPostgres",
          "loadState should not run for invalid curriculum input",
          "loadState should not run for invalid curriculum update input",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseCustomerSuccessMutation.test.ts",
    title: "Customer success milestone validation has fail-closed unit coverage",
    checks: [
      {
        name: "customer-success-milestone-validation-tests",
        tokens: [
          "rejects malformed customer success milestone input before state access",
          "persists production tenant health reviews through PostgreSQL authority without file mutation",
          "requires PostgreSQL authority before production tenant health review state access",
          "persists production customer success milestone updates through PostgreSQL authority without file mutation",
          "requires PostgreSQL authority before production customer success milestone state access",
          "PostgreSQL-authoritative tenant health review requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "PostgreSQL-authoritative customer success milestone update requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "persistCustomerSuccessMutationToPostgres",
          "Production tenant health review must not load JSON state.",
          "Production customer success milestone update must not load JSON state.",
          "loadState should not run for invalid customer success input",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.ts",
    title: "Customer success repository uses PostgreSQL-authoritative production persistence",
    checks: [
      {
        name: "customer-success-repository-postgres-authoritative-writer",
        tokens: [
          "function shouldUsePostgresAuthoritativeCustomerSuccessWrites",
          "persistCustomerSuccessMutationToPostgres: async ({ auditLog, snapshot }) =>",
          "await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog)",
          "if (shouldUsePostgresAuthoritativeCustomerSuccessWrites()) {",
          "return snapshot;",
          "return maybeMirrorEnterpriseOperationalSnapshotToPostgres(snapshot)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseImplementationChecklistMutation.test.ts",
    title: "Implementation checklist validation has fail-closed unit coverage",
    checks: [
      {
        name: "implementation-checklist-validation-tests",
        tokens: [
          "rejects malformed implementation checklist input before state access",
          "persists production implementation checklist updates through PostgreSQL authority without file mutation",
          "requires PostgreSQL authority before production implementation checklist state access",
          "Production implementation checklist update must not load JSON state.",
          "Production implementation checklist update must not mutate JSON state.",
          "PostgreSQL-authoritative implementation checklist update requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "persistImplementationChecklistUpdateToPostgres",
          "loadState should not run for invalid implementation checklist input",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.ts",
    title: "Implementation checklist repository uses PostgreSQL-authoritative production persistence",
    checks: [
      {
        name: "implementation-checklist-repository-postgres-authoritative-writer",
        tokens: [
          "mirrorEnterpriseOperationalStateToPostgres",
          "isEnterpriseProductionRuntime",
          "shouldUsePostgresEnterpriseState",
          "function shouldUsePostgresAuthoritativeImplementationChecklistWrites",
          "persistImplementationChecklistUpdateToPostgres: async ({ auditLog, snapshot }) =>",
          "await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog)",
          "if (shouldUsePostgresAuthoritativeImplementationChecklistWrites()) {",
          "return snapshot;",
          "return maybeMirrorEnterpriseOperationalSnapshotToPostgres(snapshot)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.ts",
    title: "Admin notification repository uses PostgreSQL-authoritative production persistence",
    checks: [
      {
        name: "admin-notification-repository-postgres-authoritative-writer",
        tokens: [
          "function shouldUsePostgresAuthoritativeAdminNotificationStatusWrites",
          "persistAdminNotificationStatusUpdateToPostgres: async ({ auditLog, snapshot }) =>",
          "await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog)",
          "if (shouldUsePostgresAuthoritativeAdminNotificationStatusWrites()) {",
          "return snapshot;",
          "return maybeMirrorEnterpriseOperationalSnapshotToPostgres(snapshot)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.test.ts",
    title: "Admin notification repository PostgreSQL-authoritative production wiring has unit coverage",
    checks: [
      {
        name: "admin-notification-repository-postgres-authoritative-writer-tests",
        tokens: [
          "routes production admin notification updates through PostgreSQL authority without mirror fallback",
          "Production admin notification updates must not use mirror fallback.",
          "runAdminNotificationStatusUpdateWorkflow",
          "persistAdminNotificationStatusUpdateToPostgres",
          "expect(runAdminNotificationStatusUpdateWorkflow).toHaveBeenCalledTimes(1)",
          "expect(mirrorEnterpriseOperationalStateToPostgres).toHaveBeenCalledTimes(1)",
          "expect(maybeMirrorEnterpriseOperationalSnapshotToPostgres).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseOperationalStatusMutation.test.ts",
    title: "Operational status validation has fail-closed unit coverage",
    checks: [
      {
        name: "operational-status-validation-tests",
        tokens: [
          "rejects malformed roster import issue input before state access",
          "rejects malformed admin notification input before state access",
          "persists production roster import issue updates through PostgreSQL authority without file state access",
          "requires PostgreSQL authority before production roster import issue state access",
          "PostgreSQL-authoritative roster import issue status update requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "persistRosterImportIssueStatusUpdateToPostgres",
          "production roster import issue update must not load JSON state",
          "production roster import issue update must not write JSON state",
          "persists production admin notification updates through PostgreSQL authority without file state access",
          "requires PostgreSQL authority before production admin notification state access",
          "PostgreSQL-authoritative admin notification status update requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "persistAdminNotificationStatusUpdateToPostgres",
          "production admin notification update must not load JSON state",
          "production admin notification update must not write JSON state",
          "loadState should not run for invalid roster issue input",
          "loadState should not run for invalid admin notification input",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()"
        ]
      },
      {
        name: "operational-status-actor-and-tenant-authority-tests",
        tokens: [
          "rejects malformed operational status actors before roster issue state access",
          "Enterprise operational status actor is invalid",
          "rejects cross-tenant roster import issue base snapshots before state access",
          "Roster import issue base snapshot is not scoped to the acting tenant.",
          "rejects cross-tenant persisted production roster import issue snapshots",
          "Persisted roster import issue snapshot is not scoped to the acting tenant.",
          "rejects cross-tenant roster import issue live state before audit or persistence",
          "Roster import issue live snapshot is not scoped to the acting tenant.",
          "rejects malformed operational status actors before admin notification state access",
          "rejects cross-tenant admin notification base snapshots before state access",
          "Admin notification base snapshot is not scoped to the acting tenant.",
          "rejects cross-tenant persisted production admin notification snapshots",
          "Persisted admin notification snapshot is not scoped to the acting tenant.",
          "rejects cross-tenant admin notification live state before audit or persistence",
          "Admin notification live snapshot is not scoped to the acting tenant."
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRiskRemediation.test.ts",
    title: "Risk remediation boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "risk-remediation-validation-tests",
        tokens: [
          "rejects malformed risk remediation plan input before mutation state access",
          "rejects malformed risk remediation actors before mutation state access",
          "rejects cross-tenant base snapshots before risk remediation state mutation",
          "rejects cross-tenant live snapshots before risk remediation audit persistence",
          "persists production risk remediation plans through PostgreSQL authority without JSON state access",
          "rejects cross-tenant persisted production risk remediation snapshots",
          "requires PostgreSQL authority before production risk remediation state access",
          "Production risk remediation must not update JSON state.",
          "PostgreSQL-authoritative risk remediation plan creation requires a PostgreSQL-backed base snapshot.",
          "Enterprise risk remediation actor is invalid",
          "Risk remediation base snapshot is not scoped to the acting tenant.",
          "Risk remediation live snapshot is not scoped to the acting tenant.",
          "Persisted risk remediation snapshot is not scoped to the acting tenant.",
          "persistRiskRemediationPlanToPostgres",
          "includeWatchItems: \"yes\"",
          "note: \"Unsafe\\u0000note\"",
          "notifyOwners: \"no\"",
          "riskIds: [\"../risk_escape\", \"../risk_escape\"]",
          "tenantId: \"tenant_escape\"",
          "Enterprise risk remediation plan input is invalid",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(buildEnterpriseRiskRegister).not.toHaveBeenCalled()",
          "expect(createAuditLogEntry).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.ts",
    title: "Risk remediation repository uses PostgreSQL-authoritative production persistence",
    checks: [
      {
        name: "risk-remediation-repository-postgres-authoritative-writer",
        tokens: [
          "function shouldUsePostgresAuthoritativeRiskRemediationPlanWrites",
          "persistRiskRemediationPlanToPostgres: async ({ auditLog, snapshot }) =>",
          "await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog)",
          "if (shouldUsePostgresAuthoritativeRiskRemediationPlanWrites()) {",
          "return result;",
          "return maybeMirrorEnterpriseOperationalResultToPostgres(result)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.test.ts",
    title: "Risk remediation repository PostgreSQL-authoritative production wiring has unit coverage",
    checks: [
      {
        name: "risk-remediation-repository-postgres-authoritative-writer-tests",
        tokens: [
          "routes production risk remediation plans through PostgreSQL authority without mirror fallback",
          "Production risk remediation must not use mirror fallback.",
          "runRiskRemediationPlanCreationWorkflow",
          "persistRiskRemediationPlanToPostgres",
          "expect(runRiskRemediationPlanCreationWorkflow).toHaveBeenCalledTimes(1)",
          "expect(mirrorEnterpriseOperationalStateToPostgres).toHaveBeenCalledTimes(1)",
          "expect(maybeMirrorEnterpriseOperationalResultToPostgres).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRbacValidation.ts",
    title: "RBAC workflows validate role and permission inputs before state access",
    checks: [
      {
        name: "rbac-domain-validation-boundaries",
        tokens: [
          "validateUpdateUserRolesInput",
          "validateUpdateRolePermissionsInput",
          "Enterprise user roles update input is invalid",
          "Enterprise role permissions update input is invalid",
          "RBAC identifiers must be stable safe identifiers.",
          "At least one permission is required."
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRbacMutation.ts",
    title: "RBAC mutation workflows use validated request input",
    checks: [
      {
        name: "rbac-mutation-validation-before-state-access",
        tokens: [
          "const request = validateUpdateUserRolesInput(input.request);",
          "persistRbacMutationToPostgres?: (input: {",
          "function shouldUsePostgresAuthoritativeRbacPersistence",
          "function assertRbacPersistenceAuthority",
          "PostgreSQL-authoritative ${input.operation} requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "const usePostgresAuthoritativePersistence = assertRbacPersistenceAuthority({",
          "const currentState = input.baseSnapshot || usePostgresAuthoritativePersistence",
          "const request = validateUpdateRolePermissionsInput(input.request);",
          "const permissions = normalizedRolePermissions(request);",
          "const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;",
          "input.dependencies.assertTenantScoped(input.actor, baselineSnapshot.tenant.id);",
          "input.dependencies.assertTenantScoped(input.actor, liveSnapshot.tenant.id);",
          "await input.dependencies.persistRbacMutationToPostgres!({",
          "rolePermissionsUpdatedAuditMetadata(request, permissions)",
          "userRolesAuditMetadata(target.roles)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRbacMutation.test.ts",
    title: "RBAC boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "rbac-mutation-validation-tests",
        tokens: [
          "rejects malformed role permission updates before mutation state access",
          "rejects malformed user role updates before state access",
          "loadState should not run for invalid user roles input",
          "expect(assertTenantScoped).not.toHaveBeenCalled()",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(createAuditLogEntry).not.toHaveBeenCalled()"
        ]
      },
      {
        name: "rbac-role-permissions-tenant-authorization-tests",
        tokens: [
          "rejects cross-tenant role permission base snapshots before state access",
          "cross-tenant role permission baseline rejected",
          "expect(assertTenantScoped).toHaveBeenCalledWith(workflowActor, \"tenant_escape\")",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()",
          "rejects cross-tenant role permission live state before audit or persistence",
          "cross-tenant role permission live state rejected",
          "expect(assertTenantScoped).toHaveBeenNthCalledWith(2, workflowActor, \"tenant_escape\")",
          "expect(createAuditLogEntry).not.toHaveBeenCalled()",
          "expect(liveState.auditLog).toEqual([])"
        ]
      },
      {
        name: "rbac-role-permissions-production-postgres-authority-tests",
        tokens: [
          "updates production role permissions through PostgreSQL authority without file state access",
          "Production RBAC role permission update must not load JSON state.",
          "Production RBAC role permission update must not update JSON state.",
          "persistRbacMutationToPostgres",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(persistRbacMutationToPostgres).toHaveBeenCalledTimes(1)",
          "expect(stateRef.state.snapshot.rolePermissions).toEqual([])"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRosterImport.ts",
    title: "Roster import and sync workflows validate input and use PostgreSQL-authoritative production persistence",
    checks: [
      {
        name: "roster-sync-job-run-validation-before-state-access",
        tokens: [
          "validateRunRosterSyncJobInput",
          "Invalid roster sync job run input",
          "Roster sync job identifiers must be stable safe identifiers.",
          "persistRosterImportToPostgres?: (input: {",
          "persistRosterSyncJobRunToPostgres?: (input: {",
          "persistRosterSyncJobUpsertToPostgres?: (input: {",
          "function shouldUsePostgresAuthoritativeRosterPersistence",
          "function assertRosterPersistenceAuthority",
          "PostgreSQL-authoritative ${input.operation} requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "const request = validateRunRosterSyncJobInput(input.request);",
          "const usePostgresAuthoritativePersistence = assertRosterPersistenceAuthority({",
          "const currentState = usePostgresAuthoritativePersistence",
          "await input.dependencies.persistRosterImportToPostgres!({",
          "await input.dependencies.persistRosterSyncJobUpsertToPostgres!({",
          "await input.dependencies.persistRosterSyncJobRunToPostgres!({",
          "(item) => item.id === request.jobId"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRosterImport.test.ts",
    title: "Roster sync job run boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "roster-sync-job-run-validation-tests",
        tokens: [
          "rejects malformed roster sync job run input before state access",
          "persists production roster imports through PostgreSQL authority without file state access",
          "persists production roster sync job upserts through PostgreSQL authority without file state access",
          "persists production roster sync job runs through PostgreSQL authority without file state access",
          "requires PostgreSQL authority before production roster state access",
          "PostgreSQL-authoritative roster import requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "persistRosterImportToPostgres",
          "persistRosterSyncJobUpsertToPostgres",
          "persistRosterSyncJobRunToPostgres",
          "loadState should not run for invalid roster sync job run input",
          "production roster import must not load JSON state",
          "production roster sync job upsert must not load JSON state",
          "production roster sync job run must not load JSON state",
          "jobId: \"../roster_sync_job\\u0000\"",
          "Invalid roster sync job run input",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(assertTenantScoped).not.toHaveBeenCalled()",
          "expect(createAuditLogEntry).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepositoryRoster.ts",
    title: "Roster repository uses PostgreSQL-authoritative production persistence",
    checks: [
      {
        name: "roster-repository-postgres-authoritative-writer",
        tokens: [
          "function shouldUsePostgresAuthoritativeRosterWrites",
          "persistRosterImportToPostgres: async ({ auditLog, snapshot }) =>",
          "persistRosterSyncJobUpsertToPostgres: async ({ auditLog, snapshot }) =>",
          "persistRosterSyncJobRunToPostgres: async ({ auditLog, snapshot }) =>",
          "persistRosterImportIssueStatusUpdateToPostgres: async ({ auditLog, snapshot }) =>",
          "await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog)",
          "if (shouldUsePostgresAuthoritativeRosterWrites()) {",
          "return result;",
          "return snapshot;"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepositoryRoster.test.ts",
    title: "Roster repository PostgreSQL-authoritative production wiring has unit coverage",
    checks: [
      {
        name: "roster-repository-postgres-authoritative-writer-tests",
        tokens: [
          "routes PostgreSQL-backed roster writes through PostgreSQL authority without mirror fallback",
          "Production roster result writes must not use mirror fallback.",
          "Production roster snapshot writes must not use mirror fallback.",
          "persistEnterpriseRosterImportDeltaToPostgres",
          "persistRosterImportToPostgres",
          "persistRosterSyncJobUpsertToPostgres",
          "persistRosterSyncJobRunToPostgres",
          "persistRosterImportIssueStatusUpdateToPostgres",
          "expect(mirrorEnterpriseOperationalStateToPostgres).toHaveBeenCalledTimes(3)",
          "expect(maybeMirrorEnterpriseOperationalResultToPostgres).not.toHaveBeenCalled()",
          "expect(maybeMirrorEnterpriseOperationalSnapshotToPostgres).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterprisePlanLimitWorkflow.ts",
    title: "Plan limit event workflow validates event payload before state mutation",
    checks: [
      {
        name: "plan-limit-event-validation-before-state-mutation",
        tokens: [
          "validatePlanLimitEventRequest",
          "Enterprise plan limit event input is invalid",
          "Plan limit identifiers must be stable safe identifiers.",
          "Plan limit text cannot contain unsafe control characters.",
          "const request = validatePlanLimitEventRequest(input.request);",
          "request.organizationUnitId",
          "message: request.message",
          "currentValue: request.currentValue",
          "limitValue: request.limitValue",
          "input.dependencies.updateState"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterprisePlanLimitWorkflow.test.ts",
    title: "Plan limit event boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "plan-limit-event-validation-tests",
        tokens: [
          "records valid plan limit events with audit evidence",
          "rejects malformed plan limit event input before state mutation",
          "updateState should not run for invalid plan limit input",
          "message: \"unsafe\\u0000message\"",
          "Enterprise plan limit event input is invalid",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(createAuditLogEntry).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseTenantAdminValidation.ts",
    title: "Tenant-admin roster workflows validate inputs before state access",
    checks: [
      {
        name: "tenant-admin-domain-validation-boundaries",
        tokens: [
          "validateCreateTeacherSeatInput",
          "validateCreateClassroomInput",
          "validateCreateStudentInput",
          "validateCreateOrganizationUnitInput",
          "validateUpdateOrganizationUnitInput",
          "validateTenantAdminActor",
          "Enterprise tenant admin actor is invalid",
          "Enterprise teacher seat creation input is invalid",
          "Enterprise classroom creation input is invalid",
          "Enterprise student account creation input is invalid",
          "Enterprise organization unit creation input is invalid",
          "Enterprise organization unit update input is invalid",
          "Tenant admin text cannot contain unsafe control characters."
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseTeacherSeatMutation.ts",
    title: "Teacher seat workflow uses validated tenant-admin actor/request input and tenant authority",
    checks: [
      {
        name: "teacher-seat-validation-before-state-access",
        tokens: [
          "const request = validateCreateTeacherSeatInput(input.request);",
          "const actor = validateTeacherSeatMutationActor(input.actor);",
          "function validateTeacherSeatMutationActor",
          "Enterprise teacher seat actor is invalid",
          "function assertTeacherSeatSnapshotTenantScoped",
          "function assertTeacherSeatRecordTenantScoped",
          "Teacher seat base snapshot",
          "Teacher seat baseline snapshot",
          "Teacher seat live snapshot",
          "Persisted teacher seat snapshot",
          "Persisted teacher seat invitation",
          "persistTeacherSeatInvitationToPostgres?: (input: {",
          "function shouldUsePostgresAuthoritativeTeacherSeatPersistence",
          "function assertTeacherSeatPersistenceAuthority",
          "PostgreSQL-authoritative teacher seat invitation requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "const usePostgresAuthoritativePersistence = assertTeacherSeatPersistenceAuthority({",
          "const currentState = usePostgresAuthoritativePersistence",
          "assertTeacherEmailAvailable(baselineSnapshot, request.email);",
          "await input.dependencies.persistTeacherSeatInvitationToPostgres!({",
          "assertTeacherSeatSnapshotTenantScoped({",
          "assertTeacherSeatRecordTenantScoped({",
          "teacherInvitedAuditMetadata({",
          "request,"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseClassroomGroupMutation.ts",
    title: "Classroom creation workflow uses validated tenant-admin actor/request input and tenant authority",
    checks: [
      {
        name: "classroom-creation-validation-before-state-access",
        tokens: [
          "const request = validateCreateClassroomInput(input.request);",
          "const actor = validateClassroomGroupMutationActor(input.actor);",
          "function validateClassroomGroupMutationActor",
          "Enterprise classroom group actor is invalid",
          "function assertClassroomGroupSnapshotTenantScoped",
          "function assertClassroomGroupRecordTenantScoped",
          "Classroom group base snapshot",
          "Classroom group baseline snapshot",
          "Classroom group live snapshot",
          "Persisted classroom group snapshot",
          "Persisted classroom group",
          "persistClassroomGroupCreationToPostgres?: (input: {",
          "function shouldUsePostgresAuthoritativeClassroomGroupPersistence",
          "function assertClassroomGroupPersistenceAuthority",
          "PostgreSQL-authoritative classroom group creation requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "const usePostgresAuthoritativePersistence = assertClassroomGroupPersistenceAuthority({",
          "const currentState = usePostgresAuthoritativePersistence",
          "findTeacherSeatOrThrow(baselineSnapshot, request.teacherId)",
          "request.organizationUnitId || teacher.organizationUnitId",
          "await input.dependencies.persistClassroomGroupCreationToPostgres!({",
          "assertClassroomGroupSnapshotTenantScoped({",
          "assertClassroomGroupRecordTenantScoped({",
          "request,"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseStudentAccountMutation.ts",
    title: "Student account workflow uses validated tenant-admin actor/request input and tenant authority",
    checks: [
      {
        name: "student-account-validation-before-state-access",
        tokens: [
          "const request = validateCreateStudentInput(input.request);",
          "const actor = validateStudentAccountMutationActor(input.actor);",
          "function validateStudentAccountMutationActor",
          "Enterprise student account actor is invalid",
          "function assertStudentAccountSnapshotTenantScoped",
          "function assertStudentAccountRecordTenantScoped",
          "Student account base snapshot",
          "Student account baseline snapshot",
          "Student account live snapshot",
          "Persisted student account snapshot",
          "Persisted student account",
          "Persisted student classroom",
          "persistStudentAccountCreationToPostgres?: (input: {",
          "function shouldUsePostgresAuthoritativeStudentAccountPersistence",
          "function assertStudentAccountPersistenceAuthority",
          "PostgreSQL-authoritative student account creation requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "const usePostgresAuthoritativePersistence = assertStudentAccountPersistenceAuthority({",
          "const currentState = usePostgresAuthoritativePersistence",
          "findClassroomOrThrow(baselineSnapshot, request.classroomId)",
          "request.organizationUnitId || classroom.organizationUnitId",
          "await input.dependencies.persistStudentAccountCreationToPostgres!({",
          "assertStudentAccountSnapshotTenantScoped({",
          "assertStudentAccountRecordTenantScoped({",
          "studentCreatedAuditMetadata({"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseOrganizationUnitMutation.ts",
    title: "Organization unit workflows use validated tenant-admin actor/request input and tenant authority",
    checks: [
      {
        name: "organization-unit-validation-before-state-access",
        tokens: [
          "const request = validateCreateOrganizationUnitInput(input.request);",
          "const request = validateUpdateOrganizationUnitInput(input.request);",
          "const actor = validateOrganizationUnitMutationActor(input.actor);",
          "function validateOrganizationUnitMutationActor",
          "Enterprise organization unit actor is invalid",
          "function assertOrganizationUnitSnapshotTenantScoped",
          "function assertOrganizationUnitRecordTenantScoped",
          "Organization unit creation base snapshot",
          "Organization unit creation baseline snapshot",
          "Organization unit creation live snapshot",
          "Persisted organization unit creation snapshot",
          "Persisted organization unit creation record",
          "Organization unit update base snapshot",
          "Organization unit update baseline snapshot",
          "Organization unit update live snapshot",
          "Organization unit update final snapshot",
          "Organization unit update final record",
          "Persisted organization unit update snapshot",
          "Persisted organization unit update record",
          "persistOrganizationUnitMutationToPostgres?: (input: {",
          "function shouldUsePostgresAuthoritativeOrganizationUnitPersistence",
          "function assertOrganizationUnitPersistenceAuthority",
          "PostgreSQL-authoritative organization unit persistence requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "const usePostgresAuthoritativePersistence = assertOrganizationUnitPersistenceAuthority({",
          "const currentState = usePostgresAuthoritativePersistence",
          "findOrganizationUnitOrThrow(baselineSnapshot, request.id)",
          "normalizeOrganizationUnitInput(",
          "await input.dependencies.persistOrganizationUnitMutationToPostgres!({",
          "assertOrganizationUnitSnapshotTenantScoped({",
          "assertOrganizationUnitRecordTenantScoped({",
          "request,"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseTeacherSeatMutation.test.ts",
    title: "Teacher seat boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "teacher-seat-validation-tests",
        tokens: [
          "rejects malformed teacher invite input before state access",
          "rejects malformed teacher invite actors before state access",
          "rejects cross-tenant base snapshots before teacher invite state access",
          "rejects cross-tenant live snapshots before teacher invite audit persistence",
          "rejects cross-tenant persisted production teacher invite snapshots",
          "loadState should not run for invalid teacher invite input",
          "Enterprise teacher seat actor is invalid",
          "Teacher seat base snapshot is not scoped to the acting tenant.",
          "Teacher seat live snapshot is not scoped to the acting tenant.",
          "Persisted teacher seat snapshot is not scoped to the acting tenant.",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseClassroomGroupMutation.test.ts",
    title: "Classroom boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "classroom-validation-tests",
        tokens: [
          "rejects malformed classroom input before state access",
          "rejects malformed classroom actors before state access",
          "rejects cross-tenant base snapshots before classroom state access",
          "rejects cross-tenant live snapshots before classroom audit persistence",
          "rejects cross-tenant persisted production classroom snapshots",
          "loadState should not run for invalid classroom input",
          "Enterprise classroom group actor is invalid",
          "Classroom group base snapshot is not scoped to the acting tenant.",
          "Classroom group live snapshot is not scoped to the acting tenant.",
          "Persisted classroom group snapshot is not scoped to the acting tenant.",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseStudentAccountMutation.test.ts",
    title: "Student account boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "student-account-validation-tests",
        tokens: [
          "rejects malformed student account input before state access",
          "rejects malformed student account actors before state access",
          "rejects cross-tenant base snapshots before student account state access",
          "rejects cross-tenant live snapshots before student account audit persistence",
          "rejects cross-tenant persisted production student account snapshots",
          "rejects cross-tenant persisted production student records",
          "loadState should not run for invalid student account input",
          "Enterprise student account actor is invalid",
          "Student account base snapshot is not scoped to the acting tenant.",
          "Student account live snapshot is not scoped to the acting tenant.",
          "Persisted student account snapshot is not scoped to the acting tenant.",
          "Persisted student account is not scoped to the acting tenant.",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseOrganizationUnitMutation.test.ts",
    title: "Organization unit boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "organization-unit-validation-tests",
        tokens: [
          "rejects malformed organization unit creation input before mutation state access",
          "rejects malformed organization unit creation actors before mutation state access",
          "rejects cross-tenant organization unit creation base snapshots before mutation state access",
          "rejects cross-tenant organization unit creation live snapshots before audit persistence",
          "rejects malformed organization unit update input before state access",
          "rejects malformed organization unit update actors before state access",
          "rejects cross-tenant organization unit update base snapshots before state access",
          "rejects cross-tenant organization unit update live snapshots before audit persistence",
          "rejects cross-tenant persisted production organization unit creation snapshots",
          "rejects cross-tenant persisted production organization unit creation records",
          "rejects cross-tenant persisted production organization unit update snapshots",
          "rejects cross-tenant persisted production organization unit update records",
          "loadState should not run for invalid organization unit update input",
          "Enterprise organization unit actor is invalid",
          "Organization unit creation base snapshot is not scoped to the acting tenant.",
          "Organization unit creation live snapshot is not scoped to the acting tenant.",
          "Organization unit update base snapshot is not scoped to the acting tenant.",
          "Organization unit update live snapshot is not scoped to the acting tenant.",
          "Persisted organization unit creation snapshot is not scoped to the acting tenant.",
          "Persisted organization unit creation record is not scoped to the acting tenant.",
          "Persisted organization unit update snapshot is not scoped to the acting tenant.",
          "Persisted organization unit update record is not scoped to the acting tenant.",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseSsoValidation.ts",
    title: "SSO workflows validate identity-provider inputs before state access",
    checks: [
      {
        name: "sso-domain-validation-boundaries",
        tokens: [
          "validateUpdateSsoInput",
          "validateUpsertSsoClaimMappingInput",
          "validateEvaluateSsoClaimsInput",
          "validateHardenEnterpriseSsoInput",
          "Enterprise SSO configuration input is invalid",
          "Enterprise SSO claim mapping input is invalid",
          "Enterprise SSO claims evaluation input is invalid",
          "Enterprise SSO readiness hardening input is invalid",
          "Owner role cannot be assigned by SSO claim mapping.",
          "SSO claim mapping assigned roles must be unique.",
          "SSO claims payload cannot contain more than 50 claims."
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseSsoConfigurationMutation.ts",
    title: "SSO configuration workflow uses validated request input",
    checks: [
      {
        name: "sso-configuration-validation-before-state-access",
        tokens: [
          "const request = validateUpdateSsoInput(input.request);",
          "loadState: () => Promise<EnterpriseStateFile>;",
          "persistSsoConfigurationUpdateToPostgres?: (input: {",
          "function shouldUsePostgresAuthoritativeSsoConfigurationPersistence",
          "function assertSsoConfigurationPersistenceAuthority",
          "PostgreSQL-authoritative SSO configuration persistence requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "const usePostgresAuthoritativePersistence = assertSsoConfigurationPersistenceAuthority({",
          "const baselineSnapshot = input.baseSnapshot ??",
          "(await input.dependencies.loadState()).snapshot;",
          "input.dependencies.assertTenantScoped(input.actor, baselineSnapshot.tenant.id);",
          "const configuration = buildSsoConfiguration(request);",
          "await input.dependencies.persistSsoConfigurationUpdateToPostgres!({",
          "const state = await input.dependencies.updateState((stateToUpdate) =>",
          "input.dependencies.assertTenantScoped(input.actor, liveSnapshot.tenant.id);",
          "ssoConfigurationUpdatedAuditMetadata(configuration)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseSsoClaimMappingMutation.ts",
    title: "SSO claim mapping workflows use validated request input",
    checks: [
      {
        name: "sso-claim-mapping-validation-before-state-access",
        tokens: [
          "const request = validateUpsertSsoClaimMappingInput(input.request);",
          "const request = validateEvaluateSsoClaimsInput(input.request);",
          "persistSsoClaimMappingUpsertToPostgres?: (input: {",
          "persistSsoClaimsEvaluationToPostgres?: (input: {",
          "function shouldUsePostgresAuthoritativeSsoClaimPersistence",
          "function assertSsoClaimMappingPersistenceAuthority",
          "function assertSsoClaimsEvaluationPersistenceAuthority",
          "PostgreSQL-authoritative SSO claim mapping persistence requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "PostgreSQL-authoritative SSO claims evaluation persistence requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "const usePostgresAuthoritativePersistence = assertSsoClaimMappingPersistenceAuthority({",
          "const usePostgresAuthoritativePersistence = assertSsoClaimsEvaluationPersistenceAuthority({",
          "const currentState = usePostgresAuthoritativePersistence",
          "resolveSsoClaimMappingOrganizationUnit(",
          "await input.dependencies.persistSsoClaimMappingUpsertToPostgres!({",
          "await input.dependencies.persistSsoClaimsEvaluationToPostgres!({",
          "input: request",
          "request.email",
          "request.claims"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseSsoReadiness.ts",
    title: "SSO readiness hardening workflow uses validated request input",
    checks: [
      {
        name: "sso-readiness-validation-before-state-access",
        tokens: [
          "const request = validateHardenEnterpriseSsoInput(input.request);",
          "assertTenantScoped: (actor: Actor, tenantId?: string) => void;",
          "loadState: () => Promise<EnterpriseStateFile>;",
          "persistEnterpriseSsoReadinessToPostgres?:",
          "function shouldUsePostgresAuthoritativeSsoReadinessHardening",
          "function assertSsoReadinessHardeningAuthority",
          "PostgreSQL-authoritative SSO readiness hardening requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "baseAuditLog?: AuditLogEntry[];",
          "const usePostgresAuthoritativePersistence =",
          "const currentState = usePostgresAuthoritativePersistence || input.baseSnapshot",
          "const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;",
          "const baselineAuditLog = usePostgresAuthoritativePersistence",
          "input.dependencies.assertTenantScoped(input.actor, baselineSnapshot.tenant.id);",
          "if (usePostgresAuthoritativePersistence) {",
          "await input.dependencies.persistEnterpriseSsoReadinessToPostgres!",
          "const evidenceAuditLog = [...auditLog, ...baselineAuditLog];",
          "const state = await input.dependencies.updateState((stateToUpdate) =>",
          "input.dependencies.assertTenantScoped(input.actor, liveSnapshot.tenant.id);",
          "request,",
          "normalizeDomain(request.staffEmailDomain)",
          "request.adminGroup?.trim()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.ts",
    title: "SSO readiness writes bind production flows to PostgreSQL authority",
    checks: [
      {
        name: "sso-readiness-repository-postgres-authoritative-writer",
        tokens: [
          "mirrorTenantAdminSnapshotToPostgres",
          "mirrorEnterpriseGovernanceStateToPostgres",
          "syncEnterpriseOperationalRecordsSnapshotToPostgres",
          "function shouldUsePostgresAuthoritativeSsoReadinessWrites",
          "baseAuditLog: shouldUsePostgresAuthoritativeSsoReadinessWrites()",
          "persistEnterpriseSsoReadinessToPostgres: async ({ auditLog, snapshot }) =>",
          "await mirrorTenantAdminSnapshotToPostgres(snapshot, client)",
          "await mirrorEnterpriseGovernanceStateToPostgres(snapshot, auditLog, client)",
          "await syncEnterpriseOperationalRecordsSnapshotToPostgres(snapshot, client)",
          "if (shouldUsePostgresAuthoritativeSsoReadinessWrites()) {",
          "return result;",
          "return maybeMirrorEnterpriseOperationalResultToPostgres(result)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseSsoConfigurationMutation.test.ts",
    title: "SSO configuration boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "sso-configuration-validation-tests",
        tokens: [
          "rejects malformed SSO configuration input before mutation state access",
          "expect(assertTenantScoped).not.toHaveBeenCalled()",
          "expect(loadState).not.toHaveBeenCalled()",
          "updateState should not run for invalid SSO configuration input",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(createAudit).not.toHaveBeenCalled()"
        ]
      },
      {
        name: "sso-configuration-tenant-authorization-tests",
        tokens: [
          "rejects cross-tenant SSO configuration base snapshots before state access",
          "cross-tenant SSO baseline rejected",
          "expect(assertTenantScoped).toHaveBeenCalledWith(actor, \"tenant_escape\")",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()",
          "rejects cross-tenant SSO configuration live state before audit or persistence",
          "cross-tenant SSO live state rejected",
          "expect(assertTenantScoped).toHaveBeenNthCalledWith(2, actor, \"tenant_escape\")",
          "expect(createAudit).not.toHaveBeenCalled()",
          "expect(liveState.snapshot.sso.status).toBe(\"not_connected\")"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseSsoClaimMappingMutation.test.ts",
    title: "SSO claim mapping boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "sso-claim-mapping-validation-tests",
        tokens: [
          "rejects malformed SSO claim mapping upserts before mutation state access",
          "rejects oversized SSO claim evaluations before state access",
          "updateState should not run for invalid SSO claim mapping input",
          "loadState should not run for invalid SSO claims input",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(createAuditLogEntry).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseSsoReadiness.test.ts",
    title: "SSO readiness hardening boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "sso-readiness-validation-tests",
        tokens: [
          "rejects malformed SSO readiness hardening input before mutation state access",
          "persists production SSO readiness through PostgreSQL authority without file mutation",
          "requires PostgreSQL authority before production SSO readiness state access",
          "Production SSO readiness must not load JSON state.",
          "Production SSO readiness must not mutate JSON state.",
          "PostgreSQL-authoritative SSO readiness hardening requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "expect(assertTenantScoped).not.toHaveBeenCalled()",
          "expect(loadState).not.toHaveBeenCalled()",
          "updateState should not run for invalid SSO readiness input",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(createAuditLogEntry).not.toHaveBeenCalled()"
        ]
      },
      {
        name: "sso-readiness-tenant-authorization-tests",
        tokens: [
          "rejects cross-tenant SSO readiness hardening base snapshots before state access",
          "cross-tenant SSO readiness baseline rejected",
          "expect(assertTenantScoped).toHaveBeenCalledWith(actor, \"tenant_escape\")",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()",
          "rejects cross-tenant SSO readiness hardening live state before audit or persistence",
          "cross-tenant SSO readiness live state rejected",
          "expect(assertTenantScoped).toHaveBeenNthCalledWith(2, actor, \"tenant_escape\")",
          "expect(createAuditLogEntry).not.toHaveBeenCalled()",
          "expect(liveState.snapshot.sso.status).toBe(\"not_connected\")"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseIdentityAccessValidation.ts",
    title: "Identity access workflows validate invitation, review, exception, and deprovisioning inputs before state access",
    checks: [
      {
        name: "identity-access-domain-validation-boundaries",
        tokens: [
          "validateCreateEnterpriseInvitationInput",
          "validateAcceptEnterpriseInvitationInput",
          "validateEnterpriseInvitationId",
          "validateCreateEnterpriseDemoSessionInput",
          "validateCreateEnterpriseSsoSessionInput",
          "validateEnterpriseSessionId",
          "validateEnterpriseSessionRequestContext",
          "validateEnterpriseSessionSubject",
          "validateEnterpriseSessionPolicySubject",
          "validateEnterpriseSessionDeviceName",
          "validateBlockedSessionReason",
          "validateBlockedSessionSource",
          "safeSessionSubjectIdSchema",
          "validateDeprovisionEnterpriseUserInput",
          "validateCreateAccessReviewInput",
          "validateCompleteAccessReviewInput",
          "validateHardenEnterpriseAccessReviewInput",
          "validateCreateSessionPolicyExceptionApprovalInput",
          "validateUpdateSessionPolicyExceptionApprovalInput",
          "validateUpsertIdentityProviderDirectorySyncJobInput",
          "validateRunIdentityProviderDirectorySyncJobInput",
          "validateQueueIdentityProviderDirectoryEventInput",
          "validateRetryIdentityProviderDirectoryEventInput",
          "validateRunIdentityProviderDirectoryWebhookInput",
          "validateHardenEnterpriseIdpDirectoryInput",
          "Enterprise invitation creation input is invalid",
          "Enterprise invitation acceptance input is invalid",
          "Enterprise invitation id input is invalid",
          "Enterprise demo session input is invalid",
          "Enterprise SSO session input is invalid",
          "Enterprise session id input is invalid",
          "Enterprise session context is invalid",
          "Enterprise session subject is invalid",
          "Enterprise session policy subject is invalid",
          "Enterprise session device name is invalid",
          "Enterprise blocked session reason is invalid",
          "Enterprise blocked session source is invalid",
          "Enterprise user deprovisioning input is invalid",
          "Enterprise SSO id tokens must be compact JWTs.",
          "Enterprise access review creation input is invalid",
          "Enterprise access review completion input is invalid",
          "Enterprise access review readiness input is invalid",
          "Enterprise session policy exception approval input is invalid",
          "Enterprise session policy exception review input is invalid",
          "Enterprise IdP directory sync job input is invalid",
          "Enterprise IdP directory sync job run input is invalid",
          "Enterprise IdP directory event queue input is invalid",
          "Enterprise IdP directory event retry input is invalid",
          "Enterprise IdP directory webhook input is invalid",
          "Enterprise IdP directory readiness input is invalid",
          "IdP directory staff email domains must be valid DNS hostnames.",
          "IdP directory webhook signatures must be sha256 hex signatures.",
          "Access review periodStart must be before periodEnd.",
          "Identity access text cannot contain unsafe control characters."
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseIdpDirectoryEvents.ts",
    title: "IdP directory sync job upserts validate request input before state access",
    checks: [
      {
        name: "idp-directory-sync-job-upsert-validation-before-state-access",
        tokens: [
          "const request = validateUpsertIdentityProviderDirectorySyncJobInput(input.request);",
          "const currentState = await input.dependencies.loadState();",
          "baselineSnapshot.idpDirectorySyncJobs.find((job) => job.id === request.id)",
          "ensureIdentityProviderDirectorySyncJobInput(request, existingJob);",
          "ensureIdentityProviderDirectorySyncJobInput(request, latestExistingJob);",
          "request,",
          "webhookSecretPreview: input.dependencies.webhookSecretPreview"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseSessionPolicy.ts",
    title: "Session policy core validates session identity and tenant authority before audit mutation",
    checks: [
      {
        name: "session-policy-core-validation-and-tenant-authority",
        tokens: [
          "const sessionContext = validateEnterpriseSessionRequestContext(context);",
          "const sessionSubject = validateEnterpriseSessionSubject(subject);",
          "const normalizedDeviceName = validateEnterpriseSessionDeviceName(deviceName);",
          "const policySubject = validateEnterpriseSessionPolicySubject(subject);",
          "const context = validateEnterpriseSessionRequestContext(input.context);",
          "const reason = validateBlockedSessionReason(input.reason);",
          "const source = validateBlockedSessionSource(input.source);",
          "Cross-tenant blocked session attempt snapshot rejected.",
          "Cross-tenant blocked session attempt state rejected.",
          "function assertSessionPolicyTenantAuthority(input:"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseSessionPolicy.test.ts",
    title: "Session policy core boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "session-policy-core-validation-tests",
        tokens: [
          "rejects malformed session records before returning spoofable identity",
          "New.Teacher@Northview.edu",
          "userId: \"new.teacher@northview.edu\"",
          "validates actor derivation and session policy subjects",
          "rejects malformed blocked session attempts before state or audit work",
          "rejects blocked session attempts for cross-tenant snapshots before state access",
          "rejects blocked session attempts for cross-tenant live state before audit persistence",
          "Enterprise session context is invalid",
          "Enterprise session subject is invalid",
          "Enterprise session device name is invalid",
          "Enterprise session id input is invalid",
          "Enterprise session policy subject is invalid",
          "Enterprise blocked session reason is invalid",
          "Cross-tenant blocked session attempt snapshot rejected.",
          "Cross-tenant blocked session attempt state rejected.",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(createAuditLogEntry).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseIdpDirectoryReadinessWorkflow.ts",
    title: "IdP directory readiness hardening validates request input before state access",
    checks: [
      {
        name: "idp-directory-readiness-validation-before-state-access",
        tokens: [
          "assertTenantScoped: (actor: Actor, tenantId?: string) => void;",
          "const request = validateHardenEnterpriseIdpDirectoryInput(input.request);",
          "function shouldUsePostgresAuthoritativeIdpDirectoryReadinessHardening",
          "function assertIdpDirectoryReadinessHardeningAuthority",
          "PostgreSQL-authoritative IdP directory readiness hardening requires a PostgreSQL-backed base snapshot.",
          "baseAuditLog?: EnterpriseStateFile[\"auditLog\"];",
          "const usePostgresAuthoritativePersistence =",
          "const currentState = usePostgresAuthoritativePersistence || input.baseSnapshot",
          "const baselineSnapshot =",
          "input.baseSnapshot ?? currentState!.snapshot;",
          "input.dependencies.assertTenantScoped(input.actor, baselineSnapshot.tenant.id);",
          "request.providerName?.trim()",
          "request.adapter ??",
          "baselineSnapshot,",
          "request",
          "input.dependencies.assertTenantScoped(input.actor, dryRun.snapshot.tenant.id);",
          "input.dependencies.assertTenantScoped(input.actor, snapshot.tenant.id);",
          "const evidenceAuditLog = input.baseAuditLog ?? currentState?.auditLog ?? [];",
          "if (!usePostgresAuthoritativePersistence) {",
          "input.dependencies.assertTenantScoped(input.actor, latestState.snapshot.tenant.id);",
          "evidenceAuditLog"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseIdpDirectorySyncPreparation.ts",
    title: "IdP directory sync validates request input and binds production persistence before state access",
    checks: [
      {
        name: "idp-directory-sync-production-postgres-validation-before-state-access",
        tokens: [
          "const request = validateRunIdentityProviderDirectorySyncInput(input.request);",
          "persistIdentityProviderDirectorySyncToPostgres?:",
          "function shouldUsePostgresAuthoritativeIdpDirectorySync",
          "function assertIdpDirectorySyncAuthority",
          "PostgreSQL-authoritative IdP directory sync requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "const usePostgresAuthoritativePersistence = assertIdpDirectorySyncAuthority",
          "const currentState = usePostgresAuthoritativePersistence || input.baseSnapshot",
          "const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;",
          "input.dependencies.assertTenantScoped(input.actor, baselineSnapshot.tenant.id);",
          "if (usePostgresAuthoritativePersistence) {",
          "await input.dependencies.persistIdentityProviderDirectorySyncToPostgres!",
          "input.dependencies.assertTenantScoped(input.actor, liveSnapshot.tenant.id);"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepositoryIdpDirectory.ts",
    title: "IdP directory sync writes bind production flows to PostgreSQL authority",
    checks: [
      {
        name: "idp-directory-sync-repository-postgres-authoritative-writer",
        tokens: [
          "mirrorEnterpriseOperationalStateToPostgres",
          "createPostgresAuthoritativeStateAdapter",
          "enterpriseStateFileFromPostgresSnapshot",
          "type PostgresAuthoritativeStateAdapter",
          "isEnterpriseProductionRuntime",
          "shouldUsePostgresEnterpriseState",
          "function shouldUsePostgresAuthoritativeIdpDirectorySyncWrites",
          "function requirePostgresAuthoritativeBaseSnapshot",
          "function createPostgresAuthoritativeOperationalStateAdapter",
          "return createPostgresAuthoritativeStateAdapter({",
          "state: enterpriseStateFileFromPostgresSnapshot({",
          "async function persistIdpDirectoryOperationalMutationToPostgres",
          "await mirrorEnterpriseOperationalStateToPostgres(input.snapshot, input.auditLog)",
          "loadState: postgresState?.loadState ?? loadState",
          "updateState: postgresState?.updateState ?? updateState",
          "postgresState?.replaceSnapshot(syncResult.snapshot)",
          "PostgreSQL-authoritative ${operation} requires a PostgreSQL-backed base snapshot.",
          "IdP directory sync job upsert",
          "IdP directory sync job run",
          "IdP directory webhook processing",
          "IdP directory event retry",
          "if (shouldUsePostgresAuthoritativeIdpDirectorySyncWrites()) {",
          "return result;",
          "return maybeMirrorEnterpriseOperationalResultToPostgres(result)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepositoryIdpDirectory.test.ts",
    title: "IdP directory repository PostgreSQL-authoritative production wiring has unit coverage",
    checks: [
      {
        name: "idp-directory-repository-postgres-authoritative-writer-tests",
        tokens: [
          "routes production IdP directory mutations through PostgreSQL-backed state adapters without JSON or mirror fallback",
          "fails closed before JSON access when production IdP directory mutations lack a PostgreSQL base snapshot",
          "Production IdP directory mutation must not load JSON state.",
          "Production IdP directory mutation must not update JSON state.",
          "Production IdP directory mutations must not use snapshot mirror fallback.",
          "Production IdP directory mutations must not use result mirror fallback.",
          "adapterReplaceSnapshotCalls",
          "vi.doMock(\"./enterprisePostgresAuthoritativeState\"",
          "expect(createPostgresAuthoritativeStateAdapter).toHaveBeenCalledTimes(4)",
          "expect(enterpriseStateFileFromPostgresSnapshot).toHaveBeenCalledTimes(4)",
          "expect(adapterReplaceSnapshotCalls).toHaveLength(3)",
          "stateSnapshot.idpDirectorySyncRuns[0]?.id === \"idp_sync_repo\"",
          "PostgreSQL-authoritative IdP directory sync job upsert requires a PostgreSQL-backed base snapshot.",
          "PostgreSQL-authoritative IdP directory sync job run requires a PostgreSQL-backed base snapshot.",
          "PostgreSQL-authoritative IdP directory event retry requires a PostgreSQL-backed base snapshot.",
          "PostgreSQL-authoritative IdP directory webhook processing requires a PostgreSQL-backed base snapshot.",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(maybeMirrorEnterpriseOperationalSnapshotToPostgres).not.toHaveBeenCalled()",
          "expect(maybeMirrorEnterpriseOperationalResultToPostgres).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.ts",
    title: "IdP directory readiness writes bind production flows to PostgreSQL authority",
    checks: [
      {
        name: "idp-directory-readiness-repository-postgres-authoritative-writer",
        tokens: [
          "function shouldUsePostgresAuthoritativeIdpDirectoryReadinessWrites",
          "baseAuditLog: shouldUsePostgresAuthoritativeIdpDirectoryReadinessWrites()",
          "if (shouldUsePostgresAuthoritativeIdpDirectoryReadinessWrites()) {",
          "return result;",
          "return maybeMirrorEnterpriseOperationalResultToPostgres(result)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseIdpDirectoryEventProcessing.ts",
    title: "IdP directory event run, retry, and webhook workflows validate request input before state access",
    checks: [
      {
        name: "idp-directory-event-processing-validation-before-state-access",
        tokens: [
          "const request = validateRetryIdentityProviderDirectoryEventInput(input.request);",
          "const request = validateRunIdentityProviderDirectorySyncJobInput(input.request);",
          "const eventInput = validateQueueIdentityProviderDirectoryEventInput<Actor>(input.eventInput);",
          "const request = validateRunIdentityProviderDirectorySyncJobInput({",
          "const request = validateRunIdentityProviderDirectoryWebhookInput(input.request);",
          "const currentState = await input.dependencies.loadState();",
          "(item) => item.id === request.eventId",
          "(item) => item.id === request.jobId",
          "jobId: request.jobId",
          "trigger: request.trigger ?? \"manual\"",
          "users: request.users",
          "timestamp: request.timestamp",
          "signature: request.signature"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseIdpDirectoryEventLifecycle.test.ts",
    title: "IdP directory event boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "idp-directory-event-boundary-validation-tests",
        tokens: [
          "rejects malformed IdP sync job upserts before state access",
          "rejects malformed IdP event retry input before state access",
          "rejects malformed IdP sync job run input before state access",
          "rejects malformed IdP sync job run queue input before state write",
          "rejects malformed IdP event queue input before state write",
          "rejects malformed IdP webhook input before state access",
          "loadState should not run for invalid IdP sync job input",
          "loadState should not run for invalid IdP event retry input",
          "loadState should not run for invalid IdP sync job run input",
          "updateState should not run for invalid IdP sync job run queue input",
          "updateState should not run for invalid IdP event queue input",
          "loadState should not run for invalid IdP webhook input",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(createAuditLogEntry).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseIdpDirectoryReadinessWorkflow.test.ts",
    title: "IdP directory readiness boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "idp-directory-readiness-validation-tests",
        tokens: [
          "rejects malformed IdP directory readiness input before state access",
          "rejects cross-tenant IdP directory readiness base snapshots before state access",
          "rejects cross-tenant IdP directory sync snapshots before apply or evidence",
          "rejects cross-tenant IdP directory latest state before procurement evidence",
          "hardens production IdP directory readiness through PostgreSQL child snapshots without file reloads",
          "requires PostgreSQL authority before production IdP directory readiness state access",
          "Production IdP directory readiness must not load JSON state.",
          "PostgreSQL-authoritative IdP directory readiness hardening requires a PostgreSQL-backed base snapshot.",
          "adapter: \"ldap_bind\"",
          "providerName: \"Okta\\u0000Workforce\"",
          "staffEmailDomain: \"unsafe domain\"",
          "tenantId: \"tenant_escape\"",
          "Enterprise IdP directory readiness input is invalid",
          "expect(assertTenantScoped).not.toHaveBeenCalled()",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(defaultIdpDirectoryHardeningUsers).not.toHaveBeenCalled()",
          "expect(identityProviderDirectoryAdapterFromName).not.toHaveBeenCalled()",
          "expect(runIdentityProviderDirectorySync).not.toHaveBeenCalled()",
          "expect(runIdentityProviderDirectorySync).toHaveBeenCalledTimes(1)",
          "expect(runIdentityProviderDirectorySync).toHaveBeenCalledTimes(2)",
          "expect(buildEnterpriseIdpDirectoryReadinessSummary).not.toHaveBeenCalled()",
          "expect(buildEnterpriseProcurementReadinessPacket).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseIdpDirectorySyncPreparation.test.ts",
    title: "IdP directory sync production PostgreSQL authority has fail-closed unit coverage",
    checks: [
      {
        name: "idp-directory-sync-production-postgres-tests",
        tokens: [
          "persists production IdP directory sync through PostgreSQL authority without file mutation",
          "requires PostgreSQL authority before production IdP directory sync state access",
          "Production IdP directory sync must not load JSON state.",
          "Production IdP directory sync must not mutate JSON state.",
          "PostgreSQL-authoritative IdP directory sync requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "persistIdentityProviderDirectorySyncToPostgres",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseLaunchWorkOrderValidation.ts",
    title: "Launch work-order workflows validate batch action inputs before state access",
    checks: [
      {
        name: "launch-work-order-domain-validation-boundaries",
        tokens: [
          "validateDistrictLaunchUnitActionInput",
          "validateCreateLaunchApprovalWorkOrdersInput",
          "validateCreatePolicyViolationWorkOrdersInput",
          "validateUpdateLaunchWorkOrderInput",
          "validateReviewLaunchWorkOrderSlaInput",
          "validateRunLaunchSlaMonitorInput",
          "Enterprise district launch unit action input is invalid",
          "Enterprise launch approval work-order input is invalid",
          "Enterprise policy violation work-order input is invalid",
          "Enterprise launch work-order update input is invalid",
          "Enterprise launch work-order SLA review input is invalid",
          "Enterprise launch SLA monitor input is invalid",
          "Launch work-order identifiers must be stable safe identifiers.",
          "Launch work-order text cannot contain unsafe control characters.",
          "Launch work-order updates require status, priority, owner, or due date change."
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseLaunchWorkOrderFactory.ts",
    title: "Launch work-order creation workflows use validated request input before state access",
    checks: [
      {
        name: "launch-work-order-creation-validation-before-state-access",
        tokens: [
          "const request = validateDistrictLaunchUnitActionInput(input.request);",
          "const request = validateCreateLaunchApprovalWorkOrdersInput(input.request);",
          "const request = validateCreatePolicyViolationWorkOrdersInput(input.request);",
          "const currentState = usePostgresAuthoritativePersistence",
          "persistDistrictLaunchUnitActionToPostgres",
          "function shouldUsePostgresAuthoritativeDistrictLaunchUnitActionPersistence",
          "function assertDistrictLaunchUnitActionPersistenceAuthority",
          "PostgreSQL-authoritative district launch unit action requires a PostgreSQL-backed base snapshot.",
          "PostgreSQL-authoritative district launch unit action persistence is required in production.",
          "await input.dependencies.persistDistrictLaunchUnitActionToPostgres!",
          "persistLaunchWorkOrderCreationToPostgres",
          "function shouldUsePostgresAuthoritativeLaunchWorkOrderCreationPersistence",
          "function assertLaunchWorkOrderCreationPersistenceAuthority",
          "PostgreSQL-authoritative launch work-order ${input.operation} creation requires a PostgreSQL-backed base snapshot.",
          "PostgreSQL-authoritative launch work-order persistence is required before ${input.operation} work-order creation in production.",
          "const usePostgresAuthoritativePersistence =",
          ": await input.dependencies.loadState();",
          "await input.dependencies.persistLaunchWorkOrderCreationToPostgres!",
          "baseAuditLog",
          "organizationUnit.id === request.organizationUnitId",
          "districtLaunchUnitActionNextStatus(request.action)",
          "note: request.note",
          "new Set(request.violationIds?.filter(Boolean) ?? [])"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseLaunchWorkOrderFactory.test.ts",
    title: "Launch work-order boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "launch-work-order-validation-tests",
        tokens: [
          "rejects malformed district launch unit action input before state access",
          "rejects malformed launch approval work-order input before state access",
          "rejects malformed policy violation work-order input before state access",
          "persists production district launch unit actions through PostgreSQL authority without file mutation",
          "requires PostgreSQL authority before production district launch unit actions",
          "persists production launch approval work-order creation through PostgreSQL authority without file mutation",
          "persists production policy violation work-order creation through PostgreSQL authority without file mutation",
          "requires PostgreSQL authority before production launch work-order creation",
          "loadState should not run for invalid district launch input",
          "loadState should not run for invalid approval work-order input",
          "loadState should not run for invalid policy violation work-order input",
          "Production district launch unit action must not load JSON state.",
          "PostgreSQL-authoritative district launch unit action requires a PostgreSQL-backed base snapshot.",
          "PostgreSQL-authoritative district launch unit action persistence is required in production.",
          "persistDistrictLaunchUnitActionToPostgres",
          "district_launch.unit_action",
          "Production approval work-order creation must not load JSON state.",
          "Production policy violation work-order creation must not load JSON state.",
          "PostgreSQL-authoritative launch work-order approval creation requires a PostgreSQL-backed base snapshot.",
          "PostgreSQL-authoritative launch work-order persistence is required before policy_violation work-order creation in production.",
          "persistLaunchWorkOrderCreationToPostgres",
          "launch.approval_work_orders.created",
          "policy.violation.work_orders.created",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseLaunchOperations.ts",
    title: "Launch SLA workflows validate review and monitor input before state access",
    checks: [
      {
        name: "launch-sla-workflow-validation-before-state-access",
        tokens: [
          "const request = validateReviewLaunchWorkOrderSlaInput(input.request);",
          "const request = validateRunLaunchSlaMonitorInput(input.request);",
          "persistLaunchWorkOrderSlaReviewToPostgres",
          "persistLaunchSlaMonitorRunToPostgres",
          "function shouldUsePostgresAuthoritativeLaunchSlaPersistence",
          "function assertLaunchSlaPersistenceAuthority",
          "PostgreSQL-authoritative launch SLA ${input.operation} requires a PostgreSQL-backed base snapshot.",
          "PostgreSQL-authoritative launch SLA persistence is required before launch SLA ${input.operation} in production.",
          "const usePostgresAuthoritativePersistence =",
          ": await input.dependencies.loadState();",
          "await input.dependencies.persistLaunchWorkOrderSlaReviewToPostgres!",
          "await input.dependencies.persistLaunchSlaMonitorRunToPostgres!",
          "const dueSoonHours = request.dueSoonHours ?? policy.dueSoonHours;",
          "request.escalateOverdueHours ?? policy.escalateOverdueHours",
          "...request",
          "const trigger = request.trigger ?? \"manual\";",
          "const note = request.note?.trim() || undefined;"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseLaunchOperations.test.ts",
    title: "Launch SLA workflow boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "launch-sla-workflow-validation-tests",
        tokens: [
          "rejects malformed launch work-order SLA review input before state access",
          "rejects malformed launch SLA monitor input before state access",
          "persists production launch work-order SLA review through PostgreSQL authority without file mutation",
          "persists production launch SLA monitor digest through PostgreSQL authority without file mutation",
          "requires PostgreSQL authority before production launch SLA mutations",
          "dueSoonHours: \"soon\"",
          "escalateOverdueHours: 0",
          "note: \"Unsafe\\u0000SLA review note\"",
          "note: \"Unsafe\\u0000SLA monitor note\"",
          "tenantId: \"tenant_escape\"",
          "trigger: \"external\"",
          "Enterprise launch work-order SLA review input is invalid",
          "Enterprise launch SLA monitor input is invalid",
          "Production launch SLA review must not load JSON state.",
          "Production launch SLA review must not update JSON state.",
          "Production launch SLA monitor must not load JSON state.",
          "Production launch SLA monitor must not update JSON state.",
          "PostgreSQL-authoritative launch SLA review requires a PostgreSQL-backed base snapshot.",
          "PostgreSQL-authoritative launch SLA persistence is required before launch SLA monitor in production.",
          "persistLaunchWorkOrderSlaReviewToPostgres",
          "persistLaunchSlaMonitorRunToPostgres",
          "launch.work_order.sla_reviewed",
          "launch.sla_monitor.run",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(assertTenantScoped).not.toHaveBeenCalled()",
          "expect(reviewLaunchWorkOrderSla).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(createAuditLogEntry).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.ts",
    title: "Launch work-order child updates bind production flows to PostgreSQL operational authority",
    checks: [
      {
        name: "launch-work-order-child-update-repository-postgres-authoritative-writer",
        tokens: [
          "mirrorEnterpriseOperationalStateToPostgres",
          "maybeMirrorEnterpriseOperationalSnapshotToPostgres",
          "isEnterpriseProductionRuntime",
          "shouldUsePostgresEnterpriseState",
          "function shouldUsePostgresAuthoritativePolicyViolationStatusWrites",
          "function shouldUsePostgresAuthoritativePolicyReadinessWrites",
          "function shouldUsePostgresAuthoritativeLaunchWorkOrderUpdateWrites",
          "baseAuditLog: shouldUsePostgresAuthoritativePolicyReadinessWrites()",
          "persistPolicyViolationStatusUpdateToPostgres: async ({ auditLog, snapshot }) =>",
          "persistLaunchWorkOrderUpdateToPostgres: async ({ auditLog, snapshot }) =>",
          "await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog)",
          "if (shouldUsePostgresAuthoritativePolicyViolationStatusWrites()) {",
          "if (shouldUsePostgresAuthoritativePolicyReadinessWrites()) {",
          "if (shouldUsePostgresAuthoritativeLaunchWorkOrderUpdateWrites()) {",
          "return snapshot;",
          "return result;",
          "return maybeMirrorEnterpriseOperationalSnapshotToPostgres(snapshot)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.ts",
    title: "District launch unit action writes bind production flows to PostgreSQL operational authority",
    checks: [
      {
        name: "district-launch-unit-action-repository-postgres-authoritative-writer",
        tokens: [
          "mirrorEnterpriseOperationalStateToPostgres",
          "isEnterpriseProductionRuntime",
          "shouldUsePostgresEnterpriseState",
          "function shouldUsePostgresAuthoritativeDistrictLaunchUnitActionWrites",
          "persistDistrictLaunchUnitActionToPostgres: async ({ auditLog, snapshot }) =>",
          "await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog)",
          "if (shouldUsePostgresAuthoritativeDistrictLaunchUnitActionWrites()) {",
          "return result;",
          "return maybeMirrorEnterpriseOperationalResultToPostgres(result)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.ts",
    title: "Launch work-order creation writes bind production flows to PostgreSQL operational authority",
    checks: [
      {
        name: "launch-work-order-creation-repository-postgres-authoritative-writer",
        tokens: [
          "mirrorEnterpriseOperationalStateToPostgres",
          "isEnterpriseProductionRuntime",
          "shouldUsePostgresEnterpriseState",
          "function shouldUsePostgresAuthoritativeLaunchWorkOrderCreationWrites",
          "persistLaunchWorkOrderCreationToPostgres: async ({ auditLog, snapshot }) =>",
          "await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog)",
          "if (shouldUsePostgresAuthoritativeLaunchWorkOrderCreationWrites()) {",
          "return result;",
          "return maybeMirrorEnterpriseOperationalResultToPostgres(result)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.ts",
    title: "Tenant launch lifecycle writes bind production flows to PostgreSQL operational authority",
    checks: [
      {
        name: "tenant-launch-lifecycle-repository-postgres-authoritative-writer",
        tokens: [
          "mirrorEnterpriseOperationalStateToPostgres",
          "isEnterpriseProductionRuntime",
          "shouldUsePostgresEnterpriseState",
          "function shouldUsePostgresAuthoritativeTenantLaunchSignOffWrites",
          "function shouldUsePostgresAuthoritativeTenantLaunchActivationWrites",
          "baseAuditLog: shouldUsePostgresAuthoritativeTenantLaunchSignOffWrites()",
          "baseAuditLog: shouldUsePostgresAuthoritativeTenantLaunchActivationWrites()",
          "persistTenantLaunchSignOffToPostgres: async ({ auditLog, snapshot }) =>",
          "persistTenantLaunchActivationToPostgres: async ({ auditLog, snapshot }) =>",
          "await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog)",
          "if (shouldUsePostgresAuthoritativeTenantLaunchSignOffWrites()) {",
          "if (shouldUsePostgresAuthoritativeTenantLaunchActivationWrites()) {",
          "return packet;",
          "return snapshot;",
          "return maybeMirrorEnterpriseOperationalSnapshotToPostgres(snapshot)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepositoryLaunchWorkOrders.test.ts",
    title: "Repository launch work-order PostgreSQL writer wiring has unit coverage",
    checks: [
      {
        name: "launch-work-order-creation-repository-postgres-authoritative-writer-tests",
        tokens: [
          "writes production launch approval and policy violation work-order creation through PostgreSQL operational authority without JSON mutation",
          "writes production district launch unit actions through PostgreSQL operational authority without JSON mutation",
          "writes production launch work-order updates and policy violation status updates through PostgreSQL operational authority without JSON mutation",
          "hardens production policy readiness through PostgreSQL child writers without final mirror fallback",
          "writes production tenant launch activation and sign-off through PostgreSQL operational authority without JSON mutation",
          "Production launch work-order creation must not load JSON state.",
          "Production launch work-order creation must not update JSON state.",
          "Production launch work-order creation must not use operational mirror fallback.",
          "Production district launch unit action must not load JSON state.",
          "Production district launch unit action must not update JSON state.",
          "Production district launch unit action must not use operational mirror fallback.",
          "Production launch work-order child updates must not load JSON state.",
          "Production launch work-order child updates must not update JSON state.",
          "Production launch work-order child updates must not use operational snapshot mirror fallback.",
          "Production policy readiness parent must not load JSON state.",
          "Production policy readiness parent must not update JSON state.",
          "Production policy readiness parent must not use operational result mirror fallback.",
          "Production tenant launch lifecycle must not load JSON state.",
          "Production tenant launch lifecycle must not update JSON state.",
          "Production tenant launch lifecycle must not use operational snapshot mirror fallback.",
          "mirrorEnterpriseOperationalStateToPostgres",
          "maybeMirrorEnterpriseOperationalResultToPostgres",
          "maybeMirrorEnterpriseOperationalSnapshotToPostgres",
          "district_launch.unit_action",
          "tenant.launch.activated",
          "tenant.launch.signed_off",
          "launch.work_order.updated",
          "launch.approval_work_orders.created",
          "policy.violation.work_orders.created",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(maybeMirrorEnterpriseOperationalResultToPostgres).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.ts",
    title: "Launch SLA writes bind production flows to PostgreSQL operational authority",
    checks: [
      {
        name: "launch-sla-repository-postgres-authoritative-writer",
        tokens: [
          "mirrorEnterpriseOperationalStateToPostgres",
          "isEnterpriseProductionRuntime",
          "shouldUsePostgresEnterpriseState",
          "function shouldUsePostgresAuthoritativeLaunchSlaWrites",
          "persistLaunchWorkOrderSlaReviewToPostgres: async ({ auditLog, snapshot }) =>",
          "persistLaunchSlaMonitorRunToPostgres: async ({ auditLog, snapshot }) =>",
          "await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog)",
          "if (shouldUsePostgresAuthoritativeLaunchSlaWrites()) {",
          "return result;",
          "return maybeMirrorEnterpriseOperationalResultToPostgres(result)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepositoryLaunchSla.test.ts",
    title: "Repository launch SLA PostgreSQL writer wiring has unit coverage",
    checks: [
      {
        name: "launch-sla-repository-postgres-authoritative-writer-tests",
        tokens: [
          "writes production launch SLA review and monitor through PostgreSQL operational authority without JSON mutation",
          "Production launch SLA mutation must not load JSON state.",
          "Production launch SLA mutation must not update JSON state.",
          "Production launch SLA mutation must not use operational mirror fallback.",
          "mirrorEnterpriseOperationalStateToPostgres",
          "maybeMirrorEnterpriseOperationalResultToPostgres",
          "launch.work_order.sla_reviewed",
          "launch.sla_monitor.run",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(maybeMirrorEnterpriseOperationalResultToPostgres).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseLaunchWorkOrderMutation.ts",
    title: "Launch work-order update workflow uses validated request input before state access",
    checks: [
      {
        name: "launch-work-order-update-validation-before-state-access",
        tokens: [
          "const request = validateUpdateLaunchWorkOrderInput(input.request);",
          "const actor = validateLaunchWorkOrderMutationActor(input.actor);",
          "Launch work-order update base snapshot",
          "Launch work-order update baseline snapshot",
          "const currentState = usePostgresAuthoritativePersistence",
          "persistLaunchWorkOrderUpdateToPostgres",
          "function shouldUsePostgresAuthoritativeLaunchWorkOrderUpdatePersistence",
          "function assertLaunchWorkOrderUpdatePersistenceAuthority",
          "PostgreSQL-authoritative launch work-order update requires a PostgreSQL-backed base snapshot.",
          "PostgreSQL-authoritative launch work-order update persistence is required in production.",
          "Launch work-order update persistence snapshot",
          "Persisted launch work-order update snapshot",
          "const persistedSnapshot = await input.dependencies.persistLaunchWorkOrderUpdateToPostgres!({",
          "Launch work-order update live snapshot",
          "(item) => item.id === request.id",
          "mutation: request",
          "launchWorkOrderUpdatedAuditMetadata({",
          "mutation: request"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseLaunchWorkOrderMutation.test.ts",
    title: "Launch work-order update boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "launch-work-order-update-validation-tests",
        tokens: [
          "rejects malformed launch work order update input before state access",
          "rejects malformed launch work order update actors before state access",
          "Enterprise launch work-order update actor is invalid",
          "rejects cross-tenant launch work order update base snapshots before state access",
          "Launch work-order update base snapshot is not scoped to the acting tenant.",
          "rejects cross-tenant launch work order update live state before audit writes",
          "Launch work-order update live snapshot is not scoped to the acting tenant.",
          "rejects cross-tenant persisted production launch work order update snapshots",
          "Persisted launch work-order update snapshot is not scoped to the acting tenant.",
          "persists production launch work order updates through PostgreSQL authority without file mutation",
          "requires PostgreSQL authority before production launch work order updates",
          "dueAt: \"not-a-date\"",
          "id: \"../launch_work_order_unit\"",
          "Production launch work order update must not load JSON state.",
          "PostgreSQL-authoritative launch work-order update requires a PostgreSQL-backed base snapshot.",
          "PostgreSQL-authoritative launch work-order update persistence is required in production.",
          "persistLaunchWorkOrderUpdateToPostgres",
          "launch.work_order.updated",
          "policy.violation.resolved",
          "expect(dependencies.loadState).not.toHaveBeenCalled()",
          "expect(dependencies.updateState).not.toHaveBeenCalled()",
          "expect(dependencies.createAuditLogEntry).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterprisePolicyValidation.ts",
    title: "Policy workflows validate status and readiness inputs before state access",
    checks: [
      {
        name: "policy-domain-validation-boundaries",
        tokens: [
          "validatePolicyDecisionActor",
          "validatePolicyAction",
          "validatePolicyContext",
          "validatePolicyDecision",
          "validatePolicyViolationId",
          "validateUpdatePolicyViolationStatusInput",
          "validateUpdateCompliancePolicyRuleInput",
          "validateHardenEnterprisePolicyReadinessInput",
          "Enterprise policy decision actor is invalid",
          "Enterprise policy action is invalid",
          "Enterprise policy context is invalid",
          "Enterprise policy decision is invalid",
          "Enterprise policy violation identifier is invalid",
          "Enterprise policy violation status input is invalid",
          "Enterprise compliance policy rule input is invalid",
          "Enterprise policy readiness hardening input is invalid",
          "Policy identifiers must be stable safe identifiers.",
          "Policy timestamp must be a valid ISO datetime.",
          "Policy text cannot contain unsafe control characters."
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterprisePolicyDecision.ts",
    title: "Policy decision core validates action context and tenant authority before state mutation",
    checks: [
      {
        name: "policy-decision-core-validation-and-tenant-authority",
        tokens: [
          "function canonicalPolicyDecisionActor(actor: PolicyDecisionActor): PolicyDecisionActor",
          "const policyActor = validatePolicyDecisionActor(canonicalPolicyDecisionActor(input.actor));",
          "const policyAction = validatePolicyAction(input.action);",
          "const policyContext = validatePolicyContext(input.context);",
          "const currentState = await input.dependencies.loadState();",
          "Cross-tenant policy decision state access rejected.",
          "const policyDecision = validatePolicyDecision(input.decision);",
          "Cross-tenant policy decision write rejected.",
          "Cross-tenant policy decision state rejected.",
          "createPolicyViolation(policyDecision, currentState.snapshot)",
          "function assertPolicyTenantAuthority(input:"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterprisePolicyDecision.test.ts",
    title: "Policy decision core boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "policy-decision-core-validation-tests",
        tokens: [
          "rejects malformed policy actions before state access",
          "rejects cross-tenant live state before policy decision writes",
          "rejects externally supplied cross-tenant policy decisions before state mutation",
          "resource.delete",
          "Enterprise policy action is invalid",
          "Cross-tenant policy decision state access rejected.",
          "Cross-tenant policy decision write rejected.",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseCompliancePolicyMutation.ts",
    title: "Compliance policy rule updates use validated actor/request input and PostgreSQL-authoritative production persistence",
    checks: [
      {
        name: "compliance-policy-rule-validation-before-state-access",
        tokens: [
          "const request = validateUpdateCompliancePolicyRuleInput(input.request);",
          "const actor = validateCompliancePolicyRuleUpdateActor(input.actor);",
          "function validateCompliancePolicyRuleUpdateActor",
          "Enterprise compliance policy rule actor is invalid",
          "function assertCompliancePolicyRuleSnapshotTenantScoped",
          "Compliance policy rule base snapshot",
          "Compliance policy rule baseline snapshot",
          "Compliance policy rule live snapshot",
          "Persisted compliance policy rule snapshot",
          "persistCompliancePolicyRuleUpdateToPostgres?: (input: {",
          "function shouldUsePostgresAuthoritativeCompliancePolicyRuleUpdate",
          "function assertCompliancePolicyRuleUpdateAuthority",
          "PostgreSQL-authoritative compliance policy rule update requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "const usePostgresAuthoritativePersistence = assertCompliancePolicyRuleUpdateAuthority({",
          "const currentState = usePostgresAuthoritativePersistence",
          "await input.dependencies.persistCompliancePolicyRuleUpdateToPostgres!({",
          "(rule) => rule.id === request.id",
          "input.dependencies.assertTenantScoped(actor, existingRule.tenantId);",
          "input.dependencies.assertTenantScoped(actor, liveRule.tenantId);",
          "const organizationUnitIds = normalizedOrganizationUnitIds(request);",
          "request,",
          "rule.id === request.id ? updatedRule : rule"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseCompliancePolicyMutation.test.ts",
    title: "Compliance policy rule update boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "compliance-policy-rule-validation-tests",
        tokens: [
          "rejects malformed compliance policy rule input before state access",
          "id: \"../policy_rule_unit\"",
          "effect: \"permit\"",
          "effectiveAt: \"tomorrow\"",
          "changeSummary: \"Escalate\\u0000access.\"",
          "tenantId: \"tenant_escape\"",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(createAuditLogEntry).not.toHaveBeenCalled()"
        ]
      },
      {
        name: "compliance-policy-rule-actor-and-tenant-authority-tests",
        tokens: [
          "rejects malformed compliance policy actors before state access",
          "Enterprise compliance policy rule actor is invalid",
          "loadState should not run for invalid compliance policy actor",
          "rejects cross-tenant compliance policy rule base snapshots before state access",
          "Compliance policy rule base snapshot is not scoped to the acting tenant.",
          "expect(assertTenantScoped).not.toHaveBeenCalled()",
          "rejects cross-tenant persisted production compliance policy rule snapshots",
          "Persisted compliance policy rule snapshot is not scoped to the acting tenant.",
          "rejects cross-tenant compliance policy rule live state before audit or persistence",
          "Compliance policy rule live snapshot is not scoped to the acting tenant."
        ]
      },
      {
        name: "compliance-policy-rule-postgres-authoritative-tests",
        tokens: [
          "persists production compliance policy rule updates through PostgreSQL authority without file state access",
          "production compliance policy update must not load JSON state",
          "production compliance policy update must not write JSON state",
          "persistCompliancePolicyRuleUpdateToPostgres",
          "expect(persistCompliancePolicyRuleUpdateToPostgres).toHaveBeenCalledTimes(1)",
          "requires PostgreSQL authority before production compliance policy rule state access",
          "PostgreSQL-authoritative compliance policy rule update requires a PostgreSQL-backed base snapshot and persistence dependency."
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterprisePolicyViolationWorkflow.ts",
    title: "Policy violation workflows use validated actor/request input, tenant authority, and PostgreSQL-authoritative production persistence before state access",
    checks: [
      {
        name: "policy-violation-validation-before-state-access",
        tokens: [
          "const violationId = validatePolicyViolationId(input.violationId);",
          "const request = validateUpdatePolicyViolationStatusInput(input.request);",
          "const actor = validatePolicyViolationWorkflowActor(input.actor);",
          "function validatePolicyViolationWorkflowActor",
          "Enterprise policy violation workflow actor is invalid",
          "function assertPolicyViolationStatusSnapshotTenantScoped",
          "Policy violation status base snapshot",
          "Policy violation status baseline snapshot",
          "Policy violation status live snapshot",
          "Persisted policy violation status snapshot",
          "const currentState = usePostgresAuthoritativePersistence",
          "persistPolicyViolationStatusUpdateToPostgres",
          "function shouldUsePostgresAuthoritativePolicyViolationStatusPersistence",
          "function assertPolicyViolationStatusPersistenceAuthority",
          "PostgreSQL-authoritative policy violation status update requires a PostgreSQL-backed base snapshot.",
          "PostgreSQL-authoritative policy violation status update persistence is required in production.",
          "const persistedSnapshot =",
          "(item) => item.id === violationId",
          "input.dependencies.assertTenantScoped(actor, violation.tenantId);",
          "input.dependencies.assertTenantScoped(actor, liveViolation.tenantId);",
          "assertPolicyViolationStatusUpdateAllowed(violation, request)",
          "updatedPolicyViolation(item, request, actor, updatedAt)",
          "const request = validateHardenEnterprisePolicyReadinessInput(input.request);",
          "const note = request.note?.trim() || defaultPolicyReadinessNote(actor);",
          "baseAuditLog?: AuditLogEntry[];",
          "function shouldUsePostgresAuthoritativePolicyReadinessHardening",
          "function assertPolicyReadinessHardeningAuthority",
          "PostgreSQL-authoritative policy readiness hardening requires a PostgreSQL-backed base snapshot.",
          "const usePostgresAuthoritativePersistence =",
          "function assertPolicyReadinessSnapshotTenantScoped",
          "input.baseSnapshot ?? (await input.dependencies.loadState()).snapshot;",
          "assertPolicyReadinessSnapshotTenantScoped(",
          "createPolicyViolationWorkOrders(",
          "usePostgresAuthoritativePersistence ? baselineSnapshot : input.baseSnapshot",
          "const createdSnapshot = createdResult.snapshot ?? baselineSnapshot;",
          "if (usePostgresAuthoritativePersistence) {",
          "let currentSnapshot = createdSnapshot;",
          "const evidenceAuditLog = input.baseAuditLog ?? [];",
          "assertPolicyReadinessSnapshotTenantScoped(",
          "assertPolicyReadinessSnapshotTenantScoped(",
          "input.dependencies,",
          "updatedSnapshot",
          "finalState.snapshot"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterprisePolicyViolationWorkflow.test.ts",
    title: "Policy violation boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "policy-violation-validation-tests",
        tokens: [
          "rejects malformed policy violation status input before state access",
          "rejects malformed policy violation actors before status state access",
          "rejects cross-tenant policy violation status base snapshots before state access",
          "Policy violation status base snapshot is not scoped to the acting tenant.",
          "rejects cross-tenant persisted production policy violation status snapshots",
          "Persisted policy violation status snapshot is not scoped to the acting tenant.",
          "rejects cross-tenant policy violation status live state before audit or persistence",
          "Policy violation status live snapshot is not scoped to the acting tenant.",
          "rejects malformed policy violation actors before policy readiness state access",
          "Enterprise policy violation workflow actor is invalid",
          "persists production policy violation status updates through PostgreSQL authority without file mutation",
          "requires PostgreSQL authority before production policy violation status updates",
          "hardens production policy readiness through PostgreSQL-authoritative child snapshots without file reloads",
          "requires PostgreSQL authority before production policy readiness hardening state access",
          "rejects malformed policy readiness hardening input before child mutations or state access",
          "rejects cross-tenant policy readiness base snapshots before state access",
          "rejects cross-tenant policy readiness work-order creation snapshots before child updates",
          "rejects cross-tenant policy readiness work-order snapshots before readiness merge",
          "rejects cross-tenant policy violation resolution snapshots before evidence",
          "violationId: \"../policy_violation_unit\"",
          "Production policy violation status update must not load JSON state.",
          "PostgreSQL-authoritative policy violation status update requires a PostgreSQL-backed base snapshot.",
          "PostgreSQL-authoritative policy violation status update persistence is required in production.",
          "PostgreSQL-authoritative policy readiness hardening requires a PostgreSQL-backed base snapshot.",
          "persistPolicyViolationStatusUpdateToPostgres",
          "policy.violation.resolved",
          "Production policy readiness hardening must not load JSON state.",
          "cross-tenant policy readiness baseline rejected",
          "cross-tenant policy readiness creation snapshot rejected",
          "cross-tenant policy readiness work-order snapshot rejected",
          "cross-tenant policy readiness violation snapshot rejected",
          "expect(workflowDependencies.loadState).not.toHaveBeenCalled()",
          "expect(workflowDependencies.updateState).not.toHaveBeenCalled()",
          "expect(workflowDependencies.createAuditLogEntry).not.toHaveBeenCalled()",
          "expect(workflowDependencies.createPolicyViolationWorkOrders).not.toHaveBeenCalled()",
          "expect(workflowDependencies.updatePolicyViolationStatus).not.toHaveBeenCalled()",
          "expect(workflowDependencies.buildEnterpriseProcurementReadinessPacket).not.toHaveBeenCalled()",
          "expect(workflowDependencies.buildEnterpriseTrustEvidencePacket).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseIncidentValidation.ts",
    title: "Incident workflows validate create and update inputs before state access",
    checks: [
      {
        name: "incident-domain-validation-boundaries",
        tokens: [
          "validateCreateEnterpriseIncidentInput",
          "validateUpdateEnterpriseIncidentInput",
          "Enterprise incident creation input is invalid",
          "Enterprise incident update input is invalid",
          "Enterprise incident updates require at least one incident change.",
          "Enterprise incident runbook updates require both step id and status.",
          "Incident identifiers must be stable safe identifiers.",
          "Incident text cannot contain unsafe control characters."
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseIncidentMutation.ts",
    title: "Incident mutation workflows use validated request input before state access",
    checks: [
      {
        name: "incident-mutation-validation-before-state-access",
        tokens: [
          "const request = validateCreateEnterpriseIncidentInput(input.request);",
          "const request = validateUpdateEnterpriseIncidentInput(input.request);",
          "const actor = validateEnterpriseIncidentWorkflowActor(input.actor);",
          "function assertEnterpriseIncidentSnapshotTenantScoped",
          "function assertEnterpriseIncidentRecordTenantScoped",
          "function assertEnterpriseIncidentWorkOrderTenantScoped",
          "Enterprise incident creation base snapshot",
          "Enterprise incident creation baseline snapshot",
          "Enterprise incident creation live snapshot",
          "Persisted enterprise incident creation snapshot",
          "Enterprise incident update base snapshot",
          "Enterprise incident update baseline snapshot",
          "Enterprise incident update live snapshot",
          "Persisted enterprise incident update snapshot",
          "persistEnterpriseIncidentMutationToPostgres",
          "function shouldUsePostgresAuthoritativeEnterpriseIncidentPersistence",
          "function assertEnterpriseIncidentPersistenceAuthority",
          "PostgreSQL-authoritative enterprise incident ${input.operation} requires a PostgreSQL-backed base snapshot.",
          "PostgreSQL-authoritative enterprise incident persistence is required before incident ${input.operation} in production.",
          "const usePostgresAuthoritativePersistence =",
          ": await input.dependencies.loadState();",
          "await input.dependencies.persistEnterpriseIncidentMutationToPostgres!",
          "ownerUserId: request.ownerUserId",
          "input: request",
          "(item) => item.id === request.id",
          "incidentId: request.id",
          "enterpriseIncidentRunbookAuditMetadata(request)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseIncidentMutation.test.ts",
    title: "Incident mutation boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "incident-mutation-validation-tests",
        tokens: [
          "rejects malformed incident creation input before state access",
          "rejects malformed incident update input before state access",
          "Enterprise incident updates require at least one incident change.",
          "rejects malformed incident creation actors before state access",
          "rejects malformed incident update actors before state access",
          "Enterprise incident workflow actor is invalid",
          "rejects cross-tenant incident creation base snapshots before state access",
          "Enterprise incident creation base snapshot is not scoped to the acting tenant.",
          "rejects cross-tenant incident update base snapshots before state access",
          "Enterprise incident update base snapshot is not scoped to the acting tenant.",
          "rejects cross-tenant incident creation live state before audit writes",
          "Enterprise incident creation live snapshot is not scoped to the acting tenant.",
          "rejects cross-tenant incident update live state before audit writes",
          "Enterprise incident update live snapshot is not scoped to the acting tenant.",
          "rejects cross-tenant persisted production incident creation snapshots",
          "Persisted enterprise incident creation snapshot is not scoped to the acting tenant.",
          "rejects cross-tenant persisted production incident update records",
          "Enterprise incident record is not scoped to the acting tenant.",
          "persists production incident creation through PostgreSQL authority without file mutation",
          "persists production incident updates through PostgreSQL authority without file mutation",
          "requires PostgreSQL authority before production incident mutations",
          "description: \"Roster outage\\u0000details\"",
          "id: \"../incident_unit\"",
          "Production incident create must not load JSON state.",
          "Production incident create must not update JSON state.",
          "Production incident update must not load JSON state.",
          "Production incident update must not update JSON state.",
          "PostgreSQL-authoritative enterprise incident create requires a PostgreSQL-backed base snapshot.",
          "PostgreSQL-authoritative enterprise incident persistence is required before incident update in production.",
          "persistEnterpriseIncidentMutationToPostgres",
          "incident.created",
          "incident.updated",
          "expect(dependencies.loadState).not.toHaveBeenCalled()",
          "expect(dependencies.updateState).not.toHaveBeenCalled()",
          "expect(dependencies.createAuditLogEntry).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.ts",
    title: "Enterprise incident writes bind production flows to PostgreSQL operational authority",
    checks: [
      {
        name: "enterprise-incident-repository-postgres-authoritative-writer",
        tokens: [
          "mirrorEnterpriseOperationalStateToPostgres",
          "isEnterpriseProductionRuntime",
          "shouldUsePostgresEnterpriseState",
          "function shouldUsePostgresAuthoritativeEnterpriseIncidentWrites",
          "persistEnterpriseIncidentMutationToPostgres: async ({ auditLog, snapshot }) =>",
          "await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog)",
          "if (shouldUsePostgresAuthoritativeEnterpriseIncidentWrites()) {",
          "return result;",
          "return maybeMirrorEnterpriseOperationalResultToPostgres(result)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepositoryIncidents.test.ts",
    title: "Repository enterprise incident PostgreSQL writer wiring has unit coverage",
    checks: [
      {
        name: "enterprise-incident-repository-postgres-authoritative-writer-tests",
        tokens: [
          "writes production incident create and update through PostgreSQL operational authority without JSON mutation",
          "Production incident mutation must not load JSON state.",
          "Production incident mutation must not update JSON state.",
          "Production incident mutation must not use operational mirror fallback.",
          "mirrorEnterpriseOperationalStateToPostgres",
          "maybeMirrorEnterpriseOperationalResultToPostgres",
          "incident.created",
          "incident.updated",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(maybeMirrorEnterpriseOperationalResultToPostgres).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseAiSafetyValidation.ts",
    title: "AI safety hardening inputs are strict validated boundaries",
    checks: [
      {
        name: "ai-safety-domain-validation-boundaries",
        tokens: [
          "validateHardenEnterpriseAiSafetyInput",
          "validateAiSafetyEvaluationResourceInput",
          "generatedResourceBoundarySchema",
          "resourceInputSchema",
          "Enterprise AI safety hardening input is invalid",
          "Enterprise AI safety evaluation resource input is invalid",
          "AI safety identifiers can only contain letters, numbers, dots, underscores, colons, or hyphens.",
          "AI safety text cannot contain unsafe control characters.",
          "z.object(shape).strict()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseAiSafety.ts",
    title: "AI safety evaluation recording validates generated resources before state access",
    checks: [
      {
        name: "ai-safety-evaluation-resource-validation-before-state-access",
        tokens: [
          "const validatedResource = validateAiSafetyEvaluationResourceInput(resource);",
          "const governance = validatedResource.governance;",
          "const state = await input.dependencies.updateState((stateToUpdate) => ({",
          "resourceId: validatedResource.id",
          "sourceTopic: validatedResource.input.topic"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseAiSafety.ts",
    title: "AI safety hardening workflow validates request input before state access",
    checks: [
      {
        name: "ai-safety-hardening-validation-before-state-access",
        tokens: [
          "const request = validateHardenEnterpriseAiSafetyInput(input.request);",
          "function assertAiSafetyReadinessSnapshotTenantScoped",
          "persistAiSafetyReadinessMutationToPostgres?:",
          "function shouldUsePostgresAuthoritativeAiSafetyReadinessHardening",
          "function assertAiSafetyReadinessHardeningAuthority",
          "function explicitAiSafetyReviewNote",
          "PostgreSQL-authoritative AI safety readiness hardening requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "Enterprise AI safety hardening requires an explicit review note when flagged evaluations are cleared.",
          "const usePostgresAuthoritativePersistence =",
          "const currentState = usePostgresAuthoritativePersistence",
          "baseAuditLog?: AuditLogEntry[];",
          "let evidenceAuditLog = input.baseAuditLog ?? currentState?.auditLog ?? [];",
          "const reviewNote = explicitAiSafetyReviewNote({ request });",
          "assertAiSafetyReadinessSnapshotTenantScoped(",
          "if (usePostgresAuthoritativePersistence) {",
          "await input.dependencies.persistAiSafetyReadinessMutationToPostgres!",
          "evidenceAuditLog = [...auditLog, ...evidenceAuditLog];",
          "const liveSnapshot = input.baseSnapshot ?? stateToUpdate.snapshot;",
          "state.snapshot",
          "\"ai.safety.reviewed\""
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.ts",
    title: "AI safety readiness repository uses PostgreSQL-authoritative production persistence",
    checks: [
      {
        name: "ai-safety-readiness-repository-postgres-authoritative-writer",
        tokens: [
          "mirrorEnterpriseOperationalStateToPostgres",
          "isEnterpriseProductionRuntime",
          "shouldUsePostgresEnterpriseState",
          "function shouldUsePostgresAuthoritativeAiSafetyReadinessWrites",
          "baseAuditLog: shouldUsePostgresAuthoritativeAiSafetyReadinessWrites()",
          "persistAiSafetyReadinessMutationToPostgres: async ({ auditLog, snapshot }) =>",
          "await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog)",
          "if (shouldUsePostgresAuthoritativeAiSafetyReadinessWrites()) {",
          "return result;",
          "return maybeMirrorEnterpriseOperationalResultToPostgres(result)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseAiSafety.test.ts",
    title: "AI safety hardening boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "ai-safety-hardening-validation-tests",
        tokens: [
          "rejects malformed AI safety evaluation resources before state access",
          "evaluationId: \"../ai_eval_escape\"",
          "title: \"Unsafe\\u0000Resource\"",
          "topic: \"Unsafe\\u0000topic\"",
          "tenantId: \"tenant_escape\"",
          "Enterprise AI safety evaluation resource input is invalid",
          "rejects malformed AI safety hardening input before state access",
          "rejects cross-tenant AI safety base snapshots before review mutation or evidence",
          "rejects cross-tenant AI safety live state before review audit creation",
          "rejects cross-tenant AI safety final state before evidence packets",
          "reviewNote: \"Unsafe\\u0000review\"",
          "tenantId: \"tenant_escape\"",
          "Enterprise AI safety hardening input is invalid",
          "Tenant mismatch",
          "persists production AI safety readiness through PostgreSQL authority without file mutation",
          "requires PostgreSQL authority before production AI safety readiness state access",
          "keeps production AI safety readiness idempotent without JSON state access",
          "PostgreSQL-authoritative AI safety readiness hardening requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "Production AI safety readiness must not load JSON state.",
          "Production AI safety readiness must not mutate JSON state.",
          "persistAiSafetyReadinessMutationToPostgres",
          "expect(dependencies.loadState).not.toHaveBeenCalled()",
          "expect(dependencies.updateState).not.toHaveBeenCalled()",
          "expect(dependencies.updateState).toHaveBeenCalledTimes(1)",
          "expect(dependencies.assertTenantScoped).not.toHaveBeenCalled()",
          "expect(dependencies.createAuditLogEntry).not.toHaveBeenCalled()",
          "expect(dependencies.buildEnterpriseProcurementReadinessPacket).not.toHaveBeenCalled()",
          "expect(dependencies.buildEnterpriseTrustEvidencePacket).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "src/features/resource-generation/validateResourceInput.ts",
    title: "Resource generation inputs are strict bounded validated boundaries",
    checks: [
      {
        name: "resource-input-shared-schema-boundaries",
        tokens: [
          "safeResourceInputTextSchema",
          "Resource input text cannot contain unsafe control characters.",
          "gradeLevel: safeResourceInputTextSchema.min(1, \"Choose a grade level.\").max(80)",
          "topic: safeResourceInputTextSchema.min(3, \"Add a topic or instruction.\").max(1000)",
          "}).strict()"
        ]
      }
    ]
  },
  {
    file: "src/features/resource-generation/generatedResourceSchema.ts",
    title: "Generated resource DTOs bind input to the strict shared resource input schema",
    checks: [
      {
        name: "generated-resource-input-schema-boundary",
        tokens: [
          "import { resourceInputSchema } from \"./validateResourceInput\";",
          "input: resourceInputSchema"
        ]
      }
    ]
  },
  {
    file: "src/features/resource-generation/parseGeneratedResource.ts",
    title: "Generated resource parser keeps model output from overriding server-owned resource authority",
    checks: [
      {
        name: "generated-resource-parser-authority-boundary",
        tokens: [
          "createdAt: _modelCreatedAt",
          "governance: _modelGovernance",
          "id: _modelId",
          "input: _modelInput",
          "...modelContent",
          "id: createId()",
          "createdAt: new Date().toISOString()",
          "input",
          "evaluationId: undefined",
          "checkedAt: undefined"
        ]
      }
    ]
  },
  {
    file: "src/features/resource-generation/resourceApi.ts",
    title: "Web and mobile generated resource client state validates API DTOs before use",
    checks: [
      {
        name: "generated-resource-client-state-boundary",
        tokens: [
          "parseGeneratedResourcePayload",
          "parseGeneratedResourcePayloadList",
          "generatedResourceSchema.safeParse(value)",
          "The generator returned malformed generated resource data.",
          "The resource library returned malformed generated resource data."
        ]
      }
    ]
  },
  {
    file: "src/features/resource-generation/parseGeneratedResource.test.ts",
    title: "Generated resource parser authority boundary has regression coverage",
    checks: [
      {
        name: "generated-resource-parser-authority-boundary-tests",
        tokens: [
          "keeps trusted request input when model output tries to override it",
          "rejects generated resources with malformed or secret-bearing input metadata",
          "sk-model-input-secret",
          "tenant_evil",
          "resource_model_controlled",
          "model_controlled_evaluation"
        ]
      }
    ]
  },
  {
    file: "src/features/resource-generation/resourceApi.test.ts",
    title: "Generated resource client-state boundary has regression coverage",
    checks: [
      {
        name: "generated-resource-client-state-boundary-tests",
        tokens: [
          "rejects malformed generated resource history before it reaches client state",
          "sk-client-state-secret",
          "The resource library returned malformed generated resource data."
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseAiPolicyPreflightValidation.ts",
    title: "AI generation policy preflight inputs are strict validated boundaries",
    checks: [
      {
        name: "ai-policy-preflight-domain-validation-boundaries",
        tokens: [
          "validateAiGenerationPolicyPreflightResourceInput",
          "resourceInputSchema.safeParse(value)",
          "Enterprise AI generation policy preflight input is invalid"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseAiPolicyPreflight.ts",
    title: "AI generation policy preflight workflow validates input and uses PostgreSQL-authoritative production persistence",
    checks: [
      {
        name: "ai-policy-preflight-validation-and-tenant-scope",
        tokens: [
          "const resourceInput = validateAiGenerationPolicyPreflightResourceInput(input.resourceInput);",
          "assertTenantScoped: (actor: Actor, tenantId?: string) => void;",
          "persistAiGenerationPolicyPreflightToPostgres?: (input: {",
          "function shouldUsePostgresAuthoritativeAiGenerationPolicyPreflight",
          "function assertPostgresAiGenerationPolicyPreflightAuthority",
          "PostgreSQL-authoritative AI generation policy preflight requires a PostgreSQL-backed decision snapshot.",
          "PostgreSQL-authoritative AI generation policy preflight requires a PostgreSQL persistence adapter.",
          "const usePostgresAuthoritativePersistence =",
          "input.dependencies.assertTenantScoped(input.actor, input.decisionSnapshot.tenant.id);",
          "await input.dependencies.persistAiGenerationPolicyPreflightToPostgres({",
          "const state = await input.dependencies.updateState((currentState) => {",
          "input.dependencies.assertTenantScoped(input.actor, currentState.snapshot.tenant.id);",
          "buildAiGenerationPolicyPreflightDecision(",
          "resourceInput,",
          "function applyAiGenerationPolicyPreflightSnapshotPatch",
          "function aiGenerationPolicyPreflightAuditMetadata",
          "resourceType: input.resourceInput.resourceType"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseAiPolicyPreflight.test.ts",
    title: "AI generation policy preflight boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "ai-policy-preflight-validation-tests",
        tokens: [
          "rejects malformed resource input before policy decision state access",
          "resourceType: \"lesson\"",
          "topic: \"Unsafe\\u0000topic\"",
          "tenantId: \"tenant_escape\"",
          "Enterprise AI generation policy preflight input is invalid",
          "persists production AI policy preflight decisions through PostgreSQL authority without JSON state access",
          "requires PostgreSQL authority before production AI policy preflight state access",
          "Production AI policy preflight must not update JSON state.",
          "PostgreSQL-authoritative AI generation policy preflight requires a PostgreSQL-backed decision snapshot.",
          "persistAiGenerationPolicyPreflightToPostgres",
          "expect(assertTenantScoped).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(createAuditLogEntry).not.toHaveBeenCalled()"
        ]
      },
      {
        name: "ai-policy-preflight-tenant-authorization-tests",
        tokens: [
          "rejects cross-tenant decision snapshots before policy decision state access",
          "cross-tenant AI preflight decision snapshot rejected",
          "expect(assertTenantScoped).toHaveBeenCalledWith(actor, \"tenant_escape\")",
          "expect(updateState).not.toHaveBeenCalled()",
          "rejects cross-tenant live state before AI policy decision or audit writes",
          "cross-tenant AI preflight live state rejected",
          "expect(createAuditLogEntry).not.toHaveBeenCalled()",
          "expect(state.snapshot.policyDecisions).toEqual([])",
          "expect(state.snapshot.policyViolations).toEqual([])"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.ts",
    title: "AI policy preflight repository uses PostgreSQL-authoritative production governance persistence",
    checks: [
      {
        name: "ai-policy-preflight-repository-postgres-authoritative-writer",
        tokens: [
          "function shouldUsePostgresAuthoritativeAiPolicyPreflightWrites",
          "persistAiGenerationPolicyPreflightToPostgres: async ({ auditLog, snapshot }) =>",
          "return persistAiGenerationPolicyPreflightToPostgres({ auditLog, snapshot })",
          "if (!shouldUsePostgresAuthoritativeAiPolicyPreflightWrites()) {",
          "await maybeMirrorEnterpriseGovernanceSnapshotToPostgres(result.snapshot)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.test.ts",
    title: "AI policy preflight repository PostgreSQL-authoritative production wiring has unit coverage",
    checks: [
      {
        name: "ai-policy-preflight-repository-postgres-authoritative-writer-tests",
        tokens: [
          "routes production AI policy preflight through PostgreSQL governance authority without mirror fallback",
          "Production AI policy preflight must not use governance mirror fallback.",
          "runAiGenerationPolicyPreflightWorkflow",
          "persistAiGenerationPolicyPreflightToPostgres",
          "expect(runAiGenerationPolicyPreflightWorkflow).toHaveBeenCalledTimes(1)",
          "expect(persistAiGenerationPolicyPreflightToPostgres).toHaveBeenCalledTimes(1)",
          "expect(maybeMirrorEnterpriseGovernanceSnapshotToPostgres).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/api/resourceGenerationRoutes.test.ts",
    title: "Resource generation API rejects unsafe input before enterprise work",
    checks: [
      {
        name: "resource-generation-route-validation-tests",
        tokens: [
          "rejects unsafe resource input before enterprise lookup or preflight work",
          "topic: \"Unsafe\\u0000topic\"",
          "tenantId: \"tenant_escape\"",
          "expect(getEnterpriseSnapshot).not.toHaveBeenCalled()",
          "expect(getEnterpriseActorWithPermission).not.toHaveBeenCalled()",
          "expect(enforceAiGenerationPolicyPreflight).not.toHaveBeenCalled()",
          "expect(callModel).not.toHaveBeenCalled()",
          "expect(recordAiSafetyEvaluation).not.toHaveBeenCalled()"
        ]
      },
      {
        name: "resource-generation-production-governed-runtime-tests",
        tokens: [
          "fails closed before snapshot or direct generation when production is not PostgreSQL governed",
          "vi.stubEnv(\"APP_ENV\", \"production\")",
          "vi.stubEnv(\"ENTERPRISE_STATE_BACKEND\", \"file\")",
          "PostgreSQL-governed AI generation is required in enterprise production.",
          "expect(getEnterpriseSnapshot).not.toHaveBeenCalled()",
          "expect(callModel).not.toHaveBeenCalled()",
          "expect(recordAiSafetyEvaluation).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/api/resourceGenerationRoutes.ts",
    title: "Resource generation route passes PostgreSQL read-model snapshot into AI safety writes",
    checks: [
      {
        name: "resource-generation-route-ai-safety-postgres-snapshot",
        tokens: [
          "const snapshot = await getEnterpriseSnapshot();",
          "await recordAiSafetyEvaluation(resource, actor, snapshot);"
        ]
      },
      {
        name: "resource-generation-production-governed-runtime",
        tokens: [
          "function assertProductionGovernedAiRuntime",
          "isEnterpriseProductionRuntime()",
          "shouldUsePostgresEnterpriseState()",
          "PostgreSQL-governed AI generation is required in enterprise production.",
          "assertProductionGovernedAiRuntime();"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.ts",
    title: "AI safety evaluation repository uses PostgreSQL-authoritative production persistence",
    checks: [
      {
        name: "ai-safety-evaluation-repository-postgres-authoritative-writer",
        tokens: [
          "function shouldUsePostgresAuthoritativeAiSafetyEvaluationWrites",
          "createPostgresAuthoritativeStateAdapter",
          "persist: ({ auditLog, snapshot }) =>",
          "persistAiSafetyEvaluationRecordToPostgres({ auditLog, snapshot })",
          "enterpriseStateFileFromPostgresSnapshot({ snapshot: baseSnapshot })",
          "postgresState?.updateState ?? updateState",
          "postgresState?.getAuditLog()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.test.ts",
    title: "AI safety evaluation repository PostgreSQL-authoritative production wiring has unit coverage",
    checks: [
      {
        name: "ai-safety-evaluation-repository-postgres-authoritative-writer-tests",
        tokens: [
          "records production AI safety evaluations through PostgreSQL authority without JSON mutation",
          "Production AI safety evaluation must not update JSON state.",
          "expect(persistAiSafetyEvaluationRecordToPostgres).toHaveBeenCalledWith",
          "expect(maybeMirrorGeneratedResourceToPostgres).toHaveBeenCalledWith"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepositoryReadModels.ts",
    title: "Student assignment read audit uses PostgreSQL-authoritative read-model state",
    checks: [
      {
        name: "student-assignment-read-audit-postgres-authoritative-writer",
        tokens: [
          "const usePostgres = shouldUsePostgresEnterpriseState();",
          "createPostgresAuthoritativeStateAdapter",
          "baseSnapshot: postgresSnapshot ?? baseSnapshot",
          "loadState: postgresState?.loadState ?? loadState",
          "updateState: postgresState?.updateState ?? updateState",
          "mirrorEnterpriseGovernanceStateToPostgres(snapshot, auditLog)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepositoryReadModels.test.ts",
    title: "Student assignment read audit PostgreSQL authority has no JSON fallback coverage",
    checks: [
      {
        name: "student-assignment-read-audit-postgres-authoritative-writer-tests",
        tokens: [
          "records student assignment read audits through PostgreSQL authority without JSON fallback",
          "JSON loadState should not run for Postgres student assignment reads.",
          "JSON updateState should not run for Postgres student assignment reads.",
          "expect(postgresReadModelMocks.getPostgresEnterpriseSnapshot).not.toHaveBeenCalled()",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(mirrorEnterpriseGovernanceStateToPostgres).toHaveBeenCalledTimes(1)",
          "action: \"student.assignments.read\""
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseLaunchReadinessValidation.ts",
    title: "Launch readiness sign-off and activation inputs are strict validated boundaries",
    checks: [
      {
        name: "launch-readiness-domain-validation-boundaries",
        tokens: [
          "validateSignOffTenantLaunchInput",
          "validateActivateTenantLaunchInput",
          "validateHardenEnterpriseLaunchReadinessInput",
          "validateHardenEnterpriseLaunchApprovalInput",
          "validateHardenEnterpriseAdoptionReadinessInput",
          "validateAdoptionReadinessWorkflowNote",
          "validateHardenEnterpriseRenewalReadinessInput",
          "validateRenewalReadinessWorkflowNote",
          "Enterprise launch sign-off input is invalid",
          "Enterprise launch activation input is invalid",
          "Enterprise launch readiness hardening input is invalid",
          "Enterprise launch approval hardening input is invalid",
          "Enterprise adoption readiness hardening input is invalid",
          "Enterprise adoption readiness note input is invalid",
          "Enterprise renewal readiness hardening input is invalid",
          "Enterprise renewal readiness note input is invalid",
          "Launch readiness text cannot contain unsafe control characters.",
          "Launch readiness identifiers must be stable safe identifiers.",
          "z.object(shape).strict()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseLaunchReadiness.ts",
    title: "Launch readiness sign-off and activation validate request input before state access",
    checks: [
      {
        name: "launch-readiness-validation-before-state-access",
        tokens: [
          "const request = validateSignOffTenantLaunchInput(input.request);",
          "const request = validateActivateTenantLaunchInput(input.request);",
          "function shouldUsePostgresAuthoritativeTenantLaunchLifecyclePersistence",
          "function assertTenantLaunchLifecyclePersistenceAuthority",
          "PostgreSQL-authoritative tenant launch ${input.operation} requires a PostgreSQL-backed base snapshot.",
          "PostgreSQL-authoritative tenant launch ${input.operation} persistence is required in production.",
          "const usePostgresAuthoritativePersistence =",
          "persistTenantLaunchSignOffToPostgres",
          "persistTenantLaunchActivationToPostgres",
          "const currentState = usePostgresAuthoritativePersistence",
          "const baselineAuditLog = usePostgresAuthoritativePersistence",
          "assertTenantLaunchSignOffAllowed(existingPacket, request)",
          "return input.dependencies.persistTenantLaunchActivationToPostgres!({",
          "await input.dependencies.persistTenantLaunchSignOffToPostgres!({",
          "acknowledgeWarnings: request.acknowledgeWarnings",
          "tenantLaunchSignOffAuditMetadata({",
          "input: request"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseLaunchReadinessWorkflow.ts",
    title: "Launch readiness hardening orchestration validates request input before state access",
    checks: [
      {
        name: "launch-readiness-hardening-validation-before-state-access",
        tokens: [
          "const note =",
          "validateHardenEnterpriseLaunchReadinessInput({ note: input.note }).note?.trim() ?? \"\";",
          "| \"assertTenantScoped\"",
          "input.dependencies.assertTenantScoped(input.actor, input.baseSnapshot.tenant.id);",
          "await input.dependencies.hardenEnterpriseSsoReadiness({}, input.actor, workflowSnapshot)",
          "{ completionNote: note }",
          "{ note }",
          "{ reviewNote: note }",
          "\"assertTenantScoped\" | \"setApprovalStatus\"",
          "input.dependencies.assertTenantScoped(input.actor, input.baseSnapshot.tenant.id);",
          "\"assertTenantScoped\" | \"updateTenantPlan\"",
          "assertTenantScoped: (actor: Actor, tenantId?: string) => void;",
          "const request = validateHardenEnterpriseLaunchReadinessInput(input.request);",
          "const request = validateHardenEnterpriseLaunchApprovalInput(input.request);",
          "baseAuditLog?: EnterpriseStateFile[\"auditLog\"];",
          "function shouldUsePostgresAuthoritativeLaunchReadinessHardening",
          "function assertLaunchReadinessHardeningAuthority",
          "PostgreSQL-authoritative launch readiness hardening requires a PostgreSQL-backed base snapshot.",
          "function shouldUsePostgresAuthoritativeLaunchApprovalHardening",
          "function assertLaunchApprovalHardeningAuthority",
          "PostgreSQL-authoritative launch approval hardening requires a PostgreSQL-backed base snapshot.",
          "const usePostgresAuthoritativePersistence =",
          "assertLaunchReadinessHardeningAuthority({",
          "auditLog: input.baseAuditLog ?? []",
          "let auditLog = input.baseAuditLog ?? [];",
          "input.baseSnapshot ?? (await input.dependencies.loadState()).snapshot;",
          "input.dependencies.assertTenantScoped(input.actor, workflowSnapshot.tenant.id);",
          "if (!usePostgresAuthoritativePersistence) {",
          "const latestState = await input.dependencies.loadState();",
          "input.dependencies.assertTenantScoped(input.actor, latestState.snapshot.tenant.id);",
          "const evidenceState = await input.dependencies.loadState();",
          "input.dependencies.assertTenantScoped(input.actor, evidenceState.snapshot.tenant.id);",
          "const signedOffState = await input.dependencies.loadState();",
          "input.dependencies.assertTenantScoped(input.actor, signedOffState.snapshot.tenant.id);",
          "workflowSnapshot = snapshotFromWorkflowResult(launchEvidence, workflowSnapshot);",
          "activateBilling: request.activateBilling",
          "acknowledgeWarnings: request.acknowledgeWarnings ?? true",
          "acknowledgeCriticalRisks: request.acknowledgeCriticalRisks ?? true",
          "request"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.ts",
    title: "Launch readiness repository uses PostgreSQL-authoritative production persistence",
    checks: [
      {
        name: "launch-readiness-repository-postgres-authoritative-writer",
        tokens: [
          "mirrorEnterpriseOperationalStateToPostgres",
          "isEnterpriseProductionRuntime",
          "shouldUsePostgresEnterpriseState",
          "function shouldUsePostgresAuthoritativeLaunchReadinessWrites",
          "baseAuditLog: shouldUsePostgresAuthoritativeLaunchReadinessWrites()",
          "if (shouldUsePostgresAuthoritativeLaunchReadinessWrites()) {",
          "return result;",
          "return maybeMirrorEnterpriseOperationalResultToPostgres(result)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.ts",
    title: "Launch approval repository uses PostgreSQL-authoritative production persistence",
    checks: [
      {
        name: "launch-approval-repository-postgres-authoritative-writer",
        tokens: [
          "isEnterpriseProductionRuntime",
          "shouldUsePostgresEnterpriseState",
          "function shouldUsePostgresAuthoritativeLaunchApprovalWrites",
          "baseAuditLog: shouldUsePostgresAuthoritativeLaunchApprovalWrites()",
          "if (shouldUsePostgresAuthoritativeLaunchApprovalWrites()) {",
          "return result;",
          "return maybeMirrorEnterpriseOperationalResultToPostgres(result)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.ts",
    title: "Adoption readiness repository uses PostgreSQL-authoritative production persistence",
    checks: [
      {
        name: "adoption-readiness-repository-postgres-authoritative-writer",
        tokens: [
          "mirrorEnterpriseOperationalStateToPostgres",
          "isEnterpriseProductionRuntime",
          "shouldUsePostgresEnterpriseState",
          "function shouldUsePostgresAuthoritativeAdoptionReadinessWrites",
          "baseAuditLog: shouldUsePostgresAuthoritativeAdoptionReadinessWrites()",
          "persistAdoptionAssignmentPreparationToPostgres: async ({ auditLog, snapshot }) =>",
          "await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog)",
          "if (shouldUsePostgresAuthoritativeAdoptionReadinessWrites()) {",
          "return result;",
          "return maybeMirrorEnterpriseOperationalResultToPostgres(result)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRenewalReadinessWorkflow.ts",
    title: "Renewal readiness workflows validate request input before state and child workflow access with PostgreSQL-authoritative production evidence",
    checks: [
      {
        name: "renewal-readiness-validation-before-state-access",
        tokens: [
          "assertTenantScoped: (actor: RenewalReadinessActor, tenantId?: string) => void;",
          "baseAuditLog?: AuditLogEntry[];",
          "function shouldUsePostgresAuthoritativeRenewalReadinessHardening",
          "function assertPostgresRenewalReadinessHardeningAuthority",
          "PostgreSQL-authoritative renewal readiness hardening requires a PostgreSQL-backed base snapshot.",
          "const request = validateHardenEnterpriseRenewalReadinessInput(input.request);",
          "const note = validateRenewalReadinessWorkflowNote(input.note);",
          "function assertRenewalSnapshotTenantScoped(",
          "input.baseSnapshot ?? (await input.dependencies.loadState()).snapshot;",
          "assertRenewalSnapshotTenantScoped(input.dependencies, input.actor, workflowSnapshot);",
          "const updatedSnapshot = snapshotFromWorkflowResult(",
          "assertRenewalSnapshotTenantScoped(input.dependencies, input.actor, updatedSnapshot);",
          "const healthSnapshot = snapshotFromWorkflowResult(",
          "assertRenewalSnapshotTenantScoped(input.dependencies, input.actor, healthSnapshot);",
          "assertRenewalSnapshotTenantScoped(input.dependencies, input.actor, nextSnapshot);",
          "request.completeOpenWorkOrders !== false",
          "note",
          "const exportFormat = request.exportFormat ?? \"json\";",
          "note: request.note",
          "const usePostgresAuthoritativePersistence =",
          "assertPostgresRenewalReadinessHardeningAuthority(input);",
          "const authorizationSnapshot = usePostgresAuthoritativePersistence",
          "input.dependencies.assertTenantScoped(input.actor, authorizationSnapshot.tenant.id);",
          "input.dependencies.assertTenantScoped(input.actor, adoptionReadiness.snapshot.tenant.id);",
          "input.dependencies.assertTenantScoped(input.actor, workflow.snapshot.tenant.id);",
          "let finalAuditLog: AuditLogEntry[];",
          "finalAuditLog = input.baseAuditLog ?? [];",
          "const latestState = await input.dependencies.loadState();",
          "input.dependencies.assertTenantScoped(input.actor, latestState.snapshot.tenant.id);",
          "const adoptionRequest: HardenEnterpriseAdoptionReadinessInput = {",
          "publishAssignments: request.publishAssignments ?? true",
          "completeTeacherEnablement: request.completeTeacherEnablement ?? true",
          "lmsIntegrationId: request.lmsIntegrationId",
          "syncAssignmentsToLms: request.syncAssignmentsToLms",
          "input.dependencies.hardenEnterpriseAdoptionReadiness(",
          "adoptionRequest",
          "authorizationSnapshot",
          "request"
        ],
        forbiddenTokens: [
          "...input.request",
          "...request"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseLaunchReadinessWorkflow.test.ts",
    title: "Launch readiness hardening orchestration validation has fail-closed unit coverage",
    checks: [
      {
        name: "launch-readiness-hardening-validation-tests",
        tokens: [
          "rejects malformed prerequisite helper notes before child hardening calls",
          "rejects cross-tenant prerequisite helper calls before child hardening",
          "rejects cross-tenant approval helper calls before approval mutation",
          "rejects cross-tenant billing helper calls before plan mutation",
          "rejects malformed launch readiness hardening input before state access",
          "rejects malformed launch approval hardening input before state access",
          "hardens production launch readiness through PostgreSQL-authoritative child snapshots without file reloads",
          "requires PostgreSQL authority before production launch readiness hardening state access",
          "hardens production launch approval through PostgreSQL-authoritative child snapshots without file reloads",
          "requires PostgreSQL authority before production launch approval hardening state access",
          "rejects cross-tenant launch readiness hardening base snapshots before state access",
          "rejects cross-tenant launch readiness latest state before evidence",
          "rejects cross-tenant launch approval hardening base snapshots before state access",
          "rejects cross-tenant launch approval latest state before evidence",
          "SSO readiness should not run for invalid launch prerequisite notes.",
          "SSO readiness should not run for cross-tenant launch prerequisites.",
          "SSO readiness should not run for cross-tenant launch readiness hardening.",
          "setApprovalStatus should not run for cross-tenant launch approvals.",
          "updateTenantPlan should not run for cross-tenant launch billing.",
          "cross-tenant launch prerequisite scope rejected",
          "cross-tenant launch readiness baseline rejected",
          "cross-tenant launch readiness latest state rejected",
          "cross-tenant launch approval baseline rejected",
          "cross-tenant launch approval evidence state rejected",
          "note: \"Launch\\u0000prerequisite\"",
          "loadState should not run for invalid launch readiness hardening input.",
          "loadState should not run for invalid launch approval hardening input.",
          "Production launch readiness hardening must not load JSON state.",
          "PostgreSQL-authoritative launch readiness hardening requires a PostgreSQL-backed base snapshot.",
          "Production launch approval hardening must not load JSON state.",
          "PostgreSQL-authoritative launch approval hardening requires a PostgreSQL-backed base snapshot.",
          "loadState should not run for cross-tenant launch readiness hardening.",
          "loadState should not run for cross-tenant launch approval hardening.",
          "Enterprise launch readiness hardening input is invalid",
          "Enterprise launch approval hardening input is invalid",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(hardenEnterpriseSsoReadiness).not.toHaveBeenCalled()",
          "expect(setApprovalStatus).not.toHaveBeenCalled()",
          "expect(updateTenantPlan).not.toHaveBeenCalled()",
          "expect(hardenEnterpriseLaunchReadiness).not.toHaveBeenCalled()",
          "expect(signOffTenantLaunch).not.toHaveBeenCalled()",
          "expect(buildEnterpriseProcurementReadinessPacket).not.toHaveBeenCalled()",
          "expect(buildEnterpriseTrustEvidencePacket).not.toHaveBeenCalled()",
          "expect(buildEnterpriseLaunchEvidencePacket).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRenewalReadinessWorkflow.test.ts",
    title: "Renewal readiness boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "renewal-readiness-validation-tests",
        tokens: [
          "rejects malformed renewal readiness workflow input before state access",
          "rejects malformed renewal readiness workflow notes before state access",
          "rejects cross-tenant renewal workflow calls before child mutations",
          "rejects malformed top-level renewal readiness input before child workflows",
          "rejects cross-tenant top-level renewal hardening before adoption workflow",
          "rejects cross-tenant renewal workflow base snapshots before state access",
          "rejects cross-tenant renewal report export snapshots before report merging",
          "rejects cross-tenant adoption readiness snapshots before renewal workflow",
          "rejects cross-tenant renewal latest state before evidence packets",
          "builds production renewal evidence from PostgreSQL authority without final JSON state access",
          "requires PostgreSQL-backed base snapshots before production renewal readiness state access",
          "cross-tenant renewal workflow scope rejected",
          "cross-tenant renewal hardening scope rejected",
          "cross-tenant renewal workflow baseline rejected",
          "cross-tenant renewal report export snapshot rejected",
          "cross-tenant renewal adoption snapshot rejected",
          "cross-tenant renewal latest state rejected",
          "Production renewal readiness must not load JSON state.",
          "PostgreSQL-authoritative renewal readiness hardening requires a PostgreSQL-backed base snapshot.",
          "baseAuditLog",
          "createEnterpriseReportExport should not run for cross-tenant renewal workflow.",
          "createEnterpriseReportExport should not run for cross-tenant renewal workflow baseline.",
          "hardenEnterpriseAdoptionReadiness should not run for cross-tenant renewal hardening.",
          "updateLaunchWorkOrder should not run for cross-tenant renewal adoption snapshots.",
          "completeOpenWorkOrders: \"yes\"",
          "exportFormat: \"xlsx\"",
          "lmsIntegrationId: \"../lms_unit\"",
          "note: \"Unsafe\\u0000renewal note\"",
          "publishAssignments: \"later\"",
          "tenantId: \"tenant_escape\"",
          "Enterprise renewal readiness hardening input is invalid",
          "Enterprise renewal readiness note input is invalid",
          "expect(assertTenantScoped).not.toHaveBeenCalled()",
          "expect(loadState).not.toHaveBeenCalled()",
          "loadState should not run for cross-tenant renewal workflow baseline.",
          "expect(updateLaunchWorkOrder).not.toHaveBeenCalled()",
          "expect(updateCustomerSuccessMilestone).not.toHaveBeenCalled()",
          "expect(reviewTenantHealth).not.toHaveBeenCalled()",
          "expect(createEnterpriseReportExport).not.toHaveBeenCalled()",
          "expect(hardenEnterpriseAdoptionReadiness).not.toHaveBeenCalled()",
          "expect(buildEnterpriseRenewalEvidencePacketSpy).not.toHaveBeenCalled()",
          "expect(buildEnterpriseProcurementReadinessPacketSpy).not.toHaveBeenCalled()",
          "expect(buildEnterpriseTrustEvidencePacketSpy).not.toHaveBeenCalled()",
          "expect(buildEnterpriseRiskRegisterSpy).not.toHaveBeenCalled()",
          "expect(buildEnterpriseRenewalEvidencePacket).toHaveBeenCalledWith(",
          "expect(buildEnterpriseProcurementReadinessPacket).toHaveBeenCalledWith(",
          "expect(buildEnterpriseTrustEvidencePacket).toHaveBeenCalledWith(",
          "expect(adoptionInput).not.toHaveProperty(\"completeOpenWorkOrders\")",
          "expect(adoptionInput).not.toHaveProperty(\"exportFormat\")"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.ts",
    title: "Renewal readiness repository uses PostgreSQL-authoritative production child persistence",
    checks: [
      {
        name: "renewal-readiness-repository-postgres-authoritative-writer",
        tokens: [
          "function shouldUsePostgresAuthoritativeRenewalReadinessWrites",
          "baseAuditLog: shouldUsePostgresAuthoritativeRenewalReadinessWrites()",
          "if (shouldUsePostgresAuthoritativeRenewalReadinessWrites()) {",
          "return result;",
          "return maybeMirrorEnterpriseOperationalResultToPostgres(result)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.test.ts",
    title: "Renewal readiness repository PostgreSQL-authoritative production wiring has unit coverage",
    checks: [
      {
        name: "renewal-readiness-repository-postgres-authoritative-writer-tests",
        tokens: [
          "routes production renewal readiness hardening through PostgreSQL child authority without mirror fallback",
          "Production renewal readiness must not use mirror fallback.",
          "runEnterpriseRenewalReadinessHardeningWorkflow",
          "expect(input.baseAuditLog).toEqual([])",
          "expect(runEnterpriseRenewalReadinessHardeningWorkflow).toHaveBeenCalledTimes(1)",
          "expect(maybeMirrorEnterpriseOperationalResultToPostgres).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseAdoptionReadinessWorkflow.ts",
    title: "Adoption readiness validates request input before state and child workflow access",
    checks: [
      {
        name: "adoption-readiness-validation-before-state-access",
        tokens: [
          "const request = validateHardenEnterpriseAdoptionReadinessInput(input.request);",
          "const note = validateAdoptionReadinessWorkflowNote(input.note);",
          "assertTenantScoped: (actor: Actor, tenantId?: string) => void;",
          "persistAdoptionAssignmentPreparationToPostgres?:",
          "function shouldUsePostgresAuthoritativeAdoptionReadinessHardening",
          "function assertAdoptionReadinessHardeningAuthority",
          "PostgreSQL-authoritative adoption readiness hardening requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "\"assertTenantScoped\" | \"updateCustomerSuccessMilestone\"",
          "| \"assertTenantScoped\"",
          "\"assertTenantScoped\" | \"hardenEnterpriseLmsReadiness\" | \"loadState\"",
          "input.dependencies.assertTenantScoped(input.actor, input.baseSnapshot.tenant.id);",
          "const usePostgresAuthoritativePersistence =",
          "const currentState = usePostgresAuthoritativePersistence",
          ": input.baseSnapshot",
          ": await input.dependencies.loadState();",
          "let evidenceAuditLog = input.baseAuditLog ?? currentState?.auditLog ?? [];",
          "auditLog = assignmentPreparationAuditPayloads.map((payload) =>",
          "await input.dependencies.persistAdoptionAssignmentPreparationToPostgres!({",
          "auditLog: evidenceAuditLog,",
          "input.dependencies.assertTenantScoped(input.actor, workflowSnapshot.tenant.id);",
          "const lmsReadiness = await hardenAdoptionReadinessLms({",
          "workflowSnapshot = lmsReadiness?.snapshot ?? workflowSnapshot;",
          "const workflowInput = {",
          "request",
          "note",
          "note: request.note",
          "const validatedNote = validateAdoptionReadinessWorkflowNote(note);",
          "const authorizationSnapshot =",
          "input.dependencies.assertTenantScoped(input.actor, authorizationSnapshot.tenant.id);",
          "const launchApproval = await input.dependencies.hardenEnterpriseLaunchApproval(",
          "acknowledgeCriticalRisks: request.acknowledgeCriticalRisks",
          "acknowledgeWarnings: request.acknowledgeWarnings",
          "activateBilling: request.activateBilling",
          "note: validatedNote",
          "authorizationSnapshot",
          "input.dependencies.assertTenantScoped(input.actor, launchApproval.snapshot.tenant.id);",
          "input.dependencies.assertTenantScoped(input.actor, workflow.snapshot.tenant.id);",
          "if (usePostgresAuthoritativePersistence) {",
          "const latestState = await input.dependencies.loadState();",
          "input.dependencies.assertTenantScoped(input.actor, latestState.snapshot.tenant.id);",
          "export async function publishAdoptionReadinessAssignments",
          "if (request.publishAssignments === false)",
          "note,"
        ],
        forbiddenTokens: [
          "...input.request"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseAdoptionReadinessWorkflow.test.ts",
    title: "Adoption readiness boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "adoption-readiness-validation-tests",
        tokens: [
          "rejects malformed adoption readiness workflow input before state access",
          "rejects malformed adoption readiness workflow notes before state access",
          "rejects malformed adoption assignment publishing input before child mutations",
          "rejects cross-tenant adoption milestone helper calls before milestone mutation",
          "rejects cross-tenant adoption publishing helper calls before child mutations",
          "rejects cross-tenant adoption LMS helper calls before LMS child hardening",
          "rejects malformed top-level adoption readiness input before child workflows",
          "rejects cross-tenant adoption workflow base snapshots before state access",
          "rejects cross-tenant top-level adoption hardening before launch approval",
          "rejects cross-tenant launch approval snapshots before adoption child workflow",
          "rejects cross-tenant adoption latest state before evidence packets",
          "hardens production adoption readiness through PostgreSQL authority without file mutation",
          "hardens production adoption readiness with LMS sync through PostgreSQL authority",
          "updateState should not run for invalid adoption publishing input.",
          "updateCustomerSuccessMilestone should not run for cross-tenant adoption milestones.",
          "updateState should not run for cross-tenant adoption publishing.",
          "hardenEnterpriseLmsReadiness should not run for cross-tenant adoption LMS.",
          "loadState should not run for cross-tenant adoption workflow baseline.",
          "loadState should not run for cross-tenant adoption hardening baseline.",
          "launch approval should not run for cross-tenant adoption hardening.",
          "updateCustomerSuccessMilestone should not run for cross-tenant launch approval snapshots.",
          "cross-tenant adoption milestone scope rejected",
          "cross-tenant adoption publishing scope rejected",
          "cross-tenant adoption LMS scope rejected",
          "cross-tenant adoption workflow baseline rejected",
          "cross-tenant adoption hardening baseline rejected",
          "cross-tenant adoption launch approval snapshot rejected",
          "cross-tenant adoption latest state rejected",
          "lmsIntegrationId: \"../lms_google\"",
          "publishAssignments: \"later\"",
          "note: \"Unsafe\\u0000adoption note\"",
          "tenantId: \"tenant_escape\"",
          "Enterprise adoption readiness hardening input is invalid",
          "Enterprise adoption readiness note input is invalid",
          "Production adoption readiness must not load JSON state.",
          "Production adoption readiness must not mutate JSON state.",
          "persistAdoptionAssignmentPreparationToPostgres",
          "expect(hardenEnterpriseLmsReadiness).toHaveBeenCalledTimes(1)",
          "expect(assertTenantScoped).not.toHaveBeenCalled()",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateCustomerSuccessMilestone).not.toHaveBeenCalled()",
          "expect(updateTenantSecurityPolicy).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(createAuditLogEntry).not.toHaveBeenCalled()",
          "expect(updateAssignmentDelivery).not.toHaveBeenCalled()",
          "expect(hardenEnterpriseLmsReadiness).not.toHaveBeenCalled()",
          "expect(hardenEnterpriseLaunchApproval).not.toHaveBeenCalled()",
          "expect(buildEnterpriseLaunchEvidencePacketSpy).not.toHaveBeenCalled()",
          "expect(buildEnterpriseProcurementReadinessPacketSpy).not.toHaveBeenCalled()",
          "expect(buildEnterpriseTrustEvidencePacketSpy).not.toHaveBeenCalled()",
          "expect(launchApprovalInput).not.toHaveProperty(\"publishAssignments\")",
          "expect(launchApprovalInput).not.toHaveProperty(\"completeTeacherEnablement\")",
          "expect(launchApprovalInput).not.toHaveProperty(\"syncAssignmentsToLms\")"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseLaunchReadiness.test.ts",
    title: "Launch readiness sign-off and activation validation has fail-closed unit coverage",
    checks: [
      {
        name: "launch-readiness-validation-tests",
        tokens: [
          "rejects malformed tenant launch activation input before state access",
          "rejects malformed tenant launch sign-off input before state access",
          "persists production tenant launch activation through PostgreSQL authority without JSON mutation",
          "persists production tenant launch activation gate audit before rejecting without JSON mutation",
          "requires PostgreSQL authority before production tenant launch activation state access",
          "persists production tenant launch sign-off through PostgreSQL authority without JSON mutation",
          "requires PostgreSQL authority before production tenant launch sign-off state access",
          "loadState should not run for invalid launch activation input.",
          "loadState should not run for invalid launch sign-off input.",
          "Production tenant launch activation must not load JSON state.",
          "Production blocked tenant launch activation must not load JSON state.",
          "Production tenant launch sign-off must not load JSON state.",
          "PostgreSQL-authoritative tenant launch activation requires a PostgreSQL-backed base snapshot.",
          "PostgreSQL-authoritative tenant launch sign-off requires a PostgreSQL-backed base snapshot.",
          "persistTenantLaunchActivationToPostgres",
          "persistTenantLaunchSignOffToPostgres",
          "Enterprise launch activation input is invalid",
          "Enterprise launch sign-off input is invalid",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(assertTenantScoped).not.toHaveBeenCalled()",
          "expect(createAuditLogEntry).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseInvitationAcceptance.ts",
    title: "Invitation workflows use validated identity-access request input",
    checks: [
      {
        name: "invitation-workflow-validation-before-state-access",
        tokens: [
          "const request = validateCreateEnterpriseInvitationInput(input.request);",
          "const acceptance = validateAcceptEnterpriseInvitationInput(input.acceptance);",
          "const invitationId = validateEnterpriseInvitationId(input.invitationId);",
          "function assertInvitationSnapshotTenantScoped",
          "function assertInvitationAcceptanceSnapshotTenantScoped",
          "function assertInvitationAcceptanceRecordTenantScoped",
          "function assertInvitationAcceptanceActorTenantScoped",
          "EnterpriseInvitationAuthoritativePersistenceInput",
          "function shouldUsePostgresAuthoritativeInvitationPersistence",
          "function assertEnterpriseInvitationPersistenceAuthority",
          "PostgreSQL-authoritative invitation mutation requires a PostgreSQL-backed base snapshot.",
          "PostgreSQL-authoritative invitation persistence is required before mutating enterprise invitations in production.",
          "function buildEnterpriseInvitationCreationPersistenceArtifacts",
          "function buildInvitationAcceptanceAuditEntries",
          "const usePostgresAuthoritativePersistence =",
          ": await input.dependencies.loadState();",
          "persistEnterpriseInvitationMutationToPostgres",
          "await input.dependencies.persistEnterpriseInvitationMutationToPostgres!",
          "applyExpiredInvitationAcceptance(",
          "applyInvitationAcceptance({",
          "assertInvitationSnapshotTenantScoped(input.dependencies, input.actor, baselineSnapshot);",
          "assertInvitationAcceptanceSnapshotTenantScoped(input.context, baselineSnapshot);",
          "assertInvitationAcceptanceRecordTenantScoped(",
          "assertInvitationAcceptanceActorTenantScoped(input.context, actor);",
          "request,",
          "acceptance,",
          "acceptance.deviceName"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseAccessReview.ts",
    title: "Access review workflows use validated identity-access request input",
    checks: [
      {
        name: "access-review-workflow-validation-before-state-access",
        tokens: [
          "const request = validateCreateAccessReviewInput(input.request);",
          "const request = validateCompleteAccessReviewInput(input.request);",
          "const request = validateHardenEnterpriseAccessReviewInput(input.request);",
          "function assertAccessReviewSnapshotTenantScoped",
          "function assertAccessReviewRecordTenantScoped",
          "persistAccessReviewMutationToPostgres?:",
          "function shouldUsePostgresAuthoritativeAccessReviewMutation",
          "function assertAccessReviewMutationAuthority",
          "function shouldUsePostgresAuthoritativeAccessReviewReadinessHardening",
          "function assertAccessReviewReadinessHardeningAuthority",
          "PostgreSQL-authoritative access review ${input.operation} requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "PostgreSQL-authoritative access review readiness hardening requires a PostgreSQL-backed base snapshot.",
          "const usePostgresAuthoritativePersistence =",
          "const currentState = usePostgresAuthoritativePersistence || input.baseSnapshot",
          "const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;",
          "baseAuditLog?: AuditLogEntry[];",
          "let evidenceAuditLog = input.baseAuditLog ?? currentState?.auditLog ?? [];",
          "if (usePostgresAuthoritativePersistence) {",
          "await input.dependencies.persistAccessReviewMutationToPostgres!",
          "assertAccessReviewSnapshotTenantScoped(",
          "assertAccessReviewRecordTenantScoped(",
          "request,",
          "request.id",
          "request.resolvedFindingIds",
          "createdAccessReview.snapshot",
          "completion.snapshot",
          "evidenceSnapshot",
          "buildAccessReviewReadinessCreationInput(request)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepositoryAccessReview.ts",
    title: "Access review writes bind production flows to PostgreSQL authority",
    checks: [
      {
        name: "access-review-repository-postgres-authoritative-writer",
        tokens: [
          "mirrorEnterpriseOperationalStateToPostgres",
          "isEnterpriseProductionRuntime",
          "shouldUsePostgresEnterpriseState",
          "function shouldUsePostgresAuthoritativeAccessReviewWrites",
          "persistAccessReviewMutationToPostgres: async ({ auditLog, snapshot }) =>",
          "await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog)",
          "if (shouldUsePostgresAuthoritativeAccessReviewWrites()) {",
          "baseAuditLog: shouldUsePostgresAuthoritativeAccessReviewWrites()",
          "return result;",
          "return maybeMirrorEnterpriseOperationalResultToPostgres(result)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.ts",
    title: "Session policy exception approvals use validated identity-access request input",
    checks: [
      {
        name: "session-policy-exception-validation-before-state-access",
        tokens: [
          "const request = validateCreateSessionPolicyExceptionApprovalInput(input);",
          "const request = validateUpdateSessionPolicyExceptionApprovalInput(input);",
          "function shouldUsePostgresAuthoritativeSessionPolicyExceptionWrites",
          "function assertSessionPolicyExceptionSnapshotTenantScoped",
          "function assertSessionPolicyExceptionSessionTenantScoped",
          "function assertSessionPolicyExceptionApprovalTenantScoped",
          "if (shouldUsePostgresAuthoritativeSessionPolicyExceptionWrites()) {",
          "PostgreSQL-authoritative session policy exception approval requires a PostgreSQL-backed base snapshot.",
          "PostgreSQL-authoritative session policy exception review requires a PostgreSQL-backed base snapshot.",
          "await mirrorEnterpriseOperationalStateToPostgres(",
          "application.auditLog",
          "if (baseSnapshot) {",
          "assertSessionPolicyExceptionSnapshotTenantScoped(actor, baseSnapshot);",
          "const state = await updateState((stateToUpdate) =>",
          "assertSessionPolicyExceptionSnapshotTenantScoped(actor, liveSnapshot);",
          "assertSessionPolicyExceptionSessionTenantScoped(actor, session, liveSnapshot);",
          "assertSessionPolicyExceptionApprovalTenantScoped(actor, approval);",
          "assertSessionPolicyExceptionSnapshotTenantScoped(actor, state.snapshot);",
          "sessionId: request.sessionId",
          "approvalId: request.id",
          "status: request.status"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.ts",
    title: "Curriculum standard writes bind production flows to PostgreSQL operational authority",
    checks: [
      {
        name: "curriculum-standard-repository-postgres-authoritative-writer",
        tokens: [
          "mirrorEnterpriseOperationalStateToPostgres",
          "isEnterpriseProductionRuntime",
          "shouldUsePostgresEnterpriseState",
          "function shouldUsePostgresAuthoritativeCurriculumStandardWrites",
          "persistCurriculumStandardMutationToPostgres: async ({ auditLog, snapshot }) =>",
          "await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog)",
          "if (shouldUsePostgresAuthoritativeCurriculumStandardWrites()) {",
          "return snapshot;",
          "return maybeMirrorEnterpriseOperationalSnapshotToPostgres(snapshot)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepositoryCurriculumStandards.test.ts",
    title: "Repository curriculum standard PostgreSQL writer wiring has unit coverage",
    checks: [
      {
        name: "curriculum-standard-repository-postgres-authoritative-writer-tests",
        tokens: [
          "writes production curriculum standard create and update through PostgreSQL operational authority without JSON mutation",
          "Production curriculum standard mutation must not load JSON state.",
          "Production curriculum standard mutation must not update JSON state.",
          "Production curriculum standard mutation must not use operational mirror fallback.",
          "mirrorEnterpriseOperationalStateToPostgres",
          "maybeMirrorEnterpriseOperationalSnapshotToPostgres",
          "curriculum.standard.created",
          "curriculum.standard.updated",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(maybeMirrorEnterpriseOperationalSnapshotToPostgres).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.ts",
    title: "Launch operations policy writes bind production flows to PostgreSQL tenant-admin authority",
    checks: [
      {
        name: "launch-operations-policy-repository-postgres-authoritative-writer",
        tokens: [
          "withPostgresTransaction",
          "mirrorTenantAdminSnapshotToPostgres",
          "mirrorEnterpriseIdentityStateToPostgres",
          "isEnterpriseProductionRuntime",
          "shouldUsePostgresEnterpriseState",
          "function shouldUsePostgresAuthoritativeLaunchOperationsPolicyWrites",
          "persistLaunchOperationsPolicyUpdateToPostgres: async ({ auditLog, snapshot }) =>",
          "withPostgresTransaction(async (client) =>",
          "mirrorTenantAdminSnapshotToPostgres(snapshot, client)",
          "mirrorEnterpriseIdentityStateToPostgres(snapshot, auditLog, client)",
          "if (shouldUsePostgresAuthoritativeLaunchOperationsPolicyWrites()) {",
          "return snapshot;",
          "return maybeMirrorEnterpriseOperationalSnapshotToPostgres(snapshot)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseDemoSession.ts",
    title: "Demo session creation uses validated identity-access request input before state access",
    checks: [
      {
        name: "demo-session-validation-before-state-access",
        tokens: [
          "const request = validateCreateEnterpriseDemoSessionInput(input.request);",
          "isEnterpriseProductionRuntime",
          "function isEnterpriseDemoSessionCreationDisabled",
          "isEnterpriseDemoSessionCreationDisabled()",
          "Demo session creation is disabled.",
          "function assertEnterpriseDemoSessionSnapshotTenantScoped",
          "function assertEnterpriseDemoSessionRecordTenantScoped",
          "function assertEnterpriseDemoSessionActorTenantScoped",
          "if (input.baseSnapshot) {",
          "const currentState = await input.dependencies.loadState();",
          "assertEnterpriseDemoSessionSnapshotTenantScoped(input.context, baselineSnapshot);",
          "assertEnterpriseDemoSessionSnapshotTenantScoped(input.context, liveSnapshot);",
          "assertEnterpriseDemoSessionRecordTenantScoped(",
          "assertEnterpriseDemoSessionActorTenantScoped(input.context, actor);",
          "request,",
          "request.deviceName"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseSsoSessionPipeline.ts",
    title: "SSO session creation uses validated identity-access request input before state access",
    checks: [
      {
        name: "sso-session-validation-before-state-access",
        tokens: [
          "const request = validateCreateEnterpriseSsoSessionInput(input.request);",
          "function assertSsoSessionSnapshotTenantScoped",
          "function assertSsoSessionCandidateTenantScoped",
          "function assertSsoSessionRecordTenantScoped",
          "function assertSsoSessionActorTenantScoped",
          "function assertSsoSessionLiveCapacityPlanCovered",
          "interface SsoSessionAuthoritativePersistenceInput",
          "function createSsoSessionCreationArtifacts",
          "async function recordBlockedSsoSessionAttempt",
          "buildBlockedSessionNotification",
          "blockedSessionAuditMetadata",
          "function assertSsoSessionPersistenceAuthority",
          "function shouldUsePostgresAuthoritativeSsoSessionPersistence",
          "isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState()",
          "PostgreSQL-authoritative SSO session creation requires a PostgreSQL-backed base snapshot.",
          "PostgreSQL-authoritative SSO session persistence is required",
          "persistSsoSessionCreationToPostgres",
          "assertSsoSessionCandidateTenantScoped(input.contextTenantId, candidate);",
          "if (input.baseSnapshot) {",
          "usePostgresAuthoritativePersistence",
          "const currentState = usePostgresAuthoritativePersistence",
          ": await input.dependencies.loadState();",
          "assertSsoSessionSnapshotTenantScoped(input.context, baselineSnapshot);",
          "assertSsoSessionActorTenantScoped(input.context, capacityActor);",
          "assertSsoSessionRecordTenantScoped(",
          "assertSsoSessionActorTenantScoped(input.context, actor);",
          "assertSsoSessionSnapshotTenantScoped(input.context, liveSnapshot);",
          "await input.dependencies.persistSsoSessionCreationToPostgres!",
          "const livePreparation = prepareSsoSessionCreation({",
          "if (livePreparation.preflightBlock) {",
          "assertSsoSessionLiveCapacityPlanCovered({",
          "livePreparation.provisioningPlan.subject",
          "request,",
          "request.deviceName"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepositoryIdentityAccess.ts",
    title: "Repository identity session writes bind production flows to PostgreSQL authority",
    checks: [
      {
        name: "sso-session-repository-postgres-authoritative-writer",
        tokens: [
          "persistEnterpriseIdentityMutationDeltaToPostgres",
          "isEnterpriseProductionRuntime",
          "shouldUsePostgresEnterpriseState",
          "function shouldUsePostgresAuthoritativeSessionWrites",
          "persistSsoSessionCreationToPostgres: async ({ auditLog, snapshot }) =>",
          "return withPostgresTransaction(async (client) => {",
          "issuedSessionToken = issueCreatedSessionToken({ auditLog, snapshot });",
          "client,",
          "sessionTokenMirrorOptions(issuedSessionToken)",
          "previousSnapshot: requiredIdentityMutationBaseSnapshot(",
          "\"SSO session creation\"",
          "if (shouldUsePostgresAuthoritativeSessionWrites()) {",
          "return attachIssuedSessionToken(result, issuedSessionToken);",
          "mirrorIssuedSessionResultToPostgres(result)"
        ],
        forbiddenTokens: ["mirrorEnterpriseIdentityStateToPostgres"]
      },
      {
        name: "invitation-repository-postgres-authoritative-writer",
        tokens: [
          "persistEnterpriseInvitationMutationToPostgres: async ({ auditLog, snapshot }) =>",
          "persistEnterpriseIdentityMutationDeltaToPostgres",
          "previousSnapshot: requiredIdentityMutationBaseSnapshot(",
          "\"invitation creation\"",
          "\"invitation revocation\"",
          "\"invitation acceptance\"",
          "if (shouldUsePostgresAuthoritativeSessionWrites()) {",
          "return attachIssuedSessionToken(result, issuedSessionToken);",
          "return snapshot;",
          "mirrorIssuedSessionResultToPostgres(result)",
          "maybeMirrorEnterpriseIdentitySnapshotToPostgres(snapshot)"
        ],
        forbiddenTokens: ["mirrorEnterpriseIdentityStateToPostgres"]
      },
      {
        name: "session-revocation-repository-postgres-authoritative-writer",
        tokens: [
          "persistEnterpriseSessionRevocationToPostgres: async ({ auditLog, snapshot }) =>",
          "persistEnterpriseIdentityMutationDeltaToPostgres",
          "previousSnapshot: requiredIdentityMutationBaseSnapshot(",
          "\"session revocation\"",
          "if (shouldUsePostgresAuthoritativeSessionWrites()) {",
          "return snapshot;",
          "maybeMirrorEnterpriseIdentitySnapshotToPostgres(snapshot)"
        ],
        forbiddenTokens: ["mirrorEnterpriseIdentityStateToPostgres"]
      },
      {
        name: "user-deprovisioning-repository-postgres-authoritative-writer",
        tokens: [
          "persistEnterpriseUserDeprovisioningToPostgres: async ({ auditLog, snapshot }) =>",
          "withPostgresTransaction(async (client) => {",
          "persistEnterpriseIdentityMutationDeltaToPostgres",
          "client,",
          "previousSnapshot: requiredIdentityMutationBaseSnapshot(",
          "\"user deprovisioning\"",
          "await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog, client);",
          "if (shouldUsePostgresAuthoritativeSessionWrites()) {",
          "return result;",
          "maybeMirrorEnterpriseOperationalResultToPostgres(result)"
        ],
        forbiddenTokens: ["mirrorEnterpriseIdentityStateToPostgres"]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepositoryTenantAdmin.ts",
    title: "Repository tenant-admin workspace mode writes bind production flows to PostgreSQL authority",
    checks: [
      {
        name: "workspace-mode-repository-postgres-authoritative-writer",
        tokens: [
          "mirrorEnterpriseOperationalStateToPostgres",
          "mirrorEnterpriseIdentityStateToPostgres",
          "mirrorTenantAdminSnapshotToPostgres",
          "withPostgresTransaction",
          "isEnterpriseProductionRuntime",
          "shouldUsePostgresEnterpriseState",
          "function shouldUsePostgresAuthoritativeTenantAdminWrites",
          "async function persistTenantAdminSettingsMutationToPostgres",
          "async function persistTenantAdminIdentityMutationToPostgres",
          "async function persistTenantAdminOperationalMutationToPostgres",
          "persistWorkspaceModeUpdateToPostgres: persistTenantAdminSettingsMutationToPostgres",
          "persistSchoolBrandingUpdateToPostgres:",
          "persistTenantSecurityPolicyUpdateToPostgres:",
          "persistTenantPlanUpdateToPostgres: persistTenantAdminSettingsMutationToPostgres",
          "persistTenantExportPolicyUpdateToPostgres:",
          "persistSsoConfigurationUpdateToPostgres:",
          "persistSsoClaimMappingUpsertToPostgres:",
          "persistSsoClaimsEvaluationToPostgres:",
          "persistOrganizationUnitMutationToPostgres:",
          "persistRbacMutationToPostgres: persistTenantAdminIdentityMutationToPostgres",
          "persistTeacherSeatInvitationToPostgres:",
          "persistClassroomGroupCreationToPostgres:",
          "persistStudentAccountCreationToPostgres:",
          "withPostgresTransaction(async (client) =>",
          "await mirrorTenantAdminSnapshotToPostgres(input.snapshot, client)",
          "await mirrorEnterpriseIdentityStateToPostgres(input.snapshot, input.auditLog, client)",
          "await mirrorEnterpriseOperationalStateToPostgres(input.snapshot, input.auditLog)",
          "if (shouldUsePostgresAuthoritativeTenantAdminWrites()) {",
          "return snapshot;",
          "return maybeMirrorTenantAdminSnapshotToPostgres(snapshot)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseSessionRevocation.ts",
    title: "Session revocation uses validated session identifiers before state access",
    checks: [
      {
        name: "session-revocation-validation-before-state-access",
        tokens: [
          "const sessionId = validateEnterpriseSessionId(input.sessionId);",
          "const actor = validateEnterpriseSessionRevocationActor(input.actor);",
          "function validateEnterpriseSessionRevocationActor",
          "Enterprise session revocation actor is invalid",
          "EnterpriseSessionRevocationAuthoritativePersistenceInput",
          "function assertEnterpriseSessionRevocationSnapshotTenantScoped",
          "function assertEnterpriseSessionRevocationRecordTenantScoped",
          "Session revocation base snapshot",
          "Session revocation baseline snapshot",
          "Session revocation baseline session",
          "Session revocation live snapshot",
          "Session revocation live session",
          "Session revocation final snapshot",
          "Session revocation final record",
          "Persisted session revocation snapshot",
          "Persisted session revocation record",
          "function shouldUsePostgresAuthoritativeSessionRevocationPersistence",
          "function assertEnterpriseSessionRevocationPersistenceAuthority",
          "PostgreSQL-authoritative session revocation requires a PostgreSQL-backed base snapshot.",
          "PostgreSQL-authoritative session revocation persistence is required before revoking enterprise sessions in production.",
          "function buildEnterpriseSessionRevocationArtifacts",
          "if (input.baseSnapshot) {",
          "const usePostgresAuthoritativePersistence =",
          ": await input.dependencies.loadState();",
          "persistEnterpriseSessionRevocationToPostgres",
          "await input.dependencies.persistEnterpriseSessionRevocationToPostgres!",
          "assertEnterpriseSessionRevocationSnapshotTenantScoped({",
          "assertEnterpriseSessionRevocationRecordTenantScoped({",
          "findEnterpriseSessionOrThrow(baselineSnapshot, sessionId)",
          "input.dependencies.assertTenantScoped(actor, session.tenantId);",
          "input.dependencies.assertTenantScoped(actor, liveSession.tenantId);",
          "nextState.snapshot",
          "state.snapshot",
          "sessionToUpdate.id === input.sessionId",
          "session.revoked"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseUserDeprovisioning.ts",
    title: "User deprovisioning uses validated identity-access request input before state access",
    checks: [
      {
        name: "user-deprovisioning-validation-before-state-access",
        tokens: [
          "const request = validateDeprovisionEnterpriseUserInput(input.request);",
          "function shouldUsePostgresAuthoritativeDeprovisioningPersistence",
          "function assertEnterpriseUserDeprovisioningPersistenceAuthority",
          "function assertEnterpriseUserDeprovisioningSnapshotTenantScoped",
          "function buildEnterpriseUserDeprovisioningAuditEntries",
          "PostgreSQL-authoritative user deprovisioning requires a PostgreSQL-backed base snapshot.",
          "PostgreSQL-authoritative user deprovisioning persistence is required before deprovisioning enterprise users in production.",
          "const usePostgresAuthoritativePersistence =",
          ": await input.dependencies.loadState();",
          "persistEnterpriseUserDeprovisioningToPostgres",
          "await input.dependencies.persistEnterpriseUserDeprovisioningToPostgres!",
          "mutation: request",
          "initialPreparation.targetTenantId ?? baselineSnapshot.tenant.id",
          "livePreparation.targetTenantId ?? liveSnapshot.tenant.id",
          "\"session.revoked\""
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseInvitationAcceptance.test.ts",
    title: "Invitation boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "invitation-validation-tests",
        tokens: [
          "rejects malformed invitation creation input before state access",
          "rejects malformed invitation acceptance input before state access",
          "rejects malformed invitation revocation ids before state access",
          "persists production invitation creation through PostgreSQL authority without file mutation",
          "requires a PostgreSQL-backed base snapshot for production invitation mutation",
          "persists production invitation revocation through PostgreSQL authority without file mutation",
          "persists production invitation acceptance through PostgreSQL authority without file mutation",
          "requires a PostgreSQL-backed base snapshot for production invitation acceptance",
          "persists expired production invitation acceptance through PostgreSQL authority before rejecting",
          "rejects cross-tenant invitation creation base snapshots before state access",
          "rejects cross-tenant invitation creation live snapshots before audit persistence",
          "rejects cross-tenant invitation acceptance base snapshots before state access",
          "rejects cross-tenant invitation acceptance subjects before session creation",
          "rejects cross-tenant invitation acceptance sessions before persistence",
          "rejects cross-tenant invitation acceptance live snapshots before audit persistence",
          "rejects cross-tenant invitation revocation base snapshots before state access",
          "Invalid invitation creation input must not load state.",
          "Invalid invitation acceptance input must not load state.",
          "Invalid invitation revocation input must not load state.",
          "Production invitation creation must not load JSON state.",
          "Production invitation creation must not update JSON state.",
          "Production invitation revocation must not load JSON state.",
          "Production invitation revocation must not update JSON state.",
          "Production invitation acceptance must not load JSON state.",
          "Production invitation acceptance must not update JSON state.",
          "Expired production invitation acceptance must not load JSON state.",
          "Expired production invitation acceptance must not update JSON state.",
          "PostgreSQL-authoritative invitation mutation requires a PostgreSQL-backed base snapshot.",
          "persistEnterpriseInvitationMutationToPostgres",
          "Cross-tenant invitation creation must not load state.",
          "Cross-tenant invitation acceptance must not load state.",
          "Cross-tenant invitation revocation must not load state.",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(createAuditLogEntry).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseDemoSession.test.ts",
    title: "Demo session boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "demo-session-validation-tests",
        tokens: [
          "rejects malformed demo session input before state access",
          "rejects cross-tenant demo session base snapshots before state access",
          "rejects cross-tenant demo session current state before session creation",
          "rejects cross-tenant demo session live snapshots before session creation",
          "rejects cross-tenant demo session records before audit persistence",
          "rejects cross-tenant demo session actors before audit persistence",
          "blocks enterprise production demo session creation before state access",
          "loadState should not run for invalid demo session input.",
          "Enterprise production demo session creation must not load JSON state.",
          "Enterprise production demo session creation must not update JSON state.",
          "Cross-tenant demo session must not load state.",
          "Demo session creation is disabled.",
          "Demo session snapshot is not scoped to the request tenant.",
          "Demo session record is not scoped to the request tenant.",
          "Demo session actor is not scoped to the request tenant.",
          "Enterprise demo session input is invalid",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(createAuditLogEntry).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseSsoSessionPipeline.test.ts",
    title: "SSO session boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "sso-session-validation-tests",
        tokens: [
          "rejects malformed SSO session input before state access",
          "rejects cross-tenant SSO base snapshots before state access",
          "requires PostgreSQL-authoritative SSO session persistence in production before state access",
          "persists production SSO sessions through PostgreSQL authority without file mutation",
          "persists blocked production SSO attempts through PostgreSQL authority without file mutation",
          "rejects cross-tenant SSO existing staff subjects before capacity or session creation",
          "rejects cross-tenant SSO capacity actors before seat capacity checks",
          "rejects cross-tenant SSO session records before audit persistence",
          "rejects cross-tenant SSO live snapshots before audit persistence",
          "rejects stale SSO baselines when live provider disconnects before session creation",
          "rejects stale SSO baselines when live capacity needs an unchecked seat",
          "loadState should not run for invalid SSO session input.",
          "Production SSO session creation must not load file-backed state.",
          "Blocked production SSO attempts must not load file-backed state.",
          "Cross-tenant SSO session must not load state.",
          "SSO session snapshot is not scoped to the request tenant.",
          "PostgreSQL-authoritative SSO session persistence is required",
          "persistSsoSessionCreationToPostgres",
          "SSO staff subject is not scoped to the request tenant.",
          "SSO session actor is not scoped to the request tenant.",
          "SSO session record is not scoped to the request tenant.",
          "SSO session capacity must be rechecked against live tenant state.",
          "Enterprise SSO session input is invalid",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(recordBlockedSessionAttempt).not.toHaveBeenCalled()",
          "expect(assertStaffSeatCapacity).not.toHaveBeenCalled()",
          "expect(createAuditLogEntry).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepositoryIdentityAccess.test.ts",
    title: "Repository identity session PostgreSQL writer wiring has unit coverage",
    checks: [
      {
        name: "sso-session-repository-postgres-authoritative-writer-tests",
        tokens: [
          "writes production SSO sessions through PostgreSQL identity authority without JSON mutation",
          "blocks production demo session creation before JSON state or mirror fallback",
          "writes production user deprovisioning through PostgreSQL identity and operational authority without JSON mutation",
          "writes production session revocation through PostgreSQL identity authority without JSON mutation",
          "writes production invitation creation and revocation through PostgreSQL identity authority without JSON mutation",
          "writes production invitation acceptance through PostgreSQL identity authority without JSON mutation",
          "Production SSO session creation must not load JSON state.",
          "Production SSO session creation must not update JSON state.",
          "Production SSO session creation must not use JSON mirror fallback.",
          "Production demo session creation must not load JSON state.",
          "Production demo session creation must not update JSON state.",
          "Production demo session creation must not use JSON mirror fallback.",
          "Production user deprovisioning must not load JSON state.",
          "Production user deprovisioning must not update JSON state.",
          "Production user deprovisioning must not use operational mirror fallback.",
          "withPostgresTransaction",
          "Production session revocation must not load JSON state.",
          "Production session revocation must not update JSON state.",
          "Production session revocation must not use JSON mirror fallback.",
          "Production invitation mutation must not load JSON state.",
          "Production invitation mutation must not update JSON state.",
          "Production invitation mutation must not use JSON mirror fallback.",
          "Production invitation acceptance must not load JSON state.",
          "Production invitation acceptance must not update JSON state.",
          "Production invitation acceptance must not use JSON mirror fallback.",
          "expect(withPostgresTransaction).toHaveBeenCalledTimes(1);",
          "persistEnterpriseIdentityMutationDeltaToPostgres",
          "expect(persistEnterpriseIdentityMutationDeltaToPostgres).toHaveBeenCalledWith(",
          "previousSnapshot: baseSnapshot,",
          "client: transactionClient,",
          "transactionClient",
          "mirrorEnterpriseOperationalStateToPostgres",
          "maybeMirrorEnterpriseIdentityResultToPostgres",
          "maybeMirrorEnterpriseIdentitySnapshotToPostgres",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(maybeMirrorEnterpriseIdentityResultToPostgres).not.toHaveBeenCalled()"
        ],
        forbiddenTokens: [
          "expect(mirrorEnterpriseIdentityStateToPostgres).toHaveBeenCalledWith("
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepositoryIdentityAccess.ts",
    title: "Repository demo session creation fails closed before production mirror fallback",
    checks: [
      {
        name: "demo-session-repository-production-fail-closed-before-mirror",
        tokens: [
          "import { EnterpriseRepositoryError } from \"./enterpriseErrors\";",
          "if (shouldUsePostgresAuthoritativeSessionWrites()) {",
          "throw new EnterpriseRepositoryError(403, \"Demo session creation is disabled.\");",
          "return mirrorIssuedSessionResultToPostgres(result);"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepositoryTenantAdmin.test.ts",
    title: "Repository tenant-admin settings PostgreSQL writer wiring has unit coverage",
    checks: [
      {
        name: "tenant-admin-settings-repository-postgres-authoritative-writer-tests",
        tokens: [
          "writes production workspace mode through PostgreSQL tenant-admin and identity authority without JSON mutation",
          "writes production school branding through PostgreSQL tenant-admin and identity authority without JSON mutation",
          "writes production tenant-admin policy, security, and plan settings through PostgreSQL authority without JSON mutation",
          "Production workspace mode update must not load JSON state.",
          "Production workspace mode update must not update JSON state.",
          "Production workspace mode update must not use tenant-admin mirror fallback.",
          "Production school branding update must not load JSON state.",
          "Production school branding update must not update JSON state.",
          "Production school branding update must not use tenant-admin mirror fallback.",
          "Production tenant-admin settings update must not load JSON state.",
          "Production tenant-admin settings update must not update JSON state.",
          "Production tenant-admin settings update must not use tenant-admin mirror fallback.",
          "export.policy.updated",
          "tenant.security.updated",
          "billing.plan.updated",
          "withPostgresTransaction",
          "mirrorTenantAdminSnapshotToPostgres",
          "mirrorEnterpriseIdentityStateToPostgres",
          "maybeMirrorTenantAdminSnapshotToPostgres",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(maybeMirrorTenantAdminSnapshotToPostgres).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepositoryLaunchOperationsPolicy.test.ts",
    title: "Repository launch operations policy PostgreSQL writer wiring has unit coverage",
    checks: [
      {
        name: "launch-operations-policy-repository-postgres-authoritative-writer-tests",
        tokens: [
          "writes production launch operations policy through PostgreSQL tenant-admin and identity authority without JSON mutation",
          "Production launch operations policy update must not load JSON state.",
          "Production launch operations policy update must not update JSON state.",
          "Production launch operations policy update must not use operational mirror fallback.",
          "withPostgresTransaction",
          "mirrorTenantAdminSnapshotToPostgres",
          "mirrorEnterpriseIdentityStateToPostgres",
          "maybeMirrorEnterpriseOperationalSnapshotToPostgres",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(maybeMirrorEnterpriseOperationalSnapshotToPostgres).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseSessionRevocation.test.ts",
    title: "Session revocation boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "session-revocation-validation-tests",
        tokens: [
          "rejects malformed session revocation identifiers before state access",
          "rejects malformed session revocation actors before state access",
          "persists production session revocation through PostgreSQL authority without file mutation",
          "rejects cross-tenant persisted production session revocation snapshots",
          "rejects cross-tenant persisted production session revocation records",
          "requires a PostgreSQL-backed base snapshot for production session revocation",
          "rejects cross-tenant session revocation base snapshots before state access",
          "rejects cross-tenant session revocation current state before session lookup",
          "rejects cross-tenant session revocation live snapshots before audit persistence",
          "rejects cross-tenant session revocation final snapshots before returning evidence",
          "loadState should not run for invalid session revocation input.",
          "Production session revocation must not load JSON state.",
          "Production session revocation must not update JSON state.",
          "PostgreSQL-authoritative session revocation requires a PostgreSQL-backed base snapshot.",
          "persistEnterpriseSessionRevocationToPostgres",
          "Cross-tenant session revocation must not load state.",
          "Enterprise session revocation actor is invalid",
          "Session revocation base snapshot is not scoped to the acting tenant.",
          "Session revocation baseline snapshot is not scoped to the acting tenant.",
          "Session revocation live snapshot is not scoped to the acting tenant.",
          "Session revocation final snapshot is not scoped to the acting tenant.",
          "Persisted session revocation snapshot is not scoped to the acting tenant.",
          "Persisted session revocation record is not scoped to the acting tenant.",
          "Enterprise session id input is invalid",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(assertTenantScoped).not.toHaveBeenCalled()",
          "expect(createAuditLogEntry).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseUserDeprovisioning.test.ts",
    title: "User deprovisioning boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "user-deprovisioning-validation-tests",
        tokens: [
          "rejects malformed deprovisioning input before state access",
          "persists production user deprovisioning through PostgreSQL authority without file mutation",
          "requires a PostgreSQL-backed base snapshot for production user deprovisioning",
          "reason: \"Unsafe\\u0000reason\"",
          "tenantId: \"tenant_escape\"",
          "userId: \"../teacher_001\"",
          "userType: \"staff\"",
          "Enterprise user deprovisioning input is invalid",
          "Production user deprovisioning must not load JSON state.",
          "Production user deprovisioning must not update JSON state.",
          "PostgreSQL-authoritative user deprovisioning requires a PostgreSQL-backed base snapshot.",
          "persistEnterpriseUserDeprovisioningToPostgres",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(assertTenantScoped).not.toHaveBeenCalled()",
          "expect(createAuditLogEntry).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseAccessReview.test.ts",
    title: "Access review boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "access-review-validation-tests",
        tokens: [
          "rejects malformed access review creation input before state access",
          "rejects malformed access review completion input before state access",
          "rejects malformed access review readiness hardening input before state access",
          "persists production access review creation through PostgreSQL authority without file mutation",
          "requires PostgreSQL authority before production access review creation state access",
          "persists production access review completion through PostgreSQL authority without file mutation",
          "hardens production access review readiness through PostgreSQL child snapshots without file reloads",
          "requires PostgreSQL authority before production access review readiness state access",
          "Production access review creation must not load JSON state.",
          "Production access review creation must not mutate JSON state.",
          "Production access review completion must not load JSON state.",
          "Production access review completion must not mutate JSON state.",
          "Production access review readiness must not load JSON state.",
          "PostgreSQL-authoritative access review creation requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "PostgreSQL-authoritative access review readiness hardening requires a PostgreSQL-backed base snapshot.",
          "persistAccessReviewMutationToPostgres",
          "rejects cross-tenant access review creation final state before returning review",
          "rejects cross-tenant access review completion final state before returning review",
          "rejects cross-tenant access review readiness base snapshots before child workflows or evidence",
          "rejects cross-tenant access review readiness creation snapshots before completion",
          "rejects cross-tenant access review readiness completion snapshots before final evidence state",
          "rejects cross-tenant access review readiness final state before evidence packets",
          "Invalid access review creation input must not load state.",
          "Invalid access review completion input must not load state.",
          "Invalid access review readiness input must not load state.",
          "Tenant mismatch",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(createAuditLogEntry).not.toHaveBeenCalled()",
          "expect(createAuditLogEntry).toHaveBeenCalledTimes(1)",
          "expect(createAccessReview).not.toHaveBeenCalled()",
          "expect(completeAccessReview).not.toHaveBeenCalled()",
          "expect(buildEnterpriseProcurementReadinessPacket).not.toHaveBeenCalled()",
          "expect(buildEnterpriseTrustEvidencePacket).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.test.ts",
    title: "Session policy exception boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "session-policy-exception-validation-tests",
        tokens: [
          "rejects malformed session policy exception requests before state file access",
          "rejects malformed session policy exception review input before state file access",
          "rejects cross-tenant session policy exception approval base snapshots before state access",
          "rejects cross-tenant session policy exception review base snapshots before state access",
          "rejects cross-tenant session policy exception approval final state before mirroring",
          "rejects cross-tenant session policy exception review final approval before mirroring",
          "writes production session policy exception approval through PostgreSQL operational authority without JSON mutation",
          "writes production session policy exception review through PostgreSQL operational authority without JSON mutation",
          "requires a PostgreSQL-backed base snapshot for production session policy exception writes",
          "Enterprise session policy exception approval input is invalid",
          "Enterprise session policy exception review input is invalid",
          "PostgreSQL-authoritative session policy exception approval requires a PostgreSQL-backed base snapshot.",
          "PostgreSQL-authoritative session policy exception review requires a PostgreSQL-backed base snapshot.",
          "session.policy_exception.requested",
          "session.policy_exception.reviewed",
          "mirrorEnterpriseOperationalStateToPostgres",
          "Requested record does not belong to the active tenant.",
          "Tenant mismatch",
          "await expect(access(process.env.ENTERPRISE_STATE_FILE!)).rejects.toThrow();",
          "expect(maybeMirrorEnterpriseOperationalResultToPostgres).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(updateState).toHaveBeenCalledTimes(1)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.test.ts",
    title: "Launch approval repository PostgreSQL-authoritative production wiring has unit coverage",
    checks: [
      {
        name: "launch-approval-repository-postgres-authoritative-writer-tests",
        tokens: [
          "routes production launch approval hardening through PostgreSQL authority without mirror fallback",
          "Production launch approval must not use mirror fallback.",
          "runEnterpriseLaunchApprovalHardeningWorkflow",
          "baseAuditLog).toEqual([])",
          "expect(result).toBe(launchApprovalResult)",
          "expect(runEnterpriseLaunchApprovalHardeningWorkflow).toHaveBeenCalledTimes(1)",
          "expect(maybeMirrorEnterpriseOperationalResultToPostgres).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.test.ts",
    title: "Adoption readiness repository PostgreSQL-authoritative production wiring has unit coverage",
    checks: [
      {
        name: "adoption-readiness-repository-postgres-authoritative-writer-tests",
        tokens: [
          "routes production adoption readiness hardening through PostgreSQL authority without mirror fallback",
          "routes production LMS readiness hardening through PostgreSQL learning authority without mirror fallback",
          "Production adoption readiness must not use mirror fallback.",
          "Production LMS readiness must not use operational mirror fallback.",
          "runEnterpriseAdoptionReadinessHardeningWorkflow",
          "runEnterpriseLmsReadinessHardeningWorkflow",
          "baseAuditLog).toEqual([])",
          "persistAdoptionAssignmentPreparationToPostgres",
          "persistLmsReadinessMutationToPostgres",
          "expect(result).toBe(adoptionReadinessResult)",
          "expect(result).toBe(lmsReadinessResult)",
          "expect(runEnterpriseAdoptionReadinessHardeningWorkflow).toHaveBeenCalledTimes(1)",
          "expect(runEnterpriseLmsReadinessHardeningWorkflow).toHaveBeenCalledTimes(1)",
          "expect(mirrorEnterpriseOperationalStateToPostgres).toHaveBeenCalledWith(",
          "expect(mirrorEnterpriseLearningStateToPostgres).toHaveBeenCalledWith(",
          "expect(maybeMirrorEnterpriseOperationalResultToPostgres).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.test.ts",
    title: "Customer success repository PostgreSQL-authoritative production wiring has unit coverage",
    checks: [
      {
        name: "customer-success-repository-postgres-authoritative-writer-tests",
        tokens: [
          "routes production customer success mutations through PostgreSQL authority without mirror fallback",
          "Production customer success mutations must not use mirror fallback.",
          "runTenantHealthReviewWorkflow",
          "runCustomerSuccessMilestoneUpdateWorkflow",
          "persistCustomerSuccessMutationToPostgres",
          "expect(runTenantHealthReviewWorkflow).toHaveBeenCalledTimes(1)",
          "expect(runCustomerSuccessMilestoneUpdateWorkflow).toHaveBeenCalledTimes(1)",
          "expect(mirrorEnterpriseOperationalStateToPostgres).toHaveBeenCalledTimes(2)",
          "expect(maybeMirrorEnterpriseOperationalSnapshotToPostgres).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.ts",
    title: "Report export repository uses PostgreSQL-authoritative production persistence",
    checks: [
      {
        name: "report-export-repository-postgres-authoritative-writer",
        tokens: [
          "function shouldUsePostgresAuthoritativeReportExportWrites",
          "baseAuditLog: shouldUsePostgresAuthoritativeReportExportWrites()",
          "persistEnterpriseReportExportToPostgres: async ({ auditLog, snapshot }) =>",
          "await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog)",
          "if (shouldUsePostgresAuthoritativeReportExportWrites()) {",
          "return snapshot;",
          "return maybeMirrorEnterpriseOperationalSnapshotToPostgres(snapshot)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.test.ts",
    title: "Report export repository PostgreSQL-authoritative production wiring has unit coverage",
    checks: [
      {
        name: "report-export-repository-postgres-authoritative-writer-tests",
        tokens: [
          "routes PostgreSQL-backed report exports through delta authority without mirror fallback",
          "Production report exports must not use mirror fallback.",
          "runEnterpriseReportExportWorkflow",
          "persistEnterpriseReportExportToPostgres",
          "persistEnterpriseOperationalCollectionDeltaToPostgres",
          "expect(input.baseAuditLog).toEqual([])",
          "expect(runEnterpriseReportExportWorkflow).toHaveBeenCalledTimes(1)",
          "expect(persistEnterpriseOperationalCollectionDeltaToPostgres).toHaveBeenCalledWith({",
          "collections: [{ field: \"reportExports\", recordType: \"report_export\" }]",
          "expect(mirrorEnterpriseOperationalStateToPostgres).not.toHaveBeenCalled()",
          "expect(maybeMirrorEnterpriseOperationalSnapshotToPostgres).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.ts",
    title: "Compliance policy repository uses PostgreSQL-authoritative production persistence",
    checks: [
      {
        name: "compliance-policy-repository-postgres-authoritative-writer",
        tokens: [
          "function shouldUsePostgresAuthoritativeCompliancePolicyRuleWrites",
          "persistCompliancePolicyRuleUpdateToPostgres: async ({ auditLog, snapshot }) =>",
          "await persistEnterpriseOperationalRecordsToPostgres({",
          "recordType: \"compliance_policy\"",
          "if (shouldUsePostgresAuthoritativeCompliancePolicyRuleWrites()) {",
          "return snapshot;",
          "return maybeMirrorEnterpriseOperationalSnapshotToPostgres(snapshot)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepository.test.ts",
    title: "Compliance policy repository PostgreSQL-authoritative production wiring has unit coverage",
    checks: [
      {
        name: "compliance-policy-repository-postgres-authoritative-writer-tests",
        tokens: [
          "routes production compliance policy rule updates through PostgreSQL authority without mirror fallback",
          "Production compliance policy updates must not use full operational mirror.",
          "runCompliancePolicyRuleUpdateWorkflow",
          "persistCompliancePolicyRuleUpdateToPostgres",
          "persistEnterpriseOperationalRecordsToPostgres",
          "expect(runCompliancePolicyRuleUpdateWorkflow).toHaveBeenCalledTimes(1)",
          "expect(mirrorEnterpriseOperationalStateToPostgres).not.toHaveBeenCalled()",
          "expect(maybeMirrorEnterpriseOperationalSnapshotToPostgres).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseSnapshotScope.ts",
    title: "Enterprise snapshot and auth responses are secret-safe allow-listed DTOs",
    checks: [
      {
        name: "enterprise-snapshot-secret-allowlist",
        tokens: [
          "sanitizeIdentityProviderDirectorySyncJob",
          "sanitizeEnterpriseSnapshotSecrets",
          "sanitizeEnterpriseSnapshotReferences",
          "sanitizeSsoClaimsEvaluationSecrets",
          "sanitizeEnterpriseAuthResultSecrets",
          "key === \"snapshot\" && isRecord(entryValue)",
          "normalizedClaims: {}",
          "webhookSecretConfigured: job.webhookSecretConfigured",
          "sampleUsers: sanitizeEnterpriseSensitiveValue(",
          "job.sampleUsers",
          "const snapshotSensitiveAssignmentPattern",
          "const snapshotSensitiveUrlEncodedAssignmentPattern",
          "function sanitizeEnterpriseSensitiveString",
          "redactEnterpriseKnownCredentialText(value, redactedEnterpriseSnapshotValue)",
          "return sanitizeEnterpriseSensitiveString(value)",
          "`Bearer ${redactedEnterpriseSnapshotValue}`",
          "`vault://${redactedEnterpriseSnapshotValue}`",
          "\"authorizationheader\"",
          "\"authorizationcode\"",
          "\"cookieheader\"",
          "\"setcookie\"",
          "\"sessionid\"",
          "\"jwtassertion\"",
          "\"samlresponse\"",
          "\"oauthcode\"",
          "\"csrftoken\"",
          "\"xsrftoken\""
        ],
        forbiddenTokens: [
          "const { webhookSecret",
          "webhookSecretHash: job.webhookSecretHash",
          "webhookSecretPreview: job.webhookSecretPreview",
          "webhookSecret: job.webhookSecret",
          "sampleUsers: job.sampleUsers"
        ]
      }
    ]
  },
  {
    file: "server/api/enterpriseIdentityAccessRoutes.ts",
    title: "Identity access routes sanitize auth and IdP response payloads at the API boundary",
    checks: [
      {
        name: "identity-access-route-response-secret-redaction",
        tokens: [
          "sanitizeEnterpriseAuthResultSecrets",
          "sanitizeEnterpriseSnapshotSecrets",
          "sanitizeIdentityProviderDirectorySyncJob",
          "requiredSignedWebhookTimestampHeader",
          "requiredSignedWebhookSignatureHeader",
          "IdP webhook timestamp header is required.",
          "IdP webhook signature header is required.",
          "function enterpriseAuthResponseForClient(",
          "const custody = enterpriseSessionCredentialCustodyForClient(request);",
          "if (custody === \"browser-cookie\") {",
          "setEnterpriseSessionTokenCookie(",
          "return enterpriseSessionResponseForClient(",
          "sanitizeEnterpriseAuthResultSecrets(auth)",
          "auth: enterpriseAuthResponseForClient(request, response, auth)",
          "snapshot: sanitizeEnterpriseSnapshotSecrets(await updateRolePermissions(",
          "snapshot: sanitizeEnterpriseSnapshotSecrets(await updateUserRoles(",
          "snapshot: sanitizeEnterpriseSnapshotSecrets(result.snapshot)",
          "snapshot: sanitizeEnterpriseSnapshotSecrets(await upsertIdentityProviderDirectorySyncJob(",
          "job: sanitizeIdentityProviderDirectorySyncJob(result.job)"
        ],
        forbiddenTokens: ["auth: sanitizeEnterpriseAuthResultSecrets(auth)"]
      },
      {
        name: "identity-access-route-body-param-boundary-validation",
        tokens: [
          "routeBodyObject",
          "...routeBodyObject(request.body)",
          "jobId: routeParam(request.params.jobId)",
          "sendRouteError(response, error)"
        ]
      }
    ]
  },
  {
    file: "server/api/enterpriseGovernanceRoutes.ts",
    title: "Governance routes sanitize SSO and snapshot payloads at the API boundary",
    checks: [
      {
        name: "governance-route-sso-claims-response-redaction",
        tokens: [
          "sanitizeEnterpriseSnapshotSecrets",
          "sanitizeEnterpriseSnapshotReferences",
          "sanitizeSnapshotResult",
          "sanitizeSsoClaimsEvaluationSecrets",
          "return sanitizeEnterpriseSnapshotReferences(result)",
          "snapshot: sanitizeEnterpriseSnapshotSecrets(",
          "result: sanitizeSnapshotResult(await hardenEnterprisePolicyReadiness(",
          "evaluation: sanitizeSsoClaimsEvaluationSecrets(evaluation)"
        ],
        forbiddenTokens: [
          "evaluation: await evaluateSsoClaims("
        ]
      }
    ]
  },
  {
    file: "server/api/enterpriseRosterRoutes.ts",
    title: "Roster routes sanitize mutation snapshot payloads at the API boundary",
    checks: [
      {
        name: "roster-route-response-secret-redaction",
        tokens: [
          "sanitizeEnterpriseSnapshotSecrets",
          "snapshot: sanitizeEnterpriseSnapshotSecrets(",
          "snapshot: sanitizeEnterpriseSnapshotSecrets(result.snapshot)",
          "await updateRosterImportIssueStatus(",
          "await updateAdminNotificationStatus("
        ],
        forbiddenTokens: [
          "snapshot: result.snapshot"
        ]
      }
    ]
  },
  {
    file: "server/api/enterpriseDataGovernanceRoutes.ts",
    title: "Data governance routes sanitize snapshot payloads at the API boundary",
    checks: [
      {
        name: "data-governance-route-response-secret-redaction",
        tokens: [
          "sanitizeEnterpriseSnapshotSecrets",
          "sanitizeEnterpriseSnapshotReferences",
          "sanitizeSnapshotResult",
          "return sanitizeEnterpriseSnapshotReferences(result)",
          "snapshot: sanitizeEnterpriseSnapshotSecrets(",
          "result: sanitizeSnapshotResult(result)",
          "await hardenEnterpriseDataGovernanceReadiness("
        ]
      }
    ]
  },
  {
    file: "server/api/enterpriseTemplateRoutes.ts",
    title: "Template routes sanitize snapshot payloads at the API boundary",
    checks: [
      {
        name: "template-route-response-secret-redaction",
        tokens: [
          "sanitizeEnterpriseSnapshotSecrets",
          "sanitizeEnterpriseSnapshotReferences",
          "sanitizeSnapshotResult",
          "return sanitizeEnterpriseSnapshotReferences(result)",
          "snapshot: sanitizeEnterpriseSnapshotSecrets(",
          "result: sanitizeSnapshotResult(",
          "await createTemplateVersion(",
          "await createAssignmentFromTemplate("
        ]
      }
    ]
  },
  {
    file: "server/api/enterpriseLaunchOperationsRoutes.ts",
    title: "Launch operations routes sanitize snapshot payloads at the API boundary",
    checks: [
      {
        name: "launch-operations-route-response-secret-redaction",
        tokens: [
          "sanitizeEnterpriseSnapshotSecrets",
          "sanitizeEnterpriseSnapshotReferences",
          "sanitizeSnapshotResult",
          "return sanitizeEnterpriseSnapshotReferences(result)",
          "snapshot: sanitizeEnterpriseSnapshotSecrets(",
          "result: sanitizeSnapshotResult(",
          "await reviewLaunchWorkOrderSla(",
          "await createEnterpriseIncident("
        ]
      },
      {
        name: "launch-operations-route-body-param-boundary-validation",
        tokens: [
          "routeBodyObject",
          "...routeBodyObject(request.body)",
          "id: routeParam(request.params.incidentId)",
          "sendRouteError(response, error)"
        ]
      }
    ]
  },
  {
    file: "server/api/enterpriseOverviewRoutes.ts",
    title: "Overview routes sanitize direct and nested snapshot payloads at the API boundary",
    checks: [
      {
        name: "overview-route-response-secret-redaction",
        tokens: [
          "sanitizeEnterpriseSnapshotSecrets",
          "sanitizeEnterpriseSnapshotReferences",
          "snapshot: sanitizeEnterpriseSnapshotSecrets(scopeEnterpriseSnapshotForActor(snapshot, actor))",
          "result: sanitizeEnterpriseSnapshotReferences(",
          "packet: sanitizeEnterpriseSnapshotReferences(",
          "await hardenEnterpriseAdoptionReadiness(",
          "await createEnterpriseReportExport("
        ]
      }
    ]
  },
  {
    file: "server/api/enterpriseLearningOperationsRoutes.ts",
    title: "Learning operations routes sanitize direct and nested snapshot payloads at the API boundary",
    checks: [
      {
        name: "learning-operations-route-response-secret-redaction",
        tokens: [
          "sanitizeEnterpriseSnapshotSecrets",
          "sanitizeEnterpriseSnapshotReferences",
          "snapshot: sanitizeEnterpriseSnapshotSecrets(",
          "result: sanitizeEnterpriseSnapshotReferences(",
          "await revokeEnterpriseSession(",
          "await createSessionPolicyExceptionApproval(",
          "await hardenEnterpriseLmsReadiness("
        ]
      }
    ]
  },
  {
    file: "src/features/enterprise/enterpriseSecretTextRedaction.ts",
    title: "Shared enterprise text redaction catches provider and supply-chain credential tokens",
    checks: [
      {
        name: "shared-enterprise-known-credential-text-redaction",
        tokens: [
          "redactEnterpriseKnownCredentialText",
          "enterpriseKnownCredentialTokenPatterns",
          "GEMINI_API_KEY",
          "GOOGLE_GENERATIVE_AI_API_KEY",
          "OPENAI_API_KEY",
          "FAL_KEY",
          "github_pat_",
          "ghp_",
          "AKIA",
          "ASIA"
        ]
      }
    ]
  },
  {
    file: "server/api/enterpriseAiRoutes.ts",
    title: "AI credential routes sanitize provider credential DTOs at the API boundary",
    checks: [
      {
        name: "ai-credential-route-response-secret-redaction",
        tokens: [
          "sanitizeAiProviderCredentialForResponse",
          ").map(sanitizeAiProviderCredentialForResponse)",
          "providerCredential: sanitizeAiProviderCredentialForResponse(",
          "await listAiProviderCredentials({",
          "await upsertEnterpriseAiProviderCredential({"
        ]
      }
    ]
  },
  {
    file: "server/api/enterpriseAiRoutes.ts",
    title: "AI routes reject polluted numeric query parameters at the API boundary",
    checks: [
      {
        name: "ai-route-numeric-query-boundary",
        tokens: [
          "strictAiIntegerQueryParam",
          "Enterprise numeric query parameter must be a decimal integer.",
          "expiresInSeconds: strictAiIntegerQueryParam({ min: 60, max: 3600 })",
          "windowHours: strictAiIntegerQueryParam({ min: 1, max: 720 })",
          "limit: strictAiIntegerQueryParam({ min: 1, max: 100 })"
        ],
        forbiddenTokens: [
          "z.coerce.number()"
        ]
      }
    ]
  },
  {
    file: "server/api/enterpriseRouteUtils.ts",
    title: "Enterprise route errors redact sensitive details before responses and logs",
    checks: [
      {
        name: "enterprise-route-error-secret-redaction",
        tokens: [
          "redactRouteSensitiveText",
          "routeParamPattern",
          "Invalid enterprise route parameter.",
          "routeBodyObject",
          "Invalid enterprise request body.",
          "Object.getPrototypeOf(value)",
          "routeQueryParamControlPattern",
          "Invalid enterprise query parameter.",
          "routeRequiredHeaderPattern",
          "Invalid enterprise header value.",
          "routeSignedWebhookTimestampPattern",
          "routeSignedWebhookSignaturePattern",
          "Invalid enterprise webhook timestamp header.",
          "Invalid enterprise signed webhook header.",
          "routeRequestIdPattern",
          "sanitizedRouteRequestId",
          "routeSensitiveAssignmentPattern",
          "routeSensitiveUrlEncodedAssignmentPattern",
          "routeSensitiveExactFieldNamePattern",
          "routeDiagnosticFieldNamePattern",
          "routeSensitiveQuotedAssignmentPattern",
          "routeSensitiveStructuredAssignmentPattern",
          "routeSensitiveFieldPattern",
          "routeSensitiveFieldNameFragments",
          "routePrivateKeyBlockPattern",
          "routeSensitiveLineValueFieldNames",
          "redactEnterpriseKnownCredentialText(",
          "redactedRouteValue",
          "isRouteSensitiveLineValueField",
          "routeStructuredValueEnd",
          "redactRouteSensitiveStructuredAssignments",
          "redactRouteSensitiveFieldPath",
          "clientSecret",
          "accessToken",
          "authorizationHeader",
          "set[_-]?cookie",
          "saml[_-]?response",
          "csrf[_-]?token",
          "encryptionKey",
          "secretHash",
          "safeKnownRouteErrorMessage",
          "publicUnexpectedErrorMessage",
          "message: redactRouteSensitiveText(issue.message)",
          "const safeMessage = redactRouteSensitiveText(message).trim()",
          "`${prefix}${redactedRouteField}%3D${redactedRouteValue}`",
          "message: redactRouteSensitiveText(error.message)",
          "stack: error.stack ? redactRouteSensitiveText(error.stack) : undefined",
          "redactRouteSensitiveText(String(error))"
        ]
      }
    ]
  },
  {
    file: "server/middleware/rateLimit.ts",
    title: "Rate-limit responses sanitize client supplied request ids",
    checks: [
      {
        name: "rate-limit-request-id-redaction",
        tokens: [
          "rateLimitRequestIdPattern",
          "sanitizedRateLimitRequestId",
          "sanitizedRateLimitRequestId(response.locals.requestId)",
          "sanitizedRateLimitRequestId(request.header(\"x-digentra-request-id\"))",
          "`api_${Date.now()}`"
        ],
        forbiddenTokens: [
          "request.header(\"x-digentra-request-id\")?.trim() || `api_${Date.now()}`"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseSnapshotScope.test.ts",
    title: "Enterprise snapshot sanitizer has fail-closed secret regression coverage",
    checks: [
      {
        name: "enterprise-snapshot-secret-allowlist-tests",
        tokens: [
          "allow-lists IdP sync job fields when sanitizing full snapshots",
          "expect(safeJob).not.toHaveProperty(\"webhookSecret\")",
          "expect(safeJob).not.toHaveProperty(\"webhookSecretHash\")",
          "expect(safeJob).not.toHaveProperty(\"webhookSecretPreview\")",
          "expect(JSON.stringify(sanitized)).not.toContain(\"raw-secret-value\")",
          "expect(JSON.stringify(sanitized)).not.toContain(\"hashed-secret\")",
          "expect(JSON.stringify(sanitized)).not.toContain(\"prev...tail\")",
          "redacts auth transport material from snapshots and route DTOs",
          "authorizationHeaderValue",
          "cookieHeaderValue",
          "jwtAssertionValue",
          "samlResponseValue",
          "expect(sanitized.authTransportProbe).not.toHaveProperty(unsafeField)",
          "expect(serialized).not.toContain(unsafeField)",
          "expect(serialized).not.toContain(unsafeValue)",
          "allow-lists nested snapshot references in route result DTOs",
          "expect(result.adoptionReadiness.launchApproval.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty(",
          "redacts secret-bearing string values inside snapshot-bearing route DTOs",
          "raw-route-bearer-token",
          "raw-route-client-secret",
          "raw-url-access-token",
          "sk-proj-snapshot-secret-token",
          "vault://secret/prod/path",
          "GEMINI_API_KEY",
          "FAL_KEY=fal-snapshot-secret",
          "github_pat_",
          "awsAccessKeyId",
          "expect(serialized).not.toContain(unsafe)"
        ]
      }
    ]
  },
  {
    file: "server/api/enterpriseRouteUtils.test.ts",
    title: "Enterprise route errors prove secrets do not leave responses or logs",
    checks: [
      {
        name: "enterprise-route-error-secret-redaction-tests",
        tokens: [
          "redacts sensitive material from known route error messages",
          "redacts secret material from unexpected non-production error responses",
          "redacts unexpected route error logs before console output",
          "redacts common enterprise secret patterns without dropping all diagnostics",
          "redacts provider and supply-chain credential patterns in route diagnostics",
          "validates route parameters before they reach repository workflows",
          "tenant/other",
          "validates scalar query parameters before route filters reach workflows",
          "pending\\nx-digentra-session-token:raw",
          "validates request bodies before routes merge body data with path parameters",
          "Invalid enterprise request body.",
          "new Map()",
          "validates required enterprise headers before scoped webhook workflows run",
          "tenant_a,tenant_b",
          "validates signed webhook headers before signature verification runs",
          "sha256=signature",
          "GEMINI_API_KEY",
          "FAL_KEY=fal-route-secret-value",
          "github_pat_",
          "awsAccessKeyId",
          "redacts auth transport header material in route diagnostics",
          "redacts URL-encoded nested secret query material in route diagnostics",
          "raw-route-cookie-secondary",
          "raw-route-saml-response",
          "raw-route-csrf-token",
          "raw-url-access-token",
          "raw-url-set-cookie",
          "redacts structured JSON secret fields and values in route diagnostics",
          "redacts structured JSON secret containers in route diagnostics",
          "redacts nested structured JSON secret containers after safe child objects",
          "redacts unquoted structured secret diagnostics before route output",
          "redacts camelCase OAuth, key, hash, and vault fields in route diagnostics",
          "does not echo unsafe client request ids into route error payloads or headers",
          "redacts sensitive validation issue fields and messages before responding",
          "expect(payload.requestId).toMatch(/^api_/)",
          "expect(serializedPayload).not.toContain(\"raw-request-id-secret\")",
          "expect(fieldPayload.errorInfo.details).toEqual(",
          "field: \"credentials.[redacted-field]\"",
          "expect(serializedMessagePayload).not.toContain(unsafe)",
          "expect(logged).not.toContain(\"raw-db-password\")",
          "expect(payload.error).not.toContain(\"raw-route-token\")",
          "expect(redacted).not.toContain(\"raw-json-client-secret\")",
          "expect(redacted).not.toContain(\"raw-json-vault-ref\")",
          "expect(redacted).not.toContain(\"raw-json-array-secret\")",
          "expect(redacted).not.toContain(\"raw-json-object-token\")",
          "expect(redacted).not.toContain(\"raw-json-late-client-secret\")",
          "expect(redacted).not.toContain(\"raw-json-late-access-token\")",
          "expect(redacted).not.toContain(\"raw-unquoted-client-secret\")",
          "expect(redacted).not.toContain(\"raw-unquoted-access-token\")",
          "expect(redacted).not.toContain(\"raw-client-secret\")",
          "expect(redacted).not.toContain(\"raw-pem-private-key\")"
        ]
      }
    ]
  },
  {
    file: "src/features/enterprise/enterpriseAiJobs.ts",
    title: "Frontend AI credential response DTOs do not model secret hashes",
    checks: [
      {
        name: "frontend-ai-credential-safe-response-dto",
        tokens: [
          "export interface EnterpriseAiProviderCredentialResponse",
          "export interface EnterpriseAiProviderCredential extends EnterpriseAiProviderCredentialResponse",
          "secretHash?: string;"
        ]
      }
    ]
  },
  {
    file: "src/features/enterprise/enterpriseApiAiJobs.ts",
    title: "Frontend AI credential API client parses safe credential response DTOs",
    checks: [
      {
        name: "frontend-ai-credential-safe-api-client",
        tokens: [
          "EnterpriseAiProviderCredentialResponse",
          "sanitizeEnterpriseAiProviderCredentialResponse(",
          "sanitizeEnterpriseAiProviderCredentialResponses(",
          "safeCredentialSecretReference(",
          "listEnterpriseAiProviderCredentials(): Promise<EnterpriseAiProviderCredentialResponse[]>",
          "parseEnterpriseResponse<unknown[]>(response, \"providerCredentials\")",
          "upsertEnterpriseAiProviderCredential(",
          "): Promise<EnterpriseAiProviderCredentialResponse>",
          "parseEnterpriseResponse<unknown>(response, \"providerCredential\")"
        ]
      }
    ]
  },
  {
    file: "server/middleware/rateLimit.test.ts",
    title: "Rate-limit middleware proves unsafe request ids do not leave 429 responses",
    checks: [
      {
        name: "rate-limit-request-id-redaction-tests",
        tokens: [
          "does not echo unsafe client request ids in rate-limit responses",
          "raw-request-id-secret",
          "expect(payload.requestId).toMatch(/^api_/)",
          "expect(payload.errorInfo.requestId).toBe(payload.requestId)",
          "expect(result.response.headers.get(\"x-digentra-request-id\")).toBe(payload.requestId)",
          "expect(serializedPayload).not.toContain(\"raw-request-id-secret\")"
        ]
      }
    ]
  },
  {
    file: "src/features/enterprise/enterpriseApiResponse.ts",
    title: "Enterprise API client errors redact sensitive server payloads before UI/mobile exceptions",
    checks: [
      {
        name: "frontend-api-error-secret-redaction",
        tokens: [
          "safeEnterpriseApiErrorText",
          "safeEnterpriseApiErrorDetails",
          "safeEnterpriseRequestId",
          "enterpriseApiSensitiveLineAssignmentPattern",
          "enterpriseApiSensitiveAssignmentPattern",
          "enterpriseApiSensitiveUrlEncodedAssignmentPattern",
          "enterpriseApiPrivateKeyBlockPattern",
          "redactEnterpriseKnownCredentialText(",
          "redactedEnterpriseApiValue",
          "`${prefix}${redactedEnterpriseApiField}%3D${redactedEnterpriseApiValue}`",
          "new EnterpriseApiError(safeEnterpriseApiErrorText(message)",
          "details: safeEnterpriseApiErrorDetails(errorInfo?.details)",
          "safeEnterpriseRequestId(response.headers.get(\"x-digentra-request-id\"))"
        ]
      }
    ]
  },
  {
    file: "src/features/enterprise/enterpriseApiResponse.test.ts",
    title: "Enterprise API client errors prove sensitive server payloads do not reach UI/mobile exceptions",
    checks: [
      {
        name: "frontend-api-error-secret-redaction-tests",
        tokens: [
          "redacts secret-bearing API error payloads before client exceptions",
          "redacts URL-encoded nested secret query material before client exceptions",
          "raw-cookie-secondary",
          "raw-saml-response",
          "raw-csrf-token",
          "raw-url-access-token",
          "raw-url-set-cookie",
          "raw-request-id-token",
          "GEMINI_API_KEY",
          "FAL_KEY=fal-client-secret",
          "github_pat_",
          "awsAccessKeyId",
          "expect(apiError.requestId).toBeUndefined()",
          "expect(serializedDetails).not.toContain(unsafe)"
        ]
      }
    ]
  },
  {
    file: "src/screens/AiOperationsScreen.tsx",
    title: "AI operations console state uses safe provider credential DTOs",
    checks: [
      {
        name: "frontend-ai-credential-safe-ui-state",
        tokens: [
          "EnterpriseAiProviderCredentialResponse",
          "providerCredentials: EnterpriseAiProviderCredentialResponse[];",
          "redactSecretReference(credential.secretRef)"
        ],
        forbiddenTokens: [
          "EnterpriseAiProviderCredential,"
        ]
      }
    ]
  },
  {
    file: "src/screens/SecuritySettingsScreen.tsx",
    title: "Security settings UI does not render IdP webhook secret previews",
    checks: [
      {
        name: "frontend-idp-webhook-secret-preview-redaction",
        tokens: [
          "Webhook secret {latestDirectoryJob.webhookSecretConfigured ? \"set\" : \"not configured\"}"
        ],
        forbiddenTokens: [
          "latestDirectoryJob.webhookSecretPreview"
        ]
      }
    ]
  },
  {
    file: "server/api/enterpriseAiRoutes.test.ts",
    title: "AI credential routes prove raw provider credential secrets do not leave API responses",
    checks: [
      {
        name: "ai-credential-route-secret-redaction-tests",
        tokens: [
          "redacts provider credential secret material from list responses at the route boundary",
          "redacts provider credential secret material from upsert responses at the route boundary",
          "rejects malformed fal signed webhook headers before signature verification",
          "passes validated media asset access query into signed access",
          "rejects polluted AI numeric query params before snapshot access",
          "Invalid enterprise signed webhook header.",
          "Invalid enterprise webhook timestamp header.",
          "expect(verifyAiWebhookSignature).not.toHaveBeenCalled()",
          "expect(getEnterpriseSnapshot).not.toHaveBeenCalled()",
          "expect(getAiProviderObservabilityReport).not.toHaveBeenCalled()",
          "expect(getAiMediaAsset).not.toHaveBeenCalled()",
          "expect(createSignedMediaAssetAccess).not.toHaveBeenCalled()",
          "expect(payload.providerCredentials[0]).not.toHaveProperty(\"secretHash\")",
          "expect(payload.providerCredential).not.toHaveProperty(\"secretHash\")",
          "expect(JSON.stringify(payload)).not.toContain(\"raw-list-secret-ref\")",
          "expect(JSON.stringify(payload)).not.toContain(\"raw-upsert-secret-ref\")"
        ]
      }
    ]
  },
  {
    file: "server/api/enterpriseGovernanceRoutes.test.ts",
    title: "Governance routes prove raw SSO claims and snapshot secrets do not leave API responses",
    checks: [
      {
        name: "governance-route-sso-claims-response-redaction-tests",
        tokens: [
          "passes the authoritative route snapshot into workspace mode updates and redacts response snapshots",
          "expect(payload.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty(\"webhookSecret\")",
          "expect(payload.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty(\"webhookSecretHash\")",
          "expect(JSON.stringify(payload)).not.toContain(\"raw-governance-webhook-secret\")",
          "expect(hardeningPayload.result.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty(",
          "redacts raw normalized claims from SSO claim evaluation responses",
          "normalizedClaims).toEqual({})",
          "not.toContain(\"raw_secret_group\")",
          "not.toContain(\"raw_secret_id_token\")"
        ]
      }
    ]
  },
  {
    file: "server/api/enterpriseIdentityAccessRoutes.test.ts",
    title: "Identity access routes prove raw SSO claims and IdP webhook secrets do not leave API responses",
    checks: [
      {
        name: "identity-access-route-secret-redaction-tests",
        tokens: [
          "redacts raw SSO claims and snapshot secrets from auth session responses",
          "redacts IdP webhook secret material from sync job mutation snapshots",
          "passes validated IdP signed webhook headers into webhook workflow",
          "rejects malformed IdP signed webhook headers before snapshot access",
          "Invalid enterprise signed webhook header.",
          "Invalid enterprise webhook timestamp header.",
          "passes the authoritative route snapshot into RBAC mutations",
          "rejects malformed IdP sync job run bodies before snapshot access",
          "expect(getEnterpriseSnapshot).not.toHaveBeenCalled()",
          "expect(runIdentityProviderDirectorySyncJob).not.toHaveBeenCalled()",
          "expect(runIdentityProviderDirectoryWebhook).not.toHaveBeenCalled()",
          "expect(payload.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty(\"webhookSecret\")",
          "expect(payload.auth.ssoEvaluation.normalizedClaims).toEqual({})",
          "expect(payload.auth.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty(\"webhookSecret\")",
          "expect(payload.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty(\"webhookSecretHash\")",
          "expect(JSON.stringify(payload)).not.toContain(\"raw_idp_token_secret\")",
          "expect(JSON.stringify(payload)).not.toContain(\"raw-route-webhook-secret\")",
          "expect(JSON.stringify(payload)).not.toContain(\"sha256:raw-route-webhook-secret\")"
        ]
      }
    ]
  },
  {
    file: "server/api/enterpriseRosterRoutes.test.ts",
    title: "Roster routes prove raw IdP webhook secrets do not leave API responses",
    checks: [
      {
        name: "roster-route-secret-redaction-tests",
        tokens: [
          "redacts IdP webhook secret material from roster mutation snapshots",
          "expect(payload.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty(\"webhookSecret\")",
          "expect(payload.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty(\"webhookSecretHash\")",
          "expect(JSON.stringify(payload)).not.toContain(\"raw-roster-webhook-secret\")"
        ]
      }
    ]
  },
  {
    file: "server/api/enterpriseDataGovernanceRoutes.test.ts",
    title: "Data governance routes prove raw IdP webhook secrets do not leave API responses",
    checks: [
      {
        name: "data-governance-route-secret-redaction-tests",
        tokens: [
          "redacts IdP webhook secret material from data-governance hardening results",
          "expect(payload.result.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty(\"webhookSecret\")",
          "expect(payload.result.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty(\"webhookSecretHash\")",
          "expect(JSON.stringify(payload)).not.toContain(\"raw-data-governance-webhook-secret\")"
        ]
      }
    ]
  },
  {
    file: "server/api/enterpriseLaunchOperationsRoutes.test.ts",
    title: "Launch operations routes prove raw IdP webhook secrets do not leave API responses",
    checks: [
      {
        name: "launch-operations-route-secret-redaction-tests",
        tokens: [
          "redacts IdP webhook secret material from launch operations result snapshots",
          "rejects malformed incident update bodies before snapshot access",
          "Invalid enterprise request body.",
          "expect(payload.result.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty(\"webhookSecret\")",
          "expect(payload.result.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty(\"webhookSecretHash\")",
          "expect(JSON.stringify(payload)).not.toContain(\"raw-launch-ops-webhook-secret\")"
        ]
      }
    ]
  },
  {
    file: "server/api/enterpriseTemplateRoutes.test.ts",
    title: "Template routes prove raw IdP webhook secrets do not leave API responses",
    checks: [
      {
        name: "template-route-secret-redaction-tests",
        tokens: [
          "passes the authoritative route snapshot into template version creation",
          "redacts IdP webhook secret material from template result snapshots",
          "expect(payload.result.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty(\"webhookSecret\")",
          "expect(payload.result.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty(\"webhookSecretHash\")",
          "expect(JSON.stringify(payload)).not.toContain(\"raw-template-webhook-secret\")"
        ]
      }
    ]
  },
  {
    file: "server/api/enterpriseOverviewRoutes.test.ts",
    title: "Overview routes prove raw IdP webhook secrets do not leave API responses",
    checks: [
      {
        name: "overview-route-secret-redaction-tests",
        tokens: [
          "redacts IdP webhook secret material from overview direct snapshots",
          "redacts nested snapshot references from overview readiness results",
          "expect(payload.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty(\"webhookSecret\")",
          "expect(payload.result.launchApproval.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty(",
          "expect(JSON.stringify(payload)).not.toContain(\"raw-overview-webhook-secret\")"
        ]
      }
    ]
  },
  {
    file: "server/api/enterpriseLearningOperationsRoutes.test.ts",
    title: "Learning operations routes prove raw IdP webhook secrets do not leave API responses",
    checks: [
      {
        name: "learning-operations-route-secret-redaction-tests",
        tokens: [
          "passes the authoritative route snapshot into session revocation",
          "redacts IdP webhook secret material from learning direct snapshots",
          "redacts IdP webhook secret material from learning result snapshots",
          "expect(payload.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty(\"webhookSecret\")",
          "expect(payload.result.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty(\"webhookSecretHash\")",
          "expect(JSON.stringify(payload)).not.toContain(\"raw-learning-webhook-secret\")"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseTenantSettingsValidation.ts",
    title: "Tenant settings workflows validate administrative inputs before state access",
    checks: [
      {
        name: "tenant-settings-domain-validation-boundaries",
        tokens: [
          "validateUpdateTenantSecurityInput",
          "validateUpdateTenantPlanInput",
          "validateWorkspaceModeInput",
          "validateUpdateSchoolBrandingInput",
          "validateUpdateTenantExportPolicyInput",
          "validateUpdateLaunchOperationsPolicyInput",
          "Enterprise tenant security policy input is invalid",
          "Enterprise tenant plan input is invalid",
          "Enterprise workspace mode input is invalid",
          "Enterprise school branding input is invalid",
          "Enterprise tenant export policy input is invalid",
          "Enterprise launch operations policy input is invalid",
          "Legal hold reason is required when legal hold is enabled.",
          "Tenant settings text cannot contain unsafe control characters."
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseTenantSecurityPolicyMutation.ts",
    title: "Tenant security policy workflow uses validated tenant-settings actor/request input and tenant authority",
    checks: [
      {
        name: "tenant-security-policy-validation-before-state-access",
        tokens: [
          "const request = validateUpdateTenantSecurityInput(input.request);",
          "const actor = validateTenantSecurityPolicyWorkflowActor(input.actor);",
          "function validateTenantSecurityPolicyWorkflowActor",
          "Enterprise tenant security policy actor is invalid",
          "function assertTenantSecurityPolicySnapshotTenantScoped",
          "Tenant security policy base snapshot",
          "Tenant security policy baseline snapshot",
          "Tenant security policy live snapshot",
          "Persisted tenant security policy snapshot",
          "assertTenantScoped: (actor: Actor, tenantId?: string) => void;",
          "loadState: () => Promise<EnterpriseStateFile>;",
          "persistTenantSecurityPolicyUpdateToPostgres",
          "function shouldUsePostgresAuthoritativeTenantSecurityPolicyPersistence",
          "function assertTenantSecurityPolicyPersistenceAuthority",
          "PostgreSQL-authoritative tenant security policy update requires a PostgreSQL-backed base snapshot.",
          "PostgreSQL-authoritative tenant security policy persistence is required before updating security policy in production.",
          "const usePostgresAuthoritativePersistence =",
          ": await input.dependencies.loadState();",
          "await input.dependencies.persistTenantSecurityPolicyUpdateToPostgres!",
          "assertTenantSecurityPolicySnapshotTenantScoped({",
          "input.dependencies.assertTenantScoped(actor, baselineSnapshot.tenant.id);",
          "const state = await input.dependencies.updateState((stateToUpdate) =>",
          "input.dependencies.assertTenantScoped(actor, liveSnapshot.tenant.id);",
          "request,",
          "tenantSecurityPolicyUpdatedAuditMetadata(nextPolicy)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseTenantPlanMutation.ts",
    title: "Tenant plan workflow validates actor/input and tenant authority before billing mutation",
    checks: [
      {
        name: "tenant-plan-validation-and-tenant-scope",
        tokens: [
          "const request = validateUpdateTenantPlanInput(input.request);",
          "const actor = validateTenantPlanUpdateActor(input.actor);",
          "function validateTenantPlanUpdateActor",
          "Enterprise tenant plan actor is invalid",
          "function assertTenantPlanSnapshotTenantScoped",
          "Tenant plan base snapshot",
          "Tenant plan baseline snapshot",
          "Tenant plan live snapshot",
          "Persisted tenant plan snapshot",
          "assertTenantScoped: (actor: Actor, tenantId?: string) => void;",
          "persistTenantPlanUpdateToPostgres",
          "function shouldUsePostgresAuthoritativeTenantPlanPersistence",
          "function assertTenantPlanPersistenceAuthority",
          "PostgreSQL-authoritative tenant plan update requires a PostgreSQL-backed base snapshot.",
          "PostgreSQL-authoritative tenant plan persistence is required before updating tenant plans in production.",
          "const usePostgresAuthoritativePersistence =",
          ": await input.dependencies.loadState();",
          "assertTenantPlanSnapshotTenantScoped({",
          "input.dependencies.assertTenantScoped(actor, baselineSnapshot.tenant.id);",
          "assertLiveTenantPlanCapacity(baselineSnapshot, request)",
          "await input.dependencies.persistTenantPlanUpdateToPostgres!",
          "input.dependencies.assertTenantScoped(actor, liveSnapshot.tenant.id);",
          "assertLiveTenantPlanCapacity(liveSnapshot, request)",
          "tenantPlanUpdatedAuditMetadata(request, billingEmail)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseWorkspaceSettingsMutation.ts",
    title: "Workspace settings workflows use validated actors, request input, and tenant authority",
    checks: [
      {
        name: "workspace-settings-validation-before-state-access",
        tokens: [
          "const mode = validateWorkspaceModeInput(input.mode);",
          "const actor = validateWorkspaceSettingsActor(input.actor);",
          "const request = validateUpdateSchoolBrandingInput(input.request);",
          "function validateWorkspaceSettingsActor",
          "Enterprise workspace settings actor is invalid",
          "function assertWorkspaceSettingsSnapshotTenantScoped",
          "Workspace mode base snapshot",
          "Workspace mode baseline snapshot",
          "Workspace mode live snapshot",
          "Persisted workspace mode snapshot",
          "School branding base snapshot",
          "School branding baseline snapshot",
          "School branding live snapshot",
          "Persisted school branding snapshot",
          "loadState: () => Promise<EnterpriseStateFile>;",
          "persistWorkspaceModeUpdateToPostgres",
          "persistSchoolBrandingUpdateToPostgres",
          "function shouldUsePostgresAuthoritativeWorkspaceModePersistence",
          "function shouldUsePostgresAuthoritativeSchoolBrandingPersistence",
          "function assertWorkspaceModePersistenceAuthority",
          "function assertSchoolBrandingPersistenceAuthority",
          "PostgreSQL-authoritative workspace mode update requires a PostgreSQL-backed base snapshot.",
          "PostgreSQL-authoritative workspace mode persistence is required before updating workspace mode in production.",
          "PostgreSQL-authoritative school branding update requires a PostgreSQL-backed base snapshot.",
          "PostgreSQL-authoritative school branding persistence is required before updating school branding in production.",
          "const usePostgresAuthoritativePersistence =",
          ": await input.dependencies.loadState();",
          "await input.dependencies.persistWorkspaceModeUpdateToPostgres!",
          "await input.dependencies.persistSchoolBrandingUpdateToPostgres!",
          "assertWorkspaceSettingsSnapshotTenantScoped({",
          "input.dependencies.assertTenantScoped(actor, baselineSnapshot.tenant.id);",
          "const state = await input.dependencies.updateState((stateToUpdate) =>",
          "input.dependencies.assertTenantScoped(actor, liveSnapshot.tenant.id);",
          "normalizeBranding(request)",
          "mode,"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseTenantExportPolicyMutation.ts",
    title: "Tenant export policy workflow uses validated tenant-settings actor/request input and tenant authority",
    checks: [
      {
        name: "tenant-export-policy-validation-before-state-access",
        tokens: [
          "const request = validateUpdateTenantExportPolicyInput(input.request);",
          "const actor = validateTenantExportPolicyMutationActor(input.actor);",
          "function validateTenantExportPolicyMutationActor",
          "Enterprise tenant export policy actor is invalid",
          "function assertTenantExportPolicySnapshotTenantScoped",
          "Tenant export policy base snapshot",
          "Tenant export policy baseline snapshot",
          "Tenant export policy live snapshot",
          "Persisted tenant export policy snapshot",
          "loadState: () => Promise<EnterpriseStateFile>;",
          "persistTenantExportPolicyUpdateToPostgres",
          "function shouldUsePostgresAuthoritativeTenantExportPolicyPersistence",
          "function assertTenantExportPolicyPersistenceAuthority",
          "PostgreSQL-authoritative tenant export policy update requires a PostgreSQL-backed base snapshot.",
          "PostgreSQL-authoritative tenant export policy persistence is required before updating export policy in production.",
          "const usePostgresAuthoritativePersistence =",
          ": await input.dependencies.loadState();",
          "await input.dependencies.persistTenantExportPolicyUpdateToPostgres!",
          "assertTenantExportPolicySnapshotTenantScoped({",
          "input.dependencies.assertTenantScoped(actor, baselineSnapshot.tenant.id);",
          "const exportPolicy = normalizeExportPolicy({",
          "...request,",
          "const state = await input.dependencies.updateState((stateToUpdate) =>",
          "input.dependencies.assertTenantScoped(actor, liveSnapshot.tenant.id);"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseLaunchOperations.ts",
    title: "Launch operations policy workflow uses validated actor/request input and tenant authority",
    checks: [
      {
        name: "launch-operations-policy-validation-before-state-access",
        tokens: [
          "const request = validateUpdateLaunchOperationsPolicyInput(input.request);",
          "const actor = validateLaunchOperationsPolicyActor(input.actor);",
          "function validateLaunchOperationsPolicyActor",
          "Enterprise launch operations policy actor is invalid",
          "function assertLaunchOperationsPolicySnapshotTenantScoped",
          "Launch operations policy base snapshot",
          "Launch operations policy baseline snapshot",
          "Launch operations policy live snapshot",
          "Persisted launch operations policy snapshot",
          "loadState: () => Promise<EnterpriseStateFile>;",
          "persistLaunchOperationsPolicyUpdateToPostgres",
          "function shouldUsePostgresAuthoritativeLaunchOperationsPolicyPersistence",
          "function assertLaunchOperationsPolicyPersistenceAuthority",
          "PostgreSQL-authoritative launch operations policy update requires a PostgreSQL-backed base snapshot.",
          "PostgreSQL-authoritative launch operations policy persistence is required before updating launch operations policy in production.",
          "const usePostgresAuthoritativePersistence =",
          ": await input.dependencies.loadState();",
          "await input.dependencies.persistLaunchOperationsPolicyUpdateToPostgres!",
          "assertLaunchOperationsPolicySnapshotTenantScoped({",
          "input.dependencies.assertTenantScoped(actor, baselineSnapshot.tenant.id);",
          "const launchOperationsPolicy = normalizeLaunchOperationsPolicy({",
          "...request,",
          "const state = await input.dependencies.updateState((stateToUpdate) =>",
          "input.dependencies.assertTenantScoped(actor, liveSnapshot.tenant.id);"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseTenantSecurityPolicyMutation.test.ts",
    title: "Tenant security policy boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "tenant-security-policy-validation-tests",
        tokens: [
          "rejects malformed security policy input before mutation state access",
          "rejects malformed tenant security policy actors before state access",
          "persists production tenant security policy through PostgreSQL authority without file mutation",
          "requires a PostgreSQL-backed base snapshot for production tenant security policy updates",
          "Production tenant security policy update must not load JSON state.",
          "Production tenant security policy update must not update JSON state.",
          "PostgreSQL-authoritative tenant security policy update requires a PostgreSQL-backed base snapshot.",
          "persistTenantSecurityPolicyUpdateToPostgres",
          "Enterprise tenant security policy actor is invalid",
          "expect(assertTenantScoped).not.toHaveBeenCalled()",
          "expect(loadState).not.toHaveBeenCalled()",
          "updateState should not run for invalid tenant security input",
          "updateState should not run for invalid tenant security actor",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(createAuditLogEntry).not.toHaveBeenCalled()"
        ]
      },
      {
        name: "tenant-security-policy-tenant-authorization-tests",
        tokens: [
          "rejects cross-tenant tenant security policy base snapshots before state access",
          "Tenant security policy base snapshot is not scoped to the acting tenant.",
          "expect(deps.loadState).not.toHaveBeenCalled()",
          "expect(deps.updateState).not.toHaveBeenCalled()",
          "rejects cross-tenant persisted production tenant security policy snapshots",
          "Persisted tenant security policy snapshot is not scoped to the acting tenant.",
          "rejects cross-tenant tenant security policy live state before audit or persistence",
          "Tenant security policy live snapshot is not scoped to the acting tenant.",
          "expect(deps.assertTenantScoped).toHaveBeenCalledTimes(1)",
          "expect(deps.createAuditLogEntry).not.toHaveBeenCalled()",
          "expect(liveState.snapshot.securityPolicy.legalHoldEnabled).toBe(false)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseTenantPlanMutation.test.ts",
    title: "Tenant plan boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "tenant-plan-validation-tests",
        tokens: [
          "rejects malformed tenant plan input before state access",
          "rejects malformed tenant plan actors before state access",
          "persists production tenant plan through PostgreSQL authority without file mutation",
          "requires a PostgreSQL-backed base snapshot for production tenant plan updates",
          "rejects production tenant plan capacity violations without JSON mutation",
          "Production tenant plan update must not load JSON state.",
          "Production tenant plan update must not update JSON state.",
          "Production tenant plan capacity block must not update JSON state.",
          "PostgreSQL-authoritative tenant plan update requires a PostgreSQL-backed base snapshot.",
          "persistTenantPlanUpdateToPostgres",
          "Enterprise tenant plan actor is invalid",
          "expect(deps.assertTenantScoped).not.toHaveBeenCalled()",
          "expect(deps.loadState).not.toHaveBeenCalled()",
          "expect(deps.updateState).not.toHaveBeenCalled()",
          "expect(deps.createAuditLogEntry).not.toHaveBeenCalled()"
        ]
      },
      {
        name: "tenant-plan-tenant-authorization-tests",
        tokens: [
          "rejects cross-tenant tenant plan base snapshots before state access",
          "Tenant plan base snapshot is not scoped to the acting tenant.",
          "expect(deps.loadState).not.toHaveBeenCalled()",
          "expect(deps.updateState).not.toHaveBeenCalled()",
          "rejects cross-tenant persisted production tenant plan snapshots",
          "Persisted tenant plan snapshot is not scoped to the acting tenant.",
          "rejects cross-tenant tenant plan live state before audit or persistence",
          "Tenant plan live snapshot is not scoped to the acting tenant.",
          "expect(deps.assertTenantScoped).toHaveBeenCalledTimes(1)",
          "expect(deps.createAuditLogEntry).not.toHaveBeenCalled()",
          "expect(liveState.snapshot.tenant.plan).toBe(\"school\")"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseWorkspaceSettingsMutation.test.ts",
    title: "Workspace settings boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "workspace-settings-validation-tests",
        tokens: [
          "rejects malformed workspace mode input before mutation state access",
          "rejects malformed school branding input before mutation state access",
          "rejects malformed workspace settings actors before workspace state access",
          "rejects malformed workspace settings actors before branding state access",
          "persists production workspace mode through PostgreSQL authority without file mutation",
          "persists production school branding through PostgreSQL authority without file mutation",
          "requires a PostgreSQL-backed base snapshot for production workspace mode updates",
          "requires a PostgreSQL-backed base snapshot for production school branding updates",
          "Enterprise workspace settings actor is invalid",
          "expect(assertTenantScoped).not.toHaveBeenCalled()",
          "expect(loadState).not.toHaveBeenCalled()",
          "Production workspace mode update must not load JSON state.",
          "Production workspace mode update must not update JSON state.",
          "Production school branding update must not load JSON state.",
          "Production school branding update must not update JSON state.",
          "PostgreSQL-authoritative workspace mode update requires a PostgreSQL-backed base snapshot.",
          "PostgreSQL-authoritative school branding update requires a PostgreSQL-backed base snapshot.",
          "persistWorkspaceModeUpdateToPostgres",
          "persistSchoolBrandingUpdateToPostgres",
          "updateState should not run for invalid workspace mode input",
          "updateState should not run for invalid school branding input",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(createAudit).not.toHaveBeenCalled()"
        ]
      },
      {
        name: "workspace-settings-tenant-authorization-tests",
        tokens: [
          "rejects cross-tenant workspace mode base snapshots before state access",
          "Workspace mode base snapshot is not scoped to the acting tenant.",
          "rejects cross-tenant branding base snapshots before state access",
          "School branding base snapshot is not scoped to the acting tenant.",
          "rejects cross-tenant persisted production workspace mode snapshots",
          "Persisted workspace mode snapshot is not scoped to the acting tenant.",
          "rejects cross-tenant persisted production school branding snapshots",
          "Persisted school branding snapshot is not scoped to the acting tenant.",
          "rejects cross-tenant workspace live state before audit or persistence",
          "Workspace mode live snapshot is not scoped to the acting tenant.",
          "rejects cross-tenant branding live state before audit or persistence",
          "School branding live snapshot is not scoped to the acting tenant.",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(createAudit).not.toHaveBeenCalled()",
          "expect(assertTenantScoped).toHaveBeenCalledTimes(1)",
          "expect(liveState.auditLog).toEqual([])"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseTenantExportPolicyMutation.test.ts",
    title: "Tenant export policy boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "tenant-export-policy-validation-tests",
        tokens: [
          "rejects malformed export policy input before mutation state access",
          "rejects malformed tenant export policy actors before state access",
          "persists production tenant export policy through PostgreSQL authority without file mutation",
          "requires a PostgreSQL-backed base snapshot for production tenant export policy updates",
          "Production tenant export policy update must not load JSON state.",
          "Production tenant export policy update must not update JSON state.",
          "PostgreSQL-authoritative tenant export policy update requires a PostgreSQL-backed base snapshot.",
          "persistTenantExportPolicyUpdateToPostgres",
          "Enterprise tenant export policy actor is invalid",
          "expect(assertTenantScoped).not.toHaveBeenCalled()",
          "expect(loadState).not.toHaveBeenCalled()",
          "updateState should not run for invalid export policy input",
          "updateState should not run for invalid export policy actor",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(createAudit).not.toHaveBeenCalled()"
        ]
      },
      {
        name: "tenant-export-policy-tenant-authorization-tests",
        tokens: [
          "rejects cross-tenant tenant export policy base snapshots before state access",
          "Tenant export policy base snapshot is not scoped to the acting tenant.",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()",
          "rejects cross-tenant persisted production tenant export policy snapshots",
          "Persisted tenant export policy snapshot is not scoped to the acting tenant.",
          "rejects cross-tenant tenant export policy live state before audit or persistence",
          "Tenant export policy live snapshot is not scoped to the acting tenant.",
          "expect(assertTenantScoped).toHaveBeenCalledTimes(1)",
          "expect(createAudit).not.toHaveBeenCalled()",
          "expect(liveState.auditLog).toEqual([])"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseLaunchOperations.test.ts",
    title: "Launch operations policy boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "launch-operations-policy-validation-tests",
        tokens: [
          "rejects malformed launch policy input before mutation state access",
          "rejects malformed launch operations policy actors before state access",
          "persists production launch operations policy through PostgreSQL authority without file mutation",
          "requires a PostgreSQL-backed base snapshot for production launch operations policy updates",
          "Production launch operations policy update must not load JSON state.",
          "Production launch operations policy update must not update JSON state.",
          "PostgreSQL-authoritative launch operations policy update requires a PostgreSQL-backed base snapshot.",
          "persistLaunchOperationsPolicyUpdateToPostgres",
          "Enterprise launch operations policy actor is invalid",
          "expect(assertTenantScoped).not.toHaveBeenCalled()",
          "expect(loadState).not.toHaveBeenCalled()",
          "updateState should not run for invalid launch policy input",
          "updateState should not run for invalid launch policy actor",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(createAuditLogEntry).not.toHaveBeenCalled()"
        ]
      },
      {
        name: "launch-operations-policy-tenant-authorization-tests",
        tokens: [
          "rejects cross-tenant launch operations policy base snapshots before state access",
          "Launch operations policy base snapshot is not scoped to the acting tenant.",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()",
          "rejects cross-tenant persisted production launch operations policy snapshots",
          "Persisted launch operations policy snapshot is not scoped to the acting tenant.",
          "rejects cross-tenant launch operations policy live state before audit or persistence",
          "Launch operations policy live snapshot is not scoped to the acting tenant.",
          "expect(assertTenantScoped).toHaveBeenCalledTimes(1)",
          "expect(createAuditLogEntry).not.toHaveBeenCalled()",
          "expect(liveState.auditLog).toEqual([])"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseDataGovernanceValidation.ts",
    title: "Data governance workflows validate privacy and readiness inputs before state access",
    checks: [
      {
        name: "data-governance-domain-validation-boundaries",
        tokens: [
          "validateCreateDataExportRequestInput",
          "validateRunDataRetentionInput",
          "validateCreateDataSubjectRequestInput",
          "validateUpdateDataSubjectRequestInput",
          "validateHardenEnterpriseDataGovernanceInput",
          "Enterprise data export request input is invalid",
          "Enterprise data retention request input is invalid",
          "Enterprise data subject request creation input is invalid",
          "Enterprise data subject request status input is invalid",
          "Enterprise data governance readiness input is invalid",
          "studentId can only be used with the students export scope",
          "Data exports can target either a student or an organization unit, not both"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseDataExportWorkflow.ts",
    title: "Data export workflow uses validated privacy request input",
    checks: [
      {
        name: "data-export-workflow-validation-before-state-access",
        tokens: [
          "const request = validateCreateDataExportRequestInput(input.request);",
          "persistDataExportRequestToPostgres?:",
          "function assertDataExportPersistenceAuthority",
          "PostgreSQL-authoritative data export persistence requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "const usePostgresAuthoritativePersistence =",
          "const currentState = usePostgresAuthoritativePersistence",
          "input.dependencies.assertTenantScoped(input.actor, baselineSnapshot.tenant.id);",
          "input.dependencies.assertTenantScoped(input.actor, liveSnapshot.tenant.id);",
          "if (usePostgresAuthoritativePersistence) {",
          "await input.dependencies.persistDataExportRequestToPostgres!",
          "request,",
          "recordCountForDataExport("
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseDataRetentionWorkflow.ts",
    title: "Data retention workflow uses validated privacy request input",
    checks: [
      {
        name: "data-retention-workflow-validation-before-state-access",
        tokens: [
          "assertTenantScoped: (actor: Actor, tenantId?: string) => void;",
          "persistDataRetentionRunToPostgres?:",
          "const request = validateRunDataRetentionInput(input.request);",
          "input.dependencies.assertTenantScoped(input.actor, input.baseSnapshot.tenant.id);",
          "function assertDataRetentionPersistenceAuthority",
          "PostgreSQL-authoritative data retention persistence requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "baseAuditLog?: AuditLogEntry[];",
          "if (usePostgresAuthoritativePersistence) {",
          "await input.dependencies.persistDataRetentionRunToPostgres!",
          "const state = await input.dependencies.updateState((stateToUpdate) =>",
          "input.dependencies.assertTenantScoped(input.actor, stateForPlan.snapshot.tenant.id);",
          "input: request"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseDataSubjectRequestMutation.ts",
    title: "Data subject request workflows use validated privacy request input",
    checks: [
      {
        name: "data-subject-request-workflow-validation-before-state-access",
        tokens: [
          "validateCreateDataSubjectRequestInput(input.request)",
          "validateUpdateDataSubjectRequestInput(input.request)",
          "persistDataSubjectRequestMutationToPostgres?:",
          "function assertDataSubjectRequestPersistenceAuthority",
          "PostgreSQL-authoritative data subject request persistence requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "const usePostgresAuthoritativePersistence =",
          "const currentState = usePostgresAuthoritativePersistence",
          "await input.dependencies.persistDataSubjectRequestMutationToPostgres!",
          "validatedRequest.studentId",
          "validatedRequest.id",
          "validatedRequest.status"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseDataGovernanceReadiness.ts",
    title: "Data governance readiness workflow validates request input before state access",
    checks: [
      {
        name: "data-governance-readiness-validation-before-state-access",
        tokens: [
          "const request = validateHardenEnterpriseDataGovernanceInput(input.request);",
          "function assertDataGovernanceReadinessSnapshotTenantScoped",
          "persistDataGovernanceReadinessMutationToPostgres?:",
          "function shouldUsePostgresAuthoritativeDataGovernanceReadinessHardening",
          "function assertDataGovernanceReadinessHardeningAuthority",
          "PostgreSQL-authoritative data governance readiness hardening requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "const usePostgresAuthoritativePersistence =",
          "const currentState = usePostgresAuthoritativePersistence",
          "baseAuditLog?: AuditLogEntry[];",
          "let evidenceAuditLog = input.baseAuditLog ?? currentState?.auditLog ?? [];",
          "assertDataGovernanceReadinessSnapshotTenantScoped(",
          "const status = request.subjectRequestStatus;",
          "if (usePostgresAuthoritativePersistence) {",
          "await input.dependencies.persistDataGovernanceReadinessMutationToPostgres!",
          "evidenceAuditLog = [...auditLog, ...evidenceAuditLog];",
          "const liveSnapshot = input.baseSnapshot ?? stateToUpdate.snapshot;",
          "state.snapshot",
          "\"data.subject_request.updated\"",
          "hardening: true"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepositoryDataGovernance.ts",
    title: "Data governance readiness repository uses PostgreSQL-authoritative production persistence",
    checks: [
      {
        name: "data-governance-readiness-repository-postgres-authoritative-writer",
        tokens: [
          "mirrorEnterpriseOperationalStateToPostgres",
          "shouldUsePostgresEnterpriseState",
          "function shouldUsePostgresAuthoritativeDataGovernanceWrites",
          "return shouldUsePostgresEnterpriseState();",
          "const dataGovernanceLifecycleCollections",
          "async function persistDataGovernanceOperationalMutationToPostgres",
          "function persistDataGovernanceLifecycleMutationToPostgres",
          "persistEnterpriseOperationalCollectionDeltaToPostgres",
          "persistDataExportRequestToPostgres:",
          "persistDataRetentionRunToPostgres:",
          "persistDataSubjectRequestMutationToPostgres:",
          "baseAuditLog: shouldUsePostgresAuthoritativeDataGovernanceWrites()",
          "persistDataGovernanceReadinessMutationToPostgres:",
          "await mirrorEnterpriseOperationalStateToPostgres(input.snapshot, input.auditLog)",
          "if (shouldUsePostgresAuthoritativeDataGovernanceWrites()) {",
          "return result;",
          "return maybeMirrorEnterpriseOperationalResultToPostgres(result)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseDataExportWorkflow.test.ts",
    title: "Data export boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "data-export-workflow-validation-tests",
        tokens: [
          "rejects malformed export requests before state access",
          "rejects cross-tenant tenant-wide exports before mutation state access",
          "rejects cross-tenant live-state exports before audit or export creation",
          "persists production PostgreSQL-authoritative exports without JSON state access",
          "requires a PostgreSQL base snapshot and persistence hook in production export mode",
          "cross-tenant export baseline rejected",
          "cross-tenant export live state rejected",
          "Production export must not load JSON state.",
          "Production export must not update JSON state.",
          "PostgreSQL-authoritative data export persistence requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "persistDataExportRequestToPostgres",
          "createAuditLogEntry should not run for cross-tenant exports.",
          "recordCountForDataExport should not run for cross-tenant export live state.",
          "expect(assertTenantScoped).not.toHaveBeenCalled()",
          "loadState should not run for invalid export input",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseDataRetentionWorkflow.test.ts",
    title: "Data retention boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "data-retention-workflow-validation-tests",
        tokens: [
          "rejects malformed retention requests before mutation state access",
          "rejects cross-tenant base-snapshot retention runs before mutation state access",
          "rejects cross-tenant live-state retention runs before audit or patch creation",
          "persists production PostgreSQL-authoritative retention runs without JSON state access",
          "requires a PostgreSQL base snapshot and persistence hook in production retention mode",
          "cross-tenant retention base snapshot rejected",
          "cross-tenant retention live state rejected",
          "Production retention must not update JSON state.",
          "PostgreSQL-authoritative data retention persistence requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "persistDataRetentionRunToPostgres",
          "createAuditLogEntry should not run for cross-tenant retention.",
          "mode: \"destroy\"",
          "expect(assertTenantScoped).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseDataSubjectRequestMutation.test.ts",
    title: "Data subject request boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "data-subject-request-workflow-validation-tests",
        tokens: [
          "rejects malformed request creation input before state access",
          "rejects malformed request status input before state access",
          "persists production PostgreSQL-authoritative request creation without JSON state access",
          "persists production PostgreSQL-authoritative request status updates without JSON state access",
          "requires a PostgreSQL base snapshot and persistence hook in production request mode",
          "loadState should not run for invalid DSR creation input",
          "loadState should not run for invalid DSR status input",
          "Production DSR creation must not load JSON state.",
          "Production DSR status update must not load JSON state.",
          "PostgreSQL-authoritative data subject request persistence requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "persistDataSubjectRequestMutationToPostgres",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseRepositoryDataGovernance.test.ts",
    title: "Data governance repository routes production mutations through PostgreSQL authority",
    checks: [
      {
        name: "data-governance-repository-postgres-authority-tests",
        tokens: [
          "routes PostgreSQL-backed data-governance lifecycle mutations through delta persistence without mirror fallback",
          "Production data-governance mutations must not use snapshot mirror fallback.",
          "Production data-governance mutations must not use result mirror fallback.",
          "expect(persistEnterpriseOperationalCollectionDeltaToPostgres).toHaveBeenCalledTimes(4)",
          "expect(mirrorEnterpriseOperationalStateToPostgres).not.toHaveBeenCalled()",
          "expect(maybeMirrorEnterpriseOperationalSnapshotToPostgres).not.toHaveBeenCalled()",
          "expect(maybeMirrorEnterpriseOperationalResultToPostgres).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseDataGovernanceReadiness.test.ts",
    title: "Data governance readiness boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "data-governance-readiness-validation-tests",
        tokens: [
          "rejects malformed data governance readiness input before state access",
          "rejects cross-tenant data governance readiness base snapshots before mutation or evidence",
          "rejects cross-tenant data governance live state before audit creation",
          "rejects cross-tenant data governance final state before evidence packets",
          "subjectRequestStatus: \"deleted\"",
          "tenantId: \"tenant_escape\"",
          "Enterprise data governance readiness input is invalid",
          "cross-tenant data governance baseline rejected",
          "cross-tenant data governance live state rejected",
          "cross-tenant data governance final state rejected",
          "persists production data governance readiness through PostgreSQL authority without file mutation",
          "requires PostgreSQL authority before production data governance readiness state access",
          "keeps production data governance readiness idempotent without JSON state access",
          "PostgreSQL-authoritative data governance readiness hardening requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "Production data governance readiness must not load JSON state.",
          "Production data governance readiness must not mutate JSON state.",
          "persistDataGovernanceReadinessMutationToPostgres",
          "expect(loadState).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(updateState).toHaveBeenCalledTimes(1)",
          "expect(assertTenantScoped).not.toHaveBeenCalled()",
          "expect(createAuditLogEntry).not.toHaveBeenCalled()",
          "expect(buildEnterpriseProcurementReadinessPacket).not.toHaveBeenCalled()",
          "expect(buildEnterpriseTrustEvidencePacket).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseReportValidation.ts",
    title: "Enterprise report export inputs are strict validated boundaries",
    checks: [
      {
        name: "report-export-domain-validation-boundaries",
        tokens: [
          "validateCreateEnterpriseReportExportInput",
          "Enterprise report export input is invalid",
          "reportDatetimeSchema",
          "Enterprise report periodStart and periodEnd must be provided together.",
          "Enterprise report periodStart must be before periodEnd.",
          "z.object(shape).strict()"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseReportExport.ts",
    title: "Enterprise report export workflow validates input and uses PostgreSQL-authoritative production persistence",
    checks: [
      {
        name: "report-export-workflow-validation-and-tenant-scope",
        tokens: [
          "const request = validateCreateEnterpriseReportExportInput(input.request);",
          "assertTenantScoped: (actor: Actor, tenantId?: string) => void;",
          "persistEnterpriseReportExportToPostgres?: (input: {",
          "function shouldUsePostgresAuthoritativeReportExport",
          "function assertEnterpriseReportExportAuthority",
          "PostgreSQL-authoritative enterprise report export requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "function buildEnterpriseReportExportSnapshotMutation",
          "input.dependencies.assertTenantScoped(input.actor, input.baseSnapshot.tenant.id);",
          "const usePostgresAuthoritativePersistence = assertEnterpriseReportExportAuthority({",
          "await input.dependencies.persistEnterpriseReportExportToPostgres!({",
          "const state = await input.dependencies.updateState((stateToUpdate) => {",
          "stateToUpdate.auditLog,",
          "request,",
          "\"report.export.completed\"",
          "\"report.export.requested\""
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseReportExport.test.ts",
    title: "Enterprise report export boundary validation has fail-closed unit coverage",
    checks: [
      {
        name: "report-export-validation-tests",
        tokens: [
          "rejects malformed report export input before state or evidence work",
          "format: \"xlsx\"",
          "reportType: \"raw_database_dump\"",
          "tenantId: \"tenant_escape\"",
          "Enterprise report export input is invalid",
          "expect(assertTenantScoped).not.toHaveBeenCalled()",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(createAuditLogEntry).not.toHaveBeenCalled()",
          "expect(deps.buildUsageReport).not.toHaveBeenCalled()",
          "expect(deps.buildRenewalEvidencePacket).not.toHaveBeenCalled()",
          "expect(deps.buildTrustEvidencePacket).not.toHaveBeenCalled()",
          "expect(deps.buildProcurementReadinessPacket).not.toHaveBeenCalled()"
        ]
      },
      {
        name: "report-export-tenant-authorization-tests",
        tokens: [
          "rejects cross-tenant report exports before mutation state access",
          "cross-tenant report export baseline rejected",
          "expect(assertTenantScoped).toHaveBeenCalledWith(actor, \"tenant_escape\")",
          "expect(updateState).not.toHaveBeenCalled()",
          "rejects cross-tenant live report export state before evidence or audit work",
          "cross-tenant report export live state rejected",
          "expect(createAuditLogEntry).not.toHaveBeenCalled()",
          "expect(deps.buildUsageReport).not.toHaveBeenCalled()",
          "expect(deps.buildRiskRemediationPlanFromAudit).not.toHaveBeenCalled()"
        ]
      },
      {
        name: "report-export-postgres-authoritative-tests",
        tokens: [
          "persists production report exports through PostgreSQL authority without file mutation",
          "persistEnterpriseReportExportToPostgres",
          "production report export must not write file state",
          "expect(updateState).not.toHaveBeenCalled()",
          "expect(persistEnterpriseReportExportToPostgres).toHaveBeenCalledTimes(1)",
          "requires PostgreSQL authority before production report export state access",
          "PostgreSQL-authoritative enterprise report export requires a PostgreSQL-backed base snapshot and persistence dependency.",
          "expect(deps.buildUsageReport).not.toHaveBeenCalled()"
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
          "ProductionDefaultPrivilegeRow",
          "runtimeTablePrivilegeMatrix",
          "runtimeTablePrivileges",
          "defaultPrivilegeDrift",
          "backupPolicies",
          "backupPolicyDrift",
          "hasBackupSelectPolicy",
          "default-privilege-drift",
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
          "pg_default_acl",
          "aclexplode(default_acl.defaclacl)",
          "runtimeDefaultPrivilegeCount",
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
          "ALTER ROLE digentra_restore\n  LOGIN\n  NOCREATEDB\n  NOCREATEROLE\n  NOINHERIT\n  NOBYPASSRLS",
          "REVOKE ALL ON DATABASE digentra_classroom FROM PUBLIC",
          "REVOKE USAGE ON SCHEMA public FROM PUBLIC",
          "REVOKE ALL ON DATABASE digentra_classroom FROM digentra_restore",
          "REVOKE ALL ON SCHEMA public FROM digentra_restore",
          "GRANT CREATE ON DATABASE digentra_classroom TO digentra_owner",
          "GRANT USAGE, CREATE ON SCHEMA public TO digentra_owner",
          "GRANT CONNECT ON DATABASE digentra_classroom TO digentra_app, digentra_migrator, digentra_backup",
          "REVOKE SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public FROM digentra_app",
          "REVOKE SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public FROM digentra_restore",
          "REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLES FROM digentra_app",
          "REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLES FROM digentra_restore",
          "enterprise_audit_log', ARRAY['SELECT', 'INSERT']::TEXT[]",
          "enterprise_schema_migrations', ARRAY['SELECT']::TEXT[]",
          "enterprise_sessions', ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE']::TEXT[]",
          "enterprise_policy_decisions', ARRAY['SELECT', 'INSERT', 'UPDATE']::TEXT[]",
          "enterprise_user_roles', ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE']::TEXT[]",
          "enterprise_api_idempotency_keys', ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE']::TEXT[]",
          "array_to_string(grant_row.privileges, ', ')",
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
          "postgresProfileStaticCheckEnv",
          "ENTERPRISE_STATE_BACKEND: \"file\"",
          "staticRuntimeContractEnv",
          "Enterprise database readiness static contract",
          "const promotionEvidenceCheck",
          "buildDatabasePromotionEligibility",
          "buildProtectedReleaseGate",
          "buildPromotionEvidenceSemanticGate",
          "databasePromotionEligibility",
          "databasePromotionApproved",
          "protectedReleaseGate",
          "protectedReleaseRequiredCheckNames",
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
          "promotion-evidence-semantic-",
          "signed-artifact-evidence-not-required",
          "skipped-check-not-allowed:",
          "enterprise-production-config-env",
          "--protected-release",
          "writeReadinessReport(report)",
          "results.push(await runCheckWithProgress(promotionEvidenceCheck))",
          "enterprise-readiness-check-start",
          "enterprise-readiness-check-heartbeat",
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
    file: "package.json",
    title: "Enterprise release scripts isolate static tests from live PostgreSQL env",
    checks: [
      {
        name: "enterprise-release-script-env-isolation",
        tokens: [
          "\"verify:enterprise\": \"ENTERPRISE_STATE_BACKEND=file npm run test:unit && ENTERPRISE_STATE_BACKEND=file npm run smoke:enterprise && node scripts/verify/enterprise-production-readiness.mjs\"",
          "\"verify:enterprise:audit\": \"ENTERPRISE_STATE_BACKEND=file npm run test:unit && ENTERPRISE_STATE_BACKEND=file npm run smoke:enterprise && node scripts/verify/enterprise-production-readiness.mjs --include-audit\"",
          "\"verify:enterprise:postgres\": \"ENTERPRISE_STATE_BACKEND=file npm run test:unit && ENTERPRISE_STATE_BACKEND=file npm run smoke:enterprise && ENTERPRISE_STATE_BACKEND=postgres node scripts/verify/enterprise-production-readiness.mjs --include-postgres\"",
          "\"verify:enterprise:postgres:audit\": \"ENTERPRISE_STATE_BACKEND=file npm run test:unit && ENTERPRISE_STATE_BACKEND=file npm run smoke:enterprise && ENTERPRISE_STATE_BACKEND=postgres node scripts/verify/enterprise-production-readiness.mjs --include-postgres --include-audit\"",
          "\"verify:enterprise:production-release\": \"ENTERPRISE_STATE_BACKEND=file npm run test:unit && ENTERPRISE_STATE_BACKEND=file npm run smoke:enterprise && ENTERPRISE_STATE_BACKEND=postgres node scripts/verify/enterprise-production-readiness.mjs --include-postgres --include-audit --protected-release\""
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
          "schedule:",
          "cron: \"17 3 * * *\"",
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
          "DATABASE_PROVIDER_RECOVERY_RETENTION_DAYS",
          "ENTERPRISE_DATABASE_PROVIDER_RECOVERY_EVIDENCE_PATH",
          "ENTERPRISE_DATABASE_PROVIDER_RECOVERY_EVIDENCE_JSON",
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
          "DB_RUNTIME_ROLE",
          "DB_MIGRATION_ROLE",
          "DB_OWNER_ROLE",
          "DB_BACKUP_ROLE",
          "DB_RESTORE_ROLE",
          "DATABASE_ROLE_DRILL_URL",
          "Materialize production database provider recovery evidence",
          "Verify production database provider recovery evidence",
          "npm run verify:enterprise-database-provider-recovery-evidence",
          "REQUIRE_DB_ROLE_DRILL",
          "digentra_app",
          "digentra_migrator",
          "digentra_backup",
          "digentra_restore",
          "Run live PostgreSQL verifier",
          "npm run db:verify:live",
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
          "Verify production database promotion evidence packet",
          "npm run verify:enterprise-database-promotion-evidence",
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

export function sourceContractTokenEvidence(contents, check) {
  const missing = missingTokens(contents, check.tokens);
  const forbidden = check.forbiddenTokens?.filter((token) =>
    contents.includes(token)) ?? [];

  return {
    forbidden,
    missing,
    valid: missing.length === 0 && forbidden.length === 0
  };
}

function findUnscopedPostgresReadModelRelationshipJoins(contents) {
  const lines = contents.split("\n");
  const currentRelationshipTables = new Set([
    "enterprise_assignments",
    "enterprise_organization_units",
    "enterprise_resources",
    "enterprise_users"
  ]);
  const violations = [];

  for (let index = 0; index < lines.length; index += 1) {
    const match = lines[index].match(/^\s*LEFT JOIN\s+(enterprise_[a-z_]+)\s+([a-z_]+)?/u);

    if (!match || !currentRelationshipTables.has(match[1])) {
      continue;
    }

    const snippetLines = [];

    for (let scan = index; scan < Math.min(lines.length, index + 10); scan += 1) {
      if (
        scan > index &&
        /^\s*(LEFT JOIN|WHERE|GROUP BY|ORDER BY|LIMIT|`,|`)/u.test(lines[scan])
      ) {
        break;
      }

      snippetLines.push(lines[scan]);
    }

    const snippet = snippetLines.join("\n");
    const historicalActorJoin =
      match[1] === "enterprise_users" &&
      (
        snippet.includes("decisions.actor_user_id") ||
        snippet.includes("audit.actor_user_id")
      );
    const hasTenantScope = /\.tenant_id\s*=|tenant_id\s*=/u.test(snippet);
    const hasSoftDeleteScope = /deleted_at\s+IS\s+NULL/iu.test(snippet);

    if (!hasTenantScope || (!historicalActorJoin && !hasSoftDeleteScope)) {
      violations.push({
        alias: match[2] ?? match[1],
        hasSoftDeleteScope,
        hasTenantScope,
        historicalActorJoin,
        line: index + 1,
        snippet: snippet.trim().replace(/\s+/gu, " "),
        table: match[1]
      });
    }
  }

  return violations;
}

function findUnscopedPostgresReadModelTenantJoins(contents) {
  const lines = contents.split("\n");
  const violations = [];

  for (let index = 0; index < lines.length; index += 1) {
    const match = lines[index].match(/^\s*LEFT JOIN\s+enterprise_tenants\s+([a-z_]+)?/u);

    if (!match) {
      continue;
    }

    const snippetLines = [];

    for (let scan = index; scan < Math.min(lines.length, index + 8); scan += 1) {
      if (
        scan > index &&
        /^\s*(LEFT JOIN|WHERE|GROUP BY|ORDER BY|LIMIT|`,|`)/u.test(lines[scan])
      ) {
        break;
      }

      snippetLines.push(lines[scan]);
    }

    const snippet = snippetLines.join("\n");

    if (!/deleted_at\s+IS\s+NULL/iu.test(snippet)) {
      violations.push({
        alias: match[1] ?? "enterprise_tenants",
        line: index + 1,
        snippet: snippet.trim().replace(/\s+/gu, " "),
        table: "enterprise_tenants"
      });
    }
  }

  return violations;
}

function pushResult(results, name, title, passed, details = {}) {
  results.push({
    details,
    name,
    status: passed ? "passed" : "failed",
    title
  });
}

function outputTail(output, maxLines = 80) {
  return output
    .trim()
    .split(/\r?\n/u)
    .slice(-maxLines)
    .join("\n");
}

function redactProcessOutput(output) {
  return output.replace(/postgres(?:ql)?:\/\/[^\s"']+/giu, "postgres://[redacted]");
}

export function databaseCompletionChildTimeoutMs(env = process.env) {
  const parsed = Number(env.ENTERPRISE_DATABASE_COMPLETION_CHILD_TIMEOUT_MS?.trim() ?? "");

  return Number.isInteger(parsed) && parsed >= 30_000 ? parsed : 20 * 60 * 1000;
}

export function formatDatabaseCompletionProgress({
  durationMs,
  exitCode,
  label,
  phase,
  signal,
  timedOut,
  timeoutMs
}) {
  const details = [];

  if (Number.isInteger(durationMs)) {
    details.push(`durationMs=${durationMs}`);
  }

  if (Number.isInteger(timeoutMs)) {
    details.push(`timeoutMs=${timeoutMs}`);
  }

  if (Number.isInteger(exitCode)) {
    details.push(`exitCode=${exitCode}`);
  }

  if (signal) {
    details.push(`signal=${signal}`);
  }

  if (timedOut) {
    details.push("timedOut=true");
  }

  return [
    "[enterprise-database-completion]",
    phase,
    label,
    ...details
  ].join(" ");
}

function databaseCompletionProgressEnabled(env = process.env) {
  return env.ENTERPRISE_DATABASE_COMPLETION_PROGRESS !== "false" && !process.env.VITEST;
}

export function spawnSyncWithCompletionTimeout(command, args, options) {
  const { progressLabel, progressLogger, timeoutMsForTest, ...spawnOptions } = options;
  const timeoutMs =
    process.env.VITEST && Number.isInteger(timeoutMsForTest) && timeoutMsForTest > 0
      ? timeoutMsForTest
      : databaseCompletionChildTimeoutMs(options.env);
  const shouldLogProgress =
    Boolean(progressLabel) &&
    (Boolean(progressLogger) || databaseCompletionProgressEnabled(spawnOptions.env));
  const logProgress = progressLogger ?? ((line) => console.error(line));
  const startedAt = Date.now();

  if (shouldLogProgress) {
    logProgress(formatDatabaseCompletionProgress({
      label: progressLabel,
      phase: "start",
      timeoutMs
    }));
  }

  const result = spawnSync(command, args, {
    ...spawnOptions,
    killSignal: "SIGTERM",
    timeout: timeoutMs
  });
  const timedOut =
    result.error?.code === "ETIMEDOUT" ||
    (
      result.signal === "SIGTERM" &&
      typeof result.error?.message === "string" &&
      result.error.message.toLowerCase().includes("timed out")
    );
  const durationMs = Date.now() - startedAt;

  if (shouldLogProgress) {
    logProgress(formatDatabaseCompletionProgress({
      durationMs,
      exitCode: result.status,
      label: progressLabel,
      phase: timedOut ? "timeout" : result.status === 0 && !result.signal && !result.error ? "pass" : "fail",
      signal: result.signal,
      timedOut,
      timeoutMs
    }));
  }

  return {
    result,
    timedOut,
    timeoutMs
  };
}

function databaseCompletionEnvFilePath(runtimeEnv = process.env) {
  return runtimeEnv.ENTERPRISE_DATABASE_COMPLETION_ENV_FILE?.trim() || ".env";
}

const localPostgresProfileExpectedValues = Object.freeze({
  APP_ENV: "development",
  CLOUDFLARE_ENV: "local",
  DEPLOYMENT_TARGET: "local",
  IS_ENTERPRISE_PRODUCTION_BUILD: "false",
  MOBILE_RELEASE_CHANNEL: "development"
});
const localPostgresProfileForbiddenKeys = Object.freeze([
  "CLOUDFLARE_ACCOUNT_ID",
  "CLOUDFLARE_API_TOKEN",
  "CLOUDFLARE_APPROVAL_EVIDENCE_PATH",
  "ENTERPRISE_SIGNED_ARTIFACT_EVIDENCE_PATH",
  "ENTERPRISE_SSO_LIVE_EVIDENCE_JWT",
  "ENTERPRISE_SSO_LIVE_EVIDENCE_TENANT_ID",
  "MOBILE_STORE_RELEASE_EVIDENCE_PATH"
]);

export function evaluateLocalPostgresProfileIsolation(env) {
  const mismatchedProfile = Object.entries(localPostgresProfileExpectedValues)
    .filter(([key, expected]) => env[key] !== expected)
    .map(([key]) => key);
  const retainedProductionAuthority = localPostgresProfileForbiddenKeys.filter(
    (key) => typeof env[key] === "string" && env[key].trim().length > 0
  );
  const enabledEvidenceRequirements = Object.entries(env)
    .filter(
      ([key, value]) =>
        /^REQUIRE_.*EVIDENCE/u.test(key) &&
        typeof value === "string" &&
        value.trim().toLowerCase() !== "false"
    )
    .map(([key]) => key)
    .sort();

  return {
    enabledEvidenceRequirements,
    mismatchedProfile,
    retainedProductionAuthority,
    valid:
      mismatchedProfile.length === 0 &&
      retainedProductionAuthority.length === 0 &&
      enabledEvidenceRequirements.length === 0
  };
}

export function localPostgresProfileIsolationEvidence() {
  const baseEnv = {
    DATABASE_BACKUP_URL: "postgres://digentra_backup@127.0.0.1:5432/digentra_classroom",
    DATABASE_MIGRATION_URL:
      "postgres://digentra_migrator@127.0.0.1:5432/digentra_classroom",
    DATABASE_RESTORE_URL: "postgres://digentra_restore@127.0.0.1:5432/postgres",
    DATABASE_ROLE_DRILL_URL: "postgres://digentra@127.0.0.1:5432/digentra_classroom",
    DATABASE_URL: "postgres://digentra_app@127.0.0.1:5432/digentra_classroom",
    LOCAL_POSTGRES_ADMIN_URL: "postgres://digentra@127.0.0.1:5432/digentra_classroom"
  };
  const hostileRuntimeEnv = {
    APP_ENV: "production",
    CLOUDFLARE_ACCOUNT_ID: "fixture-production-account",
    CLOUDFLARE_API_TOKEN: "fixture-production-token",
    CLOUDFLARE_APPROVAL_EVIDENCE_PATH: "/fixture/production-approval.json",
    CLOUDFLARE_ENV: "production",
    DEPLOYMENT_TARGET: "cloudflare-production",
    ENTERPRISE_SIGNED_ARTIFACT_EVIDENCE_PATH: "/fixture/production-artifact.json",
    ENTERPRISE_SSO_LIVE_EVIDENCE_JWT: "fixture-production-jwt",
    ENTERPRISE_SSO_LIVE_EVIDENCE_TENANT_ID: "tenant_production_fixture",
    IS_ENTERPRISE_PRODUCTION_BUILD: "true",
    MOBILE_RELEASE_CHANNEL: "production",
    MOBILE_STORE_RELEASE_EVIDENCE_PATH: "/fixture/production-store.json",
    REQUIRE_ENTERPRISE_SSO_LIVE_EVIDENCE: "true",
    REQUIRE_MOBILE_STORE_RELEASE_EVIDENCE: "true"
  };
  const env = buildLocalPostgresEnv(baseEnv, hostileRuntimeEnv);

  return evaluateLocalPostgresProfileIsolation(env);
}

function loadOptionalDatabaseCompletionFileEnv(runtimeEnv = process.env) {
  const envFile = databaseCompletionEnvFilePath(runtimeEnv);

  if (!envFile) {
    return {};
  }

  if (!existsSync(path.resolve(rootDir, envFile))) {
    return {};
  }

  return loadEnvFile(envFile);
}

export function databaseCompletionChildEnv(overrides = {}, runtimeEnv = process.env) {
  const { env } = buildEnvFileRuntimeEnv({
    fileEnv: loadOptionalDatabaseCompletionFileEnv(runtimeEnv),
    runtimeEnv: {
      ...runtimeEnv,
      ...overrides
    }
  });

  return env;
}

function fileBackedBehaviorEnv() {
  return databaseCompletionChildEnv({
    CI: "true",
    ENTERPRISE_STATE_BACKEND: "file",
    REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH: "false"
  });
}

function runVitestBehaviorTests(testFiles) {
  const command = process.platform === "win32" ? "npm.cmd" : "npm";
  const args = [
    "exec",
    "--",
    "vitest",
    "run",
    ...testFiles,
    "--reporter=dot"
  ];
  const startedAt = Date.now();
  const { result, timedOut, timeoutMs } = spawnSyncWithCompletionTimeout(command, args, {
    cwd: rootDir,
    encoding: "utf8",
    env: fileBackedBehaviorEnv(),
    maxBuffer: 1024 * 1024 * 10,
    progressLabel: `vitest:${testFiles[0]}${testFiles.length > 1 ? `+${testFiles.length - 1}` : ""}`
  });
  const output = [result.stdout, result.stderr].filter(Boolean).join("\n");

  return {
    command: [command, ...args].join(" "),
    durationMs: Date.now() - startedAt,
    error: result.error?.message,
    exitCode: result.status,
    outputTail: outputTail(output),
    signal: result.signal,
    testFiles,
    timedOut,
    timeoutMs
  };
}

function runVitestNamedBehaviorTest(testFile, testName) {
  const command = process.platform === "win32" ? "npm.cmd" : "npm";
  const args = [
    "exec",
    "--",
    "vitest",
    "run",
    testFile,
    "-t",
    testName,
    "--reporter=dot"
  ];
  const startedAt = Date.now();
  const { result, timedOut, timeoutMs } = spawnSyncWithCompletionTimeout(command, args, {
    cwd: rootDir,
    encoding: "utf8",
    env: databaseCompletionChildEnv({
      CI: "true"
    }),
    maxBuffer: 1024 * 1024 * 10,
    progressLabel: `vitest:${testFile}:${testName}`
  });
  const output = [result.stdout, result.stderr].filter(Boolean).join("\n");

  return {
    command: [command, ...args].join(" "),
    durationMs: Date.now() - startedAt,
    error: result.error?.message,
    exitCode: result.status,
    outputTail: outputTail(output),
    signal: result.signal,
    testFile,
    testName,
    timedOut,
    timeoutMs
  };
}

function runPackageScript(scriptName) {
  const command = process.platform === "win32" ? "npm.cmd" : "npm";
  const args = ["run", scriptName];
  const startedAt = Date.now();
  const { result, timedOut, timeoutMs } = spawnSyncWithCompletionTimeout(command, args, {
    cwd: rootDir,
    encoding: "utf8",
    env: fileBackedBehaviorEnv(),
    maxBuffer: 1024 * 1024 * 20,
    progressLabel: `npm:${scriptName}`
  });
  const output = [result.stdout, result.stderr].filter(Boolean).join("\n");

  return {
    command: [command, ...args].join(" "),
    durationMs: Date.now() - startedAt,
    error: result.error?.message,
    exitCode: result.status,
    outputTail: outputTail(output),
    scriptName,
    signal: result.signal,
    timedOut,
    timeoutMs
  };
}

function runPackageScriptWithLocalPostgresEnv(scriptName) {
  const childEnv = databaseCompletionChildEnv({
    CI: "true",
    ENTERPRISE_STATE_BACKEND: "postgres"
  });
  const databaseUrl = childEnv.DATABASE_URL?.trim();
  const isLocalDatabase = (() => {
    if (!databaseUrl) {
      return false;
    }

    try {
      const parsed = new URL(databaseUrl);

      return ["127.0.0.1", "localhost"].includes(parsed.hostname);
    } catch {
      return false;
    }
  })();
  const localPostgresEnvWrapper = "scripts/dev/run-with-local-postgres-env.mjs";
  const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
  const command = isLocalDatabase ? process.execPath : npmCommand;
  const args = isLocalDatabase
    ? [localPostgresEnvWrapper, "--", npmCommand, "run", scriptName]
    : ["run", scriptName];
  const startedAt = Date.now();
  const { result, timedOut, timeoutMs } = spawnSyncWithCompletionTimeout(command, args, {
    cwd: rootDir,
    encoding: "utf8",
    env: childEnv,
    maxBuffer: 1024 * 1024 * 20,
    progressLabel: `npm:${scriptName}:postgres`
  });
  const output = redactProcessOutput([result.stdout, result.stderr].filter(Boolean).join("\n"));

  return {
    command: [command, ...args].join(" "),
    connectionMode: isLocalDatabase ? "local-postgres-wrapper" : "current-postgres-env",
    durationMs: Date.now() - startedAt,
    error: result.error?.message,
    exitCode: result.status,
    localPostgresEnvWrapper: isLocalDatabase ? localPostgresEnvWrapper : undefined,
    outputTail: outputTail(output),
    scriptName,
    signal: result.signal,
    timedOut,
    timeoutMs
  };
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

async function readJson(relativePath) {
  const absolutePath = path.join(rootDir, relativePath);
  const contents = await readText(absolutePath);

  if (!contents) {
    return {
      absolutePath,
      data: undefined,
      error: "missing"
    };
  }

  try {
    return {
      absolutePath,
      data: JSON.parse(contents),
      error: undefined
    };
  } catch (error) {
    return {
      absolutePath,
      data: undefined,
      error: error instanceof Error ? error.message : "invalid JSON"
    };
  }
}

function hasSuccessfulEndpointEvidence(pageResult, endpoint) {
  return Array.isArray(pageResult?.responses) &&
    pageResult.responses.some(
      (response) =>
        response.path === endpoint &&
        Number.isInteger(response.status) &&
        response.status >= 200 &&
        response.status < 400
    );
}

function postgresReadModelSmokeArtifactPassed(report) {
  const pageResults = Array.isArray(report?.results) ? report.results : [];

  return report?.backend === "postgres" &&
    report?.postgres?.required === true &&
    report?.postgres?.prepared === true &&
    report?.postgres?.databaseUrlConfigured === true &&
    Number.isInteger(report?.surfaceCount) &&
    report.surfaceCount >= 13 &&
    report.surfaceCount === pageResults.length &&
    Number.isInteger(report?.expectedEndpointCount) &&
    report.expectedEndpointCount > 0 &&
    Number.isInteger(report?.observedEndpointCount) &&
    report.observedEndpointCount >= report.expectedEndpointCount &&
    pageResults.every((pageResult) => {
      const expectedEndpoints = Array.isArray(pageResult.expectedEndpoints)
        ? pageResult.expectedEndpoints
        : [];

      return expectedEndpoints.length > 0 &&
        expectedEndpoints.every((endpoint) =>
          hasSuccessfulEndpointEvidence(pageResult, endpoint)
        ) &&
        typeof pageResult.screenshotPath === "string" &&
        pageResult.screenshotPath.endsWith(".png") &&
        Number(pageResult.textLength) > 0 &&
        Array.isArray(pageResult.responseIssues) &&
        pageResult.responseIssues.length === 0 &&
        Array.isArray(pageResult.consoleMessages) &&
        pageResult.consoleMessages.length === 0;
    });
}

function workerRuntimeBrowserArtifactPassed(report) {
  const results = Array.isArray(report?.browser?.results) ? report.browser.results : [];

  return report?.runtime === "cloudflare-api-worker-browser" &&
    report?.api?.runtime === "worker" &&
    report?.ok === true &&
    Number.isInteger(report?.browser?.surfaceCount) &&
    report.browser.surfaceCount >= 12 &&
    report.browser.surfaceCount === results.length &&
    Number.isInteger(report?.browser?.tenantRouteFailClosedCount) &&
    report.browser.tenantRouteFailClosedCount >= report.browser.surfaceCount &&
    results.every((result) =>
      result?.retryButtonVisible === true &&
      typeof result?.screenshotPath === "string" &&
      result.screenshotPath.endsWith(".png") &&
      Number(result?.bodyTextLength) > 0 &&
      Array.isArray(result?.unexpectedConsole) &&
      result.unexpectedConsole.length === 0 &&
      Array.isArray(result?.responses) &&
      result.responses.some(
        (response) =>
          response.path === "/api/enterprise/snapshot" &&
          response.status === 503
      )
    );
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
  const localPostgresProfileIsolation = localPostgresProfileIsolationEvidence();
  const behaviorTestRun = runVitestBehaviorTests(databaseCompletionBehaviorTestFiles);
  const privacyBehaviorTestRun = runVitestBehaviorTests(dataGovernancePrivacyBehaviorTestFiles);
  const releaseSecurityBehaviorTestRun = runVitestBehaviorTests(releaseSecurityBehaviorTestFiles);
  const apiBoundaryBehaviorTestRun = runVitestBehaviorTests(apiBoundaryBehaviorTestFiles);
  const frontendCredentialRedactionBehaviorTestRun =
    runVitestBehaviorTests(frontendCredentialRedactionBehaviorTestFiles);
  const frontendIdpWebhookSecretRedactionBehaviorTestRun = runVitestBehaviorTests(
    frontendIdpWebhookSecretRedactionBehaviorTestFiles
  );
  const routeSecretRedactionBehaviorTestRun =
    runVitestBehaviorTests(routeSecretRedactionBehaviorTestFiles);
  const databaseOperationsEvidenceBehaviorTestRun = runVitestBehaviorTests(
    databaseOperationsEvidenceBehaviorTestFiles
  );
  const secopsEvidenceBehaviorTestRun = runVitestBehaviorTests(secopsEvidenceBehaviorTestFiles);
  const mobileReleaseBehaviorTestRun = runVitestBehaviorTests(mobileReleaseBehaviorTestFiles);
  const runtimeE2eEvidenceBehaviorTestRun =
    runVitestBehaviorTests(runtimeE2eEvidenceBehaviorTestFiles);
  const observabilityEvidenceBehaviorTestRun =
    runVitestBehaviorTests(observabilityEvidenceBehaviorTestFiles);
  const enterpriseNodeRuntimeRun =
    runPackageScript(databaseCompletionPackageScriptEvidence.enterpriseNodeRuntime);
  const webUiReadModelSmokeRun = runPackageScript(databaseCompletionPackageScriptEvidence.webUiReadModelSmoke);
  const enterpriseWorkerRuntimeBrowserRun = runPackageScript(
    databaseCompletionPackageScriptEvidence.enterpriseWorkerRuntimeBrowser
  );
  const webUiCrossWorkflowRun = runPackageScript(databaseCompletionPackageScriptEvidence.webUiCrossWorkflow);
  const webUiRoleJourneyRun = runPackageScript(databaseCompletionPackageScriptEvidence.webUiRoleJourney);
  const webUiSessionTenantOperationRun =
    runPackageScript(databaseCompletionPackageScriptEvidence.webUiSessionTenantOperation);
  const webUiPostgresReadModelSmokeRun = runPackageScriptWithLocalPostgresEnv(
    databaseCompletionLocalPostgresPackageScriptEvidence.webUiPostgresReadModelSmoke
  );
  const enterpriseCrossWorkflowUiRun =
    runPackageScript(databaseCompletionPackageScriptEvidence.enterpriseCrossWorkflowUi);
  const enterpriseRoleJourneyUiRun =
    runPackageScript(databaseCompletionPackageScriptEvidence.enterpriseRoleJourneyUi);
  const enterpriseSessionTenantOperationUiRun =
    runPackageScript(databaseCompletionPackageScriptEvidence.enterpriseSessionTenantOperationUi);
  const enterpriseAccessControlUiRun =
    runPackageScript(databaseCompletionPackageScriptEvidence.enterpriseAccessControlUi);
  const enterpriseRosterManagementUiRun =
    runPackageScript(databaseCompletionPackageScriptEvidence.enterpriseRosterManagementUi);
  const enterpriseAssignmentManagementUiRun =
    runPackageScript(databaseCompletionPackageScriptEvidence.enterpriseAssignmentManagementUi);
  const enterpriseDataGovernanceUiRun =
    runPackageScript(databaseCompletionPackageScriptEvidence.enterpriseDataGovernanceUi);
  const enterpriseReportsUiRun =
    runPackageScript(databaseCompletionPackageScriptEvidence.enterpriseReportsUi);
  const enterpriseBillingUiRun =
    runPackageScript(databaseCompletionPackageScriptEvidence.enterpriseBillingUi);
  const enterpriseDistrictLaunchUiRun =
    runPackageScript(databaseCompletionPackageScriptEvidence.enterpriseDistrictLaunchUi);
  const enterpriseCompliancePolicyUiRun =
    runPackageScript(databaseCompletionPackageScriptEvidence.enterpriseCompliancePolicyUi);
  const enterpriseAdminCommandCenterUiRun =
    runPackageScript(databaseCompletionPackageScriptEvidence.enterpriseAdminCommandCenterUi);
  const enterpriseSecuritySettingsUiRun =
    runPackageScript(databaseCompletionPackageScriptEvidence.enterpriseSecuritySettingsUi);
  const enterpriseRouteAuthCoverageRun =
    runPackageScript(databaseCompletionPackageScriptEvidence.enterpriseRouteAuthCoverage);
  const enterpriseObjectAuthorizationRun =
    runPackageScript(databaseCompletionPackageScriptEvidence.enterpriseObjectAuthorization);
  const enterpriseWebhookReplayRun =
    runPackageScript(databaseCompletionPackageScriptEvidence.enterpriseWebhookReplay);
  const enterpriseIdempotencyKeysRun =
    runPackageScript(databaseCompletionPackageScriptEvidence.enterpriseIdempotencyKeys);
  const enterpriseIdentityAuthRaceRun =
    runPackageScript(databaseCompletionPackageScriptEvidence.enterpriseIdentityAuthRace);
  const enterpriseProviderCredentialRotationRun =
    runPackageScript(databaseCompletionPackageScriptEvidence.enterpriseProviderCredentialRotation);
  const enterpriseIntegrationAllowlistRun =
    runPackageScript(databaseCompletionPackageScriptEvidence.enterpriseIntegrationAllowlist);
  const enterpriseOutboxWebhookSigningRun =
    runPackageScript(databaseCompletionPackageScriptEvidence.enterpriseOutboxWebhookSigning);
  const enterpriseDistributedRateLimitRun =
    runPackageScript(databaseCompletionPackageScriptEvidence.enterpriseDistributedRateLimit);
  const enterpriseApiLifecycleRun =
    runPackageScript(databaseCompletionPackageScriptEvidence.enterpriseApiLifecycle);
  const enterpriseWebSessionCookieRun =
    runPackageScript(databaseCompletionPackageScriptEvidence.enterpriseWebSessionCookie);
  const enterpriseHttpSecurityHeadersRun =
    runPackageScript(databaseCompletionPackageScriptEvidence.enterpriseHttpSecurityHeaders);
  const enterpriseObservabilityPrivacyRun =
    runPackageScript(databaseCompletionPackageScriptEvidence.enterpriseObservabilityPrivacy);
  const enterpriseObservabilityEvidenceRun =
    runPackageScript(databaseCompletionPackageScriptEvidence.enterpriseObservabilityEvidence);
  const cloudflareApiWorkerRun =
    runPackageScript(databaseCompletionPackageScriptEvidence.cloudflareApiWorker);
  const enterpriseAiProviderResilienceRun =
    runPackageScript(databaseCompletionPackageScriptEvidence.enterpriseAiProviderResilience);
  const enterpriseAiWorkerRun =
    runPackageScript(databaseCompletionPackageScriptEvidence.enterpriseAiWorker);
  const enterpriseAiProviderObservabilityRun =
    runPackageScript(databaseCompletionPackageScriptEvidence.enterpriseAiProviderObservability);
  const enterpriseAiEvalFailoverRun =
    runPackageScript(databaseCompletionPackageScriptEvidence.enterpriseAiEvalFailover);
  const enterpriseAiOpsEvidenceArchiveRun =
    runPackageScript(databaseCompletionPackageScriptEvidence.enterpriseAiOpsEvidenceArchive);
  const enterpriseAiOpsEvidenceAccessRun =
    runPackageScript(databaseCompletionPackageScriptEvidence.enterpriseAiOpsEvidenceAccess);
  const ssoSessionTransactionBehaviorRun = runVitestNamedBehaviorTest(
    databaseCompletionNamedBehaviorEvidence.ssoSessionTransaction.testFile,
    databaseCompletionNamedBehaviorEvidence.ssoSessionTransaction.testName
  );
  const signedArtifactVerifierBehaviorRun = runVitestNamedBehaviorTest(
    databaseCompletionNamedBehaviorEvidence.signedArtifactVerifier.testFile,
    databaseCompletionNamedBehaviorEvidence.signedArtifactVerifier.testName
  );
  const signedArtifactTimestampEntryBehaviorRun = runVitestNamedBehaviorTest(
    databaseCompletionNamedBehaviorEvidence.signedArtifactTimestampEntry.testFile,
    databaseCompletionNamedBehaviorEvidence.signedArtifactTimestampEntry.testName
  );
  const runtimeHttpsEnforcementBehaviorRun = runVitestNamedBehaviorTest(
    databaseCompletionNamedBehaviorEvidence.runtimeHttpsEnforcement.testFile,
    databaseCompletionNamedBehaviorEvidence.runtimeHttpsEnforcement.testName
  );
  const cloudflareLiveEdgeRouteBindingBehaviorRun = runVitestNamedBehaviorTest(
    databaseCompletionNamedBehaviorEvidence.cloudflareLiveEdgeRouteBinding.testFile,
    databaseCompletionNamedBehaviorEvidence.cloudflareLiveEdgeRouteBinding.testName
  );
  const cloudflareLiveEdgeRoutePatternBehaviorRun = runVitestNamedBehaviorTest(
    databaseCompletionNamedBehaviorEvidence.cloudflareLiveEdgeRoutePattern.testFile,
    databaseCompletionNamedBehaviorEvidence.cloudflareLiveEdgeRoutePattern.testName
  );
  const postgresReadModelCrossTenantBehaviorRun = runVitestNamedBehaviorTest(
    databaseCompletionNamedBehaviorEvidence.postgresReadModelCrossTenant.testFile,
    databaseCompletionNamedBehaviorEvidence.postgresReadModelCrossTenant.testName
  );
  const webUiPostgresReadModelSmokeArtifact = await readJson(
    "work/e2e/enterprise-ui-read-model-smoke-postgres-report.json"
  );
  const enterpriseWorkerRuntimeBrowserArtifact = await readJson(
    "work/e2e/enterprise-worker-runtime-browser-report.json"
  );

  pushResult(
    results,
    "database-completion-local-postgres-profile-isolation",
    "Database completion executes the local PostgreSQL profile builder against hostile production selectors and evidence authority",
    localPostgresProfileIsolation.valid,
    localPostgresProfileIsolation
  );
  pushResult(
    results,
    "database-completion-critical-behavior-tests",
    "Database completion contract executes critical database verifier, auth, SSO, and read-model behavior tests",
    behaviorTestRun.exitCode === 0 && !behaviorTestRun.signal && !behaviorTestRun.error,
    behaviorTestRun
  );
  pushResult(
    results,
    "database-completion-enterprise-node-runtime",
    "Database completion contract rejects local Node runtime drift from the enterprise CI authority",
    enterpriseNodeRuntimeRun.exitCode === 0 &&
      !enterpriseNodeRuntimeRun.signal &&
      !enterpriseNodeRuntimeRun.error,
    {
      ...enterpriseNodeRuntimeRun,
      requiredScript: "verify:enterprise-node-runtime"
    }
  );
  pushResult(
    results,
    "database-completion-db-verifier-behavior-coverage",
    "Database completion contract runs the enterprise database verifier fixture tests as behavior evidence",
    behaviorTestRun.testFiles.includes("server/db/verifyEnterpriseDatabase.test.ts"),
    {
      requiredTestFile: "server/db/verifyEnterpriseDatabase.test.ts",
      testFiles: behaviorTestRun.testFiles
    }
  );
  pushResult(
    results,
    "database-completion-temporal-validation-helper-behavior-coverage",
    "Database completion contract runs enterprise temporal validation helper tests as behavior evidence",
    behaviorTestRun.testFiles.includes("server/enterprise/enterpriseTemporalValidation.test.ts"),
    {
      requiredTestFile: "server/enterprise/enterpriseTemporalValidation.test.ts",
      testFiles: behaviorTestRun.testFiles
    }
  );
  pushResult(
    results,
    "database-completion-approval-validation-helper-behavior-coverage",
    "Database completion contract runs approval validation helper tests as behavior evidence",
    behaviorTestRun.testFiles.includes("server/enterprise/enterpriseApprovalValidation.test.ts"),
    {
      requiredTestFile: "server/enterprise/enterpriseApprovalValidation.test.ts",
      testFiles: behaviorTestRun.testFiles
    }
  );
  pushResult(
    results,
    "database-completion-ai-policy-preflight-validation-helper-behavior-coverage",
    "Database completion contract runs AI policy preflight validation helper tests as behavior evidence",
    behaviorTestRun.testFiles.includes("server/enterprise/enterpriseAiPolicyPreflightValidation.test.ts"),
    {
      requiredTestFile: "server/enterprise/enterpriseAiPolicyPreflightValidation.test.ts",
      testFiles: behaviorTestRun.testFiles
    }
  );
  pushResult(
    results,
    "database-completion-ai-safety-validation-helper-behavior-coverage",
    "Database completion contract runs AI safety validation helper tests as behavior evidence",
    behaviorTestRun.testFiles.includes("server/enterprise/enterpriseAiSafetyValidation.test.ts"),
    {
      requiredTestFile: "server/enterprise/enterpriseAiSafetyValidation.test.ts",
      testFiles: behaviorTestRun.testFiles
    }
  );
  pushResult(
    results,
    "database-completion-data-governance-validation-helper-behavior-coverage",
    "Database completion contract runs data-governance validation helper tests as behavior evidence",
    behaviorTestRun.testFiles.includes("server/enterprise/enterpriseDataGovernanceValidation.test.ts"),
    {
      requiredTestFile: "server/enterprise/enterpriseDataGovernanceValidation.test.ts",
      testFiles: behaviorTestRun.testFiles
    }
  );
  pushResult(
    results,
    "database-completion-incident-validation-helper-behavior-coverage",
    "Database completion contract runs incident validation helper tests as behavior evidence",
    behaviorTestRun.testFiles.includes("server/enterprise/enterpriseIncidentValidation.test.ts"),
    {
      requiredTestFile: "server/enterprise/enterpriseIncidentValidation.test.ts",
      testFiles: behaviorTestRun.testFiles
    }
  );
  pushResult(
    results,
    "database-completion-session-authority-helper-behavior-coverage",
    "Database completion contract runs PostgreSQL session authority helper tests as behavior evidence",
    behaviorTestRun.testFiles.includes("server/enterprise/enterpriseSessionAuthority.test.ts"),
    {
      requiredTestFile: "server/enterprise/enterpriseSessionAuthority.test.ts",
      testFiles: behaviorTestRun.testFiles
    }
  );
  pushResult(
    results,
    "database-completion-session-authority-live-evidence-builder-behavior-coverage",
    "Database completion contract runs PostgreSQL session authority live-evidence builder tests as behavior evidence",
    behaviorTestRun.testFiles.includes(
      "server/enterprise/enterpriseSessionAuthorityEvidenceBuilder.test.ts"
    ),
    {
      requiredTestFile: "server/enterprise/enterpriseSessionAuthorityEvidenceBuilder.test.ts",
      testFiles: behaviorTestRun.testFiles
    }
  );
  pushResult(
    results,
    "database-completion-database-credential-isolation-live-evidence-behavior-coverage",
    "Database completion contract runs PostgreSQL database credential isolation live-evidence builder tests as behavior evidence",
    behaviorTestRun.testFiles.includes(
      "server/db/databaseCredentialIsolationEvidenceContract.test.ts"
    ),
    {
      requiredTestFile: "server/db/databaseCredentialIsolationEvidenceContract.test.ts",
      testFiles: behaviorTestRun.testFiles
    }
  );
  pushResult(
    results,
    "database-completion-identity-access-validation-helper-behavior-coverage",
    "Database completion contract runs identity-access validation helper tests as behavior evidence",
    behaviorTestRun.testFiles.includes("server/enterprise/enterpriseIdentityAccessValidation.test.ts"),
    {
      requiredTestFile: "server/enterprise/enterpriseIdentityAccessValidation.test.ts",
      testFiles: behaviorTestRun.testFiles
    }
  );
  pushResult(
    results,
    "database-completion-rbac-validation-helper-behavior-coverage",
    "Database completion contract runs RBAC validation helper tests as behavior evidence",
    behaviorTestRun.testFiles.includes("server/enterprise/enterpriseRbacValidation.test.ts"),
    {
      requiredTestFile: "server/enterprise/enterpriseRbacValidation.test.ts",
      testFiles: behaviorTestRun.testFiles
    }
  );
  pushResult(
    results,
    "database-completion-sso-validation-helper-behavior-coverage",
    "Database completion contract runs SSO validation helper tests as behavior evidence",
    behaviorTestRun.testFiles.includes("server/enterprise/enterpriseSsoValidation.test.ts"),
    {
      requiredTestFile: "server/enterprise/enterpriseSsoValidation.test.ts",
      testFiles: behaviorTestRun.testFiles
    }
  );
  pushResult(
    results,
    "database-completion-learning-validation-helper-behavior-coverage",
    "Database completion contract runs learning validation helper tests as behavior evidence",
    behaviorTestRun.testFiles.includes("server/enterprise/enterpriseLearningValidation.test.ts"),
    {
      requiredTestFile: "server/enterprise/enterpriseLearningValidation.test.ts",
      testFiles: behaviorTestRun.testFiles
    }
  );
  pushResult(
    results,
    "database-completion-launch-readiness-validation-helper-behavior-coverage",
    "Database completion contract runs launch readiness validation helper tests as behavior evidence",
    behaviorTestRun.testFiles.includes("server/enterprise/enterpriseLaunchReadinessValidation.test.ts"),
    {
      requiredTestFile: "server/enterprise/enterpriseLaunchReadinessValidation.test.ts",
      testFiles: behaviorTestRun.testFiles
    }
  );
  pushResult(
    results,
    "database-completion-launch-work-order-validation-helper-behavior-coverage",
    "Database completion contract runs launch work-order validation helper tests as behavior evidence",
    behaviorTestRun.testFiles.includes("server/enterprise/enterpriseLaunchWorkOrderValidation.test.ts"),
    {
      requiredTestFile: "server/enterprise/enterpriseLaunchWorkOrderValidation.test.ts",
      testFiles: behaviorTestRun.testFiles
    }
  );
  pushResult(
    results,
    "database-completion-operations-validation-helper-behavior-coverage",
    "Database completion contract runs operations validation helper tests as behavior evidence",
    behaviorTestRun.testFiles.includes("server/enterprise/enterpriseOperationsValidation.test.ts"),
    {
      requiredTestFile: "server/enterprise/enterpriseOperationsValidation.test.ts",
      testFiles: behaviorTestRun.testFiles
    }
  );
  pushResult(
    results,
    "database-completion-policy-validation-helper-behavior-coverage",
    "Database completion contract runs policy validation helper tests as behavior evidence",
    behaviorTestRun.testFiles.includes("server/enterprise/enterprisePolicyValidation.test.ts"),
    {
      requiredTestFile: "server/enterprise/enterprisePolicyValidation.test.ts",
      testFiles: behaviorTestRun.testFiles
    }
  );
  pushResult(
    results,
    "database-completion-report-validation-helper-behavior-coverage",
    "Database completion contract runs report validation helper tests as behavior evidence",
    behaviorTestRun.testFiles.includes("server/enterprise/enterpriseReportValidation.test.ts"),
    {
      requiredTestFile: "server/enterprise/enterpriseReportValidation.test.ts",
      testFiles: behaviorTestRun.testFiles
    }
  );
  pushResult(
    results,
    "database-completion-tenant-admin-validation-helper-behavior-coverage",
    "Database completion contract runs tenant-admin validation helper tests as behavior evidence",
    behaviorTestRun.testFiles.includes("server/enterprise/enterpriseTenantAdminValidation.test.ts"),
    {
      requiredTestFile: "server/enterprise/enterpriseTenantAdminValidation.test.ts",
      testFiles: behaviorTestRun.testFiles
    }
  );
  pushResult(
    results,
    "database-completion-tenant-settings-validation-helper-behavior-coverage",
    "Database completion contract runs tenant-settings validation helper tests as behavior evidence",
    behaviorTestRun.testFiles.includes("server/enterprise/enterpriseTenantSettingsValidation.test.ts"),
    {
      requiredTestFile: "server/enterprise/enterpriseTenantSettingsValidation.test.ts",
      testFiles: behaviorTestRun.testFiles
    }
  );
  pushResult(
    results,
    "database-completion-template-validation-helper-behavior-coverage",
    "Database completion contract runs template validation helper tests as behavior evidence",
    behaviorTestRun.testFiles.includes("server/enterprise/enterpriseTemplateValidation.test.ts"),
    {
      requiredTestFile: "server/enterprise/enterpriseTemplateValidation.test.ts",
      testFiles: behaviorTestRun.testFiles
    }
  );
  pushResult(
    results,
    "database-completion-enterprise-smoke-utils-process-lifecycle",
    "Database completion contract runs enterprise smoke utility process lifecycle tests as behavior evidence",
    behaviorTestRun.testFiles.includes("server/enterprise/enterpriseSmokeUtilsProcessLifecycle.test.ts"),
    {
      requiredTestFile: "server/enterprise/enterpriseSmokeUtilsProcessLifecycle.test.ts",
      testFiles: behaviorTestRun.testFiles
    }
  );
  pushResult(
    results,
    "database-completion-data-governance-privacy-behavior-tests",
    "Database completion contract executes data governance and privacy workflow behavior tests",
    privacyBehaviorTestRun.exitCode === 0 &&
      !privacyBehaviorTestRun.signal &&
      !privacyBehaviorTestRun.error,
    privacyBehaviorTestRun
  );
  pushResult(
    results,
    "database-completion-release-security-behavior-tests",
    "Database completion contract executes signed-artifact, protected deployment, and runtime transport behavior tests",
    releaseSecurityBehaviorTestRun.exitCode === 0 &&
      !releaseSecurityBehaviorTestRun.signal &&
      !releaseSecurityBehaviorTestRun.error,
    releaseSecurityBehaviorTestRun
  );
  pushResult(
    results,
    "database-completion-api-boundary-behavior-tests",
    "Database completion contract executes API route auth, security header, cookie, readiness, generated-resource, and response redaction behavior tests",
    apiBoundaryBehaviorTestRun.exitCode === 0 &&
      !apiBoundaryBehaviorTestRun.signal &&
      !apiBoundaryBehaviorTestRun.error &&
      apiBoundaryBehaviorTestFiles.every((testFile) =>
        apiBoundaryBehaviorTestRun.testFiles.includes(testFile)
      ),
    {
      ...apiBoundaryBehaviorTestRun,
      requiredTestFiles: apiBoundaryBehaviorTestFiles
    }
  );
  pushResult(
    results,
    "database-completion-frontend-credential-redaction-behavior-tests",
    "Database completion contract executes frontend and mobile AI credential response and AI Operations UI redaction behavior tests",
    frontendCredentialRedactionBehaviorTestRun.exitCode === 0 &&
      !frontendCredentialRedactionBehaviorTestRun.signal &&
      !frontendCredentialRedactionBehaviorTestRun.error &&
      frontendCredentialRedactionBehaviorTestFiles.every((testFile) =>
        frontendCredentialRedactionBehaviorTestRun.testFiles.includes(testFile)
      ),
    {
      ...frontendCredentialRedactionBehaviorTestRun,
      requiredTestFiles: frontendCredentialRedactionBehaviorTestFiles
    }
  );
  pushResult(
    results,
    "database-completion-frontend-idp-webhook-secret-redaction-behavior-tests",
    "Database completion contract executes frontend and mobile IdP webhook secret redaction behavior tests",
    frontendIdpWebhookSecretRedactionBehaviorTestRun.exitCode === 0 &&
      !frontendIdpWebhookSecretRedactionBehaviorTestRun.signal &&
      !frontendIdpWebhookSecretRedactionBehaviorTestRun.error &&
      frontendIdpWebhookSecretRedactionBehaviorTestFiles.every((testFile) =>
        frontendIdpWebhookSecretRedactionBehaviorTestRun.testFiles.includes(testFile)
      ),
    {
      ...frontendIdpWebhookSecretRedactionBehaviorTestRun,
      requiredTestFiles: frontendIdpWebhookSecretRedactionBehaviorTestFiles
    }
  );
  pushResult(
    results,
    "database-completion-route-secret-redaction-behavior-tests",
    "Database completion contract executes route and snapshot secret-redaction behavior tests",
    routeSecretRedactionBehaviorTestRun.exitCode === 0 &&
      !routeSecretRedactionBehaviorTestRun.signal &&
      !routeSecretRedactionBehaviorTestRun.error &&
      routeSecretRedactionBehaviorTestFiles.every((testFile) =>
        routeSecretRedactionBehaviorTestRun.testFiles.includes(testFile)
      ),
    {
      ...routeSecretRedactionBehaviorTestRun,
      requiredTestFiles: routeSecretRedactionBehaviorTestFiles
    }
  );
  pushResult(
    results,
    "database-completion-operations-evidence-behavior-tests",
    "Database completion contract executes database operations, backup, restore, readiness, and evidence tenant-authority behavior tests",
    databaseOperationsEvidenceBehaviorTestRun.exitCode === 0 &&
      !databaseOperationsEvidenceBehaviorTestRun.signal &&
      !databaseOperationsEvidenceBehaviorTestRun.error &&
      databaseOperationsEvidenceBehaviorTestFiles.every((testFile) =>
        databaseOperationsEvidenceBehaviorTestRun.testFiles.includes(testFile)
      ),
    {
      ...databaseOperationsEvidenceBehaviorTestRun,
      requiredTestFiles: databaseOperationsEvidenceBehaviorTestFiles
    }
  );
  pushResult(
    results,
    "database-completion-secops-evidence-behavior-tests",
    "Database completion contract executes SAST, SecOps provenance, tabletop drill, and live edge evidence behavior tests",
    secopsEvidenceBehaviorTestRun.exitCode === 0 &&
      !secopsEvidenceBehaviorTestRun.signal &&
      !secopsEvidenceBehaviorTestRun.error &&
      secopsEvidenceBehaviorTestFiles.every((testFile) =>
        secopsEvidenceBehaviorTestRun.testFiles.includes(testFile)
      ),
    {
      ...secopsEvidenceBehaviorTestRun,
      requiredTestFiles: secopsEvidenceBehaviorTestFiles
    }
  );
  pushResult(
    results,
    "database-completion-mobile-release-behavior-tests",
    "Database completion contract executes mobile runtime and store release evidence behavior tests",
    mobileReleaseBehaviorTestRun.exitCode === 0 &&
      !mobileReleaseBehaviorTestRun.signal &&
      !mobileReleaseBehaviorTestRun.error &&
      mobileReleaseBehaviorTestFiles.every((testFile) =>
        mobileReleaseBehaviorTestRun.testFiles.includes(testFile)
      ),
    {
      ...mobileReleaseBehaviorTestRun,
      requiredTestFiles: mobileReleaseBehaviorTestFiles
    }
  );
  pushResult(
    results,
    "database-completion-runtime-e2e-evidence-behavior-tests",
    "Database completion contract executes runtime E2E evidence artifact integrity behavior tests",
    runtimeE2eEvidenceBehaviorTestRun.exitCode === 0 &&
      !runtimeE2eEvidenceBehaviorTestRun.signal &&
      !runtimeE2eEvidenceBehaviorTestRun.error &&
      runtimeE2eEvidenceBehaviorTestFiles.every((testFile) =>
        runtimeE2eEvidenceBehaviorTestRun.testFiles.includes(testFile)
      ),
    {
      ...runtimeE2eEvidenceBehaviorTestRun,
      requiredTestFiles: runtimeE2eEvidenceBehaviorTestFiles
    }
  );
  pushResult(
    results,
    "database-completion-observability-evidence-behavior-tests",
    "Database completion contract executes production observability evidence artifact integrity behavior tests",
    observabilityEvidenceBehaviorTestRun.exitCode === 0 &&
      !observabilityEvidenceBehaviorTestRun.signal &&
      !observabilityEvidenceBehaviorTestRun.error &&
      observabilityEvidenceBehaviorTestFiles.every((testFile) =>
        observabilityEvidenceBehaviorTestRun.testFiles.includes(testFile)
      ),
    {
      ...observabilityEvidenceBehaviorTestRun,
      requiredTestFiles: observabilityEvidenceBehaviorTestFiles
    }
  );
  pushResult(
    results,
    "database-completion-web-ui-read-model-smoke-e2e",
    "Database completion contract executes the web UI read-model smoke E2E across enterprise pages",
    webUiReadModelSmokeRun.exitCode === 0 &&
      !webUiReadModelSmokeRun.signal &&
      !webUiReadModelSmokeRun.error,
    {
      ...webUiReadModelSmokeRun,
      requiredScript: "test:e2e:enterprise-ui"
    }
  );
  pushResult(
    results,
    "database-completion-enterprise-worker-runtime-browser-e2e",
    "Database completion contract executes browser E2E against the Cloudflare API Worker runtime",
    enterpriseWorkerRuntimeBrowserRun.exitCode === 0 &&
      !enterpriseWorkerRuntimeBrowserRun.signal &&
      !enterpriseWorkerRuntimeBrowserRun.error,
    {
      ...enterpriseWorkerRuntimeBrowserRun,
      requiredScript: "test:e2e:enterprise-worker-runtime"
    }
  );
  pushResult(
    results,
    "database-completion-enterprise-worker-runtime-browser-artifact",
    "Database completion contract validates Worker runtime browser E2E fail-closed evidence across enterprise surfaces",
    !enterpriseWorkerRuntimeBrowserArtifact.error &&
      workerRuntimeBrowserArtifactPassed(enterpriseWorkerRuntimeBrowserArtifact.data),
    {
      error: enterpriseWorkerRuntimeBrowserArtifact.error,
      path: enterpriseWorkerRuntimeBrowserArtifact.absolutePath,
      report: enterpriseWorkerRuntimeBrowserArtifact.data
        ? {
            api: enterpriseWorkerRuntimeBrowserArtifact.data.api,
            runtime: enterpriseWorkerRuntimeBrowserArtifact.data.runtime,
            surfaceCount: enterpriseWorkerRuntimeBrowserArtifact.data.browser?.surfaceCount,
            tenantRouteFailClosedCount:
              enterpriseWorkerRuntimeBrowserArtifact.data.browser?.tenantRouteFailClosedCount
          }
        : undefined
    }
  );
  pushResult(
    results,
    "database-completion-web-ui-cross-workflow-e2e",
    "Database completion contract executes the web UI cross-workflow responsive, keyboard, and network recovery E2E",
    webUiCrossWorkflowRun.exitCode === 0 &&
      !webUiCrossWorkflowRun.signal &&
      !webUiCrossWorkflowRun.error,
    {
      ...webUiCrossWorkflowRun,
      requiredScript: "test:e2e:enterprise-ui-cross-workflow"
    }
  );
  pushResult(
    results,
    "database-completion-web-ui-role-journey-e2e",
    "Database completion contract executes the web UI role-journey E2E across launch owner, teacher, school admin, and district admin paths",
    webUiRoleJourneyRun.exitCode === 0 &&
      !webUiRoleJourneyRun.signal &&
      !webUiRoleJourneyRun.error,
    {
      ...webUiRoleJourneyRun,
      requiredScript: "test:e2e:enterprise-role-journey"
    }
  );
  pushResult(
    results,
    "database-completion-web-ui-session-tenant-operation-e2e",
    "Database completion contract executes the web UI session and tenant operation E2E across SSO handoff, tenant switching, access review, and timeout policy paths",
    webUiSessionTenantOperationRun.exitCode === 0 &&
      !webUiSessionTenantOperationRun.signal &&
      !webUiSessionTenantOperationRun.error,
    {
      ...webUiSessionTenantOperationRun,
      requiredScript: "test:e2e:enterprise-session-tenant-operation"
    }
  );
  pushResult(
    results,
    "database-completion-web-ui-postgres-read-model-smoke-e2e",
    "Database completion contract executes the web UI read-model smoke against PostgreSQL-backed enterprise API state",
    webUiPostgresReadModelSmokeRun.exitCode === 0 &&
      !webUiPostgresReadModelSmokeRun.signal &&
      !webUiPostgresReadModelSmokeRun.error,
    {
      ...webUiPostgresReadModelSmokeRun,
      requiredScript: "test:e2e:enterprise-ui:postgres"
    }
  );
  pushResult(
    results,
    "database-completion-web-ui-postgres-read-model-smoke-artifact",
    "Database completion contract validates the PostgreSQL web UI read-model smoke evidence artifact",
    !webUiPostgresReadModelSmokeArtifact.error &&
      postgresReadModelSmokeArtifactPassed(webUiPostgresReadModelSmokeArtifact.data),
    {
      error: webUiPostgresReadModelSmokeArtifact.error,
      path: webUiPostgresReadModelSmokeArtifact.absolutePath,
      report: webUiPostgresReadModelSmokeArtifact.data
        ? {
            backend: webUiPostgresReadModelSmokeArtifact.data.backend,
            expectedEndpointCount:
              webUiPostgresReadModelSmokeArtifact.data.expectedEndpointCount,
            observedEndpointCount:
              webUiPostgresReadModelSmokeArtifact.data.observedEndpointCount,
            postgres: webUiPostgresReadModelSmokeArtifact.data.postgres,
            surfaceCount: webUiPostgresReadModelSmokeArtifact.data.surfaceCount
          }
        : undefined
    }
  );
  pushResult(
    results,
    "database-completion-enterprise-cross-workflow-ui",
    "Database completion contract executes the Cross-workflow UI verifier for responsive, keyboard, and network recovery sweep evidence",
    enterpriseCrossWorkflowUiRun.exitCode === 0 &&
      !enterpriseCrossWorkflowUiRun.signal &&
      !enterpriseCrossWorkflowUiRun.error,
    {
      ...enterpriseCrossWorkflowUiRun,
      requiredScript: "verify:enterprise-cross-workflow-ui"
    }
  );
  pushResult(
    results,
    "database-completion-enterprise-role-journey-ui",
    "Database completion contract executes the Role Journey UI verifier for launch-owner, teacher, school-admin, and district-admin sweep evidence",
    enterpriseRoleJourneyUiRun.exitCode === 0 &&
      !enterpriseRoleJourneyUiRun.signal &&
      !enterpriseRoleJourneyUiRun.error,
    {
      ...enterpriseRoleJourneyUiRun,
      requiredScript: "verify:enterprise-role-journey-ui"
    }
  );
  pushResult(
    results,
    "database-completion-enterprise-session-tenant-operation-ui",
    "Database completion contract executes the Session/Tenant Operation UI verifier for SSO handoff, tenant switching, access review, timeout policy, and long-operation sweep evidence",
    enterpriseSessionTenantOperationUiRun.exitCode === 0 &&
      !enterpriseSessionTenantOperationUiRun.signal &&
      !enterpriseSessionTenantOperationUiRun.error,
    {
      ...enterpriseSessionTenantOperationUiRun,
      requiredScript: "verify:enterprise-session-tenant-operation-ui"
    }
  );
  pushResult(
    results,
    "database-completion-enterprise-access-control-ui",
    "Database completion contract executes the Access Control UI verifier for destructive-action review, retry recovery, accessible labels, and screenshot evidence",
    enterpriseAccessControlUiRun.exitCode === 0 &&
      !enterpriseAccessControlUiRun.signal &&
      !enterpriseAccessControlUiRun.error,
    {
      ...enterpriseAccessControlUiRun,
      requiredScript: "verify:enterprise-access-control-ui"
    }
  );
  pushResult(
    results,
    "database-completion-enterprise-roster-management-ui",
    "Database completion contract executes the Roster Management UI verifier for retryable roster operations, idempotent import proof, deprovision controls, and screenshot evidence",
    enterpriseRosterManagementUiRun.exitCode === 0 &&
      !enterpriseRosterManagementUiRun.signal &&
      !enterpriseRosterManagementUiRun.error,
    {
      ...enterpriseRosterManagementUiRun,
      requiredScript: "verify:enterprise-roster-management-ui"
    }
  );
  pushResult(
    results,
    "database-completion-enterprise-assignment-management-ui",
    "Database completion contract executes the Assignment Management UI verifier for LMS sync, delivery recovery, accessible review actions, rubric controls, and screenshot evidence",
    enterpriseAssignmentManagementUiRun.exitCode === 0 &&
      !enterpriseAssignmentManagementUiRun.signal &&
      !enterpriseAssignmentManagementUiRun.error,
    {
      ...enterpriseAssignmentManagementUiRun,
      requiredScript: "verify:enterprise-assignment-management-ui"
    }
  );
  pushResult(
    results,
    "database-completion-enterprise-data-governance-ui",
    "Database completion contract executes the Data Governance UI verifier for export, retention, DSR recovery, privacy controls, and screenshot evidence",
    enterpriseDataGovernanceUiRun.exitCode === 0 &&
      !enterpriseDataGovernanceUiRun.signal &&
      !enterpriseDataGovernanceUiRun.error,
    {
      ...enterpriseDataGovernanceUiRun,
      requiredScript: "verify:enterprise-data-governance-ui"
    }
  );
  pushResult(
    results,
    "database-completion-enterprise-reports-ui",
    "Database completion contract executes the Reports UI verifier for export recovery, renewal evidence exports, accessible reporting controls, and screenshot evidence",
    enterpriseReportsUiRun.exitCode === 0 &&
      !enterpriseReportsUiRun.signal &&
      !enterpriseReportsUiRun.error,
    {
      ...enterpriseReportsUiRun,
      requiredScript: "verify:enterprise-reports-ui"
    }
  );
  pushResult(
    results,
    "database-completion-enterprise-billing-ui",
    "Database completion contract executes the Billing UI verifier for plan recovery, capacity controls, limit-event evidence, and screenshot evidence",
    enterpriseBillingUiRun.exitCode === 0 &&
      !enterpriseBillingUiRun.signal &&
      !enterpriseBillingUiRun.error,
    {
      ...enterpriseBillingUiRun,
      requiredScript: "verify:enterprise-billing-ui"
    }
  );
  pushResult(
    results,
    "database-completion-enterprise-district-launch-ui",
    "Database completion contract executes the District Launch UI verifier for pagination-safe long queues, retry recovery, launch work orders, and screenshot evidence",
    enterpriseDistrictLaunchUiRun.exitCode === 0 &&
      !enterpriseDistrictLaunchUiRun.signal &&
      !enterpriseDistrictLaunchUiRun.error,
    {
      ...enterpriseDistrictLaunchUiRun,
      requiredScript: "verify:enterprise-district-launch-ui"
    }
  );
  pushResult(
    results,
    "database-completion-enterprise-compliance-policy-ui",
    "Database completion contract executes the Compliance Policy UI verifier for remediation queues, retry recovery, accessible policy actions, and screenshot evidence",
    enterpriseCompliancePolicyUiRun.exitCode === 0 &&
      !enterpriseCompliancePolicyUiRun.signal &&
      !enterpriseCompliancePolicyUiRun.error,
    {
      ...enterpriseCompliancePolicyUiRun,
      requiredScript: "verify:enterprise-compliance-policy-ui"
    }
  );
  pushResult(
    results,
    "database-completion-enterprise-admin-command-center-ui",
    "Database completion contract executes the Admin Command Center UI verifier for trust, incident, retry recovery, accessible command actions, and screenshot evidence",
    enterpriseAdminCommandCenterUiRun.exitCode === 0 &&
      !enterpriseAdminCommandCenterUiRun.signal &&
      !enterpriseAdminCommandCenterUiRun.error,
    {
      ...enterpriseAdminCommandCenterUiRun,
      requiredScript: "verify:enterprise-admin-command-center-ui"
    }
  );
  pushResult(
    results,
    "database-completion-enterprise-security-settings-ui",
    "Database completion contract executes the Security Settings UI verifier for retryable identity controls, accessible policy forms, redacted webhook secret state, and screenshot evidence",
    enterpriseSecuritySettingsUiRun.exitCode === 0 &&
      !enterpriseSecuritySettingsUiRun.signal &&
      !enterpriseSecuritySettingsUiRun.error,
    {
      ...enterpriseSecuritySettingsUiRun,
      requiredScript: "verify:enterprise-security-settings-ui"
    }
  );
  pushResult(
    results,
    "database-completion-enterprise-route-auth-coverage",
    "Database completion contract executes the enterprise route authorization coverage verifier across protected API routes",
    enterpriseRouteAuthCoverageRun.exitCode === 0 &&
      !enterpriseRouteAuthCoverageRun.signal &&
      !enterpriseRouteAuthCoverageRun.error,
    {
      ...enterpriseRouteAuthCoverageRun,
      requiredScript: "verify:enterprise-route-auth"
    }
  );
  pushResult(
    results,
    "database-completion-enterprise-object-auth",
    "Database completion contract executes the enterprise object authorization verifier with cross-tenant behavior tests",
    enterpriseObjectAuthorizationRun.exitCode === 0 &&
      !enterpriseObjectAuthorizationRun.signal &&
      !enterpriseObjectAuthorizationRun.error,
    {
      ...enterpriseObjectAuthorizationRun,
      requiredScript: "verify:enterprise-object-auth"
    }
  );
  pushResult(
    results,
    "database-completion-enterprise-webhook-replay",
    "Database completion contract executes the webhook replay verifier across fal.ai and IdP signed-envelope replay behavior",
    enterpriseWebhookReplayRun.exitCode === 0 &&
      !enterpriseWebhookReplayRun.signal &&
      !enterpriseWebhookReplayRun.error,
    {
      ...enterpriseWebhookReplayRun,
      requiredScript: "verify:enterprise-webhook-replay"
    }
  );
  pushResult(
    results,
    "database-completion-enterprise-idempotency-keys",
    "Database completion contract executes the API idempotency key verifier across helper, route, workflow, client, and retention behavior",
    enterpriseIdempotencyKeysRun.exitCode === 0 &&
      !enterpriseIdempotencyKeysRun.signal &&
      !enterpriseIdempotencyKeysRun.error,
    {
      ...enterpriseIdempotencyKeysRun,
      requiredScript: "verify:enterprise-idempotency-keys"
    }
  );
  pushResult(
    results,
    "database-completion-enterprise-identity-auth-race",
    "Database completion contract executes the lock-observed PostgreSQL identity auth race ownership verifier",
    enterpriseIdentityAuthRaceRun.exitCode === 0 &&
      !enterpriseIdentityAuthRaceRun.signal &&
      !enterpriseIdentityAuthRaceRun.error,
    {
      ...enterpriseIdentityAuthRaceRun,
      requiredScript: "verify:enterprise-identity-auth-race"
    }
  );
  pushResult(
    results,
    "database-completion-enterprise-provider-credential-rotation",
    "Database completion contract executes the provider credential rotation verifier across repository, route, and frontend/mobile client behavior",
    enterpriseProviderCredentialRotationRun.exitCode === 0 &&
      !enterpriseProviderCredentialRotationRun.signal &&
      !enterpriseProviderCredentialRotationRun.error,
    {
      ...enterpriseProviderCredentialRotationRun,
      requiredScript: "verify:enterprise-provider-credential-rotation"
    }
  );
  pushResult(
    results,
    "database-completion-enterprise-integration-allowlist",
    "Database completion contract executes the integration allowlist verifier across outbound URL, provider webhook, outbox delivery, and safe route-error behavior",
    enterpriseIntegrationAllowlistRun.exitCode === 0 &&
      !enterpriseIntegrationAllowlistRun.signal &&
      !enterpriseIntegrationAllowlistRun.error,
    {
      ...enterpriseIntegrationAllowlistRun,
      requiredScript: "verify:enterprise-integration-allowlist"
    }
  );
  pushResult(
    results,
    "database-completion-enterprise-outbox-webhook-signing",
    "Database completion contract executes the AI outbox webhook signing verifier across delivery, API route, and worker fail-closed behavior",
    enterpriseOutboxWebhookSigningRun.exitCode === 0 &&
      !enterpriseOutboxWebhookSigningRun.signal &&
      !enterpriseOutboxWebhookSigningRun.error,
    {
      ...enterpriseOutboxWebhookSigningRun,
      requiredScript: "verify:enterprise-outbox-webhook-signing"
    }
  );
  pushResult(
    results,
    "database-completion-enterprise-distributed-rate-limit",
    "Database completion contract executes the distributed origin rate-limit verifier for PostgreSQL counters, signed-session quotas, and fail-closed store availability",
    enterpriseDistributedRateLimitRun.exitCode === 0 &&
      !enterpriseDistributedRateLimitRun.signal &&
      !enterpriseDistributedRateLimitRun.error,
    {
      ...enterpriseDistributedRateLimitRun,
      requiredScript: "verify:enterprise-distributed-rate-limit"
    }
  );
  pushResult(
    results,
    "database-completion-enterprise-api-lifecycle",
    "Database completion contract executes the API lifecycle verifier for SIGTERM/SIGINT readiness drain, deterministic shutdown timeout, and PostgreSQL pool drain",
    enterpriseApiLifecycleRun.exitCode === 0 &&
      !enterpriseApiLifecycleRun.signal &&
      !enterpriseApiLifecycleRun.error,
    {
      ...enterpriseApiLifecycleRun,
      requiredScript: "verify:enterprise-api-lifecycle"
    }
  );
  pushResult(
    results,
    "database-completion-enterprise-web-session-cookie",
    "Database completion contract executes the enterprise web session cookie verifier for host-only HttpOnly, Secure, and SameSite runtime session boundaries",
    enterpriseWebSessionCookieRun.exitCode === 0 &&
      !enterpriseWebSessionCookieRun.signal &&
      !enterpriseWebSessionCookieRun.error,
    {
      ...enterpriseWebSessionCookieRun,
      requiredScript: "verify:enterprise-web-session-cookie"
    }
  );
  pushResult(
    results,
    "database-completion-enterprise-http-security-headers",
    "Database completion contract executes the enterprise HTTP security headers verifier for API and Cloudflare edge response policy",
    enterpriseHttpSecurityHeadersRun.exitCode === 0 &&
      !enterpriseHttpSecurityHeadersRun.signal &&
      !enterpriseHttpSecurityHeadersRun.error,
    {
      ...enterpriseHttpSecurityHeadersRun,
      requiredScript: "verify:enterprise-http-security-headers"
    }
  );
  pushResult(
    results,
    "database-completion-enterprise-observability-privacy",
    "Database completion contract executes the enterprise observability privacy verifier for tenant-safe and user-safe HTTP telemetry",
    enterpriseObservabilityPrivacyRun.exitCode === 0 &&
      !enterpriseObservabilityPrivacyRun.signal &&
      !enterpriseObservabilityPrivacyRun.error,
    {
      ...enterpriseObservabilityPrivacyRun,
      requiredScript: "verify:enterprise-observability-privacy"
    }
  );
  pushResult(
    results,
    "database-completion-enterprise-observability-evidence",
    "Database completion contract executes the production observability evidence verifier for export, dashboard, alert, SLO, and runbook evidence",
    enterpriseObservabilityEvidenceRun.exitCode === 0 &&
      !enterpriseObservabilityEvidenceRun.signal &&
      !enterpriseObservabilityEvidenceRun.error,
    {
      ...enterpriseObservabilityEvidenceRun,
      requiredScript: "verify:enterprise-observability-evidence"
    }
  );
  pushResult(
    results,
    "database-completion-cloudflare-api-worker",
    "Database completion contract executes the Cloudflare API Worker contract so production API coverage stays Hono/Hyperdrive-authoritative",
    cloudflareApiWorkerRun.exitCode === 0 &&
      !cloudflareApiWorkerRun.signal &&
      !cloudflareApiWorkerRun.error,
    {
      ...cloudflareApiWorkerRun,
      requiredScript: "verify:cloudflare-api-worker"
    }
  );
  pushResult(
    results,
    "database-completion-enterprise-ai-provider-resilience",
    "Database completion contract executes the AI provider resilience verifier for Google Gemini, OpenAI, fal.ai timeout, circuit-breaker, redaction, and repository persistence behavior",
    enterpriseAiProviderResilienceRun.exitCode === 0 &&
      !enterpriseAiProviderResilienceRun.signal &&
      !enterpriseAiProviderResilienceRun.error,
    {
      ...enterpriseAiProviderResilienceRun,
      requiredScript: "verify:enterprise-ai-provider-resilience"
    }
  );
  pushResult(
    results,
    "database-completion-enterprise-ai-worker",
    "Database completion contract executes the production AI worker verifier for provider polling, tenant-scoped claiming, and outbox dispatch behavior",
    enterpriseAiWorkerRun.exitCode === 0 &&
      !enterpriseAiWorkerRun.signal &&
      !enterpriseAiWorkerRun.error,
    {
      ...enterpriseAiWorkerRun,
      requiredScript: "verify:enterprise-ai-worker"
    }
  );
  pushResult(
    results,
    "database-completion-enterprise-ai-provider-observability",
    "Database completion contract executes the AI provider observability verifier for SLA, cost-anomaly, route security-scope, and rollback behavior",
    enterpriseAiProviderObservabilityRun.exitCode === 0 &&
      !enterpriseAiProviderObservabilityRun.signal &&
      !enterpriseAiProviderObservabilityRun.error,
    {
      ...enterpriseAiProviderObservabilityRun,
      requiredScript: "verify:enterprise-ai-provider-observability"
    }
  );
  pushResult(
    results,
    "database-completion-enterprise-ai-eval-failover",
    "Database completion contract executes the AI eval failover verifier for regression harness, provider failover, route evidence, and incident runbook behavior",
    enterpriseAiEvalFailoverRun.exitCode === 0 &&
      !enterpriseAiEvalFailoverRun.signal &&
      !enterpriseAiEvalFailoverRun.error,
    {
      ...enterpriseAiEvalFailoverRun,
      requiredScript: "verify:enterprise-ai-eval-failover"
    }
  );
  pushResult(
    results,
    "database-completion-enterprise-ai-ops-evidence-archive",
    "Database completion contract executes the AI operations evidence archive verifier for PostgreSQL archive, tenant-authority, and database verifier behavior",
    enterpriseAiOpsEvidenceArchiveRun.exitCode === 0 &&
      !enterpriseAiOpsEvidenceArchiveRun.signal &&
      !enterpriseAiOpsEvidenceArchiveRun.error,
    {
      ...enterpriseAiOpsEvidenceArchiveRun,
      requiredScript: "verify:enterprise-ai-ops-evidence-archive"
    }
  );
  pushResult(
    results,
    "database-completion-enterprise-ai-ops-evidence-access",
    "Database completion contract executes the AI operations evidence access verifier for route security-scope and export behavior",
    enterpriseAiOpsEvidenceAccessRun.exitCode === 0 &&
      !enterpriseAiOpsEvidenceAccessRun.signal &&
      !enterpriseAiOpsEvidenceAccessRun.error,
    {
      ...enterpriseAiOpsEvidenceAccessRun,
      requiredScript: "verify:enterprise-ai-ops-evidence-access"
    }
  );
  pushResult(
    results,
    "database-completion-sso-session-transaction-behavior",
    "Database completion contract executes the SSO session transaction mirror behavior test",
    ssoSessionTransactionBehaviorRun.exitCode === 0 &&
      !ssoSessionTransactionBehaviorRun.signal &&
      !ssoSessionTransactionBehaviorRun.error,
    ssoSessionTransactionBehaviorRun
  );
  pushResult(
    results,
    "database-completion-signed-artifact-verifier-output-behavior",
    "Database completion contract executes the signed artifact verifier-output behavior test",
    signedArtifactVerifierBehaviorRun.exitCode === 0 &&
      !signedArtifactVerifierBehaviorRun.signal &&
      !signedArtifactVerifierBehaviorRun.error,
    signedArtifactVerifierBehaviorRun
  );
  pushResult(
    results,
    "database-completion-signed-artifact-timestamp-entry-behavior",
    "Database completion contract executes the signed artifact timestamp entry binding behavior test",
    signedArtifactTimestampEntryBehaviorRun.exitCode === 0 &&
      !signedArtifactTimestampEntryBehaviorRun.signal &&
      !signedArtifactTimestampEntryBehaviorRun.error,
    signedArtifactTimestampEntryBehaviorRun
  );
  pushResult(
    results,
    "database-completion-runtime-https-enforcement-behavior",
    "Database completion contract executes the runtime HTTPS enforcement behavior test",
    runtimeHttpsEnforcementBehaviorRun.exitCode === 0 &&
      !runtimeHttpsEnforcementBehaviorRun.signal &&
      !runtimeHttpsEnforcementBehaviorRun.error,
    runtimeHttpsEnforcementBehaviorRun
  );
  pushResult(
    results,
    "database-completion-cloudflare-live-edge-route-binding-behavior",
    "Database completion contract executes the Cloudflare live edge route binding behavior test",
    cloudflareLiveEdgeRouteBindingBehaviorRun.exitCode === 0 &&
      !cloudflareLiveEdgeRouteBindingBehaviorRun.signal &&
      !cloudflareLiveEdgeRouteBindingBehaviorRun.error,
    cloudflareLiveEdgeRouteBindingBehaviorRun
  );
  pushResult(
    results,
    "database-completion-cloudflare-live-edge-route-pattern-behavior",
    "Database completion contract executes the Cloudflare live edge route pattern behavior test",
    cloudflareLiveEdgeRoutePatternBehaviorRun.exitCode === 0 &&
      !cloudflareLiveEdgeRoutePatternBehaviorRun.signal &&
      !cloudflareLiveEdgeRoutePatternBehaviorRun.error,
    cloudflareLiveEdgeRoutePatternBehaviorRun
  );
  pushResult(
    results,
    "database-completion-postgres-read-model-cross-tenant-behavior",
    "Database completion contract executes the PostgreSQL read-model cross-tenant fixture behavior test",
    postgresReadModelCrossTenantBehaviorRun.exitCode === 0 &&
      !postgresReadModelCrossTenantBehaviorRun.signal &&
      !postgresReadModelCrossTenantBehaviorRun.error,
    postgresReadModelCrossTenantBehaviorRun
  );

  for (const relativePath of requiredFiles) {
    const absolutePath = path.join(rootDir, relativePath);
    const contents = await readText(absolutePath);

    pushResult(results, `${relativePath}:exists`, `${relativePath} exists`, Boolean(contents), {
      path: absolutePath
    });
  }

  const migrationFiles = await listMigrationFiles();
  const expectedLatestMigration = "122_sso_session_credential_recovery.sql";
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
      const { forbidden, missing, valid } = sourceContractTokenEvidence(contents, check);

      pushResult(results, check.name, `${contract.title}: ${check.name}`, valid, {
        file: contract.file,
        forbidden,
        missing,
        forbiddenTokens: check.forbiddenTokens ?? [],
        requiredTokens: check.tokens
      });
    }

    if (contract.file === "server/enterprise/enterprisePostgresReadModels.ts") {
      const relationshipJoinViolations = findUnscopedPostgresReadModelRelationshipJoins(contents);
      const tenantJoinViolations = findUnscopedPostgresReadModelTenantJoins(contents);

      pushResult(
        results,
        "postgres-read-model-current-relationship-joins-scoped",
        `${contract.title}: current relationship joins are tenant and lifecycle scoped`,
        relationshipJoinViolations.length === 0,
        {
          allowedHistoricalActorJoinException:
            "policy-decision and audit actor joins must stay tenant-scoped historical evidence; current relationship joins must also require deleted_at IS NULL.",
          violations: relationshipJoinViolations
        }
      );
      pushResult(
        results,
        "postgres-read-model-tenant-joins-lifecycle-scoped",
        `${contract.title}: tenant joins are lifecycle scoped`,
        tenantJoinViolations.length === 0,
        {
          violations: tenantJoinViolations
        }
      );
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

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
