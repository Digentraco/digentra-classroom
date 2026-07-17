import type {
  AiOutboxDispatchQueueMessage,
  QueueBindingLike
} from "./aiOutboxQueue";
import type {
  WorkerAiProviderKey as EnterpriseAiProviderKey
} from "./aiModelConfigPrimitives";
import {
  boolEnabled,
  boundedIntegerEnv,
  generateResourceTextModelFromEnv,
  generateResourceTextProviderFromEnv,
  headerValue,
  parseList,
  sessionTokenAudienceFor,
  workerAppRateLimitStoreFor
} from "./configPrimitives";
import { nonEmptyString } from "./requestPrimitives";

const securityPolicyFallback = "digentra-cloudflare-enterprise-security-2026-06-19";

export type HyperdriveBinding = {
  connectionString: string;
};

export type ApiWorkerBindings = {
  AI_OUTBOX_DISPATCH_QUEUE?: QueueBindingLike<AiOutboxDispatchQueueMessage>;
  ALLOWED_ORIGINS?: string;
  API_WORKER_ALLOWED_HOSTS?: string;
  API_WORKER_DEPLOYMENT_ID?: string;
  API_WORKER_FRAME_ANCESTORS?: string;
  API_WORKER_HSTS_MAX_AGE?: string;
  API_WORKER_RELEASE_CHANNEL?: string;
  API_WORKER_SECURITY_POLICY_ID?: string;
  APP_ENV?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
  DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA?: string;
  ENABLE_WORKER_AUDIT_LOG_READ_MODEL?: string;
  ENABLE_WORKER_AUDIT_LOG_INTEGRITY_READ_MODEL?: string;
  ENABLE_WORKER_ACCESS_REVIEW_HARDENING_WRITE_MODEL?: string;
  ENABLE_WORKER_ACCESS_REVIEW_COMPLETION_WRITE_MODEL?: string;
  ENABLE_WORKER_ACCESS_REVIEW_CREATION_WRITE_MODEL?: string;
  ENABLE_WORKER_DEMO_SESSION_WRITE_MODEL?: string;
  ENABLE_WORKER_ACCESSIBILITY_READ_MODEL?: string;
  ENABLE_WORKER_ANALYTICS_READ_MODEL?: string;
  ENABLE_WORKER_BRANDING_WRITE_MODEL?: string;
  ENABLE_WORKER_COMPLIANCE_POLICY_WRITE_MODEL?: string;
  ENABLE_WORKER_CUSTOMER_SUCCESS_MILESTONE_WRITE_MODEL?: string;
  ENABLE_WORKER_TENANT_HEALTH_REVIEW_WRITE_MODEL?: string;
  ENABLE_WORKER_CURRICULUM_COVERAGE_READ_MODEL?: string;
  ENABLE_WORKER_AI_BUDGET_READ_MODEL?: string;
  ENABLE_WORKER_AI_EVALUATION_REGRESSIONS_READ_MODEL?: string;
  ENABLE_WORKER_AI_FAL_WEBHOOK_WRITE_MODEL?: string;
  ENABLE_WORKER_AI_JOB_SUBMISSION_WRITE_MODEL?: string;
  ENABLE_WORKER_AI_JOBS_READ_MODEL?: string;
  ENABLE_WORKER_AI_MEDIA_ASSET_ACCESS_READ_MODEL?: string;
  ENABLE_WORKER_AI_MEDIA_ASSET_LIFECYCLE_WRITE_MODEL?: string;
  ENABLE_WORKER_AI_MEDIA_ASSETS_READ_MODEL?: string;
  ENABLE_WORKER_AI_MODEL_CONFIGS_ROLLBACK_WRITE_MODEL?: string;
  ENABLE_WORKER_AI_MODEL_CONFIGS_WRITE_MODEL?: string;
  ENABLE_WORKER_AI_MODEL_CONFIGS_READ_MODEL?: string;
  ENABLE_WORKER_AI_OPERATIONS_EVIDENCE_READ_MODEL?: string;
  ENABLE_WORKER_AI_OUTBOX_CLAIM_QUEUE_ENQUEUE?: string;
  ENABLE_WORKER_AI_OUTBOX_CLAIM_WRITE_MODEL?: string;
  ENABLE_WORKER_AI_OUTBOX_DISPATCH_QUEUE_CONSUMER?: string;
  ENABLE_WORKER_AI_OUTBOX_DISPATCH_WRITE_MODEL?: string;
  ENABLE_WORKER_AI_OUTBOX_DISPATCH_RESULT_WRITE_MODEL?: string;
  ENABLE_WORKER_AI_OUTBOX_EVENTS_READ_MODEL?: string;
  ENABLE_WORKER_AI_OUTBOX_RETRY_WRITE_MODEL?: string;
  ENABLE_WORKER_AI_POLICY_DECISIONS_READ_MODEL?: string;
  ENABLE_WORKER_AI_PROVIDER_DISPATCH_EXECUTION?: string;
  ENABLE_WORKER_AI_PROVIDER_CREDENTIALS_READ_MODEL?: string;
  ENABLE_WORKER_AI_PROVIDER_CREDENTIALS_WRITE_MODEL?: string;
  ENABLE_WORKER_AI_PROVIDER_OBSERVABILITY_READ_MODEL?: string;
  ENABLE_WORKER_AI_SAFETY_EVALUATIONS_READ_MODEL?: string;
  ENABLE_WORKER_AI_SAFETY_HARDENING_WRITE_MODEL?: string;
  ENABLE_WORKER_CONTINUITY_READ_MODEL?: string;
  ENABLE_WORKER_CURRICULUM_STANDARD_WRITE_MODEL?: string;
  ENABLE_WORKER_DATA_EXPORT_CREATE_WRITE_MODEL?: string;
  ENABLE_WORKER_DATA_GOVERNANCE_HARDENING_WRITE_MODEL?: string;
  ENABLE_WORKER_DATA_RETENTION_RUN_WRITE_MODEL?: string;
  ENABLE_WORKER_DATA_SUBJECT_REQUEST_CREATE_WRITE_MODEL?: string;
  ENABLE_WORKER_DATA_SUBJECT_REQUEST_STATUS_WRITE_MODEL?: string;
  ENABLE_WORKER_GENERATED_RESOURCES_READ_MODEL?: string;
  ENABLE_WORKER_GENERATE_RESOURCE_WRITE_MODEL?: string;
  ENABLE_WORKER_INCIDENT_CREATE_WRITE_MODEL?: string;
  ENABLE_WORKER_INCIDENT_QUEUE_READ_MODEL?: string;
  ENABLE_WORKER_INCIDENT_UPDATE_WRITE_MODEL?: string;
  ENABLE_WORKER_IMPLEMENTATION_CHECKLIST_WRITE_MODEL?: string;
  ENABLE_WORKER_TENANT_LAUNCH_ACTIVATION_WRITE_MODEL?: string;
  ENABLE_WORKER_TENANT_LAUNCH_SIGN_OFF_WRITE_MODEL?: string;
  ENABLE_WORKER_IMPLEMENTATION_READINESS_READ_MODEL?: string;
  ENABLE_WORKER_DISTRICT_LAUNCH_CONSOLE_READ_MODEL?: string;
  ENABLE_WORKER_DISTRICT_LAUNCH_UNIT_ACTION_WRITE_MODEL?: string;
  ENABLE_WORKER_LAUNCH_EVIDENCE_READ_MODEL?: string;
  ENABLE_WORKER_LAUNCH_READINESS_HARDENING_WRITE_MODEL?: string;
  ENABLE_WORKER_LAUNCH_APPROVAL_HARDENING_WRITE_MODEL?: string;
  ENABLE_WORKER_LAUNCH_OPERATIONS_POLICY_WRITE_MODEL?: string;
  ENABLE_WORKER_LAUNCH_APPROVAL_WORK_ORDER_WRITE_MODEL?: string;
  ENABLE_WORKER_LAUNCH_WORK_ORDER_SLA_MONITOR_WRITE_MODEL?: string;
  ENABLE_WORKER_LAUNCH_WORK_ORDER_SLA_REVIEW_WRITE_MODEL?: string;
  ENABLE_WORKER_LAUNCH_WORK_ORDER_UPDATE_WRITE_MODEL?: string;
  ENABLE_WORKER_LAUNCH_WORK_ORDER_QUEUE_READ_MODEL?: string;
  ENABLE_WORKER_LEGAL_PRIVACY_READ_MODEL?: string;
  ENABLE_WORKER_LMS_READINESS_HARDENING_WRITE_MODEL?: string;
  ENABLE_WORKER_LMS_SYNC_RETRY_WRITE_MODEL?: string;
  ENABLE_WORKER_LMS_SYNC_QUEUE_READ_MODEL?: string;
  ENABLE_WORKER_ORGANIZATION_UNIT_CREATE_WRITE_MODEL?: string;
  ENABLE_WORKER_ORGANIZATION_UNIT_UPDATE_WRITE_MODEL?: string;
  ENABLE_WORKER_CLASSROOM_CREATE_WRITE_MODEL?: string;
  ENABLE_WORKER_STUDENT_CREATE_WRITE_MODEL?: string;
  ENABLE_WORKER_TEACHER_SEAT_CREATE_WRITE_MODEL?: string;
  ENABLE_WORKER_PROGRESS_ANALYTICS_READ_MODEL?: string;
  ENABLE_WORKER_POLICY_VIOLATION_WORK_ORDER_WRITE_MODEL?: string;
  ENABLE_WORKER_POLICY_VIOLATION_STATUS_WRITE_MODEL?: string;
  ENABLE_WORKER_POLICY_READINESS_HARDENING_WRITE_MODEL?: string;
  ENABLE_WORKER_PROCUREMENT_READINESS_READ_MODEL?: string;
  ENABLE_WORKER_RISK_REGISTER_READ_MODEL?: string;
  ENABLE_WORKER_RISK_REMEDIATION_PLAN_WRITE_MODEL?: string;
  ENABLE_WORKER_SSO_CLAIMS_EVALUATION_WRITE_MODEL?: string;
  ENABLE_WORKER_REVIEW_TASK_QUEUE_READ_MODEL?: string;
  ENABLE_WORKER_RENEWAL_EVIDENCE_READ_MODEL?: string;
  ENABLE_WORKER_ADOPTION_READINESS_HARDENING_WRITE_MODEL?: string;
  ENABLE_WORKER_RENEWAL_READINESS_HARDENING_WRITE_MODEL?: string;
  ENABLE_WORKER_REPORT_EXPORT_CREATE_WRITE_MODEL?: string;
  ENABLE_WORKER_ROLE_PERMISSIONS_WRITE_MODEL?: string;
  ENABLE_WORKER_SECURITY_POLICY_WRITE_MODEL?: string;
  ENABLE_WORKER_TENANT_EXPORT_POLICY_WRITE_MODEL?: string;
  ENABLE_WORKER_TENANT_PLAN_WRITE_MODEL?: string;
  ENABLE_WORKER_USER_ROLES_WRITE_MODEL?: string;
  ENABLE_WORKER_WORKSPACE_MODE_WRITE_MODEL?: string;
  ENABLE_WORKER_ROSTER_IMPORT_WRITE_MODEL?: string;
  ENABLE_WORKER_ROSTER_IMPORT_ISSUE_STATUS_WRITE_MODEL?: string;
  ENABLE_WORKER_ROSTER_SYNC_JOB_WRITE_MODEL?: string;
  ENABLE_WORKER_ROSTER_SYNC_JOB_RUN_WRITE_MODEL?: string;
  ENABLE_WORKER_ADMIN_NOTIFICATION_STATUS_WRITE_MODEL?: string;
  ENABLE_WORKER_APPROVAL_SUBMISSION_WRITE_MODEL?: string;
  ENABLE_WORKER_APPROVAL_STATUS_WRITE_MODEL?: string;
  ENABLE_WORKER_ASSIGNMENT_CREATE_WRITE_MODEL?: string;
  ENABLE_WORKER_ASSIGNMENT_DELIVERY_WRITE_MODEL?: string;
  ENABLE_WORKER_ASSIGNMENT_LMS_SYNC_WRITE_MODEL?: string;
  ENABLE_WORKER_ASSIGNMENT_RUBRIC_WRITE_MODEL?: string;
  ENABLE_WORKER_ASSIGNMENT_SUBMISSION_REVIEW_WRITE_MODEL?: string;
  ENABLE_WORKER_ASSIGNMENT_SUBMISSION_WRITE_MODEL?: string;
  ENABLE_WORKER_SESSION_POLICY_EXCEPTION_APPROVAL_WRITE_MODEL?: string;
  ENABLE_WORKER_SESSION_POLICY_EXCEPTION_STATUS_WRITE_MODEL?: string;
  ENABLE_WORKER_SESSION_REVOKE_WRITE_MODEL?: string;
  ENABLE_WORKER_SNAPSHOT_READ_MODEL?: string;
  ENABLE_WORKER_SERVICE_HEALTH_READ_MODEL?: string;
  ENABLE_WORKER_IDP_DIRECTORY_HARDENING_WRITE_MODEL?: string;
  ENABLE_WORKER_IDP_DIRECTORY_EVENT_RETRY_WRITE_MODEL?: string;
  ENABLE_WORKER_IDP_DIRECTORY_WEBHOOK_WRITE_MODEL?: string;
  ENABLE_WORKER_IDP_DIRECTORY_SYNC_JOB_RUN_WRITE_MODEL?: string;
  ENABLE_WORKER_IDP_DIRECTORY_SYNC_JOB_WRITE_MODEL?: string;
  ENABLE_WORKER_IDP_DIRECTORY_SYNC_WRITE_MODEL?: string;
  ENABLE_WORKER_IDP_DIRECTORY_READINESS_READ_MODEL?: string;
  ENABLE_WORKER_INVITATION_ACCEPT_WRITE_MODEL?: string;
  ENABLE_WORKER_INVITATION_REVOKE_WRITE_MODEL?: string;
  ENABLE_WORKER_INVITATION_CREATE_WRITE_MODEL?: string;
  ENABLE_WORKER_SSO_CLAIM_MAPPING_WRITE_MODEL?: string;
  ENABLE_WORKER_SSO_HARDENING_WRITE_MODEL?: string;
  ENABLE_WORKER_SSO_READINESS_READ_MODEL?: string;
  ENABLE_WORKER_SSO_SESSION_WRITE_MODEL?: string;
  ENABLE_WORKER_SSO_WRITE_MODEL?: string;
  ENABLE_WORKER_USER_DEPROVISION_WRITE_MODEL?: string;
  ENABLE_WORKER_STUDENT_ASSIGNMENTS_READ_MODEL?: string;
  ENABLE_WORKER_SUPPORT_SLA_READ_MODEL?: string;
  ENABLE_WORKER_TEMPLATE_ASSIGNMENT_WRITE_MODEL?: string;
  ENABLE_WORKER_TEMPLATE_GOVERNANCE_WRITE_MODEL?: string;
  ENABLE_WORKER_TEMPLATE_LINEAGE_READ_MODEL?: string;
  ENABLE_WORKER_TEMPLATE_PUBLISH_WRITE_MODEL?: string;
  ENABLE_WORKER_TEMPLATE_ROLLBACK_WRITE_MODEL?: string;
  ENABLE_WORKER_TEMPLATE_USE_WRITE_MODEL?: string;
  ENABLE_WORKER_TEMPLATE_VERSION_WRITE_MODEL?: string;
  ENABLE_WORKER_TRUST_EVIDENCE_READ_MODEL?: string;
  ENABLE_WORKER_USAGE_REPORT_READ_MODEL?: string;
  CLERK_JWKS_URL?: string;
  CLERK_JWT_AUDIENCE?: string;
  CLERK_JWT_ISSUER?: string;
  CLERK_SECRET_KEY?: string;
  CLERK_WEBHOOK_SECRET?: string;
  ENTERPRISE_AUTH_PROVIDER?: string;
  ENTERPRISE_METRICS_ACCESS_TOKEN?: string;
  ENTERPRISE_SSO_JWKS_JSON?: string;
  ENTERPRISE_SSO_JWT_ALLOWED_ALGORITHMS?: string;
  ENTERPRISE_SSO_JWT_AUDIENCE?: string;
  ENTERPRISE_SSO_JWT_CLOCK_SKEW_SECONDS?: string;
  ENTERPRISE_SSO_JWT_EMAIL_CLAIM?: string;
  ENTERPRISE_SSO_JWT_ISSUER?: string;
  ENTERPRISE_SSO_JWT_NAME_CLAIM?: string;
  ENTERPRISE_SSO_JWT_TENANT_CLAIM?: string;
  ENTERPRISE_SSO_SESSION_RECOVERY_ENCRYPTION_KEY?: string;
  ENTERPRISE_IDP_WEBHOOK_SECRET_ENCRYPTION_KEY?: string;
  ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY?: string;
  ENTERPRISE_SESSION_TOKEN_AUDIENCE?: string;
  ENTERPRISE_MEDIA_LOCAL_BASE_URL?: string;
  ENTERPRISE_MEDIA_STORAGE_ACCESS_KEY_ID?: string;
  ENTERPRISE_MEDIA_STORAGE_ACCOUNT_ID?: string;
  ENTERPRISE_MEDIA_STORAGE_BUCKET?: string;
  ENTERPRISE_MEDIA_STORAGE_ENDPOINT?: string;
  ENTERPRISE_MEDIA_STORAGE_REGION?: string;
  ENTERPRISE_MEDIA_STORAGE_SECRET_ACCESS_KEY?: string;
  FAL_WEBHOOK_SECRET?: string;
  HYPERDRIVE?: HyperdriveBinding;
  REQUIRE_ENTERPRISE_SSO_JWT?: string;
  REQUIRE_ENTERPRISE_SSO_JWT_TENANT_CLAIM?: string;
  REQUIRE_HYPERDRIVE?: string;
  WORKER_AI_OUTBOX_DISPATCH_QUEUE_RETRY_DELAY_SECONDS?: string;
  WORKER_APP_RATE_LIMIT_MAX?: string;
  WORKER_APP_RATE_LIMIT_REQUIRED?: string;
  WORKER_APP_RATE_LIMIT_STORE?: string;
  WORKER_APP_RATE_LIMIT_WINDOW_MS?: string;
  WORKER_GENERATE_RESOURCE_TEXT_MODEL?: string;
  WORKER_GENERATE_RESOURCE_TEXT_PROVIDER?: string;
};

export type ApiWorkerVariables = {
  config: ApiWorkerConfig;
  requestId: string;
  startedAt: number;
};

export type ApiWorkerConfig = {
  allowedHosts: Set<string>;
  allowedOrigins: Set<string>;
  deploymentId: string;
  frameAncestors: string;
  hstsMaxAge: string;
  isProduction: boolean;
  metricsAccessToken?: string;
  releaseChannel: string;
  auditLogReadModelEnabled: boolean;
  auditLogIntegrityReadModelEnabled: boolean;
  accessReviewHardeningWriteModelEnabled: boolean;
  accessReviewCompletionWriteModelEnabled: boolean;
  accessReviewCreationWriteModelEnabled: boolean;
  demoSessionWriteModelEnabled: boolean;
  accessibilityReadModelEnabled: boolean;
  analyticsReadModelEnabled: boolean;
  brandingWriteModelEnabled: boolean;
  curriculumCoverageReadModelEnabled: boolean;
  aiBudgetReadModelEnabled: boolean;
  aiEvaluationRegressionsReadModelEnabled: boolean;
  aiFalWebhookWriteModelEnabled: boolean;
  aiJobSubmissionWriteModelEnabled: boolean;
  aiJobsReadModelEnabled: boolean;
  aiMediaAssetAccessReadModelEnabled: boolean;
  aiMediaAssetLifecycleWriteModelEnabled: boolean;
  aiMediaAssetsReadModelEnabled: boolean;
  aiModelConfigsRollbackWriteModelEnabled: boolean;
  aiModelConfigsWriteModelEnabled: boolean;
  aiModelConfigsReadModelEnabled: boolean;
  aiOperationsEvidenceReadModelEnabled: boolean;
  aiOutboxClaimQueueEnqueueEnabled: boolean;
  aiOutboxClaimWriteModelEnabled: boolean;
  aiOutboxDispatchQueueConsumerEnabled: boolean;
  aiOutboxDispatchQueueRetryDelaySeconds: number;
  aiOutboxDispatchWriteModelEnabled: boolean;
  aiOutboxDispatchResultWriteModelEnabled: boolean;
  aiOutboxEventsReadModelEnabled: boolean;
  aiOutboxRetryWriteModelEnabled: boolean;
  aiPolicyDecisionsReadModelEnabled: boolean;
  aiProviderDispatchExecutionEnabled: boolean;
  aiProviderCredentialsReadModelEnabled: boolean;
  aiProviderCredentialsWriteModelEnabled: boolean;
  aiProviderObservabilityReadModelEnabled: boolean;
  aiSafetyEvaluationsReadModelEnabled: boolean;
  aiSafetyHardeningWriteModelEnabled: boolean;
  compliancePolicyWriteModelEnabled: boolean;
  continuityReadModelEnabled: boolean;
  customerSuccessMilestoneWriteModelEnabled: boolean;
  tenantHealthReviewWriteModelEnabled: boolean;
  curriculumStandardWriteModelEnabled: boolean;
  dataExportCreateWriteModelEnabled: boolean;
  dataGovernanceHardeningWriteModelEnabled: boolean;
  dataRetentionRunWriteModelEnabled: boolean;
  dataSubjectRequestCreateWriteModelEnabled: boolean;
  dataSubjectRequestStatusWriteModelEnabled: boolean;
  generatedResourcesReadModelEnabled: boolean;
  generateResourceTextModel: string;
  generateResourceTextProvider: Extract<EnterpriseAiProviderKey, "google" | "openai">;
  generateResourceWriteModelEnabled: boolean;
  incidentCreateWriteModelEnabled: boolean;
  incidentQueueReadModelEnabled: boolean;
  incidentUpdateWriteModelEnabled: boolean;
  implementationChecklistWriteModelEnabled: boolean;
  tenantLaunchActivationWriteModelEnabled: boolean;
  tenantLaunchSignOffWriteModelEnabled: boolean;
  launchReadinessHardeningWriteModelEnabled: boolean;
  implementationReadinessReadModelEnabled: boolean;
  districtLaunchConsoleReadModelEnabled: boolean;
  districtLaunchUnitActionWriteModelEnabled: boolean;
  launchEvidenceReadModelEnabled: boolean;
  launchOperationsPolicyWriteModelEnabled: boolean;
  launchApprovalWorkOrderWriteModelEnabled: boolean;
  launchApprovalHardeningWriteModelEnabled: boolean;
  launchWorkOrderSlaMonitorWriteModelEnabled: boolean;
  launchWorkOrderSlaReviewWriteModelEnabled: boolean;
  launchWorkOrderUpdateWriteModelEnabled: boolean;
  launchWorkOrderQueueReadModelEnabled: boolean;
  legalPrivacyReadModelEnabled: boolean;
  lmsReadinessHardeningWriteModelEnabled: boolean;
  lmsSyncRetryWriteModelEnabled: boolean;
  lmsSyncQueueReadModelEnabled: boolean;
  organizationUnitCreateWriteModelEnabled: boolean;
  organizationUnitUpdateWriteModelEnabled: boolean;
  classroomCreateWriteModelEnabled: boolean;
  studentCreateWriteModelEnabled: boolean;
  teacherSeatCreateWriteModelEnabled: boolean;
  progressAnalyticsReadModelEnabled: boolean;
  policyViolationWorkOrderWriteModelEnabled: boolean;
  policyViolationStatusWriteModelEnabled: boolean;
  policyReadinessHardeningWriteModelEnabled: boolean;
  procurementReadinessReadModelEnabled: boolean;
  riskRegisterReadModelEnabled: boolean;
  riskRemediationPlanWriteModelEnabled: boolean;
  ssoClaimsEvaluationWriteModelEnabled: boolean;
  reviewTaskQueueReadModelEnabled: boolean;
  renewalEvidenceReadModelEnabled: boolean;
  adoptionReadinessHardeningWriteModelEnabled: boolean;
  renewalReadinessHardeningWriteModelEnabled: boolean;
  reportExportCreateWriteModelEnabled: boolean;
  rolePermissionsWriteModelEnabled: boolean;
  securityPolicyWriteModelEnabled: boolean;
  tenantExportPolicyWriteModelEnabled: boolean;
  tenantPlanWriteModelEnabled: boolean;
  userRolesWriteModelEnabled: boolean;
  workspaceModeWriteModelEnabled: boolean;
  rosterImportWriteModelEnabled: boolean;
  rosterImportIssueStatusWriteModelEnabled: boolean;
  rosterSyncJobWriteModelEnabled: boolean;
  rosterSyncJobRunWriteModelEnabled: boolean;
  adminNotificationStatusWriteModelEnabled: boolean;
  approvalSubmissionWriteModelEnabled: boolean;
  approvalStatusWriteModelEnabled: boolean;
  assignmentCreateWriteModelEnabled: boolean;
  assignmentDeliveryWriteModelEnabled: boolean;
  assignmentLmsSyncWriteModelEnabled: boolean;
  assignmentRubricWriteModelEnabled: boolean;
  assignmentSubmissionReviewWriteModelEnabled: boolean;
  assignmentSubmissionWriteModelEnabled: boolean;
  requireHyperdrive: boolean;
  securityPolicyId: string;
  sessionPolicyExceptionApprovalWriteModelEnabled: boolean;
  sessionPolicyExceptionStatusWriteModelEnabled: boolean;
  sessionRevokeWriteModelEnabled: boolean;
  snapshotReadModelEnabled: boolean;
  serviceHealthReadModelEnabled: boolean;
  idpDirectoryHardeningWriteModelEnabled: boolean;
  idpDirectoryEventRetryWriteModelEnabled: boolean;
  idpDirectoryWebhookWriteModelEnabled: boolean;
  idpDirectorySyncJobRunWriteModelEnabled: boolean;
  idpDirectorySyncJobWriteModelEnabled: boolean;
  idpDirectorySyncWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  workerAppRateLimitMax: number;
  workerAppRateLimitStore: "disabled" | "postgres";
  workerAppRateLimitWindowMs: number;
  idpDirectoryReadinessReadModelEnabled: boolean;
  invitationAcceptWriteModelEnabled: boolean;
  invitationRevokeWriteModelEnabled: boolean;
  invitationCreateWriteModelEnabled: boolean;
  ssoClaimMappingWriteModelEnabled: boolean;
  ssoHardeningWriteModelEnabled: boolean;
  ssoReadinessReadModelEnabled: boolean;
  ssoSessionWriteModelEnabled: boolean;
  ssoWriteModelEnabled: boolean;
  userDeprovisionWriteModelEnabled: boolean;
  studentAssignmentsReadModelEnabled: boolean;
  supportSlaReadModelEnabled: boolean;
  templateAssignmentWriteModelEnabled: boolean;
  templateGovernanceWriteModelEnabled: boolean;
  templateLineageReadModelEnabled: boolean;
  templatePublishWriteModelEnabled: boolean;
  templateRollbackWriteModelEnabled: boolean;
  templateUseWriteModelEnabled: boolean;
  templateVersionWriteModelEnabled: boolean;
  tenantDataHyperdriveCacheDisabled: boolean;
  trustEvidenceReadModelEnabled: boolean;
  usageReportReadModelEnabled: boolean;
};

export function loadConfig(env: ApiWorkerBindings): ApiWorkerConfig {
  const isProduction = env.APP_ENV?.trim() === "production";
  const securityPolicyId = env.API_WORKER_SECURITY_POLICY_ID?.trim();
  const invitationCreateWriteModelEnabled = boolEnabled(
    env.ENABLE_WORKER_INVITATION_CREATE_WRITE_MODEL,
    false
  );
  const invitationAcceptWriteModelEnabled = boolEnabled(
    env.ENABLE_WORKER_INVITATION_ACCEPT_WRITE_MODEL,
    false
  );
  const invitationRecoveryEncryptionKey =
    env.ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY?.trim();
  const ssoSessionWriteModelEnabled = boolEnabled(
    env.ENABLE_WORKER_SSO_SESSION_WRITE_MODEL,
    false
  );
  const ssoSessionRecoveryEncryptionKey =
    env.ENTERPRISE_SSO_SESSION_RECOVERY_ENCRYPTION_KEY?.trim();

  if (isProduction && !securityPolicyId) {
    throw new Error("API_WORKER_SECURITY_POLICY_ID is required for production API Workers.");
  }

  if (
    (invitationCreateWriteModelEnabled || invitationAcceptWriteModelEnabled) &&
    (!invitationRecoveryEncryptionKey || invitationRecoveryEncryptionKey.length < 32)
  ) {
    throw new Error(
      "ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY is required when Worker invitation credential recovery is enabled."
    );
  }

  if (
    ssoSessionWriteModelEnabled &&
    (!ssoSessionRecoveryEncryptionKey || ssoSessionRecoveryEncryptionKey.length < 32)
  ) {
    throw new Error(
      "ENTERPRISE_SSO_SESSION_RECOVERY_ENCRYPTION_KEY is required when Worker SSO session credential recovery is enabled."
    );
  }

  return {
    allowedHosts: new Set(parseList(env.API_WORKER_ALLOWED_HOSTS)),
    allowedOrigins: new Set(parseList(env.ALLOWED_ORIGINS)),
    deploymentId: headerValue(env.API_WORKER_DEPLOYMENT_ID, "local-preview"),
    frameAncestors: headerValue(env.API_WORKER_FRAME_ANCESTORS, "'none'"),
    hstsMaxAge: headerValue(env.API_WORKER_HSTS_MAX_AGE, "63072000"),
    isProduction,
    metricsAccessToken: nonEmptyString(env.ENTERPRISE_METRICS_ACCESS_TOKEN),
    releaseChannel: headerValue(env.API_WORKER_RELEASE_CHANNEL, "local"),
    auditLogReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_AUDIT_LOG_READ_MODEL,
      false
    ),
    auditLogIntegrityReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_AUDIT_LOG_INTEGRITY_READ_MODEL,
      false
    ),
    accessReviewHardeningWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_ACCESS_REVIEW_HARDENING_WRITE_MODEL,
      false
    ),
    accessReviewCompletionWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_ACCESS_REVIEW_COMPLETION_WRITE_MODEL,
      false
    ),
    accessReviewCreationWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_ACCESS_REVIEW_CREATION_WRITE_MODEL,
      false
    ),
    demoSessionWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_DEMO_SESSION_WRITE_MODEL,
      false
    ),
    accessibilityReadModelEnabled: boolEnabled(env.ENABLE_WORKER_ACCESSIBILITY_READ_MODEL, false),
    analyticsReadModelEnabled: boolEnabled(env.ENABLE_WORKER_ANALYTICS_READ_MODEL, false),
    brandingWriteModelEnabled: boolEnabled(env.ENABLE_WORKER_BRANDING_WRITE_MODEL, false),
    curriculumCoverageReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_CURRICULUM_COVERAGE_READ_MODEL,
      false
    ),
    aiBudgetReadModelEnabled: boolEnabled(env.ENABLE_WORKER_AI_BUDGET_READ_MODEL, false),
    aiEvaluationRegressionsReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_AI_EVALUATION_REGRESSIONS_READ_MODEL,
      false
    ),
    aiFalWebhookWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_AI_FAL_WEBHOOK_WRITE_MODEL,
      false
    ),
    aiJobSubmissionWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_AI_JOB_SUBMISSION_WRITE_MODEL,
      false
    ),
    aiJobsReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_AI_JOBS_READ_MODEL,
      false
    ),
    aiMediaAssetAccessReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_AI_MEDIA_ASSET_ACCESS_READ_MODEL,
      false
    ),
    aiMediaAssetLifecycleWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_AI_MEDIA_ASSET_LIFECYCLE_WRITE_MODEL,
      false
    ),
    aiMediaAssetsReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_AI_MEDIA_ASSETS_READ_MODEL,
      false
    ),
    aiModelConfigsRollbackWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_AI_MODEL_CONFIGS_ROLLBACK_WRITE_MODEL,
      false
    ),
    aiModelConfigsWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_AI_MODEL_CONFIGS_WRITE_MODEL,
      false
    ),
    aiModelConfigsReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_AI_MODEL_CONFIGS_READ_MODEL,
      false
    ),
    aiOperationsEvidenceReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_AI_OPERATIONS_EVIDENCE_READ_MODEL,
      false
    ),
    aiOutboxClaimQueueEnqueueEnabled: boolEnabled(
      env.ENABLE_WORKER_AI_OUTBOX_CLAIM_QUEUE_ENQUEUE,
      false
    ),
    aiOutboxClaimWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_AI_OUTBOX_CLAIM_WRITE_MODEL,
      false
    ),
    aiOutboxDispatchQueueConsumerEnabled: boolEnabled(
      env.ENABLE_WORKER_AI_OUTBOX_DISPATCH_QUEUE_CONSUMER,
      false
    ),
    aiOutboxDispatchQueueRetryDelaySeconds: boundedIntegerEnv(
      env,
      "WORKER_AI_OUTBOX_DISPATCH_QUEUE_RETRY_DELAY_SECONDS",
      300,
      30,
      86_400
    ),
    aiOutboxDispatchWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_AI_OUTBOX_DISPATCH_WRITE_MODEL,
      false
    ),
    aiOutboxDispatchResultWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_AI_OUTBOX_DISPATCH_RESULT_WRITE_MODEL,
      false
    ),
    aiOutboxEventsReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_AI_OUTBOX_EVENTS_READ_MODEL,
      false
    ),
    aiOutboxRetryWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_AI_OUTBOX_RETRY_WRITE_MODEL,
      false
    ),
    aiPolicyDecisionsReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_AI_POLICY_DECISIONS_READ_MODEL,
      false
    ),
    aiProviderDispatchExecutionEnabled: boolEnabled(
      env.ENABLE_WORKER_AI_PROVIDER_DISPATCH_EXECUTION,
      false
    ),
    aiProviderCredentialsReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_AI_PROVIDER_CREDENTIALS_READ_MODEL,
      false
    ),
    aiProviderCredentialsWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_AI_PROVIDER_CREDENTIALS_WRITE_MODEL,
      false
    ),
    aiProviderObservabilityReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_AI_PROVIDER_OBSERVABILITY_READ_MODEL,
      false
    ),
    aiSafetyEvaluationsReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_AI_SAFETY_EVALUATIONS_READ_MODEL,
      false
    ),
    aiSafetyHardeningWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_AI_SAFETY_HARDENING_WRITE_MODEL,
      false
    ),
    compliancePolicyWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_COMPLIANCE_POLICY_WRITE_MODEL,
      false
    ),
    continuityReadModelEnabled: boolEnabled(env.ENABLE_WORKER_CONTINUITY_READ_MODEL, false),
    customerSuccessMilestoneWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_CUSTOMER_SUCCESS_MILESTONE_WRITE_MODEL,
      false
    ),
    tenantHealthReviewWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_TENANT_HEALTH_REVIEW_WRITE_MODEL,
      false
    ),
    curriculumStandardWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_CURRICULUM_STANDARD_WRITE_MODEL,
      false
    ),
    dataExportCreateWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_DATA_EXPORT_CREATE_WRITE_MODEL,
      false
    ),
    dataGovernanceHardeningWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_DATA_GOVERNANCE_HARDENING_WRITE_MODEL,
      false
    ),
    dataRetentionRunWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_DATA_RETENTION_RUN_WRITE_MODEL,
      false
    ),
    dataSubjectRequestCreateWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_DATA_SUBJECT_REQUEST_CREATE_WRITE_MODEL,
      false
    ),
    dataSubjectRequestStatusWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_DATA_SUBJECT_REQUEST_STATUS_WRITE_MODEL,
      false
    ),
    generatedResourcesReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_GENERATED_RESOURCES_READ_MODEL,
      false
    ),
    generateResourceTextModel: generateResourceTextModelFromEnv(env),
    generateResourceTextProvider: generateResourceTextProviderFromEnv(env),
    generateResourceWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_GENERATE_RESOURCE_WRITE_MODEL,
      false
    ),
    incidentCreateWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_INCIDENT_CREATE_WRITE_MODEL,
      false
    ),
    incidentQueueReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_INCIDENT_QUEUE_READ_MODEL,
      false
    ),
    incidentUpdateWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_INCIDENT_UPDATE_WRITE_MODEL,
      false
    ),
    implementationChecklistWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_IMPLEMENTATION_CHECKLIST_WRITE_MODEL,
      false
    ),
    tenantLaunchActivationWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_TENANT_LAUNCH_ACTIVATION_WRITE_MODEL,
      false
    ),
    tenantLaunchSignOffWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_TENANT_LAUNCH_SIGN_OFF_WRITE_MODEL,
      false
    ),
    launchReadinessHardeningWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_LAUNCH_READINESS_HARDENING_WRITE_MODEL,
      false
    ),
    launchApprovalHardeningWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_LAUNCH_APPROVAL_HARDENING_WRITE_MODEL,
      false
    ),
    implementationReadinessReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_IMPLEMENTATION_READINESS_READ_MODEL,
      false
    ),
    districtLaunchConsoleReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_DISTRICT_LAUNCH_CONSOLE_READ_MODEL,
      false
    ),
    districtLaunchUnitActionWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_DISTRICT_LAUNCH_UNIT_ACTION_WRITE_MODEL,
      false
    ),
    launchEvidenceReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_LAUNCH_EVIDENCE_READ_MODEL,
      false
    ),
    launchOperationsPolicyWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_LAUNCH_OPERATIONS_POLICY_WRITE_MODEL,
      false
    ),
    launchApprovalWorkOrderWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_LAUNCH_APPROVAL_WORK_ORDER_WRITE_MODEL,
      false
    ),
    launchWorkOrderSlaMonitorWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_LAUNCH_WORK_ORDER_SLA_MONITOR_WRITE_MODEL,
      false
    ),
    launchWorkOrderSlaReviewWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_LAUNCH_WORK_ORDER_SLA_REVIEW_WRITE_MODEL,
      false
    ),
    launchWorkOrderUpdateWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_LAUNCH_WORK_ORDER_UPDATE_WRITE_MODEL,
      false
    ),
    launchWorkOrderQueueReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_LAUNCH_WORK_ORDER_QUEUE_READ_MODEL,
      false
    ),
    legalPrivacyReadModelEnabled: boolEnabled(env.ENABLE_WORKER_LEGAL_PRIVACY_READ_MODEL, false),
    lmsReadinessHardeningWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_LMS_READINESS_HARDENING_WRITE_MODEL,
      false
    ),
    lmsSyncRetryWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_LMS_SYNC_RETRY_WRITE_MODEL,
      false
    ),
    lmsSyncQueueReadModelEnabled: boolEnabled(env.ENABLE_WORKER_LMS_SYNC_QUEUE_READ_MODEL, false),
    organizationUnitCreateWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_ORGANIZATION_UNIT_CREATE_WRITE_MODEL,
      false
    ),
    organizationUnitUpdateWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_ORGANIZATION_UNIT_UPDATE_WRITE_MODEL,
      false
    ),
    classroomCreateWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_CLASSROOM_CREATE_WRITE_MODEL,
      false
    ),
    studentCreateWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_STUDENT_CREATE_WRITE_MODEL,
      false
    ),
    teacherSeatCreateWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_TEACHER_SEAT_CREATE_WRITE_MODEL,
      false
    ),
    progressAnalyticsReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_PROGRESS_ANALYTICS_READ_MODEL,
      false
    ),
    policyViolationWorkOrderWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_POLICY_VIOLATION_WORK_ORDER_WRITE_MODEL,
      false
    ),
    policyViolationStatusWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_POLICY_VIOLATION_STATUS_WRITE_MODEL,
      false
    ),
    policyReadinessHardeningWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_POLICY_READINESS_HARDENING_WRITE_MODEL,
      false
    ),
    procurementReadinessReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_PROCUREMENT_READINESS_READ_MODEL,
      false
    ),
    riskRegisterReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_RISK_REGISTER_READ_MODEL,
      false
    ),
    riskRemediationPlanWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_RISK_REMEDIATION_PLAN_WRITE_MODEL,
      false
    ),
    ssoClaimsEvaluationWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_SSO_CLAIMS_EVALUATION_WRITE_MODEL,
      false
    ),
    reviewTaskQueueReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_REVIEW_TASK_QUEUE_READ_MODEL,
      false
    ),
    renewalEvidenceReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_RENEWAL_EVIDENCE_READ_MODEL,
      false
    ),
    adoptionReadinessHardeningWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_ADOPTION_READINESS_HARDENING_WRITE_MODEL,
      false
    ),
    renewalReadinessHardeningWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_RENEWAL_READINESS_HARDENING_WRITE_MODEL,
      false
    ),
    reportExportCreateWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_REPORT_EXPORT_CREATE_WRITE_MODEL,
      false
    ),
    rolePermissionsWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_ROLE_PERMISSIONS_WRITE_MODEL,
      false
    ),
    securityPolicyWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_SECURITY_POLICY_WRITE_MODEL,
      false
    ),
    tenantExportPolicyWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_TENANT_EXPORT_POLICY_WRITE_MODEL,
      false
    ),
    tenantPlanWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_TENANT_PLAN_WRITE_MODEL,
      false
    ),
    userRolesWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_USER_ROLES_WRITE_MODEL,
      false
    ),
    workspaceModeWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_WORKSPACE_MODE_WRITE_MODEL,
      false
    ),
    rosterImportWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_ROSTER_IMPORT_WRITE_MODEL,
      false
    ),
    rosterImportIssueStatusWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_ROSTER_IMPORT_ISSUE_STATUS_WRITE_MODEL,
      false
    ),
    rosterSyncJobWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_ROSTER_SYNC_JOB_WRITE_MODEL,
      false
    ),
    rosterSyncJobRunWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_ROSTER_SYNC_JOB_RUN_WRITE_MODEL,
      false
    ),
    adminNotificationStatusWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_ADMIN_NOTIFICATION_STATUS_WRITE_MODEL,
      false
    ),
    approvalSubmissionWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_APPROVAL_SUBMISSION_WRITE_MODEL,
      false
    ),
    approvalStatusWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_APPROVAL_STATUS_WRITE_MODEL,
      false
    ),
    assignmentCreateWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_ASSIGNMENT_CREATE_WRITE_MODEL,
      false
    ),
    assignmentDeliveryWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_ASSIGNMENT_DELIVERY_WRITE_MODEL,
      false
    ),
    assignmentLmsSyncWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_ASSIGNMENT_LMS_SYNC_WRITE_MODEL,
      false
    ),
    assignmentRubricWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_ASSIGNMENT_RUBRIC_WRITE_MODEL,
      false
    ),
    assignmentSubmissionReviewWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_ASSIGNMENT_SUBMISSION_REVIEW_WRITE_MODEL,
      false
    ),
    assignmentSubmissionWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_ASSIGNMENT_SUBMISSION_WRITE_MODEL,
      false
    ),
    sessionPolicyExceptionApprovalWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_SESSION_POLICY_EXCEPTION_APPROVAL_WRITE_MODEL,
      false
    ),
    sessionPolicyExceptionStatusWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_SESSION_POLICY_EXCEPTION_STATUS_WRITE_MODEL,
      false
    ),
    sessionRevokeWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_SESSION_REVOKE_WRITE_MODEL,
      false
    ),
    snapshotReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_SNAPSHOT_READ_MODEL,
      false
    ),
    requireHyperdrive: boolEnabled(env.REQUIRE_HYPERDRIVE, isProduction),
    securityPolicyId: securityPolicyId || securityPolicyFallback,
    serviceHealthReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_SERVICE_HEALTH_READ_MODEL,
      false
    ),
    sessionTokenAudience: sessionTokenAudienceFor(env, isProduction),
    workerAppRateLimitMax: boundedIntegerEnv(
      env,
      "WORKER_APP_RATE_LIMIT_MAX",
      120,
      1,
      10_000
    ),
    workerAppRateLimitStore: workerAppRateLimitStoreFor(env, isProduction),
    workerAppRateLimitWindowMs: boundedIntegerEnv(
      env,
      "WORKER_APP_RATE_LIMIT_WINDOW_MS",
      60_000,
      1_000,
      86_400_000
    ),
    idpDirectoryHardeningWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_IDP_DIRECTORY_HARDENING_WRITE_MODEL,
      false
    ),
    idpDirectoryEventRetryWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_IDP_DIRECTORY_EVENT_RETRY_WRITE_MODEL,
      false
    ),
    idpDirectoryWebhookWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_IDP_DIRECTORY_WEBHOOK_WRITE_MODEL,
      false
    ),
    idpDirectorySyncJobRunWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_IDP_DIRECTORY_SYNC_JOB_RUN_WRITE_MODEL,
      false
    ),
    idpDirectorySyncJobWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_IDP_DIRECTORY_SYNC_JOB_WRITE_MODEL,
      false
    ),
    idpDirectorySyncWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_IDP_DIRECTORY_SYNC_WRITE_MODEL,
      false
    ),
    idpDirectoryReadinessReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_IDP_DIRECTORY_READINESS_READ_MODEL,
      false
    ),
    invitationAcceptWriteModelEnabled,
    invitationRevokeWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_INVITATION_REVOKE_WRITE_MODEL,
      false
    ),
    invitationCreateWriteModelEnabled,
    ssoClaimMappingWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_SSO_CLAIM_MAPPING_WRITE_MODEL,
      false
    ),
    ssoHardeningWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_SSO_HARDENING_WRITE_MODEL,
      false
    ),
    ssoReadinessReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_SSO_READINESS_READ_MODEL,
      false
    ),
    ssoSessionWriteModelEnabled,
    ssoWriteModelEnabled: boolEnabled(env.ENABLE_WORKER_SSO_WRITE_MODEL, false),
    userDeprovisionWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_USER_DEPROVISION_WRITE_MODEL,
      false
    ),
    studentAssignmentsReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_STUDENT_ASSIGNMENTS_READ_MODEL,
      false
    ),
    supportSlaReadModelEnabled: boolEnabled(env.ENABLE_WORKER_SUPPORT_SLA_READ_MODEL, false),
    templateAssignmentWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_TEMPLATE_ASSIGNMENT_WRITE_MODEL,
      false
    ),
    templateGovernanceWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_TEMPLATE_GOVERNANCE_WRITE_MODEL,
      false
    ),
    templateLineageReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_TEMPLATE_LINEAGE_READ_MODEL,
      false
    ),
    templatePublishWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_TEMPLATE_PUBLISH_WRITE_MODEL,
      false
    ),
    templateRollbackWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_TEMPLATE_ROLLBACK_WRITE_MODEL,
      false
    ),
    templateUseWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_TEMPLATE_USE_WRITE_MODEL,
      false
    ),
    templateVersionWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_TEMPLATE_VERSION_WRITE_MODEL,
      false
    ),
    tenantDataHyperdriveCacheDisabled: boolEnabled(
      env.DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA,
      true
    ),
    trustEvidenceReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_TRUST_EVIDENCE_READ_MODEL,
      false
    ),
    usageReportReadModelEnabled: boolEnabled(env.ENABLE_WORKER_USAGE_REPORT_READ_MODEL, false)
  };
}
