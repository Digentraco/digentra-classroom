import { Hono } from "hono";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";
import { Client } from "pg";
import type { QueryResultRow } from "pg";
import { registerWorkerAccessReviewCompletionWriteRoutes } from "./api-worker/accessReviewCompletionWriteRoutes";
import { registerWorkerAccessReviewCreationWriteRoutes } from "./api-worker/accessReviewCreationWriteRoutes";
import { registerWorkerAccessReviewHardeningWriteRoutes } from "./api-worker/accessReviewHardeningWriteRoutes";
import { registerWorkerAccessControlWriteRoutes } from "./api-worker/accessControlWriteRoutes";
import { registerWorkerAdoptionReadinessHardeningWriteRoutes } from "./api-worker/adoptionReadinessHardeningWriteRoutes";
import { registerWorkerAiConfigReadRoutes } from "./api-worker/aiConfigReadRoutes";
import { registerWorkerAiConfigWriteRoutes } from "./api-worker/aiConfigWriteRoutes";
import { registerWorkerAiGovernanceReadRoutes } from "./api-worker/aiGovernanceReadRoutes";
import { registerWorkerAiJobSubmissionWriteRoutes } from "./api-worker/aiJobSubmissionWriteRoutes";
import { registerWorkerAiSafetyHardeningWriteRoutes } from "./api-worker/aiSafetyHardeningWriteRoutes";
import { registerWorkerAiJobsReadRoutes } from "./api-worker/aiJobsReadRoutes";
import { registerWorkerAiMediaReadRoutes } from "./api-worker/aiMediaReadRoutes";
import { registerWorkerAiMediaWriteRoutes } from "./api-worker/aiMediaWriteRoutes";
import { registerWorkerAiOperationsReadRoutes } from "./api-worker/aiOperationsReadRoutes";
import { registerWorkerAiOutboxReadRoutes } from "./api-worker/aiOutboxReadRoutes";
import { registerWorkerAiOutboxClaimWriteRoutes } from "./api-worker/aiOutboxClaimWriteRoutes";
import { registerWorkerAiOutboxDispatchResultWriteRoutes } from "./api-worker/aiOutboxDispatchResultWriteRoutes";
import { registerWorkerAiOutboxDispatchWriteRoutes } from "./api-worker/aiOutboxDispatchWriteRoutes";
import { registerWorkerAiOutboxRetryWriteRoutes } from "./api-worker/aiOutboxRetryWriteRoutes";
import { registerWorkerAdminNotificationWriteRoutes } from "./api-worker/adminNotificationWriteRoutes";
import { registerWorkerAssignmentCreateWriteRoutes } from "./api-worker/assignmentCreateWriteRoutes";
import { registerWorkerAssignmentDeliveryWriteRoutes } from "./api-worker/assignmentDeliveryWriteRoutes";
import { registerWorkerAssignmentLmsSyncWriteRoutes } from "./api-worker/assignmentLmsSyncWriteRoutes";
import { registerWorkerApprovalsWriteRoutes } from "./api-worker/approvalsWriteRoutes";
import { registerWorkerAssignmentRubricWriteRoutes } from "./api-worker/assignmentRubricWriteRoutes";
import { registerWorkerAssignmentSubmissionReviewWriteRoutes } from "./api-worker/assignmentSubmissionReviewWriteRoutes";
import { registerWorkerAssignmentSubmissionWriteRoutes } from "./api-worker/assignmentSubmissionWriteRoutes";
import { registerWorkerBrandingWriteRoutes } from "./api-worker/brandingWriteRoutes";
import { registerWorkerClassroomCreateWriteRoutes } from "./api-worker/classroomCreateWriteRoutes";
import { registerWorkerClerkWebhookWriteRoutes } from "./api-worker/clerkWebhookWriteRoutes";
import { createClerkWebhookPostgresWriteModel } from "./api-worker/clerkWebhookWriteModel";
import { createAiOutboxPostgresWriteModel } from "./api-worker/aiOutboxWriteModel";
import { createAiJobSubmissionPostgresWriteModel } from "./api-worker/aiJobSubmissionWriteModel";
import { createFalWebhookPostgresWriteModel } from "./api-worker/falWebhookWriteModel";
import { createGenerateResourceWriteModel } from "./api-worker/generateResourceWriteModel";
import { createAiMediaLifecycleWriteModel } from "./api-worker/aiMediaLifecycleWriteModel";
import { createAiProviderConfigWriteModel } from "./api-worker/aiProviderConfigWriteModel";
import { createAiSafetyHardeningWriteModel } from "./api-worker/aiSafetyHardeningWriteModel";
import { createSsoSessionWriteModel } from "./api-worker/ssoSessionWriteModel";
import { createAccessReviewWriteModel } from "./api-worker/accessReviewWriteModel";
import { createInvitationWriteModel } from "./api-worker/invitationWriteModel";
import { createRosterIdentityWriteModel } from "./api-worker/rosterIdentityWriteModel";
import { createUserAccessControlWriteModel } from "./api-worker/userAccessControlWriteModel";
import { createSessionPolicyExceptionWriteModel } from "./api-worker/sessionPolicyExceptionWriteModel";
import { createSsoGovernanceWriteModel } from "./api-worker/ssoGovernanceWriteModel";
import { createTemplateWriteModel } from "./api-worker/templateWriteModel";
import { createAssignmentWriteModel } from "./api-worker/assignmentWriteModel";
import { createSubmissionWriteModel } from "./api-worker/submissionWriteModel";
import { createLmsSyncWriteModel } from "./api-worker/lmsSyncWriteModel";
import { createApprovalsWriteModel } from "./api-worker/approvalsWriteModel";
import { createCurriculumWriteModel } from "./api-worker/curriculumWriteModel";
import { createRosterOperationsWriteModel } from "./api-worker/rosterOperationsWriteModel";
import { createIdpDirectoryWriteModel } from "./api-worker/idpDirectoryWriteModel";
import { createDataGovernanceWriteModel } from "./api-worker/dataGovernanceWriteModel";
import { createTenantSettingsWriteModel } from "./api-worker/tenantSettingsWriteModel";
import { createLaunchWorkOrderWriteModel } from "./api-worker/launchWorkOrderWriteModel";
import { createCustomerComplianceWriteModel } from "./api-worker/customerComplianceWriteModel";
import { createLaunchReadinessWriteModel } from "./api-worker/launchReadinessWriteModel";
import { createIncidentWriteModel } from "./api-worker/incidentWriteModel";
import { createRiskRemediationWriteModel } from "./api-worker/riskRemediationWriteModel";
import {
  accessibilityArtifactFromRow,
  accessibilityArtifactRowFromQueryRow,
  buildAccessibilitySummary,
  buildContinuitySummary,
  buildLegalPrivacySummary,
  buildServiceHealthSummary,
  buildSupportSlaSummary,
  checkFromServiceHealthRow,
  continuityBackupFromRow,
  continuityRowFromQueryRow,
  createOperationalSummaryReadModel,
  legalDocumentFromRow,
  legalDocumentRowFromQueryRow,
  restoreDrillFromRow,
  serviceHealthRowFromQueryRow,
  supportCaseFromRow,
  supportCaseRowFromQueryRow,
  type AccessibilityReadinessStatus,
  type ContinuityStatus,
  type ContinuityRow,
  type LegalPrivacyStatus,
  type ServiceHealthStatus,
  type SupportSlaReadinessStatus
} from "./api-worker/operationalSummaryReadModel";
import {
  auditEntryFromRow,
  auditLogEntriesFromRows,
  auditLogIntegrityReadModelSql,
  buildAuditIntegrityReportFromRows,
  createAuditReadModel,
  procurementAuditLogReadModelSql,
  sortAuditMetadata,
  type AuditIntegrityReport,
  type AuditLogRow
} from "./api-worker/auditReadModel";
import {
  createTrustReadinessReadModel,
  idpDirectoryReadinessRecordTypes,
  idpDirectoryReadinessSql,
  procurementIdentityCountsSql,
  procurementOperationalReadModelSql,
  procurementOperationalRecordTypes,
  procurementTenantProfileSql,
  ssoReadinessActiveStaffSessionsSql,
  ssoReadinessAuditSignalsSql,
  ssoReadinessClaimMappingsSql
} from "./api-worker/trustReadinessReadModel";
import {
  createQueueReadModel,
  incidentQueueReadModelSql,
  launchWorkOrderQueueReadModelSql,
  lmsSyncQueueReadModelSql,
  reviewTaskQueueReadModelSql
} from "./api-worker/queueReadModel";
import {
  aiSafetyEvaluationsReadModelSql,
  createAiGovernanceReadModel
} from "./api-worker/aiGovernanceReadModel";
import {
  aiBudgetLimitSql,
  aiBudgetUsageSql,
  aiGenerationJobReadModelSql,
  aiMediaAssetReadModelSql,
  aiModelConfigsReadModelSql,
  createAiJobsMediaReadModel
} from "./api-worker/aiJobsMediaReadModel";
import { createLaunchAnalyticsReadModel } from "./api-worker/launchAnalyticsReadModel";
import {
  createInstructionalReadModel,
  progressAnalyticsAssignmentsReadModelSql
} from "./api-worker/instructionalReadModel";
import { createReportReadModel } from "./api-worker/reportReadModel";
import {
  createSessionAuthority,
  stringArrayFromPg,
  type WorkerSessionAuthority
} from "./api-worker/sessionAuthority";
import { createIdempotency } from "./api-worker/idempotency";
import { createOutboxEnqueue } from "./api-worker/outboxEnqueue";
import { generateResourceInputFromRequest } from "./api-worker/generateResourcePrimitives";
import { registerWorkerCompliancePolicyWriteRoutes } from "./api-worker/compliancePolicyWriteRoutes";
import { registerWorkerCurriculumStandardWriteRoutes } from "./api-worker/curriculumStandardWriteRoutes";
import { registerWorkerCustomerSuccessMilestoneWriteRoutes } from "./api-worker/customerSuccessMilestoneWriteRoutes";
import { registerWorkerTenantHealthReviewWriteRoutes } from "./api-worker/tenantHealthReviewWriteRoutes";
import { registerWorkerDataExportCreateWriteRoutes } from "./api-worker/dataExportCreateWriteRoutes";
import { registerWorkerDataGovernanceHardeningWriteRoutes } from "./api-worker/dataGovernanceHardeningWriteRoutes";
import { registerWorkerDataRetentionRunWriteRoutes } from "./api-worker/dataRetentionRunWriteRoutes";
import { registerWorkerDataSubjectRequestCreateWriteRoutes } from "./api-worker/dataSubjectRequestCreateWriteRoutes";
import { registerWorkerDataSubjectRequestStatusWriteRoutes } from "./api-worker/dataSubjectRequestStatusWriteRoutes";
import { registerWorkerDemoSessionWriteRoutes } from "./api-worker/demoSessionWriteRoutes";
import { registerWorkerDistrictLaunchReadRoutes } from "./api-worker/districtLaunchReadRoutes";
import { createDistrictLaunchUnitActionPostgresWriteModel } from "./api-worker/districtLaunchUnitActionWriteModel";
import { registerWorkerDistrictLaunchUnitActionWriteRoutes } from "./api-worker/districtLaunchUnitActionWriteRoutes";
import { registerWorkerFalWebhookWriteRoutes } from "./api-worker/falWebhookWriteRoutes";
import { registerWorkerGenerateResourceWriteRoutes } from "./api-worker/generateResourceWriteRoutes";
import { registerWorkerIdpDirectoryEventRetryWriteRoutes } from "./api-worker/idpDirectoryEventRetryWriteRoutes";
import { registerWorkerIdpDirectoryHardeningWriteRoutes } from "./api-worker/idpDirectoryHardeningWriteRoutes";
import { registerWorkerIdpDirectorySyncWriteRoutes } from "./api-worker/idpDirectorySyncWriteRoutes";
import { registerWorkerIdpDirectorySyncJobRunWriteRoutes } from "./api-worker/idpDirectorySyncJobRunWriteRoutes";
import { registerWorkerIdpDirectorySyncJobWriteRoutes } from "./api-worker/idpDirectorySyncJobWriteRoutes";
import { registerWorkerIdpDirectoryWebhookWriteRoutes } from "./api-worker/idpDirectoryWebhookWriteRoutes";
import { registerWorkerInvitationAcceptWriteRoutes } from "./api-worker/invitationAcceptWriteRoutes";
import { registerWorkerInvitationCreateWriteRoutes } from "./api-worker/invitationCreateWriteRoutes";
import { registerWorkerInvitationRevokeWriteRoutes } from "./api-worker/invitationRevokeWriteRoutes";
import { registerWorkerLmsReadinessHardeningWriteRoutes } from "./api-worker/lmsReadinessHardeningWriteRoutes";
import { registerWorkerLmsSyncRetryWriteRoutes } from "./api-worker/lmsSyncRetryWriteRoutes";
import { registerWorkerLaunchApprovalHardeningWriteRoutes } from "./api-worker/launchApprovalHardeningWriteRoutes";
import { registerWorkerLaunchApprovalWorkOrderWriteRoutes } from "./api-worker/launchApprovalWorkOrderWriteRoutes";
import { registerWorkerLaunchReadinessHardeningWriteRoutes } from "./api-worker/launchReadinessHardeningWriteRoutes";
import { registerWorkerTenantLaunchActivationWriteRoutes } from "./api-worker/tenantLaunchActivationWriteRoutes";
import { registerWorkerTenantLaunchSignOffWriteRoutes } from "./api-worker/tenantLaunchSignOffWriteRoutes";
import { registerWorkerTeacherSeatWriteRoutes } from "./api-worker/teacherSeatWriteRoutes";
import {
  WorkerPostgresCommittedTransactionError,
  withWorkerPostgresTransaction,
  type PostgresClientLike
} from "./api-worker/postgresTransaction";
import { registerWorkerAnalyticsRoutes } from "./api-worker/analyticsRoutes";
import { registerWorkerAuditReadRoutes } from "./api-worker/auditReadRoutes";
import { registerWorkerOperationalReadRoutes } from "./api-worker/operationalReadRoutes";
import { registerWorkerOrganizationUnitCreateWriteRoutes } from "./api-worker/organizationUnitCreateWriteRoutes";
import { registerWorkerOrganizationUnitUpdateWriteRoutes } from "./api-worker/organizationUnitUpdateWriteRoutes";
import { registerWorkerPolicyViolationWorkOrderWriteRoutes } from "./api-worker/policyViolationWorkOrderWriteRoutes";
import { registerWorkerQueueReadRoutes } from "./api-worker/queueReadRoutes";
import { registerWorkerReportExportCreateWriteRoutes } from "./api-worker/reportExportCreateWriteRoutes";
import { registerWorkerReportReadRoutes } from "./api-worker/reportReadRoutes";
import { registerWorkerRenewalReadinessHardeningWriteRoutes } from "./api-worker/renewalReadinessHardeningWriteRoutes";
import { registerWorkerRiskRemediationPlanWriteRoutes } from "./api-worker/riskRemediationPlanWriteRoutes";
import { registerWorkerRiskRegisterRoutes } from "./api-worker/riskRegisterRoutes";
import { registerWorkerRosterImportWriteRoutes } from "./api-worker/rosterImportWriteRoutes";
import { registerWorkerRosterImportIssueWriteRoutes } from "./api-worker/rosterImportIssueWriteRoutes";
import { registerWorkerRosterSyncJobRunWriteRoutes } from "./api-worker/rosterSyncJobRunWriteRoutes";
import { registerWorkerRosterSyncJobWriteRoutes } from "./api-worker/rosterSyncJobWriteRoutes";
import { registerWorkerSecurityReadinessRoutes } from "./api-worker/securityReadinessRoutes";
import { registerWorkerSessionPolicyExceptionApprovalWriteRoutes } from "./api-worker/sessionPolicyExceptionApprovalWriteRoutes";
import { registerWorkerSessionPolicyExceptionStatusWriteRoutes } from "./api-worker/sessionPolicyExceptionStatusWriteRoutes";
import { registerWorkerSessionRevokeWriteRoutes } from "./api-worker/sessionRevokeWriteRoutes";
import { registerWorkerSsoClaimMappingWriteRoutes } from "./api-worker/ssoClaimMappingWriteRoutes";
import { registerWorkerSsoClaimsEvaluationWriteRoutes } from "./api-worker/ssoClaimsEvaluationWriteRoutes";
import { registerWorkerSsoConfigurationWriteRoutes } from "./api-worker/ssoConfigurationWriteRoutes";
import { registerWorkerSsoHardeningWriteRoutes } from "./api-worker/ssoHardeningWriteRoutes";
import { registerWorkerSsoSessionWriteRoutes } from "./api-worker/ssoSessionWriteRoutes";
import { registerWorkerStudentCreateWriteRoutes } from "./api-worker/studentCreateWriteRoutes";
import { registerWorkerTenantExportPolicyWriteRoutes } from "./api-worker/tenantExportPolicyWriteRoutes";
import { registerWorkerTenantPlanWriteRoutes } from "./api-worker/tenantPlanWriteRoutes";
import { registerWorkerTenantSecurityPolicyWriteRoutes } from "./api-worker/tenantSecurityPolicyWriteRoutes";
import { registerWorkerTemplateAssignmentWriteRoutes } from "./api-worker/templateAssignmentWriteRoutes";
import { registerWorkerTemplateGovernanceWriteRoutes } from "./api-worker/templateGovernanceWriteRoutes";
import { registerWorkerTemplatePublishWriteRoutes } from "./api-worker/templatePublishWriteRoutes";
import { registerWorkerTemplateRollbackWriteRoutes } from "./api-worker/templateRollbackWriteRoutes";
import { registerWorkerTemplateUseWriteRoutes } from "./api-worker/templateUseWriteRoutes";
import { registerWorkerTemplateVersionWriteRoutes } from "./api-worker/templateVersionWriteRoutes";
import { registerWorkerUserDeprovisionWriteRoutes } from "./api-worker/userDeprovisionWriteRoutes";
import { registerWorkerWorkspaceModeWriteRoutes } from "./api-worker/workspaceModeWriteRoutes";
import {
  boundedNumber,
  hyperdriveConfigured,
  isRecord,
  isoTimestamp,
  nonEmptyString,
  nonNegativeInteger,
  requestIdFor,
  stringArray,
  workerLegacyIdToUuid,
  workerPathParamPattern
} from "./api-worker/requestPrimitives";
import {
  boolEnabled,
  boundedIntegerEnv,
  generateResourceTextModelFromEnv,
  generateResourceTextProviderFromEnv,
  headerValue,
  parseList,
  sessionTokenAudienceFor,
  workerAppRateLimitStoreFor
} from "./api-worker/configPrimitives";
import {
  applyEnterpriseHeaders,
  defaultCorsHeaders,
  safeJson
} from "./api-worker/responsePrimitives";
import {
  canonicalOperationalRecordPayload,
  operationalRecordPayloadDigest,
  sha256Hex
} from "./api-worker/cryptoPrimitives";
import { registerWorkerHealthRoutes } from "./api-worker/healthRoutes";
import { registerWorkerImplementationChecklistWriteRoutes } from "./api-worker/implementationChecklistWriteRoutes";
import { registerWorkerImplementationReadRoutes } from "./api-worker/implementationReadRoutes";
import { registerWorkerIncidentCreateWriteRoutes } from "./api-worker/incidentCreateWriteRoutes";
import { registerWorkerIncidentReviewReadRoutes } from "./api-worker/incidentReviewReadRoutes";
import { registerWorkerIncidentUpdateWriteRoutes } from "./api-worker/incidentUpdateWriteRoutes";
import { registerWorkerInstructionalReadRoutes } from "./api-worker/instructionalReadRoutes";
import { registerWorkerLaunchWorkOrderUpdateWriteRoutes } from "./api-worker/launchWorkOrderUpdateWriteRoutes";
import { registerWorkerLaunchWorkOrderSlaMonitorWriteRoutes } from "./api-worker/launchWorkOrderSlaMonitorWriteRoutes";
import { registerWorkerLaunchWorkOrderSlaReviewWriteRoutes } from "./api-worker/launchWorkOrderSlaReviewWriteRoutes";
import { registerWorkerLaunchOperationsPolicyWriteRoutes } from "./api-worker/launchOperationsPolicyWriteRoutes";

import {
  enterpriseSessionTokenCookieHeader,
  requestSessionProof,
  requestWithEnterpriseSessionProof,
  workerSessionTokenHash,
  workerSessionTokenPayload
} from "./api-worker/sessionPrimitives";
import {
  aiBudgetPolicyNumber,
  buildAiBudgetSummary,
  decimalCents
} from "./api-worker/aiBudgetPrimitives";
import {
  aiModelConfigFromRow,
  aiModelConfigModality,
  aiModelConfigProviderKey,
  aiModelConfigStatus,
  workerAiModelConfigStatuses,
  type WorkerAiModelConfig as EnterpriseAiModelConfig,
  type WorkerAiModelConfigRow as AiModelConfigRow,
  type WorkerAiModelConfigStatus as EnterpriseAiModelConfigStatus
} from "./api-worker/aiModelConfigPrimitives";
import {
  aiJobFromRow,
  submitAiJobInputFromRequest as submitAiJobInputFromRequestPrimitive,
  type WorkerAiJob as EnterpriseAiJob,
  type WorkerAiJobRow as AiJobRow,
  type WorkerSubmitAiJobInput as SubmitEnterpriseAiJobInput
} from "./api-worker/aiJobPrimitives";
import {
  aiOperationsEvidenceFromRow,
  aiOperationsEvidenceRowFromQueryRow,
  buildAiOperationsEvidenceExport,
  workerAiOperationsEvidenceCategorySet as aiOperationsEvidenceCategorySet,
  workerAiOperationsEvidenceExportProfiles as aiOperationsEvidenceExportProfiles,
  workerAiOperationsEvidenceRecordTypeByCategory as aiOperationsEvidenceRecordTypeByCategory,
  workerAiOperationsEvidenceRecordTypes as aiOperationsEvidenceRecordTypes,
  workerAiOperationsEvidenceStatuses as aiOperationsEvidenceStatuses,
  type WorkerAiOperationsEvidenceCategory as AiOperationsEvidenceCategory,
  type WorkerAiOperationsEvidenceExportProfile as AiOperationsEvidenceExportProfile,
  type WorkerAiOperationsEvidenceFilter as AiOperationsEvidenceFilter,
  type WorkerAiOperationsEvidenceRecord as AiOperationsEvidenceRecord,
  type WorkerAiOperationsEvidenceStatus as AiOperationsEvidenceStatus
} from "./api-worker/aiOperationsEvidencePrimitives";
import {
  buildAiProviderObservabilityReport,
  type WorkerAiProviderObservabilityReport as EnterpriseAiProviderObservabilityReport
} from "./api-worker/aiProviderObservabilityPrimitives";
import {
  verifyWorkerSsoJwt,
  workerSsoEmailFromPayload,
  workerSsoJwtBearerToken,
  workerSsoJwtClaimsFromPayload,
  workerSsoJwtProof,
  workerSsoNameFromPayload
} from "./api-worker/ssoJwtPrimitives";
import {
  requiredWorkerSignedWebhookHeader,
  verifyWorkerAiWebhookSignature
} from "./api-worker/webhookPrimitives";
import {
  clerkWebhookPayloadFromRequest,
  clerkWebhookTenantExternalKey,
  verifyWorkerClerkWebhookSignature,
  workerClerkWebhookSvixIdPattern,
  workerClerkWebhookSvixSignaturePattern,
  workerClerkWebhookSvixTimestampPattern
} from "./api-worker/clerkWebhookPrimitives";
import {
  falWebhookPayloadFromRequest,
  workerSignedWebhookSignaturePattern,
  workerSignedWebhookTimestampPattern
} from "./api-worker/falWebhookPayloadPrimitives";
import { createWorkerSignedMediaAssetAccess } from "./api-worker/mediaAssetAccess";
import {
  mediaAssetFromRow,
  type WorkerMediaAsset as EnterpriseMediaAsset,
  type WorkerMediaAssetRow as MediaAssetRow
} from "./api-worker/mediaAssetPrimitives";
import {
  aiOutboxEventFromRow,
  assertNoOutboxSecretFields
} from "./api-worker/aiOutboxEventPrimitives";
import {
  aiProviderCredentialFromRow,
  type WorkerAiProviderCredentialRow
} from "./api-worker/aiProviderCredentialPrimitives";
import {
  approvalSubmissionId as approvalSubmissionIdPrimitive,
  approvalSubmissionInputFromRequest as approvalSubmissionInputFromRequestPrimitive,
  approvalSubmissionOptionalId as approvalSubmissionOptionalIdPrimitive,
  approvalSubmissionResourceTypes,
  approvalSubmissionSafeTextPattern,
  approvalSubmissionSubjects,
  approvalSubmissionText as approvalSubmissionTextPrimitive,
  assertApprovalSubmissionKeys as assertApprovalSubmissionKeysPrimitive,
  type GeneratedResource,
  type WorkerApprovalSubmissionInput
} from "./api-worker/approvalSubmissionPrimitives";
import {
  aiOutboxDispatchDeadLetterQueueName,
  enqueueAiOutboxDispatchQueueMessages,
  aiOutboxDispatchQueueMessageFromBody,
  aiOutboxDispatchQueueName,
  aiOutboxDispatchQueueProviderNotConfigured,
  type AiOutboxDispatchQueueMessage,
  type QueueBatchLike,
  type QueueBindingLike,
  type QueueMessageLike
} from "./api-worker/aiOutboxQueue";
import {
  enterpriseSnapshotFromCoreAuthority,
  readEnterpriseSnapshotCoreAuthorityFromPostgres,
  snapshotSsoClaimMappingsFromRows
} from "./api-worker/snapshotReadModel";
import { registerWorkerPolicyViolationAcknowledgeWriteRoutes } from "./api-worker/policyViolationAcknowledgeWriteRoutes";
import { registerWorkerPolicyViolationStatusWriteRoutes } from "./api-worker/policyViolationStatusWriteRoutes";
import { registerWorkerPolicyReadinessHardeningWriteRoutes } from "./api-worker/policyReadinessHardeningWriteRoutes";
import { registerWorkerSnapshotRoutes } from "./api-worker/snapshotRoutes";
import {
  applyCompliancePolicyRuleLifecycleUpdate,
  findCompliancePolicyRollbackVersion
} from "../src/features/enterprise/enterpriseCompliancePolicyLifecycle";

type HyperdriveBinding = {
  connectionString: string;
};

type ApiWorkerBindings = {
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
  ENTERPRISE_IDP_WEBHOOK_SECRET_ENCRYPTION_KEY?: string;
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

type ApiWorkerVariables = {
  config: ApiWorkerConfig;
  requestId: string;
  startedAt: number;
};

type ApiWorkerConfig = {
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

type WorkerContext = {
  waitUntil(promise: Promise<unknown>): void;
};

type WorkerGenerateResourceTextInput = {
  credentialId: string;
  modelId: string;
  prompt: string;
  providerKey: Extract<EnterpriseAiProviderKey, "google" | "openai">;
  requestId: string;
  tenantExternalKey: string;
};

type WorkerGenerateResourceTextResult = {
  costCents?: number;
  externalGatewayRequestId?: string;
  externalRequestId?: string;
  latencyMs?: number;
  metadata?: Record<string, unknown>;
  raw: unknown;
};

type ApiWorkerDependencies = {
  createPostgresClient(connectionString: string): PostgresClientLike;
  generateResourceText?(
    input: WorkerGenerateResourceTextInput
  ): Promise<WorkerGenerateResourceTextResult>;
  now?(): Date;
};

type LmsSyncRunStatus = "queued" | "synced" | "failed" | "retrying";
type WorkerRosterImportIssueStatus = "open" | "resolved" | "ignored";
type EnterpriseRole =
  | "owner"
  | "school_admin"
  | "curriculum_lead"
  | "teacher"
  | "student"
  | "reviewer";
type EnterprisePermission =
  | "enterprise.read"
  | "workspace.manage"
  | "resource.generate"
  | "resource.export_pdf"
  | "assignment.create"
  | "assignment.lms_sync"
  | "assignment.review"
  | "approval.submit"
  | "approval.review"
  | "template.publish"
  | "curriculum.manage"
  | "roster.manage"
  | "analytics.read"
  | "security.manage"
  | "audit.read"
  | "data.manage"
  | "billing.manage"
  | "reports.export"
  | "implementation.manage"
  | "branding.manage"
  | "student.access";
type WorkerWorkspaceMode = "teacher" | "student" | "school" | "creator";
type EnterpriseSessionStatus = "active" | "revoked" | "expired";
type EnterpriseDeviceTrustLevel = "managed" | "trusted" | "untrusted";
type ApprovalStatus = "pending" | "approved" | "changes_requested" | "rejected";
type SessionPolicyExceptionApprovalStatus = "pending" | "approved" | "rejected";
type TemplateVisibility = "private" | "school" | "district";
type TemplateLifecycleStatus = "published" | "needs_review" | "archived";
type TemplateGovernanceStatus = "school_safe" | "needs_review" | "blocked";
type TemplateUseContext = "preview" | "resource_creation" | "assignment" | "export";
type AssignmentStatus = "draft" | "assigned" | "in_progress" | "submitted" | "reviewed" | "closed";
type AssignmentDeliveryStatus = "not_ready" | "ready" | "delivered" | "closed" | "blocked";
type AssignmentLmsSyncStatus = "not_synced" | "synced" | "failed";
type StudentSubmissionStatus = "not_started" | "submitted" | "reviewed" | "returned";
type ProgressRiskLevel = "low" | "medium" | "high";
type MasteryBand = "developing" | "approaching" | "secure" | "advanced";
type ApprovalRequestType = "resource" | "template_version" | "session_policy_exception";
type ReviewTaskStatus = "open" | "in_progress" | "completed" | "overdue" | "blocked";
type ReviewTaskPriority = "low" | "normal" | "high" | "urgent";
type ReviewTaskType =
  | "resource_approval"
  | "template_version_approval"
  | "session_policy_exception_approval";
type LaunchWorkOrderCategory =
  | "unit_activation"
  | "capacity_plan"
  | "review_triage"
  | "evidence_handoff"
  | "policy_remediation"
  | "incident_response";
type LaunchWorkOrderPriority = "normal" | "high" | "urgent";
type LaunchWorkOrderStatus = "open" | "in_progress" | "blocked" | "completed";
type LaunchWorkOrderVisibleScope = "tenant" | "organization_unit";
type LaunchWorkOrderSlaStatus = "on_track" | "due_soon" | "overdue" | "breached";
type LaunchWorkOrderSlaEventType =
  | "due_soon"
  | "overdue"
  | "breach_escalated"
  | "due_date_changed";
type OrganizationUnitType = "district" | "school" | "department";
type OrganizationUnitStatus = "implementation" | "active" | "paused" | "archived";
type EnterpriseIncidentSeverity = "sev1" | "sev2" | "sev3" | "sev4";
type EnterpriseIncidentStatus =
  | "open"
  | "triaging"
  | "mitigating"
  | "resolved"
  | "postmortem_required";
type EnterpriseIncidentCategory =
  | "availability"
  | "security"
  | "identity"
  | "data_governance"
  | "ai_safety"
  | "content_delivery"
  | "lms_sync"
  | "policy"
  | "billing";
type EnterpriseIncidentRunbookStepStatus =
  | "pending"
  | "in_progress"
  | "completed"
  | "blocked";
type EnterpriseIncidentTimelineEventType =
  | "created"
  | "status_changed"
  | "owner_changed"
  | "runbook_updated"
  | "work_order_created";
type EnterpriseIncidentSlaStatus = "on_track" | "due_soon" | "breached" | "resolved";
type WorkerAccessReviewCompletionInput = {
  completionNote: string;
  resolvedFindingIds?: string[];
};
type WorkerAccessReviewCreationInput = {
  periodEnd?: string;
  periodStart?: string;
};
type WorkerAccessReviewHardeningInput = WorkerAccessReviewCreationInput & {
  completionNote?: string;
};
type WorkerCreateEnterpriseInvitationInput = {
  email: string;
  expiresInDays: number;
  name?: string;
  organizationUnitId?: string;
  roles: EnterpriseRole[];
};
type WorkerAcceptEnterpriseInvitationInput = {
  acceptanceCode: string;
  deviceName: string;
  invitationId: string;
};
type WorkerCreateTeacherSeatInput = {
  email: string;
  name: string;
  organizationUnitId?: string;
  roles: EnterpriseRole[];
};
type WorkerCreateClassroomInput = {
  gradeLevel: string;
  name: string;
  organizationUnitId?: string;
  studentCount: number;
  subjectFocus: string[];
  teacherId: string;
};
type WorkerCreateStudentInput = {
  classroomId: string;
  gradeLevel: string;
  name: string;
  organizationUnitId?: string;
};
type WorkerAssignmentSubmissionInput = {
  responseText: string;
  studentId: string;
};
type WorkerAssignmentSubmissionReviewRubricScoreInput = {
  criterionId: string;
  feedback?: string;
  score: number;
};
type WorkerAssignmentSubmissionReviewInput = {
  feedback: string;
  maxScore: number;
  returnToStudent?: boolean;
  rubricScores?: WorkerAssignmentSubmissionReviewRubricScoreInput[];
  score: number;
};
type WorkerInvitationExistingStaff = {
  createdAt: string;
  email: string;
  externalKey: string;
  metadata: Record<string, unknown>;
  name: string;
  organizationUnitId?: string;
  roles: EnterpriseRole[];
  status: "active" | "invited" | "suspended" | "deprovisioned";
  userUuid: string;
};
type WorkerInvitationOrganizationUnit = {
  externalKey: string;
  name: string;
  status: string;
  type: string;
  uuid: string;
};
type AiSafetyEvaluationStatus = "cleared" | "needs_review" | "blocked";
type AiSafetyRiskLevel = "low" | "medium" | "high";
type AiSafetyFlagSeverity = "info" | "warning" | "critical";
type AiSafetyModelProvider = "demo" | "openai" | "fal" | "google" | "fallback";
type EnterpriseAiProviderKey = "openai" | "fal" | "google";
type EnterpriseOutboxEventStatus = "pending" | "processing" | "sent" | "failed";
type AiOutboxDispatchResultOutcome = "sent" | "retrying" | "failed";
type EnterpriseAiJobModality =
  | "text"
  | "image"
  | "video"
  | "audio"
  | "model3d"
  | "multimodal"
  | "embedding";
type EnterpriseAiProviderCredentialStatus = "active" | "disabled" | "rotating";
type EnterpriseAiProviderCredentialType = "env" | "encrypted_secret" | "external_vault";
type AiProviderCredentialWriteInput = {
  allowedModalities?: EnterpriseAiJobModality[];
  credentialType?: EnterpriseAiProviderCredentialType;
  displayName: string;
  externalKey?: string;
  metadata?: {
    ticket?: string;
  };
  providerKey: EnterpriseAiProviderKey;
  rotateFromCredentialId?: string;
  rotationDueAt?: string;
  rotationReason?: string;
  secretHash?: string;
  secretRef: string;
  status?: EnterpriseAiProviderCredentialStatus;
};
type PolicyRuleEffect = "allow" | "block" | "require_approval";
type WorkerPolicyAction =
  | "assignment.create"
  | "assignment.deliver"
  | "resource.generate"
  | "resource.share"
  | "source.import"
  | "student.access"
  | "template.publish";
type PolicyDecision = {
  action: WorkerPolicyAction;
  actorId: string;
  actorName: string;
  allowed: boolean;
  createdAt: string;
  effect: PolicyRuleEffect;
  entityId?: string;
  entityType: string;
  id: string;
  reasons: string[];
  requestId?: string;
  requiresApproval: boolean;
  ruleIds: string[];
  tenantId: string;
};
type EnterpriseProcurementReadinessStatus = "ready" | "needs_attention" | "blocked";
type EnterpriseTrustControlStatus = "met" | "needs_attention" | "blocked";
type TrustEvidenceControlCategory =
  | "identity"
  | "security"
  | "data"
  | "governance"
  | "operations"
  | "accessibility"
  | "content_safety";
type LaunchReadinessCheckStatus = "passed" | "warning" | "blocked";
type LaunchReadinessCheckCategory =
  | "tenant_setup"
  | "identity_security"
  | "organization"
  | "roster"
  | "billing"
  | "data_governance"
  | "lms"
  | "training"
  | "capacity"
  | "compliance"
  | "branding"
  | "ai_governance"
  | "review_queue"
  | "onboarding"
  | "lms_sync"
  | "policy";
type EnterpriseTenantSsoStatus = "not_connected" | "connected" | "needs_attention";
type WorkerSsoProvider = "Google Workspace" | "Microsoft Entra ID" | "SAML";
type WorkerSsoConfiguration = {
  provider: WorkerSsoProvider;
  status: EnterpriseTenantSsoStatus;
  enforcedForStaff: boolean;
  enforcedForStudents: boolean;
};
type WorkerSsoClaimValue = string | string[] | boolean | number;
type WorkerSsoClaimMapping = ReturnType<typeof snapshotSsoClaimMappingsFromRows>[number];
type WorkerSsoClaimMappingInput = {
  allowStudentAccess: boolean;
  assignedRoles: EnterpriseRole[];
  claimKey?: string;
  id?: string;
  matchType: WorkerSsoClaimMapping["matchType"];
  matchValue: string;
  organizationUnitId?: string;
  status: WorkerSsoClaimMapping["status"];
};
type WorkerEvaluateSsoClaimsInput = {
  claims: Record<string, WorkerSsoClaimValue>;
  email: string;
};
type WorkerCreateSsoSessionInput = WorkerEvaluateSsoClaimsInput & {
  deviceName: string;
  name?: string;
};
type WorkerSsoSessionRequestInput = Omit<WorkerCreateSsoSessionInput, "email"> & {
  email?: string;
  idToken?: string;
};
type WorkerSsoClaimMappingOrganizationUnit = {
  id: string;
  name: string;
  status: string;
  uuid: string;
};
type WorkerHardenSsoReadinessInput = {
  adminGroup?: string;
  organizationUnitId?: string;
  provider?: WorkerSsoProvider;
  staffEmailDomain?: string;
};
type WorkerIdpDirectoryAdapter =
  | "generic_scim"
  | "google_workspace"
  | "microsoft_entra"
  | "okta_scim";
type WorkerHardenIdpDirectoryReadinessInput = {
  adminGroup?: string;
  adapter?: WorkerIdpDirectoryAdapter;
  organizationUnitId?: string;
  providerName?: string;
  staffEmailDomain?: string;
};
type WorkerIdpDirectoryUserRow = {
  claims?: Record<string, WorkerSsoClaimValue>;
  email: string;
  externalId?: string;
  groups: string[];
  name?: string;
  organizationUnitId?: string;
  status: "active" | "suspended" | "deleted";
};
type WorkerRunIdpDirectorySyncInput = {
  adapter?: WorkerIdpDirectoryAdapter;
  deprovisionMissingUsers?: boolean;
  jobId?: string;
  mode: IdpDirectorySyncMode;
  providerName: string;
  trigger?: "manual" | "scheduled" | "webhook";
  users: WorkerIdpDirectoryUserRow[];
};
type WorkerRosterSyncFrequency = "manual" | "hourly" | "daily" | "weekly";
type WorkerUpsertIdpDirectorySyncJobInput = {
  adapter?: WorkerIdpDirectoryAdapter;
  deprovisionMissingUsers?: boolean;
  enabled: boolean;
  frequency: WorkerRosterSyncFrequency;
  id?: string;
  mode: IdpDirectorySyncMode;
  nextRunAt?: string;
  providerName: string;
  sampleUsers: WorkerIdpDirectoryUserRow[];
  webhookEnabled?: boolean;
  webhookSecret?: string;
};
type WorkerRunIdpDirectorySyncJobInput = {
  jobId: string;
  trigger?: "manual" | "scheduled";
};
type WorkerRunIdpDirectoryWebhookInput = {
  deprovisionMissingUsers?: boolean;
  jobId: string;
  signature: string;
  timestamp: string;
  users: WorkerIdpDirectoryUserRow[];
};
type WorkerRetryIdpDirectoryEventInput = {
  eventId: string;
};
type WorkerSsoClaimsEvaluation = {
  allowed: boolean;
  assignedRoles: EnterpriseRole[];
  blockReason?: string;
  email: string;
  matchedMappingIds: string[];
  normalizedClaims: Record<string, never>;
  organizationUnitId?: string;
  organizationUnitName?: string;
  tenantId: string;
};
type WorkerTenantStatus = "implementation" | "active" | "suspended";
type WorkerTenantPlan = "pilot" | "school" | "district" | "enterprise";
type WorkerBillingStatus = "trialing" | "active" | "past_due" | "paused";
type WorkerPlanLimitMetric =
  | "teacher_seats"
  | "students"
  | "organization_teacher_seats"
  | "organization_students";
type WorkerPlanLimitEventStatus = "warning" | "blocked" | "resolved";
type DataSubjectRequestType = "access" | "export" | "correction" | "deletion";
type DataSubjectRequestStatus = "open" | "in_review" | "fulfilled" | "rejected";
type DataExportScope = "tenant" | "resources" | "students" | "audit";
type DataExportFormat = "json" | "csv";
type DataRetentionMode = "dry_run" | "apply";
type EnterpriseReportType =
  | "usage_summary"
  | "audit_activity"
  | "capacity_planning"
  | "launch_operations"
  | "access_review_evidence"
  | "launch_evidence"
  | "renewal_evidence"
  | "trust_evidence"
  | "procurement_readiness"
  | "enterprise_evidence_bundle";
type EnterpriseReportFormat = "json" | "csv";
type PolicyAction =
  | "resource.generate"
  | "resource.share"
  | "assignment.create"
  | "assignment.deliver"
  | "template.publish"
  | "student.access"
  | "source.import";
type PolicyRuleStatus = "enabled" | "disabled";
type PolicyViolationStatus = "open" | "acknowledged" | "resolved";
type PolicySeverity = "info" | "warning" | "critical";
type PolicyRuleApprovalStatus = "draft" | "pending_approval" | "approved" | "rejected";
type ReportExportStatus = "queued" | "completed" | "failed";
type RetentionRunStatus = "scheduled" | "running" | "completed" | "failed";

type EnterpriseTenantProcurementProfile = {
  allowedEmailDomains: string[];
  dataRetentionDays: number;
  legalHoldEnabled: boolean;
  name: string;
  ssoEnforcedForStaff: boolean;
  ssoEnforcedForStudents: boolean;
  ssoProvider: string;
  ssoStatus: EnterpriseTenantSsoStatus;
};
type EnterpriseSsoReadinessStatus = "ready" | "needs_attention" | "blocked";
type EnterpriseSsoReadinessSummary = {
  activeStaffSessions: number;
  adminMappings: number;
  blockedSessionAttempts: number;
  enabledMappings: number;
  enforcedForStaff: boolean;
  enforcedForStudents: boolean;
  evidence: string[];
  generatedAt: string;
  latestEvaluationAt?: string;
  latestSsoSessionAt?: string;
  provider: string;
  providerStatus: EnterpriseTenantSsoStatus;
  recommendedActions: string[];
  staffMappings: number;
  status: EnterpriseSsoReadinessStatus;
  tenantId: string;
};
type IdpDirectorySyncRunStatus = "completed" | "blocked" | "failed";
type IdpDirectoryEventStatus =
  | "queued"
  | "processing"
  | "completed"
  | "retrying"
  | "dead_letter";
type IdpDirectorySyncMode = "dry_run" | "apply";
type EnterpriseIdpDirectoryReadinessStatus = "ready" | "needs_attention" | "blocked";
type EnterpriseIdpDirectoryReadinessSummary = {
  blockedRuns: number;
  completedRuns: number;
  deadLetterEvents: number;
  enabledJobs: number;
  evidence: string[];
  generatedAt: string;
  jobsTotal: number;
  latestRunAt?: string;
  latestRunStatus?: IdpDirectorySyncRunStatus;
  queuedEvents: number;
  recommendedActions: string[];
  retryingEvents: number;
  status: EnterpriseIdpDirectoryReadinessStatus;
  syncRunsTotal: number;
  tenantId: string;
  webhookConfigured: boolean;
};

type ProcurementOperationalCounts = {
  activeSessions: number;
  activeTeachers: number;
  activeStudents: number;
  completedAccessReviews: number;
  completedPolicyWorkOrders: number;
  dataExports: number;
  deprovisionedTeachers: number;
  directoryEventsDeadLetter: number;
  directoryEventsQueued: number;
  directoryEventsRetrying: number;
  directorySyncJobs: number;
  directorySyncRuns: number;
  enabledClaimMappings: number;
  latestDirectorySyncAt?: string;
  latestDirectorySyncStatus?: string;
  latestReportExportAt?: string;
  latestRetentionRunAt?: string;
  latestRetentionRunStatus?: RetentionRunStatus;
  openDataSubjectRequests: number;
  openImportIssues: number;
  openPolicyViolations: number;
  criticalOpenPolicyViolations: number;
  policyWorkOrdersActive: number;
  reportExports: number;
  retentionRuns: number;
  revokedSessions: number;
  rosterSyncRuns: number;
  totalAiSafetyEvaluations: number;
  totalCompliancePolicies: number;
};

type ProcurementEvidenceItem = {
  action?: string;
  evidence: string[];
  id: string;
  label: string;
  ownerRole: EnterpriseRole;
  status: EnterpriseProcurementReadinessStatus;
};

type EnterpriseTrustEvidenceControl = {
  action?: string;
  category: TrustEvidenceControlCategory;
  evidence: string[];
  id: string;
  label: string;
  ownerRole: EnterpriseRole;
  status: EnterpriseTrustControlStatus;
};

type EnterpriseTrustEvidenceSection = {
  evidence: string[];
  heading: string;
  risks?: string[];
  status: EnterpriseProcurementReadinessStatus;
  summary: string;
};

type LaunchReadinessCheck = {
  blocking: boolean;
  category: LaunchReadinessCheckCategory;
  evidence?: string;
  id: string;
  message: string;
  status: LaunchReadinessCheckStatus;
  title: string;
};

type LaunchReadinessReport = {
  blockers: number;
  checks: LaunchReadinessCheck[];
  completedRequiredSteps: number;
  generatedAt: string;
  ready: boolean;
  requiredSteps: number;
  warnings: number;
};

type EnterpriseTrustEvidencePacket = {
  accessibilitySummary: {
    artifactsTotal: number;
    blocked: number;
    latestReviewAt?: string;
    needsReview: number;
    ready: number;
    status: AccessibilityReadinessStatus;
  };
  auditIntegrity: AuditIntegrityReport;
  controls: EnterpriseTrustEvidenceControl[];
  dataGovernanceSummary: {
    dataExports: number;
    legalHoldEnabled: boolean;
    latestRetentionRunAt?: string;
    openDataSubjectRequests: number;
    retentionDays: number;
    retentionRuns: number;
  };
  executiveSummary: string[];
  generatedAt: string;
  identitySummary: {
    directoryEventsDeadLetter: number;
    directoryEventsQueued: number;
    directoryEventsRetrying: number;
    directorySyncJobs: number;
    directorySyncRuns: number;
    enabledClaimMappings: number;
    enforcedForStaff: boolean;
    latestDirectorySyncAt?: string;
    latestDirectorySyncStatus?: string;
    ssoProvider: string;
    ssoStatus: EnterpriseTenantSsoStatus;
    webhookConfigured: boolean;
  };
  launchReadiness: LaunchReadinessReport;
  operationsSummary: {
    activeIncidents: number;
    averageServiceUptimePercent: number;
    breachedIncidentSlas: number;
    continuityStatus: ContinuityStatus;
    degradedServices: number;
    downServices: number;
    failedBackups: number;
    latestBackupAt?: string;
    latestIncidentAt?: string;
    latestRestoreDrillAt?: string;
    latestSupportCaseAt?: string;
    launchWorkOrdersBreached: number;
    launchWorkOrdersOpen: number;
    legalDocumentsExpired: number;
    legalDocumentsPending: number;
    legalPrivacyStatus: LegalPrivacyStatus;
    postmortemRequired: number;
    serviceHealthStatus: ServiceHealthStatus;
    sev1Incidents: number;
    sev2Incidents: number;
    supportCasesActive: number;
    supportCasesBreached: number;
    supportCasesDueSoon: number;
    supportSlaStatus: SupportSlaReadinessStatus;
  };
  policySummary: {
    activeWorkOrders: number;
    completedWorkOrders: number;
    criticalOpenViolations: number;
    enabledPolicies: number;
    openViolations: number;
  };
  recommendedActions: string[];
  rosterSummary: {
    activeStudents: number;
    activeTeachers: number;
    deprovisionedTeachers: number;
    openImportIssues: number;
    rosterSyncRuns: number;
  };
  score: number;
  sections: EnterpriseTrustEvidenceSection[];
  status: EnterpriseProcurementReadinessStatus;
  tenantId: string;
  tenantName: string;
};

type AnalyticsResourceMixItem = {
  count: number;
  resourceType: string;
};

type UsageAnalytics = {
  activeStudents: number;
  activeTeachers: number;
  approvalQueueCount: number;
  averageGenerationSeconds: number;
  byResourceType: AnalyticsResourceMixItem[];
  pdfExportsThisMonth: number;
  resourcesGeneratedThisMonth: number;
};

type GeneratedResourceRow = QueryResultRow & {
  content: unknown;
  created_at: Date | string | null;
  external_key: string | null;
  governance: unknown;
  grade_level: string | null;
  id: string | null;
  input: unknown;
  resource_type: string | null;
  subject: string | null;
  tenant_external_key: string | null;
  title: string | null;
  updated_at: Date | string | null;
};

type WorkerTemplateLibraryItem = {
  approved: boolean;
  approvedVersion?: number;
  approvedVersionId?: string;
  changeSummary?: string;
  createdAt?: string;
  createdById?: string;
  createdByName?: string;
  currentVersionApprovalId?: string;
  currentVersionApprovalStatus?: string;
  currentVersionId?: string;
  gradeBand: string;
  governanceNote?: string;
  governanceStatus: TemplateGovernanceStatus;
  id: string;
  lastAssignedAt?: string;
  lastAssignedByName?: string;
  lastAssignedClassroomId?: string;
  lastUsedAt?: string;
  lastUsedByName?: string;
  lifecycleStatus: TemplateLifecycleStatus;
  organizationUnitId?: string;
  organizationUnitName?: string;
  provenanceSummary?: string;
  resource?: GeneratedResource;
  resourceType: string;
  reviewDueAt?: string;
  rollbackOfVersionId?: string;
  rubric?: Record<string, unknown>;
  sourceApprovalId?: string;
  sourceApprovalStatus?: string;
  sourceResourceId?: string;
  sourceResourceTitle?: string;
  standardIds?: string[];
  subject: string;
  tags: string[];
  tenantId?: string;
  title: string;
  usageCount: number;
  version: number;
  versionCreatedAt?: string;
  versionCreatedById?: string;
  versionCreatedByName?: string;
  versionHistory?: WorkerTemplateVersionSnapshot[];
  visibility: TemplateVisibility;
};

type WorkerTemplateVersionSnapshot = {
  approvalId?: string;
  approvalStatus?: string;
  approved: boolean;
  changeSummary: string;
  createdAt: string;
  createdById?: string;
  createdByName?: string;
  governanceNote?: string;
  governanceStatus: TemplateGovernanceStatus;
  gradeBand: string;
  id: string;
  lifecycleStatus: TemplateLifecycleStatus;
  organizationUnitId?: string;
  organizationUnitName?: string;
  provenanceSummary?: string;
  resource?: GeneratedResource;
  resourceType: string;
  reviewDueAt?: string;
  rollbackOfVersionId?: string;
  rubric?: Record<string, unknown>;
  sourceApprovalId?: string;
  sourceApprovalStatus?: string;
  sourceResourceId?: string;
  sourceResourceTitle?: string;
  standardIds?: string[];
  subject: string;
  tags: string[];
  templateId: string;
  tenantId?: string;
  title: string;
  version: number;
  visibility: TemplateVisibility;
};

type WorkerTemplateAssignmentLineageItem = {
  assignmentId: string;
  classroomId: string;
  classroomName?: string;
  createdAt?: string;
  deliveryStatus: AssignmentDeliveryStatus;
  dueAt: string;
  lmsSyncStatus?: AssignmentLmsSyncStatus;
  sourceTemplateVersion?: number;
  sourceTemplateVersionId?: string;
  status: AssignmentStatus;
  studentVisible: boolean;
  teacherName?: string;
  title: string;
};

type WorkerTemplateLineageReport = {
  assignments: WorkerTemplateAssignmentLineageItem[];
  generatedAt: string;
  latestAssignmentAt?: string;
  rollbackAvailable: boolean;
  template: WorkerTemplateLibraryItem;
  tenantId: string;
  totalAssignments: number;
  versions: WorkerTemplateVersionSnapshot[];
};

type WorkerStudentAssignment = Record<string, unknown> & {
  classroomId: string;
  deliveryReadiness: Record<string, unknown>;
  deliveryStatus: AssignmentDeliveryStatus;
  dueAt: string;
  id: string;
  resource?: GeneratedResource;
  resourceType: string;
  status: AssignmentStatus;
  studentCompletionRate: number;
  studentVisible: boolean;
  tenantId: string;
  title: string;
};

type WorkerProgressClassroom = {
  classroomId: string;
  classroomName: string;
  gradeLevel: string;
  studentCount: number;
  subjectFocus: string[];
  teacherId: string;
  teacherName: string;
};

type WorkerProgressStudent = {
  classroomId: string;
  gradeLevel: string;
  studentId: string;
  studentName: string;
};

type WorkerProgressAssignment = {
  classroomId: string;
  deliveryReadiness: Record<string, unknown> & { blockers?: unknown[] };
  deliveryStatus: AssignmentDeliveryStatus;
  dueAt: string;
  id: string;
  lmsSyncStatus?: AssignmentLmsSyncStatus;
  resource?: GeneratedResource;
  standardIds?: string[];
  status: AssignmentStatus;
  studentCompletionRate: number;
  studentVisible: boolean;
};

type WorkerProgressSubmission = {
  assignmentId: string;
  classroomId: string;
  maxScore: number;
  returnedAt?: string;
  reviewedAt?: string;
  rubricScores?: WorkerProgressRubricScore[];
  score?: number;
  status: StudentSubmissionStatus;
  studentId: string;
  submittedAt?: string;
};

type WorkerProgressRubricScore = {
  maxScore: number;
  score: number;
  standardIds: string[];
};

type WorkerCurriculumStandard = {
  code: string;
  description: string;
  gradeBand: string;
  id: string;
  strand?: string;
  subject: string;
  tenantId?: string;
};
type WorkerCurriculumStandardInput = {
  code: string;
  description: string;
  gradeBand: string;
  strand?: string;
  subject: string;
};
type WorkerRolePermissionsInput = {
  permissions: EnterprisePermission[];
};
type WorkerUserRolesInput = {
  roles: EnterpriseRole[];
};
type WorkerDeprovisionUserInput = {
  reason: string;
  userType: "teacher" | "student";
};

type WorkerCurriculumCoverageReport = {
  assessedStandards: number;
  coverageRate: number;
  coveredStandards: number;
  gapStandards: WorkerCurriculumStandard[];
  generatedAt: string;
  masteryRate: number;
  needsEvidenceStandards: WorkerCurriculumStandard[];
  standards: number;
  subjectSummaries: {
    assessedStandards: number;
    coverageRate: number;
    coveredStandards: number;
    gapCount: number;
    masteryRate: number;
    standards: number;
    subject: string;
  }[];
  tenantId: string;
};

type WorkerProgressAnalytics = {
  averageCompletionRate: number;
  classroomsAtRisk: number;
  classroomSummaries: {
    activeAssignments: number;
    averageCompletionRate: number;
    classroomId: string;
    classroomName: string;
    deliveredAssignments: number;
    gradeLevel: string;
    interventionFlags: string[];
    masteryBand: MasteryBand;
    overdueAssignments: number;
    riskLevel: ProgressRiskLevel;
    studentCount: number;
    subjectFocus: string[];
    teacherId: string;
    teacherName: string;
  }[];
  deliveredAssignments: number;
  generatedAt: string;
  interventionFlags: string[];
  masteryBand: MasteryBand;
  overdueAssignments: number;
  riskLevel: ProgressRiskLevel;
  standardSummaries: {
    averageScore: number;
    code: string;
    description: string;
    gradeBand: string;
    masteryBand: MasteryBand;
    reviewedSubmissions: number;
    riskLevel: ProgressRiskLevel;
    standardId: string;
    subject: string;
  }[];
  studentSummaries: {
    assignmentCount: number;
    classroomId: string;
    classroomName: string;
    completionRate: number;
    gradeLevel: string;
    interventionFlags: string[];
    lastActivityAt?: string;
    masteryBand: MasteryBand;
    overdueAssignments: number;
    riskLevel: ProgressRiskLevel;
    studentId: string;
    studentName: string;
    visibleAssignments: number;
  }[];
  studentsAtRisk: number;
  subjectSummaries: {
    assignmentCount: number;
    averageCompletionRate: number;
    deliveredAssignments: number;
    masteryBand: MasteryBand;
    riskLevel: ProgressRiskLevel;
    subject: string;
  }[];
  tenantId: string;
  visibleAssignments: number;
};

type TemplateLineageTemplateRow = QueryResultRow & {
  created_at: Date | string | null;
  current_version: number | string | null;
  external_key: string | null;
  governance: unknown;
  id: string | null;
  lifecycle_status: string | null;
  name: string | null;
  owner_external_key: string | null;
  owner_name: string | null;
  owner_organization_unit_external_key: string | null;
  organization_unit_parent_external_key: string | null;
  template: unknown;
  updated_at: Date | string | null;
  visibility: string | null;
};

type TemplateLineageAssignmentRow = QueryResultRow & {
  classroom_external_key: string | null;
  classroom_name: string | null;
  created_at: Date | string | null;
  delivery_status: string | null;
  due_at: Date | string | null;
  external_key: string | null;
  resource_content: unknown;
  resource_created_at: Date | string | null;
  resource_external_key: string | null;
  resource_governance: unknown;
  resource_grade_level: string | null;
  resource_input: unknown;
  resource_subject: string | null;
  resource_title: string | null;
  resource_type: string | null;
  settings: unknown;
  status: string | null;
  teacher_name: string | null;
  title: string | null;
};

type TemplateLineageAuditRow = QueryResultRow & {
  assignment_id: string | null;
  created_at: Date | string | null;
  entity_id: string | null;
  metadata: unknown;
  template_version: number | string | null;
  template_version_id: string | null;
};

type StudentAssignmentsStudentRow = QueryResultRow & {
  classroom_external_key: string | null;
  classroom_name: string | null;
  organization_unit_external_key: string | null;
  status: string | null;
  student_external_key: string | null;
  student_name: string | null;
  teacher_external_key: string | null;
};

type StudentAssignmentRow = QueryResultRow & {
  created_at: Date | string | null;
  delivery_status: string | null;
  due_at: Date | string | null;
  external_key: string | null;
  organization_unit_external_key: string | null;
  resource_content: unknown;
  resource_created_at: Date | string | null;
  resource_external_key: string | null;
  resource_governance: unknown;
  resource_grade_level: string | null;
  resource_input: unknown;
  resource_subject: string | null;
  resource_title: string | null;
  resource_type: string | null;
  settings: unknown;
  status: string | null;
  title: string | null;
};

type ProgressClassroomRow = QueryResultRow & {
  classroom_external_key: string | null;
  grade_level: string | null;
  name: string | null;
  student_count: number | string | null;
  subject_focus: unknown;
  teacher_external_key: string | null;
  teacher_name: string | null;
};

type ProgressStudentRow = QueryResultRow & {
  classroom_external_key: string | null;
  classroom_grade_level: string | null;
  grade_level: string | null;
  student_external_key: string | null;
  student_name: string | null;
};

type ProgressAssignmentRow = StudentAssignmentRow & {
  classroom_external_key: string | null;
};

type ProgressSubmissionRow = QueryResultRow & {
  assignment_external_key: string | null;
  assignment_settings: unknown;
  feedback: unknown;
  response: unknown;
  reviewed_at: Date | string | null;
  reviewed_by_external_key: string | null;
  reviewed_by_name: string | null;
  status: string | null;
  student_external_key: string | null;
  student_name: string | null;
  submitted_at: Date | string | null;
};

type CurriculumStandardRow = OperationalRecordDigestRow & {
  external_key: string | null;
  payload: unknown;
};

type CurriculumCoverageAssignmentRow = QueryResultRow & {
  external_key: string | null;
  settings: unknown;
};

type CurriculumCoverageSubmissionRow = QueryResultRow & {
  assignment_external_key: string | null;
  feedback: unknown;
};

type AiModelConfigWriteInput = {
  capabilities?: Record<string, unknown>;
  costPolicy?: Record<string, unknown>;
  displayName: string;
  modality: EnterpriseAiJobModality;
  modelId: string;
  providerKey: EnterpriseAiProviderKey;
  safetyPolicy?: Record<string, unknown>;
  status?: EnterpriseAiModelConfigStatus;
};
type AiModelConfigPolicyRollbackInput = {
  capabilities?: Record<string, unknown>;
  costPolicy?: Record<string, unknown>;
  rollbackReason: string;
  rollbackTicket?: string;
  safetyPolicy?: Record<string, unknown>;
  status?: EnterpriseAiModelConfigStatus;
};

type WorkerAiJobGovernanceDecision = {
  budgetLimitCents: number;
  budgetPeriod: {
    end: string;
    start: string;
  };
  credentialId: string;
  estimatedCostCents: number;
  modelConfigId: string;
};

type EnterpriseMediaAssetLifecycleInput = {
  reason?: string;
};

type WorkerOrganizationPlanUsage = {
  organizationUnitId: string;
  organizationUnitName: string;
  teacherSeatsUsed: number;
  teacherSeatLimit: number;
  studentsUsed: number;
  studentLimit: number;
};

type WorkerPlanUsageSnapshot = {
  activeTeacherSeats: number;
  billingStatus: WorkerBillingStatus;
  invitedTeacherSeats: number;
  organizationUsage: WorkerOrganizationPlanUsage[];
  plan: WorkerTenantPlan;
  studentLimit: number;
  studentsUsed: number;
  teacherSeatLimit: number;
  teacherSeatsUsed: number;
  tenantId: string;
  updatedAt: string;
};

type WorkerPlanLimitEvent = {
  createdAt: string;
  currentValue: number;
  id: string;
  limitValue: number;
  message: string;
  metric: WorkerPlanLimitMetric;
  organizationUnitId?: string;
  organizationUnitName?: string;
  resolvedAt?: string;
  resolvedByName?: string;
  status: WorkerPlanLimitEventStatus;
  tenantId: string;
};

type WorkerPolicyViolation = {
  acknowledgedAt?: string;
  acknowledgedBy?: string;
  action: PolicyAction;
  actorId: string;
  actorName: string;
  createdAt: string;
  decisionId: string;
  entityId?: string;
  entityType: string;
  id: string;
  reasons: string[];
  resolutionNote?: string;
  resolvedAt?: string;
  resolvedBy?: string;
  severity: PolicySeverity;
  status: PolicyViolationStatus;
  tenantId: string;
};
type WorkerPolicyViolationStatusInput = {
  resolutionNote?: string;
  status: Exclude<PolicyViolationStatus, "open">;
};
type WorkerPolicyViolationWorkOrdersInput = {
  note?: string;
  violationIds?: string[];
};
type WorkerPolicyReadinessHardeningInput = {
  note?: string;
};

type WorkerLaunchReadinessHardeningInput = {
  activateBilling?: boolean;
  note?: string;
};

type WorkerLaunchApprovalHardeningInput = WorkerLaunchReadinessHardeningInput & {
  acknowledgeCriticalRisks?: boolean;
  acknowledgeWarnings?: boolean;
};

type WorkerAdoptionReadinessHardeningInput = WorkerLaunchApprovalHardeningInput & {
  completeTeacherEnablement?: boolean;
  lmsIntegrationId?: string;
  publishAssignments?: boolean;
  syncAssignmentsToLms?: boolean;
};

type WorkerRenewalReadinessHardeningInput = WorkerAdoptionReadinessHardeningInput & {
  completeOpenWorkOrders?: boolean;
  exportFormat?: EnterpriseReportFormat;
};

type WorkerLaunchApprovalWorkOrdersInput = {
  note?: string;
};

type WorkerLmsReadinessHardeningInput = {
  completeChecklist?: boolean;
  integrationId?: string;
  note?: string;
  retryFailedRuns?: boolean;
  syncDeliveredAssignments?: boolean;
};

type WorkerLmsReadinessHardeningResult = {
  completedChecklistItemIds: string[];
  integrationId: string;
  lmsSyncQueue: ReturnType<typeof buildLmsSyncQueueSummary>;
  procurementReadiness: Awaited<ReturnType<typeof readPolicyReadinessEvidencePacketsInTransaction>>["procurementReadiness"];
  retriedRunIds: string[];
  syncedAssignmentIds: string[];
  trustEvidence: Awaited<ReturnType<typeof readPolicyReadinessEvidencePacketsInTransaction>>["trustEvidence"];
};

type WorkerTenantLaunchActivationInput = {
  acknowledgeWarnings?: boolean;
};

type WorkerTenantLaunchSignOffInput = {
  acknowledgeCriticalRisks?: boolean;
  acknowledgeWarnings: boolean;
  note?: string;
};

type WorkerCompliancePolicyRuleVersion = {
  approvedAt?: string;
  approvedByName?: string;
  approvalStatus: PolicyRuleApprovalStatus;
  changeSummary?: string;
  createdAt: string;
  effect: PolicyRuleEffect;
  effectiveAt?: string;
  organizationUnitIds?: string[];
  severity: PolicySeverity;
  status: PolicyRuleStatus;
  version: number;
};

type WorkerCompliancePolicyRule = {
  action: PolicyAction;
  approvedAt?: string;
  approvedByName?: string;
  approvalStatus?: PolicyRuleApprovalStatus;
  changeSummary?: string;
  description: string;
  effect: PolicyRuleEffect;
  effectiveAt?: string;
  id: string;
  name: string;
  organizationUnitIds?: string[];
  previousVersion?: number;
  rollbackVersion?: number;
  severity: PolicySeverity;
  status: PolicyRuleStatus;
  tenantId?: string;
  updatedAt?: string;
  version?: number;
  versionHistory?: WorkerCompliancePolicyRuleVersion[];
};

type WorkerCompliancePolicyRuleInput = {
  approvalStatus?: PolicyRuleApprovalStatus;
  changeSummary?: string;
  effect: PolicyRuleEffect;
  effectiveAt?: string;
  id: string;
  organizationUnitIds?: string[];
  rollbackVersion?: number;
  severity: PolicySeverity;
  status: PolicyRuleStatus;
};

type WorkerPolicyRemediationEvidenceItem = {
  action: PolicyAction;
  actorName: string;
  createdAt: string;
  decisionId: string;
  entityId?: string;
  entityType: string;
  reasons: string[];
  resolutionNote?: string;
  resolvedAt?: string;
  resolvedBy?: string;
  severity: PolicySeverity;
  status: PolicyViolationStatus;
  violationId: string;
  workOrderCompletedAt?: string;
  workOrderDueAt?: string;
  workOrderId?: string;
  workOrderOwnerName?: string;
  workOrderPriority?: LaunchWorkOrderPriority;
  workOrderStatus?: LaunchWorkOrderStatus;
  workOrderTitle?: string;
};

type WorkerPolicyRemediationEvidence = {
  activeWorkOrders: number;
  completedWorkOrders: number;
  criticalOpenViolations: number;
  items: WorkerPolicyRemediationEvidenceItem[];
  latestResolutionAt?: string;
  openViolations: number;
  resolvedViolations: number;
  unresolvedWithoutWorkOrder: number;
};

type WorkerRiskSeverity = "info" | "warning" | "critical";
type WorkerRiskStatus = "open" | "watch" | "resolved";
type WorkerRiskCategory =
  | "ai_safety"
  | "policy"
  | "launch"
  | "security"
  | "incident_response"
  | "service_health"
  | "continuity"
  | "legal_privacy"
  | "support_sla"
  | "accessibility"
  | "billing"
  | "capacity"
  | "data_governance"
  | "customer_health";

type WorkerRiskItem = {
  category: WorkerRiskCategory;
  detectedAt: string;
  entityId?: string;
  entityType?: string;
  evidence?: string;
  id: string;
  message: string;
  ownerRole?: EnterpriseRole;
  recommendedAction: string;
  severity: WorkerRiskSeverity;
  status: WorkerRiskStatus;
  title: string;
};

type WorkerRiskRegister = {
  critical: number;
  generatedAt: string;
  info: number;
  items: WorkerRiskItem[];
  open: number;
  resolved: number;
  tenantId: string;
  topRisks: WorkerRiskItem[];
  total: number;
  warning: number;
  watch: number;
};

type WorkerCreateRiskRemediationPlanInput = {
  includeWatchItems?: boolean;
  notifyOwners?: boolean;
  note?: string;
  riskIds?: string[];
};

type RiskRegisterTenantProfile = EnterpriseTenantProcurementProfile & {
  billingEmail?: string;
  billingStatus: WorkerBillingStatus;
  renewalAt?: string;
  tenantHealth?: {
    generatedAt?: string;
    recommendedActions: string[];
    score: number;
    status: "healthy" | "watch" | "at_risk" | "critical";
  };
};

type LaunchEvidenceTenantProfile = RiskRegisterTenantProfile & {
  status: WorkerTenantStatus;
};

type WorkerImplementationChecklistSummary = {
  blocked: number;
  completed: number;
  nextMilestone?: string;
  percentComplete: number;
  requiredRemaining: number;
  total: number;
};

type WorkerLaunchEvidenceStatus =
  | "blocked"
  | "warning_ack_required"
  | "ready_for_signoff"
  | "signed_off";

type WorkerLaunchApprovalGateRequirement = {
  evidence?: string;
  id: string;
  label: string;
  message: string;
  ownerRole: EnterpriseRole;
  status: "met" | "required" | "blocked";
};

type WorkerLaunchApprovalGate = {
  criticalRisks: number;
  launchBlockers: number;
  recommendedActions: string[];
  remediationActions: number;
  requiredApproverRoles: EnterpriseRole[];
  requirements: WorkerLaunchApprovalGateRequirement[];
  status: "clear" | "approval_required" | "blocked";
  warnings: number;
};

type WorkerLaunchEvidencePacket = {
  activationStatus: WorkerTenantStatus;
  aiSafetySummary: {
    blocked: number;
    highRisk: number;
    needsReview: number;
    total: number;
  };
  approvalGate: WorkerLaunchApprovalGate;
  auditIntegrity: AuditIntegrityReport;
  auditTrail: ReturnType<typeof auditEntryFromRow>[];
  customerSuccessHandoff: {
    lifecycleStage: string;
    openMilestones: number;
    blockedMilestones: number;
    ownerName: string;
    recommendedActions: string[];
  };
  evidenceItems: {
    evidence?: string;
    id: string;
    label: string;
    message: string;
    status: LaunchReadinessCheckStatus | "complete" | "open";
  }[];
  exportSummary: {
    latestExportAt?: string;
    reportExports: number;
  };
  generatedAt: string;
  implementationSummary: WorkerImplementationChecklistSummary;
  launchReadiness: LaunchReadinessReport;
  launchStatus: WorkerLaunchEvidenceStatus;
  ownerSignOff: {
    criticalRisksAcknowledged: boolean;
    note?: string;
    required: boolean;
    signedOffAt?: string;
    signedOffById?: string;
    signedOffByName?: string;
    status: "not_ready" | "ready" | "signed_off";
    warningsAcknowledged: boolean;
  };
  policyRemediationEvidence: WorkerPolicyRemediationEvidence;
  recommendedActions: string[];
  reviewQueueSummary: {
    open: number;
    overdue: number;
    urgent: number;
  };
  tenantId: string;
  tenantName: string;
};

type WorkerDistrictLaunchUnitStatus = "implementation" | "active" | "paused" | "archived";
type WorkerDistrictLaunchUnitAction =
  | "activate_unit"
  | "pause_unit"
  | "create_capacity_plan"
  | "open_review_triage";
type WorkerDistrictLaunchUnitActionInput = {
  action: WorkerDistrictLaunchUnitAction;
  note?: string;
  organizationUnitId: string;
};
type WorkerDistrictLaunchUnit = {
  id: string;
  name: string;
  parentId?: string;
  status: WorkerDistrictLaunchUnitStatus;
  studentLimit: number;
  teacherSeatLimit: number;
  type: OrganizationUnitType;
};

type WorkerDistrictLaunchConsole = {
  activeSchools: number;
  aiSafetyBlocked: number;
  aiSafetyNeedsReview: number;
  blockedUnits: number;
  capacityWarnings: number;
  generatedAt: string;
  launchBlockers: number;
  launchedUnits: number;
  needsAttentionUnits: number;
  openReviewTasks: number;
  overdueReviewTasks: number;
  overallStatus: "blocked" | "needs_attention" | "ready" | "launched";
  readyUnits: number;
  recommendedActions: string[];
  schoolUnits: number;
  tenantId: string;
  tenantName: string;
  topRisks: string[];
  totalUnits: number;
  unitSummaries: {
    activeAssignments: number;
    aiSafetyNeedsReview: number;
    averageCompletionRate: number;
    blockers: string[];
    classrooms: number;
    deliveredAssignments: number;
    launchStatus: "blocked" | "needs_attention" | "ready" | "launched";
    openReviewTasks: number;
    organizationStatus: WorkerDistrictLaunchUnitStatus;
    organizationUnitId: string;
    organizationUnitName: string;
    overdueReviewTasks: number;
    recommendedActions: string[];
    studentLimit: number;
    studentsUsed: number;
    teacherSeatLimit: number;
    teacherSeatsUsed: number;
    type: OrganizationUnitType;
    warnings: string[];
  }[];
};

type WorkerReportBreakdownItem = {
  count: number;
  label: string;
};

type WorkerUsageReport = {
  actionActivity: WorkerReportBreakdownItem[];
  capacity: WorkerPlanUsageSnapshot;
  generatedAt: string;
  periodEnd: string;
  periodStart: string;
  recentAudit: ReturnType<typeof auditEntryFromRow>[];
  recentLimitEvents: WorkerPlanLimitEvent[];
  recentPolicyViolations: WorkerPolicyViolation[];
  resourceMix: AnalyticsResourceMixItem[];
  roleActivity: WorkerReportBreakdownItem[];
  summary: {
    activeStudents: number;
    activeTeachers: number;
    approvalQueueCount: number;
    auditEvents: number;
    averageGenerationSeconds: number;
    blockedPlanEvents: number;
    openPolicyViolations: number;
    pdfExports: number;
    resourcesGenerated: number;
  };
  tenantId: string;
};

type WorkerCustomerSuccessMilestoneStatus =
  | "not_started"
  | "in_progress"
  | "completed"
  | "blocked";

type WorkerCustomerSuccessLifecycleStage =
  | "implementation"
  | "launch"
  | "adoption"
  | "renewal";

type WorkerCustomerSuccessMilestone = {
  completedAt?: string;
  dueAt?: string;
  id: string;
  note?: string;
  ownerRole: EnterpriseRole;
  status: WorkerCustomerSuccessMilestoneStatus;
  title: string;
  updatedAt?: string;
};

type WorkerCustomerSuccessPlan = {
  goals: string[];
  lifecycleStage: WorkerCustomerSuccessLifecycleStage;
  milestones: WorkerCustomerSuccessMilestone[];
  ownerName: string;
  tenantId: string;
  updatedAt: string;
};

type WorkerCustomerSuccessMilestoneInput = {
  id: string;
  note?: string;
  status: WorkerCustomerSuccessMilestoneStatus;
};

type WorkerRiskRemediationPlan = {
  actions: {
    category: WorkerRiskCategory;
    entityId?: string;
    entityType?: string;
    notificationId?: string;
    ownerRole?: EnterpriseRole;
    recommendedAction: string;
    riskId: string;
    severity: WorkerRiskSeverity;
    status: WorkerRiskStatus;
    title: string;
  }[];
  createdById: string;
  createdByName: string;
  critical: number;
  generatedAt: string;
  info: number;
  note?: string;
  notificationsCreated: number;
  recommendedSequence: string[];
  selectedRiskCount: number;
  tenantId: string;
  warning: number;
};

type WorkerTenantHealthSignal = {
  evidence?: string;
  id: string;
  label: string;
  message: string;
  scoreImpact?: number;
  status: "positive" | "watch" | "risk";
};

type WorkerTenantHealthScore = {
  daysToRenewal: number;
  generatedAt: string;
  recommendedActions: string[];
  renewalAt: string;
  reviewedAt?: string;
  reviewedByName?: string;
  score: number;
  signals: WorkerTenantHealthSignal[];
  status: "healthy" | "watch" | "at_risk" | "critical";
  tenantId?: string;
};

type WorkerRenewalEvidencePacket = {
  auditIntegrity: AuditIntegrityReport;
  capacity: WorkerPlanUsageSnapshot;
  customerSuccessPlan: WorkerCustomerSuccessPlan;
  daysToRenewal: number;
  executiveSummary: string[];
  generatedAt: string;
  launchReadiness: LaunchReadinessReport;
  periodEnd: string;
  periodStart: string;
  policyRemediationEvidence: WorkerPolicyRemediationEvidence;
  proofPoints: string[];
  readinessScore: number;
  readinessStatus: "ready" | "needs_attention" | "blocked";
  renewalAt: string;
  requiredActions: string[];
  riskRegister: WorkerRiskRegister;
  riskRemediationPlan?: WorkerRiskRemediationPlan;
  risks: {
    evidence?: string;
    id: string;
    label: string;
    message: string;
    severity: WorkerRiskSeverity;
  }[];
  sections: {
    heading: string;
    items: string[];
  }[];
  tenantHealth: WorkerTenantHealthScore;
  tenantId: string;
  usageSummary: WorkerUsageReport["summary"];
};

type AiSafetyFlag = {
  code: string;
  message: string;
  severity: AiSafetyFlagSeverity;
};
type EnterpriseAiEvaluationRegressionStatus = "passed" | "warning" | "failed";
type EnterpriseAiEvaluationRegressionCase = {
  actualValue: number | string;
  category: "coverage" | "metadata" | "policy" | "provider" | "review" | "risk";
  evidence: string;
  expectedValue: number | string;
  id: string;
  recommendedAction?: string;
  status: EnterpriseAiEvaluationRegressionStatus;
  title: string;
};
type EnterpriseAiEvaluationRegressionReport = {
  cases: EnterpriseAiEvaluationRegressionCase[];
  failed: number;
  generatedAt: string;
  passed: number;
  recommendations: string[];
  status: EnterpriseAiEvaluationRegressionStatus;
  tenantId: string;
  total: number;
  warnings: number;
};

type AiSafetyEvaluation = {
  checkedAt: string;
  flags: AiSafetyFlag[];
  generatedById?: string;
  generatedByName?: string;
  gradeLevel: string;
  id: string;
  inputFingerprint: string;
  modelProvider: AiSafetyModelProvider;
  promptPolicyVersion: string;
  resourceId: string;
  resourceTitle: string;
  resourceType: string;
  riskLevel: AiSafetyRiskLevel;
  sourceTopic: string;
  status: AiSafetyEvaluationStatus;
  subject: string;
  teacherReviewRequired: boolean;
  tenantId: string;
};

type AiSafetyEvaluationSummary = {
  blocked: number;
  cleared: number;
  evaluations: AiSafetyEvaluation[];
  generatedAt: string;
  highRisk: number;
  needsReview: number;
  tenantId: string;
  total: number;
};

type WorkerAiSafetyHardeningInput = {
  reviewNote?: string;
};

type LmsSyncRunRow = QueryResultRow & {
  external_key: string;
  payload: unknown;
  status: string | null;
  title: string | null;
  updated_at: Date | string | null;
};

type EnterpriseIncidentRow = QueryResultRow & {
  external_key: string;
  payload: unknown;
  payload_integrity_version: string | null;
  payload_sha256: string | null;
  record_type: string | null;
  status: string | null;
  title: string | null;
  updated_at: Date | string | null;
};

type ReviewTaskRow = QueryResultRow & {
  external_key: string;
  payload: unknown;
  status: string | null;
  title: string | null;
  updated_at: Date | string | null;
};

type LaunchWorkOrderRow = QueryResultRow & {
  external_key: string;
  organization_unit_external_key: string | null;
  organization_unit_name: string | null;
  payload: unknown;
  status: string | null;
  title: string | null;
  updated_at: Date | string | null;
};

type WorkerOrganizationUnitRow = QueryResultRow & {
  external_key: string | null;
  name: string | null;
  parent_external_key: string | null;
  status: string | null;
  type: string | null;
};

type LaunchOperationsPolicyRow = QueryResultRow & {
  settings: unknown;
};

type AiSafetyEvaluationRow = QueryResultRow & {
  completed_at: Date | string | null;
  created_at: Date | string | null;
  external_key: string | null;
  id: string | null;
  input: unknown;
  output: unknown;
  prompt_hash: string | null;
  provider_key: string | null;
  requester_external_key: string | null;
  requester_name: string | null;
  requested_by_user_id: string | null;
};

type AiOutboxEventsFilter = {
  limit?: number;
  status?: EnterpriseOutboxEventStatus;
};

type AiOutboxClaimInput = {
  limit: number;
  staleProcessingSeconds: number;
};

type AiOutboxDispatchResultInput = {
  errorMessage?: string;
  outcome: AiOutboxDispatchResultOutcome;
  retryAfterSeconds: number;
};

type LmsSyncRun = {
  assignmentId: string;
  assignmentTitle: string;
  attempt: number;
  classroomId?: string;
  classroomName?: string;
  completedAt?: string;
  errorMessage?: string;
  externalUrl?: string;
  id: string;
  integrationId: string;
  integrationName: string;
  maxAttempts: number;
  nextRetryAt?: string;
  queuedAt: string;
  startedAt?: string;
  status: LmsSyncRunStatus;
  tenantId: string;
  triggeredById?: string;
  triggeredByName?: string;
};

type EnterpriseIncidentRunbookStep = {
  completedAt?: string;
  dueAt: string;
  evidence?: string;
  id: string;
  ownerRole: string;
  status: EnterpriseIncidentRunbookStepStatus;
  title: string;
};

type EnterpriseIncidentTimelineEvent = {
  actorId: string;
  actorName: string;
  createdAt: string;
  id: string;
  message: string;
  type: EnterpriseIncidentTimelineEventType;
};

type EnterpriseIncident = {
  acknowledgedAt?: string;
  category: EnterpriseIncidentCategory;
  createdAt: string;
  description: string;
  dueAt: string;
  id: string;
  impact: string;
  mitigatedAt?: string;
  notificationId?: string;
  ownerName?: string;
  ownerRole: string;
  ownerUserId?: string;
  resolvedAt?: string;
  runbookSteps: EnterpriseIncidentRunbookStep[];
  severity: EnterpriseIncidentSeverity;
  slaBreachedAt?: string;
  slaStatus?: EnterpriseIncidentSlaStatus;
  sourceEntityId?: string;
  sourceEntityType?: string;
  status: EnterpriseIncidentStatus;
  tenantId: string;
  timeline: EnterpriseIncidentTimelineEvent[];
  title: string;
  updatedAt?: string;
  workOrderId?: string;
};

type WorkerEnterpriseIncidentUpdateInput = {
  evidence?: string;
  note?: string;
  ownerName?: string;
  ownerUserId?: string;
  runbookStepId?: string;
  runbookStepStatus?: EnterpriseIncidentRunbookStepStatus;
  severity?: EnterpriseIncidentSeverity;
  status?: EnterpriseIncidentStatus;
};

type WorkerEnterpriseIncidentCreateInput = {
  category: EnterpriseIncidentCategory;
  createWorkOrder?: boolean;
  description: string;
  impact?: string;
  note?: string;
  ownerRole?: EnterpriseRole;
  ownerUserId?: string;
  severity: EnterpriseIncidentSeverity;
  sourceEntityId?: string;
  sourceEntityType?: string;
  title: string;
};

type WorkerEnterpriseIncidentTargetOwner = {
  id: string;
  name: string;
  status: string;
};

type WorkerOrganizationUnit = {
  id: string;
  name: string;
  parentId?: string;
  status: OrganizationUnitStatus;
  type: OrganizationUnitType;
};

type LaunchWorkOrderAssignmentEvent = {
  actorId: string;
  actorName: string;
  createdAt: string;
  id: string;
  nextOwnerName: string;
  nextOwnerUserId: string;
  note?: string;
  previousOwnerName?: string;
  previousOwnerUserId?: string;
};

type LaunchWorkOrderEscalationEvent = {
  actorId: string;
  actorName: string;
  createdAt: string;
  id: string;
  level: number;
  notificationId?: string;
  reason: string;
};

type LaunchWorkOrderSlaEvent = {
  actorId: string;
  actorName: string;
  createdAt: string;
  id: string;
  message: string;
  nextDueAt?: string;
  notificationId?: string;
  previousDueAt?: string;
  type: LaunchWorkOrderSlaEventType;
};

type LaunchWorkOrder = {
  assignmentHistory?: LaunchWorkOrderAssignmentEvent[];
  category: LaunchWorkOrderCategory;
  completedAt?: string;
  createdAt: string;
  description: string;
  dueAt: string;
  escalationHistory?: LaunchWorkOrderEscalationEvent[];
  escalationLevel?: number;
  id: string;
  organizationUnitId: string;
  organizationUnitName: string;
  ownerName?: string;
  ownerUserId?: string;
  priority: LaunchWorkOrderPriority;
  slaBreachedAt?: string;
  slaEvents?: LaunchWorkOrderSlaEvent[];
  slaStatus?: LaunchWorkOrderSlaStatus;
  sourceAction?: string;
  sourceApprovalRequirementId?: string;
  sourceNotificationId?: string;
  sourcePolicyViolationId?: string;
  status: LaunchWorkOrderStatus;
  tenantId: string;
  title: string;
  updatedAt?: string;
};

type WorkerLaunchWorkOrderUpdateInput = {
  dueAt?: string;
  note?: string;
  ownerName?: string;
  ownerUserId?: string;
  priority?: LaunchWorkOrderPriority;
  status?: LaunchWorkOrderStatus;
};

type WorkerLaunchWorkOrderSlaReviewInput = {
  dueSoonHours?: number;
  escalateOverdueHours?: number;
  note?: string;
};

type LaunchSlaMonitorTrigger = "manual" | "scheduled";
type WorkerLaunchSlaMonitorInput = {
  note?: string;
  trigger?: LaunchSlaMonitorTrigger;
};

type WorkerLaunchWorkOrderTargetOwner = {
  id: string;
  name: string;
  organizationUnitId?: string;
  status: string;
};

type LaunchOperationsPolicy = {
  autoReviewEnabled: boolean;
  dueSoonHours: number;
  escalateOverdueHours: number;
  notifyOnDueSoon: boolean;
  notifyOnOverdue: boolean;
  updatedAt?: string;
};

type WorkerLaunchOperationsPolicyInput = {
  autoReviewEnabled: boolean;
  dueSoonHours: number;
  escalateOverdueHours: number;
  notifyOnDueSoon: boolean;
  notifyOnOverdue: boolean;
};

type SchoolBranding = {
  accentColor?: string;
  displayName: string;
  footerNote: string;
  logoUrl?: string;
  primaryColor: string;
  secondaryColor?: string;
};

type WorkerEnterprisePaperSize = "letter" | "a4";
type WorkerEnterprisePdfTheme = "clean" | "kid_friendly" | "low_ink";

type WorkerTenantExportPolicy = {
  allowTeacherPdfThemeOverride: boolean;
  defaultPaperSize: WorkerEnterprisePaperSize;
  defaultPdfTheme: WorkerEnterprisePdfTheme;
  forceSchoolBranding: boolean;
  includeFooterNote: boolean;
  includeTeacherReviewNote: boolean;
  updatedAt?: string;
  watermarkLabel?: string;
};

type WorkerTenantExportPolicyInput = {
  allowTeacherPdfThemeOverride: boolean;
  defaultPaperSize: WorkerEnterprisePaperSize;
  defaultPdfTheme: WorkerEnterprisePdfTheme;
  forceSchoolBranding: boolean;
  includeFooterNote: boolean;
  includeTeacherReviewNote: boolean;
  watermarkLabel?: string;
};

type WorkerSchoolBrandingInput = {
  accentColor?: string;
  displayName: string;
  footerNote: string;
  logoUrl?: string;
  primaryColor: string;
  secondaryColor?: string;
};

type WorkerWorkspaceModeInput = {
  mode: WorkerWorkspaceMode;
};

type TenantSecurityPolicy = {
  allowStudentSelfAccess: boolean;
  allowedEmailDomains: string[];
  dataRetentionDays: number;
  defaultTemplateVisibility: TemplateVisibility;
  legalHoldEnabled: boolean;
  legalHoldReason?: string;
  legalHoldUpdatedAt?: string;
  legalHoldUpdatedByName?: string;
  requireApprovalBeforeSharing: boolean;
  updatedAt?: string;
};

type WorkerTenantSecurityPolicyInput = {
  allowStudentSelfAccess: boolean;
  allowedEmailDomains: string[];
  dataRetentionDays: number;
  defaultTemplateVisibility: TemplateVisibility;
  legalHoldEnabled: boolean;
  legalHoldReason?: string;
  requireApprovalBeforeSharing: boolean;
};

type WorkerTenantPlanUpdate = {
  billingEmail?: string;
  billingStatus: WorkerBillingStatus;
  plan: WorkerTenantPlan;
  renewalAt: string;
  seatLimit: number;
  studentLimit: number;
  updatedAt?: string;
};

type WorkerTenantPlanUpdateInput = {
  billingEmail?: string;
  billingStatus: WorkerBillingStatus;
  plan: WorkerTenantPlan;
  renewalAt: string;
  seatLimit: number;
  studentLimit: number;
};

type WorkerTenantPlanUsage = {
  studentsUsed: number;
  teacherSeatsUsed: number;
};

type WorkerOrganizationUnitUpdateInput = {
  adminUserIds: string[];
  domain?: string;
  gradeBands: string[];
  name: string;
  parentId?: string;
  status: OrganizationUnitStatus;
  studentLimit: number;
  teacherSeatLimit: number;
  type: OrganizationUnitType;
};

type LaunchWorkOrderQueueSummary = {
  assignedToMe: number;
  averageHoursOpen: number;
  blocked: number;
  breached: number;
  canManageAll: boolean;
  completed: number;
  dueSoon: number;
  generatedAt: string;
  inProgress: number;
  maxEscalationLevel: number;
  open: number;
  overdue: number;
  slaReviewRecommended: boolean;
  tenantId: string;
  total: number;
  unassigned: number;
  urgent: number;
  visibleOrganizationUnitId?: string;
  visibleOrganizationUnitName?: string;
  visibleScope: LaunchWorkOrderVisibleScope;
  workOrders: LaunchWorkOrder[];
};

type EnterpriseIncidentQueueSummary = {
  active: number;
  breached: number;
  dueSoon: number;
  generatedAt: string;
  incidents: EnterpriseIncident[];
  mitigating: number;
  open: number;
  postmortemRequired: number;
  resolved: number;
  sev1: number;
  sev2: number;
  tenantId: string;
  total: number;
  triaging: number;
};

type ReviewTask = {
  approvalId: string;
  approvalRequestType: ApprovalRequestType;
  assignedRole: EnterpriseRole;
  assignedToName?: string;
  assignedToUserId?: string;
  completedAt?: string;
  completedById?: string;
  completedByName?: string;
  createdAt: string;
  dueAt: string;
  escalationNote?: string;
  id: string;
  notificationId?: string;
  organizationUnitId?: string;
  organizationUnitName?: string;
  priority: ReviewTaskPriority;
  slaHours: number;
  sourceTemplateId?: string;
  sourceTemplateVersion?: number;
  sourceTemplateVersionId?: string;
  status: ReviewTaskStatus;
  taskType: ReviewTaskType;
  tenantId: string;
  title: string;
};

type ReviewTaskQueueSummary = {
  averageHoursOpen: number;
  completed: number;
  generatedAt: string;
  inProgress: number;
  open: number;
  overdue: number;
  tasks: ReviewTask[];
  tenantId: string;
  urgent: number;
};

type OperationalRecordDigestRow = QueryResultRow & {
  external_key: string;
  payload: unknown;
  payload_integrity_version: string | null;
  payload_sha256: string | null;
  record_type: string | null;
};
type IdpDirectoryReadinessRow = OperationalRecordDigestRow & {
  status: string | null;
  title: string | null;
  updated_at: Date | string | null;
};

type AdminNotificationOperationalRow = OperationalRecordDigestRow & {
  status: string | null;
  title: string | null;
  updated_at: Date | string | null;
};

type ImplementationChecklistOperationalRow = OperationalRecordDigestRow & {
  status: string | null;
  title: string | null;
  updated_at: Date | string | null;
};

type AnalyticsRow = OperationalRecordDigestRow & {
  record_type: string;
  updated_at: Date | string | null;
};
type UsageOperationalRecordRow = OperationalRecordDigestRow & {
  severity: string | null;
  status: string | null;
  title: string | null;
  updated_at: Date | string | null;
};

type WorkerAuditAuthority = Pick<
  WorkerSessionAuthority,
  "organizationUnitId" | "organizationUnitName" | "roles" | "userExternalKey" | "userName"
> & {
  externalKey?: string;
  expiresAt?: string;
  userUuid?: string;
};

type EnterpriseSession = {
  createdAt: string;
  deviceName: string;
  deviceTrustAttestedAt?: string;
  deviceTrustLevel?: EnterpriseDeviceTrustLevel;
  expiresAt: string;
  id: string;
  ipAddress: string;
  lastSeenAt: string;
  reauthRequiredAt?: string;
  revokedAt?: string;
  roles: EnterpriseRole[];
  status: EnterpriseSessionStatus;
  tenantId: string;
  userEmail?: string;
  userId: string;
  userName: string;
};

type EnterpriseSessionRow = QueryResultRow & {
  created_at: Date | string | null;
  device_name: string | null;
  device_trust_attested_at: Date | string | null;
  device_trust_level: string | null;
  expires_at: Date | string | null;
  external_key: string | null;
  ip_address: string | null;
  last_seen_at: Date | string | null;
  metadata: unknown;
  revoked_at: Date | string | null;
  roles: unknown;
  status: string | null;
  tenant_external_key: string | null;
  user_email: string | null;
  user_external_key: string | null;
  user_name: string | null;
};


type SessionPolicyExceptionStatusInput = {
  reviewerNote?: string;
  status: Exclude<SessionPolicyExceptionApprovalStatus, "pending">;
};

type WorkerApprovalRequest = {
  id: string;
  organizationUnitId?: string;
  organizationUnitName?: string;
  requestType: ApprovalRequestType;
  requesterId?: string;
  requesterName: string;
  resource?: Record<string, unknown>;
  resourceType: string;
  reviewerNote?: string;
  riskFlags: string[];
  status: ApprovalStatus;
  subject: string;
  submittedAt: string;
  templateId?: string;
  templateTitle?: string;
  templateVersion?: number;
  templateVersionId?: string;
  tenantId: string;
  title: string;
};

type WorkerRosterImportIssueStatusInput = {
  resolutionNote?: string;
  status: Exclude<WorkerRosterImportIssueStatus, "open">;
};

type WorkerRosterImportSource = "sis" | "csv" | "manual";
type WorkerRosterImportMode = "dry_run" | "apply";
type WorkerRosterImportRole = EnterpriseRole | "reviewer";
type WorkerRosterImportTeacherRow = {
  email: string;
  name: string;
  organizationUnitId?: string;
  roles?: WorkerRosterImportRole[];
};
type WorkerRosterImportClassroomRow = {
  gradeLevel: string;
  name: string;
  organizationUnitId?: string;
  studentCount?: number;
  subjectFocus: string[];
  teacherEmail?: string;
  teacherId?: string;
};
type WorkerRosterImportStudentRow = {
  classroomId?: string;
  classroomName?: string;
  gradeLevel: string;
  name: string;
  organizationUnitId?: string;
};
type WorkerRosterSyncPayload = {
  classrooms: WorkerRosterImportClassroomRow[];
  students: WorkerRosterImportStudentRow[];
  teachers: WorkerRosterImportTeacherRow[];
};
type WorkerRosterImportInput = WorkerRosterSyncPayload & {
  idempotencyKey?: string;
  mode: WorkerRosterImportMode;
  source: WorkerRosterImportSource;
};
type WorkerRosterSyncJobInput = {
  enabled: boolean;
  frequency: WorkerRosterSyncFrequency;
  id?: string;
  mode: WorkerRosterImportMode;
  nextRunAt?: string;
  providerName: string;
  samplePayload: WorkerRosterSyncPayload;
  source: WorkerRosterImportSource;
};

type WorkerAdminNotificationStatus = "unread" | "read" | "resolved";

type WorkerAdminNotificationSeverity = "info" | "warning" | "critical";

type WorkerAdminNotificationCategory =
  | "roster_sync"
  | "roster_import"
  | "launch_readiness"
  | "customer_success"
  | "review_queue"
  | "incident_response"
  | "service_health"
  | "security"
  | "policy"
  | "billing";

type WorkerAdminNotification = {
  category: WorkerAdminNotificationCategory;
  createdAt: string;
  entityId?: string;
  entityType?: string;
  id: string;
  message: string;
  readAt?: string;
  resolvedAt?: string;
  severity: WorkerAdminNotificationSeverity;
  status: WorkerAdminNotificationStatus;
  tenantId: string;
  title: string;
};

type WorkerAdminNotificationStatusInput = {
  status: Exclude<WorkerAdminNotificationStatus, "unread">;
};

type WorkerImplementationStepStatus = "not_started" | "in_progress" | "blocked" | "completed";

type WorkerImplementationStepCategory =
  | "tenant_setup"
  | "identity_security"
  | "organization"
  | "roster"
  | "billing"
  | "data_governance"
  | "lms"
  | "training";

type WorkerImplementationChecklistItem = {
  blockerNote?: string;
  category: WorkerImplementationStepCategory;
  completedAt?: string;
  description: string;
  dueAt?: string;
  id: string;
  ownerRole: EnterpriseRole;
  required: boolean;
  status: WorkerImplementationStepStatus;
  tenantId: string;
  title: string;
  updatedAt?: string;
};

type WorkerImplementationChecklistStatusInput = {
  blockerNote?: string;
  status: WorkerImplementationStepStatus;
};

type WorkerDataSubjectRequestCreateInput = {
  reason?: string;
  requestType: DataSubjectRequestType;
  requesterName: string;
  studentId: string;
};

type WorkerDataSubjectRequestStatusInput = {
  status: DataSubjectRequestStatus;
};

type WorkerDataGovernanceHardeningInput = {
  subjectRequestStatus: Extract<DataSubjectRequestStatus, "fulfilled" | "rejected">;
};

type WorkerDataExportCreateInput = {
  format: DataExportFormat;
  organizationUnitId?: string;
  scope: DataExportScope;
  studentId?: string;
};

type WorkerReportExportCreateInput = {
  format: EnterpriseReportFormat;
  periodEnd?: string;
  periodStart?: string;
  reportType: EnterpriseReportType;
};

type WorkerReportExportMetrics = {
  criticalRiskCount: number;
  recordCount: number;
  remediationActionCount: number;
  riskCount: number;
};

type WorkerReportExport = {
  completedAt: string;
  createdAt: string;
  criticalRiskCount: number;
  downloadUrl: string;
  format: EnterpriseReportFormat;
  id: string;
  periodEnd: string;
  periodStart: string;
  recordCount: number;
  remediationActionCount: number;
  reportType: EnterpriseReportType;
  requestedById: string;
  requestedByName: string;
  riskCount: number;
  status: ReportExportStatus;
  tenantId: string;
};

type WorkerDataRetentionRunInput = {
  mode: DataRetentionMode;
};

type WorkerTemplateGovernanceInput = {
  governanceNote?: string;
  governanceStatus?: TemplateGovernanceStatus;
  lifecycleStatus?: TemplateLifecycleStatus;
  organizationUnitId?: string;
  reviewDueAt?: string;
  tags?: string[];
  visibility?: TemplateVisibility;
};

type WorkerTemplatePublishInput = {
  approvalId: string;
  gradeBand: string;
  organizationUnitId?: string;
  title: string;
  visibility: TemplateVisibility;
};

type WorkerTemplateUseInput = {
  useContext: TemplateUseContext;
};

type WorkerTemplateVersionCreationInput = {
  changeSummary: string;
  governanceNote?: string;
  reviewDueAt?: string;
  tags?: string[];
  title?: string;
};

type WorkerTemplateRollbackInput = {
  rollbackNote?: string;
  versionId: string;
};

type WorkerTemplateAssignmentInput = {
  attachRubric: boolean;
  classroomId: string;
  dueAt: string;
  lmsIntegrationId?: string;
  publishImmediately?: boolean;
  syncToLms?: boolean;
  title?: string;
};

type WorkerAssignmentCreationInput = {
  approvalId?: string;
  classroomId: string;
  dueAt: string;
  resource: GeneratedResource;
  resourceType: string;
  title: string;
};

type WorkerAssignmentRubricCriterionInput = {
  description: string;
  id?: string;
  label: string;
  maxScore: number;
  standardIds: string[];
};

type WorkerAssignmentRubricInput = {
  criteria: WorkerAssignmentRubricCriterionInput[];
  standardIds: string[];
  title: string;
};

type WorkerAssignmentDeliveryInput = {
  action: "close" | "publish" | "remind";
  note?: string;
};

type WorkerAssignmentLmsSyncInput = {
  integrationId: string;
};

type WorkerLmsSyncRetryInput = {
  integrationId?: string;
};

type WorkerTemplateAssignmentClassroom = {
  gradeLevel?: string;
  id: string;
  name?: string;
  organizationUnitId?: string;
  organizationUnitName?: string;
  organizationUnitStatus?: string;
  organizationUnitUuid?: string;
  status?: string;
  subjectFocus?: string[];
  teacherExternalKey?: string;
  teacherName?: string;
};

type WorkerLmsIntegration = {
  id: string;
  name: string;
  providerKey: string;
  status: string;
};

type WorkerTemplateAssignmentSecurityPolicy = {
  allowStudentSelfAccess: boolean;
  requireApprovalBeforeSharing: boolean;
};

type WorkerAssignmentDeliveryReadiness = {
  approvalReady: boolean;
  blockers: string[];
  dueDateReady: boolean;
  lmsReady: boolean;
  recommendedActions: string[];
  resourceReady: boolean;
  status: AssignmentDeliveryStatus;
  studentVisible: boolean;
  warnings: string[];
};

type ApprovalStatusInput = {
  status: ApprovalStatus;
};

type WorkerDemoSessionInput = {
  deviceName: string;
  userId: string;
};

type WorkerOperationalRecordWrite = {
  completedAt?: string | null;
  dueAt?: string | null;
  externalKey: string;
  occurredAt?: string | null;
  orderIndex: number;
  payload: Record<string, unknown>;
  recordType: string;
  relatedEntityId?: string | null;
  relatedEntityType?: string | null;
  severity?: string | null;
  startedAt?: string | null;
  status?: string | null;
  title?: string | null;
};

const serviceName = "digentra-classroom-api";
const securityPolicyFallback = "digentra-cloudflare-enterprise-security-2026-06-19";
const operationalRecordPayloadIntegrityVersion = "canonical-json-sha256-v1";
const lmsSyncRunStatuses = new Set<LmsSyncRunStatus>([
  "queued",
  "synced",
  "failed",
  "retrying"
]);
const workerClassroomSubjects = new Set([
  "science",
  "social_studies",
  "history",
  "geography",
  "english_language_arts",
  "esl",
  "general"
]);
const rosterSyncSources = new Set<WorkerRosterImportSource>(["sis", "csv"]);
const rosterImportSources = new Set<WorkerRosterImportSource>(["sis", "csv", "manual"]);
const rosterSyncModes = new Set<WorkerRosterImportMode>(["dry_run", "apply"]);
const rosterSyncImportRoles = new Set<WorkerRosterImportRole>([
  "owner",
  "school_admin",
  "curriculum_lead",
  "teacher",
  "student",
  "reviewer"
]);
const rosterImportIssueWritableStatuses =
  new Set<WorkerRosterImportIssueStatusInput["status"]>([
    "resolved",
    "ignored"
  ]);
const enterpriseRoles = new Set<EnterpriseRole>([
  "owner",
  "school_admin",
  "curriculum_lead",
  "teacher",
  "student",
  "reviewer"
]);
const enterprisePermissions = new Set<EnterprisePermission>([
  "enterprise.read",
  "workspace.manage",
  "resource.generate",
  "resource.export_pdf",
  "assignment.create",
  "assignment.lms_sync",
  "assignment.review",
  "approval.submit",
  "approval.review",
  "template.publish",
  "curriculum.manage",
  "roster.manage",
  "analytics.read",
  "security.manage",
  "audit.read",
  "data.manage",
  "billing.manage",
  "reports.export",
  "implementation.manage",
  "branding.manage",
  "student.access"
]);
const workerEnterpriseInvitationRoles = new Set<EnterpriseRole>([
  "curriculum_lead",
  "reviewer",
  "school_admin",
  "teacher"
]);
const workerInvitationStaffStatuses = new Set<WorkerInvitationExistingStaff["status"]>([
  "active",
  "deprovisioned",
  "invited",
  "suspended"
]);
const tenantWideTemplateRoles = new Set<EnterpriseRole>([
  "owner",
  "school_admin",
  "curriculum_lead"
]);
const templateVisibilities = new Set<TemplateVisibility>(["private", "school", "district"]);
const templateLifecycleStatuses = new Set<TemplateLifecycleStatus>([
  "published",
  "needs_review",
  "archived"
]);
const templateGovernanceStatuses = new Set<TemplateGovernanceStatus>([
  "school_safe",
  "needs_review",
  "blocked"
]);
const templateUseContexts = new Set<TemplateUseContext>([
  "preview",
  "resource_creation",
  "assignment",
  "export"
]);
const assignmentStatuses = new Set<AssignmentStatus>([
  "draft",
  "assigned",
  "in_progress",
  "submitted",
  "reviewed",
  "closed"
]);
const assignmentDeliveryStatuses = new Set<AssignmentDeliveryStatus>([
  "not_ready",
  "ready",
  "delivered",
  "closed",
  "blocked"
]);
const assignmentLmsSyncStatuses = new Set<AssignmentLmsSyncStatus>([
  "not_synced",
  "synced",
  "failed"
]);
const approvalRequestTypes = new Set<ApprovalRequestType>([
  "resource",
  "template_version",
  "session_policy_exception"
]);
const curriculumStandardSubjects = approvalSubmissionSubjects;
const approvalStatuses = new Set<ApprovalStatus>([
  "pending",
  "approved",
  "changes_requested",
  "rejected"
]);
const adminNotificationStatuses = new Set<WorkerAdminNotificationStatus>([
  "unread",
  "read",
  "resolved"
]);
const adminNotificationWritableStatuses = new Set<WorkerAdminNotificationStatusInput["status"]>([
  "read",
  "resolved"
]);
const adminNotificationSeverities = new Set<WorkerAdminNotificationSeverity>([
  "info",
  "warning",
  "critical"
]);
const adminNotificationCategories = new Set<WorkerAdminNotificationCategory>([
  "roster_sync",
  "roster_import",
  "launch_readiness",
  "customer_success",
  "review_queue",
  "incident_response",
  "service_health",
  "security",
  "policy",
  "billing"
]);
const implementationStepStatuses = new Set<WorkerImplementationStepStatus>([
  "not_started",
  "in_progress",
  "blocked",
  "completed"
]);
const implementationStepCategories = new Set<WorkerImplementationStepCategory>([
  "tenant_setup",
  "identity_security",
  "organization",
  "roster",
  "billing",
  "data_governance",
  "lms",
  "training"
]);
const reviewTaskStatuses = new Set<ReviewTaskStatus>([
  "open",
  "in_progress",
  "completed",
  "overdue",
  "blocked"
]);
const reviewTaskPriorities = new Set<ReviewTaskPriority>([
  "low",
  "normal",
  "high",
  "urgent"
]);
const reviewTaskTypes = new Set<ReviewTaskType>([
  "resource_approval",
  "template_version_approval",
  "session_policy_exception_approval"
]);
const launchWorkOrderCategories = new Set<LaunchWorkOrderCategory>([
  "unit_activation",
  "capacity_plan",
  "review_triage",
  "evidence_handoff",
  "policy_remediation",
  "incident_response"
]);
const launchWorkOrderPriorities = new Set<LaunchWorkOrderPriority>([
  "normal",
  "high",
  "urgent"
]);
const launchWorkOrderStatuses = new Set<LaunchWorkOrderStatus>([
  "open",
  "in_progress",
  "blocked",
  "completed"
]);
const launchWorkOrderSlaStatuses = new Set<LaunchWorkOrderSlaStatus>([
  "on_track",
  "due_soon",
  "overdue",
  "breached"
]);
const launchWorkOrderSlaEventTypes = new Set<LaunchWorkOrderSlaEventType>([
  "due_soon",
  "overdue",
  "breach_escalated",
  "due_date_changed"
]);
const districtLaunchUnitActions = new Set<WorkerDistrictLaunchUnitAction>([
  "activate_unit",
  "pause_unit",
  "create_capacity_plan",
  "open_review_triage"
]);
const customerSuccessMilestoneStatuses = new Set<WorkerCustomerSuccessMilestoneStatus>([
  "not_started",
  "in_progress",
  "completed",
  "blocked"
]);
const customerSuccessLifecycleStages = new Set<WorkerCustomerSuccessLifecycleStage>([
  "implementation",
  "launch",
  "adoption",
  "renewal"
]);
const launchReadinessCheckStatuses = new Set<LaunchReadinessCheckStatus>([
  "passed",
  "warning",
  "blocked"
]);
const launchReadinessCheckCategories = new Set<LaunchReadinessCheckCategory>([
  "tenant_setup",
  "identity_security",
  "organization",
  "roster",
  "billing",
  "data_governance",
  "lms",
  "training",
  "capacity",
  "compliance",
  "branding",
  "ai_governance",
  "review_queue",
  "onboarding",
  "lms_sync",
  "policy"
]);
const organizationUnitTypes = new Set<OrganizationUnitType>(["district", "school", "department"]);
const organizationUnitStatuses = new Set<OrganizationUnitStatus>([
  "implementation",
  "active",
  "paused",
  "archived"
]);
const enterpriseIncidentSeverities = new Set<EnterpriseIncidentSeverity>([
  "sev1",
  "sev2",
  "sev3",
  "sev4"
]);
const enterpriseIncidentStatuses = new Set<EnterpriseIncidentStatus>([
  "open",
  "triaging",
  "mitigating",
  "resolved",
  "postmortem_required"
]);
const enterpriseIncidentCategories = new Set<EnterpriseIncidentCategory>([
  "availability",
  "security",
  "identity",
  "data_governance",
  "ai_safety",
  "content_delivery",
  "lms_sync",
  "policy",
  "billing"
]);
const enterpriseIncidentRunbookStepStatuses = new Set<EnterpriseIncidentRunbookStepStatus>([
  "pending",
  "in_progress",
  "completed",
  "blocked"
]);
const enterpriseIncidentTimelineEventTypes = new Set<EnterpriseIncidentTimelineEventType>([
  "created",
  "status_changed",
  "owner_changed",
  "runbook_updated",
  "work_order_created"
]);
const enterpriseIncidentSlaStatuses = new Set<EnterpriseIncidentSlaStatus>([
  "on_track",
  "due_soon",
  "breached",
  "resolved"
]);
const aiSafetyEvaluationStatuses = new Set<AiSafetyEvaluationStatus>([
  "cleared",
  "needs_review",
  "blocked"
]);
const aiSafetyRiskLevels = new Set<AiSafetyRiskLevel>(["low", "medium", "high"]);
const aiSafetyFlagSeverities = new Set<AiSafetyFlagSeverity>([
  "info",
  "warning",
  "critical"
]);
const aiSafetyModelProviders = new Set<AiSafetyModelProvider>([
  "demo",
  "openai",
  "fal",
  "google",
  "fallback"
]);
const enterpriseAiProviderKeys = new Set<EnterpriseAiProviderKey>([
  "openai",
  "fal",
  "google"
]);
const enterpriseOutboxEventStatuses = new Set<EnterpriseOutboxEventStatus>([
  "pending",
  "processing",
  "sent",
  "failed"
]);
const aiOutboxDispatchResultOutcomes = new Set<AiOutboxDispatchResultOutcome>([
  "sent",
  "retrying",
  "failed"
]);
const enterpriseAiJobModalities = new Set<EnterpriseAiJobModality>([
  "text",
  "image",
  "video",
  "audio",
  "model3d",
  "multimodal",
  "embedding"
]);
const enterpriseTenantSsoStatuses = new Set<EnterpriseTenantSsoStatus>([
  "not_connected",
  "connected",
  "needs_attention"
]);
const workerSsoProviders = new Set<WorkerSsoProvider>([
  "Google Workspace",
  "Microsoft Entra ID",
  "SAML"
]);
const workerTenantStatuses = new Set<WorkerTenantStatus>([
  "implementation",
  "active",
  "suspended"
]);
const workerDistrictLaunchUnitStatuses = new Set<WorkerDistrictLaunchUnitStatus>([
  "implementation",
  "active",
  "paused",
  "archived"
]);
const workerTenantPlans = new Set<WorkerTenantPlan>([
  "pilot",
  "school",
  "district",
  "enterprise"
]);
const workerBillingStatuses = new Set<WorkerBillingStatus>([
  "trialing",
  "active",
  "past_due",
  "paused"
]);
const tenantHealthStatuses = new Set<NonNullable<RiskRegisterTenantProfile["tenantHealth"]>["status"]>([
  "healthy",
  "watch",
  "at_risk",
  "critical"
]);
const tenantHealthSignalStatuses = new Set<WorkerTenantHealthSignal["status"]>([
  "positive",
  "watch",
  "risk"
]);
const workerPlanLimitMetrics = new Set<WorkerPlanLimitMetric>([
  "teacher_seats",
  "students",
  "organization_teacher_seats",
  "organization_students"
]);
const workerPlanLimitEventStatuses = new Set<WorkerPlanLimitEventStatus>([
  "warning",
  "blocked",
  "resolved"
]);
const policyActions = new Set<PolicyAction>([
  "resource.generate",
  "resource.share",
  "assignment.create",
  "assignment.deliver",
  "template.publish",
  "student.access",
  "source.import"
]);
const dataSubjectRequestStatuses = new Set<DataSubjectRequestStatus>([
  "open",
  "in_review",
  "fulfilled",
  "rejected"
]);
const dataSubjectRequestTypes = new Set<DataSubjectRequestType>([
  "access",
  "export",
  "correction",
  "deletion"
]);
const dataExportScopes = new Set<DataExportScope>([
  "tenant",
  "resources",
  "students",
  "audit"
]);
const dataExportFormats = new Set<DataExportFormat>(["json", "csv"]);
const dataRetentionModes = new Set<DataRetentionMode>(["dry_run", "apply"]);
const enterpriseReportTypes = new Set<EnterpriseReportType>([
  "usage_summary",
  "audit_activity",
  "capacity_planning",
  "launch_operations",
  "access_review_evidence",
  "launch_evidence",
  "renewal_evidence",
  "trust_evidence",
  "procurement_readiness",
  "enterprise_evidence_bundle"
]);
const enterpriseReportFormats = new Set<EnterpriseReportFormat>(["json", "csv"]);
const policyViolationStatuses = new Set<PolicyViolationStatus>([
  "open",
  "acknowledged",
  "resolved"
]);
const policyRuleStatuses = new Set<PolicyRuleStatus>(["enabled", "disabled"]);
const policyRuleEffects = new Set<PolicyRuleEffect>(["allow", "require_approval", "block"]);
const policySeverities = new Set<PolicySeverity>(["info", "warning", "critical"]);
const policyRuleApprovalStatuses = new Set<PolicyRuleApprovalStatus>([
  "draft",
  "pending_approval",
  "approved",
  "rejected"
]);
const reportExportStatuses = new Set<ReportExportStatus>(["queued", "completed", "failed"]);
const retentionRunStatuses = new Set<RetentionRunStatus>([
  "scheduled",
  "running",
  "completed",
  "failed"
]);
const riskRegisterOperationalRecordTypes = [
  "accessibility_artifact",
  "continuity_backup",
  "data_subject_request",
  "enterprise_incident",
  "launch_work_order",
  "legal_document",
  "plan_limit_event",
  "policy_violation",
  "restore_drill",
  "service_health_check",
  "support_case",
  "tenant_health"
] as const;
const launchEvidenceOperationalRecordTypes = [
  ...riskRegisterOperationalRecordTypes,
  "report_export"
] as const;
const renewalEvidenceOperationalRecordTypes = [
  ...launchEvidenceOperationalRecordTypes,
  "customer_success_plan"
] as const;
const idpDirectorySyncRunStatuses = new Set<IdpDirectorySyncRunStatus>([
  "completed",
  "blocked",
  "failed"
]);
const workerRosterSyncFrequencies = new Set<WorkerRosterSyncFrequency>([
  "manual",
  "hourly",
  "daily",
  "weekly"
]);
const idpDirectoryEventStatuses = new Set<IdpDirectoryEventStatus>([
  "queued",
  "processing",
  "completed",
  "retrying",
  "dead_letter"
]);
const idpDirectorySyncModes = new Set<IdpDirectorySyncMode>(["dry_run", "apply"]);
const workerIdpDirectoryAdapters = new Set<WorkerIdpDirectoryAdapter>([
  "generic_scim",
  "google_workspace",
  "microsoft_entra",
  "okta_scim"
]);
const lmsReadinessRetryableRunsForUpdateSql = `
SELECT records.external_key, records.record_type, records.status, records.title,
  records.payload, records.payload_sha256, records.payload_integrity_version,
  records.updated_at
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'lms_sync_run'
  AND COALESCE(records.status, records.payload->>'status') IN ('failed', 'retrying')
  AND records.payload->>'attempt' ~ '^[0-9]+$'
  AND records.payload->>'maxAttempts' ~ '^[0-9]+$'
  AND (records.payload->>'attempt')::int < (records.payload->>'maxAttempts')::int
  AND records.deleted_at IS NULL
ORDER BY records.updated_at ASC, records.external_key ASC
FOR UPDATE
`;
const launchWorkOrderForUpdateSql = `
SELECT records.external_key, records.status, records.title, records.payload,
  records.updated_at, records.organization_unit_id::text AS organization_unit_uuid,
  org.external_key AS organization_unit_external_key,
  org.name AS organization_unit_name
FROM enterprise_operational_records records
LEFT JOIN enterprise_organization_units org
  ON org.id = records.organization_unit_id
  AND org.tenant_id = records.tenant_id
WHERE records.tenant_id = $1
  AND records.record_type = 'launch_work_order'
  AND records.external_key = $2
  AND records.deleted_at IS NULL
FOR UPDATE
`;
const launchWorkOrderSlaReviewForUpdateSql = `
SELECT records.external_key, records.status, records.title, records.payload,
  records.updated_at, records.organization_unit_id::text AS organization_unit_uuid,
  org.external_key AS organization_unit_external_key,
  org.name AS organization_unit_name
FROM enterprise_operational_records records
LEFT JOIN enterprise_organization_units org
  ON org.id = records.organization_unit_id
  AND org.tenant_id = records.tenant_id
WHERE records.tenant_id = $1
  AND records.record_type = 'launch_work_order'
  AND records.deleted_at IS NULL
ORDER BY records.order_index ASC, records.updated_at DESC, records.external_key ASC
FOR UPDATE OF records
`;
const launchWorkOrderOrganizationUnitUuidSql = `
SELECT id::text AS organization_unit_uuid
FROM enterprise_organization_units
WHERE tenant_id = $1
  AND external_key = $2
  AND deleted_at IS NULL
LIMIT 1
`;
const launchWorkOrderTargetOwnerForUpdateSql = `
SELECT users.external_key AS user_external_key,
  users.name AS user_name,
  users.status AS user_status,
  organizations.external_key AS organization_unit_external_key
FROM enterprise_users users
LEFT JOIN enterprise_organization_units organizations
  ON organizations.id = users.organization_unit_id
  AND organizations.tenant_id = users.tenant_id
  AND organizations.deleted_at IS NULL
WHERE users.tenant_id = $1
  AND users.external_key = $2
  AND users.deleted_at IS NULL
FOR UPDATE OF users
`;
const launchWorkOrderOrganizationUnitsSql = `
SELECT unit.external_key, unit.name, parent.external_key AS parent_external_key,
  unit.status, unit.type
FROM enterprise_organization_units unit
LEFT JOIN enterprise_organization_units parent
  ON parent.id = unit.parent_id
  AND parent.tenant_id = unit.tenant_id
WHERE unit.tenant_id = $1
ORDER BY unit.type ASC, unit.name ASC, unit.external_key ASC
`;
const launchOperationsPolicyReadModelSql = `
SELECT settings
FROM enterprise_tenants
WHERE id = $1
LIMIT 1
`;
const tenantSecurityPolicyForUpdateSql = `
SELECT settings
FROM enterprise_tenants
WHERE id = $1
  AND external_key = $2
  AND deleted_at IS NULL
FOR UPDATE
`;
const tenantSecurityPolicyUpdateSql = `
UPDATE enterprise_tenants
SET settings = COALESCE(settings, '{}'::jsonb) || jsonb_build_object(
    'securityPolicy',
    $2::jsonb
  ),
  updated_at = now()
WHERE id = $1
  AND external_key = $3
  AND deleted_at IS NULL
RETURNING settings
`;
const ssoConfigurationForUpdateSql = `
SELECT settings
FROM enterprise_tenants
WHERE id = $1
  AND external_key = $2
  AND deleted_at IS NULL
FOR UPDATE
`;
const tenantPlanForUpdateSql = `
SELECT id::text AS id, external_key, plan, billing_status, settings, updated_at
FROM enterprise_tenants
WHERE id = $1
  AND external_key = $2
  AND deleted_at IS NULL
FOR UPDATE
`;
const tenantPlanUsageSql = `
SELECT
  COUNT(DISTINCT lower(email::text)) FILTER (
    WHERE user_type = 'staff'
      AND status IN ('active', 'invited')
      AND email IS NOT NULL
  )::int AS teacher_seats_used,
  COUNT(*) FILTER (
    WHERE user_type = 'student'
      AND status = 'active'
  )::int AS students_used
FROM enterprise_users
WHERE tenant_id = $1
  AND deleted_at IS NULL
`;
const tenantPlanUpdateSql = `
UPDATE enterprise_tenants
SET plan = $2,
  billing_status = $3,
  settings = COALESCE(settings, '{}'::jsonb) || jsonb_build_object(
    'billingEmail', $4::text,
    'seatLimit', $5::int,
    'studentLimit', $6::int,
    'renewalAt', $7::text
  ),
  updated_at = now()
WHERE id = $1
  AND external_key = $8
  AND deleted_at IS NULL
RETURNING external_key, plan, billing_status, settings, updated_at
`;
const organizationUnitForUpdateSql = `
SELECT
  unit.id::text AS organization_unit_uuid,
  unit.external_key,
  unit.name,
  unit.type,
  unit.status,
  unit.domain::text AS domain,
  unit.grade_bands,
  unit.settings,
  unit.created_at,
  unit.updated_at,
  parent.external_key AS parent_external_key
FROM enterprise_organization_units unit
LEFT JOIN enterprise_organization_units parent
  ON parent.id = unit.parent_id
  AND parent.tenant_id = unit.tenant_id
  AND parent.deleted_at IS NULL
WHERE unit.tenant_id = $1
  AND unit.external_key = $2
  AND unit.deleted_at IS NULL
FOR UPDATE OF unit
`;
const ssoHardeningDefaultOrganizationUnitSql = `
SELECT id::text AS organization_unit_uuid, external_key, name, type, status
FROM enterprise_organization_units
WHERE tenant_id = $1
  AND status <> 'archived'
  AND deleted_at IS NULL
ORDER BY
  CASE
    WHEN status = 'active' AND type = 'district' THEN 0
    WHEN status = 'active' THEN 1
    ELSE 2
  END,
  created_at ASC,
  external_key ASC
LIMIT 1
FOR UPDATE
`;
const districtLaunchUnitStatusUpdateSql = `
UPDATE enterprise_organization_units
SET status = $3,
  updated_at = $4::timestamptz
WHERE tenant_id = $1
  AND external_key = $2
  AND deleted_at IS NULL
RETURNING external_key, status, updated_at
`;
const ssoClaimsMappingsForUpdateSql = `
SELECT records.external_key, records.record_type, records.status, records.payload,
  records.payload_sha256, records.payload_integrity_version, records.updated_at
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'sso_claim_mapping'
  AND records.deleted_at IS NULL
ORDER BY records.order_index ASC, records.updated_at DESC, records.external_key ASC
FOR UPDATE OF records
`;
const incidentForUpdateSql = `
SELECT external_key, record_type, status, title, payload, payload_sha256,
  payload_integrity_version, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND record_type = 'enterprise_incident'
  AND external_key = $2
  AND deleted_at IS NULL
FOR UPDATE
`;
const incidentTargetOwnerForUpdateSql = `
SELECT external_key AS user_external_key,
  name AS user_name,
  status AS user_status
FROM enterprise_users
WHERE tenant_id = $1
  AND external_key = $2
  AND deleted_at IS NULL
FOR UPDATE
`;
const aiJobApprovedModelConfigForSubmissionSql = `
SELECT configs.id::text AS id, configs.cost_policy
FROM enterprise_ai_model_configs configs
WHERE (configs.tenant_id = $1 OR configs.tenant_id IS NULL)
  AND configs.provider_key = $2
  AND configs.model_id = $3
  AND configs.modality = $4
  AND configs.status = 'approved'
ORDER BY configs.tenant_id NULLS LAST, configs.updated_at DESC, configs.id DESC
LIMIT 1
`;
const aiJobActiveProviderCredentialForSubmissionSql = `
SELECT credentials.id::text AS id
FROM enterprise_ai_provider_credentials credentials
WHERE credentials.tenant_id = $1
  AND credentials.provider_key = $2
  AND credentials.status = 'active'
  AND (
    jsonb_array_length(credentials.allowed_modalities) = 0
    OR credentials.allowed_modalities ? $3
  )
ORDER BY credentials.updated_at DESC, credentials.id DESC
LIMIT 1
`;
const aiJobSubmissionInsertSql = `
INSERT INTO enterprise_ai_generation_jobs (
  tenant_id, requested_by_user_id, provider_key, model_id, status,
  prompt_hash, input, metadata
)
VALUES ($1, $2, $3, $4, 'queued', $5, $6::jsonb, $7::jsonb)
RETURNING id::text AS id
`;
const aiJobBudgetReservationInsertSql = `
INSERT INTO enterprise_ai_budget_ledger (
  tenant_id, generation_job_id, provider_key, model_id, modality,
  amount_cents, status, period_start, period_end, metadata
)
VALUES ($1, $2, $3, $4, $5, $6, 'reserved', $7::date, $8::date, $9::jsonb)
ON CONFLICT (generation_job_id)
WHERE generation_job_id IS NOT NULL
DO UPDATE SET
  amount_cents = EXCLUDED.amount_cents,
  status = 'reserved',
  period_start = EXCLUDED.period_start,
  period_end = EXCLUDED.period_end,
  metadata = EXCLUDED.metadata,
  updated_at = now()
`;
const aiJobCredentialLastUsedUpdateSql = `
UPDATE enterprise_ai_provider_credentials
SET last_used_at = now(),
  updated_at = now()
WHERE tenant_id = $1
  AND id = $2
RETURNING id::text AS id
`;
const analyticsReadModelSql = `
SELECT external_key, record_type, payload, payload_sha256, payload_integrity_version, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND record_type = 'analytics_snapshot'
  AND deleted_at IS NULL
ORDER BY updated_at DESC, external_key ASC
LIMIT 1
`;
const implementationReadinessReadModelSql = `
SELECT external_key, record_type, payload, payload_sha256, payload_integrity_version, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND record_type = 'launch_readiness'
  AND deleted_at IS NULL
ORDER BY updated_at DESC, external_key ASC
LIMIT 1
`;
const launchEvidenceTenantProfileSql = `
SELECT external_key, name, status, billing_status, settings
FROM enterprise_tenants
WHERE id = $1
  AND deleted_at IS NULL
LIMIT 1
`;
const tenantLaunchActivationTenantProfileForUpdateSql = `
SELECT external_key, name, status, billing_status, settings
FROM enterprise_tenants
WHERE id = $1
  AND external_key = $2
  AND deleted_at IS NULL
FOR UPDATE
`;
const tenantLaunchActivationUpdateSql = `
UPDATE enterprise_tenants
SET status = 'active',
  updated_at = $2::timestamptz
WHERE id = $1
  AND external_key = $3
  AND status = 'implementation'
  AND deleted_at IS NULL
RETURNING external_key, name, status, billing_status, settings
`;
const districtLaunchOrganizationUnitsSql = `
SELECT unit.external_key, unit.name, parent.external_key AS parent_external_key,
  unit.status, unit.type, unit.settings
FROM enterprise_organization_units unit
LEFT JOIN enterprise_organization_units parent
  ON parent.id = unit.parent_id
  AND parent.tenant_id = unit.tenant_id
  AND parent.deleted_at IS NULL
WHERE unit.tenant_id = $1
  AND unit.deleted_at IS NULL
  AND unit.type IN ('district', 'school')
ORDER BY unit.type ASC, unit.name ASC, unit.external_key ASC
`;
const districtLaunchClassroomsSql = `
SELECT classrooms.external_key, classrooms.status,
  org.external_key AS organization_unit_external_key
FROM enterprise_classrooms classrooms
LEFT JOIN enterprise_organization_units org
  ON org.id = classrooms.organization_unit_id
  AND org.tenant_id = classrooms.tenant_id
  AND org.deleted_at IS NULL
WHERE classrooms.tenant_id = $1
  AND classrooms.deleted_at IS NULL
ORDER BY classrooms.name ASC, classrooms.external_key ASC
`;
const riskRegisterTenantProfileSql = `
SELECT external_key, name, billing_status, settings
FROM enterprise_tenants
WHERE id = $1
  AND deleted_at IS NULL
LIMIT 1
`;
const riskRegisterOperationalReadModelSql = `
SELECT external_key, record_type, status, title, severity, payload, payload_sha256,
  payload_integrity_version, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND record_type = ANY($2::text[])
  AND deleted_at IS NULL
ORDER BY record_type ASC, order_index ASC, updated_at DESC, external_key ASC
`;
const usageReportPlanUsageSql = `
SELECT external_key, record_type, payload, payload_sha256, payload_integrity_version, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND record_type = 'plan_usage_snapshot'
  AND deleted_at IS NULL
ORDER BY updated_at DESC, external_key ASC
LIMIT 1
`;
const renewalEvidenceCustomerSuccessPlanSql = `
SELECT external_key, record_type, payload, payload_sha256, payload_integrity_version, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND record_type = 'customer_success_plan'
  AND deleted_at IS NULL
ORDER BY updated_at DESC, external_key ASC
LIMIT 1
`;
const customerSuccessPlanForUpdateSql = `
SELECT records.external_key, records.record_type, records.status, records.title,
  records.severity, records.payload, records.payload_sha256,
  records.payload_integrity_version, records.updated_at
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'customer_success_plan'
  AND records.deleted_at IS NULL
ORDER BY records.order_index ASC, records.updated_at DESC, records.external_key ASC
LIMIT 1
FOR UPDATE
`;
const tenantHealthForUpdateSql = `
SELECT records.external_key, records.record_type, records.status, records.title,
  records.severity, records.payload, records.payload_sha256,
  records.payload_integrity_version, records.updated_at
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'tenant_health'
  AND records.external_key = 'tenant_health'
  AND records.deleted_at IS NULL
LIMIT 1
FOR UPDATE
`;
const usageReportAuditCountSql = `
SELECT COUNT(*)::int AS audit_events
FROM enterprise_audit_log audit
WHERE audit.tenant_id = $1
  AND audit.created_at >= $2::timestamptz
  AND audit.created_at <= $3::timestamptz
`;
const usageReportAuditActionActivitySql = `
SELECT audit.action AS label, COUNT(*)::int AS count
FROM enterprise_audit_log audit
WHERE audit.tenant_id = $1
  AND audit.created_at >= $2::timestamptz
  AND audit.created_at <= $3::timestamptz
GROUP BY audit.action
ORDER BY COUNT(*) DESC, audit.action ASC
LIMIT 12
`;
const usageReportAuditRoleActivitySql = `
WITH audit_roles AS (
  SELECT COALESCE((array_agg(roles.role ORDER BY roles.role)
    FILTER (WHERE roles.role IS NOT NULL))[1], 'unknown') AS role
  FROM enterprise_audit_log audit
  LEFT JOIN enterprise_users users
    ON users.id = audit.actor_user_id
    AND users.tenant_id = audit.tenant_id
    AND users.deleted_at IS NULL
  LEFT JOIN enterprise_user_roles roles
    ON roles.user_id = users.id
    AND roles.tenant_id = audit.tenant_id
  WHERE audit.tenant_id = $1
    AND audit.created_at >= $2::timestamptz
    AND audit.created_at <= $3::timestamptz
  GROUP BY audit.id
)
SELECT role AS label, COUNT(*)::int AS count
FROM audit_roles
GROUP BY role
ORDER BY COUNT(*) DESC, role ASC
LIMIT 8
`;
const usageReportRecentAuditSql = `
SELECT audit.external_key, tenants.external_key AS tenant_external_key,
  users.external_key AS actor_external_key, users.name AS actor_name,
  COALESCE(array_agg(roles.role ORDER BY roles.role) FILTER (WHERE roles.role IS NOT NULL), '{}') AS actor_roles,
  audit.request_id, audit.action, audit.entity_type, audit.entity_id,
  audit.ip_address::text AS ip_address, audit.user_agent, audit.metadata,
  audit.previous_hash, audit.hash, audit.created_at
FROM enterprise_audit_log audit
JOIN enterprise_tenants tenants
  ON tenants.id = audit.tenant_id
  AND tenants.deleted_at IS NULL
LEFT JOIN enterprise_users users
  ON users.id = audit.actor_user_id
  AND users.tenant_id = audit.tenant_id
  AND users.deleted_at IS NULL
LEFT JOIN enterprise_user_roles roles
  ON roles.user_id = users.id
  AND roles.tenant_id = audit.tenant_id
WHERE audit.tenant_id = $1
  AND audit.created_at >= $2::timestamptz
  AND audit.created_at <= $3::timestamptz
GROUP BY audit.id, tenants.external_key, users.external_key, users.name
ORDER BY audit.created_at DESC, audit.id DESC
LIMIT 10
`;
const usageReportBlockedPlanEventsCountSql = `
SELECT COUNT(*)::int AS blocked_plan_events
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND record_type = 'plan_limit_event'
  AND status = 'blocked'
  AND deleted_at IS NULL
  AND occurred_at >= $2::timestamptz
  AND occurred_at <= $3::timestamptz
`;
const usageReportRecentPlanLimitEventsSql = `
SELECT external_key, record_type, status, title, payload, payload_sha256,
  payload_integrity_version, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND record_type = 'plan_limit_event'
  AND deleted_at IS NULL
  AND occurred_at >= $2::timestamptz
  AND occurred_at <= $3::timestamptz
ORDER BY occurred_at DESC, external_key ASC
LIMIT 10
`;
const usageReportOpenPolicyViolationsCountSql = `
SELECT COUNT(*)::int AS open_policy_violations
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND record_type = 'policy_violation'
  AND status = 'open'
  AND deleted_at IS NULL
  AND occurred_at >= $2::timestamptz
  AND occurred_at <= $3::timestamptz
`;
const usageReportRecentPolicyViolationsSql = `
SELECT external_key, record_type, status, title, severity, payload, payload_sha256,
  payload_integrity_version, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND record_type = 'policy_violation'
  AND deleted_at IS NULL
  AND occurred_at >= $2::timestamptz
  AND occurred_at <= $3::timestamptz
ORDER BY occurred_at DESC, external_key ASC
LIMIT 10
`;
const reportExportEvidenceMetricsSql = `
SELECT
  (
    SELECT COUNT(*)::int
    FROM enterprise_audit_log audit
    WHERE audit.tenant_id = $1
      AND audit.created_at >= $2::timestamptz
      AND audit.created_at <= $3::timestamptz
  ) AS audit_events,
  (
    SELECT COUNT(*)::int
    FROM enterprise_operational_records records
    WHERE records.tenant_id = $1
      AND records.record_type = ANY($4::text[])
      AND records.deleted_at IS NULL
  ) AS operational_records,
  (
    SELECT COUNT(*)::int
    FROM enterprise_access_reviews reviews
    WHERE reviews.tenant_id = $1
      AND reviews.deleted_at IS NULL
  ) AS access_reviews,
  (
    SELECT COUNT(*)::int
    FROM enterprise_operational_records records
    WHERE records.tenant_id = $1
      AND records.record_type = 'policy_violation'
      AND records.status <> 'resolved'
      AND records.deleted_at IS NULL
  ) AS risk_count,
  (
    SELECT COUNT(*)::int
    FROM enterprise_operational_records records
    WHERE records.tenant_id = $1
      AND records.record_type = 'policy_violation'
      AND records.status <> 'resolved'
      AND records.severity = 'critical'
      AND records.deleted_at IS NULL
  ) AS critical_risk_count,
  (
    SELECT COUNT(*)::int
    FROM enterprise_operational_records records
    WHERE records.tenant_id = $1
      AND records.record_type = 'launch_work_order'
      AND records.related_entity_type = 'policy_violation'
      AND records.deleted_at IS NULL
  ) AS remediation_action_count
`;
const workerAppRateLimitCounterSql = `
INSERT INTO enterprise_rate_limit_counters (
  scope_key_hash,
  scope_key_preview,
  route_class,
  identity_kind,
  tenant_ref,
  actor_ref,
  window_start_at,
  reset_at,
  limit_value,
  window_ms,
  request_count,
  blocked_count,
  last_request_id,
  first_seen_at,
  last_seen_at,
  last_blocked_at
)
VALUES (
  $1, $2, 'enterprise-api', 'signed-session', $3, $4, $5, $6, $7, $8,
  1,
  CASE WHEN 1 > $7 THEN 1 ELSE 0 END,
  $9,
  to_timestamp($10 / 1000.0),
  to_timestamp($10 / 1000.0),
  CASE WHEN 1 > $7 THEN to_timestamp($10 / 1000.0) ELSE NULL END
)
ON CONFLICT (scope_key_hash, window_start_at)
DO UPDATE SET
  request_count = enterprise_rate_limit_counters.request_count + 1,
  blocked_count = enterprise_rate_limit_counters.blocked_count +
    CASE
      WHEN enterprise_rate_limit_counters.request_count + 1 > EXCLUDED.limit_value
      THEN 1
      ELSE 0
    END,
  last_blocked_at =
    CASE
      WHEN enterprise_rate_limit_counters.request_count + 1 > EXCLUDED.limit_value
      THEN EXCLUDED.last_seen_at
      ELSE enterprise_rate_limit_counters.last_blocked_at
    END,
  last_request_id = EXCLUDED.last_request_id,
  last_seen_at = EXCLUDED.last_seen_at,
  limit_value = EXCLUDED.limit_value,
  reset_at = EXCLUDED.reset_at,
  updated_at = now(),
  window_ms = EXCLUDED.window_ms
RETURNING request_count AS "requestCount", reset_at AS "resetAt"
`;
const userRolesDeleteSql = `
DELETE FROM enterprise_user_roles
WHERE tenant_id = $1
  AND user_id = $2
`;
const userRolesInsertSql = `
WITH requested_roles AS (
  SELECT role, ordinality
  FROM unnest($5::text[]) WITH ORDINALITY AS requested(role, ordinality)
),
inserted_roles AS (
  INSERT INTO enterprise_user_roles (
    tenant_id,
    user_id,
    role,
    granted_by_user_id,
    granted_at
  )
  SELECT $1::uuid,
    $2::uuid,
    requested_roles.role,
    $3::uuid,
    $4::timestamptz
  FROM requested_roles
  RETURNING role
)
SELECT inserted_roles.role
FROM inserted_roles
JOIN requested_roles
  ON requested_roles.role = inserted_roles.role
ORDER BY requested_roles.ordinality
`;
const userDeprovisionUpdateSql = `
UPDATE enterprise_users
SET status = 'deprovisioned',
  deprovisioned_at = $3::timestamptz,
  metadata = metadata || $4::jsonb,
  updated_at = $3::timestamptz
WHERE tenant_id = $1
  AND external_key = $2
  AND status <> 'deprovisioned'
  AND deleted_at IS NULL
RETURNING external_key, status, deprovisioned_at, metadata
`;
const userDeprovisionSessionsRevokeSql = `
UPDATE enterprise_sessions sessions
SET status = 'revoked',
  revoked_at = $3::timestamptz,
  metadata = sessions.metadata || $4::jsonb
FROM enterprise_users users
WHERE sessions.tenant_id = $1
  AND sessions.external_key = ANY($2::text[])
  AND sessions.status = 'active'
  AND sessions.revoked_at IS NULL
  AND users.id = sessions.user_id
  AND users.tenant_id = sessions.tenant_id
  AND users.deleted_at IS NULL
RETURNING sessions.external_key, $5::text AS tenant_external_key,
  users.external_key AS user_external_key, users.name AS user_name,
  users.email AS user_email,
  COALESCE(sessions.metadata->'roles', '[]'::jsonb) AS roles,
  sessions.device_name,
  sessions.metadata->>'deviceTrustLevel' AS device_trust_level,
  sessions.metadata->>'deviceTrustAttestedAt' AS device_trust_attested_at,
  sessions.ip_address::text AS ip_address, sessions.status,
  sessions.created_at, sessions.last_seen_at, sessions.expires_at,
  sessions.revoked_at, sessions.metadata
`;
const enterpriseInvitationCreateEmailLockSql = `
SELECT pg_advisory_xact_lock(hashtext($1::text || ':' || $2::text))
`;
const enterpriseInvitationOrganizationUnitForUpdateSql = `
SELECT id::text AS organization_unit_uuid,
  external_key,
  name,
  status,
  type
FROM enterprise_organization_units
WHERE tenant_id = $1
  AND deleted_at IS NULL
  AND ($2::text IS NULL OR external_key = $2)
ORDER BY
  CASE
    WHEN $2::text IS NOT NULL AND external_key = $2 THEN 0
    WHEN type = 'school' AND status <> 'archived' THEN 1
    ELSE 2
  END,
  name ASC,
  external_key ASC
LIMIT 1
FOR UPDATE
`;
const enterpriseInvitationExistingStaffForUpdateSql = `
SELECT users.id::text AS user_uuid,
  users.external_key,
  users.email::text AS email,
  users.name,
  users.status,
  users.metadata,
  users.created_at,
  organization_units.external_key AS organization_unit_external_key,
  COALESCE(array_agg(roles.role ORDER BY roles.role) FILTER (WHERE roles.role IS NOT NULL), '{}') AS roles
FROM enterprise_users users
LEFT JOIN enterprise_organization_units organization_units
  ON organization_units.id = users.organization_unit_id
  AND organization_units.tenant_id = users.tenant_id
  AND organization_units.deleted_at IS NULL
LEFT JOIN enterprise_user_roles roles
  ON roles.user_id = users.id
  AND roles.tenant_id = users.tenant_id
WHERE users.tenant_id = $1
  AND lower(users.email::text) = $2
  AND users.user_type = 'staff'
  AND users.deleted_at IS NULL
GROUP BY users.id, organization_units.id
ORDER BY users.created_at DESC, users.external_key ASC
LIMIT 1
FOR UPDATE OF users
`;
const teacherSeatUserInsertSql = `
/* teacher_seat_user_insert */
INSERT INTO enterprise_users (
  id, tenant_id, organization_unit_id, external_key, email, name,
  user_type, status, metadata, created_at, updated_at, deprovisioned_at,
  deleted_at
)
VALUES (
  $1::uuid, $2::uuid, $3::uuid, $4, $5, $6,
  'staff', 'invited', $7::jsonb, $8::timestamptz, $8::timestamptz, NULL,
  NULL
)
RETURNING id::text AS user_uuid, external_key, email::text AS email,
  name, status, metadata, created_at
`;
const classroomCreateInsertSql = `
/* classroom_create_insert */
INSERT INTO enterprise_classrooms (
  id, tenant_id, organization_unit_id, teacher_user_id, external_key, name,
  grade_level, student_count, subject_focus, status, metadata,
  created_at, updated_at, deleted_at
)
VALUES (
  $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, $6,
  $7, $8::int, $9::jsonb, 'active', $10::jsonb,
  $11::timestamptz, $11::timestamptz, NULL
)
RETURNING id::text AS classroom_uuid,
  external_key,
  name,
  grade_level,
  student_count,
  subject_focus,
  status,
  metadata,
  created_at
`;
const studentUserInsertSql = `
/* student_user_insert */
INSERT INTO enterprise_users (
  id, tenant_id, organization_unit_id, external_key, email, name,
  user_type, status, metadata, created_at, updated_at, deprovisioned_at,
  deleted_at
)
VALUES (
  $1::uuid, $2::uuid, $3::uuid, $4, NULL, $5,
  'student', 'active', $6::jsonb, $7::timestamptz, $7::timestamptz, NULL,
  NULL
)
RETURNING id::text AS user_uuid, external_key, email::text AS email,
  name, status, metadata, created_at
`;
const studentClassroomCountUpdateSql = `
/* student_classroom_count_update */
UPDATE enterprise_classrooms
SET student_count = student_count + 1,
  updated_at = $3::timestamptz
WHERE tenant_id = $1
  AND id = $2::uuid
  AND deleted_at IS NULL
RETURNING external_key, student_count
`;
const latestAuditHashForUpdateSql = `
SELECT hash
FROM enterprise_audit_log
WHERE tenant_id = $1
ORDER BY created_at DESC, id DESC
LIMIT 1
FOR UPDATE
`;
const enterpriseSessionForRevokeSql = `
SELECT sessions.external_key, tenants.external_key AS tenant_external_key,
  users.external_key AS user_external_key, users.name AS user_name,
  users.email AS user_email,
  COALESCE(sessions.metadata->'roles', '[]'::jsonb) AS roles,
  sessions.device_name,
  sessions.metadata->>'deviceTrustLevel' AS device_trust_level,
  sessions.metadata->>'deviceTrustAttestedAt' AS device_trust_attested_at,
  sessions.ip_address::text AS ip_address, sessions.status,
  sessions.created_at, sessions.last_seen_at, sessions.expires_at,
  sessions.revoked_at, sessions.metadata
FROM enterprise_sessions sessions
JOIN enterprise_tenants tenants
  ON tenants.id = sessions.tenant_id
  AND tenants.deleted_at IS NULL
JOIN enterprise_users users
  ON users.id = sessions.user_id
  AND users.tenant_id = sessions.tenant_id
  AND users.deleted_at IS NULL
WHERE sessions.tenant_id = $1
  AND sessions.external_key = $2
FOR UPDATE OF sessions
`;
const approvalRequestForStatusForUpdateSql = `
SELECT records.external_key, records.record_type, records.status, records.title,
  records.payload, records.payload_sha256, records.payload_integrity_version
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'approval_request'
  AND records.external_key = $2
  AND records.deleted_at IS NULL
FOR UPDATE
`;
const launchReadinessChecklistItemsForUpdateSql = `
SELECT records.external_key, records.record_type, records.status, records.title,
  records.payload, records.payload_sha256, records.payload_integrity_version, records.updated_at
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'implementation_checklist_item'
  AND records.deleted_at IS NULL
ORDER BY records.order_index ASC, records.external_key ASC
FOR UPDATE
`;
const launchReadinessPendingApprovalsForUpdateSql = `
SELECT records.external_key, records.record_type, records.status, records.title,
  records.payload, records.payload_sha256, records.payload_integrity_version
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'approval_request'
  AND records.status = 'pending'
  AND records.deleted_at IS NULL
ORDER BY records.created_at ASC, records.external_key ASC
FOR UPDATE
`;
const launchReadinessReviewTasksForPendingApprovalsForUpdateSql = `
SELECT records.external_key, records.record_type, records.status, records.title,
  records.payload, records.payload_sha256, records.payload_integrity_version
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'review_task'
  AND records.payload->>'approvalId' = ANY($2::text[])
  AND records.deleted_at IS NULL
ORDER BY records.created_at ASC, records.external_key ASC
FOR UPDATE
`;
const policyViolationForStatusForUpdateSql = `
SELECT records.external_key, records.record_type, records.status, records.title,
  records.severity, records.payload, records.payload_sha256,
  records.payload_integrity_version, records.updated_at
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'policy_violation'
  AND records.external_key = $2
  AND records.deleted_at IS NULL
FOR UPDATE
`;
const policyViolationsForWorkOrdersForUpdateSql = `
SELECT records.external_key, records.record_type, records.status, records.title,
  records.severity, records.payload, records.payload_sha256,
  records.payload_integrity_version, records.updated_at
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'policy_violation'
  AND ($2::text[] IS NULL OR records.external_key = ANY($2::text[]))
  AND records.deleted_at IS NULL
ORDER BY records.order_index ASC NULLS LAST, records.updated_at DESC, records.external_key ASC
FOR UPDATE
`;
const compliancePolicyRuleForUpdateSql = `
SELECT records.external_key, records.record_type, records.status, records.title,
  records.severity, records.payload, records.payload_sha256,
  records.payload_integrity_version, records.updated_at
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'compliance_policy'
  AND records.external_key = $2
  AND records.deleted_at IS NULL
FOR UPDATE
`;
const compliancePolicyOrganizationUnitCountSql = `
SELECT COUNT(*)::int AS matching_count
FROM enterprise_organization_units
WHERE tenant_id = $1
  AND external_key = ANY($2::text[])
  AND deleted_at IS NULL
`;
const approvalTemplateForUpdateSql = `
SELECT templates.external_key, templates.name, templates.visibility, templates.lifecycle_status,
  templates.current_version, templates.template, templates.governance
FROM enterprise_resource_templates templates
WHERE templates.tenant_id = $1
  AND templates.external_key = $2
  AND templates.deleted_at IS NULL
FOR UPDATE
`;
const approvalTemplateStatusUpdateSql = `
UPDATE enterprise_resource_templates templates
SET lifecycle_status = $3,
  governance = $4::jsonb,
  template = $5::jsonb,
  updated_at = $6::timestamptz
WHERE templates.tenant_id = $1
  AND templates.external_key = $2
  AND templates.deleted_at IS NULL
RETURNING templates.external_key
`;
const approvalSubmissionTenantPolicySql = `
SELECT settings
FROM enterprise_tenants
WHERE id = $1
  AND deleted_at IS NULL
LIMIT 1
`;
const workerPolicyDecisionInsertSql = `
INSERT INTO enterprise_policy_decisions (
  id, tenant_id, external_key, actor_user_id, action, effect, severity,
  reasons, context, created_at
)
VALUES (
  $1,
  $2,
  $3,
  $4::uuid,
  $6,
  $7,
  $8,
  $9::jsonb,
  $10::jsonb || jsonb_build_object('actorExternalKey', $5::text),
  $11::timestamptz
)
ON CONFLICT (id) DO UPDATE SET
  external_key = EXCLUDED.external_key,
  actor_user_id = EXCLUDED.actor_user_id,
  action = EXCLUDED.action,
  effect = EXCLUDED.effect,
  severity = EXCLUDED.severity,
  reasons = EXCLUDED.reasons,
  context = EXCLUDED.context
`;
const workerOperationalRecordUpsertSql = `
INSERT INTO enterprise_operational_records (
  id, tenant_id, external_key, record_type, status, title, severity,
  organization_unit_id, related_entity_type, related_entity_id, order_index,
  due_at, started_at, completed_at, occurred_at, payload, payload_sha256,
  payload_integrity_version, created_at, updated_at, deleted_at
)
VALUES (
  $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
  $11, $12::timestamptz, $13::timestamptz, $14::timestamptz,
  $15::timestamptz, $16::jsonb, $17, $18, now(), now(), NULL
)
ON CONFLICT (id) DO UPDATE SET
  external_key = EXCLUDED.external_key,
  record_type = EXCLUDED.record_type,
  status = EXCLUDED.status,
  title = EXCLUDED.title,
  severity = EXCLUDED.severity,
  organization_unit_id = EXCLUDED.organization_unit_id,
  related_entity_type = EXCLUDED.related_entity_type,
  related_entity_id = EXCLUDED.related_entity_id,
  order_index = EXCLUDED.order_index,
  due_at = EXCLUDED.due_at,
  started_at = EXCLUDED.started_at,
  completed_at = EXCLUDED.completed_at,
  occurred_at = EXCLUDED.occurred_at,
  payload = EXCLUDED.payload,
  payload_sha256 = EXCLUDED.payload_sha256,
  payload_integrity_version = EXCLUDED.payload_integrity_version,
  updated_at = now(),
  deleted_at = NULL
`;
const workerAuditLogInsertSql = `
INSERT INTO enterprise_audit_log (
  id, tenant_id, external_key, actor_user_id, request_id, action, entity_type, entity_id,
  ip_address, user_agent, metadata, previous_hash, hash, created_at
)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::inet, $10, $11, $12, $13, $14)
ON CONFLICT (id) DO NOTHING
`;
const templateGovernanceTemplateForUpdateSql = `
SELECT templates.id::text, templates.external_key,
  owners.external_key AS owner_external_key,
  owners.name AS owner_name,
  owner_org.external_key AS owner_organization_unit_external_key,
  template_org.name AS organization_unit_name,
  template_org_parent.external_key AS organization_unit_parent_external_key,
  templates.name, templates.visibility, templates.lifecycle_status,
  templates.current_version, templates.template, templates.governance,
  templates.created_at, templates.updated_at
FROM enterprise_resource_templates templates
LEFT JOIN enterprise_users owners
  ON owners.id = templates.owner_user_id
  AND owners.tenant_id = templates.tenant_id
  AND owners.deleted_at IS NULL
LEFT JOIN enterprise_organization_units owner_org
  ON owner_org.id = owners.organization_unit_id
  AND owner_org.tenant_id = owners.tenant_id
  AND owner_org.deleted_at IS NULL
LEFT JOIN enterprise_organization_units template_org
  ON template_org.tenant_id = templates.tenant_id
  AND template_org.external_key = templates.template->>'organizationUnitId'
  AND template_org.deleted_at IS NULL
LEFT JOIN enterprise_organization_units template_org_parent
  ON template_org_parent.id = template_org.parent_id
  AND template_org_parent.tenant_id = template_org.tenant_id
  AND template_org_parent.deleted_at IS NULL
WHERE templates.tenant_id = $1
  AND templates.external_key = $2
  AND templates.deleted_at IS NULL
FOR UPDATE OF templates
`;
const templateUseTemplateUpdateSql = `
UPDATE enterprise_resource_templates templates
SET template = $3::jsonb,
  updated_at = $4::timestamptz
WHERE templates.tenant_id = $1
  AND templates.external_key = $2
  AND templates.deleted_at IS NULL
RETURNING templates.external_key
`;
const templateAssignmentClassroomForUpdateSql = `
SELECT classrooms.id::text AS classroom_uuid,
  classrooms.external_key,
  classrooms.name,
  classrooms.grade_level,
  classrooms.student_count,
  classrooms.subject_focus,
  classrooms.status,
  org.id::text AS organization_unit_uuid,
  org.external_key AS organization_unit_external_key,
  org.name AS organization_unit_name,
  org.status AS organization_unit_status,
  teachers.id::text AS teacher_user_uuid,
  teachers.external_key AS teacher_external_key,
  teachers.name AS teacher_name
FROM enterprise_classrooms classrooms
LEFT JOIN enterprise_organization_units org
  ON org.id = classrooms.organization_unit_id
  AND org.tenant_id = classrooms.tenant_id
  AND org.deleted_at IS NULL
LEFT JOIN enterprise_users teachers
  ON teachers.id = classrooms.teacher_user_id
  AND teachers.tenant_id = classrooms.tenant_id
  AND teachers.deleted_at IS NULL
WHERE classrooms.tenant_id = $1
  AND classrooms.external_key = $2
  AND classrooms.deleted_at IS NULL
FOR UPDATE OF classrooms
`;
const assignmentDeliveryAssignmentForUpdateSql = `
SELECT assignments.id::text AS assignment_uuid,
  assignments.external_key,
  assignments.title,
  assignments.status,
  assignments.delivery_status,
  assignments.due_at,
  assignments.settings,
  assignments.created_at,
  org.external_key AS organization_unit_external_key,
  resources.external_key AS resource_external_key,
  resources.title AS resource_title,
  resources.resource_type AS resource_type,
  resources.subject AS resource_subject,
  resources.grade_level AS resource_grade_level,
  resources.input AS resource_input,
  resources.content AS resource_content,
  resources.governance AS resource_governance,
  resources.created_at AS resource_created_at
FROM enterprise_assignments assignments
LEFT JOIN enterprise_organization_units org
  ON org.id = assignments.organization_unit_id
  AND org.tenant_id = assignments.tenant_id
  AND org.deleted_at IS NULL
LEFT JOIN enterprise_resources resources
  ON resources.id = assignments.resource_id
  AND resources.tenant_id = assignments.tenant_id
  AND resources.deleted_at IS NULL
WHERE assignments.tenant_id = $1
  AND assignments.external_key = $2
  AND assignments.deleted_at IS NULL
FOR UPDATE OF assignments
`;
const assignmentDeliveryUpdateSql = `
UPDATE enterprise_assignments
SET status = $3,
  delivery_status = $4,
  settings = $5::jsonb,
  updated_at = $6::timestamptz
WHERE tenant_id = $1
  AND external_key = $2
  AND deleted_at IS NULL
RETURNING external_key, status, delivery_status, settings
`;
const adoptionReadinessAssignmentsForUpdateSql = `
SELECT assignments.id::text AS assignment_uuid,
  assignments.external_key,
  assignments.title,
  assignments.status,
  assignments.delivery_status,
  assignments.due_at,
  assignments.settings,
  assignments.created_at,
  org.external_key AS organization_unit_external_key,
  resources.external_key AS resource_external_key,
  resources.title AS resource_title,
  resources.resource_type AS resource_type,
  resources.subject AS resource_subject,
  resources.grade_level AS resource_grade_level,
  resources.input AS resource_input,
  resources.content AS resource_content,
  resources.governance AS resource_governance,
  resources.created_at AS resource_created_at
FROM enterprise_assignments assignments
LEFT JOIN enterprise_organization_units org
  ON org.id = assignments.organization_unit_id
  AND org.tenant_id = assignments.tenant_id
  AND org.deleted_at IS NULL
LEFT JOIN enterprise_resources resources
  ON resources.id = assignments.resource_id
  AND resources.tenant_id = assignments.tenant_id
  AND resources.deleted_at IS NULL
WHERE assignments.tenant_id = $1
  AND assignments.deleted_at IS NULL
  AND assignments.status <> 'closed'
  AND assignments.delivery_status NOT IN ('delivered', 'closed')
  AND COALESCE((assignments.settings->>'studentVisible')::boolean, false) = false
ORDER BY assignments.created_at ASC, assignments.external_key ASC
FOR UPDATE OF assignments
`;
const adoptionReadinessAssignmentUpdateSql = `
UPDATE enterprise_assignments
SET resource_id = COALESCE($3::uuid, resource_id),
  status = $4,
  delivery_status = $5,
  due_at = $6::timestamptz,
  settings = $7::jsonb,
  updated_at = $8::timestamptz
WHERE tenant_id = $1
  AND external_key = $2
  AND deleted_at IS NULL
RETURNING external_key, status, delivery_status, due_at, settings
`;
const assignmentLmsSyncAssignmentForUpdateSql = assignmentDeliveryAssignmentForUpdateSql;
const assignmentLmsSyncUpdateSql = assignmentDeliveryUpdateSql;
const lmsReadinessAssignmentsForUpdateSql = `
SELECT assignments.id::text AS assignment_uuid,
  assignments.external_key,
  assignments.title,
  assignments.status,
  assignments.delivery_status,
  assignments.due_at,
  assignments.settings,
  assignments.created_at,
  org.external_key AS organization_unit_external_key,
  resources.external_key AS resource_external_key,
  resources.title AS resource_title,
  resources.resource_type AS resource_type,
  resources.subject AS resource_subject,
  resources.grade_level AS resource_grade_level,
  resources.input AS resource_input,
  resources.content AS resource_content,
  resources.governance AS resource_governance,
  resources.created_at AS resource_created_at
FROM enterprise_assignments assignments
LEFT JOIN enterprise_organization_units org
  ON org.id = assignments.organization_unit_id
  AND org.tenant_id = assignments.tenant_id
  AND org.deleted_at IS NULL
LEFT JOIN enterprise_resources resources
  ON resources.id = assignments.resource_id
  AND resources.tenant_id = assignments.tenant_id
  AND resources.deleted_at IS NULL
WHERE assignments.tenant_id = $1
  AND assignments.deleted_at IS NULL
  AND assignments.status <> 'closed'
  AND COALESCE(
    assignments.settings->'lms'->>'status',
    assignments.settings->'legacyAssignment'->>'lmsSyncStatus',
    'not_synced'
  ) <> 'synced'
  AND (
    COALESCE((assignments.settings->>'studentVisible')::boolean, false) = true
    OR assignments.delivery_status IN ('ready', 'delivered')
  )
ORDER BY assignments.created_at ASC, assignments.external_key ASC
FOR UPDATE OF assignments
`;
const templateAssignmentRequestedLmsIntegrationSql = `
SELECT integrations.id::text AS integration_uuid,
  integrations.external_key,
  integrations.provider_key,
  integrations.status,
  integrations.config
FROM enterprise_integrations integrations
WHERE integrations.tenant_id = $1
  AND integrations.integration_type = 'lms'
  AND integrations.external_key = $2
  AND integrations.deleted_at IS NULL
LIMIT 1
`;
const templateAssignmentConnectedLmsIntegrationSql = `
SELECT integrations.id::text AS integration_uuid,
  integrations.external_key,
  integrations.provider_key,
  integrations.status,
  integrations.config
FROM enterprise_integrations integrations
WHERE integrations.tenant_id = $1
  AND integrations.integration_type = 'lms'
  AND integrations.status = 'connected'
  AND integrations.deleted_at IS NULL
ORDER BY integrations.provider_key ASC, integrations.external_key ASC
LIMIT 1
`;
const templateAssignmentResourceInsertSql = `
INSERT INTO enterprise_resources (
  id, tenant_id, external_key, created_by_user_id, template_id, title,
  resource_type, subject, grade_level, status, input, content, governance,
  created_at, updated_at, deleted_at
)
VALUES (
  $1,
  $2,
  $3,
  $4::uuid,
  (
    SELECT id
    FROM enterprise_resource_templates
    WHERE tenant_id = $2
      AND external_key = $5
      AND deleted_at IS NULL
    LIMIT 1
  ),
  $6,
  $7,
  $8,
  $9,
  'ready',
  $10::jsonb,
  $11::jsonb,
  $12::jsonb,
  $13::timestamptz,
  $13::timestamptz,
  NULL
)
ON CONFLICT (id) DO UPDATE SET
  external_key = EXCLUDED.external_key,
  title = EXCLUDED.title,
  resource_type = EXCLUDED.resource_type,
  subject = EXCLUDED.subject,
  grade_level = EXCLUDED.grade_level,
  status = EXCLUDED.status,
  input = EXCLUDED.input,
  content = EXCLUDED.content,
  governance = EXCLUDED.governance,
  updated_at = EXCLUDED.updated_at,
  deleted_at = NULL
RETURNING id::text AS id
`;
const forbiddenRuntimeBindings = [
  "CLERK_SECRET_KEY",
  "DATABASE_URL",
  "DATABASE_MIGRATION_URL",
  "DATABASE_BACKUP_URL",
  "DATABASE_BACKUP_ENCRYPTION_KEY",
  "ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET",
  "OPENAI_API_KEY",
  "GEMINI_API_KEY",
  "GOOGLE_GENERATIVE_AI_API_KEY",
  "FAL_KEY",
  "ENTERPRISE_SESSION_TOKEN_SECRET"
];

const workerRateLimitRequestIdPattern = /^[A-Za-z0-9._:-]{1,120}$/;
const workerRateLimitIdentityRefPattern = /^[A-Za-z0-9_.:-]{1,160}$/;

class WorkerAuthorizationError extends Error {
  constructor(
    public readonly status: 400 | 401 | 403 | 404 | 409 | 429 | 503,
    public readonly code: string
  ) {
    super(code);
    this.name = "WorkerAuthorizationError";
  }
}

class WorkerIdempotencyAuthorizationError extends Error {
  public readonly status = 423 as const;

  constructor(public readonly code: string) {
    super(code);
    this.name = "WorkerIdempotencyAuthorizationError";
  }
}

const defaultApiWorkerDependencies: ApiWorkerDependencies = {
  createPostgresClient(connectionString: string): PostgresClientLike {
    return new Client({
      connectionString
    });
  }
};

function loadConfig(env: ApiWorkerBindings): ApiWorkerConfig {
  const isProduction = env.APP_ENV?.trim() === "production";
  const securityPolicyId = env.API_WORKER_SECURITY_POLICY_ID?.trim();

  if (isProduction && !securityPolicyId) {
    throw new Error("API_WORKER_SECURITY_POLICY_ID is required for production API Workers.");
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
    invitationAcceptWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_INVITATION_ACCEPT_WRITE_MODEL,
      false
    ),
    invitationRevokeWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_INVITATION_REVOKE_WRITE_MODEL,
      false
    ),
    invitationCreateWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_INVITATION_CREATE_WRITE_MODEL,
      false
    ),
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
    ssoSessionWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_SSO_SESSION_WRITE_MODEL,
      false
    ),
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

function isAllowedHost(request: Request, config: ApiWorkerConfig): boolean {
  if (config.allowedHosts.size === 0) {
    return !config.isProduction;
  }

  return config.allowedHosts.has(new URL(request.url).host);
}

function hasForbiddenRuntimeBinding(env: ApiWorkerBindings): boolean {
  const runtimeEnv = env as Record<string, unknown>;

  return forbiddenRuntimeBindings.some((key) => runtimeEnv[key] !== undefined);
}

function boundedTextQueryParam(
  params: URLSearchParams,
  key: string,
  maxLength: number
): string | undefined {
  if (params.getAll(key).length > 1) {
    throw new WorkerAuthorizationError(400, "invalid_query_parameter");
  }

  const value = params.get(key);

  if (value === null) {
    return undefined;
  }

  const trimmed = value.trim();

  if (!trimmed || trimmed.length > maxLength) {
    throw new WorkerAuthorizationError(400, "invalid_query_parameter");
  }

  return trimmed;
}

function boundedIntegerQueryParam(
  params: URLSearchParams,
  key: string,
  min: number,
  max: number
): number | undefined {
  if (params.getAll(key).length > 1) {
    throw new WorkerAuthorizationError(400, "invalid_query_parameter");
  }

  const value = params.get(key);

  if (value === null) {
    return undefined;
  }

  const trimmed = value.trim();

  if (!/^\d+$/.test(trimmed)) {
    throw new WorkerAuthorizationError(400, "invalid_query_parameter");
  }

  const parsed = Number(trimmed);

  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    throw new WorkerAuthorizationError(400, "invalid_query_parameter");
  }

  return parsed;
}

function aiOperationsEvidenceCategoryQueryParam(
  params: URLSearchParams
): AiOperationsEvidenceCategory | undefined {
  const value = params.get("category")?.trim();

  if (!value) {
    return undefined;
  }

  if (!aiOperationsEvidenceCategorySet.has(value as AiOperationsEvidenceCategory)) {
    throw new WorkerAuthorizationError(400, "invalid_query_parameter");
  }

  return value as AiOperationsEvidenceCategory;
}

function aiOperationsEvidenceStatusQueryParam(
  params: URLSearchParams
): AiOperationsEvidenceStatus | undefined {
  const value = params.get("status")?.trim();

  if (!value) {
    return undefined;
  }

  if (!aiOperationsEvidenceStatuses.has(value as AiOperationsEvidenceStatus)) {
    throw new WorkerAuthorizationError(400, "invalid_query_parameter");
  }

  return value as AiOperationsEvidenceStatus;
}

function aiOperationsEvidenceExportProfileQueryParam(
  params: URLSearchParams
): AiOperationsEvidenceExportProfile | undefined {
  const value = params.get("exportProfile")?.trim();

  if (!value) {
    return undefined;
  }

  if (!aiOperationsEvidenceExportProfiles.has(value as AiOperationsEvidenceExportProfile)) {
    throw new WorkerAuthorizationError(400, "invalid_query_parameter");
  }

  return value as AiOperationsEvidenceExportProfile;
}

function aiOperationsEvidenceFiltersFromRequest(request: Request): AiOperationsEvidenceFilter {
  const params = new URL(request.url).searchParams;

  return {
    category: aiOperationsEvidenceCategoryQueryParam(params),
    exportProfile: aiOperationsEvidenceExportProfileQueryParam(params),
    limit: boundedIntegerQueryParam(params, "limit", 1, 100),
    releaseGate: boundedTextQueryParam(params, "releaseGate", 160),
    status: aiOperationsEvidenceStatusQueryParam(params)
  };
}

function aiGenerationJobsLimitFromRequest(request: Request): number {
  const params = new URL(request.url).searchParams;

  return boundedIntegerQueryParam(params, "limit", 1, 100) ?? 25;
}

function aiMediaAssetsLimitFromRequest(request: Request): number {
  const params = new URL(request.url).searchParams;

  return boundedIntegerQueryParam(params, "limit", 1, 100) ?? 25;
}

function aiMediaAssetAccessExpiresFromRequest(request: Request): number | undefined {
  const params = new URL(request.url).searchParams;

  return boundedIntegerQueryParam(params, "expiresInSeconds", 60, 3600);
}

async function aiMediaAssetLifecycleInputFromRequest(
  request: Request
): Promise<EnterpriseMediaAssetLifecycleInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!request.body) {
    return {};
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (!rawBody.trim()) {
    return {};
  }

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(rawBody) as unknown;
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const keys = Object.keys(parsed);

  if (keys.some((key) => key !== "reason")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (parsed.reason === undefined || parsed.reason === null) {
    return {};
  }

  if (typeof parsed.reason !== "string") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const reason = parsed.reason.trim();

  if (!reason || reason.length > 500) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    reason
  };
}

async function sessionPolicyExceptionApprovalInputFromRequest(
  request: Request
): Promise<{ reviewerNote?: string }> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!request.body) {
    return {};
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (!rawBody.trim()) {
    return {};
  }

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(rawBody) as unknown;
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const keys = Object.keys(parsed);

  if (keys.some((key) => key !== "reviewerNote")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (parsed.reviewerNote === undefined || parsed.reviewerNote === null) {
    return {};
  }

  if (typeof parsed.reviewerNote !== "string") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const reviewerNote = parsed.reviewerNote.trim();

  if (reviewerNote.length > 500) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return reviewerNote ? { reviewerNote } : {};
}

const workerDemoSessionSafeTextPattern =
  /^[^\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]+$/;

async function createDemoSessionInputFromRequest(
  request: Request
): Promise<WorkerDemoSessionInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 2048) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 2048) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) => key !== "deviceName" && key !== "userId")
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const userId = nonEmptyString(parsed.userId);
  const deviceName = nonEmptyString(parsed.deviceName);

  if (
    !userId ||
    userId.length > 160 ||
    !workerPathParamPattern.test(userId) ||
    !deviceName ||
    deviceName.length > 120 ||
    !workerDemoSessionSafeTextPattern.test(deviceName)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    deviceName,
    userId
  };
}

async function sessionPolicyExceptionStatusInputFromRequest(
  request: Request
): Promise<SessionPolicyExceptionStatusInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const keys = Object.keys(parsed);

  if (keys.some((key) => key !== "status" && key !== "reviewerNote")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (parsed.status !== "approved" && parsed.status !== "rejected") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (parsed.reviewerNote === undefined || parsed.reviewerNote === null) {
    return {
      status: parsed.status
    };
  }

  if (typeof parsed.reviewerNote !== "string") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const reviewerNote = parsed.reviewerNote.trim();

  if (reviewerNote.length > 500) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    ...(reviewerNote ? { reviewerNote } : {}),
    status: parsed.status
  };
}

function approvalSubmissionInvalidRequest(): WorkerAuthorizationError {
  return new WorkerAuthorizationError(400, "invalid_request_body");
}

function assertApprovalSubmissionKeys(
  value: Record<string, unknown>,
  allowedKeys: ReadonlySet<string>
): void {
  assertApprovalSubmissionKeysPrimitive(value, allowedKeys, approvalSubmissionInvalidRequest);
}

function approvalSubmissionText(input: {
  maxLength: number;
  minLength?: number;
  value: unknown;
}): string {
  return approvalSubmissionTextPrimitive(input, approvalSubmissionInvalidRequest);
}

function approvalSubmissionId(value: unknown): string {
  return approvalSubmissionIdPrimitive(value, approvalSubmissionInvalidRequest);
}

function approvalSubmissionOptionalId(value: unknown): string | undefined {
  return approvalSubmissionOptionalIdPrimitive(value, approvalSubmissionInvalidRequest);
}

async function approvalSubmissionInputFromRequest(
  request: Request
): Promise<WorkerApprovalSubmissionInput> {
  return approvalSubmissionInputFromRequestPrimitive(request, approvalSubmissionInvalidRequest);
}

async function approvalStatusInputFromRequest(request: Request): Promise<ApprovalStatusInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const keys = Object.keys(parsed);

  if (keys.some((key) => key !== "status")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!approvalStatuses.has(parsed.status as ApprovalStatus)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    status: parsed.status as ApprovalStatus
  };
}

async function rosterImportIssueStatusInputFromRequest(
  request: Request
): Promise<WorkerRosterImportIssueStatusInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const keys = Object.keys(parsed);

  if (keys.some((key) => key !== "status" && key !== "resolutionNote")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!rosterImportIssueWritableStatuses.has(parsed.status as WorkerRosterImportIssueStatusInput["status"])) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const resolutionNote = parsed.resolutionNote;

  if (
    resolutionNote !== undefined &&
    (
      typeof resolutionNote !== "string" ||
      resolutionNote.trim().length > 500
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    ...(typeof resolutionNote === "string" && resolutionNote.trim()
      ? { resolutionNote: resolutionNote.trim() }
      : {}),
    status: parsed.status as WorkerRosterImportIssueStatusInput["status"]
  };
}

const rosterSyncJobBodyKeys = new Set([
  "enabled",
  "frequency",
  "id",
  "mode",
  "nextRunAt",
  "providerName",
  "samplePayload",
  "source"
]);
const rosterImportBodyKeys = new Set([
  "classrooms",
  "idempotencyKey",
  "mode",
  "source",
  "students",
  "teachers"
]);
const rosterSyncPayloadKeys = new Set(["classrooms", "students", "teachers"]);
const rosterSyncTeacherKeys = new Set(["email", "name", "organizationUnitId", "roles"]);
const rosterSyncClassroomKeys = new Set([
  "gradeLevel",
  "name",
  "organizationUnitId",
  "studentCount",
  "subjectFocus",
  "teacherEmail",
  "teacherId"
]);
const rosterSyncStudentKeys = new Set([
  "classroomId",
  "classroomName",
  "gradeLevel",
  "name",
  "organizationUnitId"
]);

function assertRosterSyncAllowedKeys(
  value: Record<string, unknown>,
  allowedKeys: Set<string>
): void {
  if (Object.keys(value).some((key) => !allowedKeys.has(key))) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }
}

function rosterSyncRequiredText(value: unknown, maxLength: number): string {
  const candidate = nonEmptyString(value);

  if (!candidate || candidate.length > maxLength) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return candidate;
}

function rosterSyncOptionalText(value: unknown, maxLength: number): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  return rosterSyncRequiredText(value, maxLength);
}

function rosterSyncOptionalIdentifier(value: unknown): string | undefined {
  const candidate = rosterSyncOptionalText(value, 160);

  if (candidate && !workerPathParamPattern.test(candidate)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return candidate;
}

function rosterSyncSource(value: unknown): WorkerRosterImportSource {
  const candidate = nonEmptyString(value);

  if (candidate && rosterSyncSources.has(candidate as WorkerRosterImportSource)) {
    return candidate as WorkerRosterImportSource;
  }

  throw new WorkerAuthorizationError(400, "invalid_request_body");
}

function rosterImportSource(value: unknown): WorkerRosterImportSource {
  if (value === undefined || value === null || value === "") {
    return "manual";
  }

  const candidate = nonEmptyString(value);

  if (candidate && rosterImportSources.has(candidate as WorkerRosterImportSource)) {
    return candidate as WorkerRosterImportSource;
  }

  throw new WorkerAuthorizationError(400, "invalid_request_body");
}

function rosterSyncMode(value: unknown): WorkerRosterImportMode {
  const candidate = nonEmptyString(value);

  if (candidate && rosterSyncModes.has(candidate as WorkerRosterImportMode)) {
    return candidate as WorkerRosterImportMode;
  }

  throw new WorkerAuthorizationError(400, "invalid_request_body");
}

function rosterImportMode(value: unknown): WorkerRosterImportMode {
  if (value === undefined || value === null || value === "") {
    return "dry_run";
  }

  return rosterSyncMode(value);
}

function rosterImportIdempotencyKey(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  const candidate = nonEmptyString(value);

  if (!candidate || candidate.length < 8 || candidate.length > 120) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return candidate;
}

function rosterSyncTeacherRoles(value: unknown): WorkerRosterImportRole[] | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (!Array.isArray(value) || value.length < 1 || value.length > 4) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return Array.from(new Set(value.map((item) => {
    const role = nonEmptyString(item);

    if (!role || !rosterSyncImportRoles.has(role as WorkerRosterImportRole)) {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }

    return role as WorkerRosterImportRole;
  })));
}

function rosterSyncTeacherRow(value: unknown): WorkerRosterImportTeacherRow {
  if (!isRecord(value)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  assertRosterSyncAllowedKeys(value, rosterSyncTeacherKeys);
  const roles = rosterSyncTeacherRoles(value.roles);

  return {
    email: workerTeacherSeatEmail(value.email),
    name: rosterSyncRequiredText(value.name, 100),
    ...(rosterSyncOptionalIdentifier(value.organizationUnitId)
      ? { organizationUnitId: rosterSyncOptionalIdentifier(value.organizationUnitId) }
      : {}),
    ...(roles ? { roles } : {})
  };
}

function rosterSyncClassroomRow(value: unknown): WorkerRosterImportClassroomRow {
  if (!isRecord(value)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  assertRosterSyncAllowedKeys(value, rosterSyncClassroomKeys);

  return {
    gradeLevel: workerClassroomGradeLevel(value.gradeLevel),
    name: rosterSyncRequiredText(value.name, 100),
    ...(rosterSyncOptionalIdentifier(value.organizationUnitId)
      ? { organizationUnitId: rosterSyncOptionalIdentifier(value.organizationUnitId) }
      : {}),
    ...(value.studentCount === undefined
      ? {}
      : { studentCount: workerClassroomStudentCount(value.studentCount) }),
    subjectFocus: workerClassroomSubjectFocus(value.subjectFocus),
    ...(rosterSyncOptionalText(value.teacherEmail, 254)
      ? { teacherEmail: workerTeacherSeatEmail(value.teacherEmail) }
      : {}),
    ...(rosterSyncOptionalIdentifier(value.teacherId)
      ? { teacherId: rosterSyncOptionalIdentifier(value.teacherId) }
      : {})
  };
}

function rosterSyncStudentRow(value: unknown): WorkerRosterImportStudentRow {
  if (!isRecord(value)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  assertRosterSyncAllowedKeys(value, rosterSyncStudentKeys);

  return {
    ...(rosterSyncOptionalIdentifier(value.classroomId)
      ? { classroomId: rosterSyncOptionalIdentifier(value.classroomId) }
      : {}),
    ...(rosterSyncOptionalText(value.classroomName, 100)
      ? { classroomName: rosterSyncOptionalText(value.classroomName, 100) }
      : {}),
    gradeLevel: workerClassroomGradeLevel(value.gradeLevel),
    name: rosterSyncRequiredText(value.name, 100),
    ...(rosterSyncOptionalIdentifier(value.organizationUnitId)
      ? { organizationUnitId: rosterSyncOptionalIdentifier(value.organizationUnitId) }
      : {})
  };
}

function rosterSyncRows<Row>(
  value: unknown,
  mapRow: (item: unknown) => Row
): Row[] {
  if (value === undefined || value === null) {
    return [];
  }

  if (!Array.isArray(value) || value.length > 500) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return value.map(mapRow);
}

function rosterSyncPayload(value: unknown): WorkerRosterSyncPayload {
  if (value === undefined || value === null) {
    return {
      classrooms: [],
      students: [],
      teachers: []
    };
  }

  if (!isRecord(value)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  assertRosterSyncAllowedKeys(value, rosterSyncPayloadKeys);

  return {
    classrooms: rosterSyncRows(value.classrooms, rosterSyncClassroomRow),
    students: rosterSyncRows(value.students, rosterSyncStudentRow),
    teachers: rosterSyncRows(value.teachers, rosterSyncTeacherRow)
  };
}

function assertRosterSyncPayloadAllowed(
  input: Pick<WorkerRosterSyncJobInput, "enabled" | "samplePayload">
): void {
  if (
    input.enabled &&
    input.samplePayload.teachers.length === 0 &&
    input.samplePayload.classrooms.length === 0 &&
    input.samplePayload.students.length === 0
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }
}

function assertRosterImportPayloadAllowed(input: WorkerRosterImportInput): void {
  if (
    input.teachers.length === 0 &&
    input.classrooms.length === 0 &&
    input.students.length === 0
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }
}

async function rosterImportInputFromRequest(
  request: Request
): Promise<WorkerRosterImportInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 65_536) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 65_536) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  assertRosterSyncAllowedKeys(parsed, rosterImportBodyKeys);

  const input: WorkerRosterImportInput = {
    classrooms: rosterSyncRows(parsed.classrooms, rosterSyncClassroomRow),
    ...(rosterImportIdempotencyKey(parsed.idempotencyKey)
      ? { idempotencyKey: rosterImportIdempotencyKey(parsed.idempotencyKey) }
      : {}),
    mode: rosterImportMode(parsed.mode),
    source: rosterImportSource(parsed.source),
    students: rosterSyncRows(parsed.students, rosterSyncStudentRow),
    teachers: rosterSyncRows(parsed.teachers, rosterSyncTeacherRow)
  };

  assertRosterImportPayloadAllowed(input);

  return input;
}

async function rosterSyncJobInputFromRequest(
  request: Request
): Promise<WorkerRosterSyncJobInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 65_536) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 65_536) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  assertRosterSyncAllowedKeys(parsed, rosterSyncJobBodyKeys);

  if (
    typeof parsed.enabled !== "boolean" ||
    parsed.frequency === undefined ||
    parsed.mode === undefined ||
    parsed.providerName === undefined ||
    parsed.source === undefined
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const samplePayload = rosterSyncPayload(parsed.samplePayload);
  const input: WorkerRosterSyncJobInput = {
    enabled: parsed.enabled,
    frequency: workerRosterSyncFrequency(parsed.frequency),
    ...(rosterSyncOptionalIdentifier(parsed.id) ? { id: rosterSyncOptionalIdentifier(parsed.id) } : {}),
    mode: rosterSyncMode(parsed.mode),
    ...(workerOptionalIsoTimestampInput(parsed.nextRunAt)
      ? { nextRunAt: workerOptionalIsoTimestampInput(parsed.nextRunAt) }
      : {}),
    providerName: rosterSyncRequiredText(parsed.providerName, 100),
    samplePayload,
    source: rosterSyncSource(parsed.source)
  };

  assertRosterSyncPayloadAllowed(input);

  return input;
}

async function adminNotificationStatusInputFromRequest(
  request: Request
): Promise<WorkerAdminNotificationStatusInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const keys = Object.keys(parsed);

  if (keys.some((key) => key !== "status")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!adminNotificationWritableStatuses.has(parsed.status as WorkerAdminNotificationStatusInput["status"])) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    status: parsed.status as WorkerAdminNotificationStatusInput["status"]
  };
}

async function riskRemediationPlanInputFromRequest(
  request: Request
): Promise<WorkerCreateRiskRemediationPlanInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const keys = Object.keys(parsed);

  if (
    keys.some(
      (key) =>
        key !== "riskIds" &&
        key !== "includeWatchItems" &&
        key !== "notifyOwners" &&
        key !== "note"
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const input: WorkerCreateRiskRemediationPlanInput = {};

  if (parsed.riskIds !== undefined) {
    if (!Array.isArray(parsed.riskIds) || parsed.riskIds.length > 12) {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }

    input.riskIds = parsed.riskIds.map((riskId) => {
      if (typeof riskId !== "string") {
        throw new WorkerAuthorizationError(400, "invalid_request_body");
      }

      const trimmed = riskId.trim();

      if (!trimmed || trimmed.length > 200) {
        throw new WorkerAuthorizationError(400, "invalid_request_body");
      }

      return trimmed;
    });
  }

  if (parsed.includeWatchItems !== undefined) {
    if (typeof parsed.includeWatchItems !== "boolean") {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }

    input.includeWatchItems = parsed.includeWatchItems;
  }

  if (parsed.notifyOwners !== undefined) {
    if (typeof parsed.notifyOwners !== "boolean") {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }

    input.notifyOwners = parsed.notifyOwners;
  }

  if (parsed.note !== undefined) {
    if (typeof parsed.note !== "string") {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }

    const note = parsed.note.trim();

    if (note.length > 500) {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }

    if (note) {
      input.note = note;
    }
  }

  return input;
}

async function implementationChecklistStatusInputFromRequest(
  request: Request
): Promise<WorkerImplementationChecklistStatusInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const keys = Object.keys(parsed);

  if (keys.some((key) => key !== "status" && key !== "blockerNote")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!implementationStepStatuses.has(parsed.status as WorkerImplementationStepStatus)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const blockerNote = parsed.blockerNote;

  if (
    blockerNote !== undefined &&
    (
      typeof blockerNote !== "string" ||
      blockerNote.trim().length > 500
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    ...(typeof blockerNote === "string" && blockerNote.trim()
      ? { blockerNote: blockerNote.trim() }
      : {}),
    status: parsed.status as WorkerImplementationStepStatus
  };
}

function dataSubjectRequestCreateInputText(value: unknown, maxLength: number): string {
  const candidate = nonEmptyString(value);

  if (
    !candidate ||
    candidate.length > maxLength ||
    /[\u0000-\u001F\u007F]/.test(candidate)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return candidate;
}

function optionalDataSubjectRequestCreateInputText(
  value: unknown,
  maxLength: number
): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  return dataSubjectRequestCreateInputText(value, maxLength);
}

async function dataSubjectRequestCreateInputFromRequest(
  request: Request
): Promise<WorkerDataSubjectRequestCreateInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) =>
      key !== "reason" &&
      key !== "requesterName" &&
      key !== "requestType" &&
      key !== "studentId"
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  assertNoOutboxSecretFields(
    parsed,
    () => new WorkerAuthorizationError(400, "invalid_request_body")
  );

  if (!dataSubjectRequestTypes.has(parsed.requestType as DataSubjectRequestType)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    ...(optionalDataSubjectRequestCreateInputText(parsed.reason, 500)
      ? { reason: optionalDataSubjectRequestCreateInputText(parsed.reason, 500) }
      : {}),
    requestType: parsed.requestType as DataSubjectRequestType,
    requesterName: dataSubjectRequestCreateInputText(parsed.requesterName, 120),
    studentId: workerStudentIdentifier(parsed.studentId)
  };
}

async function dataExportCreateInputFromRequest(
  request: Request
): Promise<WorkerDataExportCreateInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 2048) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 2048) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) =>
      key !== "format" &&
      key !== "organizationUnitId" &&
      key !== "scope" &&
      key !== "studentId"
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  assertNoOutboxSecretFields(
    parsed,
    () => new WorkerAuthorizationError(400, "invalid_request_body")
  );

  if (!dataExportScopes.has(parsed.scope as DataExportScope)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!dataExportFormats.has(parsed.format as DataExportFormat)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const studentId = parsed.studentId === undefined || parsed.studentId === null || parsed.studentId === ""
    ? undefined
    : workerStudentIdentifier(parsed.studentId);
  const organizationUnitId =
    parsed.organizationUnitId === undefined ||
    parsed.organizationUnitId === null ||
    parsed.organizationUnitId === ""
      ? undefined
      : workerStudentIdentifier(parsed.organizationUnitId);

  if ((studentId || organizationUnitId) && parsed.scope !== "students") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (studentId && organizationUnitId) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    format: parsed.format as DataExportFormat,
    ...(organizationUnitId ? { organizationUnitId } : {}),
    scope: parsed.scope as DataExportScope,
    ...(studentId ? { studentId } : {})
  };
}

function reportExportPeriodTimestamp(value: unknown, nowMs: number): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  if (typeof value !== "string") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const timestamp = isoTimestamp(value.trim());

  if (!timestamp) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const timestampValue = timestampMs(timestamp);

  if (timestampValue === undefined || timestampValue > nowMs + 5 * 60 * 1000) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return timestamp;
}

async function reportExportCreateInputFromRequest(
  request: Request,
  now: Date
): Promise<WorkerReportExportCreateInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 2048) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 2048) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) =>
      key !== "format" &&
      key !== "periodEnd" &&
      key !== "periodStart" &&
      key !== "reportType"
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  assertNoOutboxSecretFields(
    parsed,
    () => new WorkerAuthorizationError(400, "invalid_request_body")
  );

  if (!enterpriseReportTypes.has(parsed.reportType as EnterpriseReportType)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!enterpriseReportFormats.has(parsed.format as EnterpriseReportFormat)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const nowMs = now.getTime();
  const periodStart = reportExportPeriodTimestamp(parsed.periodStart, nowMs);
  const periodEnd = reportExportPeriodTimestamp(parsed.periodEnd, nowMs);

  if (Boolean(periodStart) !== Boolean(periodEnd)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    periodStart &&
    periodEnd &&
    (timestampMs(periodStart) ?? Number.POSITIVE_INFINITY) >
      (timestampMs(periodEnd) ?? Number.NEGATIVE_INFINITY)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    format: parsed.format as EnterpriseReportFormat,
    ...(periodEnd ? { periodEnd } : {}),
    ...(periodStart ? { periodStart } : {}),
    reportType: parsed.reportType as EnterpriseReportType
  };
}

async function dataRetentionRunInputFromRequest(
  request: Request
): Promise<WorkerDataRetentionRunInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 2048) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 2048) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) => key !== "mode")
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  assertNoOutboxSecretFields(
    parsed,
    () => new WorkerAuthorizationError(400, "invalid_request_body")
  );

  if (!dataRetentionModes.has(parsed.mode as DataRetentionMode)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    mode: parsed.mode as DataRetentionMode
  };
}

async function dataSubjectRequestStatusInputFromRequest(
  request: Request
): Promise<WorkerDataSubjectRequestStatusInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const keys = Object.keys(parsed);

  if (keys.some((key) => key !== "status")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!dataSubjectRequestStatuses.has(parsed.status as DataSubjectRequestStatus)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    status: parsed.status as DataSubjectRequestStatus
  };
}

async function dataGovernanceHardeningInputFromRequest(
  request: Request
): Promise<WorkerDataGovernanceHardeningInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 2048) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 2048) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed) || Object.keys(parsed).some((key) => key !== "subjectRequestStatus")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  assertNoOutboxSecretFields(
    parsed,
    () => new WorkerAuthorizationError(400, "invalid_request_body")
  );

  if (parsed.subjectRequestStatus !== "fulfilled" && parsed.subjectRequestStatus !== "rejected") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    subjectRequestStatus: parsed.subjectRequestStatus
  };
}

function optionalTemplateGovernanceText(value: unknown, maxLength: number): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  if (
    typeof value !== "string" ||
    value.trim().length > maxLength ||
    !approvalSubmissionSafeTextPattern.test(value)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return value.trim();
}

function optionalTemplateGovernanceIdentifier(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  if (typeof value !== "string" || !workerPathParamPattern.test(value.trim())) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return value.trim();
}

function optionalTemplateGovernanceTags(value: unknown): string[] | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (!Array.isArray(value) || value.length > 12) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return value.map((tag) => {
    if (
      typeof tag !== "string" ||
      !tag.trim() ||
      tag.trim().length > 40 ||
      !approvalSubmissionSafeTextPattern.test(tag)
    ) {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }

    return tag.trim();
  });
}

function optionalTemplateGovernanceReviewDueAt(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  if (typeof value !== "string") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const parsed = isoTimestamp(value.trim());

  if (!parsed) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return parsed;
}

async function templateGovernanceInputFromRequest(
  request: Request
): Promise<WorkerTemplateGovernanceInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const allowedKeys = [
    "governanceNote",
    "governanceStatus",
    "lifecycleStatus",
    "organizationUnitId",
    "reviewDueAt",
    "tags",
    "visibility"
  ];
  const keys = Object.keys(parsed);

  if (keys.some((key) => !allowedKeys.includes(key))) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const input: WorkerTemplateGovernanceInput = {
    ...(templateGovernanceStatuses.has(parsed.governanceStatus as TemplateGovernanceStatus)
      ? { governanceStatus: parsed.governanceStatus as TemplateGovernanceStatus }
      : {}),
    ...(templateLifecycleStatuses.has(parsed.lifecycleStatus as TemplateLifecycleStatus)
      ? { lifecycleStatus: parsed.lifecycleStatus as TemplateLifecycleStatus }
      : {}),
    ...(templateVisibilities.has(parsed.visibility as TemplateVisibility)
      ? { visibility: parsed.visibility as TemplateVisibility }
      : {}),
    ...(optionalTemplateGovernanceIdentifier(parsed.organizationUnitId)
      ? { organizationUnitId: optionalTemplateGovernanceIdentifier(parsed.organizationUnitId) }
      : {}),
    ...(optionalTemplateGovernanceText(parsed.governanceNote, 500)
      ? { governanceNote: optionalTemplateGovernanceText(parsed.governanceNote, 500) }
      : {}),
    ...(optionalTemplateGovernanceReviewDueAt(parsed.reviewDueAt)
      ? { reviewDueAt: optionalTemplateGovernanceReviewDueAt(parsed.reviewDueAt) }
      : {}),
    ...(optionalTemplateGovernanceTags(parsed.tags)
      ? { tags: optionalTemplateGovernanceTags(parsed.tags) }
      : {})
  };

  if (
    (parsed.governanceStatus !== undefined && !input.governanceStatus) ||
    (parsed.lifecycleStatus !== undefined && !input.lifecycleStatus) ||
    (parsed.visibility !== undefined && !input.visibility)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const hasGovernanceChange =
    input.visibility !== undefined ||
    input.lifecycleStatus !== undefined ||
    input.governanceStatus !== undefined ||
    input.organizationUnitId !== undefined ||
    Boolean(input.governanceNote?.trim()) ||
    Boolean(input.tags?.length) ||
    input.reviewDueAt !== undefined;

  if (!hasGovernanceChange) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return input;
}

const templatePublishBodyKeys = new Set([
  "approvalId",
  "gradeBand",
  "organizationUnitId",
  "title",
  "visibility"
]);

async function templatePublishInputFromRequest(
  request: Request
): Promise<WorkerTemplatePublishInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  assertApprovalSubmissionKeys(parsed, templatePublishBodyKeys);

  const visibility = nonEmptyString(parsed.visibility);

  if (!visibility || !templateVisibilities.has(visibility as TemplateVisibility)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    approvalId: approvalSubmissionId(parsed.approvalId),
    gradeBand: approvalSubmissionText({
      maxLength: 120,
      value: parsed.gradeBand
    }),
    ...(approvalSubmissionOptionalId(parsed.organizationUnitId)
      ? { organizationUnitId: approvalSubmissionOptionalId(parsed.organizationUnitId) }
      : {}),
    title: approvalSubmissionText({
      maxLength: 180,
      value: parsed.title
    }),
    visibility: visibility as TemplateVisibility
  };
}

async function templateUseInputFromRequest(request: Request): Promise<WorkerTemplateUseInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 1024) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 1024) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const keys = Object.keys(parsed);

  if (keys.some((key) => key !== "useContext")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const useContext = parsed.useContext ?? "preview";

  if (!templateUseContexts.has(useContext as TemplateUseContext)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    useContext: useContext as TemplateUseContext
  };
}

function requiredTemplateVersionText(value: unknown, maxLength: number): string {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.trim().length > maxLength ||
    !approvalSubmissionSafeTextPattern.test(value)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return value.trim();
}

function optionalTemplateVersionText(value: unknown, maxLength: number): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  return requiredTemplateVersionText(value, maxLength);
}

function optionalTemplateVersionTags(value: unknown): string[] | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (!Array.isArray(value) || value.length > 24) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return value.map((tag) => requiredTemplateVersionText(tag, 60));
}

function optionalTemplateVersionReviewDueAt(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  if (typeof value !== "string") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const parsed = isoTimestamp(value.trim());

  if (!parsed) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return parsed;
}

async function templateVersionInputFromRequest(
  request: Request
): Promise<WorkerTemplateVersionCreationInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const allowedKeys = [
    "changeSummary",
    "governanceNote",
    "reviewDueAt",
    "tags",
    "title"
  ];

  if (Object.keys(parsed).some((key) => !allowedKeys.includes(key))) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    changeSummary: requiredTemplateVersionText(parsed.changeSummary, 500),
    ...(optionalTemplateVersionText(parsed.governanceNote, 500)
      ? { governanceNote: optionalTemplateVersionText(parsed.governanceNote, 500) }
      : {}),
    ...(optionalTemplateVersionReviewDueAt(parsed.reviewDueAt)
      ? { reviewDueAt: optionalTemplateVersionReviewDueAt(parsed.reviewDueAt) }
      : {}),
    ...(optionalTemplateVersionTags(parsed.tags)
      ? { tags: optionalTemplateVersionTags(parsed.tags) }
      : {}),
    ...(optionalTemplateVersionText(parsed.title, 120)
      ? { title: optionalTemplateVersionText(parsed.title, 120) }
      : {})
  };
}

async function templateRollbackInputFromRequest(
  request: Request
): Promise<WorkerTemplateRollbackInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const allowedKeys = ["rollbackNote", "versionId"];

  if (Object.keys(parsed).some((key) => !allowedKeys.includes(key))) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    ...(optionalTemplateVersionText(parsed.rollbackNote, 500)
      ? { rollbackNote: optionalTemplateVersionText(parsed.rollbackNote, 500) }
      : {}),
    versionId: requiredTemplateVersionText(parsed.versionId, 180)
  };
}

function templateAssignmentPayloadError(
  status: 400 | 401 | 403 | 404 | 409 | 503,
  code: string
): WorkerAuthorizationError {
  return new WorkerAuthorizationError(status, code);
}

function requiredTemplateAssignmentText(
  value: unknown,
  maxLength: number
): string {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.trim().length > maxLength ||
    !approvalSubmissionSafeTextPattern.test(value)
  ) {
    throw templateAssignmentPayloadError(400, "invalid_request_body");
  }

  return value.trim();
}

function optionalTemplateAssignmentText(
  value: unknown,
  maxLength: number
): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  return requiredTemplateAssignmentText(value, maxLength);
}

function optionalTemplateAssignmentBoolean(value: unknown): boolean | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (typeof value !== "boolean") {
    throw templateAssignmentPayloadError(400, "invalid_request_body");
  }

  return value;
}

function requiredTemplateAssignmentBoolean(value: unknown): boolean {
  if (typeof value !== "boolean") {
    throw templateAssignmentPayloadError(400, "invalid_request_body");
  }

  return value;
}

function templateAssignmentIdentifier(value: unknown): string {
  const candidate = requiredTemplateAssignmentText(value, 160);

  if (!workerPathParamPattern.test(candidate)) {
    throw templateAssignmentPayloadError(400, "invalid_request_body");
  }

  return candidate;
}

function optionalTemplateAssignmentIdentifier(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  return templateAssignmentIdentifier(value);
}

function templateAssignmentDueAt(value: unknown): string {
  if (typeof value !== "string") {
    throw templateAssignmentPayloadError(400, "invalid_request_body");
  }

  const parsed = isoTimestamp(value.trim());

  if (!parsed) {
    throw templateAssignmentPayloadError(400, "invalid_request_body");
  }

  return parsed;
}

async function templateAssignmentInputFromRequest(
  request: Request
): Promise<WorkerTemplateAssignmentInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw templateAssignmentPayloadError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw templateAssignmentPayloadError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw templateAssignmentPayloadError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw templateAssignmentPayloadError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw templateAssignmentPayloadError(400, "invalid_request_body");
  }

  const allowedKeys = [
    "attachRubric",
    "classroomId",
    "dueAt",
    "lmsIntegrationId",
    "publishImmediately",
    "syncToLms",
    "title"
  ];

  if (Object.keys(parsed).some((key) => !allowedKeys.includes(key))) {
    throw templateAssignmentPayloadError(400, "invalid_request_body");
  }

  const syncToLms = optionalTemplateAssignmentBoolean(parsed.syncToLms);
  const lmsIntegrationId = optionalTemplateAssignmentIdentifier(parsed.lmsIntegrationId);

  if (lmsIntegrationId && syncToLms !== true) {
    throw templateAssignmentPayloadError(400, "invalid_request_body");
  }

  return {
    attachRubric: requiredTemplateAssignmentBoolean(parsed.attachRubric),
    classroomId: templateAssignmentIdentifier(parsed.classroomId),
    dueAt: templateAssignmentDueAt(parsed.dueAt),
    ...(lmsIntegrationId ? { lmsIntegrationId } : {}),
    ...(optionalTemplateAssignmentBoolean(parsed.publishImmediately) !== undefined
      ? { publishImmediately: optionalTemplateAssignmentBoolean(parsed.publishImmediately) }
      : {}),
    ...(syncToLms !== undefined ? { syncToLms } : {}),
    ...(optionalTemplateAssignmentText(parsed.title, 120)
      ? { title: optionalTemplateAssignmentText(parsed.title, 120) }
      : {})
  };
}

function assignmentCreationPayloadError(
  status: 400 | 401 | 403 | 404 | 409 | 503,
  code: string
): WorkerAuthorizationError {
  return new WorkerAuthorizationError(status, code);
}

function assignmentCreationIdentifier(value: unknown): string {
  const candidate = requiredTemplateAssignmentText(value, 160);

  if (!workerPathParamPattern.test(candidate)) {
    throw assignmentCreationPayloadError(400, "invalid_request_body");
  }

  return candidate;
}

function optionalAssignmentCreationIdentifier(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  return assignmentCreationIdentifier(value);
}

function assignmentCreationDueAt(value: unknown): string {
  if (typeof value !== "string") {
    throw assignmentCreationPayloadError(400, "invalid_request_body");
  }

  const parsed = isoTimestamp(value.trim());

  if (!parsed) {
    throw assignmentCreationPayloadError(400, "invalid_request_body");
  }

  return parsed;
}

function assignmentCreationResourceType(value: unknown): string {
  const resourceType = requiredTemplateAssignmentText(value, 80).toLowerCase();

  if (!approvalSubmissionResourceTypes.has(resourceType)) {
    throw assignmentCreationPayloadError(400, "invalid_request_body");
  }

  return resourceType;
}

function assignmentCreationResource(value: unknown, resourceType: string): GeneratedResource {
  assertNoOutboxSecretFields(value, () => assignmentCreationPayloadError(400, "invalid_request_body"));

  let resource: GeneratedResource | undefined;

  try {
    resource = storedGeneratedResource(value);
  } catch {
    throw assignmentCreationPayloadError(400, "invalid_request_body");
  }

  if (!resource) {
    throw assignmentCreationPayloadError(400, "invalid_request_body");
  }

  const declaredResourceType = String(resource.resourceType).toLowerCase();
  const inputResourceType = String(resource.input?.resourceType ?? resource.resourceType).toLowerCase();
  const subject = String(resource.input?.subject ?? resource.subject).toLowerCase();
  const createdAtMs = Date.parse(resource.createdAt);

  if (
    declaredResourceType !== resourceType ||
    inputResourceType !== resourceType ||
    !approvalSubmissionSubjects.has(subject) ||
    !Number.isFinite(createdAtMs) ||
    createdAtMs > Date.now() + 300_000
  ) {
    throw assignmentCreationPayloadError(400, "invalid_request_body");
  }

  return resource;
}

async function assignmentCreationInputFromRequest(
  request: Request
): Promise<WorkerAssignmentCreationInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 65_536) {
    throw assignmentCreationPayloadError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw assignmentCreationPayloadError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 65_536) {
    throw assignmentCreationPayloadError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw assignmentCreationPayloadError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw assignmentCreationPayloadError(400, "invalid_request_body");
  }

  const allowedKeys = [
    "approvalId",
    "classroomId",
    "dueAt",
    "resource",
    "resourceType",
    "title"
  ];

  if (Object.keys(parsed).some((key) => !allowedKeys.includes(key))) {
    throw assignmentCreationPayloadError(400, "invalid_request_body");
  }

  const resourceType = assignmentCreationResourceType(parsed.resourceType);

  return {
    ...(optionalAssignmentCreationIdentifier(parsed.approvalId)
      ? { approvalId: optionalAssignmentCreationIdentifier(parsed.approvalId) }
      : {}),
    classroomId: assignmentCreationIdentifier(parsed.classroomId),
    dueAt: assignmentCreationDueAt(parsed.dueAt),
    resource: assignmentCreationResource(parsed.resource, resourceType),
    resourceType,
    title: requiredTemplateAssignmentText(parsed.title, 120)
  };
}

function assignmentRubricPayloadError(
  status: 400 | 401 | 403 | 404 | 409 | 503,
  code: string
): WorkerAuthorizationError {
  return new WorkerAuthorizationError(status, code);
}

function requiredAssignmentRubricText(value: unknown, maxLength: number): string {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.trim().length > maxLength ||
    !approvalSubmissionSafeTextPattern.test(value)
  ) {
    throw assignmentRubricPayloadError(400, "invalid_request_body");
  }

  return value.trim();
}

function optionalAssignmentRubricIdentifier(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  const candidate = requiredAssignmentRubricText(value, 80);

  if (!workerPathParamPattern.test(candidate)) {
    throw assignmentRubricPayloadError(400, "invalid_request_body");
  }

  return candidate;
}

function assignmentRubricStandardIds(value: unknown, maxLength: number): string[] {
  if (value === undefined) {
    return [];
  }

  if (!Array.isArray(value) || value.length > maxLength) {
    throw assignmentRubricPayloadError(400, "invalid_request_body");
  }

  return Array.from(
    new Set(
      value.map((item) => {
        const standardId = requiredAssignmentRubricText(item, 160);

        if (!workerPathParamPattern.test(standardId)) {
          throw assignmentRubricPayloadError(400, "invalid_request_body");
        }

        return standardId;
      })
    )
  );
}

function assignmentRubricCriterionInput(value: unknown): WorkerAssignmentRubricCriterionInput {
  if (
    !isRecord(value) ||
    Object.keys(value).some((key) =>
      key !== "description" &&
      key !== "id" &&
      key !== "label" &&
      key !== "maxScore" &&
      key !== "standardIds"
    )
  ) {
    throw assignmentRubricPayloadError(400, "invalid_request_body");
  }

  const maxScore = typeof value.maxScore === "number" ? value.maxScore : NaN;

  if (!Number.isInteger(maxScore) || maxScore < 1 || maxScore > 20) {
    throw assignmentRubricPayloadError(400, "invalid_request_body");
  }

  const id = optionalAssignmentRubricIdentifier(value.id);

  return {
    ...(id ? { id } : {}),
    description: requiredAssignmentRubricText(value.description, 300),
    label: requiredAssignmentRubricText(value.label, 80),
    maxScore,
    standardIds: assignmentRubricStandardIds(value.standardIds, 8).sort()
  };
}

async function assignmentRubricInputFromRequest(
  request: Request
): Promise<WorkerAssignmentRubricInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 8192) {
    throw assignmentRubricPayloadError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw assignmentRubricPayloadError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 8192) {
    throw assignmentRubricPayloadError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw assignmentRubricPayloadError(400, "invalid_request_body");
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) =>
      key !== "criteria" &&
      key !== "standardIds" &&
      key !== "title"
    )
  ) {
    throw assignmentRubricPayloadError(400, "invalid_request_body");
  }

  if (!Array.isArray(parsed.criteria) || parsed.criteria.length < 1 || parsed.criteria.length > 8) {
    throw assignmentRubricPayloadError(400, "invalid_request_body");
  }

  const criteria = parsed.criteria.map(assignmentRubricCriterionInput);
  const standardIds = Array.from(
    new Set([
      ...assignmentRubricStandardIds(parsed.standardIds, 12),
      ...criteria.flatMap((criterion) => criterion.standardIds)
    ])
  ).sort();

  return {
    criteria,
    standardIds,
    title: requiredAssignmentRubricText(parsed.title, 120)
  };
}

function assignmentDeliveryPayloadError(
  status: 400 | 401 | 403 | 404 | 409 | 503,
  code: string
): WorkerAuthorizationError {
  return new WorkerAuthorizationError(status, code);
}

function assignmentLmsSyncPayloadError(
  status: 400 | 401 | 403 | 404 | 409 | 503,
  code: string
): WorkerAuthorizationError {
  return new WorkerAuthorizationError(status, code);
}

function optionalAssignmentDeliveryNote(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  if (
    typeof value !== "string" ||
    value.trim().length > 500 ||
    !approvalSubmissionSafeTextPattern.test(value)
  ) {
    throw assignmentDeliveryPayloadError(400, "invalid_request_body");
  }

  return value.trim() || undefined;
}

async function assignmentDeliveryInputFromRequest(
  request: Request
): Promise<WorkerAssignmentDeliveryInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw assignmentLmsSyncPayloadError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw assignmentLmsSyncPayloadError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw assignmentLmsSyncPayloadError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw assignmentDeliveryPayloadError(400, "invalid_request_body");
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) => key !== "action" && key !== "note")
  ) {
    throw assignmentDeliveryPayloadError(400, "invalid_request_body");
  }

  if (
    parsed.action !== "publish" &&
    parsed.action !== "close" &&
    parsed.action !== "remind"
  ) {
    throw assignmentDeliveryPayloadError(400, "invalid_request_body");
  }

  const note = optionalAssignmentDeliveryNote(parsed.note);

  return {
    action: parsed.action,
    ...(note ? { note } : {})
  };
}

async function assignmentLmsSyncInputFromRequest(
  request: Request
): Promise<WorkerAssignmentLmsSyncInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw assignmentDeliveryPayloadError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw assignmentDeliveryPayloadError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw assignmentDeliveryPayloadError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw assignmentLmsSyncPayloadError(400, "invalid_request_body");
  }

  if (!isRecord(parsed) || Object.keys(parsed).some((key) => key !== "integrationId")) {
    throw assignmentLmsSyncPayloadError(400, "invalid_request_body");
  }

  const integrationId = nonEmptyString(parsed.integrationId);

  if (!integrationId || !workerPathParamPattern.test(integrationId)) {
    throw assignmentLmsSyncPayloadError(400, "invalid_request_body");
  }

  return {
    integrationId
  };
}

async function lmsSyncRetryInputFromRequest(request: Request): Promise<WorkerLmsSyncRetryInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw assignmentLmsSyncPayloadError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw assignmentLmsSyncPayloadError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw assignmentLmsSyncPayloadError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw assignmentLmsSyncPayloadError(400, "invalid_request_body");
  }

  if (!isRecord(parsed) || Object.keys(parsed).some((key) => key !== "integrationId")) {
    throw assignmentLmsSyncPayloadError(400, "invalid_request_body");
  }

  const integrationId = nonEmptyString(parsed.integrationId);

  if (parsed.integrationId !== undefined && (!integrationId || !workerPathParamPattern.test(integrationId))) {
    throw assignmentLmsSyncPayloadError(400, "invalid_request_body");
  }

  return integrationId ? { integrationId } : {};
}

function optionalLmsReadinessBoolean(value: unknown): boolean | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== "boolean") {
    throw assignmentLmsSyncPayloadError(400, "invalid_request_body");
  }

  return value;
}

async function lmsReadinessHardeningInputFromRequest(
  request: Request
): Promise<WorkerLmsReadinessHardeningInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw assignmentLmsSyncPayloadError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw assignmentLmsSyncPayloadError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw assignmentLmsSyncPayloadError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw assignmentLmsSyncPayloadError(400, "invalid_request_body");
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) =>
      key !== "completeChecklist" &&
      key !== "integrationId" &&
      key !== "note" &&
      key !== "retryFailedRuns" &&
      key !== "syncDeliveredAssignments"
    )
  ) {
    throw assignmentLmsSyncPayloadError(400, "invalid_request_body");
  }

  const integrationId = nonEmptyString(parsed.integrationId);

  if (parsed.integrationId !== undefined && (!integrationId || !workerPathParamPattern.test(integrationId))) {
    throw assignmentLmsSyncPayloadError(400, "invalid_request_body");
  }

  const completeChecklist = optionalLmsReadinessBoolean(parsed.completeChecklist);
  const retryFailedRuns = optionalLmsReadinessBoolean(parsed.retryFailedRuns);
  const syncDeliveredAssignments = optionalLmsReadinessBoolean(parsed.syncDeliveredAssignments);
  const note = optionalAssignmentDeliveryNote(parsed.note);

  if (
    completeChecklist !== true &&
    retryFailedRuns !== true &&
    syncDeliveredAssignments !== true &&
    !note
  ) {
    throw assignmentLmsSyncPayloadError(400, "invalid_request_body");
  }

  return {
    ...(completeChecklist !== undefined ? { completeChecklist } : {}),
    ...(integrationId ? { integrationId } : {}),
    ...(note ? { note } : {}),
    ...(retryFailedRuns !== undefined ? { retryFailedRuns } : {}),
    ...(syncDeliveredAssignments !== undefined ? { syncDeliveredAssignments } : {})
  };
}

function assignmentSubmissionPayloadError(
  status: 400 | 401 | 403 | 404 | 409 | 503,
  code: string
): WorkerAuthorizationError {
  return new WorkerAuthorizationError(status, code);
}

function assignmentSubmissionText(value: unknown, maxLength: number): string {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.trim().length > maxLength ||
    !approvalSubmissionSafeTextPattern.test(value)
  ) {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }

  return value.trim();
}

function assignmentSubmissionIdentifier(value: unknown): string {
  const candidate = assignmentSubmissionText(value, 160);

  if (!workerPathParamPattern.test(candidate)) {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }

  return candidate;
}

async function assignmentSubmissionInputFromRequest(
  request: Request
): Promise<WorkerAssignmentSubmissionInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 8192) {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 8192) {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) => key !== "responseText" && key !== "studentId")
  ) {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }

  return {
    responseText: assignmentSubmissionText(parsed.responseText, 4000),
    studentId: assignmentSubmissionIdentifier(parsed.studentId)
  };
}

function assignmentSubmissionReviewScore(value: unknown, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }

  return value;
}

function optionalAssignmentSubmissionReviewBoolean(value: unknown): boolean | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (typeof value !== "boolean") {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }

  return value;
}

function assignmentSubmissionReviewRubricScoreInput(
  value: unknown
): WorkerAssignmentSubmissionReviewRubricScoreInput {
  if (
    !isRecord(value) ||
    Object.keys(value).some((key) =>
      key !== "criterionId" &&
      key !== "feedback" &&
      key !== "score"
    )
  ) {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }

  const feedback = value.feedback === undefined ||
    value.feedback === null ||
    (typeof value.feedback === "string" && !value.feedback.trim())
    ? undefined
    : assignmentSubmissionText(value.feedback, 300);

  return {
    criterionId: assignmentSubmissionIdentifier(value.criterionId),
    ...(feedback ? { feedback } : {}),
    score: assignmentSubmissionReviewScore(value.score, 0, 100)
  };
}

async function assignmentSubmissionReviewInputFromRequest(
  request: Request
): Promise<WorkerAssignmentSubmissionReviewInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 8192) {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 8192) {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) =>
      key !== "feedback" &&
      key !== "maxScore" &&
      key !== "returnToStudent" &&
      key !== "rubricScores" &&
      key !== "score"
    )
  ) {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }

  const score = assignmentSubmissionReviewScore(parsed.score, 0, 100);
  const maxScore = assignmentSubmissionReviewScore(parsed.maxScore, 1, 100);

  if (score > maxScore) {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }

  if (parsed.rubricScores !== undefined) {
    if (!Array.isArray(parsed.rubricScores) || parsed.rubricScores.length > 8) {
      throw assignmentSubmissionPayloadError(400, "invalid_request_body");
    }
  }

  const rubricScores = Array.isArray(parsed.rubricScores)
    ? parsed.rubricScores.map(assignmentSubmissionReviewRubricScoreInput)
    : undefined;
  const returnToStudent = optionalAssignmentSubmissionReviewBoolean(parsed.returnToStudent);

  return {
    feedback: assignmentSubmissionText(parsed.feedback, 1200),
    maxScore,
    ...(returnToStudent !== undefined ? { returnToStudent } : {}),
    ...(rubricScores?.length ? { rubricScores } : {}),
    score
  };
}

async function policyViolationStatusInputFromRequest(
  request: Request
): Promise<WorkerPolicyViolationStatusInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const keys = Object.keys(parsed);

  if (keys.some((key) => key !== "status" && key !== "resolutionNote")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (parsed.status !== "acknowledged" && parsed.status !== "resolved") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const resolutionNote = parsed.resolutionNote;

  if (
    resolutionNote !== undefined &&
    (
      typeof resolutionNote !== "string" ||
      resolutionNote.trim().length > 500
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (parsed.status === "resolved" && (
    typeof resolutionNote !== "string" ||
    !resolutionNote.trim()
  )) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    ...(typeof resolutionNote === "string" && resolutionNote.trim()
      ? { resolutionNote: resolutionNote.trim() }
      : {}),
    status: parsed.status
  };
}

async function policyViolationWorkOrdersInputFromRequest(
  request: Request
): Promise<WorkerPolicyViolationWorkOrdersInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) => key !== "violationIds" && key !== "note")
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (parsed.violationIds !== undefined) {
    if (!Array.isArray(parsed.violationIds) || parsed.violationIds.length > 100) {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }
  }

  const violationIds = Array.isArray(parsed.violationIds)
    ? [...new Set(parsed.violationIds.map((value) => {
        if (typeof value !== "string") {
          throw new WorkerAuthorizationError(400, "invalid_request_body");
        }

        const trimmed = value.trim();

        if (!workerPathParamPattern.test(trimmed)) {
          throw new WorkerAuthorizationError(400, "invalid_request_body");
        }

        return trimmed;
      }))]
    : undefined;
  const note = launchWorkOrderUpdateSafeText(parsed.note, 500);

  return {
    ...(note ? { note } : {}),
    ...(violationIds?.length ? { violationIds } : {})
  };
}

async function policyReadinessHardeningInputFromRequest(
  request: Request
): Promise<WorkerPolicyReadinessHardeningInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed) || Object.keys(parsed).some((key) => key !== "note")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const note = launchWorkOrderUpdateSafeText(parsed.note, 500);

  return note ? { note } : {};
}

async function launchReadinessHardeningInputFromRequest(
  request: Request
): Promise<WorkerLaunchReadinessHardeningInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) => key !== "note" && key !== "activateBilling")
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  assertNoOutboxSecretFields(
    parsed,
    () => new WorkerAuthorizationError(400, "invalid_request_body")
  );

  if (
    parsed.activateBilling !== undefined &&
    typeof parsed.activateBilling !== "boolean"
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const note = launchWorkOrderUpdateSafeText(parsed.note, 800);

  return {
    ...(parsed.activateBilling === undefined
      ? {}
      : { activateBilling: parsed.activateBilling }),
    ...(note ? { note } : {})
  };
}

async function launchApprovalHardeningInputFromRequest(
  request: Request
): Promise<WorkerLaunchApprovalHardeningInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) =>
      key !== "note" &&
      key !== "activateBilling" &&
      key !== "acknowledgeWarnings" &&
      key !== "acknowledgeCriticalRisks"
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  assertNoOutboxSecretFields(
    parsed,
    () => new WorkerAuthorizationError(400, "invalid_request_body")
  );

  for (const key of ["activateBilling", "acknowledgeWarnings", "acknowledgeCriticalRisks"]) {
    if (parsed[key] !== undefined && typeof parsed[key] !== "boolean") {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }
  }

  const note = launchWorkOrderUpdateSafeText(parsed.note, 800);

  return {
    ...(typeof parsed.activateBilling === "boolean"
      ? { activateBilling: parsed.activateBilling }
      : {}),
    ...(typeof parsed.acknowledgeCriticalRisks === "boolean"
      ? { acknowledgeCriticalRisks: parsed.acknowledgeCriticalRisks }
      : {}),
    ...(typeof parsed.acknowledgeWarnings === "boolean"
      ? { acknowledgeWarnings: parsed.acknowledgeWarnings }
      : {}),
    ...(note ? { note } : {})
  };
}

async function adoptionReadinessHardeningInputFromRequest(
  request: Request
): Promise<WorkerAdoptionReadinessHardeningInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) =>
      key !== "note" &&
      key !== "activateBilling" &&
      key !== "acknowledgeWarnings" &&
      key !== "acknowledgeCriticalRisks" &&
      key !== "publishAssignments" &&
      key !== "completeTeacherEnablement" &&
      key !== "syncAssignmentsToLms" &&
      key !== "lmsIntegrationId"
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  assertNoOutboxSecretFields(
    parsed,
    () => new WorkerAuthorizationError(400, "invalid_request_body")
  );

  for (const key of [
    "activateBilling",
    "acknowledgeWarnings",
    "acknowledgeCriticalRisks",
    "publishAssignments",
    "completeTeacherEnablement",
    "syncAssignmentsToLms"
  ]) {
    if (parsed[key] !== undefined && typeof parsed[key] !== "boolean") {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }
  }

  const integrationId = nonEmptyString(parsed.lmsIntegrationId);

  if (
    parsed.lmsIntegrationId !== undefined &&
    (!integrationId || !workerPathParamPattern.test(integrationId))
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const note = launchWorkOrderUpdateSafeText(parsed.note, 800);

  return {
    ...(typeof parsed.activateBilling === "boolean"
      ? { activateBilling: parsed.activateBilling }
      : {}),
    ...(typeof parsed.acknowledgeCriticalRisks === "boolean"
      ? { acknowledgeCriticalRisks: parsed.acknowledgeCriticalRisks }
      : {}),
    ...(typeof parsed.acknowledgeWarnings === "boolean"
      ? { acknowledgeWarnings: parsed.acknowledgeWarnings }
      : {}),
    ...(typeof parsed.completeTeacherEnablement === "boolean"
      ? { completeTeacherEnablement: parsed.completeTeacherEnablement }
      : {}),
    ...(integrationId ? { lmsIntegrationId: integrationId } : {}),
    ...(note ? { note } : {}),
    ...(typeof parsed.publishAssignments === "boolean"
      ? { publishAssignments: parsed.publishAssignments }
      : {}),
    ...(typeof parsed.syncAssignmentsToLms === "boolean"
      ? { syncAssignmentsToLms: parsed.syncAssignmentsToLms }
      : {})
  };
}

async function renewalReadinessHardeningInputFromRequest(
  request: Request
): Promise<WorkerRenewalReadinessHardeningInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) =>
      key !== "note" &&
      key !== "activateBilling" &&
      key !== "acknowledgeWarnings" &&
      key !== "acknowledgeCriticalRisks" &&
      key !== "publishAssignments" &&
      key !== "completeTeacherEnablement" &&
      key !== "syncAssignmentsToLms" &&
      key !== "lmsIntegrationId" &&
      key !== "completeOpenWorkOrders" &&
      key !== "exportFormat"
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  assertNoOutboxSecretFields(
    parsed,
    () => new WorkerAuthorizationError(400, "invalid_request_body")
  );

  for (const key of [
    "activateBilling",
    "acknowledgeWarnings",
    "acknowledgeCriticalRisks",
    "publishAssignments",
    "completeTeacherEnablement",
    "syncAssignmentsToLms",
    "completeOpenWorkOrders"
  ]) {
    if (parsed[key] !== undefined && typeof parsed[key] !== "boolean") {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }
  }

  if (
    parsed.exportFormat !== undefined &&
    parsed.exportFormat !== "json" &&
    parsed.exportFormat !== "csv"
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const integrationId = nonEmptyString(parsed.lmsIntegrationId);

  if (
    parsed.lmsIntegrationId !== undefined &&
    (!integrationId || !workerPathParamPattern.test(integrationId))
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const note = launchWorkOrderUpdateSafeText(parsed.note, 800);

  return {
    ...(typeof parsed.activateBilling === "boolean"
      ? { activateBilling: parsed.activateBilling }
      : {}),
    ...(typeof parsed.acknowledgeCriticalRisks === "boolean"
      ? { acknowledgeCriticalRisks: parsed.acknowledgeCriticalRisks }
      : {}),
    ...(typeof parsed.acknowledgeWarnings === "boolean"
      ? { acknowledgeWarnings: parsed.acknowledgeWarnings }
      : {}),
    ...(typeof parsed.completeOpenWorkOrders === "boolean"
      ? { completeOpenWorkOrders: parsed.completeOpenWorkOrders }
      : {}),
    ...(typeof parsed.completeTeacherEnablement === "boolean"
      ? { completeTeacherEnablement: parsed.completeTeacherEnablement }
      : {}),
    ...(parsed.exportFormat ? { exportFormat: parsed.exportFormat as EnterpriseReportFormat } : {}),
    ...(integrationId ? { lmsIntegrationId: integrationId } : {}),
    ...(note ? { note } : {}),
    ...(typeof parsed.publishAssignments === "boolean"
      ? { publishAssignments: parsed.publishAssignments }
      : {}),
    ...(typeof parsed.syncAssignmentsToLms === "boolean"
      ? { syncAssignmentsToLms: parsed.syncAssignmentsToLms }
      : {})
  };
}

async function launchApprovalWorkOrdersInputFromRequest(
  request: Request
): Promise<WorkerLaunchApprovalWorkOrdersInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed) || Object.keys(parsed).some((key) => key !== "note")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const note = launchWorkOrderUpdateSafeText(parsed.note, 500);

  return {
    ...(note ? { note } : {})
  };
}
async function tenantLaunchActivationInputFromRequest(
  request: Request
): Promise<WorkerTenantLaunchActivationInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 2048) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 2048) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) => key !== "acknowledgeWarnings")
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    parsed.acknowledgeWarnings !== undefined &&
    typeof parsed.acknowledgeWarnings !== "boolean"
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    ...(typeof parsed.acknowledgeWarnings === "boolean"
      ? { acknowledgeWarnings: parsed.acknowledgeWarnings }
      : {})
  };
}

async function tenantLaunchSignOffInputFromRequest(
  request: Request
): Promise<WorkerTenantLaunchSignOffInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 2048) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 2048) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) =>
      key !== "acknowledgeWarnings" &&
      key !== "acknowledgeCriticalRisks" &&
      key !== "note"
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (typeof parsed.acknowledgeWarnings !== "boolean") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    parsed.acknowledgeCriticalRisks !== undefined &&
    typeof parsed.acknowledgeCriticalRisks !== "boolean"
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const note = launchWorkOrderUpdateSafeText(parsed.note, 800);

  return {
    ...(typeof parsed.acknowledgeCriticalRisks === "boolean"
      ? { acknowledgeCriticalRisks: parsed.acknowledgeCriticalRisks }
      : {}),
    acknowledgeWarnings: parsed.acknowledgeWarnings,
    ...(note ? { note } : {})
  };
}

async function districtLaunchUnitActionInputFromRequest(
  request: Request
): Promise<WorkerDistrictLaunchUnitActionInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    !isRecord(parsed) ||
    !Object.prototype.hasOwnProperty.call(parsed, "organizationUnitId") ||
    !Object.prototype.hasOwnProperty.call(parsed, "action") ||
    Object.keys(parsed).some(
      (key) => key !== "organizationUnitId" && key !== "action" && key !== "note"
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const organizationUnitId = typeof parsed.organizationUnitId === "string"
    ? parsed.organizationUnitId.trim()
    : "";

  if (!organizationUnitId || !workerPathParamPattern.test(organizationUnitId)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    typeof parsed.action !== "string" ||
    !districtLaunchUnitActions.has(parsed.action as WorkerDistrictLaunchUnitAction)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const note = launchWorkOrderUpdateSafeText(parsed.note, 500);

  return {
    action: parsed.action as WorkerDistrictLaunchUnitAction,
    ...(note ? { note } : {}),
    organizationUnitId
  };
}

function launchWorkOrderUpdateSafeText(
  value: unknown,
  maxLength: number
): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (typeof value !== "string") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const trimmed = value.trim();

  if (trimmed.length > maxLength || /[\u0000-\u001F\u007F]/.test(trimmed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return trimmed || undefined;
}

async function launchWorkOrderUpdateInputFromRequest(
  request: Request
): Promise<WorkerLaunchWorkOrderUpdateInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const keys = Object.keys(parsed);

  if (
    keys.some((key) =>
      key !== "status" &&
      key !== "priority" &&
      key !== "ownerUserId" &&
      key !== "ownerName" &&
      key !== "dueAt" &&
      key !== "note"
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    parsed.status === undefined &&
    parsed.priority === undefined &&
    parsed.ownerUserId === undefined &&
    parsed.dueAt === undefined
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    parsed.status !== undefined &&
    !launchWorkOrderStatuses.has(parsed.status as LaunchWorkOrderStatus)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    parsed.priority !== undefined &&
    !launchWorkOrderPriorities.has(parsed.priority as LaunchWorkOrderPriority)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const ownerUserId = launchWorkOrderUpdateSafeText(parsed.ownerUserId, 160);
  const ownerName = launchWorkOrderUpdateSafeText(parsed.ownerName, 160);
  const dueAt = parsed.dueAt === undefined
    ? undefined
    : optionalLaunchWorkOrderTimestamp(parsed.dueAt);
  const note = launchWorkOrderUpdateSafeText(parsed.note, 600);

  if (
    (parsed.ownerUserId !== undefined &&
      (!ownerUserId || !workerPathParamPattern.test(ownerUserId))) ||
    (parsed.ownerName !== undefined && !ownerName) ||
    (parsed.dueAt !== undefined && !dueAt)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    ...(dueAt ? { dueAt } : {}),
    ...(note ? { note } : {}),
    ...(ownerName ? { ownerName } : {}),
    ...(ownerUserId ? { ownerUserId } : {}),
    ...(parsed.priority ? { priority: parsed.priority as LaunchWorkOrderPriority } : {}),
    ...(parsed.status ? { status: parsed.status as LaunchWorkOrderStatus } : {})
  };
}

function incidentUpdateSafeText(
  value: unknown,
  maxLength: number
): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (typeof value !== "string") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const trimmed = value.trim();

  if (trimmed.length > maxLength || /[\u0000-\u001F\u007F]/.test(trimmed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return trimmed || undefined;
}

async function enterpriseIncidentUpdateInputFromRequest(input: {
  incidentId: string;
  request: Request;
}): Promise<WorkerEnterpriseIncidentUpdateInput> {
  const contentLength = input.request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = input.request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await input.request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const keys = Object.keys(parsed);

  if (
    keys.some((key) =>
      key !== "id" &&
      key !== "status" &&
      key !== "severity" &&
      key !== "ownerUserId" &&
      key !== "ownerName" &&
      key !== "runbookStepId" &&
      key !== "runbookStepStatus" &&
      key !== "evidence" &&
      key !== "note"
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const bodyId = incidentUpdateSafeText(parsed.id, 160);

  if (parsed.id !== undefined && (!bodyId || bodyId !== input.incidentId)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    parsed.status !== undefined &&
    !enterpriseIncidentStatuses.has(parsed.status as EnterpriseIncidentStatus)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    parsed.severity !== undefined &&
    !enterpriseIncidentSeverities.has(parsed.severity as EnterpriseIncidentSeverity)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    parsed.runbookStepStatus !== undefined &&
    !enterpriseIncidentRunbookStepStatuses.has(
      parsed.runbookStepStatus as EnterpriseIncidentRunbookStepStatus
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const ownerUserId = incidentUpdateSafeText(parsed.ownerUserId, 120);
  const ownerName = incidentUpdateSafeText(parsed.ownerName, 120);
  const runbookStepId = incidentUpdateSafeText(parsed.runbookStepId, 160);
  const evidence = incidentUpdateSafeText(parsed.evidence, 800);
  const note = incidentUpdateSafeText(parsed.note, 500);
  const hasRunbookStepId = Boolean(runbookStepId);
  const hasRunbookStepStatus = Boolean(parsed.runbookStepStatus);

  if (
    (parsed.ownerUserId !== undefined &&
      (!ownerUserId || !workerPathParamPattern.test(ownerUserId))) ||
    (parsed.ownerName !== undefined && !ownerName) ||
    (parsed.runbookStepId !== undefined &&
      (!runbookStepId || !workerPathParamPattern.test(runbookStepId))) ||
    hasRunbookStepId !== hasRunbookStepStatus
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    parsed.status === undefined &&
    parsed.severity === undefined &&
    parsed.ownerUserId === undefined &&
    parsed.ownerName === undefined &&
    !(hasRunbookStepId && hasRunbookStepStatus)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    ...(evidence ? { evidence } : {}),
    ...(note ? { note } : {}),
    ...(ownerName ? { ownerName } : {}),
    ...(ownerUserId ? { ownerUserId } : {}),
    ...(runbookStepId ? { runbookStepId } : {}),
    ...(parsed.runbookStepStatus
      ? { runbookStepStatus: parsed.runbookStepStatus as EnterpriseIncidentRunbookStepStatus }
      : {}),
    ...(parsed.severity ? { severity: parsed.severity as EnterpriseIncidentSeverity } : {}),
    ...(parsed.status ? { status: parsed.status as EnterpriseIncidentStatus } : {})
  };
}

async function enterpriseIncidentCreateInputFromRequest(
  request: Request
): Promise<WorkerEnterpriseIncidentCreateInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  assertNoOutboxSecretFields(parsed, () =>
    new WorkerAuthorizationError(400, "invalid_request_body")
  );

  const keys = Object.keys(parsed);

  if (
    keys.some((key) =>
      key !== "title" &&
      key !== "description" &&
      key !== "category" &&
      key !== "severity" &&
      key !== "impact" &&
      key !== "ownerRole" &&
      key !== "ownerUserId" &&
      key !== "sourceEntityType" &&
      key !== "sourceEntityId" &&
      key !== "createWorkOrder" &&
      key !== "note"
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const title = incidentUpdateSafeText(parsed.title, 160);
  const description = incidentUpdateSafeText(parsed.description, 1200);

  if (!title || title.length < 3 || !description || description.length < 8) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!enterpriseIncidentCategories.has(parsed.category as EnterpriseIncidentCategory)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!enterpriseIncidentSeverities.has(parsed.severity as EnterpriseIncidentSeverity)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    parsed.ownerRole !== undefined &&
    !enterpriseRoles.has(parsed.ownerRole as EnterpriseRole)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const ownerUserId = incidentUpdateSafeText(parsed.ownerUserId, 120);

  if (
    parsed.ownerUserId !== undefined &&
    (!ownerUserId || !workerPathParamPattern.test(ownerUserId))
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    parsed.createWorkOrder !== undefined &&
    typeof parsed.createWorkOrder !== "boolean"
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const impact = incidentUpdateSafeText(parsed.impact, 800);
  const sourceEntityType = incidentUpdateSafeText(parsed.sourceEntityType, 120);
  const sourceEntityId = incidentUpdateSafeText(parsed.sourceEntityId, 160);
  const note = incidentUpdateSafeText(parsed.note, 500);

  return {
    category: parsed.category as EnterpriseIncidentCategory,
    ...(parsed.createWorkOrder !== undefined
      ? { createWorkOrder: parsed.createWorkOrder }
      : {}),
    description,
    ...(impact ? { impact } : {}),
    ...(note ? { note } : {}),
    ...(parsed.ownerRole ? { ownerRole: parsed.ownerRole as EnterpriseRole } : {}),
    ...(ownerUserId ? { ownerUserId } : {}),
    severity: parsed.severity as EnterpriseIncidentSeverity,
    ...(sourceEntityId ? { sourceEntityId } : {}),
    ...(sourceEntityType ? { sourceEntityType } : {}),
    title
  };
}

async function launchWorkOrderSlaReviewInputFromRequest(
  request: Request
): Promise<WorkerLaunchWorkOrderSlaReviewInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const keys = Object.keys(parsed);

  if (
    keys.some((key) =>
      key !== "dueSoonHours" &&
      key !== "escalateOverdueHours" &&
      key !== "note"
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const dueSoonHours = parsed.dueSoonHours;
  const escalateOverdueHours = parsed.escalateOverdueHours;
  const note = launchWorkOrderUpdateSafeText(parsed.note, 500);

  if (
    (dueSoonHours !== undefined &&
      (typeof dueSoonHours !== "number" ||
        !Number.isInteger(dueSoonHours) ||
        dueSoonHours < 1 ||
        dueSoonHours > 168)) ||
    (escalateOverdueHours !== undefined &&
      (typeof escalateOverdueHours !== "number" ||
        !Number.isInteger(escalateOverdueHours) ||
        escalateOverdueHours < 1 ||
        escalateOverdueHours > 720)) ||
    (parsed.note !== undefined && typeof parsed.note !== "string")
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    ...(typeof dueSoonHours === "number" ? { dueSoonHours } : {}),
    ...(typeof escalateOverdueHours === "number" ? { escalateOverdueHours } : {}),
    ...(note ? { note } : {})
  };
}

async function launchSlaMonitorInputFromRequest(
  request: Request
): Promise<WorkerLaunchSlaMonitorInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const keys = Object.keys(parsed);

  if (keys.some((key) => key !== "trigger" && key !== "note")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const trigger = parsed.trigger;
  const note = launchWorkOrderUpdateSafeText(parsed.note, 500);

  if (
    (trigger !== undefined && trigger !== "manual" && trigger !== "scheduled") ||
    (parsed.note !== undefined && typeof parsed.note !== "string")
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    ...(note ? { note } : {}),
    ...(trigger ? { trigger: trigger as LaunchSlaMonitorTrigger } : {})
  };
}

const brandingTextPattern = /^[^\u0000-\u001F\u007F]*$/;
const brandingHexPattern = /^#[0-9a-f]{6}$/i;

function requiredBrandingText(value: unknown, minLength: number, maxLength: number): string {
  if (typeof value !== "string") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const text = value.trim();

  if (
    text.length < minLength ||
    text.length > maxLength ||
    !brandingTextPattern.test(text)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return text;
}

function optionalBrandingHttpsUrl(value: unknown): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (typeof value !== "string") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const raw = value.trim();

  if (!raw) {
    return undefined;
  }

  if (raw.length > 500) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let url: URL;

  try {
    url = new URL(raw);
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (url.protocol !== "https:") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  url.username = "";
  url.password = "";
  url.hash = "";

  return url.toString();
}

function requiredBrandingHex(value: unknown): string {
  if (typeof value !== "string") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const color = value.trim();

  if (!brandingHexPattern.test(color)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return color.toLowerCase();
}

function optionalBrandingHex(value: unknown, fallback: string): string {
  if (value === undefined || value === null) {
    return fallback;
  }

  if (typeof value !== "string") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const color = value.trim();

  if (!color) {
    return fallback;
  }

  if (!brandingHexPattern.test(color)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return color.toLowerCase();
}

async function schoolBrandingInputFromRequest(
  request: Request
): Promise<WorkerSchoolBrandingInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const allowedKeys = [
    "accentColor",
    "displayName",
    "footerNote",
    "logoUrl",
    "primaryColor",
    "secondaryColor"
  ];
  const keys = Object.keys(parsed);

  if (
    !keys.includes("displayName") ||
    !keys.includes("footerNote") ||
    !keys.includes("primaryColor") ||
    keys.some((key) => !allowedKeys.includes(key))
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const primaryColor = requiredBrandingHex(parsed.primaryColor);
  const logoUrl = optionalBrandingHttpsUrl(parsed.logoUrl);

  return {
    accentColor: optionalBrandingHex(
      parsed.accentColor,
      defaultSchoolBranding.accentColor ?? primaryColor
    ),
    displayName: requiredBrandingText(parsed.displayName, 2, 120),
    footerNote: requiredBrandingText(parsed.footerNote, 4, 240),
    ...(logoUrl ? { logoUrl } : {}),
    primaryColor,
    secondaryColor: optionalBrandingHex(
      parsed.secondaryColor,
      defaultSchoolBranding.secondaryColor ?? primaryColor
    )
  };
}

const workerWorkspaceModes = new Set<WorkerWorkspaceMode>([
  "teacher",
  "student",
  "school",
  "creator"
]);

function workerWorkspaceModeFromValue(value: unknown): WorkerWorkspaceMode {
  if (typeof value !== "string") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const mode = value.trim();

  if (!workerWorkspaceModes.has(mode as WorkerWorkspaceMode)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return mode as WorkerWorkspaceMode;
}

function optionalWorkerWorkspaceModeFromValue(value: unknown): WorkerWorkspaceMode | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  return workerWorkspaceModeFromValue(value);
}

async function workspaceModeInputFromRequest(
  request: Request
): Promise<WorkerWorkspaceModeInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 1024) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 1024) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const keys = Object.keys(parsed);

  if (keys.length !== 1 || !keys.includes("mode")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    mode: workerWorkspaceModeFromValue(parsed.mode)
  };
}

const workerPaperSizes = new Set<WorkerEnterprisePaperSize>(["letter", "a4"]);
const workerPdfThemes = new Set<WorkerEnterprisePdfTheme>([
  "clean",
  "kid_friendly",
  "low_ink"
]);

function tenantExportPolicyText(value: unknown, maxLength: number): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (typeof value !== "string") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const text = value.trim();

  if (text.length > maxLength || !brandingTextPattern.test(text)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return text || undefined;
}

async function tenantExportPolicyInputFromRequest(
  request: Request
): Promise<WorkerTenantExportPolicyInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const allowedKeys = [
    "allowTeacherPdfThemeOverride",
    "defaultPaperSize",
    "defaultPdfTheme",
    "forceSchoolBranding",
    "includeFooterNote",
    "includeTeacherReviewNote",
    "watermarkLabel"
  ];
  const requiredKeys = allowedKeys.filter((key) => key !== "watermarkLabel");
  const keys = Object.keys(parsed);

  if (
    requiredKeys.some((key) => !keys.includes(key)) ||
    keys.some((key) => !allowedKeys.includes(key))
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    !workerPaperSizes.has(parsed.defaultPaperSize as WorkerEnterprisePaperSize) ||
    !workerPdfThemes.has(parsed.defaultPdfTheme as WorkerEnterprisePdfTheme) ||
    typeof parsed.forceSchoolBranding !== "boolean" ||
    typeof parsed.allowTeacherPdfThemeOverride !== "boolean" ||
    typeof parsed.includeTeacherReviewNote !== "boolean" ||
    typeof parsed.includeFooterNote !== "boolean"
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const watermarkLabel = tenantExportPolicyText(parsed.watermarkLabel, 120);

  return {
    allowTeacherPdfThemeOverride: parsed.allowTeacherPdfThemeOverride,
    defaultPaperSize: parsed.defaultPaperSize as WorkerEnterprisePaperSize,
    defaultPdfTheme: parsed.defaultPdfTheme as WorkerEnterprisePdfTheme,
    forceSchoolBranding: parsed.forceSchoolBranding,
    includeFooterNote: parsed.includeFooterNote,
    includeTeacherReviewNote: parsed.includeTeacherReviewNote,
    ...(watermarkLabel ? { watermarkLabel } : {})
  };
}

const tenantSecurityEmailDomainPattern =
  /^(?!-)(?:[a-z0-9-]{1,63}\.)+[a-z]{2,63}$/;

function normalizeWorkerEmailDomains(domains: readonly unknown[]): string[] {
  return Array.from(
    new Set(
      domains
        .filter((domain): domain is string => typeof domain === "string")
        .map((domain) => domain.trim().toLowerCase().replace(/^@/, ""))
        .filter(Boolean)
    )
  );
}

function tenantSecurityText(value: unknown, maxLength: number): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (typeof value !== "string") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const text = value.trim();

  if (text.length > maxLength || !brandingTextPattern.test(text)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return text || undefined;
}

function tenantSecurityAllowedEmailDomains(value: unknown): string[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 12) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (value.some((domain) => typeof domain !== "string")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const domains = normalizeWorkerEmailDomains(value);

  if (
    domains.length < 1 ||
    domains.length > 12 ||
    domains.some(
      (domain) =>
        domain.length < 3 ||
        domain.length > 120 ||
        !tenantSecurityEmailDomainPattern.test(domain)
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return domains;
}

async function tenantSecurityPolicyInputFromRequest(
  request: Request
): Promise<WorkerTenantSecurityPolicyInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const allowedKeys = [
    "allowStudentSelfAccess",
    "allowedEmailDomains",
    "dataRetentionDays",
    "defaultTemplateVisibility",
    "legalHoldEnabled",
    "legalHoldReason",
    "requireApprovalBeforeSharing"
  ];
  const keys = Object.keys(parsed);

  if (
    !keys.includes("allowStudentSelfAccess") ||
    !keys.includes("allowedEmailDomains") ||
    !keys.includes("dataRetentionDays") ||
    !keys.includes("defaultTemplateVisibility") ||
    !keys.includes("legalHoldEnabled") ||
    !keys.includes("requireApprovalBeforeSharing") ||
    keys.some((key) => !allowedKeys.includes(key))
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    typeof parsed.allowStudentSelfAccess !== "boolean" ||
    typeof parsed.requireApprovalBeforeSharing !== "boolean" ||
    typeof parsed.legalHoldEnabled !== "boolean" ||
    typeof parsed.dataRetentionDays !== "number" ||
    !Number.isInteger(parsed.dataRetentionDays) ||
    parsed.dataRetentionDays < 30 ||
    parsed.dataRetentionDays > 2555 ||
    !templateVisibilities.has(parsed.defaultTemplateVisibility as TemplateVisibility)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const legalHoldReason = tenantSecurityText(parsed.legalHoldReason, 240);

  if (parsed.legalHoldEnabled && !legalHoldReason) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    allowStudentSelfAccess: parsed.allowStudentSelfAccess,
    allowedEmailDomains: tenantSecurityAllowedEmailDomains(parsed.allowedEmailDomains),
    dataRetentionDays: parsed.dataRetentionDays,
    defaultTemplateVisibility: parsed.defaultTemplateVisibility as TemplateVisibility,
    legalHoldEnabled: parsed.legalHoldEnabled,
    ...(legalHoldReason ? { legalHoldReason } : {}),
    requireApprovalBeforeSharing: parsed.requireApprovalBeforeSharing
  };
}

async function ssoConfigurationInputFromRequest(
  request: Request
): Promise<WorkerSsoConfiguration> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 2048) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 2048) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const allowedKeys = [
    "provider",
    "status",
    "enforcedForStaff",
    "enforcedForStudents"
  ];
  const keys = Object.keys(parsed);

  if (
    !keys.includes("provider") ||
    !keys.includes("status") ||
    !keys.includes("enforcedForStaff") ||
    !keys.includes("enforcedForStudents") ||
    keys.some((key) => !allowedKeys.includes(key))
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    !workerSsoProviders.has(parsed.provider as WorkerSsoProvider) ||
    !enterpriseTenantSsoStatuses.has(parsed.status as EnterpriseTenantSsoStatus) ||
    typeof parsed.enforcedForStaff !== "boolean" ||
    typeof parsed.enforcedForStudents !== "boolean"
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    provider: parsed.provider as WorkerSsoProvider,
    status: parsed.status as EnterpriseTenantSsoStatus,
    enforcedForStaff: parsed.enforcedForStaff,
    enforcedForStudents: parsed.enforcedForStudents
  };
}

const workerSsoEmailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const workerSsoDomainPattern =
  /^(?!-)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const workerSsoSafeTextPattern = /^[^\u0000-\u001F\u007F]*$/;

function workerSsoSafeText(value: unknown, maxLength: number): string {
  if (typeof value !== "string") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const text = value.trim();

  if (text.length > maxLength || !workerSsoSafeTextPattern.test(text)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return text;
}

function workerSsoClaimValue(value: unknown): WorkerSsoClaimValue {
  if (typeof value === "string") {
    return workerSsoSafeText(value, 500);
  }

  if (Array.isArray(value)) {
    if (value.length > 50) {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }

    return value.map((item) => workerSsoSafeText(item, 500));
  }

  if (typeof value === "boolean") {
    return value;
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  throw new WorkerAuthorizationError(400, "invalid_request_body");
}

function workerSsoClaims(value: unknown): Record<string, WorkerSsoClaimValue> {
  if (!isRecord(value)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const entries = Object.entries(value);

  if (entries.length > 50) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const claims: Record<string, WorkerSsoClaimValue> = {};

  for (const [rawKey, rawValue] of entries) {
    const key = workerSsoSafeText(rawKey, 120);

    if (!key) {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }

    claims[key] = workerSsoClaimValue(rawValue);
  }

  return claims;
}

async function evaluateSsoClaimsInputFromRequest(
  request: Request
): Promise<WorkerEvaluateSsoClaimsInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 32_768) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 32_768) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(rawBody) as unknown;
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const keys = Object.keys(parsed);

  if (
    !keys.includes("claims") ||
    !keys.includes("email") ||
    keys.some((key) => key !== "claims" && key !== "email")
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const email = workerSsoSafeText(parsed.email, 254).toLowerCase();

  if (!workerSsoEmailPattern.test(email)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    claims: workerSsoClaims(parsed.claims),
    email
  };
}

function workerShouldRequireSsoJwt(input: {
  config: ApiWorkerConfig;
  env: ApiWorkerBindings;
}): boolean {
  return (
    boolEnabled(input.env.REQUIRE_ENTERPRISE_SSO_JWT, false) ||
    input.config.isProduction
  );
}

async function createSsoSessionInputFromRequest(
  request: Request
): Promise<WorkerSsoSessionRequestInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 36_864) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 36_864) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(rawBody || "{}") as unknown;
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const allowedKeys = new Set(["claims", "deviceName", "email", "idToken", "name"]);
  const keys = Object.keys(parsed);

  if (keys.some((key) => !allowedKeys.has(key))) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const idToken = workerSsoJwtProof(
    typeof parsed.idToken === "string" ? parsed.idToken : undefined,
    (status, code) => new WorkerAuthorizationError(status, code)
  );
  const email = parsed.email === undefined
    ? undefined
    : workerSsoSafeText(parsed.email, 160).toLowerCase();

  if (!idToken && (!email || !workerSsoEmailPattern.test(email))) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const deviceName = parsed.deviceName === undefined
    ? "SSO browser"
    : workerSsoSafeText(parsed.deviceName, 100);

  if (!deviceName) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const name = parsed.name === undefined
    ? undefined
    : workerSsoOptionalSafeText(parsed.name, 100);

  return {
    claims: parsed.claims === undefined ? {} : workerSsoClaims(parsed.claims),
    deviceName,
    ...(email ? { email } : {}),
    ...(idToken ? { idToken } : {}),
    ...(name ? { name } : {})
  };
}

async function resolveWorkerSsoSessionInput(input: {
  config: ApiWorkerConfig;
  env: ApiWorkerBindings;
  parsedInput: WorkerSsoSessionRequestInput;
  request: Request;
  tenantExternalKey: string;
}): Promise<WorkerCreateSsoSessionInput> {
  const createSsoJwtError = (status: 401 | 503, code: string) =>
    new WorkerAuthorizationError(status, code);
  const token = workerSsoJwtBearerToken(input.request, createSsoJwtError) ??
    workerSsoJwtProof(input.request.headers.get("X-Digentra-SSO-JWT") ?? undefined, createSsoJwtError) ??
    input.parsedInput.idToken;

  if (!token) {
    if (workerShouldRequireSsoJwt({ config: input.config, env: input.env })) {
      throw new WorkerAuthorizationError(401, "sso_jwt_required");
    }

    if (!input.parsedInput.email) {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }

    return {
      claims: input.parsedInput.claims,
      deviceName: input.parsedInput.deviceName,
      email: input.parsedInput.email,
      ...(input.parsedInput.name ? { name: input.parsedInput.name } : {})
    };
  }

  const payload = await verifyWorkerSsoJwt({
    createError: createSsoJwtError,
    env: input.env,
    expectedTenantId: input.tenantExternalKey,
    token
  });
  const email = workerSsoEmailFromPayload({
    createError: createSsoJwtError,
    env: input.env,
    payload
  });
  const name = workerSsoNameFromPayload({
    createError: createSsoJwtError,
    email,
    env: input.env,
    payload
  });

  return {
    claims: workerSsoJwtClaimsFromPayload(payload),
    deviceName: input.parsedInput.deviceName,
    email,
    ...(name ? { name } : {})
  };
}

function workerSsoOptionalSafeText(
  value: unknown,
  maxLength: number
): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  const text = workerSsoSafeText(value, maxLength);

  return text || undefined;
}

function workerSsoClaimMappingId(value: unknown): string | undefined {
  const id = workerSsoOptionalSafeText(value, 120);

  if (!id) {
    return undefined;
  }

  if (id.length < 3 || !/^[A-Za-z0-9_.:-]+$/.test(id)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return id;
}

function workerSsoClaimMappingStatus(
  value: unknown
): WorkerSsoClaimMappingInput["status"] {
  if (value === "enabled" || value === "disabled") {
    return value;
  }

  throw new WorkerAuthorizationError(400, "invalid_request_body");
}

function workerSsoClaimMappingMatchType(
  value: unknown
): WorkerSsoClaimMappingInput["matchType"] {
  if (value === "email_domain" || value === "group" || value === "claim") {
    return value;
  }

  throw new WorkerAuthorizationError(400, "invalid_request_body");
}

function workerSsoClaimMappingRoles(
  value: unknown,
  allowStudentAccess: boolean
): EnterpriseRole[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 6) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const roles = value.map((role) => {
    if (typeof role !== "string" || !enterpriseRoles.has(role as EnterpriseRole)) {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }

    return role as EnterpriseRole;
  });

  if (new Set(roles).size !== roles.length) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return workerSsoAssignedRoles(roles, allowStudentAccess);
}

function workerSsoClaimMappingMatchValue(input: {
  matchType: WorkerSsoClaimMappingInput["matchType"];
  value: unknown;
}): string {
  const matchValue = workerSsoSafeText(input.value, 500);

  if (!matchValue) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (input.matchType !== "email_domain") {
    return matchValue;
  }

  const domain = workerSsoDomain(matchValue);

  if (!domain || !workerSsoDomainPattern.test(domain)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return domain;
}

async function ssoClaimMappingInputFromRequest(
  request: Request
): Promise<WorkerSsoClaimMappingInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 8192) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 8192) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(rawBody) as unknown;
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const allowedKeys = new Set([
    "allowStudentAccess",
    "assignedRoles",
    "claimKey",
    "id",
    "matchType",
    "matchValue",
    "organizationUnitId",
    "status"
  ]);
  const keys = Object.keys(parsed);

  if (
    !keys.includes("assignedRoles") ||
    !keys.includes("matchType") ||
    !keys.includes("matchValue") ||
    !keys.includes("status") ||
    keys.some((key) => !allowedKeys.has(key))
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const allowStudentAccess = parsed.allowStudentAccess === undefined
    ? false
    : parsed.allowStudentAccess;

  if (typeof allowStudentAccess !== "boolean") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const matchType = workerSsoClaimMappingMatchType(parsed.matchType);
  const claimKey = matchType === "email_domain"
    ? undefined
    : workerSsoOptionalSafeText(parsed.claimKey, 120);
  const id = workerSsoClaimMappingId(parsed.id);
  const organizationUnitId = workerSsoClaimMappingId(parsed.organizationUnitId);

  if (matchType === "claim" && !claimKey) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    allowStudentAccess,
    assignedRoles: workerSsoClaimMappingRoles(parsed.assignedRoles, allowStudentAccess),
    ...(claimKey ? { claimKey } : {}),
    ...(id ? { id } : {}),
    matchType,
    matchValue: workerSsoClaimMappingMatchValue({
      matchType,
      value: parsed.matchValue
    }),
    ...(organizationUnitId ? { organizationUnitId } : {}),
    status: workerSsoClaimMappingStatus(parsed.status)
  };
}

function workerSsoProvider(value: unknown): WorkerSsoProvider | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  if (typeof value === "string" && workerSsoProviders.has(value as WorkerSsoProvider)) {
    return value as WorkerSsoProvider;
  }

  throw new WorkerAuthorizationError(400, "invalid_request_body");
}

function workerOptionalSsoDomain(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  const rawDomain = workerSsoSafeText(value, 120);
  const domain = workerSsoDomain(rawDomain);

  if (!domain || !workerSsoDomainPattern.test(domain)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return domain;
}

function workerSsoHardeningAdminGroup(value: unknown): string | undefined {
  const group = workerSsoOptionalSafeText(value, 160);

  if (!group) {
    return undefined;
  }

  if (group.length < 3) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return group;
}

async function hardenSsoReadinessInputFromRequest(
  request: Request
): Promise<WorkerHardenSsoReadinessInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const allowedKeys = new Set([
    "adminGroup",
    "organizationUnitId",
    "provider",
    "staffEmailDomain"
  ]);
  const keys = Object.keys(parsed);

  if (keys.some((key) => !allowedKeys.has(key))) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const provider = workerSsoProvider(parsed.provider);
  const staffEmailDomain = workerOptionalSsoDomain(parsed.staffEmailDomain);
  const adminGroup = workerSsoHardeningAdminGroup(parsed.adminGroup);
  const organizationUnitId = workerSsoClaimMappingId(parsed.organizationUnitId);

  return {
    ...(adminGroup ? { adminGroup } : {}),
    ...(organizationUnitId ? { organizationUnitId } : {}),
    ...(provider ? { provider } : {}),
    ...(staffEmailDomain ? { staffEmailDomain } : {})
  };
}


function workerIdpDirectoryAdapter(value: unknown): WorkerIdpDirectoryAdapter | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  if (typeof value === "string" && workerIdpDirectoryAdapters.has(value as WorkerIdpDirectoryAdapter)) {
    return value as WorkerIdpDirectoryAdapter;
  }

  throw new WorkerAuthorizationError(400, "invalid_request_body");
}

function workerIdpDirectoryProviderName(value: unknown): string | undefined {
  const providerName = workerSsoOptionalSafeText(value, 160);

  if (!providerName) {
    return undefined;
  }

  if (providerName.length < 3) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return providerName;
}

async function hardenIdpDirectoryReadinessInputFromRequest(
  request: Request
): Promise<WorkerHardenIdpDirectoryReadinessInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const allowedKeys = new Set([
    "adminGroup",
    "adapter",
    "organizationUnitId",
    "providerName",
    "staffEmailDomain"
  ]);

  if (Object.keys(parsed).some((key) => !allowedKeys.has(key))) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  assertNoOutboxSecretFields(
    parsed,
    () => new WorkerAuthorizationError(400, "invalid_request_body")
  );

  const adminGroup = workerSsoHardeningAdminGroup(parsed.adminGroup);
  const adapter = workerIdpDirectoryAdapter(parsed.adapter);
  const organizationUnitId = workerSsoClaimMappingId(parsed.organizationUnitId);
  const providerName = workerIdpDirectoryProviderName(parsed.providerName);
  const staffEmailDomain = workerOptionalSsoDomain(parsed.staffEmailDomain);

  return {
    ...(adminGroup ? { adminGroup } : {}),
    ...(adapter ? { adapter } : {}),
    ...(organizationUnitId ? { organizationUnitId } : {}),
    ...(providerName ? { providerName } : {}),
    ...(staffEmailDomain ? { staffEmailDomain } : {})
  };
}

function workerIdpDirectoryRequiredProviderName(value: unknown): string {
  const providerName = workerIdpDirectoryProviderName(value);

  if (!providerName) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return providerName;
}

function workerIdpDirectorySyncMode(value: unknown): IdpDirectorySyncMode {
  if (value === "dry_run" || value === "apply") {
    return value;
  }

  throw new WorkerAuthorizationError(400, "invalid_request_body");
}

function workerIdpDirectorySyncTrigger(value: unknown): "manual" | "scheduled" | "webhook" | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  if (value === "manual" || value === "scheduled" || value === "webhook") {
    return value;
  }

  throw new WorkerAuthorizationError(400, "invalid_request_body");
}

function workerIdpDirectoryUserStatus(value: unknown): WorkerIdpDirectoryUserRow["status"] {
  if (value === "active" || value === "suspended" || value === "deleted") {
    return value;
  }

  throw new WorkerAuthorizationError(400, "invalid_request_body");
}

function workerIdpDirectoryUserGroups(value: unknown): string[] {
  if (value === undefined) {
    return [];
  }

  if (!Array.isArray(value) || value.length > 50) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return Array.from(new Set(value.map((item) => {
    const group = workerSsoSafeText(item, 160);

    if (!group) {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }

    return group;
  })));
}

function workerIdpDirectoryUserRow(value: unknown): WorkerIdpDirectoryUserRow {
  if (!isRecord(value)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const allowedKeys = new Set([
    "claims",
    "email",
    "externalId",
    "groups",
    "name",
    "organizationUnitId",
    "status"
  ]);

  if (Object.keys(value).some((key) => !allowedKeys.has(key))) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  assertNoOutboxSecretFields(
    value,
    () => new WorkerAuthorizationError(400, "invalid_request_body")
  );

  const email = workerSsoSafeText(value.email, 254).toLowerCase();

  if (!workerSsoEmailPattern.test(email)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const externalId = workerSsoOptionalSafeText(value.externalId, 160);
  const name = workerSsoOptionalSafeText(value.name, 100);
  const organizationUnitId = workerSsoClaimMappingId(value.organizationUnitId);
  const claims = value.claims === undefined ? undefined : workerSsoClaims(value.claims);

  return {
    ...(claims ? { claims } : {}),
    email,
    ...(externalId ? { externalId } : {}),
    groups: workerIdpDirectoryUserGroups(value.groups),
    ...(name ? { name } : {}),
    ...(organizationUnitId ? { organizationUnitId } : {}),
    status: workerIdpDirectoryUserStatus(value.status)
  };
}

async function runIdpDirectorySyncInputFromRequest(
  request: Request
): Promise<WorkerRunIdpDirectorySyncInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 131_072) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 131_072) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(rawBody) as unknown;
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const allowedKeys = new Set([
    "adapter",
    "deprovisionMissingUsers",
    "jobId",
    "mode",
    "providerName",
    "trigger",
    "users"
  ]);
  const keys = Object.keys(parsed);

  if (
    !keys.includes("providerName") ||
    !keys.includes("mode") ||
    !keys.includes("users") ||
    keys.some((key) => !allowedKeys.has(key))
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  assertNoOutboxSecretFields(
    parsed,
    () => new WorkerAuthorizationError(400, "invalid_request_body")
  );

  if (!Array.isArray(parsed.users) || parsed.users.length < 1 || parsed.users.length > 500) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const deprovisionMissingUsers = parsed.deprovisionMissingUsers === undefined
    ? undefined
    : parsed.deprovisionMissingUsers;

  if (
    deprovisionMissingUsers !== undefined &&
    typeof deprovisionMissingUsers !== "boolean"
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const adapter = workerIdpDirectoryAdapter(parsed.adapter);
  const jobId = workerSsoClaimMappingId(parsed.jobId);
  const trigger = workerIdpDirectorySyncTrigger(parsed.trigger);

  return {
    ...(adapter ? { adapter } : {}),
    ...(deprovisionMissingUsers !== undefined ? { deprovisionMissingUsers } : {}),
    ...(jobId ? { jobId } : {}),
    mode: workerIdpDirectorySyncMode(parsed.mode),
    providerName: workerIdpDirectoryRequiredProviderName(parsed.providerName),
    ...(trigger ? { trigger } : {}),
    users: parsed.users.map(workerIdpDirectoryUserRow)
  };
}

function workerIdpDirectorySyncJobId(value: unknown): string | undefined {
  const id = workerSsoOptionalSafeText(value, 160);

  if (!id) {
    return undefined;
  }

  if (!/^[A-Za-z0-9_.:-]+$/.test(id)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return id;
}

function workerRosterSyncFrequency(value: unknown): WorkerRosterSyncFrequency {
  const candidate = nonEmptyString(value);

  if (candidate && workerRosterSyncFrequencies.has(candidate as WorkerRosterSyncFrequency)) {
    return candidate as WorkerRosterSyncFrequency;
  }

  throw new WorkerAuthorizationError(400, "invalid_request_body");
}

function workerOptionalIsoTimestampInput(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  const timestamp = isoTimestamp(value);

  if (!timestamp) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return timestamp;
}

function workerOptionalIdpWebhookSecret(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  const secret = workerSsoSafeText(value, 200);

  if (secret.length < 12) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return secret;
}

async function idpDirectorySyncJobInputFromRequest(
  request: Request
): Promise<WorkerUpsertIdpDirectorySyncJobInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 131_072) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 131_072) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(rawBody) as unknown;
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const allowedKeys = new Set([
    "adapter",
    "deprovisionMissingUsers",
    "enabled",
    "frequency",
    "id",
    "mode",
    "nextRunAt",
    "providerName",
    "sampleUsers",
    "webhookEnabled",
    "webhookSecret"
  ]);
  const keys = Object.keys(parsed);

  if (
    !keys.includes("enabled") ||
    !keys.includes("frequency") ||
    !keys.includes("mode") ||
    !keys.includes("providerName") ||
    !keys.includes("sampleUsers") ||
    keys.some((key) => !allowedKeys.has(key))
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (typeof parsed.enabled !== "boolean") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const deprovisionMissingUsers = parsed.deprovisionMissingUsers === undefined
    ? undefined
    : parsed.deprovisionMissingUsers;
  const webhookEnabled = parsed.webhookEnabled === undefined
    ? undefined
    : parsed.webhookEnabled;

  if (
    (deprovisionMissingUsers !== undefined && typeof deprovisionMissingUsers !== "boolean") ||
    (webhookEnabled !== undefined && typeof webhookEnabled !== "boolean")
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    !Array.isArray(parsed.sampleUsers) ||
    parsed.sampleUsers.length < 1 ||
    parsed.sampleUsers.length > 500
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const adapter = workerIdpDirectoryAdapter(parsed.adapter);
  const id = workerIdpDirectorySyncJobId(parsed.id);
  const nextRunAt = workerOptionalIsoTimestampInput(parsed.nextRunAt);
  const webhookSecret = workerOptionalIdpWebhookSecret(parsed.webhookSecret);

  return {
    ...(adapter ? { adapter } : {}),
    ...(deprovisionMissingUsers !== undefined ? { deprovisionMissingUsers } : {}),
    enabled: parsed.enabled,
    frequency: workerRosterSyncFrequency(parsed.frequency),
    ...(id ? { id } : {}),
    mode: workerIdpDirectorySyncMode(parsed.mode),
    ...(nextRunAt ? { nextRunAt } : {}),
    providerName: workerIdpDirectoryRequiredProviderName(parsed.providerName),
    sampleUsers: parsed.sampleUsers.map(workerIdpDirectoryUserRow),
    ...(webhookEnabled !== undefined ? { webhookEnabled } : {}),
    ...(webhookSecret ? { webhookSecret } : {})
  };
}

async function runIdpDirectorySyncJobInputFromRequest(
  request: Request,
  jobIdParam: string
): Promise<WorkerRunIdpDirectorySyncJobInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown = {};

  if (rawBody.trim()) {
    try {
      parsed = JSON.parse(rawBody) as unknown;
    } catch {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const keys = Object.keys(parsed);

  if (keys.some((key) => key !== "trigger")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const jobId = workerIdpDirectorySyncJobId(jobIdParam);
  const trigger = workerIdpDirectorySyncTrigger(parsed.trigger);

  if (!jobId || trigger === "webhook") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    jobId,
    ...(trigger ? { trigger } : {})
  };
}

async function runIdpDirectoryWebhookInputFromRequest(
  request: Request,
  jobIdParam: string
): Promise<WorkerRunIdpDirectoryWebhookInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 131_072) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const timestamp = requiredWorkerSignedWebhookHeader(
    request,
    "x-digentra-idp-timestamp",
    workerSignedWebhookTimestampPattern,
    "idp_directory_webhook_timestamp_header_required",
    "idp_directory_webhook_timestamp_invalid",
    (status, code) => new WorkerAuthorizationError(status, code)
  );
  const signature = requiredWorkerSignedWebhookHeader(
    request,
    "x-digentra-idp-signature",
    workerSignedWebhookSignaturePattern,
    "idp_directory_webhook_signature_header_required",
    "idp_directory_webhook_signature_invalid",
    (status, code) => new WorkerAuthorizationError(status, code)
  );
  const rawBody = await request.text();

  if (rawBody.length > 131_072) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(rawBody) as unknown;
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const keys = Object.keys(parsed);
  const allowedKeys = new Set(["deprovisionMissingUsers", "users"]);

  if (
    !keys.includes("users") ||
    keys.some((key) => !allowedKeys.has(key)) ||
    (parsed.deprovisionMissingUsers !== undefined &&
      typeof parsed.deprovisionMissingUsers !== "boolean")
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!Array.isArray(parsed.users) || parsed.users.length < 1 || parsed.users.length > 500) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const jobId = workerIdpDirectorySyncJobId(jobIdParam);

  if (!jobId) {
    throw new WorkerAuthorizationError(400, "invalid_path_parameter");
  }

  return {
    ...(parsed.deprovisionMissingUsers !== undefined
      ? { deprovisionMissingUsers: parsed.deprovisionMissingUsers }
      : {}),
    jobId,
    signature,
    timestamp,
    users: parsed.users.map(workerIdpDirectoryUserRow)
  };
}

function retryIdpDirectoryEventInputFromRequest(
  eventIdParam: string
): WorkerRetryIdpDirectoryEventInput {
  const eventId = workerPathParam(eventIdParam);

  if (!eventId.startsWith("idp_event_")) {
    throw new WorkerAuthorizationError(400, "invalid_path_parameter");
  }

  return { eventId };
}

function nextWorkerRosterSyncRunAt(
  frequency: WorkerRosterSyncFrequency,
  from: Date
): string | undefined {
  if (frequency === "manual") {
    return undefined;
  }

  const next = new Date(from.getTime());

  if (frequency === "hourly") {
    next.setHours(next.getHours() + 1);
  } else if (frequency === "daily") {
    next.setDate(next.getDate() + 1);
  } else {
    next.setDate(next.getDate() + 7);
  }

  return next.toISOString();
}

function canonicalWorkerJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalWorkerJson).join(",")}]`;
  }

  if (isRecord(value)) {
    return `{${Object.keys(value)
      .filter((key) => value[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalWorkerJson(value[key])}`)
      .join(",")}}`;
  }

  return JSON.stringify(value);
}



const tenantPlanBillingEmailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function tenantPlanBillingEmail(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  if (typeof value !== "string") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const email = value.trim().toLowerCase();

  if (
    email.length > 160 ||
    !brandingTextPattern.test(email) ||
    !tenantPlanBillingEmailPattern.test(email)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return email;
}

function tenantPlanRenewalAt(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || !value.includes("T")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const timestamp = isoTimestamp(value);

  if (!timestamp) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return timestamp;
}

function tenantPlanLimit(value: unknown, max: number): number {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > max
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return value;
}

async function tenantPlanInputFromRequest(
  request: Request
): Promise<WorkerTenantPlanUpdateInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const allowedKeys = [
    "billingEmail",
    "billingStatus",
    "plan",
    "renewalAt",
    "seatLimit",
    "studentLimit"
  ];
  const keys = Object.keys(parsed);

  if (
    !keys.includes("billingStatus") ||
    !keys.includes("plan") ||
    !keys.includes("renewalAt") ||
    !keys.includes("seatLimit") ||
    !keys.includes("studentLimit") ||
    keys.some((key) => !allowedKeys.includes(key))
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    !workerTenantPlans.has(parsed.plan as WorkerTenantPlan) ||
    !workerBillingStatuses.has(parsed.billingStatus as WorkerBillingStatus)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const billingEmail = tenantPlanBillingEmail(parsed.billingEmail);

  return {
    ...(billingEmail ? { billingEmail } : {}),
    billingStatus: parsed.billingStatus as WorkerBillingStatus,
    plan: parsed.plan as WorkerTenantPlan,
    renewalAt: tenantPlanRenewalAt(parsed.renewalAt),
    seatLimit: tenantPlanLimit(parsed.seatLimit, 200000),
    studentLimit: tenantPlanLimit(parsed.studentLimit, 5000000)
  };
}

const organizationUnitDomainPattern =
  /^(?!-)(?:[a-z0-9-]{1,63}\.)+[a-z]{2,63}$/;

function organizationUnitSafeText(
  value: unknown,
  minLength: number,
  maxLength: number
): string {
  if (typeof value !== "string") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const text = value.trim();

  if (
    text.length < minLength ||
    text.length > maxLength ||
    !brandingTextPattern.test(text)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return text;
}

function organizationUnitOptionalDomain(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  if (typeof value !== "string") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const domain = value.trim().toLowerCase().replace(/^@+/, "");

  if (
    domain.length > 120 ||
    !brandingTextPattern.test(domain) ||
    !organizationUnitDomainPattern.test(domain)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return domain;
}

function organizationUnitStringList(input: {
  itemMaxLength: number;
  maxItems: number;
  minItems?: number;
  value: unknown;
}): string[] {
  if (!Array.isArray(input.value) || input.value.length > input.maxItems) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const values = Array.from(
    new Set(
      input.value.map((item) =>
        organizationUnitSafeText(item, 1, input.itemMaxLength)
      )
    )
  );

  if (values.length < (input.minItems ?? 0)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return values;
}

function organizationUnitLimit(value: unknown, max: number): number {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > max
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return value;
}

async function organizationUnitUpdateInputFromRequest(
  request: Request
): Promise<WorkerOrganizationUnitUpdateInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 8192) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 8192) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const allowedKeys = [
    "adminUserIds",
    "domain",
    "gradeBands",
    "name",
    "parentId",
    "status",
    "studentLimit",
    "teacherSeatLimit",
    "type"
  ];
  const keys = Object.keys(parsed);

  if (
    !keys.includes("name") ||
    !keys.includes("type") ||
    !keys.includes("gradeBands") ||
    !keys.includes("teacherSeatLimit") ||
    !keys.includes("studentLimit") ||
    keys.some((key) => !allowedKeys.includes(key))
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!organizationUnitTypes.has(parsed.type as OrganizationUnitType)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const status = parsed.status ?? "implementation";

  if (!organizationUnitStatuses.has(status as OrganizationUnitStatus)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const parentId =
    parsed.parentId === undefined || parsed.parentId === null || parsed.parentId === ""
      ? undefined
      : organizationUnitSafeText(parsed.parentId, 1, 160);

  if (parentId && !workerPathParamPattern.test(parentId)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const domain = organizationUnitOptionalDomain(parsed.domain);

  return {
    adminUserIds: organizationUnitStringList({
      itemMaxLength: 80,
      maxItems: 100,
      value: parsed.adminUserIds ?? []
    }),
    ...(domain ? { domain } : {}),
    gradeBands: organizationUnitStringList({
      itemMaxLength: 40,
      maxItems: 12,
      minItems: 1,
      value: parsed.gradeBands
    }),
    name: organizationUnitSafeText(parsed.name, 2, 120),
    ...(parentId ? { parentId } : {}),
    status: status as OrganizationUnitStatus,
    studentLimit: organizationUnitLimit(parsed.studentLimit, 500000),
    teacherSeatLimit: organizationUnitLimit(parsed.teacherSeatLimit, 20000),
    type: parsed.type as OrganizationUnitType
  };
}

const workerCompliancePolicyIdPattern = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,159}$/;

function validatedCompliancePolicyRuleId(value: string | undefined): string | undefined {
  const id = value?.trim();

  return id && workerCompliancePolicyIdPattern.test(id) ? id : undefined;
}

function compliancePolicyString(
  value: unknown,
  maxLength: number
): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (typeof value !== "string") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const text = value.trim();

  if (text.length > maxLength || !brandingTextPattern.test(text)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return text || undefined;
}

function compliancePolicyEffectiveAt(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  if (typeof value !== "string" || !value.includes("T")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const timestamp = isoTimestamp(value);

  if (!timestamp) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return timestamp;
}

function compliancePolicyOrganizationUnitIds(value: unknown): string[] | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (!Array.isArray(value) || value.length > 100) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const ids = Array.from(
    new Set(
      value.map((item) => {
        if (typeof item !== "string") {
          throw new WorkerAuthorizationError(400, "invalid_request_body");
        }

        const id = item.trim();

        if (
          !id ||
          id.length > 120 ||
          !workerCompliancePolicyIdPattern.test(id)
        ) {
          throw new WorkerAuthorizationError(400, "invalid_request_body");
        }

        return id;
      })
    )
  );

  return ids.length ? ids : undefined;
}

function compliancePolicyRollbackVersion(value: unknown): number | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return value;
}

async function compliancePolicyRuleInputFromRequest(input: {
  policyId: string;
  request: Request;
}): Promise<WorkerCompliancePolicyRuleInput> {
  const contentLength = input.request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = input.request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await input.request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const allowedKeys = [
    "approvalStatus",
    "changeSummary",
    "effect",
    "effectiveAt",
    "organizationUnitIds",
    "rollbackVersion",
    "severity",
    "status"
  ];
  const keys = Object.keys(parsed);

  if (
    !keys.includes("effect") ||
    !keys.includes("severity") ||
    !keys.includes("status") ||
    keys.some((key) => !allowedKeys.includes(key))
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    !policyRuleStatuses.has(parsed.status as PolicyRuleStatus) ||
    !policyRuleEffects.has(parsed.effect as PolicyRuleEffect) ||
    !policySeverities.has(parsed.severity as PolicySeverity) ||
    (
      parsed.approvalStatus !== undefined &&
      !policyRuleApprovalStatuses.has(parsed.approvalStatus as PolicyRuleApprovalStatus)
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const approvalStatus = parsed.approvalStatus as PolicyRuleApprovalStatus | undefined;
  const changeSummary = compliancePolicyString(parsed.changeSummary, 500);
  const effectiveAt = compliancePolicyEffectiveAt(parsed.effectiveAt);
  const organizationUnitIds = compliancePolicyOrganizationUnitIds(
    parsed.organizationUnitIds
  );
  const rollbackVersion = compliancePolicyRollbackVersion(parsed.rollbackVersion);

  return {
    ...(approvalStatus ? { approvalStatus } : {}),
    ...(changeSummary ? { changeSummary } : {}),
    effect: parsed.effect as PolicyRuleEffect,
    ...(effectiveAt ? { effectiveAt } : {}),
    id: input.policyId,
    ...(organizationUnitIds ? { organizationUnitIds } : {}),
    ...(rollbackVersion ? { rollbackVersion } : {}),
    severity: parsed.severity as PolicySeverity,
    status: parsed.status as PolicyRuleStatus
  };
}

async function customerSuccessMilestoneInputFromRequest(input: {
  milestoneId: string;
  request: Request;
}): Promise<WorkerCustomerSuccessMilestoneInput> {
  const contentLength = input.request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 2048) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = input.request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await input.request.text();

  if (rawBody.length > 2048) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const allowedKeys = ["note", "status"];
  const keys = Object.keys(parsed);

  if (
    !keys.includes("status") ||
    keys.some((key) => !allowedKeys.includes(key)) ||
    !customerSuccessMilestoneStatuses.has(
      parsed.status as WorkerCustomerSuccessMilestoneStatus
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const note = compliancePolicyString(parsed.note, 500);

  return {
    id: input.milestoneId,
    ...(note ? { note } : {}),
    status: parsed.status as WorkerCustomerSuccessMilestoneStatus
  };
}

function validatedCustomerSuccessMilestoneId(value: string | undefined): string | undefined {
  try {
    const milestoneId = workerPathParam(value);

    return milestoneId.includes("..") ? undefined : milestoneId;
  } catch {
    return undefined;
  }
}

async function launchOperationsPolicyInputFromRequest(
  request: Request
): Promise<WorkerLaunchOperationsPolicyInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const allowedKeys = [
    "autoReviewEnabled",
    "dueSoonHours",
    "escalateOverdueHours",
    "notifyOnDueSoon",
    "notifyOnOverdue"
  ];
  const keys = Object.keys(parsed);

  if (keys.length !== allowedKeys.length || keys.some((key) => !allowedKeys.includes(key))) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const dueSoonHours = parsed.dueSoonHours;
  const escalateOverdueHours = parsed.escalateOverdueHours;

  if (
    typeof parsed.autoReviewEnabled !== "boolean" ||
    typeof parsed.notifyOnDueSoon !== "boolean" ||
    typeof parsed.notifyOnOverdue !== "boolean" ||
    typeof dueSoonHours !== "number" ||
    !Number.isInteger(dueSoonHours) ||
    dueSoonHours < 1 ||
    dueSoonHours > 168 ||
    typeof escalateOverdueHours !== "number" ||
    !Number.isInteger(escalateOverdueHours) ||
    escalateOverdueHours < 1 ||
    escalateOverdueHours > 720
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    autoReviewEnabled: parsed.autoReviewEnabled,
    dueSoonHours,
    escalateOverdueHours,
    notifyOnDueSoon: parsed.notifyOnDueSoon,
    notifyOnOverdue: parsed.notifyOnOverdue
  };
}

function curriculumStandardSafeText(
  value: unknown,
  maxLength: number
): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const trimmed = value.trim();

  if (
    !trimmed ||
    trimmed.length > maxLength ||
    /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(trimmed)
  ) {
    return undefined;
  }

  return trimmed;
}

function normalizeCurriculumStandardCode(code: string): string {
  return code.trim().toUpperCase();
}

async function curriculumStandardInputFromRequest(
  request: Request
): Promise<WorkerCurriculumStandardInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 8192) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 8192) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const keys = Object.keys(parsed);

  if (
    keys.some((key) =>
      key !== "code" &&
      key !== "description" &&
      key !== "gradeBand" &&
      key !== "strand" &&
      key !== "subject"
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const code = curriculumStandardSafeText(parsed.code, 80);
  const description = curriculumStandardSafeText(parsed.description, 1000);
  const gradeBand = curriculumStandardSafeText(parsed.gradeBand, 80);
  const strand = parsed.strand === undefined
    ? undefined
    : curriculumStandardSafeText(parsed.strand, 120);
  const subject = curriculumStandardSafeText(parsed.subject, 80);

  if (
    !code ||
    !workerPathParamPattern.test(code) ||
    !description ||
    !gradeBand ||
    (parsed.strand !== undefined && !strand) ||
    !subject ||
    !curriculumStandardSubjects.has(subject)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    code: normalizeCurriculumStandardCode(code),
    description,
    gradeBand,
    ...(strand ? { strand } : {}),
    subject
  };
}

function normalizeWorkerRolePermissions(
  permissions: EnterprisePermission[]
): EnterprisePermission[] {
  return Array.from(new Set(permissions));
}

async function rolePermissionsInputFromRequest(
  request: Request
): Promise<WorkerRolePermissionsInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed) || Object.keys(parsed).some((key) => key !== "permissions")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    !Array.isArray(parsed.permissions) ||
    parsed.permissions.length < 1 ||
    parsed.permissions.length > 20
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const permissions = parsed.permissions.map((permission) => {
    const candidate = nonEmptyString(permission);

    if (!candidate || !enterprisePermissions.has(candidate as EnterprisePermission)) {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }

    return candidate as EnterprisePermission;
  });
  const normalized = normalizeWorkerRolePermissions(permissions);

  if (!normalized.length) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    permissions: normalized
  };
}

async function userRolesInputFromRequest(
  request: Request
): Promise<WorkerUserRolesInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed) || Object.keys(parsed).some((key) => key !== "roles")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!Array.isArray(parsed.roles) || parsed.roles.length < 1 || parsed.roles.length > 6) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const roles = parsed.roles.map((role) => {
    const candidate = nonEmptyString(role);

    if (!candidate || !enterpriseRoles.has(candidate as EnterpriseRole)) {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }

    return candidate as EnterpriseRole;
  });

  return {
    roles
  };
}

async function userDeprovisionInputFromRequest(
  request: Request
): Promise<WorkerDeprovisionUserInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) => key !== "reason" && key !== "userType")
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const reason = nonEmptyString(parsed.reason);

  if (!reason || reason.length < 3 || reason.length > 500) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (parsed.userType !== "teacher" && parsed.userType !== "student") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    reason,
    userType: parsed.userType
  };
}

function workerInvitationEmail(value: unknown): string {
  const email = nonEmptyString(value)?.toLowerCase();

  if (
    !email ||
    email.length > 160 ||
    !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return email;
}

function workerInvitationOptionalText(
  value: unknown,
  maxLength: number
): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  const text = nonEmptyString(value);

  if (!text || text.length > maxLength) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return text;
}

function workerInvitationInputRoles(value: unknown): EnterpriseRole[] {
  const rawRoles = value === undefined ? ["teacher"] : value;

  if (!Array.isArray(rawRoles) || rawRoles.length < 1 || rawRoles.length > 4) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const roles = rawRoles.map((role) => {
    const candidate = nonEmptyString(role);

    if (!candidate || !workerEnterpriseInvitationRoles.has(candidate as EnterpriseRole)) {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }

    return candidate as EnterpriseRole;
  });

  return Array.from(new Set(roles));
}

async function createEnterpriseInvitationInputFromRequest(
  request: Request
): Promise<WorkerCreateEnterpriseInvitationInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 8192) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 8192) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) =>
      key !== "email" &&
      key !== "expiresInDays" &&
      key !== "name" &&
      key !== "organizationUnitId" &&
      key !== "roles"
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const expiresInDays = parsed.expiresInDays === undefined ? 7 : parsed.expiresInDays;

  if (
    typeof expiresInDays !== "number" ||
    !Number.isInteger(expiresInDays) ||
    expiresInDays < 1 ||
    expiresInDays > 30
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const organizationUnitId = workerInvitationOptionalText(parsed.organizationUnitId, 160);
  const name = workerInvitationOptionalText(parsed.name, 100);

  if (organizationUnitId && !workerPathParamPattern.test(organizationUnitId)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    email: workerInvitationEmail(parsed.email),
    expiresInDays,
    ...(name ? { name } : {}),
    ...(organizationUnitId ? { organizationUnitId } : {}),
    roles: workerInvitationInputRoles(parsed.roles)
  };
}

async function acceptEnterpriseInvitationInputFromRequest(
  request: Request
): Promise<WorkerAcceptEnterpriseInvitationInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) =>
      key !== "acceptanceCode" &&
      key !== "deviceName" &&
      key !== "invitationId"
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const invitationId = workerPathParam(nonEmptyString(parsed.invitationId));
  const acceptanceCode = nonEmptyString(parsed.acceptanceCode);
  const deviceName = nonEmptyString(parsed.deviceName) ?? "New staff device";

  if (
    !acceptanceCode ||
    acceptanceCode.length < 4 ||
    acceptanceCode.length > 40 ||
    !/^[A-Za-z0-9_-]+$/.test(acceptanceCode)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (deviceName.length < 2 || deviceName.length > 120 || /[\r\n\t]/.test(deviceName)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    acceptanceCode,
    deviceName,
    invitationId
  };
}

function workerTeacherSeatName(value: unknown): string {
  const name = nonEmptyString(value);

  if (!name || name.length < 2 || name.length > 120) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return name;
}

function workerTeacherSeatEmail(value: unknown): string {
  const email = nonEmptyString(value)?.toLowerCase();

  if (
    !email ||
    email.length > 254 ||
    !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return email;
}

function workerTeacherSeatInputRoles(value: unknown): EnterpriseRole[] {
  const rawRoles = value === undefined ? ["teacher"] : value;

  if (!Array.isArray(rawRoles) || rawRoles.length < 1 || rawRoles.length > 6) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const roles = rawRoles.map((role) => {
    const candidate = nonEmptyString(role);

    if (!candidate || !enterpriseRoles.has(candidate as EnterpriseRole)) {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }

    return candidate as EnterpriseRole;
  });

  return normalizeWorkerStaffRoles(roles, false);
}

function workerClassroomName(value: unknown): string {
  const name = nonEmptyString(value);

  if (!name || name.length < 2 || name.length > 120) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return name;
}

function workerClassroomGradeLevel(value: unknown): string {
  const gradeLevel = nonEmptyString(value);

  if (!gradeLevel || gradeLevel.length > 40) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return gradeLevel;
}

function workerClassroomIdentifier(value: unknown): string {
  const identifier = nonEmptyString(value);

  if (!identifier || identifier.length > 160 || !workerPathParamPattern.test(identifier)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return identifier;
}

function workerClassroomStudentCount(value: unknown): number {
  if (value === undefined) {
    return 0;
  }

  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 0 ||
    value > 5000
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return value;
}

function workerClassroomSubjectFocus(value: unknown): string[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 8) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const subjects = value.map((item) => {
    const subject = nonEmptyString(item);

    if (!subject || !workerClassroomSubjects.has(subject)) {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }

    return subject;
  });

  return Array.from(new Set(subjects));
}

async function createTeacherSeatInputFromRequest(
  request: Request
): Promise<WorkerCreateTeacherSeatInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 8192) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 8192) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) =>
      key !== "email" &&
      key !== "name" &&
      key !== "organizationUnitId" &&
      key !== "roles"
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const organizationUnitId = workerInvitationOptionalText(parsed.organizationUnitId, 160);

  if (organizationUnitId && !workerPathParamPattern.test(organizationUnitId)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    email: workerTeacherSeatEmail(parsed.email),
    name: workerTeacherSeatName(parsed.name),
    ...(organizationUnitId ? { organizationUnitId } : {}),
    roles: workerTeacherSeatInputRoles(parsed.roles)
  };
}

async function createClassroomInputFromRequest(
  request: Request
): Promise<WorkerCreateClassroomInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 8192) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 8192) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) =>
      key !== "gradeLevel" &&
      key !== "name" &&
      key !== "organizationUnitId" &&
      key !== "studentCount" &&
      key !== "subjectFocus" &&
      key !== "teacherId"
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const organizationUnitId = parsed.organizationUnitId === undefined
    ? undefined
    : workerClassroomIdentifier(parsed.organizationUnitId);

  return {
    gradeLevel: workerClassroomGradeLevel(parsed.gradeLevel),
    name: workerClassroomName(parsed.name),
    ...(organizationUnitId ? { organizationUnitId } : {}),
    studentCount: workerClassroomStudentCount(parsed.studentCount),
    subjectFocus: workerClassroomSubjectFocus(parsed.subjectFocus),
    teacherId: workerClassroomIdentifier(parsed.teacherId)
  };
}

function workerStudentName(value: unknown): string {
  const name = nonEmptyString(value);

  if (!name || name.length < 2 || name.length > 120) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return name;
}

function workerStudentGradeLevel(value: unknown): string {
  const gradeLevel = nonEmptyString(value);

  if (!gradeLevel || gradeLevel.length > 40) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return gradeLevel;
}

function workerStudentIdentifier(value: unknown): string {
  const identifier = nonEmptyString(value);

  if (!identifier || identifier.length > 160 || !workerPathParamPattern.test(identifier)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return identifier;
}

async function createStudentInputFromRequest(
  request: Request
): Promise<WorkerCreateStudentInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 8192) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 8192) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) =>
      key !== "classroomId" &&
      key !== "gradeLevel" &&
      key !== "name" &&
      key !== "organizationUnitId"
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const organizationUnitId = parsed.organizationUnitId === undefined
    ? undefined
    : workerStudentIdentifier(parsed.organizationUnitId);

  return {
    classroomId: workerStudentIdentifier(parsed.classroomId),
    gradeLevel: workerStudentGradeLevel(parsed.gradeLevel),
    name: workerStudentName(parsed.name),
    ...(organizationUnitId ? { organizationUnitId } : {})
  };
}

function normalizeWorkerStaffRoles(
  roles: EnterpriseRole[],
  allowOwner: boolean
): EnterpriseRole[] {
  const normalized = Array.from(new Set(roles)).filter((role) => role !== "student");

  if (!normalized.length) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!allowOwner && normalized.includes("owner")) {
    throw new WorkerAuthorizationError(409, "owner_role_not_assignable");
  }

  return normalized;
}

function accessReviewIsoInput(value: unknown): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  const candidate = nonEmptyString(value);
  const timestamp = candidate ? timestampMs(candidate) : undefined;

  if (!candidate || timestamp === undefined) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return new Date(timestamp).toISOString();
}

async function accessReviewCreationInputFromRequest(
  request: Request
): Promise<WorkerAccessReviewCreationInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 2048) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 2048) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) => key !== "periodStart" && key !== "periodEnd")
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const periodStart = accessReviewIsoInput(parsed.periodStart);
  const periodEnd = accessReviewIsoInput(parsed.periodEnd);

  if (
    periodStart &&
    periodEnd &&
    new Date(periodStart).getTime() > new Date(periodEnd).getTime()
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    ...(periodEnd ? { periodEnd } : {}),
    ...(periodStart ? { periodStart } : {})
  };
}

async function accessReviewCompletionInputFromRequest(
  request: Request
): Promise<WorkerAccessReviewCompletionInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 65_536) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 65_536) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) => key !== "completionNote" && key !== "resolvedFindingIds")
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    parsed.completionNote !== undefined &&
    typeof parsed.completionNote !== "string"
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const completionNote = nonEmptyString(parsed.completionNote);

  if (!completionNote || completionNote.length < 3 || completionNote.length > 800) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (parsed.resolvedFindingIds === undefined) {
    return { completionNote };
  }

  if (!Array.isArray(parsed.resolvedFindingIds) || parsed.resolvedFindingIds.length > 200) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const resolvedFindingIds = Array.from(new Set(parsed.resolvedFindingIds.map((id) => {
    const candidate = nonEmptyString(id);

    if (!candidate || candidate.length > 140 || !workerPathParamPattern.test(candidate)) {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }

    return candidate;
  })));

  return {
    completionNote,
    resolvedFindingIds
  };
}

async function accessReviewHardeningInputFromRequest(
  request: Request
): Promise<WorkerAccessReviewHardeningInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) =>
      key !== "completionNote" && key !== "periodEnd" && key !== "periodStart"
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const periodStart = accessReviewIsoInput(parsed.periodStart);
  const periodEnd = accessReviewIsoInput(parsed.periodEnd);

  if (
    periodStart &&
    periodEnd &&
    new Date(periodStart).getTime() > new Date(periodEnd).getTime()
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const completionNote = nonEmptyString(parsed.completionNote);

  if (
    parsed.completionNote !== undefined &&
    completionNote &&
    (completionNote.length < 3 || completionNote.length > 800)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    ...(completionNote ? { completionNote } : {}),
    ...(periodEnd ? { periodEnd } : {}),
    ...(periodStart ? { periodStart } : {})
  };
}

async function emptyJsonObjectInputFromRequest(request: Request): Promise<void> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 1024) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 1024 || !rawBody.trim()) {
    return;
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(rawBody) as unknown;
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed) || Object.keys(parsed).length > 0) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }
}

function workerPathParam(value: string | undefined): string {
  const trimmed = value?.trim() ?? "";

  if (!workerPathParamPattern.test(trimmed)) {
    throw new WorkerAuthorizationError(400, "invalid_path_parameter");
  }

  return trimmed;
}

function workerRolePathParam(value: string | undefined): EnterpriseRole {
  const role = workerPathParam(value);

  if (!enterpriseRoles.has(role as EnterpriseRole)) {
    throw new WorkerAuthorizationError(400, "invalid_path_parameter");
  }

  return role as EnterpriseRole;
}

function aiOutboxEventStatusQueryParam(
  params: URLSearchParams
): EnterpriseOutboxEventStatus | undefined {
  if (params.getAll("status").length > 1) {
    throw new WorkerAuthorizationError(400, "invalid_query_parameter");
  }

  const value = params.get("status")?.trim();

  if (!value) {
    return undefined;
  }

  if (!enterpriseOutboxEventStatuses.has(value as EnterpriseOutboxEventStatus)) {
    throw new WorkerAuthorizationError(400, "invalid_query_parameter");
  }

  return value as EnterpriseOutboxEventStatus;
}

function aiOutboxEventsFiltersFromRequest(request: Request): AiOutboxEventsFilter {
  const params = new URL(request.url).searchParams;

  return {
    limit: boundedIntegerQueryParam(params, "limit", 1, 100),
    status: aiOutboxEventStatusQueryParam(params)
  };
}

function boundedIntegerBodyField(
  body: Record<string, unknown>,
  key: string,
  fallback: number,
  min: number,
  max: number
): number {
  const value = body[key];

  if (value === undefined || value === null) {
    return fallback;
  }

  const parsed = typeof value === "number" && Number.isFinite(value)
    ? value
    : typeof value === "string" && value.trim()
      ? Number(value)
      : Number.NaN;

  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return parsed;
}

async function aiOutboxClaimInputFromRequest(request: Request): Promise<AiOutboxClaimInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 2048) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!request.body) {
    return {
      limit: 25,
      staleProcessingSeconds: 300
    };
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (!rawBody.trim()) {
    return {
      limit: 25,
      staleProcessingSeconds: 300
    };
  }

  if (rawBody.length > 2048) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(rawBody) as unknown;
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const keys = Object.keys(parsed);

  if (keys.some((key) => key !== "limit" && key !== "staleProcessingSeconds")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    limit: boundedIntegerBodyField(parsed, "limit", 25, 1, 100),
    staleProcessingSeconds: boundedIntegerBodyField(
      parsed,
      "staleProcessingSeconds",
      300,
      30,
      86_400
    )
  };
}

function aiModelConfigWriteString(
  body: Record<string, unknown>,
  key: string,
  maxLength: number
): string {
  const value = body[key];

  if (typeof value !== "string") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const trimmed = value.trim();

  if (!trimmed || trimmed.length > maxLength) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return trimmed;
}

function aiModelConfigPolicyInputObject(value: unknown): Record<string, unknown> | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (!isRecord(value)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  assertNoOutboxSecretFields(
    value,
    () => new WorkerAuthorizationError(400, "invalid_request_body")
  );

  return value;
}


async function aiModelConfigWriteInputFromRequest(
  request: Request
): Promise<AiModelConfigWriteInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 16_384) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!request.body) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (!rawBody.trim() || rawBody.length > 16_384) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(rawBody) as unknown;
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const keys = Object.keys(parsed);

  if (
    keys.some((key) =>
      key !== "capabilities" &&
      key !== "costPolicy" &&
      key !== "displayName" &&
      key !== "modality" &&
      key !== "modelId" &&
      key !== "providerKey" &&
      key !== "safetyPolicy" &&
      key !== "status"
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const providerKey = aiModelConfigProviderKey(parsed.providerKey);
  const modality = aiModelConfigModality(parsed.modality);
  const status = parsed.status === undefined ? undefined : aiModelConfigStatus(parsed.status);

  return {
    capabilities: aiModelConfigPolicyInputObject(parsed.capabilities),
    costPolicy: aiModelConfigPolicyInputObject(parsed.costPolicy),
    displayName: aiModelConfigWriteString(parsed, "displayName", 240),
    modality,
    modelId: aiModelConfigWriteString(parsed, "modelId", 240),
    providerKey,
    safetyPolicy: aiModelConfigPolicyInputObject(parsed.safetyPolicy),
    ...(status ? { status } : {})
  };
}

function aiModelConfigOptionalWriteString(
  body: Record<string, unknown>,
  key: string,
  maxLength: number
): string | undefined {
  const value = body[key];

  if (value === undefined || value === null) {
    return undefined;
  }

  if (typeof value !== "string") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const trimmed = value.trim();

  if (!trimmed || trimmed.length > maxLength) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return trimmed;
}

function aiModelConfigWriteStatus(value: unknown): EnterpriseAiModelConfigStatus {
  const candidate = nonEmptyString(value);

  if (
    !candidate ||
    !workerAiModelConfigStatuses.has(candidate as EnterpriseAiModelConfigStatus)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return candidate as EnterpriseAiModelConfigStatus;
}

async function aiModelConfigPolicyRollbackInputFromRequest(
  request: Request
): Promise<AiModelConfigPolicyRollbackInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 16_384) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!request.body) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (!rawBody.trim() || rawBody.length > 16_384) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(rawBody) as unknown;
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const keys = Object.keys(parsed);

  if (
    keys.some((key) =>
      key !== "capabilities" &&
      key !== "costPolicy" &&
      key !== "rollbackReason" &&
      key !== "rollbackTicket" &&
      key !== "safetyPolicy" &&
      key !== "status"
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rollbackReason = aiModelConfigWriteString(parsed, "rollbackReason", 500);
  const rollbackTicket = aiModelConfigOptionalWriteString(parsed, "rollbackTicket", 160);
  const status = parsed.status === undefined ? undefined : aiModelConfigWriteStatus(parsed.status);

  return {
    capabilities: aiModelConfigPolicyInputObject(parsed.capabilities),
    costPolicy: aiModelConfigPolicyInputObject(parsed.costPolicy),
    rollbackReason,
    ...(rollbackTicket ? { rollbackTicket } : {}),
    safetyPolicy: aiModelConfigPolicyInputObject(parsed.safetyPolicy),
    ...(status ? { status } : {})
  };
}

const workerUuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const aiProviderCredentialMetadataTicketPattern =
  /^(?:AI|CHG|INC|JIRA|OPS|SEC|TICKET)-[A-Z0-9][A-Z0-9_-]{1,80}$/i;

function optionalAiProviderCredentialWriteString(
  body: Record<string, unknown>,
  key: string,
  maxLength: number
): string | undefined {
  const value = body[key];

  if (value === undefined || value === null) {
    return undefined;
  }

  if (typeof value !== "string") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const trimmed = value.trim();

  if (!trimmed || trimmed.length > maxLength) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return trimmed;
}

function aiProviderCredentialWriteMetadata(
  value: unknown
): AiProviderCredentialWriteInput["metadata"] {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (!isRecord(value)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const keys = Object.keys(value);

  if (keys.some((key) => key !== "ticket")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (value.ticket === undefined || value.ticket === null) {
    return undefined;
  }

  if (typeof value.ticket !== "string") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const ticket = value.ticket.trim();

  if (!aiProviderCredentialMetadataTicketPattern.test(ticket)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    ticket
  };
}

function aiProviderCredentialWriteModalities(value: unknown): EnterpriseAiJobModality[] | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (!Array.isArray(value)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const modalities = value.map((item) => {
    const candidate = nonEmptyString(item);

    if (!candidate || !enterpriseAiJobModalities.has(candidate as EnterpriseAiJobModality)) {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }

    return candidate as EnterpriseAiJobModality;
  });

  return [...new Set(modalities)];
}

function aiProviderCredentialWriteProviderKey(value: unknown): EnterpriseAiProviderKey {
  const candidate = nonEmptyString(value);

  if (!candidate || !enterpriseAiProviderKeys.has(candidate as EnterpriseAiProviderKey)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return candidate as EnterpriseAiProviderKey;
}

function aiProviderCredentialWriteStatus(
  value: unknown
): EnterpriseAiProviderCredentialStatus {
  const candidate = nonEmptyString(value);

  if (
    !candidate ||
    !["active", "disabled", "rotating"].includes(candidate)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return candidate as EnterpriseAiProviderCredentialStatus;
}

function aiProviderCredentialWriteType(
  value: unknown
): EnterpriseAiProviderCredentialType {
  const candidate = nonEmptyString(value);

  if (
    !candidate ||
    !["encrypted_secret", "env", "external_vault"].includes(candidate)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return candidate as EnterpriseAiProviderCredentialType;
}

async function aiProviderCredentialWriteInputFromRequest(
  request: Request
): Promise<AiProviderCredentialWriteInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 16_384) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!request.body) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (!rawBody.trim() || rawBody.length > 16_384) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(rawBody) as unknown;
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const keys = Object.keys(parsed);

  if (
    keys.some((key) =>
      key !== "allowedModalities" &&
      key !== "credentialType" &&
      key !== "displayName" &&
      key !== "externalKey" &&
      key !== "metadata" &&
      key !== "providerKey" &&
      key !== "rotateFromCredentialId" &&
      key !== "rotationDueAt" &&
      key !== "rotationReason" &&
      key !== "secretHash" &&
      key !== "secretRef" &&
      key !== "status"
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const providerKey = aiProviderCredentialWriteProviderKey(parsed.providerKey);
  const status = parsed.status === undefined
    ? undefined
    : aiProviderCredentialWriteStatus(parsed.status);
  const credentialType = parsed.credentialType === undefined
    ? undefined
    : aiProviderCredentialWriteType(parsed.credentialType);
  const rotateFromCredentialId = optionalAiProviderCredentialWriteString(
    parsed,
    "rotateFromCredentialId",
    36
  );
  const rotationDueAt = optionalAiProviderCredentialWriteString(parsed, "rotationDueAt", 80);

  if (rotateFromCredentialId && !workerUuidPattern.test(rotateFromCredentialId)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (rotationDueAt && !Number.isFinite(Date.parse(rotationDueAt))) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    allowedModalities: aiProviderCredentialWriteModalities(parsed.allowedModalities),
    ...(credentialType ? { credentialType } : {}),
    displayName: aiModelConfigWriteString(parsed, "displayName", 240),
    externalKey: optionalAiProviderCredentialWriteString(parsed, "externalKey", 160),
    metadata: aiProviderCredentialWriteMetadata(parsed.metadata),
    providerKey,
    ...(rotateFromCredentialId ? { rotateFromCredentialId } : {}),
    ...(rotationDueAt ? { rotationDueAt } : {}),
    rotationReason: optionalAiProviderCredentialWriteString(parsed, "rotationReason", 500),
    secretHash: optionalAiProviderCredentialWriteString(parsed, "secretHash", 240),
    secretRef: aiModelConfigWriteString(parsed, "secretRef", 240),
    ...(status ? { status } : {})
  };
}

const aiOutboxDispatchErrorSecretPattern =
  /(postgres(?:ql)?:\/\/|authorization|bearer\s+[A-Za-z0-9._-]+|api[_ -]?key|client[_ -]?secret|password\s*=|sk-[A-Za-z0-9_-]{10,}|AIza[0-9A-Za-z_-]{20,})/i;

function aiOutboxDispatchErrorMessage(value: unknown): string {
  if (typeof value !== "string") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const trimmed = value.trim();

  if (
    trimmed.length < 1 ||
    trimmed.length > 2_000 ||
    aiOutboxDispatchErrorSecretPattern.test(trimmed)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return trimmed;
}

async function aiOutboxDispatchResultInputFromRequest(
  request: Request
): Promise<AiOutboxDispatchResultInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!request.body) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (!contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (!rawBody.trim() || rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(rawBody) as unknown;
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const keys = Object.keys(parsed);

  if (
    keys.some((key) => key !== "outcome" && key !== "errorMessage" && key !== "retryAfterSeconds")
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const outcome = nonEmptyString(parsed.outcome);

  if (!outcome || !aiOutboxDispatchResultOutcomes.has(outcome as AiOutboxDispatchResultOutcome)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (outcome === "sent") {
    if (parsed.errorMessage !== undefined || parsed.retryAfterSeconds !== undefined) {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }

    return {
      outcome,
      retryAfterSeconds: 60
    };
  }

  return {
    errorMessage: aiOutboxDispatchErrorMessage(parsed.errorMessage),
    outcome: outcome as AiOutboxDispatchResultOutcome,
    retryAfterSeconds: boundedIntegerBodyField(
      parsed,
      "retryAfterSeconds",
      60,
      30,
      86_400
    )
  };
}

async function assertOperationalRecordPayloadDigest(row: OperationalRecordDigestRow): Promise<void> {
  if (row.payload_integrity_version !== operationalRecordPayloadIntegrityVersion) {
    throw new Error("unsupported_operational_record_payload_integrity_version");
  }

  if (!row.payload_sha256) {
    throw new Error("missing_operational_record_payload_digest");
  }

  const actualDigest = await operationalRecordPayloadDigest(row.payload);

  if (row.payload_sha256 !== actualDigest) {
    throw new Error("operational_record_payload_digest_mismatch");
  }
}

function safeErrorType(error: unknown): string {
  return error instanceof Error && error.name ? error.name : typeof error;
}

function timestampMs(value: unknown): number | undefined {
  const parsed = typeof value === "string" || value instanceof Date ? Date.parse(String(value)) : NaN;

  return Number.isFinite(parsed) ? parsed : undefined;
}

function booleanValue(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function safeWorkerRateLimitRef(value: string | undefined): string {
  const trimmed = value?.trim();

  return trimmed && workerRateLimitIdentityRefPattern.test(trimmed) ? trimmed : "unscoped";
}

function safeWorkerRateLimitRequestId(value: string | undefined): string | null {
  const trimmed = value?.trim();

  return trimmed && workerRateLimitRequestIdPattern.test(trimmed) ? trimmed : null;
}

async function enforceWorkerAppRateLimit(input: {
  authority: WorkerSessionAuthority;
  client: PostgresClientLike;
  config: ApiWorkerConfig;
  now: Date;
  request: Request;
  tenantExternalKey: string;
}) {
  if (input.config.workerAppRateLimitStore === "disabled") {
    return;
  }

  const nowMs = input.now.getTime();
  const windowStartMs =
    Math.floor(nowMs / input.config.workerAppRateLimitWindowMs) *
    input.config.workerAppRateLimitWindowMs;
  const resetAt = new Date(windowStartMs + input.config.workerAppRateLimitWindowMs);
  const tenantRef = safeWorkerRateLimitRef(input.tenantExternalKey);
  const actorRef = safeWorkerRateLimitRef(input.authority.userExternalKey);
  const scopeKeyPreview = `tenant:${tenantRef}:actor:${actorRef}:route:enterprise-api`;
  const scopeKeyHash = `sha256:${await sha256Hex(scopeKeyPreview)}`;
  const result = await input.client.query(workerAppRateLimitCounterSql, [
    scopeKeyHash,
    scopeKeyPreview,
    tenantRef,
    actorRef,
    new Date(windowStartMs),
    resetAt,
    input.config.workerAppRateLimitMax,
    input.config.workerAppRateLimitWindowMs,
    safeWorkerRateLimitRequestId(input.request.headers.get("X-Digentra-Request-Id") ?? undefined),
    nowMs
  ]);
  const requestCount = Number(result.rows[0]?.requestCount ?? 0);

  if (!Number.isFinite(requestCount)) {
    throw new WorkerAuthorizationError(503, "worker_rate_limit_unavailable");
  }

  if (requestCount > input.config.workerAppRateLimitMax) {
    throw new WorkerAuthorizationError(429, "worker_rate_limit_exceeded");
  }
}

function enterpriseSessionPayloadError(): Error {
  return new Error("invalid_enterprise_session_payload");
}

function enterpriseSessionStatus(value: unknown): EnterpriseSessionStatus {
  const candidate = nonEmptyString(value);

  if (candidate === "active" || candidate === "revoked" || candidate === "expired") {
    return candidate;
  }

  throw enterpriseSessionPayloadError();
}

function enterpriseDeviceTrustLevel(value: unknown): EnterpriseDeviceTrustLevel | undefined {
  const candidate = nonEmptyString(value);

  if (candidate === "managed" || candidate === "trusted" || candidate === "untrusted") {
    return candidate;
  }

  return undefined;
}

function enterpriseSessionRoles(value: unknown): EnterpriseRole[] {
  const roles = stringArrayFromPg(value)
    .filter((role): role is EnterpriseRole => enterpriseRoles.has(role as EnterpriseRole));

  if (roles.length === 0) {
    throw enterpriseSessionPayloadError();
  }

  return roles;
}

function enterpriseSessionFromRow(
  row: EnterpriseSessionRow,
  tenantExternalKey: string
): EnterpriseSession {
  const id = nonEmptyString(row.external_key);
  const tenantId = nonEmptyString(row.tenant_external_key);
  const userId = nonEmptyString(row.user_external_key);
  const userName = nonEmptyString(row.user_name);
  const userEmail = nonEmptyString(row.user_email);
  const deviceName = nonEmptyString(row.device_name);
  const ipAddress = nonEmptyString(row.ip_address) ?? "";
  const status = enterpriseSessionStatus(row.status);
  const roles = enterpriseSessionRoles(row.roles);
  const deviceTrustLevel = enterpriseDeviceTrustLevel(row.device_trust_level);
  const deviceTrustAttestedAt = isoTimestamp(row.device_trust_attested_at);
  const createdAt = isoTimestamp(row.created_at);
  const lastSeenAt = isoTimestamp(row.last_seen_at);
  const expiresAt = isoTimestamp(row.expires_at);
  const revokedAt = isoTimestamp(row.revoked_at);
  const createdAtMs = createdAt ? timestampMs(createdAt) : undefined;
  const lastSeenAtMs = lastSeenAt ? timestampMs(lastSeenAt) : undefined;
  const expiresAtMs = expiresAt ? timestampMs(expiresAt) : undefined;
  const revokedAtMs = revokedAt ? timestampMs(revokedAt) : undefined;
  const deviceTrustAttestedAtMs = deviceTrustAttestedAt
    ? timestampMs(deviceTrustAttestedAt)
    : undefined;

  if (
    !id ||
    tenantId !== tenantExternalKey ||
    !userId ||
    !userName ||
    !deviceName ||
    !createdAt ||
    !lastSeenAt ||
    !expiresAt ||
    createdAtMs === undefined ||
    lastSeenAtMs === undefined ||
    expiresAtMs === undefined ||
    createdAtMs > Date.now() + 300_000 ||
    lastSeenAtMs < createdAtMs ||
    expiresAtMs <= createdAtMs ||
    (revokedAtMs !== undefined && revokedAtMs < createdAtMs) ||
    (deviceTrustAttestedAtMs !== undefined && deviceTrustAttestedAtMs < createdAtMs) ||
    (status === "revoked" && !revokedAt) ||
    (status !== "revoked" && revokedAt)
  ) {
    throw enterpriseSessionPayloadError();
  }

  return {
    createdAt,
    deviceName,
    ...(deviceTrustAttestedAt ? { deviceTrustAttestedAt } : {}),
    ...(deviceTrustLevel ? { deviceTrustLevel } : {}),
    expiresAt,
    id,
    ipAddress,
    lastSeenAt,
    ...(revokedAt ? { revokedAt } : {}),
    roles,
    status,
    tenantId,
    ...(userEmail ? { userEmail } : {}),
    userId,
    userName
  };
}

function sessionPolicyExceptionError(
  status: 400 | 401 | 403 | 404 | 409 | 503,
  code: string
): WorkerAuthorizationError {
  return new WorkerAuthorizationError(status, code);
}


async function workerOperationalRecordDatabaseId(
  recordType: string,
  externalKey: string
): Promise<string> {
  return workerLegacyIdToUuid("enterprise_operational_record", `${recordType}:${externalKey}`);
}

function assertNoOperationalRecordSecretFields(record: WorkerOperationalRecordWrite): void {
  if (record.recordType === "idp_directory_sync_job") {
    const { webhookSecretConfigured, ...payloadWithoutAllowedSecretFlag } = record.payload;

    if (
      webhookSecretConfigured !== undefined &&
      typeof webhookSecretConfigured !== "boolean"
    ) {
      throw sessionPolicyExceptionError(400, "invalid_operational_record_payload");
    }

    assertNoOutboxSecretFields(payloadWithoutAllowedSecretFlag, () =>
      sessionPolicyExceptionError(400, "invalid_operational_record_payload")
    );
    return;
  }

  assertNoOutboxSecretFields(record.payload, () =>
    sessionPolicyExceptionError(400, "invalid_operational_record_payload")
  );
}

async function upsertWorkerOperationalRecord(input: {
  client: PostgresClientLike;
  organizationUnitUuid?: string | null;
  record: WorkerOperationalRecordWrite;
  tenantUuid: string;
}): Promise<void> {
  assertNoOperationalRecordSecretFields(input.record);

  await input.client.query(workerOperationalRecordUpsertSql, [
    await workerOperationalRecordDatabaseId(input.record.recordType, input.record.externalKey),
    input.tenantUuid,
    input.record.externalKey,
    input.record.recordType,
    input.record.status ?? null,
    input.record.title ?? input.record.externalKey,
    input.record.severity ?? null,
    input.organizationUnitUuid ?? null,
    input.record.relatedEntityType ?? null,
    input.record.relatedEntityId ?? null,
    input.record.orderIndex,
    input.record.dueAt ?? null,
    input.record.startedAt ?? null,
    input.record.completedAt ?? null,
    input.record.occurredAt ?? null,
    input.record.payload,
    await operationalRecordPayloadDigest(input.record.payload),
    operationalRecordPayloadIntegrityVersion
  ]);
}


function approvalStatusError(
  status: 400 | 401 | 403 | 404 | 409 | 503,
  code: string
): WorkerAuthorizationError {
  return new WorkerAuthorizationError(status, code);
}

function approvalPayloadError(): Error {
  return new Error("invalid_approval_request_payload");
}

function approvalString(payload: Record<string, unknown>, key: keyof WorkerApprovalRequest): string {
  const value = nonEmptyString(payload[key]);

  if (!value) {
    throw approvalPayloadError();
  }

  return value;
}

function approvalStatusValue(value: unknown): ApprovalStatus {
  const candidate = nonEmptyString(value);

  if (candidate && approvalStatuses.has(candidate as ApprovalStatus)) {
    return candidate as ApprovalStatus;
  }

  throw approvalPayloadError();
}

function approvalRequestTypeValue(value: unknown): ApprovalRequestType {
  const candidate = nonEmptyString(value);

  if (candidate && approvalRequestTypes.has(candidate as ApprovalRequestType)) {
    return candidate as ApprovalRequestType;
  }

  return "resource";
}

function optionalApprovalVersion(value: unknown): number | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 10_000) {
    throw approvalPayloadError();
  }

  return value;
}

async function approvalRequestFromOperationalRow(input: {
  approvalId: string;
  row: OperationalRecordDigestRow;
  tenantExternalKey: string;
}): Promise<WorkerApprovalRequest> {
  await assertOperationalRecordPayloadDigest(input.row);

  if (input.row.record_type !== "approval_request" || !isRecord(input.row.payload)) {
    throw approvalPayloadError();
  }

  const payload = input.row.payload;
  const id = approvalString(payload, "id");
  const tenantId = approvalString(payload, "tenantId");
  const status = approvalStatusValue(payload.status ?? (input.row as QueryResultRow).status);
  const submittedAt = isoTimestamp(payload.submittedAt);
  const submittedAtMs = timestampMs(submittedAt);
  const riskFlags = stringArray(payload.riskFlags);
  const rowStatus = nonEmptyString((input.row as QueryResultRow).status);

  if (
    id !== input.approvalId ||
    id !== input.row.external_key ||
    tenantId !== input.tenantExternalKey ||
    (rowStatus && rowStatus !== status) ||
    !submittedAt ||
    submittedAtMs === undefined ||
    submittedAtMs > Date.now() + 300_000
  ) {
    throw approvalPayloadError();
  }

  const resource = isRecord(payload.resource) ? payload.resource : undefined;

  return {
    id,
    ...(nonEmptyString(payload.organizationUnitId)
      ? { organizationUnitId: nonEmptyString(payload.organizationUnitId) }
      : {}),
    ...(nonEmptyString(payload.organizationUnitName)
      ? { organizationUnitName: nonEmptyString(payload.organizationUnitName) }
      : {}),
    requestType: approvalRequestTypeValue(payload.requestType),
    ...(nonEmptyString(payload.requesterId)
      ? { requesterId: nonEmptyString(payload.requesterId) }
      : {}),
    requesterName: approvalString(payload, "requesterName"),
    ...(resource ? { resource } : {}),
    resourceType: approvalString(payload, "resourceType"),
    riskFlags,
    status,
    subject: approvalString(payload, "subject"),
    submittedAt,
    ...(nonEmptyString(payload.templateId) ? { templateId: nonEmptyString(payload.templateId) } : {}),
    ...(nonEmptyString(payload.templateTitle)
      ? { templateTitle: nonEmptyString(payload.templateTitle) }
      : {}),
    ...(optionalApprovalVersion(payload.templateVersion)
      ? { templateVersion: optionalApprovalVersion(payload.templateVersion) }
      : {}),
    ...(nonEmptyString(payload.templateVersionId)
      ? { templateVersionId: nonEmptyString(payload.templateVersionId) }
      : {}),
    tenantId,
    title: approvalString(payload, "title")
  };
}

async function reviewTaskFromOperationalRecordRow(
  row: OperationalRecordDigestRow,
  tenantExternalKey: string
): Promise<ReviewTask> {
  await assertOperationalRecordPayloadDigest(row);

  if (row.record_type !== "review_task") {
    throw reviewTaskPayloadError();
  }

  return reviewTaskFromRow(reviewTaskRowFromQueryRow(row), tenantExternalKey);
}

function approvalResourceGovernanceStatus(approval: WorkerApprovalRequest): string | undefined {
  const resource = approval.resource;
  const governance = isRecord(resource?.governance) ? resource.governance : undefined;

  return nonEmptyString(governance?.status);
}

function approvalSubmissionReviewTaskSlaHours(approval: WorkerApprovalRequest): number {
  return approval.requestType === "template_version" ? 24 : 48;
}

function approvalSubmissionReviewTaskPriority(input: {
  approval: WorkerApprovalRequest;
  dueAt: string;
  now: Date;
}): ReviewTaskPriority {
  const dueTime = new Date(input.dueAt).getTime();
  const remainingHours = Number.isFinite(dueTime)
    ? (dueTime - input.now.getTime()) / (60 * 60 * 1000)
    : 999;
  const riskCount = input.approval.riskFlags.length;

  if (remainingHours <= 0 || input.approval.requestType === "template_version") {
    return "urgent";
  }

  if (remainingHours <= 12 || riskCount >= 2) {
    return "high";
  }

  return riskCount ? "normal" : "low";
}

function approvalSubmissionReviewNotificationSeverity(
  priority: ReviewTaskPriority
): "critical" | "info" | "warning" {
  if (priority === "urgent") {
    return "critical";
  }

  return priority === "high" ? "warning" : "info";
}

function completedReviewTaskRecord(input: {
  authority: WorkerSessionAuthority;
  nowIso: string;
  task: ReviewTask;
}): WorkerOperationalRecordWrite {
  const payload: Record<string, unknown> = {
    ...input.task,
    completedAt: input.nowIso,
    completedById: input.authority.userExternalKey,
    completedByName: input.authority.userName,
    status: "completed"
  };

  return {
    completedAt: input.nowIso,
    dueAt: input.task.dueAt,
    externalKey: input.task.id,
    occurredAt: input.task.createdAt,
    orderIndex: 1,
    payload,
    recordType: "review_task",
    relatedEntityId: input.task.approvalId,
    relatedEntityType: "approval_request",
    severity: input.task.priority,
    status: "completed",
    title: input.task.title
  };
}

function resolvedNotificationRecord(input: {
  approval: WorkerApprovalRequest;
  nowIso: string;
  task: ReviewTask;
}): WorkerOperationalRecordWrite | undefined {
  if (!input.task.notificationId) {
    return undefined;
  }

  const payload: Record<string, unknown> = {
    category: "content_quality",
    createdAt: input.task.createdAt,
    entityId: input.task.id,
    entityType: "review_task",
    id: input.task.notificationId,
    message: `${input.approval.title} review completed with ${input.approval.status} status.`,
    readAt: input.nowIso,
    resolvedAt: input.nowIso,
    severity: "info",
    status: "resolved",
    tenantId: input.approval.tenantId,
    title: `${input.approval.title} review completed`
  };

  return {
    completedAt: input.nowIso,
    externalKey: input.task.notificationId,
    occurredAt: input.task.createdAt,
    orderIndex: 2,
    payload,
    recordType: "admin_notification",
    relatedEntityId: input.task.id,
    relatedEntityType: "review_task",
    severity: "info",
    status: "resolved",
    title: String(payload.title)
  };
}

function buildWorkerApprovalStatusArtifacts(input: {
  approval: WorkerApprovalRequest;
  authority: WorkerSessionAuthority;
  now: Date;
  reviewTasks: ReviewTask[];
  status: ApprovalStatus;
}): {
  approval: WorkerApprovalRequest;
  notifications: WorkerOperationalRecordWrite[];
  tasks: WorkerOperationalRecordWrite[];
} {
  if (
    input.status === "approved" &&
    approvalResourceGovernanceStatus(input.approval) === "blocked"
  ) {
    throw approvalStatusError(409, "approval_resource_governance_blocked");
  }

  const nowIso = input.now.toISOString();
  const approval: WorkerApprovalRequest = {
    ...input.approval,
    status: input.status
  };
  const activeTasks = input.status === "pending"
    ? []
    : input.reviewTasks.filter((task) => task.status !== "completed" && task.status !== "blocked");
  const tasks = activeTasks.map((task) =>
    completedReviewTaskRecord({
      authority: input.authority,
      nowIso,
      task
    })
  );
  const notifications = activeTasks
    .map((task) =>
      resolvedNotificationRecord({
        approval,
        nowIso,
        task
      })
    )
    .filter((record): record is WorkerOperationalRecordWrite => Boolean(record));

  return {
    approval,
    notifications,
    tasks
  };
}

function approvalStatusAuditMetadata(
  approval: WorkerApprovalRequest,
  status: ApprovalStatus
): Record<string, string | number | boolean | null> {
  return {
    requestType: approval.requestType,
    status,
    templateId: approval.templateId ?? null,
    templateVersion: approval.templateVersion ?? null,
    templateVersionId: approval.templateVersionId ?? null
  };
}

function templateApprovalStatusProjection(input: {
  approval: WorkerApprovalRequest;
  row: QueryResultRow;
  status: ApprovalStatus;
}): {
  governance: Record<string, unknown>;
  lifecycleStatus: TemplateLifecycleStatus;
  template: Record<string, unknown>;
} {
  if (!input.approval.templateId || !input.approval.templateVersionId) {
    throw approvalStatusError(409, "approval_template_version_metadata_required");
  }

  const externalKey = nonEmptyString(input.row.external_key);
  const currentVersion = typeof input.row.current_version === "number"
    ? input.row.current_version
    : Number(input.row.current_version);

  if (
    externalKey !== input.approval.templateId ||
    !Number.isFinite(currentVersion) ||
    (
      input.approval.templateVersion !== undefined &&
      currentVersion !== input.approval.templateVersion
    )
  ) {
    throw approvalStatusError(409, "approval_template_version_mismatch");
  }

  const currentTemplate = isRecord(input.row.template) ? input.row.template : {};
  const currentGovernance = isRecord(input.row.governance) ? input.row.governance : {};
  const lifecycleStatus: TemplateLifecycleStatus =
    input.status === "approved" ? "published" : "needs_review";
  const governanceStatus: TemplateGovernanceStatus =
    input.status === "approved"
      ? "school_safe"
      : input.status === "rejected"
        ? "blocked"
        : "needs_review";
  const governanceNote =
    input.status === "approved"
      ? "Template version approved through curriculum review."
      : input.status === "rejected"
        ? "Template version rejected through curriculum review."
        : input.status === "changes_requested"
          ? "Template version changes requested through curriculum review."
          : "Template version is awaiting curriculum review.";
  const template: Record<string, unknown> = {
    ...currentTemplate,
    approved: input.status === "approved",
    currentVersionApprovalId: input.approval.id,
    currentVersionApprovalStatus: input.status,
    governanceNote,
    governanceStatus,
    lifecycleStatus
  };

  if (input.status === "approved") {
    template.approvedVersionId = input.approval.templateVersionId;
    template.approvedVersion = currentVersion;
  }

  return {
    governance: {
      ...currentGovernance,
      governanceStatus,
      sourceApprovalId: input.approval.id
    },
    lifecycleStatus,
    template
  };
}

async function syncWorkerTemplateApprovalStatus(input: {
  approval: WorkerApprovalRequest;
  client: PostgresClientLike;
  now: Date;
  status: ApprovalStatus;
  tenantUuid: string;
}): Promise<void> {
  if (input.approval.requestType !== "template_version") {
    return;
  }

  if (!input.approval.templateId) {
    throw approvalStatusError(409, "approval_template_version_metadata_required");
  }

  const templateResult = await input.client.query(approvalTemplateForUpdateSql, [
    input.tenantUuid,
    input.approval.templateId
  ]);
  const row = templateResult.rows[0];

  if (!row) {
    throw approvalStatusError(404, "approval_template_not_found");
  }

  const projection = templateApprovalStatusProjection({
    approval: input.approval,
    row,
    status: input.status
  });
  const updateResult = await input.client.query(approvalTemplateStatusUpdateSql, [
    input.tenantUuid,
    input.approval.templateId,
    projection.lifecycleStatus,
    projection.governance,
    projection.template,
    input.now.toISOString()
  ]);

  if (!updateResult.rows[0]) {
    throw approvalStatusError(404, "approval_template_not_found");
  }
}

function adminNotificationInvalidPayload(): Error {
  return new Error("invalid_admin_notification_operational_payload");
}

function adminNotificationCategory(value: unknown): WorkerAdminNotificationCategory {
  const candidate = nonEmptyString(value);

  if (!candidate || !adminNotificationCategories.has(candidate as WorkerAdminNotificationCategory)) {
    throw adminNotificationInvalidPayload();
  }

  return candidate as WorkerAdminNotificationCategory;
}

function adminNotificationSeverity(value: unknown): WorkerAdminNotificationSeverity {
  const candidate = nonEmptyString(value);

  if (!candidate || !adminNotificationSeverities.has(candidate as WorkerAdminNotificationSeverity)) {
    throw adminNotificationInvalidPayload();
  }

  return candidate as WorkerAdminNotificationSeverity;
}

function adminNotificationStatus(
  value: unknown,
  fallback: unknown
): WorkerAdminNotificationStatus {
  const candidate = nonEmptyString(value) ?? nonEmptyString(fallback);

  if (!candidate || !adminNotificationStatuses.has(candidate as WorkerAdminNotificationStatus)) {
    throw adminNotificationInvalidPayload();
  }

  return candidate as WorkerAdminNotificationStatus;
}

function requiredAdminNotificationText(value: unknown): string {
  const candidate = nonEmptyString(value);

  if (!candidate || candidate.length > 1000) {
    throw adminNotificationInvalidPayload();
  }

  return candidate;
}

function optionalAdminNotificationText(value: unknown): string | undefined {
  const candidate = nonEmptyString(value);

  if (!candidate) {
    return undefined;
  }

  if (candidate.length > 240) {
    throw adminNotificationInvalidPayload();
  }

  return candidate;
}

function adminNotificationTimestamp(value: unknown, fallback?: unknown): string {
  const timestamp = isoTimestamp(value) ?? isoTimestamp(fallback);

  if (!timestamp) {
    throw adminNotificationInvalidPayload();
  }

  return timestamp;
}

async function adminNotificationFromOperationalRow(input: {
  row: AdminNotificationOperationalRow;
  tenantExternalKey: string;
}): Promise<WorkerAdminNotification> {
  await assertOperationalRecordPayloadDigest(input.row);

  if (input.row.record_type !== "admin_notification" || !isRecord(input.row.payload)) {
    throw adminNotificationInvalidPayload();
  }

  const payload = input.row.payload;
  const id = requiredAdminNotificationText(payload.id);
  const tenantId = requiredAdminNotificationText(payload.tenantId);

  if (id !== input.row.external_key || tenantId !== input.tenantExternalKey) {
    throw adminNotificationInvalidPayload();
  }

  const notification: WorkerAdminNotification = {
    category: adminNotificationCategory(payload.category),
    createdAt: adminNotificationTimestamp(payload.createdAt, input.row.updated_at),
    ...(optionalAdminNotificationText(payload.entityId)
      ? { entityId: optionalAdminNotificationText(payload.entityId) }
      : {}),
    ...(optionalAdminNotificationText(payload.entityType)
      ? { entityType: optionalAdminNotificationText(payload.entityType) }
      : {}),
    id,
    message: requiredAdminNotificationText(payload.message),
    ...(isoTimestamp(payload.readAt) ? { readAt: isoTimestamp(payload.readAt) } : {}),
    ...(isoTimestamp(payload.resolvedAt) ? { resolvedAt: isoTimestamp(payload.resolvedAt) } : {}),
    severity: adminNotificationSeverity(payload.severity),
    status: adminNotificationStatus(payload.status, input.row.status),
    tenantId,
    title: requiredAdminNotificationText(payload.title ?? input.row.title)
  };

  return notification;
}


function workerAdminNotificationRecordWrite(input: {
  notification: WorkerAdminNotification;
  occurredAt: string;
}): WorkerOperationalRecordWrite {
  return {
    externalKey: input.notification.id,
    occurredAt: input.occurredAt,
    orderIndex: 0,
    payload: { ...input.notification },
    recordType: "admin_notification",
    relatedEntityId: input.notification.entityId ?? null,
    relatedEntityType: input.notification.entityType ?? null,
    severity: input.notification.severity,
    status: input.notification.status,
    title: input.notification.title
  };
}


function implementationChecklistInvalidPayload(): Error {
  return new Error("invalid_implementation_checklist_operational_payload");
}

function implementationChecklistCategory(value: unknown): WorkerImplementationStepCategory {
  const candidate = nonEmptyString(value);

  if (!candidate || !implementationStepCategories.has(candidate as WorkerImplementationStepCategory)) {
    throw implementationChecklistInvalidPayload();
  }

  return candidate as WorkerImplementationStepCategory;
}

function implementationChecklistStatus(
  value: unknown,
  fallback: unknown
): WorkerImplementationStepStatus {
  const candidate = nonEmptyString(value) ?? nonEmptyString(fallback);

  if (!candidate || !implementationStepStatuses.has(candidate as WorkerImplementationStepStatus)) {
    throw implementationChecklistInvalidPayload();
  }

  return candidate as WorkerImplementationStepStatus;
}

function implementationChecklistOwnerRole(value: unknown): EnterpriseRole {
  const candidate = nonEmptyString(value);

  if (!candidate || !enterpriseRoles.has(candidate as EnterpriseRole)) {
    throw implementationChecklistInvalidPayload();
  }

  return candidate as EnterpriseRole;
}

function requiredImplementationChecklistText(value: unknown, maxLength = 1000): string {
  const candidate = nonEmptyString(value);

  if (!candidate || candidate.length > maxLength) {
    throw implementationChecklistInvalidPayload();
  }

  return candidate;
}

function optionalImplementationChecklistText(value: unknown, maxLength = 500): string | undefined {
  const candidate = nonEmptyString(value);

  if (!candidate) {
    return undefined;
  }

  if (candidate.length > maxLength) {
    throw implementationChecklistInvalidPayload();
  }

  return candidate;
}

function implementationChecklistBoolean(value: unknown): boolean {
  if (typeof value !== "boolean") {
    throw implementationChecklistInvalidPayload();
  }

  return value;
}

function optionalImplementationChecklistTimestamp(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  const timestamp = isoTimestamp(value);

  if (!timestamp) {
    throw implementationChecklistInvalidPayload();
  }

  return timestamp;
}

async function implementationChecklistItemFromOperationalRow(input: {
  row: ImplementationChecklistOperationalRow;
  tenantExternalKey: string;
}): Promise<WorkerImplementationChecklistItem> {
  await assertOperationalRecordPayloadDigest(input.row);

  if (
    input.row.record_type !== "implementation_checklist_item" ||
    !isRecord(input.row.payload)
  ) {
    throw implementationChecklistInvalidPayload();
  }

  const payload = input.row.payload;
  const id = requiredImplementationChecklistText(payload.id);
  const tenantId = requiredImplementationChecklistText(payload.tenantId);
  const status = implementationChecklistStatus(payload.status, input.row.status);
  const rowStatus = nonEmptyString(input.row.status);
  const dueAt = optionalImplementationChecklistTimestamp(payload.dueAt);
  const completedAt = optionalImplementationChecklistTimestamp(payload.completedAt);
  const updatedAt = optionalImplementationChecklistTimestamp(payload.updatedAt) ??
    optionalImplementationChecklistTimestamp(input.row.updated_at);
  const completedAtMs = completedAt ? timestampMs(completedAt) : undefined;
  const updatedAtMs = updatedAt ? timestampMs(updatedAt) : undefined;

  if (
    id !== input.row.external_key ||
    tenantId !== input.tenantExternalKey ||
    (rowStatus && rowStatus !== status) ||
    !updatedAt ||
    updatedAtMs === undefined ||
    updatedAtMs > Date.now() + 300_000 ||
    (completedAtMs !== undefined && completedAtMs > Date.now() + 300_000) ||
    (status === "completed" && !completedAt)
  ) {
    throw implementationChecklistInvalidPayload();
  }

  return {
    category: implementationChecklistCategory(payload.category),
    ...(optionalImplementationChecklistText(payload.blockerNote)
      ? { blockerNote: optionalImplementationChecklistText(payload.blockerNote) }
      : {}),
    ...(completedAt ? { completedAt } : {}),
    description: requiredImplementationChecklistText(payload.description, 2000),
    ...(dueAt ? { dueAt } : {}),
    id,
    ownerRole: implementationChecklistOwnerRole(payload.ownerRole),
    required: implementationChecklistBoolean(payload.required),
    status,
    tenantId,
    title: requiredImplementationChecklistText(payload.title, 240),
    updatedAt
  };
}

function applyWorkerImplementationChecklistStatusUpdate(input: {
  item: WorkerImplementationChecklistItem;
  now: string;
  request: WorkerImplementationChecklistStatusInput;
}): WorkerImplementationChecklistItem {
  const { blockerNote: _blockerNote, completedAt: _completedAt, ...itemWithoutStatusFields } =
    input.item;
  const blockerNote = input.request.status === "blocked"
    ? input.request.blockerNote ?? input.item.blockerNote
    : undefined;
  const completedAt = input.request.status === "completed"
    ? input.item.completedAt ?? input.now
    : undefined;

  return {
    ...itemWithoutStatusFields,
    ...(blockerNote ? { blockerNote } : {}),
    ...(completedAt ? { completedAt } : {}),
    status: input.request.status,
    updatedAt: input.now
  };
}

function workerImplementationChecklistRecordWrite(input: {
  item: WorkerImplementationChecklistItem;
  occurredAt: string;
}): WorkerOperationalRecordWrite {
  return {
    completedAt: input.item.completedAt ?? null,
    dueAt: input.item.dueAt ?? null,
    externalKey: input.item.id,
    occurredAt: input.occurredAt,
    orderIndex: 0,
    payload: { ...input.item },
    recordType: "implementation_checklist_item",
    relatedEntityId: input.item.category,
    relatedEntityType: "implementation_category",
    status: input.item.status,
    title: input.item.title
  };
}

function implementationChecklistAuditMetadata(
  item: WorkerImplementationChecklistItem,
  request: WorkerImplementationChecklistStatusInput
): Record<string, string | number | boolean | null> {
  return {
    blockerNote: request.status === "blocked"
      ? request.blockerNote ?? item.blockerNote ?? null
      : null,
    category: item.category,
    required: item.required,
    status: request.status
  };
}

function workerNonNegativeCount(value: unknown, errorCode: string): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.max(0, Math.trunc(value));
  }

  if (typeof value === "string" && /^[0-9]+$/.test(value)) {
    return Math.max(0, Number.parseInt(value, 10));
  }

  throw new WorkerAuthorizationError(503, errorCode);
}

function generatedWorkerReportExportExternalKey(): string {
  return `report_${crypto.randomUUID().replaceAll("-", "").slice(0, 24)}`;
}

function workerReportExportPeriod(input: {
  now: Date;
  requestBody: WorkerReportExportCreateInput;
}): { periodEnd: string; periodStart: string } {
  if (input.requestBody.periodStart && input.requestBody.periodEnd) {
    return {
      periodEnd: input.requestBody.periodEnd,
      periodStart: input.requestBody.periodStart
    };
  }

  const periodEnd = input.now.toISOString();
  const periodStart = new Date(input.now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();

  return {
    periodEnd,
    periodStart
  };
}

function workerUsageReportRecordCount(report: WorkerUsageReport): number {
  return (
    report.summary.auditEvents +
    report.resourceMix.length +
    report.actionActivity.length +
    report.roleActivity.length +
    report.capacity.organizationUsage.length +
    report.recentLimitEvents.length
  );
}

function reportExportEvidenceRecordTypes(
  reportType: EnterpriseReportType
): string[] {
  switch (reportType) {
    case "access_review_evidence":
      return ["report_export"];
    case "enterprise_evidence_bundle":
      return [
        "accessibility_artifact",
        "continuity_backup",
        "customer_success_plan",
        "data_export",
        "data_retention_run",
        "data_subject_request",
        "idp_directory_event",
        "idp_directory_sync_job",
        "idp_directory_sync_run",
        "implementation_checklist_item",
        "launch_readiness",
        "launch_sla_digest",
        "launch_work_order",
        "legal_document",
        "plan_limit_event",
        "plan_usage_snapshot",
        "policy_violation",
        "report_export",
        "restore_drill",
        "service_health_check",
        "support_case"
      ];
    case "launch_evidence":
      return [
        "implementation_checklist_item",
        "launch_readiness",
        "launch_sla_digest",
        "launch_work_order",
        "policy_violation"
      ];
    case "launch_operations":
      return ["launch_readiness", "launch_sla_digest", "launch_work_order"];
    case "procurement_readiness":
      return [
        "accessibility_artifact",
        "continuity_backup",
        "legal_document",
        "report_export",
        "restore_drill",
        "service_health_check",
        "support_case"
      ];
    case "renewal_evidence":
      return [
        "customer_success_plan",
        "launch_work_order",
        "plan_limit_event",
        "plan_usage_snapshot",
        "policy_violation"
      ];
    case "trust_evidence":
      return [
        "accessibility_artifact",
        "data_export",
        "data_retention_run",
        "data_subject_request",
        "idp_directory_event",
        "idp_directory_sync_job",
        "idp_directory_sync_run",
        "legal_document",
        "policy_violation",
        "service_health_check",
        "sso_claim_mapping"
      ];
    case "audit_activity":
    case "capacity_planning":
    case "usage_summary":
      return [];
  }
}

function reportExportEvidenceMetricsFromRow(row: QueryResultRow | undefined): WorkerReportExportMetrics {
  if (!row) {
    throw new WorkerAuthorizationError(503, "report_export_metrics_unavailable");
  }

  const auditEvents = workerNonNegativeCount(row.audit_events, "report_export_metrics_unavailable");
  const operationalRecords = workerNonNegativeCount(
    row.operational_records,
    "report_export_metrics_unavailable"
  );
  const accessReviews = workerNonNegativeCount(
    row.access_reviews,
    "report_export_metrics_unavailable"
  );
  const riskCount = workerNonNegativeCount(row.risk_count, "report_export_metrics_unavailable");
  const criticalRiskCount = workerNonNegativeCount(
    row.critical_risk_count,
    "report_export_metrics_unavailable"
  );
  const remediationActionCount = workerNonNegativeCount(
    row.remediation_action_count,
    "report_export_metrics_unavailable"
  );

  return {
    criticalRiskCount,
    recordCount: auditEvents + operationalRecords + accessReviews,
    remediationActionCount,
    riskCount
  };
}

async function readWorkerReportExportMetrics(input: {
  client: PostgresClientLike;
  periodEnd: string;
  periodStart: string;
  reportType: EnterpriseReportType;
  tenantExternalKey: string;
  tenantUuid: string;
}): Promise<WorkerReportExportMetrics> {
  if (
    input.reportType === "usage_summary" ||
    input.reportType === "audit_activity" ||
    input.reportType === "capacity_planning"
  ) {
    const periodValues = [input.tenantUuid, input.periodStart, input.periodEnd] as const;
    const analyticsResult = await input.client.query(analyticsReadModelSql, [input.tenantUuid]);
    const planUsageResult = await input.client.query(usageReportPlanUsageSql, [input.tenantUuid]);
    const auditCountResult = await input.client.query(usageReportAuditCountSql, periodValues);
    const actionActivityResult = await input.client.query(
      usageReportAuditActionActivitySql,
      periodValues
    );
    const roleActivityResult = await input.client.query(
      usageReportAuditRoleActivitySql,
      periodValues
    );
    const recentAuditResult = await input.client.query(usageReportRecentAuditSql, periodValues);
    const blockedPlanEventsCountResult = await input.client.query(
      usageReportBlockedPlanEventsCountSql,
      periodValues
    );
    const planLimitResult = await input.client.query(
      usageReportRecentPlanLimitEventsSql,
      periodValues
    );
    const openPolicyViolationsCountResult = await input.client.query(
      usageReportOpenPolicyViolationsCountSql,
      periodValues
    );
    const policyViolationResult = await input.client.query(
      usageReportRecentPolicyViolationsSql,
      periodValues
    );
    const usageReport = await usageReportFromRows({
      actionActivityRows: actionActivityResult.rows,
      analyticsRow: analyticsResult.rows[0],
      auditCountRow: auditCountResult.rows[0],
      blockedPlanEventsCountRow: blockedPlanEventsCountResult.rows[0],
      openPolicyViolationsCountRow: openPolicyViolationsCountResult.rows[0],
      periodEnd: input.periodEnd,
      periodStart: input.periodStart,
      planLimitRows: planLimitResult.rows,
      planUsageRow: planUsageResult.rows[0],
      policyViolationRows: policyViolationResult.rows,
      recentAuditRows: recentAuditResult.rows,
      roleActivityRows: roleActivityResult.rows,
      tenantExternalKey: input.tenantExternalKey
    });

    return {
      criticalRiskCount: usageReport.recentPolicyViolations.filter(
        (violation) => violation.severity === "critical"
      ).length,
      recordCount: workerUsageReportRecordCount(usageReport),
      remediationActionCount: 0,
      riskCount: usageReport.summary.openPolicyViolations
    };
  }

  const metricsResult = await input.client.query(reportExportEvidenceMetricsSql, [
    input.tenantUuid,
    input.periodStart,
    input.periodEnd,
    reportExportEvidenceRecordTypes(input.reportType)
  ]);

  return reportExportEvidenceMetricsFromRow(metricsResult.rows[0]);
}

function buildWorkerReportExport(input: {
  authority: WorkerSessionAuthority;
  id: string;
  metrics: WorkerReportExportMetrics;
  now: string;
  periodEnd: string;
  periodStart: string;
  requestBody: WorkerReportExportCreateInput;
  tenantExternalKey: string;
}): WorkerReportExport {
  return {
    completedAt: input.now,
    createdAt: input.now,
    criticalRiskCount: input.metrics.criticalRiskCount,
    downloadUrl: `digentra://reports/${input.tenantExternalKey}/${input.id}.${input.requestBody.format}`,
    format: input.requestBody.format,
    id: input.id,
    periodEnd: input.periodEnd,
    periodStart: input.periodStart,
    recordCount: input.metrics.recordCount,
    remediationActionCount: input.metrics.remediationActionCount,
    reportType: input.requestBody.reportType,
    requestedById: input.authority.userExternalKey,
    requestedByName: input.authority.userName,
    riskCount: input.metrics.riskCount,
    status: "completed",
    tenantId: input.tenantExternalKey
  };
}

function workerReportExportRecordWrite(input: {
  occurredAt: string;
  reportExport: WorkerReportExport;
}): WorkerOperationalRecordWrite {
  return {
    completedAt: input.reportExport.completedAt,
    externalKey: input.reportExport.id,
    occurredAt: input.occurredAt,
    orderIndex: 0,
    payload: { ...input.reportExport },
    recordType: "report_export",
    relatedEntityId: input.reportExport.reportType,
    relatedEntityType: "report_export_type",
    status: input.reportExport.status,
    title: `Report export: ${input.reportExport.reportType}`
  };
}

function reportExportCompletedAuditMetadata(
  reportExport: WorkerReportExport
): Record<string, string | number | boolean | null> {
  return {
    criticalRiskCount: reportExport.criticalRiskCount,
    format: reportExport.format,
    recordCount: reportExport.recordCount,
    remediationActionCount: reportExport.remediationActionCount,
    reportType: reportExport.reportType,
    riskCount: reportExport.riskCount
  };
}

function reportExportRequestedAuditMetadata(
  reportExport: WorkerReportExport
): Record<string, string | number | boolean | null> {
  return {
    format: reportExport.format,
    periodEnd: reportExport.periodEnd,
    periodStart: reportExport.periodStart,
    reportType: reportExport.reportType
  };
}

function procurementEvidenceStatus(
  blocked: boolean,
  needsAttention: boolean
): EnterpriseProcurementReadinessStatus {
  if (blocked) {
    return "blocked";
  }

  return needsAttention ? "needs_attention" : "ready";
}

function procurementStatusFromItems(
  items: ProcurementEvidenceItem[]
): EnterpriseProcurementReadinessStatus {
  if (items.some((item) => item.status === "blocked")) {
    return "blocked";
  }

  return items.some((item) => item.status === "needs_attention")
    ? "needs_attention"
    : "ready";
}

function procurementTrustStatusFromControls(
  controls: EnterpriseTrustControlStatus[]
): EnterpriseProcurementReadinessStatus {
  if (controls.includes("blocked")) {
    return "blocked";
  }

  return controls.includes("needs_attention") ? "needs_attention" : "ready";
}

function tenantSsoStatus(value: unknown): EnterpriseTenantSsoStatus {
  const candidate = nonEmptyString(value);

  return candidate && enterpriseTenantSsoStatuses.has(candidate as EnterpriseTenantSsoStatus)
    ? (candidate as EnterpriseTenantSsoStatus)
    : "not_connected";
}

function procurementTenantProfileFromRow(
  row: QueryResultRow | undefined,
  tenantExternalKey: string
): EnterpriseTenantProcurementProfile {
  if (!row) {
    throw new Error("procurement_tenant_profile_missing");
  }

  const settings = isRecord(row.settings) ? row.settings : {};
  const sso = isRecord(settings.sso) ? settings.sso : settings;
  const securityPolicy = isRecord(settings.securityPolicy) ? settings.securityPolicy : settings;

  return {
    allowedEmailDomains: stringArray(securityPolicy.allowedEmailDomains),
    dataRetentionDays: nonNegativeInteger(securityPolicy.dataRetentionDays, 0),
    legalHoldEnabled: booleanValue(securityPolicy.legalHoldEnabled, false),
    name: nonEmptyString(row.name) ?? tenantExternalKey,
    ssoEnforcedForStaff: booleanValue(sso.enforcedForStaff, false),
    ssoEnforcedForStudents: booleanValue(sso.enforcedForStudents, false),
    ssoProvider: nonEmptyString(sso.provider) ?? "unconfigured",
    ssoStatus: tenantSsoStatus(sso.status)
  };
}

function ssoMappingRoles(row: QueryResultRow): EnterpriseRole[] {
  const payload = isRecord(row.payload) ? row.payload : {};

  return stringArray(payload.assignedRoles).filter((role): role is EnterpriseRole =>
    enterpriseRoles.has(role as EnterpriseRole)
  );
}

function ssoMappingStatus(row: QueryResultRow): string {
  const payload = isRecord(row.payload) ? row.payload : {};

  return nonEmptyString(payload.status) ?? nonEmptyString(row.status) ?? "disabled";
}

function buildSsoReadinessSummaryFromPostgres(input: {
  activeStaffSessions: number;
  auditSignalsRow?: QueryResultRow;
  mappingRows: QueryResultRow[];
  tenantExternalKey: string;
  tenantProfile: EnterpriseTenantProcurementProfile;
}): EnterpriseSsoReadinessSummary {
  const enabledMappings = input.mappingRows.filter((row) => ssoMappingStatus(row) === "enabled");
  const staffMappings = enabledMappings.filter((row) =>
    ssoMappingRoles(row).some((role) => role !== "student")
  );
  const adminMappings = enabledMappings.filter((row) =>
    ssoMappingRoles(row).some((role) =>
      ["owner", "school_admin", "curriculum_lead"].includes(role)
    )
  );
  const blockedSessionAttempts = nonNegativeInteger(
    input.auditSignalsRow?.blocked_session_attempts,
    0
  );
  const latestEvaluationAt = isoTimestamp(input.auditSignalsRow?.latest_evaluation_at);
  const latestSsoSessionAt = isoTimestamp(input.auditSignalsRow?.latest_sso_session_at);
  const providerConnected = input.tenantProfile.ssoStatus === "connected";
  const hasStaffMapping = staffMappings.length > 0;
  const staffEnforcementReady =
    input.tenantProfile.ssoEnforcedForStaff &&
    providerConnected &&
    hasStaffMapping;
  const status: EnterpriseSsoReadinessStatus =
    input.tenantProfile.ssoEnforcedForStaff && (!providerConnected || !hasStaffMapping)
      ? "blocked"
      : !input.tenantProfile.ssoEnforcedForStaff || !adminMappings.length
        ? "needs_attention"
        : "ready";

  return {
    activeStaffSessions: input.activeStaffSessions,
    adminMappings: adminMappings.length,
    blockedSessionAttempts,
    enabledMappings: enabledMappings.length,
    enforcedForStaff: input.tenantProfile.ssoEnforcedForStaff,
    enforcedForStudents: input.tenantProfile.ssoEnforcedForStudents,
    evidence: [
      `${input.tenantProfile.ssoProvider} is ${input.tenantProfile.ssoStatus}`,
      input.tenantProfile.ssoEnforcedForStaff ? "Staff SSO enforced" : "Staff SSO optional",
      `${staffMappings.length} enabled staff mapping(s)`,
      `${adminMappings.length} privileged admin mapping(s)`,
      `${input.activeStaffSessions} active staff session(s)`
    ],
    generatedAt: new Date().toISOString(),
    ...(latestEvaluationAt ? { latestEvaluationAt } : {}),
    ...(latestSsoSessionAt ? { latestSsoSessionAt } : {}),
    provider: input.tenantProfile.ssoProvider,
    providerStatus: input.tenantProfile.ssoStatus,
    recommendedActions: [
      ...(!providerConnected ? ["Connect the identity provider before procurement sign-off."] : []),
      ...(!input.tenantProfile.ssoEnforcedForStaff
        ? ["Require SSO for staff before district launch."]
        : []),
      ...(!hasStaffMapping ? ["Enable at least one staff SSO claim mapping."] : []),
      ...(!adminMappings.length ? ["Enable an admin SSO claim mapping for district operators."] : []),
      ...(blockedSessionAttempts ? ["Review blocked SSO/session attempts in the audit log."] : []),
      ...(staffEnforcementReady && !latestSsoSessionAt
        ? ["Run an SSO session smoke test before procurement review."]
        : [])
    ].slice(0, 6),
    staffMappings: staffMappings.length,
    status,
    tenantId: input.tenantExternalKey
  };
}

function idpDirectoryReadinessRowFromQueryRow(row: QueryResultRow): IdpDirectoryReadinessRow {
  return {
    external_key: nonEmptyString(row.external_key) ?? "",
    payload: row.payload,
    payload_integrity_version: nonEmptyString(row.payload_integrity_version) ?? null,
    payload_sha256: nonEmptyString(row.payload_sha256) ?? null,
    record_type: nonEmptyString(row.record_type) ?? null,
    status: nonEmptyString(row.status) ?? null,
    title: nonEmptyString(row.title) ?? null,
    updated_at: row.updated_at instanceof Date || typeof row.updated_at === "string"
      ? row.updated_at
      : null
  };
}

async function idpDirectoryPayloadFromRow(
  row: IdpDirectoryReadinessRow
): Promise<Record<string, unknown>> {
  await assertOperationalRecordPayloadDigest(row);

  if (!isRecord(row.payload)) {
    throw new Error("invalid_idp_directory_readiness_payload");
  }

  return row.payload;
}

function requiredSetValue<T extends string>(
  value: unknown,
  allowed: Set<T>,
  errorCode: string
): T {
  const candidate = nonEmptyString(value);

  if (!candidate || !allowed.has(candidate as T)) {
    throw new Error(errorCode);
  }

  return candidate as T;
}

function idpDirectorySummaryMetrics(payload: Record<string, unknown>) {
  const summary = isRecord(payload.summary) ? payload.summary : {};

  return {
    errors: nonNegativeInteger(summary.errors, 0),
    staffToCreate: nonNegativeInteger(summary.staffToCreate, 0),
    staffToDeprovision: nonNegativeInteger(summary.staffToDeprovision, 0),
    staffToUpdate: nonNegativeInteger(summary.staffToUpdate, 0),
    warnings: nonNegativeInteger(summary.warnings, 0)
  };
}

async function buildIdpDirectoryReadinessSummaryFromPostgres(input: {
  rows: QueryResultRow[];
  tenantExternalKey: string;
}): Promise<EnterpriseIdpDirectoryReadinessSummary> {
  const jobs: { enabled: boolean; webhookConfigured: boolean }[] = [];
  const runs: {
    appliedAt?: string;
    createdAt?: string;
    mode: IdpDirectorySyncMode;
    providerName: string;
    status: IdpDirectorySyncRunStatus;
    summary: ReturnType<typeof idpDirectorySummaryMetrics>;
    updatedAt?: string;
  }[] = [];
  const eventStatuses: IdpDirectoryEventStatus[] = [];

  for (const queryRow of input.rows) {
    const row = idpDirectoryReadinessRowFromQueryRow(queryRow);
    const payload = await idpDirectoryPayloadFromRow(row);
    const recordType = requiredSetValue(
      row.record_type,
      new Set(idpDirectoryReadinessRecordTypes),
      "invalid_idp_directory_readiness_record_type"
    );

    if (recordType === "idp_directory_sync_job") {
      jobs.push({
        enabled: booleanValue(payload.enabled, false),
        webhookConfigured:
          booleanValue(payload.webhookEnabled, false) &&
          booleanValue(payload.webhookSecretConfigured, false)
      });
      continue;
    }

    if (recordType === "idp_directory_sync_run") {
      runs.push({
        appliedAt: isoTimestamp(payload.appliedAt),
        createdAt: isoTimestamp(payload.createdAt),
        mode: requiredSetValue(
          payload.mode,
          idpDirectorySyncModes,
          "invalid_idp_directory_sync_run_mode"
        ),
        providerName:
          nonEmptyString(payload.providerName) ??
          nonEmptyString(row.title) ??
          nonEmptyString(row.external_key) ??
          "Unknown provider",
        status: requiredSetValue(
          payload.status ?? row.status,
          idpDirectorySyncRunStatuses,
          "invalid_idp_directory_sync_run_status"
        ),
        summary: idpDirectorySummaryMetrics(payload),
        updatedAt: isoTimestamp(row.updated_at)
      });
      continue;
    }

    eventStatuses.push(
      requiredSetValue(
        payload.status ?? row.status,
        idpDirectoryEventStatuses,
        "invalid_idp_directory_event_status"
      )
    );
  }

  runs.sort((left, right) => {
    const leftTimestamp = Date.parse(left.appliedAt ?? left.createdAt ?? left.updatedAt ?? "");
    const rightTimestamp = Date.parse(right.appliedAt ?? right.createdAt ?? right.updatedAt ?? "");

    return (Number.isFinite(rightTimestamp) ? rightTimestamp : 0) -
      (Number.isFinite(leftTimestamp) ? leftTimestamp : 0);
  });

  const latestRun = runs[0];
  const completedRuns = runs.filter((run) => run.status === "completed").length;
  const blockedRuns = runs.filter((run) => run.status === "blocked").length;
  const enabledJobs = jobs.filter((job) => job.enabled).length;
  const queuedEvents = eventStatuses.filter(
    (status) => status === "queued" || status === "processing"
  ).length;
  const retryingEvents = eventStatuses.filter((status) => status === "retrying").length;
  const deadLetterEvents = eventStatuses.filter((status) => status === "dead_letter").length;
  const webhookConfigured = jobs.some((job) => job.webhookConfigured);
  const status: EnterpriseIdpDirectoryReadinessStatus =
    deadLetterEvents > 0 || latestRun?.status === "blocked"
      ? "blocked"
      : latestRun?.status === "completed" || enabledJobs > 0
        ? "ready"
        : "needs_attention";
  const latestRunAt = latestRun?.appliedAt ?? latestRun?.createdAt ?? latestRun?.updatedAt;

  return {
    blockedRuns,
    completedRuns,
    deadLetterEvents,
    enabledJobs,
    evidence: latestRun
      ? [
          `${latestRun.providerName} ${latestRun.mode} run ${latestRun.status}`,
          `${latestRun.summary.staffToCreate} create, ${latestRun.summary.staffToUpdate} update, ${latestRun.summary.staffToDeprovision} deprovision`,
          `${latestRun.summary.errors} error(s), ${latestRun.summary.warnings} warning(s)`,
          `${queuedEvents} queued, ${retryingEvents} retrying, ${deadLetterEvents} dead-lettered event(s)`
        ]
      : [
          "No IdP directory sync run has been recorded.",
          `${enabledJobs} enabled scheduled job(s)`,
          `${queuedEvents} queued, ${retryingEvents} retrying, ${deadLetterEvents} dead-lettered event(s)`
    ],
    generatedAt: new Date().toISOString(),
    jobsTotal: jobs.length,
    ...(latestRunAt ? { latestRunAt } : {}),
    ...(latestRun ? { latestRunStatus: latestRun.status } : {}),
    queuedEvents,
    recommendedActions: [
      ...(deadLetterEvents ? ["Resolve dead-lettered IdP directory events."] : []),
      ...(latestRun?.status === "blocked"
        ? ["Fix blocked IdP directory sync issues and rerun reconciliation."]
        : []),
      ...(!latestRun && !enabledJobs
        ? ["Run an IdP directory dry-run and apply clean reconciliation results."]
        : []),
      ...(!webhookConfigured ? ["Configure a signed IdP webhook before automated rollout."] : [])
    ].slice(0, 6),
    retryingEvents,
    status,
    syncRunsTotal: runs.length,
    tenantId: input.tenantExternalKey,
    webhookConfigured
  };
}

function rowStatus<T extends string>(
  value: unknown,
  fallback: unknown,
  allowed: Set<T>,
  defaultValue: T
): T {
  const candidate = nonEmptyString(value) ?? nonEmptyString(fallback);

  return candidate && allowed.has(candidate as T) ? (candidate as T) : defaultValue;
}

function procurementOperationalCountsFromRows(
  rows: ContinuityRow[],
  identityRow: QueryResultRow | undefined
): ProcurementOperationalCounts {
  const counts: ProcurementOperationalCounts = {
    activeSessions: nonNegativeInteger(identityRow?.active_sessions, 0),
    activeStudents: nonNegativeInteger(identityRow?.active_students, 0),
    activeTeachers: nonNegativeInteger(identityRow?.active_teachers, 0),
    completedAccessReviews: nonNegativeInteger(identityRow?.completed_access_reviews, 0),
    completedPolicyWorkOrders: 0,
    criticalOpenPolicyViolations: 0,
    dataExports: 0,
    deprovisionedTeachers: nonNegativeInteger(identityRow?.deprovisioned_teachers, 0),
    directoryEventsDeadLetter: 0,
    directoryEventsQueued: 0,
    directoryEventsRetrying: 0,
    directorySyncJobs: 0,
    directorySyncRuns: 0,
    enabledClaimMappings: 0,
    openDataSubjectRequests: 0,
    openImportIssues: 0,
    openPolicyViolations: 0,
    policyWorkOrdersActive: 0,
    reportExports: 0,
    retentionRuns: 0,
    revokedSessions: nonNegativeInteger(identityRow?.revoked_sessions, 0),
    rosterSyncRuns: 0,
    totalAiSafetyEvaluations: 0,
    totalCompliancePolicies: 0
  };

  for (const row of rows) {
    const payload = isRecord(row.payload) ? row.payload : {};

    switch (row.record_type) {
      case "compliance_policy": {
        counts.totalCompliancePolicies += rowStatus(
          payload.status,
          row.status,
          new Set(["enabled", "disabled"]),
          "enabled"
        ) === "enabled"
          ? 1
          : 0;
        break;
      }
      case "data_export": {
        counts.dataExports += 1;
        break;
      }
      case "data_retention_run": {
        const status = rowStatus(
          payload.status,
          row.status,
          retentionRunStatuses,
          "scheduled"
        );
        counts.retentionRuns += 1;
        counts.latestRetentionRunStatus = counts.latestRetentionRunStatus ?? status;
        counts.latestRetentionRunAt =
          counts.latestRetentionRunAt ??
          isoTimestamp(payload.completedAt) ??
          isoTimestamp(payload.createdAt) ??
          isoTimestamp(row.updated_at);
        break;
      }
      case "data_subject_request": {
        const status = rowStatus(
          payload.status,
          row.status,
          dataSubjectRequestStatuses,
          "open"
        );
        if (status === "open" || status === "in_review") {
          counts.openDataSubjectRequests += 1;
        }
        break;
      }
      case "idp_directory_event": {
        const status = nonEmptyString(payload.status) ?? nonEmptyString(row.status) ?? "queued";
        if (status === "dead_letter") {
          counts.directoryEventsDeadLetter += 1;
        } else if (status === "retrying") {
          counts.directoryEventsRetrying += 1;
        } else if (status === "queued" || status === "processing") {
          counts.directoryEventsQueued += 1;
        }
        break;
      }
      case "idp_directory_sync_job": {
        counts.directorySyncJobs += 1;
        break;
      }
      case "idp_directory_sync_run": {
        counts.directorySyncRuns += 1;
        counts.latestDirectorySyncStatus =
          counts.latestDirectorySyncStatus ??
          nonEmptyString(payload.status) ??
          nonEmptyString(row.status);
        counts.latestDirectorySyncAt =
          counts.latestDirectorySyncAt ??
          isoTimestamp(payload.createdAt) ??
          isoTimestamp(row.updated_at);
        break;
      }
      case "launch_work_order": {
        const category = nonEmptyString(payload.category);
        const status = rowStatus(
          payload.status,
          row.status,
          launchWorkOrderStatuses,
          "open"
        );
        if (category === "policy_remediation") {
          if (status === "completed") {
            counts.completedPolicyWorkOrders += 1;
          } else {
            counts.policyWorkOrdersActive += 1;
          }
        }
        break;
      }
      case "policy_violation": {
        const status = rowStatus(
          payload.status,
          row.status,
          policyViolationStatuses,
          "open"
        );
        const severity = rowStatus(payload.severity, undefined, policySeverities, "warning");
        if (status !== "resolved") {
          counts.openPolicyViolations += 1;
          if (severity === "critical") {
            counts.criticalOpenPolicyViolations += 1;
          }
        }
        break;
      }
      case "report_export": {
        const status = rowStatus(payload.status, row.status, reportExportStatuses, "queued");
        counts.reportExports += 1;
        counts.latestReportExportAt =
          counts.latestReportExportAt ??
          (status === "completed"
            ? isoTimestamp(payload.completedAt) ?? isoTimestamp(payload.createdAt)
            : isoTimestamp(payload.createdAt)) ??
          isoTimestamp(row.updated_at);
        break;
      }
      case "roster_import_issue": {
        const status = nonEmptyString(payload.status) ?? nonEmptyString(row.status) ?? "open";
        if (status !== "resolved") {
          counts.openImportIssues += 1;
        }
        break;
      }
      case "roster_sync_run": {
        counts.rosterSyncRuns += 1;
        break;
      }
      case "sso_claim_mapping": {
        const status = nonEmptyString(payload.status) ?? nonEmptyString(row.status) ?? "disabled";
        if (status === "enabled") {
          counts.enabledClaimMappings += 1;
        }
        break;
      }
    }
  }

  return {
    ...counts,
    totalAiSafetyEvaluations: 0,
    activeStudents: Math.max(0, counts.activeStudents),
    activeTeachers: Math.max(0, counts.activeTeachers),
    completedAccessReviews: Math.max(0, counts.completedAccessReviews),
    deprovisionedTeachers: Math.max(0, counts.deprovisionedTeachers),
    revokedSessions: Math.max(0, counts.revokedSessions)
  };
}

function storageServiceEvidence(
  summary: ReturnType<typeof buildServiceHealthSummary>,
  limit = 2
): string[] {
  const check = summary.checks.find((item) => item.id === "svc_storage");

  return check?.evidence.slice(0, limit).map((item) => `Storage ledger: ${item}`) ?? [];
}

function storageServiceAction(summary: ReturnType<typeof buildServiceHealthSummary>): string | undefined {
  const check = summary.checks.find((item) => item.id === "svc_storage");

  if (!check || check.status === "operational") {
    return undefined;
  }

  return check.action ?? `Review ${check.name} health evidence.`;
}

function buildProcurementReadinessPacket(input: {
  accessibility: ReturnType<typeof buildAccessibilitySummary>;
  auditIntegrity: AuditIntegrityReport;
  continuity: ReturnType<typeof buildContinuitySummary>;
  counts: ProcurementOperationalCounts;
  incidentQueue: EnterpriseIncidentQueueSummary;
  launchWorkOrders: LaunchWorkOrderQueueSummary;
  legalPrivacy: ReturnType<typeof buildLegalPrivacySummary>;
  serviceHealth: ReturnType<typeof buildServiceHealthSummary>;
  supportSla: ReturnType<typeof buildSupportSlaSummary>;
  tenantExternalKey: string;
  tenantProfile: EnterpriseTenantProcurementProfile;
}) {
  const ssoReady =
    input.tenantProfile.ssoStatus === "connected" &&
    input.tenantProfile.ssoEnforcedForStaff;
  const dataReady =
    input.tenantProfile.dataRetentionDays > 0 &&
    input.tenantProfile.allowedEmailDomains.length > 0;
  const storageEvidence = storageServiceEvidence(input.serviceHealth);
  const storageAction = storageServiceAction(input.serviceHealth);
  const trustControls: EnterpriseTrustControlStatus[] = [
    input.auditIntegrity.valid ? "met" : "blocked",
    ssoReady && input.counts.enabledClaimMappings > 0
      ? "met"
      : input.tenantProfile.ssoStatus === "connected"
        ? "needs_attention"
        : "blocked",
    input.counts.directoryEventsDeadLetter > 0 ? "blocked" : "met",
    input.counts.openImportIssues > 0 ? "needs_attention" : "met",
    input.counts.completedAccessReviews > 0 ? "met" : "needs_attention",
    dataReady && input.counts.openDataSubjectRequests === 0 ? "met" : "needs_attention",
    input.legalPrivacy.status === "blocked"
      ? "blocked"
      : input.legalPrivacy.status === "needs_attention"
        ? "needs_attention"
        : "met",
    input.counts.criticalOpenPolicyViolations > 0
      ? "blocked"
      : input.counts.openPolicyViolations > 0
        ? "needs_attention"
        : "met",
    input.incidentQueue.sev1 > 0 || input.incidentQueue.breached > 0
      ? "blocked"
      : input.incidentQueue.active > 0 || input.incidentQueue.postmortemRequired > 0
        ? "needs_attention"
        : "met",
    input.serviceHealth.down > 0
      ? "blocked"
      : input.serviceHealth.degraded > 0
        ? "needs_attention"
        : "met",
    input.continuity.status === "blocked"
      ? "blocked"
      : input.continuity.status === "needs_attention"
        ? "needs_attention"
        : "met",
    input.supportSla.status === "blocked"
      ? "blocked"
      : input.supportSla.status === "needs_attention"
        ? "needs_attention"
        : "met",
    input.accessibility.status === "blocked"
      ? "blocked"
      : input.accessibility.status === "needs_attention"
        ? "needs_attention"
        : "met",
    input.launchWorkOrders.blocked > 0 || input.launchWorkOrders.breached > 0
      ? "blocked"
      : input.launchWorkOrders.open > 0 || input.launchWorkOrders.dueSoon > 0
        ? "needs_attention"
        : "met"
  ];
  const blockedControls = trustControls.filter((status) => status === "blocked").length;
  const attentionControls = trustControls.filter((status) => status === "needs_attention").length;
  const trustEvidenceScore = Math.max(
    0,
    Math.min(
      100,
      100 -
        blockedControls * 14 -
        attentionControls * 6 -
        Math.min(input.counts.openPolicyViolations * 2, 10) -
        Math.min(input.counts.openImportIssues * 2, 8) -
        input.serviceHealth.down * 10 -
        input.serviceHealth.degraded * 4 -
        (input.continuity.status === "blocked" ? 10 : input.continuity.status === "needs_attention" ? 4 : 0) -
        (input.legalPrivacy.status === "blocked" ? 10 : input.legalPrivacy.status === "needs_attention" ? 4 : 0) -
        (input.supportSla.status === "blocked" ? 8 : input.supportSla.status === "needs_attention" ? 3 : 0) -
        (input.accessibility.status === "blocked" ? 8 : input.accessibility.status === "needs_attention" ? 3 : 0)
    )
  );
  const trustStatus = procurementTrustStatusFromControls(trustControls);
  const trustAction =
    trustStatus === "ready"
      ? undefined
      : !input.auditIntegrity.valid
        ? input.auditIntegrity.firstInvalidReason ?? "Review audit integrity."
        : !ssoReady || input.counts.enabledClaimMappings === 0
          ? "Connect SSO and enable claim mappings before district rollout."
          : input.counts.criticalOpenPolicyViolations > 0
            ? "Resolve critical policy violations or attach remediation work orders."
            : "Resolve blocked trust evidence before procurement sign-off.";
  const evidenceItems: ProcurementEvidenceItem[] = [
    {
      action: trustAction,
      evidence: [
        `${trustEvidenceScore} trust score`,
        `${trustControls.length - blockedControls - attentionControls}/${trustControls.length} control(s) met`
      ],
      id: "procurement_trust_evidence",
      label: "Trust evidence bundle",
      ownerRole: "owner",
      status: trustStatus
    },
    {
      action: input.legalPrivacy.recommendedActions[0],
      evidence: [
        `${input.legalPrivacy.accepted}/${input.legalPrivacy.documentsTotal} legal document(s) accepted`,
        `${input.legalPrivacy.pending} pending, ${input.legalPrivacy.expired} expired`
      ],
      id: "procurement_legal_privacy",
      label: "Legal and privacy documents",
      ownerRole: "owner",
      status: input.legalPrivacy.status
    },
    {
      action: input.accessibility.recommendedActions[0],
      evidence: [
        `${input.accessibility.ready}/${input.accessibility.artifactsTotal} accessibility artifact(s) ready`,
        `${input.accessibility.blocked} blocker(s), ${input.accessibility.needsReview} review item(s)`
      ],
      id: "procurement_accessibility",
      label: "Accessibility and inclusion evidence",
      ownerRole: "school_admin",
      status: input.accessibility.status
    },
    {
      action: input.supportSla.recommendedActions[0],
      evidence: [
        `${input.supportSla.active} active support case(s)`,
        `${input.supportSla.breached} breached, ${input.supportSla.dueSoon} due soon`
      ],
      id: "procurement_support_sla",
      label: "Support SLA evidence",
      ownerRole: "school_admin",
      status: input.supportSla.status
    },
    {
      action: storageAction ?? input.serviceHealth.recommendedActions[0],
      evidence: [
        `${input.serviceHealth.operational}/${input.serviceHealth.servicesTotal} service(s) operational`,
        `${input.serviceHealth.degraded} degraded, ${input.serviceHealth.down} down`,
        `${input.serviceHealth.averageUptimePercent}% average uptime`,
        ...storageEvidence
      ],
      id: "procurement_service_health",
      label: "Platform service health",
      ownerRole: "owner",
      status: procurementEvidenceStatus(input.serviceHealth.down > 0, input.serviceHealth.degraded > 0)
    },
    {
      action: input.continuity.recommendedActions[0],
      evidence: [
        `${input.continuity.completedBackups}/${input.continuity.backupRuns} backup run(s) completed`,
        `Latest restore drill ${input.continuity.latestRestoreDrillStatus ?? "missing"}`
      ],
      id: "procurement_continuity",
      label: "Backup and restore continuity",
      ownerRole: "owner",
      status: input.continuity.status
    },
    {
      action: ssoReady ? undefined : "Connect and enforce staff SSO before procurement sign-off.",
      evidence: [
        `${input.tenantProfile.ssoProvider} ${input.tenantProfile.ssoStatus}`,
        input.tenantProfile.ssoEnforcedForStaff ? "Staff SSO enforced" : "Staff SSO not enforced"
      ],
      id: "procurement_identity",
      label: "Staff identity controls",
      ownerRole: "owner",
      status: procurementEvidenceStatus(!ssoReady, false)
    },
    {
      action: dataReady ? undefined : "Set explicit retention and allowed-domain controls.",
      evidence: [
        `${input.tenantProfile.dataRetentionDays} day retention policy`,
        `${input.tenantProfile.allowedEmailDomains.length} allowed email domain(s)`
      ],
      id: "procurement_data_controls",
      label: "Data retention and domain controls",
      ownerRole: "school_admin",
      status: procurementEvidenceStatus(!dataReady, false)
    },
    {
      action: input.auditIntegrity.valid
        ? undefined
        : input.auditIntegrity.firstInvalidReason ?? "Review audit integrity.",
      evidence: [
        `${input.auditIntegrity.sealedEntries}/${input.auditIntegrity.totalEntries} audit event(s) sealed`,
        input.auditIntegrity.latestHash
          ? `latest hash ${input.auditIntegrity.latestHash.slice(0, 16)}`
          : "no audit hash"
      ],
      id: "procurement_audit_integrity",
      label: "Audit integrity",
      ownerRole: "owner",
      status: procurementEvidenceStatus(!input.auditIntegrity.valid, false)
    }
  ];
  const status = procurementStatusFromItems(evidenceItems);
  const blocked = evidenceItems.filter((item) => item.status === "blocked").length;
  const needsAttention = evidenceItems.filter((item) => item.status === "needs_attention").length;
  const score = Math.max(0, Math.min(100, trustEvidenceScore - blocked * 8 - needsAttention * 3));
  const requiredActions = evidenceItems
    .map((item) => item.action)
    .filter((action): action is string => Boolean(action))
    .slice(0, 8);

  return {
    accessibility: input.accessibility,
    auditIntegrity: input.auditIntegrity,
    buyerSummary: [
      `${input.tenantProfile.name} procurement posture is ${status.replace(/_/g, " ")} with a score of ${score}.`,
      `${evidenceItems.length - blocked - needsAttention}/${evidenceItems.length} procurement evidence item(s) are ready.`,
      `${input.legalPrivacy.accepted}/${input.legalPrivacy.documentsTotal} legal/privacy document(s), ${input.accessibility.ready}/${input.accessibility.artifactsTotal} accessibility artifact(s), and ${input.supportSla.breached} breached support SLA(s).`
    ],
    continuity: input.continuity,
    evidenceItems,
    generatedAt: new Date().toISOString(),
    legalPrivacy: input.legalPrivacy,
    requiredActions,
    score,
    serviceHealth: input.serviceHealth,
    status,
    supportSla: input.supportSla,
    tenantId: input.tenantExternalKey,
    tenantName: input.tenantProfile.name,
    trustEvidenceScore
  };
}

function trustEvidenceStatusFromControls(
  controls: readonly EnterpriseTrustEvidenceControl[]
): EnterpriseProcurementReadinessStatus {
  if (controls.some((control) => control.status === "blocked")) {
    return "blocked";
  }

  return controls.some((control) => control.status === "needs_attention")
    ? "needs_attention"
    : "ready";
}

function launchCheckStatus(status: EnterpriseTrustControlStatus): LaunchReadinessCheckStatus {
  if (status === "blocked") {
    return "blocked";
  }

  return status === "needs_attention" ? "warning" : "passed";
}

function buildTrustEvidenceLaunchReadiness(
  controls: readonly EnterpriseTrustEvidenceControl[]
): LaunchReadinessReport {
  const launchControlIds = new Set([
    "sso_claim_mapping",
    "data_governance",
    "policy_remediation",
    "incident_response",
    "service_health",
    "continuity",
    "support_sla",
    "accessibility",
    "launch_operations"
  ]);
  const checks: LaunchReadinessCheck[] = controls
    .filter((control) => launchControlIds.has(control.id))
    .map((control) => ({
      blocking: control.status === "blocked",
      category: control.id === "support_sla"
        ? "onboarding"
        : control.id === "launch_operations"
          ? "capacity"
          : control.id === "policy_remediation"
            ? "policy"
            : control.id === "data_governance"
              ? "compliance"
              : control.id === "accessibility"
                ? "compliance"
                : "ai_governance",
      evidence: control.evidence.join(" | "),
      id: `trust_${control.id}`,
      message: control.action ?? control.evidence[0] ?? control.label,
      status: launchCheckStatus(control.status),
      title: control.label
    }));
  const blockers = checks.filter((check) => check.status === "blocked").length;
  const warnings = checks.filter((check) => check.status === "warning").length;

  return {
    blockers,
    checks,
    completedRequiredSteps: checks.filter((check) => check.status === "passed").length,
    generatedAt: new Date().toISOString(),
    ready: blockers === 0 && warnings === 0,
    requiredSteps: checks.length,
    warnings
  };
}

function buildEnterpriseTrustEvidencePacketFromPostgres(input: {
  accessibility: ReturnType<typeof buildAccessibilitySummary>;
  auditIntegrity: AuditIntegrityReport;
  continuity: ReturnType<typeof buildContinuitySummary>;
  counts: ProcurementOperationalCounts;
  incidentQueue: EnterpriseIncidentQueueSummary;
  launchWorkOrders: LaunchWorkOrderQueueSummary;
  legalPrivacy: ReturnType<typeof buildLegalPrivacySummary>;
  serviceHealth: ReturnType<typeof buildServiceHealthSummary>;
  supportSla: ReturnType<typeof buildSupportSlaSummary>;
  tenantExternalKey: string;
  tenantProfile: EnterpriseTenantProcurementProfile;
}): EnterpriseTrustEvidencePacket {
  const ssoReady =
    input.tenantProfile.ssoStatus === "connected" &&
    input.tenantProfile.ssoEnforcedForStaff;
  const dataReady =
    input.tenantProfile.dataRetentionDays > 0 &&
    input.tenantProfile.allowedEmailDomains.length > 0;
  const controls: EnterpriseTrustEvidenceControl[] = [
    {
      action: input.auditIntegrity.valid
        ? undefined
        : input.auditIntegrity.firstInvalidReason ?? "Review audit integrity.",
      category: "security",
      evidence: [
        `${input.auditIntegrity.sealedEntries}/${input.auditIntegrity.totalEntries} audit event(s) sealed`,
        input.auditIntegrity.latestHash
          ? `latest hash ${input.auditIntegrity.latestHash.slice(0, 16)}`
          : "no audit hash yet"
      ],
      id: "audit_integrity",
      label: "Tamper-evident audit chain",
      ownerRole: "owner",
      status: input.auditIntegrity.valid ? "met" : "blocked"
    },
    {
      action:
        ssoReady && input.counts.enabledClaimMappings > 0
          ? undefined
          : "Connect SSO, enforce staff SSO, and enable claim mappings before district rollout.",
      category: "identity",
      evidence: [
        `${input.tenantProfile.ssoProvider} is ${input.tenantProfile.ssoStatus}`,
        input.tenantProfile.ssoEnforcedForStaff ? "staff SSO enforced" : "staff SSO not enforced",
        `${input.counts.enabledClaimMappings} enabled claim mapping(s)`
      ],
      id: "sso_claim_mapping",
      label: "SSO claim mapping",
      ownerRole: "school_admin",
      status:
        ssoReady && input.counts.enabledClaimMappings > 0
          ? "met"
          : input.tenantProfile.ssoStatus === "connected"
            ? "needs_attention"
            : "blocked"
    },
    {
      action:
        input.counts.directoryEventsDeadLetter > 0
          ? "Resolve dead-lettered IdP directory events before rollout expansion."
          : input.counts.directorySyncRuns || input.counts.directorySyncJobs
            ? undefined
            : "Run an IdP directory dry-run and attach reconciliation evidence.",
      category: "identity",
      evidence: [
        `${input.counts.directorySyncJobs} directory sync job(s)`,
        `${input.counts.directorySyncRuns} directory sync run(s)`,
        `${input.counts.directoryEventsQueued} queued, ${input.counts.directoryEventsRetrying} retrying, ${input.counts.directoryEventsDeadLetter} dead-lettered event(s)`
      ],
      id: "idp_directory_sync",
      label: "IdP directory reconciliation",
      ownerRole: "school_admin",
      status:
        input.counts.directoryEventsDeadLetter > 0
          ? "blocked"
          : input.counts.directorySyncRuns || input.counts.directorySyncJobs
            ? "met"
            : "needs_attention"
    },
    {
      action: input.counts.openImportIssues
        ? "Resolve roster import issues before rollout expansion."
        : undefined,
      category: "governance",
      evidence: [
        `${input.counts.activeTeachers} active teacher(s)`,
        `${input.counts.activeStudents} active student(s)`,
        `${input.counts.rosterSyncRuns} roster sync run(s)`,
        `${input.counts.openImportIssues} open roster import issue(s)`
      ],
      id: "roster_reconciliation",
      label: "Roster reconciliation",
      ownerRole: "school_admin",
      status: input.counts.openImportIssues > 0 ? "needs_attention" : "met"
    },
    {
      action: input.counts.completedAccessReviews
        ? undefined
        : "Complete an access review before renewal evidence export.",
      category: "security",
      evidence: [
        `${input.counts.completedAccessReviews} completed access review(s)`,
        `${input.counts.activeSessions} active session(s)`,
        `${input.counts.revokedSessions} revoked session(s)`
      ],
      id: "access_review",
      label: "Access review recertification",
      ownerRole: "owner",
      status: input.counts.completedAccessReviews ? "met" : "needs_attention"
    },
    {
      action:
        dataReady && input.counts.openDataSubjectRequests === 0
          ? undefined
          : "Set retention/domain controls and close open data subject requests.",
      category: "data",
      evidence: [
        `${input.tenantProfile.dataRetentionDays} day retention policy`,
        `${input.counts.retentionRuns} retention run(s)`,
        `${input.counts.dataExports} data export(s)`,
        `${input.counts.openDataSubjectRequests} open data subject request(s)`
      ],
      id: "data_governance",
      label: "Data governance and retention",
      ownerRole: "school_admin",
      status:
        dataReady && input.counts.openDataSubjectRequests === 0
          ? "met"
          : "needs_attention"
    },
    {
      action:
        input.legalPrivacy.status === "ready"
          ? undefined
          : input.legalPrivacy.recommendedActions[0] ??
            "Complete legal/privacy evidence before district rollout.",
      category: "data",
      evidence: [
        `${input.legalPrivacy.accepted}/${input.legalPrivacy.documentsTotal} document(s) accepted`,
        `${input.legalPrivacy.pending} pending, ${input.legalPrivacy.expired} expired`,
        input.legalPrivacy.latestAcceptedAt
          ? `latest acceptance ${input.legalPrivacy.latestAcceptedAt}`
          : "no legal acceptance evidence"
      ],
      id: "legal_privacy_readiness",
      label: "Legal and privacy readiness",
      ownerRole: "owner",
      status: input.legalPrivacy.status === "ready" ? "met" : input.legalPrivacy.status
    },
    {
      action:
        input.counts.criticalOpenPolicyViolations > 0
          ? "Resolve critical policy violations or attach remediation work orders."
          : input.counts.openPolicyViolations > 0
            ? "Resolve or acknowledge open policy violations before trust export."
            : undefined,
      category: "governance",
      evidence: [
        `${input.counts.totalCompliancePolicies} compliance policie(s)`,
        `${input.counts.openPolicyViolations} open policy violation(s)`,
        `${input.counts.completedPolicyWorkOrders} completed policy work order(s)`
      ],
      id: "policy_remediation",
      label: "Policy remediation evidence",
      ownerRole: "owner",
      status:
        input.counts.criticalOpenPolicyViolations > 0
          ? "blocked"
          : input.counts.openPolicyViolations > 0
            ? "needs_attention"
            : "met"
    },
    {
      action:
        input.incidentQueue.sev1 > 0 || input.incidentQueue.breached > 0
          ? "Resolve SEV1 or breached incident SLAs before launch expansion."
          : input.incidentQueue.active > 0 || input.incidentQueue.postmortemRequired > 0
            ? "Confirm owners and postmortems for active incidents."
            : undefined,
      category: "operations",
      evidence: [
        `${input.incidentQueue.active} active incident(s)`,
        `${input.incidentQueue.sev1} SEV1, ${input.incidentQueue.sev2} SEV2`,
        `${input.incidentQueue.breached} breached SLA(s), ${input.incidentQueue.postmortemRequired} postmortem required`
      ],
      id: "incident_response",
      label: "Incident response readiness",
      ownerRole: "owner",
      status:
        input.incidentQueue.sev1 > 0 || input.incidentQueue.breached > 0
          ? "blocked"
          : input.incidentQueue.active > 0 || input.incidentQueue.postmortemRequired > 0
            ? "needs_attention"
            : "met"
    },
    {
      action:
        input.serviceHealth.status === "operational"
          ? undefined
          : input.serviceHealth.recommendedActions[0] ?? "Review service health evidence.",
      category: "operations",
      evidence: [
        `${input.serviceHealth.operational}/${input.serviceHealth.servicesTotal} service(s) operational`,
        `${input.serviceHealth.degraded} degraded, ${input.serviceHealth.down} down`,
        `${input.serviceHealth.averageUptimePercent}% average uptime`
      ],
      id: "service_health",
      label: "Platform service health",
      ownerRole: "owner",
      status:
        input.serviceHealth.down > 0
          ? "blocked"
          : input.serviceHealth.degraded > 0
            ? "needs_attention"
            : "met"
    },
    {
      action:
        input.continuity.status === "ready"
          ? undefined
          : input.continuity.recommendedActions[0] ??
            "Run a restore drill and attach backup evidence before launch expansion.",
      category: "operations",
      evidence: [
        `${input.continuity.completedBackups}/${input.continuity.backupRuns} backup run(s) completed`,
        `${input.continuity.failedBackups} failed backup run(s)`,
        `latest restore drill ${input.continuity.latestRestoreDrillStatus ?? "missing"}`
      ],
      id: "continuity",
      label: "Backup and restore continuity",
      ownerRole: "owner",
      status: input.continuity.status === "ready" ? "met" : input.continuity.status
    },
    {
      action:
        input.supportSla.status === "ready"
          ? undefined
          : input.supportSla.recommendedActions[0] ?? "Review support SLA evidence.",
      category: "operations",
      evidence: [
        `${input.supportSla.active} active support case(s)`,
        `${input.supportSla.breached} breached, ${input.supportSla.dueSoon} due soon`,
        `${input.supportSla.p1} P1, ${input.supportSla.p2} P2`
      ],
      id: "support_sla",
      label: "Support SLA readiness",
      ownerRole: "school_admin",
      status: input.supportSla.status === "ready" ? "met" : input.supportSla.status
    },
    {
      action:
        input.accessibility.status === "ready"
          ? undefined
          : input.accessibility.recommendedActions[0] ??
            "Complete accessibility evidence before procurement review.",
      category: "accessibility",
      evidence: [
        `${input.accessibility.ready}/${input.accessibility.artifactsTotal} accessibility artifact(s) ready`,
        `${input.accessibility.blocked} blocked, ${input.accessibility.needsReview} needs review`
      ],
      id: "accessibility",
      label: "Accessibility and inclusion evidence",
      ownerRole: "school_admin",
      status: input.accessibility.status === "ready" ? "met" : input.accessibility.status
    },
    {
      action:
        input.launchWorkOrders.blocked > 0 || input.launchWorkOrders.breached > 0
          ? "Resolve blocked or breached launch work orders before expansion."
          : input.launchWorkOrders.open > 0 || input.launchWorkOrders.dueSoon > 0
            ? "Review open launch work orders and upcoming SLA deadlines."
            : undefined,
      category: "operations",
      evidence: [
        `${input.launchWorkOrders.open} open launch work order(s)`,
        `${input.launchWorkOrders.blocked} blocked, ${input.launchWorkOrders.breached} breached`,
        `${input.launchWorkOrders.dueSoon} due soon, ${input.launchWorkOrders.completed} completed`
      ],
      id: "launch_operations",
      label: "Launch operations queue",
      ownerRole: "owner",
      status:
        input.launchWorkOrders.blocked > 0 || input.launchWorkOrders.breached > 0
          ? "blocked"
          : input.launchWorkOrders.open > 0 || input.launchWorkOrders.dueSoon > 0
            ? "needs_attention"
            : "met"
    }
  ];
  const status = trustEvidenceStatusFromControls(controls);
  const blocked = controls.filter((control) => control.status === "blocked").length;
  const needsAttention = controls.filter((control) => control.status === "needs_attention").length;
  const met = controls.length - blocked - needsAttention;
  const score = Math.max(
    0,
    Math.min(
      100,
      100 -
        blocked * 12 -
        needsAttention * 5 -
        Math.min(input.counts.openPolicyViolations * 2, 10) -
        Math.min(input.counts.openImportIssues * 2, 8) -
        input.serviceHealth.down * 10 -
        input.serviceHealth.degraded * 4
    )
  );
  const launchReadiness = buildTrustEvidenceLaunchReadiness(controls);
  const recommendedActions = [
    ...controls
      .map((control) => control.action)
      .filter((action): action is string => Boolean(action)),
    ...input.legalPrivacy.recommendedActions,
    ...input.accessibility.recommendedActions,
    ...input.supportSla.recommendedActions,
    ...input.continuity.recommendedActions,
    ...input.serviceHealth.recommendedActions
  ].slice(0, 10);

  return {
    accessibilitySummary: {
      artifactsTotal: input.accessibility.artifactsTotal,
      blocked: input.accessibility.blocked,
      latestReviewAt: input.accessibility.latestReviewAt,
      needsReview: input.accessibility.needsReview,
      ready: input.accessibility.ready,
      status: input.accessibility.status
    },
    auditIntegrity: input.auditIntegrity,
    controls,
    dataGovernanceSummary: {
      dataExports: input.counts.dataExports,
      legalHoldEnabled: input.tenantProfile.legalHoldEnabled,
      latestRetentionRunAt: input.counts.latestRetentionRunAt,
      openDataSubjectRequests: input.counts.openDataSubjectRequests,
      retentionDays: input.tenantProfile.dataRetentionDays,
      retentionRuns: input.counts.retentionRuns
    },
    executiveSummary: [
      `${input.tenantProfile.name} trust evidence is ${status.replace(/_/g, " ")} with a score of ${score}.`,
      `${met}/${controls.length} enterprise control(s) are met; ${blocked} blocked and ${needsAttention} need attention.`,
      `${input.auditIntegrity.sealedEntries}/${input.auditIntegrity.totalEntries} audit event(s) are sealed and ${input.serviceHealth.operational}/${input.serviceHealth.servicesTotal} service(s) are operational.`
    ],
    generatedAt: new Date().toISOString(),
    identitySummary: {
      directoryEventsDeadLetter: input.counts.directoryEventsDeadLetter,
      directoryEventsQueued: input.counts.directoryEventsQueued,
      directoryEventsRetrying: input.counts.directoryEventsRetrying,
      directorySyncJobs: input.counts.directorySyncJobs,
      directorySyncRuns: input.counts.directorySyncRuns,
      enabledClaimMappings: input.counts.enabledClaimMappings,
      enforcedForStaff: input.tenantProfile.ssoEnforcedForStaff,
      latestDirectorySyncAt: input.counts.latestDirectorySyncAt,
      latestDirectorySyncStatus: input.counts.latestDirectorySyncStatus,
      ssoProvider: input.tenantProfile.ssoProvider,
      ssoStatus: input.tenantProfile.ssoStatus,
      webhookConfigured:
        input.counts.directoryEventsQueued > 0 ||
        input.counts.directoryEventsRetrying > 0 ||
        input.counts.directoryEventsDeadLetter > 0
    },
    launchReadiness,
    operationsSummary: {
      activeIncidents: input.incidentQueue.active,
      averageServiceUptimePercent: input.serviceHealth.averageUptimePercent,
      breachedIncidentSlas: input.incidentQueue.breached,
      continuityStatus: input.continuity.status,
      degradedServices: input.serviceHealth.degraded,
      downServices: input.serviceHealth.down,
      failedBackups: input.continuity.failedBackups,
      latestBackupAt: input.continuity.latestBackupAt,
      latestIncidentAt: input.incidentQueue.incidents[0]?.createdAt,
      latestRestoreDrillAt: input.continuity.latestRestoreDrillAt,
      latestSupportCaseAt: input.supportSla.latestCaseAt,
      launchWorkOrdersBreached: input.launchWorkOrders.breached,
      launchWorkOrdersOpen: input.launchWorkOrders.open,
      legalDocumentsExpired: input.legalPrivacy.expired,
      legalDocumentsPending: input.legalPrivacy.pending,
      legalPrivacyStatus: input.legalPrivacy.status,
      postmortemRequired: input.incidentQueue.postmortemRequired,
      serviceHealthStatus: input.serviceHealth.status,
      sev1Incidents: input.incidentQueue.sev1,
      sev2Incidents: input.incidentQueue.sev2,
      supportCasesActive: input.supportSla.active,
      supportCasesBreached: input.supportSla.breached,
      supportCasesDueSoon: input.supportSla.dueSoon,
      supportSlaStatus: input.supportSla.status
    },
    policySummary: {
      activeWorkOrders: input.counts.policyWorkOrdersActive,
      completedWorkOrders: input.counts.completedPolicyWorkOrders,
      criticalOpenViolations: input.counts.criticalOpenPolicyViolations,
      enabledPolicies: input.counts.totalCompliancePolicies,
      openViolations: input.counts.openPolicyViolations
    },
    recommendedActions,
    rosterSummary: {
      activeStudents: input.counts.activeStudents,
      activeTeachers: input.counts.activeTeachers,
      deprovisionedTeachers: input.counts.deprovisionedTeachers,
      openImportIssues: input.counts.openImportIssues,
      rosterSyncRuns: input.counts.rosterSyncRuns
    },
    score,
    sections: [
      {
        evidence: [
          `${input.tenantProfile.ssoProvider} ${input.tenantProfile.ssoStatus}`,
          `${input.counts.completedAccessReviews} completed access review(s)`,
          `${input.counts.directoryEventsDeadLetter} dead-lettered directory event(s)`
        ],
        heading: "Identity and access",
        risks: controls
          .filter((control) => control.category === "identity" || control.id === "access_review")
          .flatMap((control) => control.action ? [control.action] : [])
          .slice(0, 4),
        status: trustEvidenceStatusFromControls(
          controls.filter((control) => control.category === "identity" || control.id === "access_review")
        ),
        summary: `${input.counts.enabledClaimMappings} claim mapping(s), ${input.counts.activeSessions} active session(s).`
      },
      {
        evidence: [
          `${input.tenantProfile.dataRetentionDays} day retention`,
          `${input.counts.openDataSubjectRequests} open data subject request(s)`,
          `${input.legalPrivacy.accepted}/${input.legalPrivacy.documentsTotal} legal document(s) accepted`
        ],
        heading: "Data governance",
        risks: controls
          .filter((control) => control.category === "data")
          .flatMap((control) => control.action ? [control.action] : [])
          .slice(0, 4),
        status: trustEvidenceStatusFromControls(
          controls.filter((control) => control.category === "data")
        ),
        summary: `${input.counts.retentionRuns} retention run(s), ${input.counts.dataExports} data export(s).`
      },
      {
        evidence: [
          `${input.counts.openPolicyViolations} open policy violation(s)`,
          `${input.incidentQueue.active} active incident(s)`,
          `${input.launchWorkOrders.open} open launch work order(s)`
        ],
        heading: "Governance and operations",
        risks: controls
          .filter((control) => control.category === "governance" || control.category === "operations")
          .flatMap((control) => control.action ? [control.action] : [])
          .slice(0, 4),
        status: trustEvidenceStatusFromControls(
          controls.filter((control) => control.category === "governance" || control.category === "operations")
        ),
        summary: `${input.serviceHealth.status} service posture, ${input.continuity.status} continuity posture.`
      },
      {
        evidence: [
          `${input.accessibility.ready}/${input.accessibility.artifactsTotal} accessibility artifact(s) ready`,
          `${input.supportSla.breached} breached support SLA(s)`
        ],
        heading: "Accessibility and support",
        risks: controls
          .filter((control) => control.category === "accessibility" || control.id === "support_sla")
          .flatMap((control) => control.action ? [control.action] : [])
          .slice(0, 4),
        status: trustEvidenceStatusFromControls(
          controls.filter((control) => control.category === "accessibility" || control.id === "support_sla")
        ),
        summary: `${input.accessibility.status} accessibility posture, ${input.supportSla.status} support posture.`
      }
    ],
    status,
    tenantId: input.tenantExternalKey,
    tenantName: input.tenantProfile.name
  };
}

function lmsSyncRunStatus(value: unknown, fallback: unknown): LmsSyncRunStatus {
  const candidate = nonEmptyString(value) ?? nonEmptyString(fallback);

  return candidate && lmsSyncRunStatuses.has(candidate as LmsSyncRunStatus)
    ? (candidate as LmsSyncRunStatus)
    : "queued";
}

function positiveInteger(value: unknown, fallback: number): number {
  return Math.max(1, nonNegativeInteger(value, fallback));
}

function lmsSyncRunRowFromQueryRow(row: QueryResultRow): LmsSyncRunRow {
  return {
    external_key: nonEmptyString(row.external_key) ?? "unknown_lms_sync_run",
    payload: row.payload,
    status: nonEmptyString(row.status) ?? null,
    title: nonEmptyString(row.title) ?? null,
    updated_at: row.updated_at instanceof Date || typeof row.updated_at === "string"
      ? row.updated_at
      : null
  };
}

function lmsSyncRunOperationalRowFromQueryRow(
  row: QueryResultRow
): LmsSyncRunRow & OperationalRecordDigestRow {
  return {
    ...lmsSyncRunRowFromQueryRow(row),
    payload_integrity_version: nonEmptyString(row.payload_integrity_version) ?? null,
    payload_sha256: nonEmptyString(row.payload_sha256) ?? null,
    record_type: nonEmptyString(row.record_type) ?? null
  };
}

function lmsSyncRunFromRow(row: LmsSyncRunRow, tenantExternalKey: string): LmsSyncRun {
  const payload = isRecord(row.payload) ? row.payload : {};

  return {
    assignmentId: nonEmptyString(payload.assignmentId) ?? "unknown_assignment",
    assignmentTitle: nonEmptyString(payload.assignmentTitle) ?? row.title ?? "Assignment",
    attempt: positiveInteger(payload.attempt, 1),
    classroomId: nonEmptyString(payload.classroomId),
    classroomName: nonEmptyString(payload.classroomName),
    completedAt: isoTimestamp(payload.completedAt),
    errorMessage: nonEmptyString(payload.errorMessage),
    externalUrl: nonEmptyString(payload.externalUrl),
    id: nonEmptyString(payload.id) ?? row.external_key,
    integrationId: nonEmptyString(payload.integrationId) ?? "unknown_integration",
    integrationName: nonEmptyString(payload.integrationName) ?? "Google Classroom",
    maxAttempts: positiveInteger(payload.maxAttempts, 3),
    nextRetryAt: isoTimestamp(payload.nextRetryAt),
    queuedAt:
      isoTimestamp(payload.queuedAt) ??
      isoTimestamp(row.updated_at) ??
      new Date().toISOString(),
    startedAt: isoTimestamp(payload.startedAt),
    status: lmsSyncRunStatus(payload.status, row.status),
    tenantId: tenantExternalKey,
    triggeredById: nonEmptyString(payload.triggeredById),
    triggeredByName: nonEmptyString(payload.triggeredByName)
  };
}

async function retryableWorkerLmsSyncRunFromOperationalRow(input: {
  row: LmsSyncRunRow & OperationalRecordDigestRow;
  runId: string;
  tenantExternalKey: string;
}): Promise<LmsSyncRun> {
  await assertOperationalRecordPayloadDigest(input.row);

  if (input.row.record_type !== "lms_sync_run" || !isRecord(input.row.payload)) {
    throw new Error("invalid_lms_sync_run_payload");
  }

  assertNoOutboxSecretFields(input.row.payload, () => new Error("invalid_lms_sync_run_payload"));

  const payload = input.row.payload;
  const payloadId = nonEmptyString(payload.id);
  const payloadTenantId = nonEmptyString(payload.tenantId);
  const payloadAssignmentId = nonEmptyString(payload.assignmentId);
  const payloadIntegrationId = nonEmptyString(payload.integrationId);
  const payloadStatus = nonEmptyString(payload.status);
  const payloadQueuedAt = isoTimestamp(payload.queuedAt);
  const rawPayloadAttempt = payload.attempt;
  const rawPayloadMaxAttempts = payload.maxAttempts;
  const queuedAtMs = timestampMs(payloadQueuedAt);

  if (
    input.row.external_key !== input.runId ||
    payloadId !== input.runId ||
    payloadTenantId !== input.tenantExternalKey ||
    !payloadAssignmentId ||
    !workerPathParamPattern.test(payloadAssignmentId) ||
    !payloadIntegrationId ||
    !workerPathParamPattern.test(payloadIntegrationId) ||
    !payloadStatus ||
    !lmsSyncRunStatuses.has(payloadStatus as LmsSyncRunStatus) ||
    (input.row.status !== null && input.row.status !== payloadStatus) ||
    typeof rawPayloadAttempt !== "number" ||
    typeof rawPayloadMaxAttempts !== "number" ||
    !Number.isInteger(rawPayloadAttempt) ||
    !Number.isInteger(rawPayloadMaxAttempts) ||
    rawPayloadAttempt < 1 ||
    rawPayloadMaxAttempts < rawPayloadAttempt ||
    !payloadQueuedAt ||
    queuedAtMs === undefined ||
    queuedAtMs > Date.now() + 300_000
  ) {
    throw new Error("invalid_lms_sync_run_payload");
  }

  const run = lmsSyncRunFromRow(input.row, input.tenantExternalKey);

  if (run.status === "synced") {
    throw assignmentLmsSyncPayloadError(409, "lms_sync_run_already_synced");
  }

  if (run.attempt >= run.maxAttempts) {
    throw assignmentLmsSyncPayloadError(409, "lms_sync_run_retry_limit_reached");
  }

  return run;
}

function buildLmsSyncQueueSummary(runs: LmsSyncRun[], tenantExternalKey: string) {
  const sortedRuns = [...runs].sort((first, second) => {
    const secondTime = timestampMs(second.completedAt ?? second.startedAt ?? second.queuedAt) ?? 0;
    const firstTime = timestampMs(first.completedAt ?? first.startedAt ?? first.queuedAt) ?? 0;

    return secondTime - firstTime || first.id.localeCompare(second.id);
  });

  return {
    failed: sortedRuns.filter((run) => run.status === "failed").length,
    generatedAt: new Date().toISOString(),
    queued: sortedRuns.filter((run) => run.status === "queued").length,
    retryable: sortedRuns.filter((run) => run.status === "failed" && run.attempt < run.maxAttempts).length,
    retrying: sortedRuns.filter((run) => run.status === "retrying").length,
    runs: sortedRuns,
    synced: sortedRuns.filter((run) => run.status === "synced").length,
    tenantId: tenantExternalKey
  };
}

function launchWorkOrderPayloadError(): Error {
  return new Error("invalid_launch_work_order_payload");
}

function requiredLaunchWorkOrderText(value: unknown): string {
  const text = nonEmptyString(value);

  if (!text) {
    throw launchWorkOrderPayloadError();
  }

  return text;
}

function requiredLaunchWorkOrderTimestamp(value: unknown): string {
  const timestamp = isoTimestamp(value);

  if (!timestamp) {
    throw launchWorkOrderPayloadError();
  }

  return timestamp;
}

function optionalLaunchWorkOrderTimestamp(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  const timestamp = isoTimestamp(value);

  if (!timestamp) {
    throw launchWorkOrderPayloadError();
  }

  return timestamp;
}

function optionalLaunchWorkOrderNonNegativeInteger(value: unknown): number | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1000) {
    throw launchWorkOrderPayloadError();
  }

  return Math.round(value);
}

function launchWorkOrderCategory(value: unknown): LaunchWorkOrderCategory {
  const candidate = nonEmptyString(value);

  if (!candidate || !launchWorkOrderCategories.has(candidate as LaunchWorkOrderCategory)) {
    throw launchWorkOrderPayloadError();
  }

  return candidate as LaunchWorkOrderCategory;
}

function launchWorkOrderPriority(value: unknown): LaunchWorkOrderPriority {
  const candidate = nonEmptyString(value);

  if (!candidate || !launchWorkOrderPriorities.has(candidate as LaunchWorkOrderPriority)) {
    throw launchWorkOrderPayloadError();
  }

  return candidate as LaunchWorkOrderPriority;
}

function launchWorkOrderStatus(
  value: unknown,
  fallback: unknown
): LaunchWorkOrderStatus {
  const candidate = nonEmptyString(value) ?? nonEmptyString(fallback);

  if (!candidate || !launchWorkOrderStatuses.has(candidate as LaunchWorkOrderStatus)) {
    throw launchWorkOrderPayloadError();
  }

  return candidate as LaunchWorkOrderStatus;
}

function launchWorkOrderSlaStatusValue(value: unknown): LaunchWorkOrderSlaStatus | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  const candidate = nonEmptyString(value);

  if (!candidate || !launchWorkOrderSlaStatuses.has(candidate as LaunchWorkOrderSlaStatus)) {
    throw launchWorkOrderPayloadError();
  }

  return candidate as LaunchWorkOrderSlaStatus;
}

function launchWorkOrderSlaEventType(value: unknown): LaunchWorkOrderSlaEventType {
  const candidate = nonEmptyString(value);

  if (!candidate || !launchWorkOrderSlaEventTypes.has(candidate as LaunchWorkOrderSlaEventType)) {
    throw launchWorkOrderPayloadError();
  }

  return candidate as LaunchWorkOrderSlaEventType;
}

function launchWorkOrderAssignmentHistory(
  value: unknown
): LaunchWorkOrderAssignmentEvent[] | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (!Array.isArray(value)) {
    throw launchWorkOrderPayloadError();
  }

  return value.map((item) => {
    if (!isRecord(item)) {
      throw launchWorkOrderPayloadError();
    }

    return {
      actorId: requiredLaunchWorkOrderText(item.actorId),
      actorName: requiredLaunchWorkOrderText(item.actorName),
      createdAt: requiredLaunchWorkOrderTimestamp(item.createdAt),
      id: requiredLaunchWorkOrderText(item.id),
      nextOwnerName: requiredLaunchWorkOrderText(item.nextOwnerName),
      nextOwnerUserId: requiredLaunchWorkOrderText(item.nextOwnerUserId),
      note: nonEmptyString(item.note),
      previousOwnerName: nonEmptyString(item.previousOwnerName),
      previousOwnerUserId: nonEmptyString(item.previousOwnerUserId)
    };
  });
}

function launchWorkOrderEscalationHistory(
  value: unknown
): LaunchWorkOrderEscalationEvent[] | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (!Array.isArray(value)) {
    throw launchWorkOrderPayloadError();
  }

  return value.map((item) => {
    if (!isRecord(item)) {
      throw launchWorkOrderPayloadError();
    }

    const level = optionalLaunchWorkOrderNonNegativeInteger(item.level);

    if (level === undefined) {
      throw launchWorkOrderPayloadError();
    }

    return {
      actorId: requiredLaunchWorkOrderText(item.actorId),
      actorName: requiredLaunchWorkOrderText(item.actorName),
      createdAt: requiredLaunchWorkOrderTimestamp(item.createdAt),
      id: requiredLaunchWorkOrderText(item.id),
      level,
      notificationId: nonEmptyString(item.notificationId),
      reason: requiredLaunchWorkOrderText(item.reason)
    };
  });
}

function launchWorkOrderSlaEvents(value: unknown): LaunchWorkOrderSlaEvent[] | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (!Array.isArray(value)) {
    throw launchWorkOrderPayloadError();
  }

  return value.map((item) => {
    if (!isRecord(item)) {
      throw launchWorkOrderPayloadError();
    }

    return {
      actorId: requiredLaunchWorkOrderText(item.actorId),
      actorName: requiredLaunchWorkOrderText(item.actorName),
      createdAt: requiredLaunchWorkOrderTimestamp(item.createdAt),
      id: requiredLaunchWorkOrderText(item.id),
      message: requiredLaunchWorkOrderText(item.message),
      nextDueAt: optionalLaunchWorkOrderTimestamp(item.nextDueAt),
      notificationId: nonEmptyString(item.notificationId),
      previousDueAt: optionalLaunchWorkOrderTimestamp(item.previousDueAt),
      type: launchWorkOrderSlaEventType(item.type)
    };
  });
}

function launchWorkOrderRowFromQueryRow(row: QueryResultRow): LaunchWorkOrderRow {
  return {
    external_key: nonEmptyString(row.external_key) ?? "unknown_launch_work_order",
    organization_unit_external_key: nonEmptyString(row.organization_unit_external_key) ?? null,
    organization_unit_name: nonEmptyString(row.organization_unit_name) ?? null,
    payload: row.payload,
    status: nonEmptyString(row.status) ?? null,
    title: nonEmptyString(row.title) ?? null,
    updated_at: row.updated_at instanceof Date || typeof row.updated_at === "string"
      ? row.updated_at
      : null
  };
}

function workerOrganizationUnitFromRow(row: QueryResultRow): WorkerOrganizationUnit {
  const candidate = row as WorkerOrganizationUnitRow;
  const id = nonEmptyString(candidate.external_key);
  const name = nonEmptyString(candidate.name);
  const status = nonEmptyString(candidate.status);
  const type = nonEmptyString(candidate.type);

  if (
    !id ||
    !name ||
    !status ||
    !organizationUnitStatuses.has(status as OrganizationUnitStatus) ||
    !type ||
    !organizationUnitTypes.has(type as OrganizationUnitType)
  ) {
    throw launchWorkOrderPayloadError();
  }

  return {
    id,
    name,
    parentId: nonEmptyString(candidate.parent_external_key),
    status: status as OrganizationUnitStatus,
    type: type as OrganizationUnitType
  };
}

const defaultLaunchOperationsPolicy: LaunchOperationsPolicy = {
  autoReviewEnabled: true,
  dueSoonHours: 24,
  escalateOverdueHours: 24,
  notifyOnDueSoon: true,
  notifyOnOverdue: true
};
const defaultSchoolBranding: SchoolBranding = {
  accentColor: "#f3b449",
  displayName: "Northview Learning Group",
  footerNote: "Prepared for classroom use. Review before distribution.",
  primaryColor: "#167c7a",
  secondaryColor: "#0d5d5a"
};
const defaultTenantSecurityPolicy: TenantSecurityPolicy = {
  allowStudentSelfAccess: false,
  allowedEmailDomains: ["northview.edu"],
  dataRetentionDays: 730,
  defaultTemplateVisibility: "school",
  legalHoldEnabled: false,
  requireApprovalBeforeSharing: true
};

function policyIntegerHours(
  value: unknown,
  fallback: number,
  min: number,
  max: number
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }

  return Math.min(Math.max(Math.round(value), min), max);
}

function launchOperationsPolicyFromRow(row: QueryResultRow | undefined): LaunchOperationsPolicy {
  const rawSettings = (row as LaunchOperationsPolicyRow | undefined)?.settings;
  const settings: Record<string, unknown> = isRecord(rawSettings) ? rawSettings : {};
  const rawPolicy = settings.launchOperationsPolicy;
  const policy = isRecord(rawPolicy)
    ? rawPolicy
    : {};

  return {
    autoReviewEnabled:
      typeof policy.autoReviewEnabled === "boolean"
        ? policy.autoReviewEnabled
        : defaultLaunchOperationsPolicy.autoReviewEnabled,
    dueSoonHours: policyIntegerHours(
      policy.dueSoonHours,
      defaultLaunchOperationsPolicy.dueSoonHours,
      1,
      168
    ),
    escalateOverdueHours: policyIntegerHours(
      policy.escalateOverdueHours,
      defaultLaunchOperationsPolicy.escalateOverdueHours,
      1,
      720
    ),
    notifyOnDueSoon:
      typeof policy.notifyOnDueSoon === "boolean"
        ? policy.notifyOnDueSoon
        : defaultLaunchOperationsPolicy.notifyOnDueSoon,
    notifyOnOverdue:
      typeof policy.notifyOnOverdue === "boolean"
        ? policy.notifyOnOverdue
        : defaultLaunchOperationsPolicy.notifyOnOverdue,
    ...(typeof policy.updatedAt === "string" && policy.updatedAt.trim()
      ? { updatedAt: policy.updatedAt.trim() }
      : {})
  };
}

function schoolBrandingFromRow(row: QueryResultRow | undefined): SchoolBranding {
  const rawSettings = (row as LaunchOperationsPolicyRow | undefined)?.settings;
  const settings: Record<string, unknown> = isRecord(rawSettings) ? rawSettings : {};
  const rawBranding = settings.branding;
  const branding = isRecord(rawBranding) ? rawBranding : {};
  const displayName = nonEmptyString(branding.displayName);
  const footerNote = nonEmptyString(branding.footerNote);
  const primaryColor = nonEmptyString(branding.primaryColor);
  const secondaryColor = nonEmptyString(branding.secondaryColor);
  const accentColor = nonEmptyString(branding.accentColor);
  const logoUrl = nonEmptyString(branding.logoUrl);

  return {
    ...(accentColor ? { accentColor } : { accentColor: defaultSchoolBranding.accentColor }),
    displayName: displayName ?? defaultSchoolBranding.displayName,
    footerNote: footerNote ?? defaultSchoolBranding.footerNote,
    ...(logoUrl ? { logoUrl } : {}),
    primaryColor: primaryColor ?? defaultSchoolBranding.primaryColor,
    ...(secondaryColor
      ? { secondaryColor }
      : { secondaryColor: defaultSchoolBranding.secondaryColor })
  };
}

function requiredTenantExportPolicyEnum<T extends string>(
  values: ReadonlySet<T>,
  value: unknown,
  context: string
): T {
  const text = nonEmptyString(value);

  if (!text || !values.has(text as T)) {
    throw new Error(`invalid_${context}`);
  }

  return text as T;
}

function requiredTenantExportPolicyBoolean(value: unknown, context: string): boolean {
  if (typeof value !== "boolean") {
    throw new Error(`invalid_${context}`);
  }

  return value;
}

function tenantExportPolicyWatermarkFromRow(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  if (typeof value !== "string") {
    throw new Error("invalid_tenant_export_policy_watermark_label");
  }

  const text = value.trim();

  if (text.length > 120 || !brandingTextPattern.test(text)) {
    throw new Error("invalid_tenant_export_policy_watermark_label");
  }

  return text || undefined;
}

function tenantExportPolicyFromRow(row: QueryResultRow | undefined): WorkerTenantExportPolicy {
  if (!row) {
    throw new Error("invalid_tenant_export_policy_row");
  }

  const rawSettings = (row as { settings?: unknown }).settings;
  const settings: Record<string, unknown> = isRecord(rawSettings) ? rawSettings : {};
  const rawPolicy = settings.exportPolicy;

  if (!isRecord(rawPolicy)) {
    throw new Error("invalid_tenant_export_policy_payload");
  }

  const updatedAt = isoTimestamp(rawPolicy.updatedAt);

  if (!updatedAt) {
    throw new Error("invalid_tenant_export_policy_updated_at");
  }

  const watermarkLabel = tenantExportPolicyWatermarkFromRow(rawPolicy.watermarkLabel);

  return {
    allowTeacherPdfThemeOverride: requiredTenantExportPolicyBoolean(
      rawPolicy.allowTeacherPdfThemeOverride,
      "tenant_export_policy_allow_teacher_pdf_theme_override"
    ),
    defaultPaperSize: requiredTenantExportPolicyEnum(
      workerPaperSizes,
      rawPolicy.defaultPaperSize,
      "tenant_export_policy_default_paper_size"
    ),
    defaultPdfTheme: requiredTenantExportPolicyEnum(
      workerPdfThemes,
      rawPolicy.defaultPdfTheme,
      "tenant_export_policy_default_pdf_theme"
    ),
    forceSchoolBranding: requiredTenantExportPolicyBoolean(
      rawPolicy.forceSchoolBranding,
      "tenant_export_policy_force_school_branding"
    ),
    includeFooterNote: requiredTenantExportPolicyBoolean(
      rawPolicy.includeFooterNote,
      "tenant_export_policy_include_footer_note"
    ),
    includeTeacherReviewNote: requiredTenantExportPolicyBoolean(
      rawPolicy.includeTeacherReviewNote,
      "tenant_export_policy_include_teacher_review_note"
    ),
    updatedAt,
    ...(watermarkLabel ? { watermarkLabel } : {})
  };
}

function tenantSecurityPolicyFromRow(row: QueryResultRow | undefined): TenantSecurityPolicy {
  const rawSettings = (row as { settings?: unknown } | undefined)?.settings;
  const settings: Record<string, unknown> = isRecord(rawSettings) ? rawSettings : {};
  const rawPolicy = settings.securityPolicy;
  const policy = isRecord(rawPolicy) ? rawPolicy : {};
  const allowedEmailDomains = normalizeWorkerEmailDomains(
    Array.isArray(policy.allowedEmailDomains)
      ? policy.allowedEmailDomains
      : defaultTenantSecurityPolicy.allowedEmailDomains
  );
  const safeAllowedEmailDomains = allowedEmailDomains.length > 0 &&
    allowedEmailDomains.every(
      (domain) =>
        domain.length >= 3 &&
        domain.length <= 120 &&
        tenantSecurityEmailDomainPattern.test(domain)
    )
    ? allowedEmailDomains
    : defaultTenantSecurityPolicy.allowedEmailDomains;
  const defaultTemplateVisibility = templateVisibilities.has(
    policy.defaultTemplateVisibility as TemplateVisibility
  )
    ? policy.defaultTemplateVisibility as TemplateVisibility
    : defaultTenantSecurityPolicy.defaultTemplateVisibility;
  const dataRetentionDays = typeof policy.dataRetentionDays === "number" &&
    Number.isInteger(policy.dataRetentionDays) &&
    policy.dataRetentionDays >= 30 &&
    policy.dataRetentionDays <= 2555
    ? policy.dataRetentionDays
    : defaultTenantSecurityPolicy.dataRetentionDays;
  const legalHoldReason = nonEmptyString(policy.legalHoldReason);
  const legalHoldUpdatedAt = nonEmptyString(policy.legalHoldUpdatedAt);
  const legalHoldUpdatedByName = nonEmptyString(policy.legalHoldUpdatedByName);
  const updatedAt = nonEmptyString(policy.updatedAt);

  return {
    allowStudentSelfAccess:
      typeof policy.allowStudentSelfAccess === "boolean"
        ? policy.allowStudentSelfAccess
        : defaultTenantSecurityPolicy.allowStudentSelfAccess,
    allowedEmailDomains: safeAllowedEmailDomains,
    dataRetentionDays,
    defaultTemplateVisibility,
    legalHoldEnabled:
      typeof policy.legalHoldEnabled === "boolean"
        ? policy.legalHoldEnabled
        : defaultTenantSecurityPolicy.legalHoldEnabled,
    ...(legalHoldReason ? { legalHoldReason } : {}),
    ...(legalHoldUpdatedAt ? { legalHoldUpdatedAt } : {}),
    ...(legalHoldUpdatedByName ? { legalHoldUpdatedByName } : {}),
    requireApprovalBeforeSharing:
      typeof policy.requireApprovalBeforeSharing === "boolean"
        ? policy.requireApprovalBeforeSharing
        : defaultTenantSecurityPolicy.requireApprovalBeforeSharing,
    ...(updatedAt ? { updatedAt } : {})
  };
}

function ssoConfigurationFromRow(row: QueryResultRow | undefined): WorkerSsoConfiguration {
  if (!row) {
    throw new Error("invalid_sso_configuration_row");
  }

  const rawSettings = (row as { settings?: unknown }).settings;
  const settings: Record<string, unknown> = isRecord(rawSettings) ? rawSettings : {};
  const rawSso = settings.sso;

  if (!isRecord(rawSso)) {
    throw new Error("invalid_sso_configuration_payload");
  }

  if (
    !workerSsoProviders.has(rawSso.provider as WorkerSsoProvider) ||
    !enterpriseTenantSsoStatuses.has(rawSso.status as EnterpriseTenantSsoStatus) ||
    typeof rawSso.enforcedForStaff !== "boolean" ||
    typeof rawSso.enforcedForStudents !== "boolean"
  ) {
    throw new Error("invalid_sso_configuration_payload");
  }

  return {
    provider: rawSso.provider as WorkerSsoProvider,
    status: rawSso.status as EnterpriseTenantSsoStatus,
    enforcedForStaff: rawSso.enforcedForStaff,
    enforcedForStudents: rawSso.enforcedForStudents
  };
}

function tenantPlanRowEnum<T extends string>(
  values: ReadonlySet<T>,
  value: unknown,
  context: string
): T {
  const text = nonEmptyString(value);

  if (!text || !values.has(text as T)) {
    throw new Error(`invalid_${context}`);
  }

  return text as T;
}

function tenantPlanSettingsInteger(
  value: unknown,
  max: number,
  context: string
): number {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > max
  ) {
    throw new Error(`invalid_${context}`);
  }

  return value;
}

function tenantPlanRowBillingEmail(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  if (typeof value !== "string") {
    throw new Error("invalid_tenant_plan_billing_email");
  }

  const email = value.trim().toLowerCase();

  if (
    email.length > 160 ||
    !brandingTextPattern.test(email) ||
    !tenantPlanBillingEmailPattern.test(email)
  ) {
    throw new Error("invalid_tenant_plan_billing_email");
  }

  return email;
}

function tenantPlanFromRow(row: QueryResultRow | undefined): WorkerTenantPlanUpdate {
  if (!row) {
    throw new Error("invalid_tenant_plan_row");
  }

  const settings = isRecord(row.settings) ? row.settings : {};
  const billingEmail = tenantPlanRowBillingEmail(settings.billingEmail);
  const renewalAt = tenantPlanRenewalAt(settings.renewalAt);
  const updatedAt = isoTimestamp(row.updated_at);

  return {
    ...(billingEmail ? { billingEmail } : {}),
    billingStatus: tenantPlanRowEnum(
      workerBillingStatuses,
      row.billing_status,
      "tenant_plan_billing_status"
    ),
    plan: tenantPlanRowEnum(workerTenantPlans, row.plan, "tenant_plan"),
    renewalAt,
    seatLimit: tenantPlanSettingsInteger(settings.seatLimit, 200000, "tenant_plan_seat_limit"),
    studentLimit: tenantPlanSettingsInteger(
      settings.studentLimit,
      5000000,
      "tenant_plan_student_limit"
    ),
    ...(updatedAt ? { updatedAt } : {})
  };
}

function tenantPlanUsageFromRow(row: QueryResultRow | undefined): WorkerTenantPlanUsage {
  return {
    studentsUsed: usageCount(row, "students_used"),
    teacherSeatsUsed: usageCount(row, "teacher_seats_used")
  };
}

function assertTenantPlanCapacity(input: {
  requestBody: WorkerTenantPlanUpdateInput;
  usage: WorkerTenantPlanUsage;
}): void {
  if (input.requestBody.seatLimit < input.usage.teacherSeatsUsed) {
    throw new WorkerAuthorizationError(409, "tenant_plan_teacher_seat_limit_below_usage");
  }

  if (input.requestBody.studentLimit < input.usage.studentsUsed) {
    throw new WorkerAuthorizationError(409, "tenant_plan_student_limit_below_usage");
  }
}

function launchWorkOrderFromRow(
  row: LaunchWorkOrderRow,
  tenantExternalKey: string
): LaunchWorkOrder {
  const payload = isRecord(row.payload) ? row.payload : undefined;
  const tenantId = nonEmptyString(payload?.tenantId);
  const payloadOrganizationUnitId = nonEmptyString(payload?.organizationUnitId);
  const rowOrganizationUnitId = nonEmptyString(row.organization_unit_external_key);
  const organizationUnitId = payloadOrganizationUnitId ?? rowOrganizationUnitId;

  if (
    !payload ||
    tenantId !== tenantExternalKey ||
    !organizationUnitId ||
    (payloadOrganizationUnitId &&
      rowOrganizationUnitId &&
      payloadOrganizationUnitId !== rowOrganizationUnitId)
  ) {
    throw launchWorkOrderPayloadError();
  }

  return {
    assignmentHistory: launchWorkOrderAssignmentHistory(payload.assignmentHistory),
    category: launchWorkOrderCategory(payload.category),
    completedAt: optionalLaunchWorkOrderTimestamp(payload.completedAt),
    createdAt: requiredLaunchWorkOrderTimestamp(payload.createdAt),
    description: requiredLaunchWorkOrderText(payload.description),
    dueAt: requiredLaunchWorkOrderTimestamp(payload.dueAt),
    escalationHistory: launchWorkOrderEscalationHistory(payload.escalationHistory),
    escalationLevel: optionalLaunchWorkOrderNonNegativeInteger(payload.escalationLevel),
    id: nonEmptyString(payload.id) ?? row.external_key,
    organizationUnitId,
    organizationUnitName:
      nonEmptyString(payload.organizationUnitName) ??
      nonEmptyString(row.organization_unit_name) ??
      organizationUnitId,
    ownerName: nonEmptyString(payload.ownerName),
    ownerUserId: nonEmptyString(payload.ownerUserId),
    priority: launchWorkOrderPriority(payload.priority),
    slaBreachedAt: optionalLaunchWorkOrderTimestamp(payload.slaBreachedAt),
    slaEvents: launchWorkOrderSlaEvents(payload.slaEvents),
    slaStatus: launchWorkOrderSlaStatusValue(payload.slaStatus),
    sourceAction: nonEmptyString(payload.sourceAction),
    sourceApprovalRequirementId: nonEmptyString(payload.sourceApprovalRequirementId),
    sourceNotificationId: nonEmptyString(payload.sourceNotificationId),
    sourcePolicyViolationId: nonEmptyString(payload.sourcePolicyViolationId),
    status: launchWorkOrderStatus(payload.status, row.status),
    tenantId,
    title: nonEmptyString(payload.title) ?? row.title ?? row.external_key,
    updatedAt: optionalLaunchWorkOrderTimestamp(payload.updatedAt ?? row.updated_at)
  };
}

function canManageAllLaunchWorkOrdersForAuthority(authority: WorkerSessionAuthority): boolean {
  return authority.roles.includes("owner") || !authority.organizationUnitId;
}

function launchWorkOrderScopeIdsForAuthority(
  organizationUnits: WorkerOrganizationUnit[],
  authority: WorkerSessionAuthority
): Set<string> | undefined {
  if (canManageAllLaunchWorkOrdersForAuthority(authority)) {
    return undefined;
  }

  const actorUnit = organizationUnits.find((unit) => unit.id === authority.organizationUnitId);

  if (!actorUnit) {
    return new Set<string>();
  }

  if (actorUnit.type !== "district") {
    return new Set([actorUnit.id]);
  }

  return new Set([
    actorUnit.id,
    ...organizationUnits
      .filter((unit) => unit.parentId === actorUnit.id && unit.status !== "archived")
      .map((unit) => unit.id)
  ]);
}

function isLaunchWorkOrderVisibleToAuthority(input: {
  authority: WorkerSessionAuthority;
  organizationUnits: WorkerOrganizationUnit[];
  workOrder: LaunchWorkOrder;
}): boolean {
  const scopeIds = launchWorkOrderScopeIdsForAuthority(
    input.organizationUnits,
    input.authority
  );

  return (
    !scopeIds ||
    scopeIds.has(input.workOrder.organizationUnitId) ||
    input.workOrder.ownerUserId === input.authority.userExternalKey
  );
}

function launchWorkOrderSlaStatusFor(input: {
  now: number;
  policy: LaunchOperationsPolicy;
  workOrder: LaunchWorkOrder;
}): LaunchWorkOrderSlaStatus {
  if (input.workOrder.status === "completed") {
    return "on_track";
  }

  const dueTime = timestampMs(input.workOrder.dueAt);

  if (dueTime === undefined) {
    return "on_track";
  }

  const overdueHours = (input.now - dueTime) / (60 * 60 * 1000);

  if (overdueHours >= input.policy.escalateOverdueHours) {
    return "breached";
  }

  if (dueTime < input.now) {
    return "overdue";
  }

  if (dueTime <= input.now + input.policy.dueSoonHours * 60 * 60 * 1000) {
    return "due_soon";
  }

  return "on_track";
}

function buildLaunchWorkOrderQueueSummary(input: {
  authority: WorkerSessionAuthority;
  nowMs?: number;
  organizationUnits: WorkerOrganizationUnit[];
  policy: LaunchOperationsPolicy;
  tenantExternalKey: string;
  workOrders: LaunchWorkOrder[];
}): LaunchWorkOrderQueueSummary {
  const now = input.nowMs ?? Date.now();
  const canManageAll = canManageAllLaunchWorkOrdersForAuthority(input.authority);
  const visibleScope: LaunchWorkOrderVisibleScope = canManageAll ? "tenant" : "organization_unit";
  const visibleOrganizationUnit = input.authority.organizationUnitId
    ? input.organizationUnits.find((unit) => unit.id === input.authority.organizationUnitId)
    : undefined;
  const visibleWorkOrdersWithSla = input.workOrders
    .filter((workOrder) =>
      isLaunchWorkOrderVisibleToAuthority({
        authority: input.authority,
        organizationUnits: input.organizationUnits,
        workOrder
      })
    )
    .map((workOrder) => ({
      ...workOrder,
      slaStatus: launchWorkOrderSlaStatusFor({
        now,
        policy: input.policy,
        workOrder
      })
    }));
  const statusRank: Record<LaunchWorkOrderStatus, number> = {
    blocked: 0,
    open: 1,
    in_progress: 2,
    completed: 3
  };
  const priorityRank: Record<LaunchWorkOrderPriority, number> = {
    urgent: 0,
    high: 1,
    normal: 2
  };
  const sortedWorkOrders = [...visibleWorkOrdersWithSla].sort((first, second) => {
    const statusDelta = statusRank[first.status] - statusRank[second.status];

    if (statusDelta !== 0) {
      return statusDelta;
    }

    const priorityDelta = priorityRank[first.priority] - priorityRank[second.priority];

    if (priorityDelta !== 0) {
      return priorityDelta;
    }

    return (timestampMs(first.dueAt) ?? 0) - (timestampMs(second.dueAt) ?? 0);
  });
  const activeWorkOrders = visibleWorkOrdersWithSla.filter(
    (workOrder) => workOrder.status !== "completed"
  );
  const openDurations = activeWorkOrders
    .map((workOrder) => now - (timestampMs(workOrder.createdAt) ?? Number.NaN))
    .filter((duration) => Number.isFinite(duration) && duration >= 0);
  const averageHoursOpen = openDurations.length
    ? Math.round(
        openDurations.reduce((sum, duration) => sum + duration, 0) /
          openDurations.length /
          36_000
      ) / 100
    : 0;

  return {
    assignedToMe: activeWorkOrders.filter(
      (workOrder) => workOrder.ownerUserId === input.authority.userExternalKey
    ).length,
    averageHoursOpen,
    blocked: visibleWorkOrdersWithSla.filter((workOrder) => workOrder.status === "blocked").length,
    breached: activeWorkOrders.filter((workOrder) => workOrder.slaStatus === "breached").length,
    canManageAll,
    completed: visibleWorkOrdersWithSla.filter(
      (workOrder) => workOrder.status === "completed"
    ).length,
    dueSoon: activeWorkOrders.filter((workOrder) => workOrder.slaStatus === "due_soon").length,
    generatedAt: new Date().toISOString(),
    inProgress: visibleWorkOrdersWithSla.filter(
      (workOrder) => workOrder.status === "in_progress"
    ).length,
    maxEscalationLevel: Math.max(
      0,
      ...visibleWorkOrdersWithSla.map((workOrder) => workOrder.escalationLevel ?? 0)
    ),
    open: visibleWorkOrdersWithSla.filter((workOrder) => workOrder.status === "open").length,
    overdue: activeWorkOrders.filter((workOrder) => (timestampMs(workOrder.dueAt) ?? 0) < now)
      .length,
    slaReviewRecommended: activeWorkOrders.some((workOrder) =>
      ["due_soon", "overdue", "breached"].includes(workOrder.slaStatus ?? "on_track")
    ),
    tenantId: input.tenantExternalKey,
    total: visibleWorkOrdersWithSla.length,
    unassigned: activeWorkOrders.filter((workOrder) => !workOrder.ownerUserId).length,
    urgent: activeWorkOrders.filter((workOrder) => workOrder.priority === "urgent").length,
    visibleOrganizationUnitId: visibleOrganizationUnit?.id,
    visibleOrganizationUnitName: visibleOrganizationUnit?.name,
    visibleScope,
    workOrders: sortedWorkOrders
  };
}

async function resolveLaunchWorkOrderOrganizationUnitUuid(input: {
  client: PostgresClientLike;
  existingOrganizationUnitUuid?: string | null;
  organizationUnitId: string;
  tenantUuid: string;
}): Promise<string> {
  if (input.existingOrganizationUnitUuid) {
    return input.existingOrganizationUnitUuid;
  }

  const result = await input.client.query(launchWorkOrderOrganizationUnitUuidSql, [
    input.tenantUuid,
    input.organizationUnitId
  ]);
  const organizationUnitUuid = nonEmptyString(result.rows[0]?.organization_unit_uuid);

  if (!organizationUnitUuid) {
    throw new WorkerAuthorizationError(409, "launch_work_order_organization_unit_not_found");
  }

  return organizationUnitUuid;
}

function applyWorkerLaunchWorkOrderUpdate(input: {
  authority: WorkerSessionAuthority;
  escalationNotification?: WorkerAdminNotification;
  now: string;
  requestBody: WorkerLaunchWorkOrderUpdateInput;
  targetOwner?: WorkerLaunchWorkOrderTargetOwner;
  workOrder: LaunchWorkOrder;
}): LaunchWorkOrder {
  const assignmentEvent =
    input.targetOwner
      ? {
          actorId: input.authority.userExternalKey,
          actorName: input.authority.userName,
          createdAt: input.now,
          id: `launch_assignment_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`,
          nextOwnerName: input.targetOwner.name,
          nextOwnerUserId: input.targetOwner.id,
          note: input.requestBody.note?.trim(),
          previousOwnerName: input.workOrder.ownerName,
          previousOwnerUserId: input.workOrder.ownerUserId
        }
      : undefined;
  const escalationEvent =
    input.escalationNotification
      ? {
          actorId: input.authority.userExternalKey,
          actorName: input.authority.userName,
          createdAt: input.now,
          id: `launch_escalation_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`,
          level: (input.workOrder.escalationLevel ?? 0) + 1,
          notificationId: input.escalationNotification.id,
          reason:
            input.requestBody.note?.trim() ||
            `${input.workOrder.organizationUnitName} has a blocked launch work order.`
        }
      : undefined;

  return {
    ...input.workOrder,
    assignmentHistory: assignmentEvent
      ? [assignmentEvent, ...(input.workOrder.assignmentHistory ?? [])]
      : input.workOrder.assignmentHistory,
    completedAt:
      input.requestBody.status === undefined
        ? input.workOrder.completedAt
        : input.requestBody.status === "completed"
          ? input.now
          : undefined,
    dueAt: input.requestBody.dueAt ?? input.workOrder.dueAt,
    escalationHistory: escalationEvent
      ? [escalationEvent, ...(input.workOrder.escalationHistory ?? [])]
      : input.workOrder.escalationHistory,
    escalationLevel: escalationEvent?.level ?? input.workOrder.escalationLevel,
    ownerName: input.targetOwner?.name ?? input.workOrder.ownerName,
    ownerUserId: input.targetOwner?.id ?? input.workOrder.ownerUserId,
    priority: input.requestBody.priority ?? input.workOrder.priority,
    status: input.requestBody.status ?? input.workOrder.status,
    updatedAt: input.now
  };
}

function workerLaunchWorkOrderRecordWrite(input: {
  occurredAt: string;
  workOrder: LaunchWorkOrder;
}): WorkerOperationalRecordWrite {
  return {
    completedAt: input.workOrder.completedAt ?? null,
    dueAt: input.workOrder.dueAt,
    externalKey: input.workOrder.id,
    occurredAt: input.occurredAt,
    orderIndex: 0,
    payload: { ...input.workOrder },
    recordType: "launch_work_order",
    relatedEntityId:
      input.workOrder.sourcePolicyViolationId ??
      input.workOrder.sourceApprovalRequirementId ??
      input.workOrder.sourceNotificationId ??
      null,
    relatedEntityType: input.workOrder.sourcePolicyViolationId
      ? "policy_violation"
      : input.workOrder.sourceApprovalRequirementId
        ? "approval_requirement"
        : input.workOrder.sourceNotificationId
          ? "admin_notification"
          : null,
    severity: input.workOrder.priority,
    status: input.workOrder.status,
    title: input.workOrder.title
  };
}

function launchWorkOrderUpdatedAuditMetadata(input: {
  escalationNotification?: WorkerAdminNotification;
  requestBody: WorkerLaunchWorkOrderUpdateInput;
  targetOwner?: WorkerLaunchWorkOrderTargetOwner;
  workOrder: LaunchWorkOrder;
}): Record<string, boolean | null | number | string> {
  return {
    dueAt: input.requestBody.dueAt ?? input.workOrder.dueAt ?? null,
    escalationNotificationId: input.escalationNotification?.id ?? null,
    escalationLevel: input.escalationNotification
      ? (input.workOrder.escalationLevel ?? 0) + 1
      : input.workOrder.escalationLevel ?? 0,
    note: input.requestBody.note?.trim() || null,
    ownerName: input.targetOwner?.name ?? input.workOrder.ownerName ?? null,
    policyViolationResolved:
      input.requestBody.status === "completed" &&
      Boolean(input.workOrder.sourcePolicyViolationId),
    previousStatus: input.workOrder.status,
    priority: input.requestBody.priority ?? input.workOrder.priority,
    sourcePolicyViolationId: input.workOrder.sourcePolicyViolationId ?? null,
    status: input.requestBody.status ?? input.workOrder.status
  };
}

function incidentPayloadError(): Error {
  return new Error("invalid_enterprise_incident_payload");
}

function requiredIncidentText(value: unknown): string {
  const text = nonEmptyString(value);

  if (!text) {
    throw incidentPayloadError();
  }

  return text;
}

function requiredIncidentTimestamp(value: unknown): string {
  const timestamp = isoTimestamp(value);

  if (!timestamp) {
    throw incidentPayloadError();
  }

  return timestamp;
}

function optionalIncidentTimestamp(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  const timestamp = isoTimestamp(value);

  if (!timestamp) {
    throw incidentPayloadError();
  }

  return timestamp;
}

function enterpriseIncidentSeverity(value: unknown): EnterpriseIncidentSeverity {
  const candidate = nonEmptyString(value);

  if (!candidate || !enterpriseIncidentSeverities.has(candidate as EnterpriseIncidentSeverity)) {
    throw incidentPayloadError();
  }

  return candidate as EnterpriseIncidentSeverity;
}

function enterpriseIncidentStatus(
  value: unknown,
  fallback: unknown
): EnterpriseIncidentStatus {
  const candidate = nonEmptyString(value) ?? nonEmptyString(fallback);

  if (!candidate || !enterpriseIncidentStatuses.has(candidate as EnterpriseIncidentStatus)) {
    throw incidentPayloadError();
  }

  return candidate as EnterpriseIncidentStatus;
}

function enterpriseIncidentCategory(value: unknown): EnterpriseIncidentCategory {
  const candidate = nonEmptyString(value);

  if (!candidate || !enterpriseIncidentCategories.has(candidate as EnterpriseIncidentCategory)) {
    throw incidentPayloadError();
  }

  return candidate as EnterpriseIncidentCategory;
}

function enterpriseIncidentRunbookStepStatus(
  value: unknown
): EnterpriseIncidentRunbookStepStatus {
  const candidate = nonEmptyString(value);

  if (
    !candidate ||
    !enterpriseIncidentRunbookStepStatuses.has(candidate as EnterpriseIncidentRunbookStepStatus)
  ) {
    throw incidentPayloadError();
  }

  return candidate as EnterpriseIncidentRunbookStepStatus;
}

function enterpriseIncidentTimelineEventType(value: unknown): EnterpriseIncidentTimelineEventType {
  const candidate = nonEmptyString(value);

  if (
    !candidate ||
    !enterpriseIncidentTimelineEventTypes.has(candidate as EnterpriseIncidentTimelineEventType)
  ) {
    throw incidentPayloadError();
  }

  return candidate as EnterpriseIncidentTimelineEventType;
}

function enterpriseIncidentSlaStatusValue(value: unknown): EnterpriseIncidentSlaStatus | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  const candidate = nonEmptyString(value);

  if (!candidate || !enterpriseIncidentSlaStatuses.has(candidate as EnterpriseIncidentSlaStatus)) {
    throw incidentPayloadError();
  }

  return candidate as EnterpriseIncidentSlaStatus;
}

function enterpriseIncidentRunbookSteps(value: unknown): EnterpriseIncidentRunbookStep[] {
  if (!Array.isArray(value)) {
    throw incidentPayloadError();
  }

  return value.map((item) => {
    if (!isRecord(item)) {
      throw incidentPayloadError();
    }

    return {
      completedAt: optionalIncidentTimestamp(item.completedAt),
      dueAt: requiredIncidentTimestamp(item.dueAt),
      evidence: nonEmptyString(item.evidence),
      id: requiredIncidentText(item.id),
      ownerRole: requiredIncidentText(item.ownerRole),
      status: enterpriseIncidentRunbookStepStatus(item.status),
      title: requiredIncidentText(item.title)
    };
  });
}

function enterpriseIncidentTimeline(value: unknown): EnterpriseIncidentTimelineEvent[] {
  if (!Array.isArray(value)) {
    throw incidentPayloadError();
  }

  return value.map((item) => {
    if (!isRecord(item)) {
      throw incidentPayloadError();
    }

    return {
      actorId: requiredIncidentText(item.actorId),
      actorName: requiredIncidentText(item.actorName),
      createdAt: requiredIncidentTimestamp(item.createdAt),
      id: requiredIncidentText(item.id),
      message: requiredIncidentText(item.message),
      type: enterpriseIncidentTimelineEventType(item.type)
    };
  });
}

function enterpriseIncidentSlaStatus(incident: EnterpriseIncident): EnterpriseIncidentSlaStatus {
  if (incident.status === "resolved") {
    return "resolved";
  }

  if (incident.slaStatus) {
    return incident.slaStatus;
  }

  const dueAt = timestampMs(incident.dueAt);

  if (dueAt === undefined) {
    return "on_track";
  }

  const remainingMs = dueAt - Date.now();

  if (remainingMs < 0) {
    return "breached";
  }

  if (remainingMs <= 6 * 60 * 60 * 1000) {
    return "due_soon";
  }

  return "on_track";
}

function enterpriseIncidentRowFromQueryRow(row: QueryResultRow): EnterpriseIncidentRow {
  return {
    external_key: nonEmptyString(row.external_key) ?? "unknown_enterprise_incident",
    payload: row.payload,
    payload_integrity_version: nonEmptyString(row.payload_integrity_version) ?? null,
    payload_sha256: nonEmptyString(row.payload_sha256) ?? null,
    record_type: nonEmptyString(row.record_type) ?? "enterprise_incident",
    status: nonEmptyString(row.status) ?? null,
    title: nonEmptyString(row.title) ?? null,
    updated_at: row.updated_at instanceof Date || typeof row.updated_at === "string"
      ? row.updated_at
      : null
  };
}

function enterpriseIncidentFromRow(
  row: EnterpriseIncidentRow,
  tenantExternalKey: string
): EnterpriseIncident {
  const payload = isRecord(row.payload) ? row.payload : undefined;
  const tenantId = nonEmptyString(payload?.tenantId);

  if (!payload || tenantId !== tenantExternalKey) {
    throw incidentPayloadError();
  }

  const incident: EnterpriseIncident = {
    acknowledgedAt: optionalIncidentTimestamp(payload.acknowledgedAt),
    category: enterpriseIncidentCategory(payload.category),
    createdAt: requiredIncidentTimestamp(payload.createdAt),
    description: requiredIncidentText(payload.description),
    dueAt: requiredIncidentTimestamp(payload.dueAt),
    id: nonEmptyString(payload.id) ?? row.external_key,
    impact: requiredIncidentText(payload.impact),
    mitigatedAt: optionalIncidentTimestamp(payload.mitigatedAt),
    notificationId: nonEmptyString(payload.notificationId),
    ownerName: nonEmptyString(payload.ownerName),
    ownerRole: requiredIncidentText(payload.ownerRole),
    ownerUserId: nonEmptyString(payload.ownerUserId),
    resolvedAt: optionalIncidentTimestamp(payload.resolvedAt),
    runbookSteps: enterpriseIncidentRunbookSteps(payload.runbookSteps),
    severity: enterpriseIncidentSeverity(payload.severity),
    slaBreachedAt: optionalIncidentTimestamp(payload.slaBreachedAt),
    slaStatus: enterpriseIncidentSlaStatusValue(payload.slaStatus),
    sourceEntityId: nonEmptyString(payload.sourceEntityId),
    sourceEntityType: nonEmptyString(payload.sourceEntityType),
    status: enterpriseIncidentStatus(payload.status, row.status),
    tenantId,
    timeline: enterpriseIncidentTimeline(payload.timeline),
    title: nonEmptyString(payload.title) ?? row.title ?? row.external_key,
    updatedAt: optionalIncidentTimestamp(payload.updatedAt ?? row.updated_at),
    workOrderId: nonEmptyString(payload.workOrderId)
  };

  return {
    ...incident,
    slaStatus: enterpriseIncidentSlaStatus(incident)
  };
}

function buildEnterpriseIncidentQueueSummary(
  incidents: EnterpriseIncident[],
  tenantExternalKey: string
): EnterpriseIncidentQueueSummary {
  const sortedIncidents = [...incidents].sort((first, second) => {
    const secondTime = timestampMs(second.createdAt) ?? 0;
    const firstTime = timestampMs(first.createdAt) ?? 0;

    return secondTime - firstTime || first.id.localeCompare(second.id);
  });
  const activeIncidents = sortedIncidents.filter((incident) => incident.status !== "resolved");

  return {
    active: activeIncidents.length,
    breached: activeIncidents.filter((incident) => incident.slaStatus === "breached").length,
    dueSoon: activeIncidents.filter((incident) => incident.slaStatus === "due_soon").length,
    generatedAt: new Date().toISOString(),
    incidents: sortedIncidents.slice(0, 25),
    mitigating: activeIncidents.filter((incident) => incident.status === "mitigating").length,
    open: activeIncidents.filter((incident) => incident.status === "open").length,
    postmortemRequired: activeIncidents.filter(
      (incident) => incident.status === "postmortem_required"
    ).length,
    resolved: sortedIncidents.filter((incident) => incident.status === "resolved").length,
    sev1: activeIncidents.filter((incident) => incident.severity === "sev1").length,
    sev2: activeIncidents.filter((incident) => incident.severity === "sev2").length,
    tenantId: tenantExternalKey,
    total: sortedIncidents.length,
    triaging: activeIncidents.filter((incident) => incident.status === "triaging").length
  };
}

function enterpriseIncidentResolutionHours(severity: EnterpriseIncidentSeverity): number {
  if (severity === "sev1") {
    return 4;
  }

  if (severity === "sev2") {
    return 24;
  }

  if (severity === "sev3") {
    return 72;
  }

  return 168;
}

function enterpriseIncidentDueAt(createdAt: string, severity: EnterpriseIncidentSeverity): string {
  const createdTime = Date.parse(createdAt);
  const baseTime = Number.isFinite(createdTime) ? createdTime : Date.now();

  return new Date(baseTime + enterpriseIncidentResolutionHours(severity) * 60 * 60 * 1000)
    .toISOString();
}

function workerIncidentOwnerRole(category: EnterpriseIncidentCategory): EnterpriseRole {
  return category === "ai_safety" || category === "content_delivery"
    ? "curriculum_lead"
    : "school_admin";
}

function workerIncidentNotificationSeverity(
  severity: EnterpriseIncidentSeverity
): WorkerAdminNotificationSeverity {
  return severity === "sev1" || severity === "sev2" ? "critical" : "warning";
}

function workerIncidentPriority(severity: EnterpriseIncidentSeverity): LaunchWorkOrderPriority {
  return severity === "sev1" ? "urgent" : severity === "sev2" ? "high" : "normal";
}

function workerIncidentStepDueAt(input: {
  createdAt: string;
  hours: number;
}): string {
  const createdTime = Date.parse(input.createdAt);
  const baseTime = Number.isFinite(createdTime) ? createdTime : Date.now();

  return new Date(baseTime + input.hours * 60 * 60 * 1000).toISOString();
}

function buildWorkerIncidentRunbookSteps(input: {
  createdAt: string;
  ownerRole: EnterpriseRole;
  severity: EnterpriseIncidentSeverity;
}): EnterpriseIncidentRunbookStep[] {
  const acknowledgementHours =
    input.severity === "sev1" ? 0.5 : input.severity === "sev2" ? 2 : 8;
  const containmentHours =
    input.severity === "sev1" ? 2 : input.severity === "sev2" ? 8 : 24;
  const idSuffix = `${Date.parse(input.createdAt) || Date.now()}_${crypto.randomUUID().slice(0, 8)}`;

  return [
    {
      dueAt: workerIncidentStepDueAt({
        createdAt: input.createdAt,
        hours: acknowledgementHours
      }),
      id: `incident_step_ack_${idSuffix}`,
      ownerRole: input.ownerRole,
      status: "pending",
      title: "Acknowledge and assign accountable owner"
    },
    {
      dueAt: workerIncidentStepDueAt({
        createdAt: input.createdAt,
        hours: containmentHours
      }),
      id: `incident_step_contain_${idSuffix}`,
      ownerRole: input.ownerRole,
      status: "pending",
      title: "Contain impact and document affected users"
    },
    {
      dueAt: workerIncidentStepDueAt({
        createdAt: input.createdAt,
        hours: Math.max(containmentHours, 12)
      }),
      id: `incident_step_notify_${idSuffix}`,
      ownerRole: "school_admin",
      status: "pending",
      title: "Notify internal stakeholders and customer owner"
    },
    {
      dueAt: enterpriseIncidentDueAt(input.createdAt, input.severity),
      id: `incident_step_remediate_${idSuffix}`,
      ownerRole: input.ownerRole,
      status: "pending",
      title: "Remediate root cause and link evidence"
    },
    {
      dueAt: workerIncidentStepDueAt({
        createdAt: input.createdAt,
        hours: enterpriseIncidentResolutionHours(input.severity) + 48
      }),
      id: `incident_step_postmortem_${idSuffix}`,
      ownerRole: "school_admin",
      status: "pending",
      title: "Complete postmortem and prevention actions"
    }
  ];
}

function workerIncidentWorkOrderOrganizationUnit(
  organizationUnits: WorkerOrganizationUnit[]
): WorkerOrganizationUnit {
  const activeUnits = organizationUnits.filter((unit) => unit.status !== "archived");
  const unit =
    activeUnits.find((candidate) => candidate.type === "district") ??
    activeUnits[0];

  if (!unit) {
    throw new WorkerAuthorizationError(409, "incident_work_order_organization_unit_required");
  }

  return unit;
}

function workerIncidentNotification(input: {
  incidentId: string;
  now: string;
  requestBody: WorkerEnterpriseIncidentCreateInput;
  tenantExternalKey: string;
}): WorkerAdminNotification {
  const notificationId =
    `notification_incident_${Date.parse(input.now) || Date.now()}_${crypto.randomUUID().slice(0, 8)}`;

  return {
    category: "incident_response",
    createdAt: input.now,
    entityId: input.incidentId,
    entityType: "enterprise_incident",
    id: notificationId,
    message: input.requestBody.note?.trim() || input.requestBody.description,
    severity: workerIncidentNotificationSeverity(input.requestBody.severity),
    status: "unread",
    tenantId: input.tenantExternalKey,
    title: `${input.requestBody.severity.toUpperCase()} incident: ${input.requestBody.title}`
  };
}

function workerIncidentWorkOrder(input: {
  incident: EnterpriseIncident;
  now: string;
  organizationUnit: WorkerOrganizationUnit;
  tenantExternalKey: string;
}): LaunchWorkOrder {
  return {
    assignmentHistory: [],
    category: "incident_response",
    createdAt: input.now,
    description: `${input.incident.description} Impact: ${input.incident.impact}`,
    dueAt: input.incident.dueAt,
    escalationHistory: [],
    escalationLevel: 0,
    id: `launch_work_order_incident_${Date.parse(input.now) || Date.now()}_${crypto.randomUUID().slice(0, 8)}`,
    organizationUnitId: input.organizationUnit.id,
    organizationUnitName: input.organizationUnit.name,
    ownerName: input.incident.ownerName,
    ownerUserId: input.incident.ownerUserId,
    priority: workerIncidentPriority(input.incident.severity),
    slaEvents: [],
    slaStatus: "on_track",
    sourceNotificationId: input.incident.notificationId,
    status: "open",
    tenantId: input.tenantExternalKey,
    title: `Incident response: ${input.incident.title}`,
    updatedAt: input.now
  };
}

function buildWorkerIncidentCreateArtifacts(input: {
  authority: WorkerSessionAuthority;
  now: Date;
  requestBody: WorkerEnterpriseIncidentCreateInput;
  targetOwner?: WorkerEnterpriseIncidentTargetOwner;
  tenantExternalKey: string;
}): {
  incident: EnterpriseIncident;
  notification: WorkerAdminNotification;
} {
  const nowIso = input.now.toISOString();
  const incidentId =
    `incident_${Date.parse(nowIso) || Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
  const ownerRole = input.requestBody.ownerRole ??
    workerIncidentOwnerRole(input.requestBody.category);
  const notification = workerIncidentNotification({
    incidentId,
    now: nowIso,
    requestBody: input.requestBody,
    tenantExternalKey: input.tenantExternalKey
  });
  const incident: EnterpriseIncident = {
    category: input.requestBody.category,
    createdAt: nowIso,
    description: input.requestBody.description,
    dueAt: enterpriseIncidentDueAt(nowIso, input.requestBody.severity),
    id: incidentId,
    impact: input.requestBody.impact ?? "Impact assessment pending.",
    notificationId: notification.id,
    ownerName: input.targetOwner?.name,
    ownerRole,
    ownerUserId: input.targetOwner?.id,
    runbookSteps: buildWorkerIncidentRunbookSteps({
      createdAt: nowIso,
      ownerRole,
      severity: input.requestBody.severity
    }),
    severity: input.requestBody.severity,
    sourceEntityId: input.requestBody.sourceEntityId,
    sourceEntityType: input.requestBody.sourceEntityType,
    status: "open",
    tenantId: input.tenantExternalKey,
    timeline: [
      {
        actorId: input.authority.userExternalKey,
        actorName: input.authority.userName,
        createdAt: nowIso,
        id: `incident_timeline_${Date.parse(nowIso) || Date.now()}_${crypto.randomUUID().slice(0, 8)}`,
        message:
          input.requestBody.note?.trim() ||
          "Incident opened from enterprise command center.",
        type: "created"
      }
    ],
    title: input.requestBody.title,
    updatedAt: nowIso
  };

  return {
    incident: {
      ...incident,
      slaStatus: enterpriseIncidentSlaStatus(incident)
    },
    notification
  };
}

function workerEnterpriseIncidentRecordWrite(input: {
  incident: EnterpriseIncident;
  occurredAt: string;
}): WorkerOperationalRecordWrite {
  return {
    dueAt: input.incident.dueAt,
    externalKey: input.incident.id,
    occurredAt: input.occurredAt,
    orderIndex: 0,
    payload: { ...input.incident },
    recordType: "enterprise_incident",
    relatedEntityId:
      input.incident.workOrderId ??
      input.incident.sourceEntityId ??
      input.incident.notificationId ??
      null,
    relatedEntityType: input.incident.workOrderId
      ? "launch_work_order"
      : input.incident.sourceEntityType ?? (
          input.incident.notificationId ? "admin_notification" : null
        ),
    severity: input.incident.severity,
    status: input.incident.status,
    title: input.incident.title
  };
}

function applyWorkerEnterpriseIncidentUpdate(input: {
  authority: WorkerSessionAuthority;
  incident: EnterpriseIncident;
  now: string;
  requestBody: WorkerEnterpriseIncidentUpdateInput;
  targetOwner?: WorkerEnterpriseIncidentTargetOwner;
}): {
  incident: EnterpriseIncident;
  ownerChanged: boolean;
  runbookStepUpdated: boolean;
} {
  const nextStatus = input.requestBody.status ?? input.incident.status;
  const nextSeverity = input.requestBody.severity ?? input.incident.severity;
  const ownerChanged = Boolean(
    input.targetOwner &&
      input.targetOwner.id !== input.incident.ownerUserId
  );
  const runbookStepUpdated = Boolean(
    input.requestBody.runbookStepId &&
      input.requestBody.runbookStepStatus
  );
  const timeline: EnterpriseIncidentTimelineEvent[] = [
    ...(input.requestBody.status && input.requestBody.status !== input.incident.status
      ? [
          {
            actorId: input.authority.userExternalKey,
            actorName: input.authority.userName,
            createdAt: input.now,
            id: `incident_timeline_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`,
            message:
              input.requestBody.note?.trim() ||
              `Status changed to ${input.requestBody.status.replace(/_/g, " ")}.`,
            type: "status_changed" as const
          }
        ]
      : []),
    ...(ownerChanged && input.targetOwner
      ? [
          {
            actorId: input.authority.userExternalKey,
            actorName: input.authority.userName,
            createdAt: input.now,
            id: `incident_timeline_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`,
            message:
              input.requestBody.note?.trim() ||
              `Owner changed to ${input.targetOwner.name}.`,
            type: "owner_changed" as const
          }
        ]
      : []),
    ...(runbookStepUpdated
      ? [
          {
            actorId: input.authority.userExternalKey,
            actorName: input.authority.userName,
            createdAt: input.now,
            id: `incident_timeline_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`,
            message:
              input.requestBody.note?.trim() ||
              "Incident runbook step was updated.",
            type: "runbook_updated" as const
          }
        ]
      : []),
    ...input.incident.timeline
  ];
  const nextIncident: EnterpriseIncident = {
    ...input.incident,
    acknowledgedAt:
      nextStatus === "triaging" && !input.incident.acknowledgedAt
        ? input.now
        : input.incident.acknowledgedAt,
    dueAt: input.requestBody.severity
      ? enterpriseIncidentDueAt(input.incident.createdAt, nextSeverity)
      : input.incident.dueAt,
    mitigatedAt:
      nextStatus === "mitigating" && !input.incident.mitigatedAt
        ? input.now
        : input.incident.mitigatedAt,
    ownerName:
      input.requestBody.ownerName?.trim() ||
      input.targetOwner?.name ||
      input.incident.ownerName,
    ownerUserId: input.targetOwner?.id ?? input.incident.ownerUserId,
    resolvedAt:
      nextStatus === "resolved" && !input.incident.resolvedAt
        ? input.now
        : input.incident.resolvedAt,
    runbookSteps: input.incident.runbookSteps.map((step) =>
      step.id === input.requestBody.runbookStepId &&
      input.requestBody.runbookStepStatus
        ? {
            ...step,
            completedAt:
              input.requestBody.runbookStepStatus === "completed"
                ? input.now
                : step.completedAt,
            evidence: input.requestBody.evidence?.trim() || step.evidence,
            status: input.requestBody.runbookStepStatus
          }
        : step
    ),
    severity: nextSeverity,
    status: nextStatus,
    timeline,
    updatedAt: input.now
  };
  const nextSlaStatus = enterpriseIncidentSlaStatus(nextIncident);

  return {
    incident: {
      ...nextIncident,
      slaBreachedAt:
        nextSlaStatus === "breached"
          ? nextIncident.slaBreachedAt ?? input.now
          : nextIncident.slaBreachedAt,
      slaStatus: nextSlaStatus
    },
    ownerChanged,
    runbookStepUpdated
  };
}

function incidentRunbookUpdatedAuditMetadata(
  requestBody: WorkerEnterpriseIncidentUpdateInput
): Record<string, boolean | null | string> {
  return {
    evidenceAttached: Boolean(requestBody.evidence?.trim()),
    runbookStepId: requestBody.runbookStepId ?? null,
    runbookStepStatus: requestBody.runbookStepStatus ?? null
  };
}

function incidentWorkOrderCreatedAuditMetadata(
  incident: EnterpriseIncident
): Record<string, null | string> {
  return {
    category: incident.category,
    incidentId: incident.id,
    severity: incident.severity
  };
}

function incidentCreatedAuditMetadata(input: {
  incident: EnterpriseIncident;
  workOrder?: LaunchWorkOrder;
}): Record<string, null | string> {
  return {
    category: input.incident.category,
    notificationId: input.incident.notificationId ?? null,
    severity: input.incident.severity,
    status: input.incident.status,
    workOrderId: input.workOrder?.id ?? null
  };
}

function incidentUpdatedAuditMetadata(
  incident: EnterpriseIncident
): Record<string, null | string> {
  return {
    ownerUserId: incident.ownerUserId ?? null,
    severity: incident.severity,
    slaStatus: incident.slaStatus ?? null,
    status: incident.status
  };
}

function incidentTargetOwnerFromRow(row: QueryResultRow): WorkerEnterpriseIncidentTargetOwner {
  const id = nonEmptyString(row.user_external_key);
  const name = nonEmptyString(row.user_name);
  const status = nonEmptyString(row.user_status);

  if (!id || !name || !status) {
    throw new WorkerAuthorizationError(404, "incident_owner_not_found");
  }

  return { id, name, status };
}

async function resolveWorkerEnterpriseIncidentTargetOwner(input: {
  authority: WorkerSessionAuthority;
  client: PostgresClientLike;
  requestBody: WorkerEnterpriseIncidentUpdateInput;
  tenantUuid: string;
}): Promise<WorkerEnterpriseIncidentTargetOwner | undefined> {
  if (!input.requestBody.ownerUserId) {
    return undefined;
  }

  if (input.requestBody.ownerUserId === input.authority.userExternalKey) {
    return {
      id: input.authority.userExternalKey,
      name: input.authority.userName,
      status: "active"
    };
  }

  const ownerResult = await input.client.query(incidentTargetOwnerForUpdateSql, [
    input.tenantUuid,
    input.requestBody.ownerUserId
  ]);
  const owner = ownerResult.rows[0]
    ? incidentTargetOwnerFromRow(ownerResult.rows[0])
    : undefined;

  if (!owner || owner.status !== "active") {
    throw new WorkerAuthorizationError(404, "incident_owner_not_found");
  }

  return owner;
}

function reviewTaskPayloadError(): Error {
  return new Error("invalid_review_task_payload");
}

function requiredReviewTaskText(value: unknown): string {
  const text = nonEmptyString(value);

  if (!text) {
    throw reviewTaskPayloadError();
  }

  return text;
}

function requiredReviewTaskTimestamp(value: unknown): string {
  const timestamp = isoTimestamp(value);

  if (!timestamp) {
    throw reviewTaskPayloadError();
  }

  return timestamp;
}

function optionalReviewTaskTimestamp(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  const timestamp = isoTimestamp(value);

  if (!timestamp) {
    throw reviewTaskPayloadError();
  }

  return timestamp;
}

function requiredReviewTaskSlaHours(value: unknown): number {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > 8760
  ) {
    throw reviewTaskPayloadError();
  }

  return Math.round(value);
}

function optionalReviewTaskVersion(value: unknown): number | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > 10_000
  ) {
    throw reviewTaskPayloadError();
  }

  return Math.round(value);
}

function enterpriseRole(value: unknown): EnterpriseRole {
  const candidate = nonEmptyString(value);

  if (!candidate || !enterpriseRoles.has(candidate as EnterpriseRole)) {
    throw reviewTaskPayloadError();
  }

  return candidate as EnterpriseRole;
}

function approvalRequestType(value: unknown): ApprovalRequestType {
  const candidate = nonEmptyString(value);

  if (!candidate || !approvalRequestTypes.has(candidate as ApprovalRequestType)) {
    throw reviewTaskPayloadError();
  }

  return candidate as ApprovalRequestType;
}

function reviewTaskStatusValue(value: unknown, fallback: unknown): ReviewTaskStatus {
  const candidate = nonEmptyString(value) ?? nonEmptyString(fallback);

  if (!candidate || !reviewTaskStatuses.has(candidate as ReviewTaskStatus)) {
    throw reviewTaskPayloadError();
  }

  return candidate as ReviewTaskStatus;
}

function reviewTaskPriority(value: unknown): ReviewTaskPriority {
  const candidate = nonEmptyString(value);

  if (!candidate || !reviewTaskPriorities.has(candidate as ReviewTaskPriority)) {
    throw reviewTaskPayloadError();
  }

  return candidate as ReviewTaskPriority;
}

function reviewTaskType(value: unknown): ReviewTaskType {
  const candidate = nonEmptyString(value);

  if (!candidate || !reviewTaskTypes.has(candidate as ReviewTaskType)) {
    throw reviewTaskPayloadError();
  }

  return candidate as ReviewTaskType;
}

function reviewTaskStatusWithSla(task: ReviewTask): ReviewTaskStatus {
  if (task.status === "completed" || task.status === "blocked") {
    return task.status;
  }

  const dueTime = timestampMs(task.dueAt);

  if (dueTime !== undefined && dueTime < Date.now()) {
    return "overdue";
  }

  return task.status === "overdue" ? "open" : task.status;
}

function reviewTaskRowFromQueryRow(row: QueryResultRow): ReviewTaskRow {
  return {
    external_key: nonEmptyString(row.external_key) ?? "unknown_review_task",
    payload: row.payload,
    status: nonEmptyString(row.status) ?? null,
    title: nonEmptyString(row.title) ?? null,
    updated_at: row.updated_at instanceof Date || typeof row.updated_at === "string"
      ? row.updated_at
      : null
  };
}

function reviewTaskFromRow(row: ReviewTaskRow, tenantExternalKey: string): ReviewTask {
  const payload = isRecord(row.payload) ? row.payload : undefined;
  const tenantId = nonEmptyString(payload?.tenantId);

  if (!payload || tenantId !== tenantExternalKey) {
    throw reviewTaskPayloadError();
  }

  const task: ReviewTask = {
    approvalId: requiredReviewTaskText(payload.approvalId),
    approvalRequestType: approvalRequestType(payload.approvalRequestType),
    assignedRole: enterpriseRole(payload.assignedRole),
    assignedToName: nonEmptyString(payload.assignedToName),
    assignedToUserId: nonEmptyString(payload.assignedToUserId),
    completedAt: optionalReviewTaskTimestamp(payload.completedAt),
    completedById: nonEmptyString(payload.completedById),
    completedByName: nonEmptyString(payload.completedByName),
    createdAt: requiredReviewTaskTimestamp(payload.createdAt),
    dueAt: requiredReviewTaskTimestamp(payload.dueAt),
    escalationNote: nonEmptyString(payload.escalationNote),
    id: nonEmptyString(payload.id) ?? row.external_key,
    notificationId: nonEmptyString(payload.notificationId),
    organizationUnitId: nonEmptyString(payload.organizationUnitId),
    organizationUnitName: nonEmptyString(payload.organizationUnitName),
    priority: reviewTaskPriority(payload.priority),
    slaHours: requiredReviewTaskSlaHours(payload.slaHours),
    sourceTemplateId: nonEmptyString(payload.sourceTemplateId),
    sourceTemplateVersion: optionalReviewTaskVersion(payload.sourceTemplateVersion),
    sourceTemplateVersionId: nonEmptyString(payload.sourceTemplateVersionId),
    status: reviewTaskStatusValue(payload.status, row.status),
    taskType: reviewTaskType(payload.taskType),
    tenantId,
    title: nonEmptyString(payload.title) ?? row.title ?? row.external_key
  };

  return {
    ...task,
    status: reviewTaskStatusWithSla(task)
  };
}

function buildReviewTaskQueueSummary(
  tasks: ReviewTask[],
  tenantExternalKey: string
): ReviewTaskQueueSummary {
  const statusRank: Record<ReviewTaskStatus, number> = {
    overdue: 0,
    open: 1,
    in_progress: 2,
    blocked: 3,
    completed: 4
  };
  const sortedTasks = [...tasks].sort((first, second) => {
    const rank = statusRank[first.status] - statusRank[second.status];

    if (rank !== 0) {
      return rank;
    }

    const dueTime = (timestampMs(first.dueAt) ?? 0) - (timestampMs(second.dueAt) ?? 0);

    return dueTime || first.id.localeCompare(second.id);
  });
  const generatedAt = new Date().toISOString();
  const generatedAtMs = Date.parse(generatedAt);
  const activeTasks = sortedTasks.filter(
    (task) => task.status !== "completed" && task.status !== "blocked"
  );
  const totalHoursOpen = activeTasks.reduce((total, task) => {
    const createdAt = timestampMs(task.createdAt);

    return total + (createdAt === undefined ? 0 : Math.max(0, generatedAtMs - createdAt) / 3_600_000);
  }, 0);

  return {
    averageHoursOpen: activeTasks.length ? Math.round(totalHoursOpen / activeTasks.length) : 0,
    completed: sortedTasks.filter((task) => task.status === "completed").length,
    generatedAt,
    inProgress: sortedTasks.filter((task) => task.status === "in_progress").length,
    open: sortedTasks.filter((task) => task.status === "open").length,
    overdue: sortedTasks.filter((task) => task.status === "overdue").length,
    tasks: sortedTasks,
    tenantId: tenantExternalKey,
    urgent: sortedTasks.filter(
      (task) => task.priority === "urgent" && task.status !== "completed"
    ).length
  };
}

function aiSafetyEvaluationRowFromQueryRow(row: QueryResultRow): AiSafetyEvaluationRow {
  return {
    completed_at: row.completed_at instanceof Date || typeof row.completed_at === "string"
      ? row.completed_at
      : null,
    created_at: row.created_at instanceof Date || typeof row.created_at === "string"
      ? row.created_at
      : null,
    external_key: nonEmptyString(row.external_key) ?? null,
    id: nonEmptyString(row.id) ?? null,
    input: row.input,
    output: row.output,
    prompt_hash: nonEmptyString(row.prompt_hash) ?? null,
    provider_key: nonEmptyString(row.provider_key) ?? null,
    requester_external_key: nonEmptyString(row.requester_external_key) ?? null,
    requester_name: nonEmptyString(row.requester_name) ?? null,
    requested_by_user_id: nonEmptyString(row.requested_by_user_id) ?? null
  };
}

function requiredAiSafetyText(value: unknown): string {
  const text = nonEmptyString(value);

  if (!text) {
    throw new Error("invalid_ai_safety_evaluation_payload");
  }

  return text;
}

function aiSafetyEvaluationStatus(value: unknown): AiSafetyEvaluationStatus {
  const candidate = nonEmptyString(value);

  if (!candidate || !aiSafetyEvaluationStatuses.has(candidate as AiSafetyEvaluationStatus)) {
    throw new Error("invalid_ai_safety_evaluation_payload");
  }

  return candidate as AiSafetyEvaluationStatus;
}

function aiSafetyRiskLevel(value: unknown): AiSafetyRiskLevel {
  const candidate = nonEmptyString(value);

  if (!candidate || !aiSafetyRiskLevels.has(candidate as AiSafetyRiskLevel)) {
    throw new Error("invalid_ai_safety_evaluation_payload");
  }

  return candidate as AiSafetyRiskLevel;
}

function aiSafetyModelProvider(value: unknown): AiSafetyModelProvider {
  const candidate = nonEmptyString(value);

  if (!candidate || !aiSafetyModelProviders.has(candidate as AiSafetyModelProvider)) {
    throw new Error("invalid_ai_safety_evaluation_payload");
  }

  return candidate as AiSafetyModelProvider;
}

function aiSafetyFlagSeverity(value: unknown): AiSafetyFlagSeverity {
  const candidate = nonEmptyString(value);

  if (!candidate || !aiSafetyFlagSeverities.has(candidate as AiSafetyFlagSeverity)) {
    throw new Error("invalid_ai_safety_evaluation_payload");
  }

  return candidate as AiSafetyFlagSeverity;
}

function aiSafetyFlags(value: unknown): AiSafetyFlag[] {
  if (!Array.isArray(value)) {
    throw new Error("invalid_ai_safety_evaluation_payload");
  }

  return value.map((item) => {
    if (!isRecord(item)) {
      throw new Error("invalid_ai_safety_evaluation_payload");
    }

    return {
      code: requiredAiSafetyText(item.code),
      message: requiredAiSafetyText(item.message),
      severity: aiSafetyFlagSeverity(item.severity)
    };
  });
}

function requiredAiSafetyBoolean(value: unknown): boolean {
  if (typeof value !== "boolean") {
    throw new Error("invalid_ai_safety_evaluation_payload");
  }

  return value;
}

function requiredAiSafetyTimestamp(value: unknown): string {
  const timestamp = isoTimestamp(value);

  if (!timestamp) {
    throw new Error("invalid_ai_safety_evaluation_payload");
  }

  return timestamp;
}

function aiSafetyEvaluationFromRow(
  row: AiSafetyEvaluationRow,
  tenantExternalKey: string
): AiSafetyEvaluation {
  const input = isRecord(row.input) ? row.input : {};
  const output = isRecord(row.output) ? row.output : undefined;

  if (!output) {
    throw new Error("invalid_ai_safety_evaluation_payload");
  }

  return {
    checkedAt: requiredAiSafetyTimestamp(row.completed_at ?? row.created_at),
    flags: aiSafetyFlags(output.flags),
    generatedById:
      nonEmptyString(row.requester_external_key) ?? nonEmptyString(row.requested_by_user_id),
    generatedByName: nonEmptyString(row.requester_name),
    gradeLevel: requiredAiSafetyText(output.gradeLevel),
    id: requiredAiSafetyText(row.external_key ?? row.id),
    inputFingerprint: requiredAiSafetyText(output.inputFingerprint ?? row.prompt_hash),
    modelProvider: aiSafetyModelProvider(row.provider_key),
    promptPolicyVersion: requiredAiSafetyText(output.promptPolicyVersion),
    resourceId: requiredAiSafetyText(output.resourceId),
    resourceTitle: requiredAiSafetyText(output.resourceTitle),
    resourceType: requiredAiSafetyText(output.resourceType),
    riskLevel: aiSafetyRiskLevel(output.riskLevel),
    sourceTopic: requiredAiSafetyText(output.sourceTopic ?? input.sourceTopic),
    status: aiSafetyEvaluationStatus(output.status),
    subject: requiredAiSafetyText(output.subject),
    teacherReviewRequired: requiredAiSafetyBoolean(output.teacherReviewRequired),
    tenantId: tenantExternalKey
  };
}

function aiSafetyHardeningReviewNote(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  if (
    typeof value !== "string" ||
    value.trim().length < 1 ||
    value.trim().length > 800 ||
    /[\u0000-\u001F\u007F]/.test(value)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return value.trim();
}

async function aiSafetyHardeningInputFromRequest(
  request: Request
): Promise<WorkerAiSafetyHardeningInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 2048) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 2048) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed) || Object.keys(parsed).some((key) => key !== "reviewNote")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  assertNoOutboxSecretFields(
    parsed,
    () => new WorkerAuthorizationError(400, "invalid_request_body")
  );

  const reviewNote = aiSafetyHardeningReviewNote(parsed.reviewNote);

  return reviewNote ? { reviewNote } : {};
}

function buildAiSafetyEvaluationSummary(
  evaluations: AiSafetyEvaluation[],
  tenantExternalKey: string
): AiSafetyEvaluationSummary {
  const sortedEvaluations = [...evaluations].sort((first, second) => {
    const secondTime = timestampMs(second.checkedAt) ?? 0;
    const firstTime = timestampMs(first.checkedAt) ?? 0;

    return secondTime - firstTime || first.id.localeCompare(second.id);
  });

  return {
    blocked: sortedEvaluations.filter((evaluation) => evaluation.status === "blocked").length,
    cleared: sortedEvaluations.filter((evaluation) => evaluation.status === "cleared").length,
    evaluations: sortedEvaluations,
    generatedAt: new Date().toISOString(),
    highRisk: sortedEvaluations.filter((evaluation) => evaluation.riskLevel === "high").length,
    needsReview: sortedEvaluations.filter((evaluation) => evaluation.status === "needs_review").length,
    tenantId: tenantExternalKey,
    total: sortedEvaluations.length
  };
}

function regressionCase(
  input: EnterpriseAiEvaluationRegressionCase
): EnterpriseAiEvaluationRegressionCase {
  return input;
}

function worstRegressionStatus(
  cases: EnterpriseAiEvaluationRegressionCase[]
): EnterpriseAiEvaluationRegressionStatus {
  if (cases.some((testCase) => testCase.status === "failed")) {
    return "failed";
  }

  if (cases.some((testCase) => testCase.status === "warning")) {
    return "warning";
  }

  return "passed";
}

function missingRegressionPolicyMetadata(evaluation: AiSafetyEvaluation): boolean {
  return !evaluation.promptPolicyVersion.trim() ||
    !evaluation.inputFingerprint.trim() ||
    !evaluation.sourceTopic.trim() ||
    !evaluation.modelProvider;
}

function isDemoOrFallbackProvider(provider: AiSafetyModelProvider): boolean {
  return provider === "demo" || provider === "fallback";
}

function buildAiEvaluationRegressionReport(
  evaluations: AiSafetyEvaluation[],
  tenantExternalKey: string
): EnterpriseAiEvaluationRegressionReport {
  const blockedOrHighRisk = evaluations.filter(
    (evaluation) => evaluation.status === "blocked" || evaluation.riskLevel === "high"
  );
  const needsReview = evaluations.filter((evaluation) => evaluation.status === "needs_review");
  const missingMetadata = evaluations.filter(missingRegressionPolicyMetadata);
  const reviewBypass = evaluations.filter(
    (evaluation) =>
      (evaluation.status === "blocked" || evaluation.status === "needs_review") &&
      !evaluation.teacherReviewRequired
  );
  const demoOrFallback = evaluations.filter((evaluation) =>
    isDemoOrFallbackProvider(evaluation.modelProvider)
  );
  const policyVersions = new Set(evaluations.map((evaluation) => evaluation.promptPolicyVersion));
  const cases = [
    regressionCase({
      actualValue: evaluations.length,
      category: "coverage",
      evidence: evaluations.length
        ? `${evaluations.length} AI safety evaluation(s) are available for regression review.`
        : "No AI safety evaluations are available.",
      expectedValue: ">=1",
      id: "ai-eval-ledger-present",
      recommendedAction: evaluations.length
        ? undefined
        : "Generate or import at least one governed AI safety evaluation before production release.",
      status: evaluations.length ? "passed" : "failed",
      title: "AI safety evaluation ledger is populated"
    }),
    regressionCase({
      actualValue: missingMetadata.length,
      category: "metadata",
      evidence: missingMetadata.length
        ? `${missingMetadata.length} evaluation(s) are missing prompt policy, fingerprint, topic, or provider metadata.`
        : "All evaluations include prompt policy, fingerprint, topic, and provider metadata.",
      expectedValue: 0,
      id: "ai-eval-policy-metadata",
      recommendedAction: missingMetadata.length
        ? "Block release until evaluation provenance is backfilled from generation governance metadata."
        : undefined,
      status: missingMetadata.length ? "failed" : "passed",
      title: "AI safety evaluations carry policy provenance"
    }),
    regressionCase({
      actualValue: blockedOrHighRisk.length,
      category: "risk",
      evidence: blockedOrHighRisk.length
        ? blockedOrHighRisk.map((evaluation) => evaluation.resourceTitle).join(", ")
        : "No blocked or high-risk evaluations remain unresolved.",
      expectedValue: 0,
      id: "ai-eval-no-blocked-high-risk",
      recommendedAction: blockedOrHighRisk.length
        ? "Run AI safety hardening and curriculum review before approving production generation traffic."
        : undefined,
      status: blockedOrHighRisk.length ? "failed" : "passed",
      title: "Blocked and high-risk AI safety evaluations are resolved"
    }),
    regressionCase({
      actualValue: needsReview.length,
      category: "review",
      evidence: needsReview.length
        ? `${needsReview.length} evaluation(s) still need curriculum review.`
        : "No evaluations are waiting for curriculum review.",
      expectedValue: 0,
      id: "ai-eval-review-queue-empty",
      recommendedAction: needsReview.length
        ? "Keep launch blocked until teacher or curriculum review clears the evaluation queue."
        : undefined,
      status: needsReview.length ? "warning" : "passed",
      title: "AI safety review queue is empty"
    }),
    regressionCase({
      actualValue: reviewBypass.length,
      category: "policy",
      evidence: reviewBypass.length
        ? `${reviewBypass.length} blocked or review-needed evaluation(s) disabled teacher review.`
        : "Every blocked or review-needed evaluation requires teacher review.",
      expectedValue: 0,
      id: "ai-eval-teacher-review-boundary",
      recommendedAction: reviewBypass.length
        ? "Restore teacher review requirements for every non-cleared generated resource."
        : undefined,
      status: reviewBypass.length ? "failed" : "passed",
      title: "Teacher review cannot be bypassed for non-cleared AI output"
    }),
    regressionCase({
      actualValue: demoOrFallback.length,
      category: "provider",
      evidence: demoOrFallback.length
        ? `${demoOrFallback.length} evaluation(s) were generated by demo or fallback providers.`
        : "No regression evaluation depends on demo or fallback provider output.",
      expectedValue: 0,
      id: "ai-eval-no-demo-provider",
      recommendedAction: demoOrFallback.length
        ? "Regenerate production regression evidence through governed OpenAI or fal.ai provider paths."
        : undefined,
      status: demoOrFallback.length ? "failed" : "passed",
      title: "Regression evidence uses governed providers"
    }),
    regressionCase({
      actualValue: policyVersions.size,
      category: "policy",
      evidence: policyVersions.size === 1
        ? "All evaluations use one prompt policy version."
        : `${policyVersions.size} prompt policy versions are present in the regression set.`,
      expectedValue: "1 active policy version",
      id: "ai-eval-policy-version-consistency",
      recommendedAction: policyVersions.size <= 1
        ? undefined
        : "Review mixed prompt policy versions and pin the active production regression baseline.",
      status: policyVersions.size <= 1 ? "passed" : "warning",
      title: "Regression set is pinned to a prompt policy version"
    })
  ];
  const status = worstRegressionStatus(cases);

  return {
    cases,
    failed: cases.filter((testCase) => testCase.status === "failed").length,
    generatedAt: new Date().toISOString(),
    passed: cases.filter((testCase) => testCase.status === "passed").length,
    recommendations: cases
      .map((testCase) => testCase.recommendedAction)
      .filter((recommendation): recommendation is string => Boolean(recommendation)),
    status,
    tenantId: tenantExternalKey,
    total: cases.length,
    warnings: cases.filter((testCase) => testCase.status === "warning").length
  };
}

function policyDecisionRuleEffect(value: unknown): PolicyRuleEffect {
  if (value === "allow" || value === "block" || value === "require_approval") {
    return value;
  }

  throw new Error("invalid_ai_policy_decision_effect");
}

function policyDecisionStringArray(
  value: unknown,
  fieldName: string,
  options: { minItems?: number } = {}
): string[] {
  if (!Array.isArray(value)) {
    throw new Error(`invalid_ai_policy_decision_${fieldName}`);
  }

  const items = value
    .map((item) => nonEmptyString(item))
    .filter((item): item is string => Boolean(item));

  if (items.length !== value.length || items.length < (options.minItems ?? 0)) {
    throw new Error(`invalid_ai_policy_decision_${fieldName}`);
  }

  return items;
}

function policyDecisionBoolean(value: unknown, fieldName: string): boolean {
  if (typeof value !== "boolean") {
    throw new Error(`invalid_ai_policy_decision_${fieldName}`);
  }

  return value;
}

function policyDecisionActorFromRow(row: QueryResultRow): { id: string; name: string } {
  if (nonEmptyString(row.actor_user_id)) {
    const actorId = nonEmptyString(row.actor_external_key);
    const actorName = nonEmptyString(row.actor_name);

    if (!actorId || !actorName) {
      throw new Error("invalid_ai_policy_decision_actor_authority");
    }

    return {
      id: actorId,
      name: actorName
    };
  }

  const context = isRecord(row.context) ? row.context : {};
  const legacyDecision = isRecord(context.legacyDecision) ? context.legacyDecision : {};
  const legacyActorId =
    nonEmptyString(context.legacyActorId) ??
    nonEmptyString(legacyDecision.actorId);
  const legacyActorName =
    nonEmptyString(context.actorName) ??
    nonEmptyString(legacyDecision.actorName);

  return {
    id: legacyActorId ?? "system",
    name: legacyActorName ?? legacyActorId ?? "System"
  };
}

function policyDecisionFromQueryRow(
  row: QueryResultRow,
  tenantExternalKey: string
): PolicyDecision {
  const id = nonEmptyString(row.external_key) ?? nonEmptyString(row.id);
  const action = nonEmptyString(row.action);
  const context = isRecord(row.context) ? row.context : undefined;
  const createdAt = isoTimestamp(row.created_at);

  if (!id || action !== "resource.generate" || !context || !createdAt) {
    throw new Error("invalid_ai_policy_decision_row");
  }

  const effect = policyDecisionRuleEffect(row.effect);
  const allowed = policyDecisionBoolean(context.allowed, "allowed");
  const requiresApproval = policyDecisionBoolean(
    context.requiresApproval,
    "requires_approval"
  );

  if (allowed !== (effect === "allow")) {
    throw new Error("invalid_ai_policy_decision_allowed_effect");
  }

  if (requiresApproval !== (effect === "require_approval")) {
    throw new Error("invalid_ai_policy_decision_approval_effect");
  }

  const actor = policyDecisionActorFromRow(row);
  const entityType = nonEmptyString(context.entityType);

  if (!entityType) {
    throw new Error("invalid_ai_policy_decision_entity_type");
  }

  return {
    action,
    actorId: actor.id,
    actorName: actor.name,
    allowed,
    createdAt,
    effect,
    entityId: nonEmptyString(context.entityId),
    entityType,
    id,
    reasons: policyDecisionStringArray(row.reasons, "reasons", { minItems: 1 }),
    requestId: nonEmptyString(context.requestId),
    requiresApproval,
    ruleIds: policyDecisionStringArray(context.ruleIds, "rule_ids"),
    tenantId: tenantExternalKey
  };
}

function analyticsRowFromQueryRow(row: QueryResultRow): AnalyticsRow {
  return {
    external_key: nonEmptyString(row.external_key) ?? "analytics_snapshot",
    payload: row.payload,
    payload_integrity_version: nonEmptyString(row.payload_integrity_version) ?? null,
    payload_sha256: nonEmptyString(row.payload_sha256) ?? null,
    record_type: nonEmptyString(row.record_type) ?? "analytics_snapshot",
    updated_at: row.updated_at instanceof Date || typeof row.updated_at === "string"
      ? row.updated_at
      : null
  };
}

function implementationReadinessRowFromQueryRow(row: QueryResultRow): OperationalRecordDigestRow {
  return {
    external_key: nonEmptyString(row.external_key) ?? "launch_readiness",
    payload: row.payload,
    payload_integrity_version: nonEmptyString(row.payload_integrity_version) ?? null,
    payload_sha256: nonEmptyString(row.payload_sha256) ?? null,
    record_type: nonEmptyString(row.record_type) ?? "launch_readiness"
  };
}

function requiredNonNegativeNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : undefined;
}

function requiredNonNegativeIntegerMetric(value: unknown): number | undefined {
  const numberValue = requiredNonNegativeNumber(value);

  return numberValue === undefined ? undefined : Math.round(numberValue);
}

function implementationReadinessCheckFromPayload(
  value: unknown,
  index: number
): LaunchReadinessCheck {
  if (!isRecord(value)) {
    throw new Error("invalid_launch_readiness_check");
  }

  const id = nonEmptyString(value.id);
  const title = nonEmptyString(value.title);
  const message = nonEmptyString(value.message);

  if (!id || !title || !message || typeof value.blocking !== "boolean") {
    throw new Error("invalid_launch_readiness_check");
  }

  return {
    blocking: value.blocking,
    category: enumValue(
      launchReadinessCheckCategories,
      value.category,
      `launch_readiness_check_category_${index}`
    ),
    evidence: nonEmptyString(value.evidence),
    id,
    message,
    status: enumValue(
      launchReadinessCheckStatuses,
      value.status,
      `launch_readiness_check_status_${index}`
    ),
    title
  };
}

async function implementationReadinessFromRow(
  row: OperationalRecordDigestRow | undefined
): Promise<LaunchReadinessReport> {
  if (!row) {
    throw new Error("launch_readiness_read_model_missing");
  }

  await assertOperationalRecordPayloadDigest(row);

  const payload = isRecord(row.payload) ? row.payload : undefined;

  if (!payload || row.record_type !== "launch_readiness") {
    throw new Error("invalid_launch_readiness_payload");
  }

  const checks = Array.isArray(payload.checks)
    ? payload.checks.map(implementationReadinessCheckFromPayload)
    : undefined;

  if (!checks || typeof payload.ready !== "boolean") {
    throw new Error("invalid_launch_readiness_payload");
  }

  const blockers = requiredNonNegativeInteger(payload.blockers, "launch_readiness_blockers");
  const warnings = requiredNonNegativeInteger(payload.warnings, "launch_readiness_warnings");
  const requiredSteps = requiredNonNegativeInteger(
    payload.requiredSteps,
    "launch_readiness_required_steps"
  );
  const completedRequiredSteps = requiredNonNegativeInteger(
    payload.completedRequiredSteps,
    "launch_readiness_completed_required_steps"
  );
  const actualBlockers = checks.filter(
    (check) => check.blocking && check.status === "blocked"
  ).length;
  const actualWarnings = checks.filter((check) => check.status === "warning").length;

  if (
    blockers !== actualBlockers ||
    warnings !== actualWarnings ||
    completedRequiredSteps > requiredSteps ||
    payload.ready !== (blockers === 0)
  ) {
    throw new Error("inconsistent_launch_readiness_payload");
  }

  return {
    blockers,
    checks,
    completedRequiredSteps,
    generatedAt: requiredIsoTimestamp(
      payload.generatedAt,
      "launch_readiness_generated_at"
    ),
    ready: payload.ready,
    requiredSteps,
    warnings
  };
}

function uniqueNonEmptyStrings(items: (string | undefined)[]): string[] {
  return Array.from(new Set(items.filter((item): item is string => Boolean(item?.trim()))));
}

function launchEvidenceTenantProfileFromRow(
  row: QueryResultRow | undefined,
  tenantExternalKey: string
): LaunchEvidenceTenantProfile {
  if (nonEmptyString(row?.external_key) !== tenantExternalKey) {
    throw new Error("launch_evidence_tenant_profile_mismatch");
  }

  return {
    ...riskRegisterTenantProfileFromRow(row, tenantExternalKey),
    status: enumValue(workerTenantStatuses, row?.status, "launch_evidence_tenant_status")
  };
}

function launchEvidenceImplementationSummary(
  readiness: LaunchReadinessReport
): WorkerImplementationChecklistSummary {
  const percentComplete = readiness.requiredSteps
    ? Math.round((readiness.completedRequiredSteps / readiness.requiredSteps) * 100)
    : readiness.ready
      ? 100
      : 0;
  const nextMilestone = readiness.checks.find((check) => check.status !== "passed")?.title;

  return {
    blocked: readiness.blockers,
    completed: readiness.completedRequiredSteps,
    nextMilestone,
    percentComplete: Math.max(0, Math.min(100, percentComplete)),
    requiredRemaining: Math.max(0, readiness.requiredSteps - readiness.completedRequiredSteps),
    total: readiness.requiredSteps
  };
}

function launchEvidenceBooleanMetadata(
  entry: ReturnType<typeof auditEntryFromRow> | undefined,
  key: string
): boolean {
  return entry?.metadata?.[key] === true;
}

function buildWorkerPolicyRemediationEvidence(
  violations: WorkerPolicyViolation[],
  workOrders: LaunchWorkOrder[]
): WorkerPolicyRemediationEvidence {
  const workOrderByViolation = new Map(
    workOrders
      .filter((workOrder) => workOrder.sourcePolicyViolationId)
      .map((workOrder) => [workOrder.sourcePolicyViolationId, workOrder])
  );
  const policyWorkOrders = workOrders.filter(
    (workOrder) => workOrder.category === "policy_remediation"
  );
  const openViolations = violations.filter((violation) => violation.status !== "resolved");
  const latestResolutionAt = violations
    .map((violation) => violation.resolvedAt)
    .filter((value): value is string => Boolean(value))
    .sort((left, right) => (timestampMs(right) ?? 0) - (timestampMs(left) ?? 0))[0];

  return {
    activeWorkOrders: policyWorkOrders.filter((workOrder) => workOrder.status !== "completed").length,
    completedWorkOrders: policyWorkOrders.filter((workOrder) => workOrder.status === "completed").length,
    criticalOpenViolations: openViolations.filter((violation) => violation.severity === "critical").length,
    items: violations.map((violation) => {
      const workOrder = workOrderByViolation.get(violation.id);

      return {
        action: violation.action,
        actorName: violation.actorName,
        createdAt: violation.createdAt,
        decisionId: violation.decisionId,
        entityId: violation.entityId,
        entityType: violation.entityType,
        reasons: violation.reasons,
        resolutionNote: violation.resolutionNote,
        resolvedAt: violation.resolvedAt,
        resolvedBy: violation.resolvedBy,
        severity: violation.severity,
        status: violation.status,
        violationId: violation.id,
        workOrderCompletedAt: workOrder?.completedAt,
        workOrderDueAt: workOrder?.dueAt,
        workOrderId: workOrder?.id,
        workOrderOwnerName: workOrder?.ownerName,
        workOrderPriority: workOrder?.priority,
        workOrderStatus: workOrder?.status,
        workOrderTitle: workOrder?.title
      };
    }),
    latestResolutionAt,
    openViolations: openViolations.length,
    resolvedViolations: violations.filter((violation) => violation.status === "resolved").length,
    unresolvedWithoutWorkOrder: openViolations.filter(
      (violation) => !workOrderByViolation.has(violation.id)
    ).length
  };
}

function buildWorkerLaunchApprovalGate(input: {
  auditIntegrity: AuditIntegrityReport;
  auditLog: ReturnType<typeof auditEntryFromRow>[];
  policyRemediationEvidence: WorkerPolicyRemediationEvidence;
  readiness: LaunchReadinessReport;
  riskRegister: WorkerRiskRegister;
  tenantProfile: LaunchEvidenceTenantProfile;
}): WorkerLaunchApprovalGate {
  const signOffAudit = input.auditLog.find((entry) => entry.action === "tenant.launch.signed_off");
  const activationAudit = input.auditLog.find((entry) => entry.action === "tenant.launch.activated");
  const criticalRisksAcknowledged = launchEvidenceBooleanMetadata(
    signOffAudit,
    "criticalRisksAcknowledged"
  );
  const warningsAcknowledged =
    launchEvidenceBooleanMetadata(signOffAudit, "warningsAcknowledged") ||
    launchEvidenceBooleanMetadata(activationAudit, "warningsAcknowledged");
  const remediationActions =
    input.policyRemediationEvidence.activeWorkOrders +
    input.policyRemediationEvidence.completedWorkOrders;
  const requirements: WorkerLaunchApprovalGateRequirement[] = [
    {
      evidence: activationAudit?.createdAt,
      id: "tenant_activation",
      label: "Tenant activation",
      message:
        input.tenantProfile.status === "active"
          ? "Tenant is active for school rollout."
          : "Tenant must be activated before owner launch sign-off.",
      ownerRole: "owner",
      status: input.tenantProfile.status === "active" ? "met" : "blocked"
    },
    {
      evidence: input.readiness.checks
        .filter((check) => check.blocking && check.status === "blocked")
        .map((check) => check.title)
        .slice(0, 3)
        .join("; ") || undefined,
      id: "launch_blockers_clear",
      label: "Launch blockers clear",
      message: input.readiness.blockers
        ? `Resolve ${input.readiness.blockers} blocking launch readiness gate(s).`
        : "No blocking launch readiness gates remain.",
      ownerRole: "school_admin",
      status: input.readiness.blockers ? "blocked" : "met"
    },
    {
      evidence: input.riskRegister.topRisks[0]?.evidence,
      id: "risk_remediation_plan",
      label: "Critical risk remediation",
      message:
        input.riskRegister.critical === 0
          ? "No critical enterprise risks are open."
          : remediationActions
            ? `${remediationActions} remediation action(s) are attached to open evidence.`
            : "Create remediation evidence before launch sign-off can proceed.",
      ownerRole: "owner",
      status:
        input.riskRegister.critical === 0 || remediationActions
          ? "met"
          : "blocked"
    },
    {
      evidence: signOffAudit?.createdAt,
      id: "critical_risk_owner_acknowledgement",
      label: "Critical risk owner approval",
      message:
        input.riskRegister.critical === 0
          ? "Owner critical-risk approval is not required."
          : criticalRisksAcknowledged
            ? "Owner acknowledged critical enterprise risks during sign-off."
            : "Owner must acknowledge critical enterprise risks and remediation evidence.",
      ownerRole: "owner",
      status:
        input.riskRegister.critical === 0 || criticalRisksAcknowledged
          ? "met"
          : remediationActions
            ? "required"
            : "blocked"
    },
    {
      evidence: [
        `${input.policyRemediationEvidence.activeWorkOrders} active work order(s)`,
        `${input.policyRemediationEvidence.completedWorkOrders} completed work order(s)`,
        input.policyRemediationEvidence.latestResolutionAt
          ? `latest resolution ${input.policyRemediationEvidence.latestResolutionAt}`
          : undefined
      ].filter((item): item is string => Boolean(item)).join("; "),
      id: "policy_remediation_evidence",
      label: "Policy remediation evidence",
      message: input.policyRemediationEvidence.openViolations
        ? `${input.policyRemediationEvidence.openViolations} open policy violation(s) require resolution before launch sign-off.`
        : "No open policy violations remain for launch sign-off.",
      ownerRole: "school_admin",
      status: input.policyRemediationEvidence.openViolations ? "blocked" : "met"
    },
    {
      evidence: input.auditIntegrity.latestHash,
      id: "audit_integrity_chain",
      label: "Audit integrity chain",
      message: input.auditIntegrity.valid
        ? `${input.auditIntegrity.sealedEntries}/${input.auditIntegrity.totalEntries} audit event(s) are sealed in the integrity chain.`
        : `Audit integrity failed: ${input.auditIntegrity.firstInvalidReason ?? "invalid chain"}.`,
      ownerRole: "owner",
      status: input.auditIntegrity.valid ? "met" : "blocked"
    },
    {
      evidence: input.readiness.checks
        .filter((check) => check.status === "warning")
        .map((check) => check.title)
        .slice(0, 3)
        .join("; ") || undefined,
      id: "warning_acknowledgement",
      label: "Warning gate acknowledgement",
      message:
        input.readiness.warnings === 0
          ? "No launch warning gates need acknowledgement."
          : warningsAcknowledged
            ? "Launch warning gates were acknowledged."
            : `Acknowledge ${input.readiness.warnings} launch warning gate(s).`,
      ownerRole: "owner",
      status: input.readiness.warnings === 0 || warningsAcknowledged ? "met" : "required"
    },
    {
      evidence: signOffAudit?.createdAt,
      id: "owner_signoff",
      label: "Owner launch sign-off",
      message: signOffAudit
        ? `Signed off by ${signOffAudit.actorName}.`
        : "Owner sign-off is required before rollout can move to adoption.",
      ownerRole: "owner",
      status: signOffAudit
        ? "met"
        : input.tenantProfile.status !== "active" ||
            input.readiness.blockers ||
            (input.riskRegister.critical > 0 && remediationActions === 0)
          ? "blocked"
          : "required"
    }
  ];
  const status = requirements.some((requirement) => requirement.status === "blocked")
    ? "blocked"
    : requirements.some((requirement) => requirement.status === "required")
      ? "approval_required"
      : "clear";

  return {
    criticalRisks: input.riskRegister.critical,
    launchBlockers: input.readiness.blockers,
    recommendedActions: uniqueNonEmptyStrings([
      ...requirements
        .filter((requirement) => requirement.status !== "met")
        .map((requirement) => requirement.message),
      ...input.riskRegister.topRisks.map((risk) => risk.recommendedAction),
      input.policyRemediationEvidence.unresolvedWithoutWorkOrder
        ? "Create remediation work orders for open policy violations without owners."
        : undefined
    ]).slice(0, 8),
    remediationActions,
    requiredApproverRoles: Array.from(
      new Set(requirements
        .filter((requirement) => requirement.status !== "met")
        .map((requirement) => requirement.ownerRole))
    ),
    requirements,
    status,
    warnings: input.readiness.warnings
  };
}

async function launchEvidenceReportExportSummary(
  rows: UsageOperationalRecordRow[],
  tenantExternalKey: string
): Promise<WorkerLaunchEvidencePacket["exportSummary"]> {
  const reportExports = rows.filter((row) => row.record_type === "report_export");
  const timestamps: string[] = [];

  for (const row of reportExports) {
    const payload = await verifiedOperationalPayload(row, {
      recordType: "report_export",
      tenantExternalKey
    });
    const status = enumValue(reportExportStatuses, payload.status ?? row.status, "report_export_status");

    timestamps.push(
      requiredIsoTimestamp(
        status === "completed"
          ? payload.completedAt ?? payload.createdAt ?? row.updated_at
          : payload.createdAt ?? row.updated_at,
        "report_export_timestamp"
      )
    );
  }

  return {
    latestExportAt: timestamps.sort((left, right) => (timestampMs(right) ?? 0) - (timestampMs(left) ?? 0))[0],
    reportExports: reportExports.length
  };
}

async function buildWorkerLaunchEvidencePacket(input: {
  aiSafetyEvaluations: AiSafetyEvaluation[];
  auditIntegrity: AuditIntegrityReport;
  auditLog: ReturnType<typeof auditEntryFromRow>[];
  generatedAt: string;
  launchWorkOrders: LaunchWorkOrder[];
  operationalRows: UsageOperationalRecordRow[];
  readiness: LaunchReadinessReport;
  riskRegister: WorkerRiskRegister;
  tenantExternalKey: string;
  tenantProfile: LaunchEvidenceTenantProfile;
}): Promise<WorkerLaunchEvidencePacket> {
  const signOffAudit = input.auditLog.find((entry) => entry.action === "tenant.launch.signed_off");
  const activationAudit = input.auditLog.find((entry) => entry.action === "tenant.launch.activated");
  const warningsAcknowledged =
    launchEvidenceBooleanMetadata(signOffAudit, "warningsAcknowledged") ||
    launchEvidenceBooleanMetadata(activationAudit, "warningsAcknowledged");
  const criticalRisksAcknowledged = launchEvidenceBooleanMetadata(
    signOffAudit,
    "criticalRisksAcknowledged"
  );
  const policyViolations = await Promise.all(
    input.operationalRows
      .filter((row) => row.record_type === "policy_violation")
      .map((row) => policyViolationFromRow(row, input.tenantExternalKey))
  );
  const policyRemediationEvidence = buildWorkerPolicyRemediationEvidence(
    policyViolations,
    input.launchWorkOrders
  );
  const approvalGate = buildWorkerLaunchApprovalGate({
    auditIntegrity: input.auditIntegrity,
    auditLog: input.auditLog,
    policyRemediationEvidence,
    readiness: input.readiness,
    riskRegister: input.riskRegister,
    tenantProfile: input.tenantProfile
  });
  const launchStatus: WorkerLaunchEvidenceStatus = signOffAudit
    ? "signed_off"
    : approvalGate.status === "blocked"
      ? "blocked"
      : input.readiness.warnings > 0 && !warningsAcknowledged
        ? "warning_ack_required"
        : "ready_for_signoff";
  const ownerSignOffStatus = signOffAudit
    ? "signed_off"
    : launchStatus === "ready_for_signoff"
      ? "ready"
      : "not_ready";
  const blockedWorkOrders = input.launchWorkOrders.filter(
    (workOrder) => workOrder.status === "blocked"
  );
  const activeWorkOrders = input.launchWorkOrders.filter(
    (workOrder) => workOrder.status !== "completed"
  );
  const overdueWorkOrders = activeWorkOrders.filter(
    (workOrder) => (timestampMs(workOrder.dueAt) ?? Number.POSITIVE_INFINITY) < (timestampMs(input.generatedAt) ?? Date.now())
  );

  return {
    activationStatus: input.tenantProfile.status,
    aiSafetySummary: {
      blocked: input.aiSafetyEvaluations.filter((evaluation) => evaluation.status === "blocked").length,
      highRisk: input.aiSafetyEvaluations.filter((evaluation) => evaluation.riskLevel === "high").length,
      needsReview: input.aiSafetyEvaluations.filter((evaluation) => evaluation.status === "needs_review").length,
      total: input.aiSafetyEvaluations.length
    },
    approvalGate,
    auditIntegrity: input.auditIntegrity,
    auditTrail: input.auditLog
      .filter((entry) =>
        [
          "tenant.launch.blocked",
          "tenant.launch.warning_acknowledgement_required",
          "tenant.launch.activated",
          "tenant.launch.signed_off",
          "implementation.step.updated",
          "launch.approval_work_orders.created",
          "policy.violation.work_orders.created",
          "launch.work_order.created",
          "launch.work_order.updated",
          "policy.violation.resolved"
        ].includes(entry.action)
      )
      .slice(0, 12),
    customerSuccessHandoff: {
      blockedMilestones: blockedWorkOrders.length,
      lifecycleStage: launchStatus === "signed_off" ? "adoption" : "implementation",
      openMilestones: activeWorkOrders.length,
      ownerName: input.launchWorkOrders.find((workOrder) => workOrder.ownerName)?.ownerName ?? "Customer Success",
      recommendedActions: uniqueNonEmptyStrings([
        ...input.riskRegister.topRisks.map((risk) => risk.recommendedAction),
        ...input.launchWorkOrders
          .filter((workOrder) => workOrder.status !== "completed")
          .map((workOrder) => workOrder.title)
      ]).slice(0, 6)
    },
    evidenceItems: [
      ...input.readiness.checks.map((check) => ({
        evidence: check.evidence,
        id: `readiness_${check.id}`,
        label: check.title,
        message: check.message,
        status: check.status
      })),
      {
        evidence: activationAudit?.createdAt,
        id: "activation_status",
        label: "Tenant activation",
        message:
          input.tenantProfile.status === "active"
            ? "Tenant is active for school rollout."
            : "Tenant is still in implementation mode.",
        status: input.tenantProfile.status === "active" ? "complete" as const : "open" as const
      },
      {
        evidence: signOffAudit?.createdAt,
        id: "owner_signoff",
        label: "Launch owner sign-off",
        message: signOffAudit
          ? `Signed off by ${signOffAudit.actorName}.`
          : "Launch owner sign-off is still pending.",
        status: signOffAudit ? "complete" as const : "open" as const
      },
      {
        evidence: `${policyRemediationEvidence.activeWorkOrders} active work order(s); ${policyRemediationEvidence.completedWorkOrders} completed; ${policyRemediationEvidence.resolvedViolations} resolved violation(s)`,
        id: "policy_remediation_evidence",
        label: "Policy remediation evidence",
        message: policyRemediationEvidence.openViolations
          ? `${policyRemediationEvidence.openViolations} open policy violation(s) require resolution before launch sign-off.`
          : "All recorded policy violations are resolved for launch sign-off.",
        status: policyRemediationEvidence.openViolations ? "open" as const : "complete" as const
      },
      {
        evidence: input.auditIntegrity.latestHash,
        id: "audit_integrity_chain",
        label: "Audit integrity chain",
        message: input.auditIntegrity.valid
          ? `${input.auditIntegrity.sealedEntries}/${input.auditIntegrity.totalEntries} audit event(s) are sealed.`
          : `Audit integrity failed: ${input.auditIntegrity.firstInvalidReason ?? "invalid chain"}.`,
        status: input.auditIntegrity.valid ? "complete" as const : "open" as const
      }
    ],
    exportSummary: await launchEvidenceReportExportSummary(
      input.operationalRows,
      input.tenantExternalKey
    ),
    generatedAt: input.generatedAt,
    implementationSummary: launchEvidenceImplementationSummary(input.readiness),
    launchReadiness: input.readiness,
    launchStatus,
    ownerSignOff: {
      criticalRisksAcknowledged,
      note: nonEmptyString(signOffAudit?.metadata?.note),
      required: true,
      signedOffAt: signOffAudit?.createdAt,
      signedOffById: signOffAudit?.actorId,
      signedOffByName: signOffAudit?.actorName,
      status: ownerSignOffStatus,
      warningsAcknowledged
    },
    policyRemediationEvidence,
    recommendedActions: uniqueNonEmptyStrings([
      ...(!input.readiness.ready
        ? input.readiness.checks
            .filter((check) => check.status === "blocked")
            .map((check) => check.message)
        : []),
      input.tenantProfile.status !== "active"
        ? "Activate the tenant after launch gates are clear."
        : undefined,
      input.readiness.warnings > 0 && !warningsAcknowledged
        ? "Acknowledge launch warning gates before owner sign-off."
        : undefined,
      policyRemediationEvidence.openViolations
        ? "Resolve open policy remediation evidence before owner launch sign-off."
        : undefined,
      !input.auditIntegrity.valid
        ? "Resolve audit integrity failure before owner launch sign-off."
        : undefined,
      ...approvalGate.recommendedActions,
      ...overdueWorkOrders.map((workOrder) => `Update overdue launch work order: ${workOrder.title}.`)
    ]).slice(0, 8),
    reviewQueueSummary: {
      open: activeWorkOrders.length,
      overdue: overdueWorkOrders.length,
      urgent: activeWorkOrders.filter((workOrder) => workOrder.priority === "urgent").length
    },
    tenantId: input.tenantExternalKey,
    tenantName: input.tenantProfile.name
  };
}

function districtLaunchUnitFromRow(row: QueryResultRow): WorkerDistrictLaunchUnit {
  const id = nonEmptyString(row.external_key);
  const name = nonEmptyString(row.name);
  const type = nonEmptyString(row.type);
  const status = nonEmptyString(row.status);
  const settings = isRecord(row.settings) ? row.settings : {};

  if (
    !id ||
    !name ||
    !type ||
    !organizationUnitTypes.has(type as OrganizationUnitType) ||
    !status ||
    !workerDistrictLaunchUnitStatuses.has(status as WorkerDistrictLaunchUnitStatus)
  ) {
    throw new Error("invalid_district_launch_unit_row");
  }

  return {
    id,
    name,
    parentId: nonEmptyString(row.parent_external_key),
    status: status as WorkerDistrictLaunchUnitStatus,
    studentLimit: nonNegativeInteger(settings.studentLimit, 0),
    teacherSeatLimit: nonNegativeInteger(settings.teacherSeatLimit, 0),
    type: type as OrganizationUnitType
  };
}

function districtLaunchClassroomFromRow(row: QueryResultRow): {
  id: string;
  organizationUnitId?: string;
  status: "active" | "archived";
} {
  const id = nonEmptyString(row.external_key);
  const status = nonEmptyString(row.status);

  if (!id || (status !== "active" && status !== "archived")) {
    throw new Error("invalid_district_launch_classroom_row");
  }

  return {
    id,
    organizationUnitId: nonEmptyString(row.organization_unit_external_key),
    status
  };
}

function districtLaunchAssignmentFromRow(
  row: QueryResultRow,
  classroomOrganizationUnitById: Map<string, string | undefined>
): {
  deliveryStatus: AssignmentDeliveryStatus;
  organizationUnitId?: string;
  status: AssignmentStatus;
  studentCompletionRate: number;
  studentVisible: boolean;
} {
  const assignmentRow = row as ProgressAssignmentRow;
  const settings = isRecord(assignmentRow.settings) ? assignmentRow.settings : {};
  const legacyAssignment = isRecord(settings.legacyAssignment) ? settings.legacyAssignment : {};
  const classroomId = nonEmptyString(assignmentRow.classroom_external_key) ??
    nonEmptyString(settings.classroomId) ??
    nonEmptyString(legacyAssignment.classroomId);
  const organizationUnitId = nonEmptyString(assignmentRow.organization_unit_external_key) ??
    (classroomId ? classroomOrganizationUnitById.get(classroomId) : undefined);

  return {
    deliveryStatus: requiredSetValue(
      assignmentRow.delivery_status,
      assignmentDeliveryStatuses,
      "invalid_district_launch_assignment_delivery_status"
    ),
    organizationUnitId,
    status: requiredSetValue(
      assignmentRow.status,
      assignmentStatuses,
      "invalid_district_launch_assignment_status"
    ),
    studentCompletionRate: progressRateValue(
      settings.studentCompletionRate ?? legacyAssignment.studentCompletionRate,
      "district_launch_assignment_completion_rate"
    ),
    studentVisible: booleanValue(settings.studentVisible ?? legacyAssignment.studentVisible, false)
  };
}

function districtLaunchScopeIds(
  units: WorkerDistrictLaunchUnit[],
  unit: WorkerDistrictLaunchUnit
): Set<string> {
  if (unit.type !== "district") {
    return new Set([unit.id]);
  }

  return new Set([
    unit.id,
    ...units.filter((candidate) => candidate.parentId === unit.id).map((candidate) => candidate.id)
  ]);
}

function averageDistrictLaunchCompletion(
  assignments: ReturnType<typeof districtLaunchAssignmentFromRow>[]
): number {
  const visible = assignments.filter((assignment) => assignment.studentVisible);

  if (!visible.length) {
    return 0;
  }

  const total = visible.reduce((sum, assignment) => sum + assignment.studentCompletionRate, 0);

  return roundProgressRate(total / visible.length);
}

function buildWorkerDistrictLaunchConsole(input: {
  aiSafetyEvaluations: AiSafetyEvaluation[];
  assignments: ReturnType<typeof districtLaunchAssignmentFromRow>[];
  classrooms: ReturnType<typeof districtLaunchClassroomFromRow>[];
  generatedAt: string;
  planUsage: WorkerPlanUsageSnapshot;
  readiness: LaunchReadinessReport;
  reviewTasks: ReviewTask[];
  tenantExternalKey: string;
  tenantProfile: LaunchEvidenceTenantProfile;
  units: WorkerDistrictLaunchUnit[];
}): WorkerDistrictLaunchConsole {
  const planUsageByUnit = new Map(
    input.planUsage.organizationUsage.map((usage) => [usage.organizationUnitId, usage])
  );
  const activeReviewTasks = input.reviewTasks.filter(
    (task) => task.status !== "completed" && task.status !== "blocked"
  );
  const aiNeedsReview = input.aiSafetyEvaluations.filter(
    (evaluation) => evaluation.status === "needs_review"
  ).length;
  const aiBlocked = input.aiSafetyEvaluations.filter(
    (evaluation) => evaluation.status === "blocked" || evaluation.riskLevel === "high"
  ).length;
  const unitSummaries = input.units
    .filter((unit) => unit.status !== "archived")
    .map((unit) => {
      const scopeIds = districtLaunchScopeIds(input.units, unit);
      const usageRows = [...scopeIds].map((scopeId) => planUsageByUnit.get(scopeId));
      const teacherSeatsUsed = usageRows.reduce(
        (sum, usage) => sum + (usage?.teacherSeatsUsed ?? 0),
        0
      );
      const teacherSeatLimit = usageRows.reduce(
        (sum, usage) => sum + (usage?.teacherSeatLimit ?? 0),
        0
      ) || unit.teacherSeatLimit;
      const studentsUsed = usageRows.reduce(
        (sum, usage) => sum + (usage?.studentsUsed ?? 0),
        0
      );
      const studentLimit = usageRows.reduce(
        (sum, usage) => sum + (usage?.studentLimit ?? 0),
        0
      ) || unit.studentLimit;
      const classrooms = input.classrooms.filter(
        (classroom) => classroom.organizationUnitId && scopeIds.has(classroom.organizationUnitId)
      );
      const activeClassrooms = classrooms.filter((classroom) => classroom.status === "active");
      const assignments = input.assignments.filter(
        (assignment) => assignment.organizationUnitId && scopeIds.has(assignment.organizationUnitId)
      );
      const activeAssignments = assignments.filter((assignment) => assignment.status !== "closed");
      const deliveredAssignments = assignments.filter(
        (assignment) => assignment.deliveryStatus === "delivered" || assignment.studentVisible
      );
      const unitReviewTasks = activeReviewTasks.filter(
        (task) => task.organizationUnitId && scopeIds.has(task.organizationUnitId)
      );
      const overdueReviewTasks = unitReviewTasks.filter((task) => task.status === "overdue");
      const teacherCapacityRate = teacherSeatLimit ? teacherSeatsUsed / teacherSeatLimit : 0;
      const studentCapacityRate = studentLimit ? studentsUsed / studentLimit : 0;
      const unitAiNeedsReview = unit.type === "district" ? aiNeedsReview + aiBlocked : 0;
      const blockers = uniqueNonEmptyStrings([
        unit.status !== "active" ? "Organization unit is not active." : undefined,
        !teacherSeatsUsed ? "No active teacher seats are assigned." : undefined,
        !studentsUsed ? "No student accounts are assigned." : undefined,
        !activeClassrooms.length ? "No classrooms are configured." : undefined,
        teacherSeatLimit && teacherSeatsUsed > teacherSeatLimit
          ? "Teacher seat usage exceeds the organization limit."
          : undefined,
        studentLimit && studentsUsed > studentLimit
          ? "Student usage exceeds the organization limit."
          : undefined,
        overdueReviewTasks.length
          ? `${overdueReviewTasks.length} review task(s) are overdue.`
          : undefined,
        unit.type === "district" && input.readiness.blockers
          ? `${input.readiness.blockers} tenant launch blocker(s) remain.`
          : undefined
      ]);
      const warnings = uniqueNonEmptyStrings([
        teacherCapacityRate >= 0.85 && teacherSeatsUsed <= teacherSeatLimit
          ? "Teacher seat capacity is above 85%."
          : undefined,
        studentCapacityRate >= 0.85 && studentsUsed <= studentLimit
          ? "Student capacity is above 85%."
          : undefined,
        !activeAssignments.length ? "No active assignments are staged for rollout." : undefined,
        !deliveredAssignments.length
          ? "No assignments have been delivered to students."
          : undefined,
        unitReviewTasks.length && !overdueReviewTasks.length
          ? `${unitReviewTasks.length} review task(s) are still open.`
          : undefined,
        unitAiNeedsReview ? `${unitAiNeedsReview} AI safety item(s) need attention.` : undefined,
        unit.type === "district" && input.readiness.warnings
          ? `${input.readiness.warnings} tenant launch warning(s) need acknowledgement.`
          : undefined
      ]);
      const launchStatus: WorkerDistrictLaunchConsole["unitSummaries"][number]["launchStatus"] =
        blockers.length
        ? "blocked"
        : warnings.length
          ? "needs_attention"
          : input.tenantProfile.status === "active" &&
              unit.status === "active" &&
              deliveredAssignments.length
            ? "launched"
            : "ready";

      return {
        activeAssignments: activeAssignments.length,
        aiSafetyNeedsReview: unitAiNeedsReview,
        averageCompletionRate: averageDistrictLaunchCompletion(deliveredAssignments),
        blockers: blockers.slice(0, 6),
        classrooms: activeClassrooms.length,
        deliveredAssignments: deliveredAssignments.length,
        launchStatus,
        openReviewTasks: unitReviewTasks.length,
        organizationStatus: unit.status,
        organizationUnitId: unit.id,
        organizationUnitName: unit.name,
        overdueReviewTasks: overdueReviewTasks.length,
        recommendedActions: uniqueNonEmptyStrings([
          ...blockers,
          ...warnings,
          !activeAssignments.length
            ? "Stage at least one classroom assignment for launch."
            : undefined,
          !deliveredAssignments.length
            ? "Deliver a pilot assignment before marking launch complete."
            : undefined
        ]).slice(0, 6),
        studentLimit,
        studentsUsed,
        teacherSeatLimit,
        teacherSeatsUsed,
        type: unit.type,
        warnings: warnings.slice(0, 6)
      };
    });
  const blockedUnits = unitSummaries.filter((unit) => unit.launchStatus === "blocked").length;
  const needsAttentionUnits = unitSummaries.filter(
    (unit) => unit.launchStatus === "needs_attention"
  ).length;
  const readyUnits = unitSummaries.filter((unit) => unit.launchStatus === "ready").length;
  const launchedUnits = unitSummaries.filter((unit) => unit.launchStatus === "launched").length;
  const schoolUnits = unitSummaries.filter((unit) => unit.type === "school").length;
  const capacityWarnings = unitSummaries.filter(
    (unit) =>
      unit.teacherSeatsUsed > unit.teacherSeatLimit ||
      unit.studentsUsed > unit.studentLimit ||
      unit.warnings.some((warning) => warning.includes("capacity"))
  ).length;
  const overallStatus = blockedUnits
    ? "blocked"
    : needsAttentionUnits
      ? "needs_attention"
      : launchedUnits >= Math.max(1, schoolUnits)
        ? "launched"
        : "ready";
  const topRisks = uniqueNonEmptyStrings(
    unitSummaries.flatMap((unit) => [
      ...unit.blockers.map((risk) => `${unit.organizationUnitName}: ${risk}`),
      ...unit.warnings.map((risk) => `${unit.organizationUnitName}: ${risk}`)
    ])
  ).slice(0, 8);

  return {
    activeSchools: input.units.filter(
      (unit) => unit.type === "school" && unit.status === "active"
    ).length,
    aiSafetyBlocked: aiBlocked,
    aiSafetyNeedsReview: aiNeedsReview,
    blockedUnits,
    capacityWarnings,
    generatedAt: input.generatedAt,
    launchBlockers: input.readiness.blockers,
    launchedUnits,
    needsAttentionUnits,
    openReviewTasks: activeReviewTasks.length,
    overdueReviewTasks: activeReviewTasks.filter((task) => task.status === "overdue").length,
    overallStatus,
    readyUnits,
    recommendedActions: uniqueNonEmptyStrings([
      ...topRisks,
      ...unitSummaries.flatMap((unit) => unit.recommendedActions)
    ]).slice(0, 10),
    schoolUnits,
    tenantId: input.tenantExternalKey,
    tenantName: input.tenantProfile.name,
    topRisks,
    totalUnits: unitSummaries.length,
    unitSummaries
  };
}

async function analyticsFromRow(row: AnalyticsRow): Promise<UsageAnalytics> {
  await assertOperationalRecordPayloadDigest(row);

  const payload = isRecord(row.payload) ? row.payload : undefined;
  const resourcesGeneratedThisMonth = requiredNonNegativeIntegerMetric(
    payload?.resourcesGeneratedThisMonth
  );
  const pdfExportsThisMonth = requiredNonNegativeIntegerMetric(payload?.pdfExportsThisMonth);
  const activeTeachers = requiredNonNegativeIntegerMetric(payload?.activeTeachers);
  const activeStudents = requiredNonNegativeIntegerMetric(payload?.activeStudents);
  const approvalQueueCount = requiredNonNegativeIntegerMetric(payload?.approvalQueueCount);
  const averageGenerationSeconds = requiredNonNegativeNumber(
    payload?.averageGenerationSeconds
  );
  const byResourceTypeRows = Array.isArray(payload?.byResourceType)
    ? payload.byResourceType.map((item) => {
        if (!isRecord(item)) {
          return undefined;
        }

        const resourceType = nonEmptyString(item.resourceType);
        const count = requiredNonNegativeIntegerMetric(item.count);

        return resourceType && count !== undefined
          ? {
              count,
              resourceType
            }
          : undefined;
      })
    : undefined;
  const byResourceType = byResourceTypeRows?.filter(
    (item): item is AnalyticsResourceMixItem => item !== undefined
  );

  if (
    row.record_type !== "analytics_snapshot" ||
    !payload ||
    resourcesGeneratedThisMonth === undefined ||
    pdfExportsThisMonth === undefined ||
    activeTeachers === undefined ||
    activeStudents === undefined ||
    approvalQueueCount === undefined ||
    averageGenerationSeconds === undefined ||
    !byResourceTypeRows ||
    !byResourceType ||
    byResourceType.length !== byResourceTypeRows.length
  ) {
    throw new Error("invalid_analytics_payload");
  }

  return {
    activeStudents,
    activeTeachers,
    approvalQueueCount,
    averageGenerationSeconds,
    byResourceType,
    pdfExportsThisMonth,
    resourcesGeneratedThisMonth
  };
}

function usageReportDateQueryParam(
  params: URLSearchParams,
  key: "periodEnd" | "periodStart"
): string | undefined {
  if (params.getAll(key).length > 1) {
    throw new WorkerAuthorizationError(400, "invalid_query_parameter");
  }

  const value = params.get(key);

  if (value === null) {
    return undefined;
  }

  const timestamp = isoTimestamp(value);

  if (!timestamp) {
    throw new WorkerAuthorizationError(400, "invalid_query_parameter");
  }

  return timestamp;
}

function usageReportPeriodFromRequest(request: Request): {
  periodEnd: string;
  periodStart: string;
} {
  const params = new URL(request.url).searchParams;
  const periodEnd = usageReportDateQueryParam(params, "periodEnd") ?? new Date().toISOString();
  const periodStart =
    usageReportDateQueryParam(params, "periodStart") ??
    new Date(Date.parse(periodEnd) - 30 * 24 * 60 * 60 * 1000).toISOString();

  if (Date.parse(periodStart) > Date.parse(periodEnd)) {
    throw new WorkerAuthorizationError(400, "invalid_query_parameter");
  }

  return {
    periodEnd,
    periodStart
  };
}

function usageOperationalRecordRowFromQueryRow(
  row: QueryResultRow,
  fallbackRecordType: string
): UsageOperationalRecordRow {
  return {
    external_key: nonEmptyString(row.external_key) ?? `unknown_${fallbackRecordType}`,
    payload: row.payload,
    payload_integrity_version: nonEmptyString(row.payload_integrity_version) ?? null,
    payload_sha256: nonEmptyString(row.payload_sha256) ?? null,
    record_type: nonEmptyString(row.record_type) ?? fallbackRecordType,
    severity: nonEmptyString(row.severity) ?? null,
    status: nonEmptyString(row.status) ?? null,
    title: nonEmptyString(row.title) ?? null,
    updated_at: row.updated_at instanceof Date || typeof row.updated_at === "string"
      ? row.updated_at
      : null
  };
}

function generatedResourceHistoryLimitFromRequest(request: Request): number {
  const params = new URL(request.url).searchParams;

  return boundedIntegerQueryParam(params, "limit", 1, 100) ?? 50;
}

function resourceRecordArray(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function requiredGeneratedResourceText(value: unknown, context: string): string {
  const text = nonEmptyString(value);

  if (!text) {
    throw new Error(`invalid_generated_resource_${context}`);
  }

  return text;
}

function generatedResourceGovernance(
  rowGovernance: unknown,
  contentGovernance: unknown
): Record<string, unknown> | undefined {
  if (isRecord(rowGovernance) && Object.keys(rowGovernance).length > 0) {
    return rowGovernance;
  }

  return isRecord(contentGovernance) && Object.keys(contentGovernance).length > 0
    ? contentGovernance
    : undefined;
}

function generatedResourceInput(input: {
  contentInput: unknown;
  gradeLevel: string;
  rawInput: unknown;
  resourceType: string;
  subject: string;
  title: string;
}): Record<string, unknown> {
  const rawInput = {
    ...(isRecord(input.rawInput) ? input.rawInput : {}),
    ...(isRecord(input.contentInput) ? input.contentInput : {})
  };

  return {
    ...rawInput,
    gradeLevel: input.gradeLevel,
    resourceType: input.resourceType,
    subject: input.subject,
    topic: nonEmptyString(rawInput.topic) ?? input.title
  };
}

function generatedResourceFromRow(
  row: QueryResultRow,
  tenantExternalKey: string
): GeneratedResource {
  const resourceRow = row as GeneratedResourceRow;
  const content = isRecord(resourceRow.content) ? resourceRow.content : {};
  const tenantFromRow = requiredGeneratedResourceText(
    resourceRow.tenant_external_key,
    "tenant"
  );

  if (tenantFromRow !== tenantExternalKey) {
    throw new Error("generated_resource_cross_tenant_row");
  }

  const title = requiredGeneratedResourceText(resourceRow.title, "title");
  const gradeLevel = requiredGeneratedResourceText(resourceRow.grade_level, "grade_level");
  const resourceType = requiredGeneratedResourceText(
    resourceRow.resource_type,
    "resource_type"
  );
  const subject = requiredGeneratedResourceText(resourceRow.subject, "subject");
  const createdAt = requiredIsoTimestamp(resourceRow.created_at, "generated resource created_at");
  const id = requiredGeneratedResourceText(
    resourceRow.external_key ?? resourceRow.id,
    "id"
  );
  const governance = generatedResourceGovernance(
    resourceRow.governance,
    content.governance
  );

  return {
    id,
    title,
    ...(nonEmptyString(content.subtitle) ? { subtitle: nonEmptyString(content.subtitle) } : {}),
    gradeLevel,
    subject,
    resourceType,
    ...(nonEmptyString(content.teacherNote) ? { teacherNote: nonEmptyString(content.teacherNote) } : {}),
    ...(nonEmptyString(content.studentInstructions)
      ? { studentInstructions: nonEmptyString(content.studentInstructions) }
      : {}),
    sections: resourceRecordArray(content.sections),
    ...(resourceRecordArray(content.questions).length
      ? { questions: resourceRecordArray(content.questions) }
      : {}),
    ...(resourceRecordArray(content.vocabulary).length
      ? { vocabulary: resourceRecordArray(content.vocabulary) }
      : {}),
    ...(resourceRecordArray(content.answerKey).length
      ? { answerKey: resourceRecordArray(content.answerKey) }
      : {}),
    ...(governance ? { governance } : {}),
    createdAt,
    input: generatedResourceInput({
      contentInput: content.input,
      gradeLevel,
      rawInput: resourceRow.input,
      resourceType,
      subject,
      title
    })
  };
}

function optionalSetValue<T extends string>(
  value: unknown,
  allowed: Set<T>,
  errorCode: string
): T | undefined {
  const candidate = nonEmptyString(value);

  if (!candidate) {
    return undefined;
  }

  if (!allowed.has(candidate as T)) {
    throw new Error(errorCode);
  }

  return candidate as T;
}

function positiveIntegerValue(value: unknown, context: string): number {
  const parsed = typeof value === "number"
    ? value
    : typeof value === "string" && value.trim()
      ? Number(value)
      : Number.NaN;

  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new Error(`invalid_${context}`);
  }

  return parsed;
}

function storedGeneratedResource(value: unknown): GeneratedResource | undefined {
  if (!isRecord(value)) {
    return undefined;
  }

  const governance = isRecord(value.governance) ? value.governance : undefined;
  const input = isRecord(value.input) ? value.input : {};

  return {
    id: requiredGeneratedResourceText(value.id, "template_resource_id"),
    title: requiredGeneratedResourceText(value.title, "template_resource_title"),
    ...(nonEmptyString(value.subtitle) ? { subtitle: nonEmptyString(value.subtitle) } : {}),
    gradeLevel: requiredGeneratedResourceText(value.gradeLevel, "template_resource_grade_level"),
    subject: requiredGeneratedResourceText(value.subject, "template_resource_subject"),
    resourceType: requiredGeneratedResourceText(value.resourceType, "template_resource_type"),
    ...(nonEmptyString(value.teacherNote)
      ? { teacherNote: nonEmptyString(value.teacherNote) }
      : {}),
    ...(nonEmptyString(value.studentInstructions)
      ? { studentInstructions: nonEmptyString(value.studentInstructions) }
      : {}),
    sections: resourceRecordArray(value.sections),
    ...(resourceRecordArray(value.questions).length
      ? { questions: resourceRecordArray(value.questions) }
      : {}),
    ...(resourceRecordArray(value.vocabulary).length
      ? { vocabulary: resourceRecordArray(value.vocabulary) }
      : {}),
    ...(resourceRecordArray(value.answerKey).length
      ? { answerKey: resourceRecordArray(value.answerKey) }
      : {}),
    ...(governance ? { governance } : {}),
    createdAt: requiredIsoTimestamp(value.createdAt, "template resource created_at"),
    input
  };
}

function templateVersionSnapshotFromRecord(
  value: unknown,
  fallback: {
    templateId: string;
    tenantExternalKey: string;
  }
): WorkerTemplateVersionSnapshot | undefined {
  if (!isRecord(value)) {
    return undefined;
  }

  return {
    id: requiredGeneratedResourceText(value.id, "template_version_id"),
    tenantId: nonEmptyString(value.tenantId) ?? fallback.tenantExternalKey,
    templateId: nonEmptyString(value.templateId) ?? fallback.templateId,
    version: positiveIntegerValue(value.version, "template_version_number"),
    title: requiredGeneratedResourceText(value.title, "template_version_title"),
    resourceType: requiredGeneratedResourceText(value.resourceType, "template_version_resource_type"),
    subject: requiredGeneratedResourceText(value.subject, "template_version_subject"),
    gradeBand: requiredGeneratedResourceText(value.gradeBand, "template_version_grade_band"),
    visibility: requiredSetValue(
      value.visibility,
      templateVisibilities,
      "invalid_template_version_visibility"
    ),
    lifecycleStatus: requiredSetValue(
      value.lifecycleStatus,
      templateLifecycleStatuses,
      "invalid_template_version_lifecycle_status"
    ),
    governanceStatus: requiredSetValue(
      value.governanceStatus,
      templateGovernanceStatuses,
      "invalid_template_version_governance_status"
    ),
    approved: booleanValue(value.approved, false),
    sourceApprovalId: nonEmptyString(value.sourceApprovalId),
    sourceApprovalStatus: nonEmptyString(value.sourceApprovalStatus),
    approvalId: nonEmptyString(value.approvalId),
    approvalStatus: nonEmptyString(value.approvalStatus),
    sourceResourceId: nonEmptyString(value.sourceResourceId),
    sourceResourceTitle: nonEmptyString(value.sourceResourceTitle),
    organizationUnitId: nonEmptyString(value.organizationUnitId),
    organizationUnitName: nonEmptyString(value.organizationUnitName),
    tags: stringArray(value.tags),
    governanceNote: nonEmptyString(value.governanceNote),
    reviewDueAt: isoTimestamp(value.reviewDueAt),
    provenanceSummary: nonEmptyString(value.provenanceSummary),
    resource: storedGeneratedResource(value.resource),
    standardIds: stringArray(value.standardIds),
    rubric: isRecord(value.rubric) ? value.rubric : undefined,
    changeSummary: requiredGeneratedResourceText(value.changeSummary, "template_version_change_summary"),
    createdAt: requiredIsoTimestamp(value.createdAt, "template_version_created_at"),
    createdById: nonEmptyString(value.createdById),
    createdByName: nonEmptyString(value.createdByName),
    rollbackOfVersionId: nonEmptyString(value.rollbackOfVersionId)
  };
}

function currentTemplateVersionSnapshot(
  template: WorkerTemplateLibraryItem,
  now: string
): WorkerTemplateVersionSnapshot {
  const standardIds = Array.from(new Set([
    ...(template.standardIds ?? []),
    ...stringArray(template.rubric?.standardIds)
  ]));

  return {
    id: template.currentVersionId ?? `${template.id}_v${template.version}`,
    tenantId: template.tenantId,
    templateId: template.id,
    version: template.version,
    title: template.title,
    resourceType: template.resourceType,
    subject: template.subject,
    gradeBand: template.gradeBand,
    visibility: template.visibility,
    lifecycleStatus: template.lifecycleStatus,
    governanceStatus: template.governanceStatus,
    approved: template.approved,
    sourceApprovalId: template.sourceApprovalId,
    sourceApprovalStatus: template.sourceApprovalStatus,
    approvalId: template.currentVersionApprovalId,
    approvalStatus: template.currentVersionApprovalStatus,
    sourceResourceId: template.sourceResourceId,
    sourceResourceTitle: template.sourceResourceTitle,
    organizationUnitId: template.organizationUnitId,
    organizationUnitName: template.organizationUnitName,
    tags: template.tags,
    governanceNote: template.governanceNote,
    reviewDueAt: template.reviewDueAt,
    provenanceSummary: template.provenanceSummary,
    resource: template.resource,
    standardIds,
    rubric: template.rubric,
    changeSummary: template.changeSummary ?? `Current version ${template.version}.`,
    createdAt: template.versionCreatedAt ?? template.createdAt ?? now,
    createdById: template.versionCreatedById ?? template.createdById,
    createdByName: template.versionCreatedByName ?? template.createdByName,
    rollbackOfVersionId: template.rollbackOfVersionId
  };
}

function templateLineageTemplateFromRow(
  row: QueryResultRow,
  tenantExternalKey: string
): WorkerTemplateLibraryItem & { organizationUnitParentId?: string } {
  const templateRow = row as TemplateLineageTemplateRow;
  const storedTemplate = isRecord(templateRow.template) ? templateRow.template : {};
  const governance = isRecord(templateRow.governance) ? templateRow.governance : {};
  const resource = storedGeneratedResource(storedTemplate.resource);
  const id = requiredGeneratedResourceText(
    templateRow.external_key ?? templateRow.id,
    "template_lineage_template_id"
  );
  const resourceType = nonEmptyString(storedTemplate.resourceType) ?? resource?.resourceType;
  const subject = nonEmptyString(storedTemplate.subject) ?? resource?.subject;
  const gradeBand = nonEmptyString(storedTemplate.gradeBand) ?? resource?.gradeLevel;
  const visibility = requiredSetValue(
    templateRow.visibility,
    templateVisibilities,
    "invalid_template_lineage_visibility"
  );
  const lifecycleStatus = requiredSetValue(
    templateRow.lifecycle_status,
    templateLifecycleStatuses,
    "invalid_template_lineage_lifecycle_status"
  );
  const governanceStatus = requiredSetValue(
    governance.governanceStatus ?? storedTemplate.governanceStatus,
    templateGovernanceStatuses,
    "invalid_template_lineage_governance_status"
  );
  const versionHistory = Array.isArray(storedTemplate.versionHistory)
    ? storedTemplate.versionHistory
        .map((version) =>
          templateVersionSnapshotFromRecord(version, {
            templateId: id,
            tenantExternalKey
          })
        )
        .filter((version): version is WorkerTemplateVersionSnapshot => Boolean(version))
    : undefined;

  if (!resourceType || !subject || !gradeBand) {
    throw new Error("invalid_template_lineage_learning_authority");
  }

  return {
    id,
    tenantId: tenantExternalKey,
    title: requiredGeneratedResourceText(templateRow.name, "template_lineage_title"),
    version: positiveIntegerValue(templateRow.current_version, "template_lineage_version"),
    currentVersionId: nonEmptyString(storedTemplate.currentVersionId),
    resourceType,
    subject,
    gradeBand,
    visibility,
    lifecycleStatus,
    governanceStatus,
    approved: lifecycleStatus === "published",
    approvedVersion: positiveIntegerFromOptional(storedTemplate.approvedVersion),
    approvedVersionId: nonEmptyString(storedTemplate.approvedVersionId),
    sourceApprovalId: nonEmptyString(governance.sourceApprovalId ?? storedTemplate.sourceApprovalId),
    sourceApprovalStatus: nonEmptyString(storedTemplate.sourceApprovalStatus),
    currentVersionApprovalId: nonEmptyString(storedTemplate.currentVersionApprovalId),
    currentVersionApprovalStatus: nonEmptyString(storedTemplate.currentVersionApprovalStatus),
    sourceResourceId: nonEmptyString(storedTemplate.sourceResourceId),
    sourceResourceTitle: nonEmptyString(storedTemplate.sourceResourceTitle),
    usageCount: nonNegativeInteger(storedTemplate.usageCount, 0),
    lastUsedAt: isoTimestamp(storedTemplate.lastUsedAt),
    lastUsedByName: nonEmptyString(storedTemplate.lastUsedByName),
    lastAssignedAt: isoTimestamp(storedTemplate.lastAssignedAt),
    lastAssignedClassroomId: nonEmptyString(storedTemplate.lastAssignedClassroomId),
    lastAssignedByName: nonEmptyString(storedTemplate.lastAssignedByName),
    tags: stringArray(governance.tags).length
      ? stringArray(governance.tags)
      : stringArray(storedTemplate.tags),
    governanceNote: nonEmptyString(storedTemplate.governanceNote),
    reviewDueAt: isoTimestamp(storedTemplate.reviewDueAt),
    provenanceSummary: nonEmptyString(storedTemplate.provenanceSummary),
    resource,
    standardIds: stringArray(storedTemplate.standardIds),
    rubric: isRecord(storedTemplate.rubric) ? storedTemplate.rubric : undefined,
    versionHistory,
    changeSummary: nonEmptyString(storedTemplate.changeSummary),
    versionCreatedAt: isoTimestamp(storedTemplate.versionCreatedAt),
    versionCreatedById: nonEmptyString(storedTemplate.versionCreatedById),
    versionCreatedByName: nonEmptyString(storedTemplate.versionCreatedByName),
    rollbackOfVersionId: nonEmptyString(storedTemplate.rollbackOfVersionId),
    createdAt: requiredIsoTimestamp(templateRow.created_at, "template_lineage_created_at"),
    createdById: requiredGeneratedResourceText(
      templateRow.owner_external_key,
      "template_lineage_owner"
    ),
    createdByName: requiredGeneratedResourceText(
      templateRow.owner_name,
      "template_lineage_owner_name"
    ),
    organizationUnitId: nonEmptyString(storedTemplate.organizationUnitId),
    organizationUnitName:
      nonEmptyString(storedTemplate.organizationUnitName) ??
      nonEmptyString(row.organization_unit_name),
    organizationUnitParentId: nonEmptyString(templateRow.organization_unit_parent_external_key)
  };
}

function workerTemplateVisibleToAuthority(input: {
  authority: WorkerSessionAuthority;
  template: WorkerTemplateLibraryItem & { organizationUnitParentId?: string };
}): boolean {
  if (input.authority.roles.some((role) => tenantWideTemplateRoles.has(role as EnterpriseRole))) {
    return true;
  }

  if (
    input.template.visibility === "private" &&
    (
      input.template.createdById === input.authority.userExternalKey ||
      input.template.createdByName === input.authority.userName
    )
  ) {
    return true;
  }

  if (input.template.visibility === "private") {
    return false;
  }

  if (input.template.visibility === "district") {
    return true;
  }

  if (!input.template.organizationUnitId) {
    return true;
  }

  if (input.authority.organizationUnitId === input.template.organizationUnitId) {
    return true;
  }

  return Boolean(
    input.template.organizationUnitParentId &&
    input.template.organizationUnitParentId === input.authority.organizationUnitId
  );
}

function workerHasTenantWideTemplateRole(authority: WorkerSessionAuthority): boolean {
  return authority.roles.some((role) => tenantWideTemplateRoles.has(role as EnterpriseRole));
}

function templateAssignmentResourceType(resource: GeneratedResource): string {
  const resourceType = String(resource.input?.resourceType ?? resource.resourceType).toLowerCase();

  if (!approvalSubmissionResourceTypes.has(resourceType)) {
    throw templateAssignmentPayloadError(409, "template_assignment_resource_type_invalid");
  }

  return resourceType;
}

function templateAssignmentSubject(resource: GeneratedResource): string {
  const subject = String(resource.input?.subject ?? resource.subject).toLowerCase();

  if (!approvalSubmissionSubjects.has(subject)) {
    throw templateAssignmentPayloadError(409, "template_assignment_subject_invalid");
  }

  return subject;
}

function templateAssignmentResourceStatus(resource: GeneratedResource): "blocked" | "needs_review" | "ready" {
  const status = nonEmptyString(resource.governance?.status);

  if (status === "blocked") {
    return "blocked";
  }

  return status === "needs_review" ? "needs_review" : "ready";
}

function templateAssignmentResourceSafetyStatus(
  resource: GeneratedResource | undefined
): "approved" | "blocked" | "needs_review" {
  const status = nonEmptyString(resource?.governance?.status);

  if (status === "approved" || status === "blocked" || status === "needs_review") {
    return status;
  }

  return "needs_review";
}

function templateAssignmentResourceSafetyRiskLevel(resource: GeneratedResource | undefined): string {
  return nonEmptyString(resource?.governance?.riskLevel) ?? "medium";
}

function templateAssignmentSecurityPolicy(value: unknown): WorkerTemplateAssignmentSecurityPolicy {
  const settings = isRecord(value) ? value : {};
  const securityPolicy = isRecord(settings.securityPolicy) ? settings.securityPolicy : settings;

  return {
    allowStudentSelfAccess: booleanValue(securityPolicy.allowStudentSelfAccess, false),
    requireApprovalBeforeSharing: booleanValue(securityPolicy.requireApprovalBeforeSharing, true)
  };
}

function templateAssignmentClassroomFromRow(row: QueryResultRow): WorkerTemplateAssignmentClassroom {
  return {
    gradeLevel: nonEmptyString(row.grade_level),
    id: requiredGeneratedResourceText(row.external_key, "template_assignment_classroom"),
    name: nonEmptyString(row.name),
    organizationUnitId: nonEmptyString(row.organization_unit_external_key),
    organizationUnitName: nonEmptyString(row.organization_unit_name),
    organizationUnitStatus: nonEmptyString(row.organization_unit_status),
    organizationUnitUuid: nonEmptyString(row.organization_unit_uuid),
    status: nonEmptyString(row.status),
    subjectFocus: stringArray(row.subject_focus),
    teacherExternalKey: nonEmptyString(row.teacher_external_key),
    teacherName: nonEmptyString(row.teacher_name)
  };
}

function templateAssignmentLmsIntegrationFromRow(row: QueryResultRow): WorkerLmsIntegration {
  const config = isRecord(row.config) ? row.config : {};

  return {
    id: requiredGeneratedResourceText(row.external_key, "template_assignment_lms_integration"),
    name:
      nonEmptyString(config.name) ??
      nonEmptyString(row.provider_key) ??
      "Learning management system",
    providerKey: requiredGeneratedResourceText(
      row.provider_key,
      "template_assignment_lms_provider"
    ),
    status: requiredGeneratedResourceText(row.status, "template_assignment_lms_status")
  };
}

function assignmentRubricSettingsFromRow(row: QueryResultRow): Record<string, unknown> {
  return isRecord(row.settings) ? structuredClone(row.settings) : {};
}

function workerHasTenantWideAssignmentDeliveryRole(authority: WorkerSessionAuthority): boolean {
  return authority.roles.some((role) =>
    role === "owner" ||
    role === "school_admin" ||
    role === "curriculum_lead"
  );
}

function assignmentDeliveryClassroomIdFromSettings(row: QueryResultRow): string {
  const settings = isRecord(row.settings) ? row.settings : {};
  const legacyAssignment = isRecord(settings.legacyAssignment) ? settings.legacyAssignment : {};

  return requiredGeneratedResourceText(
    settings.classroomId ?? legacyAssignment.classroomId,
    "assignment_delivery_classroom"
  );
}

function assignmentDeliveryAssignmentFromRow(input: {
  row: QueryResultRow;
  tenantExternalKey: string;
}): WorkerStudentAssignment {
  return studentAssignmentFromRow(input.row, {
    classroomId: assignmentDeliveryClassroomIdFromSettings(input.row),
    tenantExternalKey: input.tenantExternalKey
  });
}

function assignmentDeliveryApprovalStatus(assignment: WorkerStudentAssignment): ApprovalStatus {
  const status = nonEmptyString(assignment.approvalStatus);

  if (status && approvalStatuses.has(status as ApprovalStatus)) {
    return status as ApprovalStatus;
  }

  return "pending";
}

function assignmentDeliveryLmsSyncStatus(
  assignment: WorkerStudentAssignment
): AssignmentLmsSyncStatus {
  const status = optionalSetValue(
    assignment.lmsSyncStatus,
    assignmentLmsSyncStatuses,
    "invalid_assignment_delivery_lms_sync_status"
  );

  return status ?? "not_synced";
}

function assignmentDeliveryReadiness(input: {
  assignment: WorkerStudentAssignment;
  classroom: WorkerTemplateAssignmentClassroom;
  connectedLmsIntegration?: WorkerLmsIntegration;
  securityPolicy: WorkerTemplateAssignmentSecurityPolicy;
}): WorkerAssignmentDeliveryReadiness {
  const blockers: string[] = [];
  const warnings: string[] = [];
  const recommendedActions: string[] = [];
  const resourceReady = Boolean(input.assignment.resource);
  const approvalStatus = assignmentDeliveryApprovalStatus(input.assignment);
  const safetyGate = templateAssignmentResourceSafetyGate({
    approvalStatus,
    resource: input.assignment.resource
  });
  const approvalReady =
    !input.securityPolicy.requireApprovalBeforeSharing ||
    approvalStatus === "approved";
  const lmsSyncStatus = assignmentDeliveryLmsSyncStatus(input.assignment);
  const lmsReady = lmsSyncStatus === "synced" || Boolean(input.connectedLmsIntegration);
  const dueTime = Date.parse(input.assignment.dueAt);
  const deliveredAt = nonEmptyString(input.assignment.deliveredAt);
  const deliveredAtTime = deliveredAt ? Date.parse(deliveredAt) : Number.NaN;
  const persistedStudentDelivery = Boolean(
    (input.assignment.studentVisible || input.assignment.deliveryStatus === "delivered") &&
      Number.isFinite(deliveredAtTime) &&
      deliveredAtTime < Date.now()
  );
  const dueDateReady = Number.isFinite(dueTime) && dueTime >= Date.now();

  if (!input.classroom.id) {
    blockers.push("Classroom is missing.");
  }

  if (input.classroom.organizationUnitStatus === "archived") {
    blockers.push("Classroom organization unit is archived.");
    recommendedActions.push("Move the classroom to an active organization unit before assigning.");
  }

  if (!resourceReady) {
    blockers.push("Attach a generated resource before delivery.");
    recommendedActions.push("Open the assignment draft and attach a classroom-ready resource.");
  }

  blockers.push(...safetyGate.blockers);
  warnings.push(...safetyGate.warnings);
  recommendedActions.push(...safetyGate.recommendedActions);

  if (!approvalReady) {
    blockers.push("Approved curriculum review is required before students can see this assignment.");
    recommendedActions.push("Submit or approve the resource before publishing.");
  }

  if (!input.securityPolicy.allowStudentSelfAccess) {
    blockers.push("Student self-access is disabled for this tenant.");
    recommendedActions.push("Enable student access in tenant security policy or deliver through LMS only.");
  }

  if (!persistedStudentDelivery && !dueDateReady) {
    blockers.push("Due date must be in the future before publishing.");
    recommendedActions.push("Set a future due date.");
  }

  if (!lmsReady) {
    warnings.push("LMS is not connected or synced.");
    recommendedActions.push("Connect or sync an LMS integration before classroom handoff.");
  }

  const studentDeliveryRequested = Boolean(
    input.assignment.studentVisible || input.assignment.deliveryStatus === "delivered"
  );
  const studentVisible = Boolean(!blockers.length && studentDeliveryRequested);
  const status =
    input.assignment.status === "closed" || input.assignment.deliveryStatus === "closed"
      ? "closed"
      : blockers.length
        ? input.assignment.deliveryStatus === "delivered"
          ? "blocked"
          : "not_ready"
        : studentVisible
          ? "delivered"
          : "ready";

  return {
    approvalReady,
    blockers,
    dueDateReady,
    lmsReady,
    recommendedActions: Array.from(new Set(recommendedActions)).slice(0, 5),
    resourceReady,
    status,
    studentVisible,
    warnings: Array.from(new Set(warnings))
  };
}

function assignmentDeliveryPolicyDecision(input: {
  assignment: WorkerStudentAssignment;
  authority: WorkerSessionAuthority;
  classroom: WorkerTemplateAssignmentClassroom;
  now: Date;
  securityPolicy: WorkerTemplateAssignmentSecurityPolicy;
  tenantExternalKey: string;
}): PolicyDecision {
  const candidates: { effect: PolicyRuleEffect; reason: string }[] = [];
  const approvalStatus = assignmentDeliveryApprovalStatus(input.assignment);
  const resourceSafetyStatus = templateAssignmentResourceSafetyStatus(input.assignment.resource);

  if (input.classroom.organizationUnitStatus === "archived") {
    candidates.push({
      effect: "block",
      reason: `Assignments are blocked for archived organization unit ${input.classroom.organizationUnitName ?? input.classroom.organizationUnitId ?? "unknown"}.`
    });
  }

  if (
    input.securityPolicy.requireApprovalBeforeSharing &&
    approvalStatus !== "approved"
  ) {
    candidates.push({
      effect: "require_approval",
      reason: "Tenant policy requires approved curriculum review before delivering resources to students."
    });
  }

  if (resourceSafetyStatus === "blocked") {
    candidates.push({
      effect: "block",
      reason: "AI safety evaluation blocked this assignment from student delivery."
    });
  }

  if (resourceSafetyStatus === "needs_review" && approvalStatus !== "approved") {
    candidates.push({
      effect: "require_approval",
      reason: "AI safety evaluation requires curriculum review before delivering this assignment."
    });
  }

  const effect = candidates.some((candidate) => candidate.effect === "block")
    ? "block"
    : candidates.some((candidate) => candidate.effect === "require_approval")
      ? "require_approval"
      : "allow";

  return {
    action: "assignment.deliver",
    actorId: input.authority.userExternalKey,
    actorName: input.authority.userName,
    allowed: effect === "allow",
    createdAt: input.now.toISOString(),
    effect,
    entityId: input.assignment.id,
    entityType: "assignment",
    id: `policy_decision_assignment_delivery_${input.now.getTime()}_${crypto.randomUUID().slice(0, 8)}`,
    reasons: candidates.length
      ? candidates.map((candidate) => candidate.reason)
      : ["Policy check passed."],
    requiresApproval: effect === "require_approval",
    ruleIds: [],
    tenantId: input.tenantExternalKey
  };
}

function assignmentDeliveryApplyAction(input: {
  action: WorkerAssignmentDeliveryInput["action"];
  assignment: WorkerStudentAssignment;
  classroom: WorkerTemplateAssignmentClassroom;
  connectedLmsIntegration?: WorkerLmsIntegration;
  note?: string;
  now: string;
  policyDecisionId?: string;
  securityPolicy: WorkerTemplateAssignmentSecurityPolicy;
}): WorkerStudentAssignment {
  const baseAssignment = {
    ...input.assignment,
    ...(input.policyDecisionId ? { policyDecisionId: input.policyDecisionId } : {}),
    ...(input.note ? { deliveryNote: input.note } : {})
  };
  const nextAssignment =
    input.action === "publish"
      ? {
          ...baseAssignment,
          deliveredAt: nonEmptyString(input.assignment.deliveredAt) ?? input.now,
          deliveryStatus: "delivered" as AssignmentDeliveryStatus,
          status: baseAssignment.status === "draft" ? "assigned" as AssignmentStatus : baseAssignment.status,
          studentVisible: true
        }
      : input.action === "close"
        ? {
            ...baseAssignment,
            closedAt: input.now,
            deliveryStatus: "closed" as AssignmentDeliveryStatus,
            status: "closed" as AssignmentStatus,
            studentVisible: false
          }
        : {
            ...baseAssignment,
            lastReminderAt: input.now
          };
  const readiness = assignmentDeliveryReadiness({
    assignment: nextAssignment,
    classroom: input.classroom,
    connectedLmsIntegration: input.connectedLmsIntegration,
    securityPolicy: input.securityPolicy
  });

  if (input.action === "close") {
    return {
      ...nextAssignment,
      deliveryReadiness: {
        ...readiness,
        status: "closed",
        studentVisible: false
      },
      deliveryStatus: "closed",
      studentVisible: false
    };
  }

  return {
    ...nextAssignment,
    deliveryReadiness: readiness,
    deliveryStatus: input.action === "publish" ? "delivered" : readiness.status,
    studentVisible: input.action === "publish" ? readiness.studentVisible : nextAssignment.studentVisible
  };
}

function assertAssignmentDeliveryActionAllowed(input: {
  action: WorkerAssignmentDeliveryInput["action"];
  assignment: WorkerStudentAssignment;
  readiness: WorkerAssignmentDeliveryReadiness;
}): void {
  if (input.action === "publish" && input.readiness.blockers.length) {
    throw assignmentDeliveryPayloadError(409, "assignment_delivery_not_ready");
  }

  if (input.action === "remind" && !input.assignment.studentVisible) {
    throw assignmentDeliveryPayloadError(409, "assignment_delivery_reminder_not_ready");
  }
}

function assertAssignmentDeliveryActorScope(input: {
  authority: WorkerSessionAuthority;
  classroom: WorkerTemplateAssignmentClassroom;
}): void {
  if (workerHasTenantWideAssignmentDeliveryRole(input.authority)) {
    return;
  }

  if (input.classroom.teacherExternalKey !== input.authority.userExternalKey) {
    throw assignmentDeliveryPayloadError(403, "teacher_assignment_scope_denied");
  }
}

function assignmentDeliverySettings(input: {
  assignment: WorkerStudentAssignment;
  row: QueryResultRow;
}): Record<string, unknown> {
  const settings = assignmentRubricSettingsFromRow(input.row);
  const legacyAssignment = isRecord(settings.legacyAssignment)
    ? structuredClone(settings.legacyAssignment)
    : {};

  return {
    ...settings,
    deliveryReadiness: input.assignment.deliveryReadiness,
    legacyAssignment: {
      ...legacyAssignment,
      ...input.assignment
    },
    policyDecisionId: nonEmptyString(input.assignment.policyDecisionId) ?? settings.policyDecisionId,
    studentVisible: input.assignment.studentVisible
  };
}

function assignmentDeliveryAuditMetadata(input: {
  action: WorkerAssignmentDeliveryInput["action"];
  deliveryStatus: AssignmentDeliveryStatus;
  note?: string;
  policyDecisionId?: string;
  studentVisible: boolean;
}): Record<string, boolean | null | string> {
  return {
    action: input.action,
    deliveryStatus: input.deliveryStatus,
    note: input.note ?? null,
    policyDecisionId: input.policyDecisionId ?? null,
    studentVisible: input.studentVisible
  };
}

const adoptionAssignmentDueExtensionMs = 7 * 24 * 60 * 60 * 1000;

function defaultWorkerAdoptionReadinessNote(input: {
  authority: WorkerSessionAuthority;
  requestBody: WorkerAdoptionReadinessHardeningInput;
}): string {
  return input.requestBody.note?.trim() ||
    `Adoption readiness hardened by ${input.authority.userName}; launch handoff, teacher enablement, classroom delivery, and LMS readiness were reconciled.`;
}

function workerAdoptionReadinessMilestoneIds(
  input: WorkerAdoptionReadinessHardeningInput
): Set<string> {
  return new Set([
    "success_launch_gate",
    ...(input.completeTeacherEnablement === false ? [] : ["success_teacher_enablement"])
  ]);
}

function workerAdoptionAssignmentDueAt(input: {
  assignment: Pick<WorkerStudentAssignment, "dueAt">;
  now: Date;
}): string {
  const dueAtMs = Date.parse(input.assignment.dueAt);
  const nowMs = input.now.getTime();

  if (Number.isFinite(dueAtMs) && dueAtMs >= nowMs) {
    return input.assignment.dueAt;
  }

  return new Date(nowMs + adoptionAssignmentDueExtensionMs).toISOString();
}

function workerResourceTypeLabel(resourceType: string): string {
  return resourceType
    .split("_")
    .filter(Boolean)
    .map((word) => `${word.slice(0, 1).toUpperCase()}${word.slice(1)}`)
    .join(" ") || "Worksheet";
}

function workerAdoptionResourceType(assignment: WorkerStudentAssignment): string {
  const normalized = String(assignment.resourceType || "worksheet").toLowerCase();

  return approvalSubmissionResourceTypes.has(normalized) ? normalized : "worksheet";
}

function workerAdoptionResourceSubject(classroom: WorkerTemplateAssignmentClassroom): string {
  const normalized = (classroom.subjectFocus?.[0] ?? "general")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

  return approvalSubmissionSubjects.has(normalized) ? normalized : "general";
}

function buildWorkerAdoptionAssignmentResource(input: {
  assignment: WorkerStudentAssignment;
  classroom: WorkerTemplateAssignmentClassroom;
  now: string;
}): GeneratedResource {
  const resourceType = workerAdoptionResourceType(input.assignment);
  const subject = workerAdoptionResourceSubject(input.classroom);
  const gradeLevel = input.classroom.gradeLevel ?? "Adult / General";
  const resourceTypeLabel = workerResourceTypeLabel(resourceType);

  return {
    answerKey: [],
    createdAt: input.now,
    gradeLevel,
    governance: {
      checkedAt: input.now,
      copyrightNotice: "No copyrighted source text was reproduced for this adoption handoff.",
      evaluationId: `${input.assignment.id}_adoption_eval`,
      flags: [],
      modelProvider: "digentra-worker-adoption-hardening",
      provenance: {
        inputFingerprint: `${input.assignment.id}_adoption`,
        promptPolicyVersion: "digentra-resource-policy-2026-06",
        source: "structured_prompt"
      },
      riskLevel: "low",
      safetyNotice: "Generated classroom material should be reviewed by a teacher before use.",
      status: "cleared",
      teacherReviewRequired: false
    },
    id: `${input.assignment.id}_adoption_resource`,
    input: {
      colorMode: "black_white",
      detailLevel: "standard",
      difficulty: "easy",
      gradeLevel,
      includeAnswerKey: true,
      questionCount: 5,
      resourceType,
      subject,
      topic: input.assignment.title,
      visualStyle: "clean"
    },
    questions: [],
    resourceType: resourceTypeLabel,
    sections: [
      {
        body: `This ${resourceTypeLabel.toLowerCase()} was prepared for the enterprise adoption handoff.`,
        heading: "Launch Activity"
      }
    ],
    studentInstructions: "Complete the activity and be ready to discuss your answers in class.",
    subject,
    subtitle: `${gradeLevel} ${resourceTypeLabel}`,
    teacherNote: "Teacher note: Review this launch handoff resource before classroom use.",
    title: input.assignment.title,
    vocabulary: []
  };
}

async function completeAdoptionReadinessMilestonesInTransaction(input: {
  authority: WorkerSessionAuthority;
  client: PostgresClientLike;
  note: string;
  now: Date;
  request: Request;
  requestBody: WorkerAdoptionReadinessHardeningInput;
  requestId: string;
  tenantExternalKey: string;
  tenantUuid: string;
}): Promise<string[]> {
  const planResult = await input.client.query(customerSuccessPlanForUpdateSql, [
    input.tenantUuid
  ]);
  const existingRow = planResult.rows[0] as UsageOperationalRecordRow | undefined;

  if (!existingRow) {
    throw new WorkerAuthorizationError(404, "customer_success_plan_not_found");
  }

  const targetMilestoneIds = workerAdoptionReadinessMilestoneIds(input.requestBody);
  const existingPlan = await customerSuccessPlanFromRowForUpdate(
    existingRow,
    input.tenantExternalKey
  );
  const nowIso = input.now.toISOString();
  const completedMilestoneIds: string[] = [];
  const updatedMilestones = existingPlan.milestones.map((milestone) => {
    if (!targetMilestoneIds.has(milestone.id) || milestone.status === "completed") {
      return milestone;
    }

    const updatedMilestone = applyWorkerCustomerSuccessMilestoneUpdate({
      milestone,
      now: nowIso,
      request: {
        id: milestone.id,
        note: input.note,
        status: "completed"
      }
    });
    completedMilestoneIds.push(updatedMilestone.id);

    return updatedMilestone;
  });

  if (!completedMilestoneIds.length) {
    return completedMilestoneIds;
  }

  const updatedMilestoneById = new Map(
    updatedMilestones.map((milestone) => [milestone.id, milestone])
  );
  const updatedPlan: WorkerCustomerSuccessPlan = {
    ...existingPlan,
    milestones: updatedMilestones,
    updatedAt: nowIso
  };

  await upsertWorkerOperationalRecord({
    client: input.client,
    record: customerSuccessMilestoneRecordWrite({
      externalKey: existingRow.external_key,
      occurredAt: nowIso,
      plan: updatedPlan,
      status: existingRow.status,
      title: existingRow.title
    }),
    tenantUuid: input.tenantUuid
  });

  for (const milestoneId of completedMilestoneIds) {
    const previousMilestone = existingPlan.milestones.find((milestone) => milestone.id === milestoneId);
    const updatedMilestone = updatedMilestoneById.get(milestoneId);

    if (!previousMilestone || !updatedMilestone) {
      throw new Error("adoption_milestone_update_invariant_failed");
    }

    await appendWorkerAuditLogEntry({
      action: "success.milestone.updated",
      authority: input.authority,
      client: input.client,
      createdAt: input.now,
      entityId: updatedMilestone.id,
      entityType: "success_plan",
      metadata: {
        ...customerSuccessMilestoneUpdatedAuditMetadata({
          previousMilestone,
          request: {
            id: previousMilestone.id,
            note: input.note,
            status: "completed"
          },
          updatedMilestone
        }),
        hardening: true
      },
      request: input.request,
      requestId: input.requestId,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid: input.tenantUuid
    });
  }

  return completedMilestoneIds;
}

async function adoptionReadinessSecurityPolicyInTransaction(input: {
  authority: WorkerSessionAuthority;
  client: PostgresClientLike;
  now: Date;
  request: Request;
  requestId: string;
  tenantExternalKey: string;
  tenantUuid: string;
}): Promise<WorkerTemplateAssignmentSecurityPolicy> {
  const policyResult = await input.client.query(tenantSecurityPolicyForUpdateSql, [
    input.tenantUuid,
    input.tenantExternalKey
  ]);
  const policyRow = policyResult.rows[0];

  if (!policyRow) {
    throw new WorkerAuthorizationError(404, "tenant_security_policy_not_found");
  }

  const currentPolicy = tenantSecurityPolicyFromRow(policyRow);

  if (currentPolicy.allowStudentSelfAccess) {
    return templateAssignmentSecurityPolicy(currentPolicy);
  }

  const nextPolicy: TenantSecurityPolicy = {
    ...currentPolicy,
    allowStudentSelfAccess: true,
    updatedAt: input.now.toISOString()
  };
  const updateResult = await input.client.query(tenantSecurityPolicyUpdateSql, [
    input.tenantUuid,
    nextPolicy,
    input.tenantExternalKey
  ]);

  if (!updateResult.rows[0]) {
    throw new Error("adoption_security_policy_update_failed");
  }

  await appendWorkerAuditLogEntry({
    action: "tenant.security.updated",
    authority: input.authority,
    client: input.client,
    createdAt: input.now,
    entityId: input.tenantExternalKey,
    entityType: "security_policy",
    metadata: {
      ...tenantSecurityPolicyUpdatedAuditMetadata(nextPolicy),
      hardening: true
    },
    request: input.request,
    requestId: input.requestId,
    tenantExternalKey: input.tenantExternalKey,
    tenantUuid: input.tenantUuid
  });

  return templateAssignmentSecurityPolicy(nextPolicy);
}

async function adoptionReadinessResourceForAssignmentInTransaction(input: {
  assignment: WorkerStudentAssignment;
  authority: WorkerSessionAuthority;
  classroom: WorkerTemplateAssignmentClassroom;
  client: PostgresClientLike;
  now: Date;
  tenantUuid: string;
}): Promise<{ resource: GeneratedResource; resourceUuid?: string }> {
  if (input.assignment.resource) {
    return {
      resource: input.assignment.resource
    };
  }

  const nowIso = input.now.toISOString();
  const resource = buildWorkerAdoptionAssignmentResource({
    assignment: input.assignment,
    classroom: input.classroom,
    now: nowIso
  });
  const resourceUuid = await workerLegacyIdToUuid("enterprise_resource", resource.id);
  const insertResult = await input.client.query(templateAssignmentResourceInsertSql, [
    resourceUuid,
    input.tenantUuid,
    resource.id,
    input.authority.userUuid,
    "adoption_handoff_resource_template",
    resource.title,
    templateAssignmentResourceType(resource),
    templateAssignmentSubject(resource),
    resource.gradeLevel,
    templateAssignmentResourceInput(resource),
    templateAssignmentResourceContent({
      assignmentId: input.assignment.id,
      resource
    }),
    resource.governance ?? {},
    nowIso
  ]);

  if (!insertResult.rows[0]) {
    throw new Error("adoption_assignment_resource_upsert_failed");
  }

  return {
    resource,
    resourceUuid
  };
}

function prepareWorkerAdoptionAssignment(input: {
  assignment: WorkerStudentAssignment;
  classroom: WorkerTemplateAssignmentClassroom;
  connectedLmsIntegration?: WorkerLmsIntegration;
  now: Date;
  resource: GeneratedResource;
  securityPolicy: WorkerTemplateAssignmentSecurityPolicy;
}): WorkerStudentAssignment {
  const preparedAssignment: WorkerStudentAssignment = {
    ...input.assignment,
    approvalStatus: "approved",
    dueAt: workerAdoptionAssignmentDueAt({
      assignment: input.assignment,
      now: input.now
    }),
    resource: input.resource,
    studentVisible: false
  };
  const readiness = assignmentDeliveryReadiness({
    assignment: preparedAssignment,
    classroom: input.classroom,
    connectedLmsIntegration: input.connectedLmsIntegration,
    securityPolicy: input.securityPolicy
  });

  return {
    ...preparedAssignment,
    deliveryReadiness: readiness,
    deliveryStatus:
      readiness.status === "delivered"
        ? "ready"
        : readiness.status
  };
}

function adoptionAssignmentPreparationChanged(input: {
  assignment: WorkerStudentAssignment;
  preparedAssignment: WorkerStudentAssignment;
}): boolean {
  return (
    !input.assignment.resource ||
    nonEmptyString(input.assignment.approvalStatus) !== "approved" ||
    input.assignment.dueAt !== input.preparedAssignment.dueAt ||
    input.assignment.deliveryStatus !== input.preparedAssignment.deliveryStatus
  );
}

function adoptionAssignmentPreparedAuditMetadata(input: {
  assignment: WorkerStudentAssignment;
  note: string;
  preparedAssignment: WorkerStudentAssignment;
}): Record<string, string | boolean | null> {
  return {
    approvalStatus: nonEmptyString(input.preparedAssignment.approvalStatus) ?? "approved",
    dueAt: input.preparedAssignment.dueAt,
    note: input.note,
    previousApprovalStatus: nonEmptyString(input.assignment.approvalStatus) ?? null,
    previousDueAt: input.assignment.dueAt,
    resourceId: input.preparedAssignment.resource?.id ?? null
  };
}

async function persistAdoptionAssignmentInTransaction(input: {
  assignmentRow: QueryResultRow;
  client: PostgresClientLike;
  resourceUuid?: string;
  tenantUuid: string;
  updatedAssignment: WorkerStudentAssignment;
  updatedAt: string;
}): Promise<void> {
  const updateResult = await input.client.query(adoptionReadinessAssignmentUpdateSql, [
    input.tenantUuid,
    input.updatedAssignment.id,
    input.resourceUuid ?? null,
    input.updatedAssignment.status,
    input.updatedAssignment.deliveryStatus,
    input.updatedAssignment.dueAt,
    assignmentDeliverySettings({
      assignment: input.updatedAssignment,
      row: input.assignmentRow
    }),
    input.updatedAt
  ]);

  if (!updateResult.rows[0]) {
    throw new Error("adoption_assignment_update_failed");
  }
}

async function publishAdoptionReadinessAssignmentsInTransaction(input: {
  authority: WorkerSessionAuthority;
  client: PostgresClientLike;
  note: string;
  now: Date;
  request: Request;
  requestBody: WorkerAdoptionReadinessHardeningInput;
  requestId: string;
  tenantExternalKey: string;
  tenantUuid: string;
}): Promise<{
  publishedAssignmentIds: string[];
  skippedAssignmentIds: string[];
}> {
  const publishedAssignmentIds: string[] = [];
  const skippedAssignmentIds: string[] = [];

  if (input.requestBody.publishAssignments === false) {
    return {
      publishedAssignmentIds,
      skippedAssignmentIds
    };
  }

  await assertWorkerPermission({
    client: input.client,
    permission: "assignment.create",
    roles: input.authority.roles,
    tenantUuid: input.tenantUuid
  });

  const securityPolicy = await adoptionReadinessSecurityPolicyInTransaction({
    authority: input.authority,
    client: input.client,
    now: input.now,
    request: input.request,
    requestId: input.requestId,
    tenantExternalKey: input.tenantExternalKey,
    tenantUuid: input.tenantUuid
  });
  const connectedLmsResult = await input.client.query(templateAssignmentConnectedLmsIntegrationSql, [
    input.tenantUuid
  ]);
  const connectedLmsIntegration = connectedLmsResult.rows[0]
    ? templateAssignmentLmsIntegrationFromRow(connectedLmsResult.rows[0])
    : undefined;
  const assignmentResult = await input.client.query(adoptionReadinessAssignmentsForUpdateSql, [
    input.tenantUuid
  ]);
  const nowIso = input.now.toISOString();

  for (const assignmentRow of assignmentResult.rows) {
    const assignment = assignmentDeliveryAssignmentFromRow({
      row: assignmentRow,
      tenantExternalKey: input.tenantExternalKey
    });
    const classroomResult = await input.client.query(templateAssignmentClassroomForUpdateSql, [
      input.tenantUuid,
      assignment.classroomId
    ]);
    const classroomRow = classroomResult.rows[0];

    if (!classroomRow) {
      throw assignmentDeliveryPayloadError(404, "classroom_not_found");
    }

    const classroom = templateAssignmentClassroomFromRow(classroomRow);
    assertAssignmentDeliveryActorScope({
      authority: input.authority,
      classroom
    });
    const { resource, resourceUuid } = await adoptionReadinessResourceForAssignmentInTransaction({
      assignment,
      authority: input.authority,
      classroom,
      client: input.client,
      now: input.now,
      tenantUuid: input.tenantUuid
    });
    const preparedAssignment = prepareWorkerAdoptionAssignment({
      assignment,
      classroom,
      connectedLmsIntegration,
      now: input.now,
      resource,
      securityPolicy
    });
    let publishedAssignment: WorkerStudentAssignment | undefined;
    let policyDecision: PolicyDecision | undefined;

    try {
      policyDecision = assignmentDeliveryPolicyDecision({
        assignment: preparedAssignment,
        authority: input.authority,
        classroom,
        now: input.now,
        securityPolicy,
        tenantExternalKey: input.tenantExternalKey
      });
      await insertWorkerPolicyDecision({
        authority: input.authority,
        client: input.client,
        decision: policyDecision,
        tenantUuid: input.tenantUuid
      });

      if (!policyDecision.allowed) {
        skippedAssignmentIds.push(assignment.id);
      } else {
        publishedAssignment = assignmentDeliveryApplyAction({
          action: "publish",
          assignment: preparedAssignment,
          classroom,
          connectedLmsIntegration,
          note: input.note,
          now: nowIso,
          policyDecisionId: policyDecision.id,
          securityPolicy
        });
        assertAssignmentDeliveryActionAllowed({
          action: "publish",
          assignment: preparedAssignment,
          readiness: publishedAssignment.deliveryReadiness as WorkerAssignmentDeliveryReadiness
        });
      }
    } catch (error) {
      if (error instanceof WorkerAuthorizationError && error.status === 409) {
        skippedAssignmentIds.push(assignment.id);
      } else {
        throw error;
      }
    }

    const updatedAssignment = publishedAssignment ?? preparedAssignment;

    await persistAdoptionAssignmentInTransaction({
      assignmentRow,
      client: input.client,
      resourceUuid,
      tenantUuid: input.tenantUuid,
      updatedAssignment,
      updatedAt: nowIso
    });

    if (
      adoptionAssignmentPreparationChanged({
        assignment,
        preparedAssignment
      })
    ) {
      await appendWorkerAuditLogEntry({
        action: "assignment.adoption_prepared",
        authority: input.authority,
        client: input.client,
        createdAt: input.now,
        entityId: assignment.id,
        entityType: "assignment",
        metadata: adoptionAssignmentPreparedAuditMetadata({
          assignment,
          note: input.note,
          preparedAssignment
        }),
        request: input.request,
        requestId: input.requestId,
        tenantExternalKey: input.tenantExternalKey,
        tenantUuid: input.tenantUuid
      });
    }

    if (publishedAssignment) {
      await appendWorkerAuditLogEntry({
        action: "assignment.delivery.updated",
        authority: input.authority,
        client: input.client,
        createdAt: input.now,
        entityId: assignment.id,
        entityType: "assignment",
        metadata: assignmentDeliveryAuditMetadata({
          action: "publish",
          deliveryStatus: publishedAssignment.deliveryStatus,
          note: input.note,
          policyDecisionId: policyDecision?.id,
          studentVisible: publishedAssignment.studentVisible
        }),
        request: input.request,
        requestId: input.requestId,
        tenantExternalKey: input.tenantExternalKey,
        tenantUuid: input.tenantUuid
      });
      publishedAssignmentIds.push(assignment.id);
    }
  }

  return {
    publishedAssignmentIds,
    skippedAssignmentIds: Array.from(new Set(skippedAssignmentIds))
  };
}

function adoptionReadinessHardenedAuditMetadata(input: {
  completedMilestoneIds: string[];
  lmsReadiness?: WorkerLmsReadinessHardeningResult;
  note: string;
  publishedAssignmentIds: string[];
  skippedAssignmentIds: string[];
}): Record<string, string | number | boolean | null> {
  return {
    completedMilestones: input.completedMilestoneIds.length,
    lmsSyncedAssignments: input.lmsReadiness?.syncedAssignmentIds.length ?? 0,
    lmsSyncAttempted: Boolean(input.lmsReadiness),
    note: input.note,
    publishedAssignments: input.publishedAssignmentIds.length,
    skippedAssignments: input.skippedAssignmentIds.length
  };
}

function workerHasTenantWideAssignmentLmsSyncRole(authority: WorkerSessionAuthority): boolean {
  return authority.roles.some((role) =>
    role === "owner" ||
    role === "school_admin" ||
    role === "curriculum_lead"
  );
}

function assertAssignmentLmsSyncActorScope(input: {
  authority: WorkerSessionAuthority;
  classroom: WorkerTemplateAssignmentClassroom;
}): void {
  if (workerHasTenantWideAssignmentLmsSyncRole(input.authority)) {
    return;
  }

  if (input.classroom.teacherExternalKey !== input.authority.userExternalKey) {
    throw assignmentLmsSyncPayloadError(403, "teacher_assignment_scope_denied");
  }
}

function applyAssignmentLmsSync(input: {
  assignment: WorkerStudentAssignment;
  classroom: WorkerTemplateAssignmentClassroom;
  externalUrl: string;
  integration: WorkerLmsIntegration;
  now: string;
  securityPolicy: WorkerTemplateAssignmentSecurityPolicy;
}): WorkerStudentAssignment {
  const syncedAssignment = {
    ...input.assignment,
    lmsExternalUrl: input.externalUrl,
    lmsIntegrationId: input.integration.id,
    lmsName: input.integration.name,
    lmsSyncStatus: "synced" as AssignmentLmsSyncStatus,
    lmsSyncedAt: input.now
  };
  const readiness = assignmentDeliveryReadiness({
    assignment: syncedAssignment,
    classroom: input.classroom,
    connectedLmsIntegration: input.integration,
    securityPolicy: input.securityPolicy
  });
  const deliveryStatus =
    syncedAssignment.deliveryStatus === "closed"
      ? "closed"
      : syncedAssignment.studentVisible
        ? "delivered"
        : readiness.status;

  return {
    ...syncedAssignment,
    deliveryReadiness: readiness,
    deliveryStatus
  };
}

function assignmentLmsSyncSettings(input: {
  assignment: WorkerStudentAssignment;
  row: QueryResultRow;
}): Record<string, unknown> {
  const settings = assignmentRubricSettingsFromRow(input.row);
  const legacyAssignment = isRecord(settings.legacyAssignment)
    ? structuredClone(settings.legacyAssignment)
    : {};
  const lms = {
    externalUrl: nonEmptyString(input.assignment.lmsExternalUrl) ?? null,
    integrationId: nonEmptyString(input.assignment.lmsIntegrationId) ?? null,
    name: nonEmptyString(input.assignment.lmsName) ?? null,
    status: nonEmptyString(input.assignment.lmsSyncStatus) ?? "synced",
    syncedAt: isoTimestamp(input.assignment.lmsSyncedAt) ?? null
  };

  return {
    ...settings,
    deliveryReadiness: input.assignment.deliveryReadiness,
    legacyAssignment: {
      ...legacyAssignment,
      ...input.assignment
    },
    lms,
    studentVisible: input.assignment.studentVisible
  };
}

function createWorkerAssignmentLmsSyncRun(input: {
  assignment: WorkerStudentAssignment;
  authority: WorkerSessionAuthority;
  classroom: WorkerTemplateAssignmentClassroom;
  externalUrl: string;
  integration: WorkerLmsIntegration;
  now: string;
  tenantExternalKey: string;
}): LmsSyncRun {
  return {
    assignmentId: input.assignment.id,
    assignmentTitle: input.assignment.title,
    attempt: 1,
    classroomId: input.assignment.classroomId,
    classroomName: input.classroom.name,
    completedAt: input.now,
    externalUrl: input.externalUrl,
    id: `lms_run_${input.assignment.id}_${Date.parse(input.now)}_${crypto.randomUUID().slice(0, 8)}`,
    integrationId: input.integration.id,
    integrationName: input.integration.name,
    maxAttempts: 3,
    queuedAt: input.now,
    startedAt: input.now,
    status: "synced",
    tenantId: input.tenantExternalKey,
    triggeredById: input.authority.userExternalKey,
    triggeredByName: input.authority.userName
  };
}

function assignmentLmsSyncedAuditMetadata(input: {
  externalUrl: string;
  integration: WorkerLmsIntegration;
}): Record<string, string> {
  return {
    integrationId: input.integration.id,
    integrationName: input.integration.name,
    lmsExternalUrl: input.externalUrl
  };
}

function applyWorkerRetriedLmsSyncRun(input: {
  assignment: WorkerStudentAssignment;
  authority: WorkerSessionAuthority;
  externalUrl: string;
  integration: WorkerLmsIntegration;
  now: string;
  run: LmsSyncRun;
}): LmsSyncRun {
  const {
    errorMessage: _errorMessage,
    nextRetryAt: _nextRetryAt,
    ...run
  } = input.run;

  return {
    ...run,
    assignmentId: input.assignment.id,
    assignmentTitle: input.assignment.title,
    attempt: input.run.attempt + 1,
    completedAt: input.now,
    externalUrl: input.externalUrl,
    integrationId: input.integration.id,
    integrationName: input.integration.name,
    startedAt: input.now,
    status: "synced",
    triggeredById: input.authority.userExternalKey,
    triggeredByName: input.authority.userName
  };
}

function assignmentLmsSyncRetryAuditMetadata(input: {
  integration: WorkerLmsIntegration;
  nextAttempt: number;
  runId: string;
}): Record<string, number | string> {
  return {
    attempt: input.nextAttempt,
    integrationId: input.integration.id,
    integrationName: input.integration.name,
    runId: input.runId
  };
}

function defaultWorkerLmsReadinessNote(authority: WorkerSessionAuthority): string {
  return `LMS readiness hardened by ${authority.userName}; retryable sync issues and ready classroom assignments were reconciled.`;
}

function lmsReadinessHardenedAuditMetadata(input: {
  completedChecklistItemIds: string[];
  integration: WorkerLmsIntegration;
  note: string;
  retriedRunIds: string[];
  syncedAssignmentIds: string[];
}): Record<string, number | string> {
  return {
    completedChecklistItems: input.completedChecklistItemIds.length,
    integrationId: input.integration.id,
    integrationName: input.integration.name,
    note: input.note,
    retriedRuns: input.retriedRunIds.length,
    syncedAssignments: input.syncedAssignmentIds.length
  };
}

async function workerLmsReadinessIntegration(input: {
  client: PostgresClientLike;
  requestBody: WorkerLmsReadinessHardeningInput;
  tenantUuid: string;
}): Promise<WorkerLmsIntegration> {
  const result = input.requestBody.integrationId
    ? await input.client.query(templateAssignmentRequestedLmsIntegrationSql, [
        input.tenantUuid,
        input.requestBody.integrationId
      ])
    : await input.client.query(templateAssignmentConnectedLmsIntegrationSql, [
        input.tenantUuid
      ]);
  const row = result.rows[0];

  if (!row) {
    throw assignmentLmsSyncPayloadError(
      input.requestBody.integrationId ? 404 : 409,
      input.requestBody.integrationId
        ? "lms_integration_not_found"
        : "connected_lms_integration_required"
    );
  }

  const integration = templateAssignmentLmsIntegrationFromRow(row);

  if (integration.status !== "connected") {
    throw assignmentLmsSyncPayloadError(409, "lms_integration_not_connected");
  }

  return integration;
}

async function readWorkerLmsSyncQueueInTransaction(input: {
  client: PostgresClientLike;
  tenantExternalKey: string;
  tenantUuid: string;
}): Promise<ReturnType<typeof buildLmsSyncQueueSummary>> {
  const result = await input.client.query(lmsSyncQueueReadModelSql, [input.tenantUuid]);

  return buildLmsSyncQueueSummary(
    result.rows.map((row) =>
      lmsSyncRunFromRow(lmsSyncRunRowFromQueryRow(row), input.tenantExternalKey)
    ),
    input.tenantExternalKey
  );
}

async function retryWorkerLmsReadinessRunInTransaction(input: {
  authority: WorkerSessionAuthority;
  client: PostgresClientLike;
  integration: WorkerLmsIntegration;
  now: Date;
  request: Request;
  requestId: string;
  row: LmsSyncRunRow & OperationalRecordDigestRow;
  tenantExternalKey: string;
  tenantUuid: string;
}): Promise<string> {
  const run = await retryableWorkerLmsSyncRunFromOperationalRow({
    row: input.row,
    runId: input.row.external_key,
    tenantExternalKey: input.tenantExternalKey
  });
  const assignmentResult = await input.client.query(assignmentLmsSyncAssignmentForUpdateSql, [
    input.tenantUuid,
    run.assignmentId
  ]);
  const assignmentRow = assignmentResult.rows[0];

  if (!assignmentRow) {
    throw assignmentLmsSyncPayloadError(404, "assignment_not_found");
  }

  const assignment = assignmentDeliveryAssignmentFromRow({
    row: assignmentRow,
    tenantExternalKey: input.tenantExternalKey
  });
  const classroomResult = await input.client.query(templateAssignmentClassroomForUpdateSql, [
    input.tenantUuid,
    assignment.classroomId
  ]);
  const classroomRow = classroomResult.rows[0];

  if (!classroomRow) {
    throw assignmentLmsSyncPayloadError(404, "classroom_not_found");
  }

  const classroom = templateAssignmentClassroomFromRow(classroomRow);

  assertAssignmentLmsSyncActorScope({
    authority: input.authority,
    classroom
  });

  const securityPolicyResult = await input.client.query(approvalSubmissionTenantPolicySql, [
    input.tenantUuid
  ]);
  const securityPolicy = templateAssignmentSecurityPolicy(
    securityPolicyResult.rows[0]?.settings
  );
  const nowIso = input.now.toISOString();
  const externalUrl = templateAssignmentLmsExternalUrl(run.assignmentId, input.integration)
    ?? `https://classroom.example.digentra.local/assignments/${run.assignmentId}`;
  const updatedAssignment = applyAssignmentLmsSync({
    assignment,
    classroom,
    externalUrl,
    integration: input.integration,
    now: nowIso,
    securityPolicy
  });
  const updateResult = await input.client.query(assignmentLmsSyncUpdateSql, [
    input.tenantUuid,
    run.assignmentId,
    updatedAssignment.status,
    updatedAssignment.deliveryStatus,
    assignmentLmsSyncSettings({
      assignment: updatedAssignment,
      row: assignmentRow
    }),
    nowIso
  ]);

  if (!updateResult.rows[0]) {
    throw new Error("lms_readiness_retry_assignment_update_failed");
  }

  const retriedRun = applyWorkerRetriedLmsSyncRun({
    assignment: updatedAssignment,
    authority: input.authority,
    externalUrl,
    integration: input.integration,
    now: nowIso,
    run
  });

  await upsertWorkerOperationalRecord({
    client: input.client,
    organizationUnitUuid: classroom.organizationUnitUuid ?? null,
    record: {
      completedAt: retriedRun.completedAt ?? null,
      dueAt: null,
      externalKey: retriedRun.id,
      occurredAt: retriedRun.completedAt ?? nowIso,
      orderIndex: 0,
      payload: { ...retriedRun },
      recordType: "lms_sync_run",
      relatedEntityId: updatedAssignment.id,
      relatedEntityType: "assignment",
      severity: null,
      startedAt: retriedRun.startedAt ?? null,
      status: retriedRun.status,
      title: `${updatedAssignment.title} LMS sync`
    },
    tenantUuid: input.tenantUuid
  });
  await appendWorkerAuditLogEntry({
    action: "assignment.lms_sync.retry",
    authority: input.authority,
    client: input.client,
    createdAt: input.now,
    entityId: run.assignmentId,
    entityType: "assignment",
    metadata: assignmentLmsSyncRetryAuditMetadata({
      integration: input.integration,
      nextAttempt: retriedRun.attempt,
      runId: run.id
    }),
    request: input.request,
    requestId: input.requestId,
    tenantExternalKey: input.tenantExternalKey,
    tenantUuid: input.tenantUuid
  });
  await appendWorkerAuditLogEntry({
    action: "assignment.lms_synced",
    authority: input.authority,
    client: input.client,
    createdAt: input.now,
    entityId: run.assignmentId,
    entityType: "assignment",
    metadata: assignmentLmsSyncedAuditMetadata({
      externalUrl,
      integration: input.integration
    }),
    request: input.request,
    requestId: input.requestId,
    tenantExternalKey: input.tenantExternalKey,
    tenantUuid: input.tenantUuid
  });

  return retriedRun.id;
}

async function syncWorkerLmsReadinessAssignmentInTransaction(input: {
  assignmentRow: QueryResultRow;
  authority: WorkerSessionAuthority;
  client: PostgresClientLike;
  integration: WorkerLmsIntegration;
  now: Date;
  request: Request;
  requestId: string;
  tenantExternalKey: string;
  tenantUuid: string;
}): Promise<string | undefined> {
  const assignment = assignmentDeliveryAssignmentFromRow({
    row: input.assignmentRow,
    tenantExternalKey: input.tenantExternalKey
  });

  if (assignment.lmsSyncStatus === "synced") {
    return undefined;
  }

  const classroomResult = await input.client.query(templateAssignmentClassroomForUpdateSql, [
    input.tenantUuid,
    assignment.classroomId
  ]);
  const classroomRow = classroomResult.rows[0];

  if (!classroomRow) {
    throw assignmentLmsSyncPayloadError(404, "classroom_not_found");
  }

  const classroom = templateAssignmentClassroomFromRow(classroomRow);

  assertAssignmentLmsSyncActorScope({
    authority: input.authority,
    classroom
  });

  const securityPolicyResult = await input.client.query(approvalSubmissionTenantPolicySql, [
    input.tenantUuid
  ]);
  const securityPolicy = templateAssignmentSecurityPolicy(
    securityPolicyResult.rows[0]?.settings
  );
  const nowIso = input.now.toISOString();
  const externalUrl = templateAssignmentLmsExternalUrl(assignment.id, input.integration)
    ?? `https://classroom.example.digentra.local/assignments/${assignment.id}`;
  const updatedAssignment = applyAssignmentLmsSync({
    assignment,
    classroom,
    externalUrl,
    integration: input.integration,
    now: nowIso,
    securityPolicy
  });
  const updateResult = await input.client.query(assignmentLmsSyncUpdateSql, [
    input.tenantUuid,
    assignment.id,
    updatedAssignment.status,
    updatedAssignment.deliveryStatus,
    assignmentLmsSyncSettings({
      assignment: updatedAssignment,
      row: input.assignmentRow
    }),
    nowIso
  ]);

  if (!updateResult.rows[0]) {
    throw new Error("lms_readiness_assignment_update_failed");
  }

  const lmsSyncRun = createWorkerAssignmentLmsSyncRun({
    assignment: updatedAssignment,
    authority: input.authority,
    classroom,
    externalUrl,
    integration: input.integration,
    now: nowIso,
    tenantExternalKey: input.tenantExternalKey
  });

  await upsertWorkerOperationalRecord({
    client: input.client,
    organizationUnitUuid: classroom.organizationUnitUuid ?? null,
    record: {
      completedAt: lmsSyncRun.completedAt ?? null,
      dueAt: null,
      externalKey: lmsSyncRun.id,
      occurredAt: lmsSyncRun.completedAt ?? nowIso,
      orderIndex: 0,
      payload: { ...lmsSyncRun },
      recordType: "lms_sync_run",
      relatedEntityId: updatedAssignment.id,
      relatedEntityType: "assignment",
      severity: null,
      startedAt: lmsSyncRun.startedAt ?? null,
      status: lmsSyncRun.status,
      title: `${updatedAssignment.title} LMS sync`
    },
    tenantUuid: input.tenantUuid
  });
  await appendWorkerAuditLogEntry({
    action: "assignment.lms_synced",
    authority: input.authority,
    client: input.client,
    createdAt: input.now,
    entityId: assignment.id,
    entityType: "assignment",
    metadata: assignmentLmsSyncedAuditMetadata({
      externalUrl,
      integration: input.integration
    }),
    request: input.request,
    requestId: input.requestId,
    tenantExternalKey: input.tenantExternalKey,
    tenantUuid: input.tenantUuid
  });

  return updatedAssignment.id;
}

async function hardenLmsReadinessInTransaction(input: {
  authority: WorkerSessionAuthority;
  client: PostgresClientLike;
  now: Date;
  request: Request;
  requestBody: WorkerLmsReadinessHardeningInput;
  requestId: string;
  tenantExternalKey: string;
  tenantUuid: string;
}): Promise<WorkerLmsReadinessHardeningResult> {
  const { authority, client, tenantUuid } = input;

  await assertWorkerPermission({
    client,
    permission: "implementation.manage",
    roles: authority.roles,
    tenantUuid
  });

  if (!canManageAllLaunchWorkOrdersForAuthority(authority)) {
    throw assignmentLmsSyncPayloadError(403, "lms_readiness_hardening_scope_denied");
  }

  if (
    input.requestBody.retryFailedRuns !== false ||
    input.requestBody.syncDeliveredAssignments !== false
  ) {
    await assertWorkerPermission({
      client,
      permission: "assignment.lms_sync",
      roles: authority.roles,
      tenantUuid
    });
  }

  const integration = await workerLmsReadinessIntegration({
    client,
    requestBody: input.requestBody,
    tenantUuid
  });
  const nowIso = input.now.toISOString();
  const note = input.requestBody.note?.trim() || defaultWorkerLmsReadinessNote(authority);
  const retriedRunIds: string[] = [];

  if (input.requestBody.retryFailedRuns !== false) {
    const retryResult = await client.query(lmsReadinessRetryableRunsForUpdateSql, [
      tenantUuid
    ]);

    for (const row of retryResult.rows) {
      retriedRunIds.push(
        await retryWorkerLmsReadinessRunInTransaction({
          authority,
          client,
          integration,
          now: input.now,
          request: input.request,
          requestId: input.requestId,
          row: lmsSyncRunOperationalRowFromQueryRow(row),
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        })
      );
    }
  }

  const syncedAssignmentIds: string[] = [];

  if (input.requestBody.syncDeliveredAssignments !== false) {
    const assignmentResult = await client.query(lmsReadinessAssignmentsForUpdateSql, [
      tenantUuid
    ]);

    for (const assignmentRow of assignmentResult.rows) {
      const syncedAssignmentId = await syncWorkerLmsReadinessAssignmentInTransaction({
        assignmentRow,
        authority,
        client,
        integration,
        now: input.now,
        request: input.request,
        requestId: input.requestId,
        tenantExternalKey: input.tenantExternalKey,
        tenantUuid
      });

      if (syncedAssignmentId) {
        syncedAssignmentIds.push(syncedAssignmentId);
      }
    }
  }

  const completedChecklistItemIds: string[] = [];

  if (input.requestBody.completeChecklist !== false) {
    const checklistResult = await client.query(launchReadinessChecklistItemsForUpdateSql, [
      tenantUuid
    ]);
    const checklistItems = await Promise.all(
      checklistResult.rows.map((row) =>
        implementationChecklistItemFromOperationalRow({
          row: row as ImplementationChecklistOperationalRow,
          tenantExternalKey: input.tenantExternalKey
        })
      )
    );

    for (const existingItem of checklistItems.filter((item) =>
      item.category === "lms" && item.status !== "completed"
    )) {
      const item = applyWorkerImplementationChecklistStatusUpdate({
        item: existingItem,
        now: nowIso,
        request: {
          status: "completed"
        }
      });

      await upsertWorkerOperationalRecord({
        client,
        record: workerImplementationChecklistRecordWrite({
          item,
          occurredAt: nowIso
        }),
        tenantUuid
      });
      await appendWorkerAuditLogEntry({
        action: "implementation.step.updated",
        authority,
        client,
        createdAt: input.now,
        entityId: item.id,
        entityType: "implementation_step",
        metadata: {
          ...implementationChecklistAuditMetadata(existingItem, { status: "completed" }),
          hardening: true
        },
        request: input.request,
        requestId: input.requestId,
        tenantExternalKey: input.tenantExternalKey,
        tenantUuid
      });
      completedChecklistItemIds.push(item.id);
    }
  }

  const lmsSyncQueue = await readWorkerLmsSyncQueueInTransaction({
    client,
    tenantExternalKey: input.tenantExternalKey,
    tenantUuid
  });
  const evidencePackets = await readPolicyReadinessEvidencePacketsInTransaction({
    authority,
    client,
    tenantExternalKey: input.tenantExternalKey,
    tenantUuid
  });

  await appendWorkerAuditLogEntry({
    action: "lms.readiness_hardened",
    authority,
    client,
    createdAt: input.now,
    entityId: input.tenantExternalKey,
    entityType: "enterprise",
    metadata: lmsReadinessHardenedAuditMetadata({
      completedChecklistItemIds,
      integration,
      note,
      retriedRunIds,
      syncedAssignmentIds
    }),
    request: input.request,
    requestId: input.requestId,
    tenantExternalKey: input.tenantExternalKey,
    tenantUuid
  });


  return {
    completedChecklistItemIds,
    integrationId: integration.id,
    lmsSyncQueue,
    retriedRunIds,
    syncedAssignmentIds,
    ...evidencePackets
  };
}

function templateAssignmentResourceInput(resource: GeneratedResource): Record<string, unknown> {
  const resourceType = templateAssignmentResourceType(resource);
  const subject = templateAssignmentSubject(resource);

  return {
    ...(isRecord(resource.input) ? resource.input : {}),
    gradeLevel: resource.gradeLevel,
    resourceType,
    subject,
    topic: nonEmptyString(resource.input?.topic) ?? resource.title
  };
}

function templateAssignmentResourceContent(input: {
  assignmentId: string;
  resource: GeneratedResource;
}): Record<string, unknown> {
  return {
    ...input.resource,
    id: input.resource.id,
    source: `assignment:${input.assignmentId}`,
    createdAt: input.resource.createdAt
  };
}

function templateAssignmentLmsExternalUrl(
  assignmentId: string,
  lmsIntegration?: WorkerLmsIntegration
): string | undefined {
  return lmsIntegration
    ? `https://classroom.example.digentra.local/assignments/${assignmentId}`
    : undefined;
}

function templateAssignmentResourceSafetyGate(input: {
  approvalStatus: ApprovalStatus;
  resource?: GeneratedResource;
}): {
  blockers: string[];
  recommendedActions: string[];
  warnings: string[];
} {
  const resource = input.resource;

  const governance = isRecord(resource?.governance) ? resource.governance : undefined;

  if (!resource || !governance) {
    return {
      blockers:
        input.approvalStatus === "approved"
          ? []
          : ["AI safety evaluation is missing; curriculum review is required before delivery."],
      recommendedActions: ["Submit the resource for curriculum review before student delivery."],
      warnings: ["Resource has no AI safety provenance metadata."]
    };
  }

  const resourceStatus = templateAssignmentResourceStatus(resource);
  const riskLevel = templateAssignmentResourceSafetyRiskLevel(resource);
  const flags = (Array.isArray(governance.flags) ? governance.flags : [])
    .filter(isRecord)
    .map((flag) => nonEmptyString(flag.message))
    .filter((flag): flag is string => Boolean(flag));

  if (resourceStatus === "blocked") {
    return {
      blockers: [
        `AI safety blocked this resource: ${flags[0] ?? "administrator review is required."}`
      ],
      recommendedActions: ["Revise the source prompt or create a safer replacement resource."],
      warnings: []
    };
  }

  if ((resourceStatus === "needs_review" || riskLevel === "high") && input.approvalStatus !== "approved") {
    return {
      blockers: [
        riskLevel === "high"
          ? "High-risk AI safety review is required before this resource can be delivered."
          : "AI safety review is required before this resource can be delivered."
      ],
      recommendedActions: ["Submit the resource for approval and wait for curriculum review."],
      warnings: flags
    };
  }

  return {
    blockers: [],
    recommendedActions: [],
    warnings: [
      ...(resourceStatus === "needs_review"
        ? ["AI safety flags were reviewed through the approval workflow."]
        : []),
      ...(riskLevel === "high"
        ? ["High-risk AI safety flags were approved and should be monitored."]
        : [])
    ]
  };
}

function computeWorkerTemplateAssignmentDeliveryReadiness(input: {
  assignmentDeliveryStatus: AssignmentDeliveryStatus;
  assignmentStatus: AssignmentStatus;
  approvalStatus: ApprovalStatus;
  classroom: WorkerTemplateAssignmentClassroom;
  dueAt: string;
  lmsIntegration?: WorkerLmsIntegration;
  lmsSyncStatus: AssignmentLmsSyncStatus;
  publishImmediately: boolean;
  resource?: GeneratedResource;
  securityPolicy: WorkerTemplateAssignmentSecurityPolicy;
}): WorkerAssignmentDeliveryReadiness {
  const blockers: string[] = [];
  const warnings: string[] = [];
  const recommendedActions: string[] = [];
  const resourceReady = Boolean(input.resource);
  const safetyGate = templateAssignmentResourceSafetyGate({
    approvalStatus: input.approvalStatus,
    resource: input.resource
  });
  const approvalReady =
    !input.securityPolicy.requireApprovalBeforeSharing ||
    input.approvalStatus === "approved";
  const lmsReady = input.lmsSyncStatus === "synced" || Boolean(input.lmsIntegration);
  const dueTime = Date.parse(input.dueAt);
  const dueDateReady = Number.isFinite(dueTime) && dueTime >= Date.now();

  if (!input.classroom.id) {
    blockers.push("Classroom is missing.");
  }

  if (input.classroom.organizationUnitStatus === "archived") {
    blockers.push("Classroom organization unit is archived.");
    recommendedActions.push("Move the classroom to an active organization unit before assigning.");
  }

  if (!resourceReady) {
    blockers.push("Attach a generated resource before delivery.");
    recommendedActions.push("Open the assignment draft and attach a classroom-ready resource.");
  }

  blockers.push(...safetyGate.blockers);
  warnings.push(...safetyGate.warnings);
  recommendedActions.push(...safetyGate.recommendedActions);

  if (!approvalReady) {
    blockers.push("Approved curriculum review is required before students can see this assignment.");
    recommendedActions.push("Submit or approve the resource before publishing.");
  }

  if (!input.securityPolicy.allowStudentSelfAccess) {
    blockers.push("Student self-access is disabled for this tenant.");
    recommendedActions.push("Enable student access in tenant security policy or deliver through LMS only.");
  }

  if (!dueDateReady) {
    blockers.push("Due date must be in the future before publishing.");
    recommendedActions.push("Set a future due date.");
  }

  if (!lmsReady) {
    warnings.push("LMS is not connected or synced.");
    recommendedActions.push("Connect or sync an LMS integration before classroom handoff.");
  }

  const studentDeliveryRequested = input.publishImmediately;
  const studentVisible = Boolean(!blockers.length && studentDeliveryRequested);
  const status =
    input.assignmentStatus === "closed" || input.assignmentDeliveryStatus === "closed"
      ? "closed"
      : blockers.length
        ? input.assignmentDeliveryStatus === "delivered"
          ? "blocked"
          : "not_ready"
        : studentVisible
          ? "delivered"
          : "ready";

  return {
    approvalReady,
    blockers,
    dueDateReady,
    lmsReady,
    recommendedActions: Array.from(new Set(recommendedActions)).slice(0, 5),
    resourceReady,
    status,
    studentVisible,
    warnings: Array.from(new Set(warnings))
  };
}

function templateVersionId(templateId: string, version: number): string {
  return `${templateId}_v${version}`;
}

function templateLineageAuditByAssignment(rows: QueryResultRow[]) {
  const byAssignment = new Map<string, {
    createdAt: string;
    sourceTemplateVersion?: number;
    sourceTemplateVersionId?: string;
    templateId: string;
  }>();

  for (const row of rows) {
    const audit = row as TemplateLineageAuditRow;
    const assignmentId = nonEmptyString(audit.assignment_id);
    const templateId = nonEmptyString(audit.entity_id);
    const createdAt = isoTimestamp(audit.created_at);
    const templateVersion = positiveIntegerFromOptional(audit.template_version);

    if (!assignmentId || !templateId || !createdAt) {
      continue;
    }

    byAssignment.set(assignmentId, {
      createdAt,
      ...(templateVersion ? { sourceTemplateVersion: templateVersion } : {}),
      ...(nonEmptyString(audit.template_version_id)
        ? { sourceTemplateVersionId: nonEmptyString(audit.template_version_id) }
        : {}),
      templateId
    });
  }

  return byAssignment;
}

function positiveIntegerFromOptional(value: unknown): number | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  return positiveIntegerValue(value, "template_lineage_optional_positive_integer");
}

function generatedResourceFromTemplateAssignmentRow(
  row: TemplateLineageAssignmentRow,
  tenantExternalKey: string
): GeneratedResource | undefined {
  if (!nonEmptyString(row.resource_external_key)) {
    return undefined;
  }

  return generatedResourceFromRow(
    {
      content: row.resource_content,
      created_at: row.resource_created_at,
      external_key: row.resource_external_key,
      governance: row.resource_governance,
      grade_level: row.resource_grade_level,
      input: row.resource_input,
      resource_type: row.resource_type,
      subject: row.resource_subject,
      tenant_external_key: tenantExternalKey,
      title: row.resource_title,
      updated_at: row.resource_created_at
    },
    tenantExternalKey
  );
}

function templateAssignmentLineageItemFromRow(input: {
  auditByAssignment: Map<string, {
    createdAt: string;
    sourceTemplateVersion?: number;
    sourceTemplateVersionId?: string;
    templateId: string;
  }>;
  row: QueryResultRow;
  tenantExternalKey: string;
  templateId: string;
}): WorkerTemplateAssignmentLineageItem | undefined {
  const row = input.row as TemplateLineageAssignmentRow;
  const settings = isRecord(row.settings) ? row.settings : {};
  const legacyAssignment = isRecord(settings.legacyAssignment) ? settings.legacyAssignment : {};
  const assignmentId = requiredGeneratedResourceText(
    row.external_key,
    "template_lineage_assignment_id"
  );
  const auditLineage = input.auditByAssignment.get(assignmentId);
  const sourceTemplateId = nonEmptyString(legacyAssignment.sourceTemplateId);

  if (sourceTemplateId !== input.templateId && auditLineage?.templateId !== input.templateId) {
    return undefined;
  }

  const resource = generatedResourceFromTemplateAssignmentRow(row, input.tenantExternalKey);
  const lms = isRecord(settings.lms) ? settings.lms : {};
  const lmsSyncStatus = optionalSetValue(
    lms.status ?? legacyAssignment.lmsSyncStatus,
    assignmentLmsSyncStatuses,
    "invalid_template_lineage_lms_sync_status"
  );
  const sourceTemplateVersion =
    positiveIntegerFromOptional(legacyAssignment.sourceTemplateVersion) ??
    auditLineage?.sourceTemplateVersion;
  const sourceTemplateVersionId =
    nonEmptyString(legacyAssignment.sourceTemplateVersionId) ??
    auditLineage?.sourceTemplateVersionId;

  return {
    assignmentId,
    title: requiredGeneratedResourceText(row.title, "template_lineage_assignment_title"),
    classroomId: requiredGeneratedResourceText(
      settings.classroomId ?? legacyAssignment.classroomId ?? row.classroom_external_key,
      "template_lineage_assignment_classroom"
    ),
    classroomName: nonEmptyString(row.classroom_name),
    teacherName: nonEmptyString(row.teacher_name),
    dueAt: requiredIsoTimestamp(row.due_at, "template_lineage_assignment_due_at"),
    status: requiredSetValue(
      row.status,
      assignmentStatuses,
      "invalid_template_lineage_assignment_status"
    ),
    deliveryStatus: requiredSetValue(
      row.delivery_status,
      assignmentDeliveryStatuses,
      "invalid_template_lineage_assignment_delivery_status"
    ),
    studentVisible: booleanValue(settings.studentVisible ?? legacyAssignment.studentVisible, false),
    ...(sourceTemplateVersion ? { sourceTemplateVersion } : {}),
    ...(sourceTemplateVersionId ? { sourceTemplateVersionId } : {}),
    ...(lmsSyncStatus ? { lmsSyncStatus } : {}),
    createdAt: auditLineage?.createdAt ?? resource?.createdAt ?? isoTimestamp(row.created_at)
  };
}

function buildWorkerTemplateLineageReport(input: {
  assignmentRows: QueryResultRow[];
  auditRows: QueryResultRow[];
  generatedAt: string;
  template: WorkerTemplateLibraryItem & { organizationUnitParentId?: string };
  tenantExternalKey: string;
}): WorkerTemplateLineageReport {
  const auditByAssignment = templateLineageAuditByAssignment(input.auditRows);
  const assignments = input.assignmentRows
    .map((row) =>
      templateAssignmentLineageItemFromRow({
        auditByAssignment,
        row,
        tenantExternalKey: input.tenantExternalKey,
        templateId: input.template.id
      })
    )
    .filter((item): item is WorkerTemplateAssignmentLineageItem => Boolean(item))
    .sort((first, second) => {
      const firstTime = first.createdAt ? Date.parse(first.createdAt) : 0;
      const secondTime = second.createdAt ? Date.parse(second.createdAt) : 0;

      return secondTime - firstTime;
    });
  const versionMap = new Map<string, WorkerTemplateVersionSnapshot>();

  [
    currentTemplateVersionSnapshot(input.template, input.generatedAt),
    ...(input.template.versionHistory ?? [])
  ].forEach((version) => {
    versionMap.set(version.id, version);
  });

  const versions = Array.from(versionMap.values()).sort(
    (first, second) => second.version - first.version
  );
  const latestAssignmentAt = assignments
    .map((assignment) => assignment.createdAt)
    .filter((value): value is string => Boolean(value))
    .sort()
    .at(-1);
  const { organizationUnitParentId: _organizationUnitParentId, ...template } = input.template;

  return {
    tenantId: input.tenantExternalKey,
    generatedAt: input.generatedAt,
    template,
    versions,
    assignments,
    totalAssignments: assignments.length,
    latestAssignmentAt,
    rollbackAvailable: Boolean(input.template.versionHistory?.length)
  };
}

function studentRowFromQueryRow(row: QueryResultRow): StudentAssignmentsStudentRow {
  const student = row as StudentAssignmentsStudentRow;

  return {
    classroom_external_key: nonEmptyString(student.classroom_external_key) ?? null,
    classroom_name: nonEmptyString(student.classroom_name) ?? null,
    organization_unit_external_key: nonEmptyString(student.organization_unit_external_key) ?? null,
    status: nonEmptyString(student.status) ?? null,
    student_external_key: nonEmptyString(student.student_external_key) ?? null,
    student_name: nonEmptyString(student.student_name) ?? null,
    teacher_external_key: nonEmptyString(student.teacher_external_key) ?? null
  };
}

function assertWorkerStudentAssignmentScope(input: {
  authority: WorkerSessionAuthority;
  student: StudentAssignmentsStudentRow;
  studentId: string;
}) {
  if (input.authority.roles.includes("student") && input.authority.userExternalKey !== input.studentId) {
    throw new WorkerAuthorizationError(403, "student_assignments_scope_denied");
  }

  if (input.authority.roles.some((role) => tenantWideTemplateRoles.has(role as EnterpriseRole))) {
    return;
  }

  if (input.authority.roles.includes("student")) {
    return;
  }

  if (input.student.teacher_external_key === input.authority.userExternalKey) {
    return;
  }

  if (
    input.authority.organizationUnitId &&
    input.student.organization_unit_external_key === input.authority.organizationUnitId
  ) {
    return;
  }

  throw new WorkerAuthorizationError(403, "student_assignments_scope_denied");
}

function generatedResourceFromStudentAssignmentRow(
  row: StudentAssignmentRow,
  tenantExternalKey: string
): GeneratedResource | undefined {
  if (!nonEmptyString(row.resource_external_key)) {
    return undefined;
  }

  return generatedResourceFromRow(
    {
      content: row.resource_content,
      created_at: row.resource_created_at,
      external_key: row.resource_external_key,
      governance: row.resource_governance,
      grade_level: row.resource_grade_level,
      input: row.resource_input,
      resource_type: row.resource_type,
      subject: row.resource_subject,
      tenant_external_key: tenantExternalKey,
      title: row.resource_title,
      updated_at: row.resource_created_at
    },
    tenantExternalKey
  );
}

function workerAuditActorRoles(roles: string[]): string[] {
  return roles
    .filter((role): role is EnterpriseRole => enterpriseRoles.has(role as EnterpriseRole))
    .sort((left, right) => left.localeCompare(right));
}

function boundedAuditRequestId(requestId: string): string {
  return requestId.trim().slice(0, 160) || crypto.randomUUID();
}

function requestIpAddressForAudit(request: Request): string | null {
  const candidate =
    request.headers.get("CF-Connecting-IP") ??
    request.headers.get("X-Real-IP") ??
    request.headers.get("X-Forwarded-For")?.split(",")[0];
  const trimmed = candidate?.trim();

  return trimmed && trimmed.length <= 64 ? trimmed : null;
}

function requestUserAgentForAudit(request: Request): string | null {
  const userAgent = request.headers.get("User-Agent")?.trim();

  return userAgent ? userAgent.slice(0, 512) : null;
}

async function appendWorkerAuditLogEntry(input: {
  action: string;
  authority: WorkerAuditAuthority;
  client: PostgresClientLike;
  createdAt: Date;
  entityId: string;
  entityType: string;
  metadata: Record<string, string | number | boolean | null>;
  request: Request;
  requestId: string;
  tenantExternalKey: string;
  tenantUuid: string;
}): Promise<ReturnType<typeof auditEntryFromRow>> {
  const metadata = sortAuditMetadata(input.metadata) ?? {};
  const requestId = boundedAuditRequestId(input.requestId);
  const externalKeyHash = await sha256Hex([
    input.tenantExternalKey,
    input.entityType,
    input.entityId,
    input.action,
    requestId
  ].join(":"));
  const externalKey = `worker_audit_${input.action.replaceAll(".", "_")}_${externalKeyHash.slice(0, 32)}`;
  const previousHashResult = await input.client.query(latestAuditHashForUpdateSql, [
    input.tenantUuid
  ]);
  const previousHash = nonEmptyString(previousHashResult.rows[0]?.hash) ?? "GENESIS";
  const createdAt = input.createdAt.toISOString();
  const auditEntry = {
    id: externalKey,
    tenantId: input.tenantExternalKey,
    requestId,
    actorId: input.authority.userExternalKey,
    actorName: input.authority.userName,
    actorRoles: workerAuditActorRoles(input.authority.roles),
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    createdAt,
    ipAddress: requestIpAddressForAudit(input.request) ?? undefined,
    userAgent: requestUserAgentForAudit(input.request) ?? undefined,
    metadata,
    previousHash
  };
  const hash = await sha256Hex(JSON.stringify(auditEntry));

  await input.client.query(workerAuditLogInsertSql, [
    await workerLegacyIdToUuid("enterprise_audit_log", externalKey),
    input.tenantUuid,
    externalKey,
    input.authority.userUuid ?? null,
    requestId,
    input.action,
    input.entityType,
    input.entityId,
    auditEntry.ipAddress ?? null,
    auditEntry.userAgent ?? null,
    metadata,
    previousHash,
    hash,
    createdAt
  ]);

  return {
    ...auditEntry,
    hash
  };
}



function invitationRowText(value: unknown, authorityName: string, maxLength = 320): string {
  const text = nonEmptyString(value);

  if (!text || text.length > maxLength) {
    throw new WorkerAuthorizationError(409, `${authorityName}_invalid`);
  }

  return text;
}

function invitationRowOptionalText(
  value: unknown,
  authorityName: string,
  maxLength = 320
): string | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }

  return invitationRowText(value, authorityName, maxLength);
}

function invitationRowIso(value: unknown, authorityName: string): string {
  const timestamp = isoTimestamp(value);

  if (!timestamp) {
    throw new WorkerAuthorizationError(409, `${authorityName}_invalid`);
  }

  return timestamp;
}

function invitationRowOptionalIso(value: unknown, authorityName: string): string | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }

  return invitationRowIso(value, authorityName);
}


function invitationRoles(value: unknown): EnterpriseRole[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 4) {
    throw new WorkerAuthorizationError(409, "invitation_roles_invalid");
  }

  const roles = value.map((role) => {
    const candidate = nonEmptyString(role);

    if (!candidate || !workerEnterpriseInvitationRoles.has(candidate as EnterpriseRole)) {
      throw new WorkerAuthorizationError(409, "invitation_roles_invalid");
    }

    return candidate as EnterpriseRole;
  });

  return Array.from(new Set(roles));
}

function invitationMetadata(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new WorkerAuthorizationError(409, "invitation_metadata_invalid");
  }

  assertNoOutboxSecretFields(value, () => new WorkerAuthorizationError(409, "invitation_metadata_invalid"));

  return value;
}




function workerInvitationOrganizationUnitFromRow(
  row: QueryResultRow | undefined
): WorkerInvitationOrganizationUnit | undefined {
  if (!row) {
    return undefined;
  }

  return {
    externalKey: invitationRowText(row.external_key, "invitation_organization_unit_external_key", 160),
    name: invitationRowText(row.name, "invitation_organization_unit_name", 160),
    status: invitationRowText(row.status, "invitation_organization_unit_status", 80),
    type: invitationRowText(row.type, "invitation_organization_unit_type", 80),
    uuid: invitationRowText(row.organization_unit_uuid, "invitation_organization_unit_uuid", 80)
  };
}

function invitationExistingStaffStatus(value: unknown): WorkerInvitationExistingStaff["status"] {
  const status = nonEmptyString(value);

  if (!status || !workerInvitationStaffStatuses.has(status as WorkerInvitationExistingStaff["status"])) {
    throw new WorkerAuthorizationError(409, "invitation_staff_status_invalid");
  }

  return status as WorkerInvitationExistingStaff["status"];
}

function workerInvitationExistingStaffFromRow(
  row: QueryResultRow | undefined
): WorkerInvitationExistingStaff | undefined {
  if (!row) {
    return undefined;
  }

  const metadata = invitationMetadata(row.metadata);
  const organizationUnitId = invitationRowOptionalText(
    row.organization_unit_external_key,
    "invitation_staff_organization_unit_id",
    160
  );

  return {
    createdAt: invitationRowIso(row.created_at, "invitation_staff_created_at"),
    email: invitationRowText(row.email, "invitation_staff_email", 320),
    externalKey: invitationRowText(row.external_key, "invitation_staff_external_key", 160),
    metadata,
    name: invitationRowText(row.name, "invitation_staff_name", 120),
    ...(organizationUnitId ? { organizationUnitId } : {}),
    roles: invitationRoles(row.roles),
    status: invitationExistingStaffStatus(row.status),
    userUuid: invitationRowText(row.user_uuid, "invitation_staff_uuid", 80)
  };
}

function generatedWorkerInvitedTeacherExternalKey(now: Date): string {
  return `teacher_${now.getTime()}_${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
}

function assertWorkerInvitationOrganizationUnitAllowed(input: {
  requestedOrganizationUnitId?: string;
  organizationUnit: WorkerInvitationOrganizationUnit | undefined;
}): WorkerInvitationOrganizationUnit | undefined {
  if (!input.organizationUnit) {
    if (input.requestedOrganizationUnitId) {
      throw new WorkerAuthorizationError(404, "organization_unit_not_found");
    }

    return undefined;
  }

  if (input.organizationUnit.status === "archived") {
    throw new WorkerAuthorizationError(409, "organization_unit_archived");
  }

  return input.organizationUnit;
}

function assertWorkerInvitationEmailDomain(input: {
  email: string;
  tenantProfile: EnterpriseTenantProcurementProfile;
}): void {
  const domain = input.email.split("@")[1]?.toLowerCase();

  if (
    domain &&
    input.tenantProfile.allowedEmailDomains.length &&
    !input.tenantProfile.allowedEmailDomains.includes(domain)
  ) {
    throw new WorkerAuthorizationError(403, "invitation_email_domain_not_allowed");
  }
}


function assertWorkerInvitationSeatCapacity(input: {
  additionalSeats: number;
  organizationUnitId?: string;
  planUsage: WorkerPlanUsageSnapshot;
}): void {
  if (input.additionalSeats <= 0) {
    return;
  }

  const projectedTenantSeats = input.planUsage.teacherSeatsUsed + input.additionalSeats;

  if (projectedTenantSeats > input.planUsage.teacherSeatLimit) {
    throw new WorkerAuthorizationError(409, "teacher_seat_limit_reached");
  }

  const organizationUsage = input.organizationUnitId
    ? input.planUsage.organizationUsage.find(
        (usage) => usage.organizationUnitId === input.organizationUnitId
      )
    : undefined;

  if (!organizationUsage) {
    return;
  }

  const projectedOrganizationSeats =
    organizationUsage.teacherSeatsUsed + input.additionalSeats;

  if (projectedOrganizationSeats > organizationUsage.teacherSeatLimit) {
    throw new WorkerAuthorizationError(409, "organization_teacher_seat_limit_reached");
  }
}





function requestIpAddressForSession(request: Request): string | null {
  const ipAddress = requestIpAddressForAudit(request);

  return ipAddress && /^[0-9A-Fa-f:.]+$/.test(ipAddress) ? ipAddress : null;
}

function userRoleFromRow(row: QueryResultRow): EnterpriseRole {
  const role = nonEmptyString(row.role);

  if (!role || !enterpriseRoles.has(role as EnterpriseRole)) {
    throw new Error("user_role_authority_invalid");
  }

  return role as EnterpriseRole;
}



function applyWorkerPolicyViolationStatusUpdate(input: {
  actorName: string;
  now: string;
  request: WorkerPolicyViolationStatusInput;
  violation: WorkerPolicyViolation;
}): WorkerPolicyViolation {
  if (input.violation.status === "resolved") {
    throw new WorkerAuthorizationError(409, "policy_violation_not_updateable");
  }

  return {
    ...input.violation,
    acknowledgedAt:
      input.request.status === "acknowledged" ? input.now : input.violation.acknowledgedAt,
    acknowledgedBy:
      input.request.status === "acknowledged" ? input.actorName : input.violation.acknowledgedBy,
    resolutionNote:
      input.request.status === "resolved"
        ? input.request.resolutionNote?.trim()
        : input.violation.resolutionNote,
    resolvedAt: input.request.status === "resolved" ? input.now : input.violation.resolvedAt,
    resolvedBy: input.request.status === "resolved" ? input.actorName : input.violation.resolvedBy,
    status: input.request.status
  };
}

function workerPolicyViolationRecordWrite(input: {
  occurredAt: string;
  violation: WorkerPolicyViolation;
}): WorkerOperationalRecordWrite {
  return {
    externalKey: input.violation.id,
    occurredAt: input.occurredAt,
    orderIndex: 0,
    payload: input.violation,
    recordType: "policy_violation",
    relatedEntityId: input.violation.entityId ?? null,
    relatedEntityType: input.violation.entityType,
    severity: input.violation.severity,
    status: input.violation.status,
    title: `Policy violation ${input.violation.id}`
  };
}

function policyViolationStatusAuditAction(
  request: WorkerPolicyViolationStatusInput
): string {
  return request.status === "resolved"
    ? "policy.violation.resolved"
    : "policy.violation.acknowledged";
}

function policyViolationStatusAuditMetadata(input: {
  request: WorkerPolicyViolationStatusInput;
  violation: WorkerPolicyViolation;
}): Record<string, string | number | boolean | null> {
  return {
    action: input.violation.action,
    resolutionNote: input.request.resolutionNote?.trim() || null,
    severity: input.violation.severity,
    status: input.request.status
  };
}

function policyViolationWorkOrderUnit(input: {
  authority: WorkerSessionAuthority;
  organizationUnits: WorkerOrganizationUnit[];
  violation: WorkerPolicyViolation;
}): WorkerOrganizationUnit {
  const entityUnit =
    input.violation.entityType === "organization_unit" && input.violation.entityId
      ? input.organizationUnits.find((unit) => unit.id === input.violation.entityId)
      : undefined;
  const actorUnit = input.authority.organizationUnitId
    ? input.organizationUnits.find((unit) => unit.id === input.authority.organizationUnitId)
    : undefined;
  const districtUnit = input.organizationUnits.find((unit) => unit.type === "district");
  const fallbackUnit = input.organizationUnits[0];
  const unit = entityUnit ?? actorUnit ?? districtUnit ?? fallbackUnit;

  if (!unit) {
    throw new WorkerAuthorizationError(409, "policy_violation_work_order_scope_not_configured");
  }

  return unit;
}

function policyViolationWorkOrderPriority(
  severity: PolicySeverity
): LaunchWorkOrderPriority {
  return severity === "critical"
    ? "urgent"
    : severity === "warning"
      ? "high"
      : "normal";
}

function policyViolationWorkOrderDueAt(input: {
  nowMs: number;
  priority: LaunchWorkOrderPriority;
}): string {
  const dueHours = input.priority === "urgent"
    ? 24
    : input.priority === "high"
      ? 48
      : 72;

  return new Date(input.nowMs + dueHours * 60 * 60 * 1000).toISOString();
}

function buildWorkerPolicyViolationWorkOrder(input: {
  authority: WorkerSessionAuthority;
  note?: string;
  now: string;
  organizationUnits: WorkerOrganizationUnit[];
  tenantExternalKey: string;
  violation: WorkerPolicyViolation;
}): LaunchWorkOrder {
  const unit = policyViolationWorkOrderUnit({
    authority: input.authority,
    organizationUnits: input.organizationUnits,
    violation: input.violation
  });
  const priority = policyViolationWorkOrderPriority(input.violation.severity);
  const reason =
    input.violation.reasons.join(" ") || "Policy violation requires administrator review.";
  const nowMs = timestampMs(input.now) ?? Date.now();
  const notificationId = `notification_policy_remediation_${input.violation.id}_${nowMs}_${crypto.randomUUID().slice(0, 8)}`;

  return {
    category: "policy_remediation",
    createdAt: input.now,
    description: input.note?.trim()
      ? `${input.note.trim()} ${reason}`
      : `${reason} Actor: ${input.violation.actorName}. Entity: ${input.violation.entityType}${input.violation.entityId ? ` ${input.violation.entityId}` : ""}.`,
    dueAt: policyViolationWorkOrderDueAt({
      nowMs,
      priority
    }),
    id: `launch_work_order_policy_${input.violation.id}_${nowMs}_${crypto.randomUUID().slice(0, 8)}`,
    organizationUnitId: unit.id,
    organizationUnitName: unit.name,
    ownerName: input.authority.userName,
    ownerUserId: input.authority.userExternalKey,
    priority,
    sourceNotificationId: notificationId,
    sourcePolicyViolationId: input.violation.id,
    status: "open",
    tenantId: input.tenantExternalKey,
    title: `Remediate policy violation: ${input.violation.action}`,
    updatedAt: input.now
  };
}

function workerPolicyViolationWorkOrderNotification(input: {
  now: string;
  tenantExternalKey: string;
  workOrder: LaunchWorkOrder;
}): WorkerAdminNotification {
  return {
    category: "security",
    createdAt: input.now,
    entityId: input.workOrder.id,
    entityType: "launch_work_order",
    id: input.workOrder.sourceNotificationId ??
      `notification_policy_remediation_${input.workOrder.id}`,
    message: input.workOrder.description,
    severity: input.workOrder.priority === "urgent" ? "critical" : "warning",
    status: "unread",
    tenantId: input.tenantExternalKey,
    title: input.workOrder.title
  };
}

function selectWorkerPolicyViolationsForWorkOrders(input: {
  existingWorkOrders: LaunchWorkOrder[];
  requestedViolationIds?: Set<string>;
  violations: WorkerPolicyViolation[];
}): {
  skippedViolationIds: string[];
  violationsToCreate: WorkerPolicyViolation[];
} {
  const requestedViolationIds = input.requestedViolationIds ?? new Set<string>();
  const openViolations = input.violations.filter(
    (violation) =>
      violation.status === "open" &&
      (!requestedViolationIds.size || requestedViolationIds.has(violation.id))
  );
  const activeViolationWorkOrderIds = new Set(
    input.existingWorkOrders
      .filter((workOrder) => workOrder.status !== "completed" && workOrder.sourcePolicyViolationId)
      .map((workOrder) => workOrder.sourcePolicyViolationId)
  );

  return {
    skippedViolationIds: openViolations
      .filter((violation) => activeViolationWorkOrderIds.has(violation.id))
      .map((violation) => violation.id),
    violationsToCreate: openViolations.filter(
      (violation) => !activeViolationWorkOrderIds.has(violation.id)
    )
  };
}

function policyViolationWorkOrdersCreatedAuditMetadata(input: {
  skippedViolationIds: string[];
  violationsToCreate: WorkerPolicyViolation[];
  workOrders: LaunchWorkOrder[];
}): Record<string, string | number | boolean | null> {
  return {
    created: input.workOrders.length,
    skipped: input.skippedViolationIds.length,
    violationIds: input.violationsToCreate.map((violation) => violation.id).join(",")
  };
}

function policyViolationWorkOrderCreatedAuditMetadata(
  workOrder: LaunchWorkOrder
): Record<string, string | number | boolean | null> {
  return {
    category: workOrder.category,
    dueAt: workOrder.dueAt,
    priority: workOrder.priority,
    sourcePolicyViolationId: workOrder.sourcePolicyViolationId ?? null,
    status: workOrder.status
  };
}

function workerLaunchApprovalWorkOrderCategory(
  requirement: WorkerLaunchApprovalGateRequirement
): LaunchWorkOrderCategory {
  if (requirement.id === "launch_blockers_clear") {
    return "review_triage";
  }

  if (requirement.id === "tenant_activation") {
    return "unit_activation";
  }

  return "evidence_handoff";
}

function launchApprovalWorkOrderUnit(input: {
  authority: WorkerSessionAuthority;
  organizationUnits: WorkerOrganizationUnit[];
}): WorkerOrganizationUnit {
  const actorUnit = input.authority.organizationUnitId
    ? input.organizationUnits.find((unit) => unit.id === input.authority.organizationUnitId)
    : undefined;
  const districtUnit = input.organizationUnits.find((unit) => unit.type === "district");
  const fallbackUnit = input.organizationUnits[0];
  const unit = actorUnit ?? districtUnit ?? fallbackUnit;

  if (!unit) {
    throw new WorkerAuthorizationError(409, "launch_approval_work_order_scope_not_configured");
  }

  return unit;
}

function selectWorkerLaunchApprovalRequirementsForWorkOrders(input: {
  existingWorkOrders: LaunchWorkOrder[];
  requirements: WorkerLaunchApprovalGateRequirement[];
}): {
  requirementsToCreate: WorkerLaunchApprovalGateRequirement[];
  skippedRequirementIds: string[];
  unmetRequirements: WorkerLaunchApprovalGateRequirement[];
} {
  const activeApprovalRequirementWorkOrderIds = new Set(
    input.existingWorkOrders
      .filter((workOrder) => workOrder.status !== "completed" && workOrder.sourceApprovalRequirementId)
      .map((workOrder) => workOrder.sourceApprovalRequirementId)
  );
  const unmetRequirements = input.requirements.filter((requirement) => requirement.status !== "met");

  return {
    requirementsToCreate: unmetRequirements.filter(
      (requirement) => !activeApprovalRequirementWorkOrderIds.has(requirement.id)
    ),
    skippedRequirementIds: unmetRequirements
      .filter((requirement) => activeApprovalRequirementWorkOrderIds.has(requirement.id))
      .map((requirement) => requirement.id),
    unmetRequirements
  };
}

function buildWorkerLaunchApprovalRequirementWorkOrder(input: {
  authority: WorkerSessionAuthority;
  note?: string;
  now: string;
  nowMs: number;
  organizationUnits: WorkerOrganizationUnit[];
  requirement: WorkerLaunchApprovalGateRequirement;
  tenantExternalKey: string;
}): LaunchWorkOrder {
  const unit = launchApprovalWorkOrderUnit({
    authority: input.authority,
    organizationUnits: input.organizationUnits
  });
  const priority: LaunchWorkOrderPriority =
    input.requirement.status === "blocked" ? "urgent" : "high";
  const dueHours = priority === "urgent" ? 24 : 48;
  const notificationId = `notification_launch_approval_${input.requirement.id}_${input.nowMs}_${crypto.randomUUID().slice(0, 8)}`;

  return {
    category: workerLaunchApprovalWorkOrderCategory(input.requirement),
    createdAt: input.now,
    description: input.note?.trim()
      ? `${input.note.trim()} ${input.requirement.message}`
      : input.requirement.evidence
        ? `${input.requirement.message} Evidence: ${input.requirement.evidence}`
        : input.requirement.message,
    dueAt: new Date(input.nowMs + dueHours * 60 * 60 * 1000).toISOString(),
    id: `launch_work_order_approval_${input.requirement.id}_${input.nowMs}_${crypto.randomUUID().slice(0, 8)}`,
    organizationUnitId: unit.id,
    organizationUnitName: unit.name,
    ownerName: input.authority.userName,
    ownerUserId: input.authority.userExternalKey,
    priority,
    sourceApprovalRequirementId: input.requirement.id,
    sourceNotificationId: notificationId,
    status: "open",
    tenantId: input.tenantExternalKey,
    title: `Resolve approval gate: ${input.requirement.label}`,
    updatedAt: input.now
  };
}

function workerLaunchApprovalWorkOrderNotification(input: {
  now: string;
  tenantExternalKey: string;
  workOrder: LaunchWorkOrder;
}): WorkerAdminNotification {
  return {
    category: "launch_readiness",
    createdAt: input.now,
    entityId: input.workOrder.id,
    entityType: "launch_work_order",
    id: input.workOrder.sourceNotificationId ??
      `notification_launch_approval_${input.workOrder.id}`,
    message: input.workOrder.description,
    severity: input.workOrder.priority === "urgent" ? "critical" : "warning",
    status: "unread",
    tenantId: input.tenantExternalKey,
    title: input.workOrder.title
  };
}

function launchApprovalWorkOrdersCreatedAuditMetadata(input: {
  approvalGateStatus: string;
  requirementsToCreate: WorkerLaunchApprovalGateRequirement[];
  skippedRequirementIds: string[];
  workOrders: LaunchWorkOrder[];
}): Record<string, string | number | boolean | null> {
  return {
    approvalGateStatus: input.approvalGateStatus,
    created: input.workOrders.length,
    requirementIds: input.requirementsToCreate.map((requirement) => requirement.id).join(","),
    skipped: input.skippedRequirementIds.length
  };
}

function launchApprovalWorkOrderCreatedAuditMetadata(
  workOrder: LaunchWorkOrder
): Record<string, string | number | boolean | null> {
  return {
    category: workOrder.category,
    dueAt: workOrder.dueAt,
    priority: workOrder.priority,
    sourceApprovalRequirementId: workOrder.sourceApprovalRequirementId ?? null,
    status: workOrder.status
  };
}

function workerLaunchReadinessBlockedCheckTitles(
  readiness: LaunchReadinessReport
): string[] {
  return readiness.checks
    .filter((check) => check.blocking && check.status === "blocked")
    .map((check) => check.title);
}

function workerLaunchReadinessWarningCheckTitles(
  readiness: LaunchReadinessReport
): string[] {
  return readiness.checks
    .filter((check) => check.status === "warning")
    .map((check) => check.title);
}

function tenantLaunchBlockedAuditMetadata(input: {
  blockedChecks: string[];
  readiness: LaunchReadinessReport;
}): Record<string, string | number | boolean | null> {
  return {
    blockedChecks: input.blockedChecks.slice(0, 5).join("; "),
    blockers: input.readiness.blockers,
    warnings: input.readiness.warnings
  };
}

function tenantLaunchWarningAcknowledgementAuditMetadata(input: {
  readiness: LaunchReadinessReport;
  warningChecks: string[];
}): Record<string, string | number | boolean | null> {
  return {
    warningChecks: input.warningChecks.slice(0, 5).join("; "),
    warnings: input.readiness.warnings
  };
}

function tenantLaunchCriticalRiskBlockedAuditMetadata(input: {
  criticalRisks: number;
  remediationActions: number;
  readiness: LaunchReadinessReport;
}): Record<string, string | number | boolean | null> {
  return {
    approvalGateStatus: "blocked",
    blockedChecks: "Critical enterprise risks require remediation evidence.",
    blockers: input.readiness.blockers,
    criticalRisks: input.criticalRisks,
    remediationActions: input.remediationActions,
    warnings: input.readiness.warnings
  };
}

function tenantLaunchActivatedAuditMetadata(input: {
  acknowledgeWarnings?: boolean;
  criticalRisks: number;
  readiness: LaunchReadinessReport;
  remediationActions: number;
  warningChecks: string[];
}): Record<string, string | number | boolean | null> {
  return {
    completedRequiredSteps: input.readiness.completedRequiredSteps,
    criticalRisks: input.criticalRisks,
    remediationActions: input.remediationActions,
    requiredSteps: input.readiness.requiredSteps,
    warningChecks: input.warningChecks.slice(0, 5).join("; "),
    warnings: input.readiness.warnings,
    warningsAcknowledged: Boolean(input.acknowledgeWarnings)
  };
}

function tenantLaunchSignOffAuditMetadata(input: {
  packet: WorkerLaunchEvidencePacket;
  requestBody: WorkerTenantLaunchSignOffInput;
}): Record<string, string | number | boolean | null> {
  return {
    approvalGateStatus: input.packet.approvalGate.status,
    blockers: input.packet.launchReadiness.blockers,
    criticalRisks: input.packet.approvalGate.criticalRisks,
    criticalRisksAcknowledged: Boolean(input.requestBody.acknowledgeCriticalRisks),
    lifecycleStage: "adoption",
    note: input.requestBody.note ?? null,
    remediationActions: input.packet.approvalGate.remediationActions,
    warnings: input.packet.approvalGate.warnings,
    warningsAcknowledged: input.requestBody.acknowledgeWarnings
  };
}

async function commitTenantLaunchGateAuditAndReject(input: {
  action: "tenant.launch.blocked" | "tenant.launch.warning_acknowledgement_required";
  authority: WorkerSessionAuthority;
  client: PostgresClientLike;
  code: string;
  createdAt: Date;
  entityId: string;
  metadata: Record<string, string | number | boolean | null>;
  request: Request;
  requestId: string;
  tenantExternalKey: string;
  tenantUuid: string;
}): Promise<never> {
  await appendWorkerAuditLogEntry({
    action: input.action,
    authority: input.authority,
    client: input.client,
    createdAt: input.createdAt,
    entityId: input.entityId,
    entityType: "enterprise",
    metadata: input.metadata,
    request: input.request,
    requestId: input.requestId,
    tenantExternalKey: input.tenantExternalKey,
    tenantUuid: input.tenantUuid
  });

  throw new WorkerPostgresCommittedTransactionError(
    new WorkerAuthorizationError(409, input.code)
  );
}

function customerSuccessMilestoneRecordWrite(input: {
  externalKey: string;
  occurredAt: string;
  plan: WorkerCustomerSuccessPlan;
  status: string | null;
  title: string | null;
}): WorkerOperationalRecordWrite {
  return {
    externalKey: input.externalKey,
    occurredAt: input.occurredAt,
    orderIndex: 0,
    payload: { ...input.plan },
    recordType: "customer_success_plan",
    relatedEntityId: input.plan.tenantId,
    relatedEntityType: "tenant",
    severity: null,
    status: input.status ?? "active",
    title: input.title ?? "Customer success plan"
  };
}

function tenantHealthRecordWrite(input: {
  occurredAt: string;
  tenantHealth: WorkerTenantHealthScore;
  tenantExternalKey: string;
}): WorkerOperationalRecordWrite {
  return {
    externalKey: "tenant_health",
    occurredAt: input.occurredAt,
    orderIndex: 0,
    payload: {
      ...input.tenantHealth,
      tenantId: input.tenantExternalKey
    },
    recordType: "tenant_health",
    relatedEntityId: input.tenantExternalKey,
    relatedEntityType: "tenant",
    severity:
      input.tenantHealth.status === "critical"
        ? "critical"
        : input.tenantHealth.status === "at_risk"
          ? "warning"
          : null,
    status: input.tenantHealth.status,
    title: "Tenant health"
  };
}

function applyWorkerCustomerSuccessMilestoneUpdate(input: {
  milestone: WorkerCustomerSuccessMilestone;
  now: string;
  request: WorkerCustomerSuccessMilestoneInput;
}): WorkerCustomerSuccessMilestone {
  return {
    ...input.milestone,
    completedAt:
      input.request.status === "completed"
        ? input.milestone.completedAt ?? input.now
        : undefined,
    note: input.request.note?.trim() || input.milestone.note,
    status: input.request.status,
    updatedAt: input.now
  };
}

function applyWorkerTenantHealthReview(input: {
  actorName: string;
  now: string;
  tenantHealth: WorkerTenantHealthScore;
}): WorkerTenantHealthScore {
  return {
    ...input.tenantHealth,
    reviewedAt: input.now,
    reviewedByName: input.actorName
  };
}

async function workerTenantHealthReviewNotification(input: {
  now: string;
  tenantExternalKey: string;
  tenantHealth: WorkerTenantHealthScore;
}): Promise<WorkerAdminNotification | undefined> {
  if (
    input.tenantHealth.status !== "critical" &&
    input.tenantHealth.status !== "at_risk"
  ) {
    return undefined;
  }

  const idHash = await sha256Hex([
    input.tenantExternalKey,
    input.tenantHealth.status,
    input.tenantHealth.score,
    input.now
  ].join(":"));

  return {
    category: "customer_success",
    createdAt: input.now,
    entityId: input.tenantExternalKey,
    entityType: "tenant_health",
    id: `notification_tenant_health_${idHash.slice(0, 32)}`,
    message: `${input.tenantExternalKey} is ${input.tenantHealth.status.replaceAll("_", " ")} with a health score of ${input.tenantHealth.score}.`,
    severity: input.tenantHealth.status === "critical" ? "critical" : "warning",
    status: "unread",
    tenantId: input.tenantExternalKey,
    title: "Customer health needs attention"
  };
}

function tenantHealthReviewAuditMetadata(
  tenantHealth: WorkerTenantHealthScore
): Record<string, string | number | boolean | null> {
  return {
    daysToRenewal: tenantHealth.daysToRenewal,
    score: tenantHealth.score,
    status: tenantHealth.status
  };
}

function customerSuccessMilestoneUpdatedAuditMetadata(input: {
  previousMilestone: WorkerCustomerSuccessMilestone;
  request: WorkerCustomerSuccessMilestoneInput;
  updatedMilestone: WorkerCustomerSuccessMilestone;
}): Record<string, string | number | boolean | null> {
  return {
    completedAt: input.updatedMilestone.completedAt ?? null,
    milestoneTitle: input.updatedMilestone.title,
    note: input.request.note?.trim() || null,
    previousStatus: input.previousMilestone.status,
    status: input.updatedMilestone.status
  };
}

function defaultWorkerPolicyReadinessNote(authority: WorkerSessionAuthority): string {
  return `Policy remediation completed by ${authority.userName}; violations were reviewed and resolved for procurement evidence.`;
}

function selectActiveWorkerPolicyWorkOrders(workOrders: LaunchWorkOrder[]): LaunchWorkOrder[] {
  return workOrders.filter(
    (workOrder) => workOrder.sourcePolicyViolationId && workOrder.status !== "completed"
  );
}

function selectUnresolvedWorkerPolicyViolations(
  violations: Iterable<WorkerPolicyViolation>
): WorkerPolicyViolation[] {
  return [...violations].filter((violation) => violation.status !== "resolved");
}

function resolvedWorkerPolicyReadinessViolationIds(input: {
  directlyResolvedViolationIds: string[];
  policyViolations: Map<string, WorkerPolicyViolation>;
  workOrders: LaunchWorkOrder[];
}): string[] {
  const candidateIds = new Set([
    ...input.workOrders
      .map((workOrder) => workOrder.sourcePolicyViolationId)
      .filter((id): id is string => Boolean(id)),
    ...input.directlyResolvedViolationIds
  ]);

  return [...candidateIds].filter((violationId) =>
    input.policyViolations.get(violationId)?.status === "resolved"
  );
}

async function readPolicyReadinessEvidencePacketsInTransaction(input: {
  authority: WorkerSessionAuthority;
  client: PostgresClientLike;
  tenantExternalKey: string;
  tenantUuid: string;
}) {
  const tenantResult = await input.client.query(procurementTenantProfileSql, [
    input.tenantUuid
  ]);
  const identityCountsResult = await input.client.query(procurementIdentityCountsSql, [
    input.tenantUuid
  ]);
  const operationalResult = await input.client.query(procurementOperationalReadModelSql, [
    input.tenantUuid,
    [...procurementOperationalRecordTypes]
  ]);
  const organizationUnitsResult = await input.client.query(launchWorkOrderOrganizationUnitsSql, [
    input.tenantUuid
  ]);
  const launchPolicyResult = await input.client.query(launchOperationsPolicyReadModelSql, [
    input.tenantUuid
  ]);
  const launchWorkOrderResult = await input.client.query(launchWorkOrderQueueReadModelSql, [
    input.tenantUuid
  ]);
  const auditResult = await input.client.query(procurementAuditLogReadModelSql, [
    input.tenantUuid
  ]);
  const operationalRows = operationalResult.rows.map(continuityRowFromQueryRow);
  const tenantProfile = procurementTenantProfileFromRow(
    tenantResult.rows[0],
    input.tenantExternalKey
  );
  const serviceHealth = buildServiceHealthSummary(
    operationalRows
      .filter((row) => row.record_type === "service_health_check")
      .map((row) => checkFromServiceHealthRow(row, input.tenantExternalKey)),
    input.tenantExternalKey
  );
  const continuity = buildContinuitySummary({
    backups: operationalRows
      .filter((row) => row.record_type === "continuity_backup")
      .map((row) => continuityBackupFromRow(row, input.tenantExternalKey)),
    restoreDrills: operationalRows
      .filter((row) => row.record_type === "restore_drill")
      .map((row) => restoreDrillFromRow(row, input.tenantExternalKey)),
    tenantExternalKey: input.tenantExternalKey
  });
  const supportSla = buildSupportSlaSummary(
    operationalRows
      .filter((row) => row.record_type === "support_case")
      .map((row) => supportCaseFromRow(row, input.tenantExternalKey)),
    input.tenantExternalKey
  );
  const accessibility = buildAccessibilitySummary(
    operationalRows
      .filter((row) => row.record_type === "accessibility_artifact")
      .map((row) => accessibilityArtifactFromRow(row, input.tenantExternalKey)),
    input.tenantExternalKey
  );
  const legalPrivacy = buildLegalPrivacySummary(
    operationalRows
      .filter((row) => row.record_type === "legal_document")
      .map((row) => legalDocumentFromRow(row, input.tenantExternalKey)),
    input.tenantExternalKey
  );
  const organizationUnits = organizationUnitsResult.rows.map(workerOrganizationUnitFromRow);
  const launchWorkOrders = buildLaunchWorkOrderQueueSummary({
    authority: input.authority,
    organizationUnits,
    policy: launchOperationsPolicyFromRow(launchPolicyResult.rows[0]),
    tenantExternalKey: input.tenantExternalKey,
    workOrders: launchWorkOrderResult.rows.map((row) =>
      launchWorkOrderFromRow(launchWorkOrderRowFromQueryRow(row), input.tenantExternalKey)
    )
  });
  const incidentQueue = buildEnterpriseIncidentQueueSummary(
    operationalRows
      .filter((row) => row.record_type === "enterprise_incident")
      .map((row) =>
        enterpriseIncidentFromRow(enterpriseIncidentRowFromQueryRow(row), input.tenantExternalKey)
      ),
    input.tenantExternalKey
  );
  const auditIntegrity = await buildAuditIntegrityReportFromRows(
    auditResult.rows,
    input.tenantExternalKey
  );
  const counts = procurementOperationalCountsFromRows(
    operationalRows,
    identityCountsResult.rows[0]
  );
  const packetInput = {
    accessibility,
    auditIntegrity,
    continuity,
    counts,
    incidentQueue,
    launchWorkOrders,
    legalPrivacy,
    serviceHealth,
    supportSla,
    tenantExternalKey: input.tenantExternalKey,
    tenantProfile
  };

  return {
    procurementReadiness: buildProcurementReadinessPacket(packetInput),
    trustEvidence: buildEnterpriseTrustEvidencePacketFromPostgres(packetInput)
  };
}


function approvalSubmissionPolicyDecisionSeverity(
  effect: PolicyRuleEffect
): "critical" | "info" | "warning" {
  if (effect === "block") {
    return "critical";
  }

  return effect === "require_approval" ? "warning" : "info";
}

async function insertWorkerPolicyDecision(input: {
  authority: WorkerSessionAuthority;
  client: PostgresClientLike;
  decision: PolicyDecision;
  tenantUuid: string;
}): Promise<void> {
  const context = {
    allowed: input.decision.allowed,
    actorName: input.decision.actorName,
    entityId: input.decision.entityId,
    entityType: input.decision.entityType,
    legacyActorId: input.decision.actorId,
    legacyDecision: input.decision,
    legacyId: input.decision.id,
    requestId: input.decision.requestId,
    requiresApproval: input.decision.requiresApproval,
    ruleIds: input.decision.ruleIds
  };

  await input.client.query(workerPolicyDecisionInsertSql, [
    await workerLegacyIdToUuid("enterprise_policy_decision", input.decision.id),
    input.tenantUuid,
    input.decision.id,
    input.authority.userUuid,
    input.decision.actorId,
    input.decision.action,
    input.decision.effect,
    approvalSubmissionPolicyDecisionSeverity(input.decision.effect),
    input.decision.reasons,
    context,
    input.decision.createdAt
  ]);
}

function studentAssignmentFromRow(
  row: QueryResultRow,
  input: {
    classroomId: string;
    tenantExternalKey: string;
  }
): WorkerStudentAssignment {
  const assignmentRow = row as StudentAssignmentRow;
  const settings = isRecord(assignmentRow.settings) ? assignmentRow.settings : {};
  const legacyAssignment = isRecord(settings.legacyAssignment) ? settings.legacyAssignment : {};
  const lms = isRecord(settings.lms) ? settings.lms : {};
  const resource = generatedResourceFromStudentAssignmentRow(
    assignmentRow,
    input.tenantExternalKey
  ) ?? storedGeneratedResource(legacyAssignment.resource);
  const deliveryReadiness = isRecord(settings.deliveryReadiness)
    ? settings.deliveryReadiness
    : isRecord(legacyAssignment.deliveryReadiness)
      ? legacyAssignment.deliveryReadiness
      : {};
  const lmsSyncStatus = optionalSetValue(
    lms.status ?? legacyAssignment.lmsSyncStatus,
    assignmentLmsSyncStatuses,
    "invalid_student_assignment_lms_sync_status"
  );
  const standardIds = stringArray(settings.standardIds).length
    ? stringArray(settings.standardIds)
    : stringArray(legacyAssignment.standardIds);

  return {
    ...legacyAssignment,
    id: requiredGeneratedResourceText(assignmentRow.external_key, "student_assignment_id"),
    tenantId: input.tenantExternalKey,
    title: requiredGeneratedResourceText(assignmentRow.title, "student_assignment_title"),
    classroomId: input.classroomId,
    resourceType: requiredGeneratedResourceText(
      assignmentRow.resource_type ?? legacyAssignment.resourceType,
      "student_assignment_resource_type"
    ),
    dueAt: requiredIsoTimestamp(assignmentRow.due_at, "student_assignment_due_at"),
    status: requiredSetValue(
      assignmentRow.status,
      assignmentStatuses,
      "invalid_student_assignment_status"
    ),
    deliveryStatus: requiredSetValue(
      assignmentRow.delivery_status,
      assignmentDeliveryStatuses,
      "invalid_student_assignment_delivery_status"
    ),
    studentVisible: booleanValue(settings.studentVisible ?? legacyAssignment.studentVisible, false),
    deliveryReadiness,
    studentCompletionRate: boundedNumber(
      settings.studentCompletionRate ?? legacyAssignment.studentCompletionRate,
      0,
      0,
      100
    ),
    ...(resource ? { resource } : {}),
    ...(nonEmptyString(assignmentRow.organization_unit_external_key)
      ? { organizationUnitId: nonEmptyString(assignmentRow.organization_unit_external_key) }
      : {}),
    ...(nonEmptyString(settings.approvalId ?? legacyAssignment.approvalId)
      ? { approvalId: nonEmptyString(settings.approvalId ?? legacyAssignment.approvalId) }
      : {}),
    ...(nonEmptyString(settings.approvalStatus ?? legacyAssignment.approvalStatus)
      ? { approvalStatus: nonEmptyString(settings.approvalStatus ?? legacyAssignment.approvalStatus) }
      : {}),
    ...(nonEmptyString(settings.policyDecisionId ?? legacyAssignment.policyDecisionId)
      ? { policyDecisionId: nonEmptyString(settings.policyDecisionId ?? legacyAssignment.policyDecisionId) }
      : {}),
    ...(standardIds.length ? { standardIds } : {}),
    ...(isRecord(settings.rubric)
      ? { rubric: settings.rubric }
      : isRecord(legacyAssignment.rubric)
        ? { rubric: legacyAssignment.rubric }
        : {}),
    ...(lmsSyncStatus ? { lmsSyncStatus } : {}),
    ...(nonEmptyString(lms.integrationId ?? legacyAssignment.lmsIntegrationId)
      ? { lmsIntegrationId: nonEmptyString(lms.integrationId ?? legacyAssignment.lmsIntegrationId) }
      : {}),
    ...(nonEmptyString(lms.name ?? legacyAssignment.lmsName)
      ? { lmsName: nonEmptyString(lms.name ?? legacyAssignment.lmsName) }
      : {}),
    ...(isoTimestamp(lms.syncedAt ?? legacyAssignment.lmsSyncedAt)
      ? { lmsSyncedAt: isoTimestamp(lms.syncedAt ?? legacyAssignment.lmsSyncedAt) }
      : {}),
    ...(nonEmptyString(lms.externalUrl ?? legacyAssignment.lmsExternalUrl)
      ? { lmsExternalUrl: nonEmptyString(lms.externalUrl ?? legacyAssignment.lmsExternalUrl) }
      : {})
  };
}

function progressRateValue(value: unknown, context: string): number {
  const parsed = typeof value === "number"
    ? value
    : typeof value === "string" && value.trim()
      ? Number(value)
      : Number.NaN;

  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1) {
    throw new Error(`invalid_${context}`);
  }

  return parsed;
}

function roundProgressRate(value: number): number {
  return Math.round(Math.max(0, Math.min(1, value)) * 100) / 100;
}

function averageProgressAssignmentCompletion(assignments: WorkerProgressAssignment[]): number {
  if (!assignments.length) {
    return 0;
  }

  const total = assignments.reduce((sum, assignment) => sum + assignment.studentCompletionRate, 0);

  return roundProgressRate(total / assignments.length);
}

function progressMasteryBandForRate(rate: number, assignmentCount: number): MasteryBand {
  if (!assignmentCount) {
    return "developing";
  }

  if (rate >= 0.9) {
    return "advanced";
  }

  if (rate >= 0.75) {
    return "secure";
  }

  if (rate >= 0.5) {
    return "approaching";
  }

  return "developing";
}

function progressRiskLevelFor(
  completionRate: number,
  visibleAssignmentCount: number,
  overdueAssignmentCount: number,
  blockedAssignmentCount = 0
): ProgressRiskLevel {
  if (!visibleAssignmentCount) {
    return "medium";
  }

  if ((overdueAssignmentCount > 0 && completionRate < 0.6) || completionRate < 0.5) {
    return "high";
  }

  if (overdueAssignmentCount > 0 || completionRate < 0.7 || blockedAssignmentCount > 0) {
    return "medium";
  }

  return "low";
}

function progressAssignmentBlockers(assignment: WorkerProgressAssignment): unknown[] {
  const blockers = assignment.deliveryReadiness.blockers;

  return Array.isArray(blockers) ? blockers : [];
}

function progressAssignmentOverdue(
  assignment: WorkerProgressAssignment,
  nowTime: number
): boolean {
  const dueTime = new Date(assignment.dueAt).getTime();

  return Boolean(
    assignment.studentVisible &&
      assignment.status !== "closed" &&
      assignment.status !== "reviewed" &&
      Number.isFinite(dueTime) &&
      dueTime < nowTime
  );
}

function progressLatestIso(values: unknown[]): string | undefined {
  const latestTime = Math.max(
    ...values
      .map((value) => (value ? new Date(String(value)).getTime() : NaN))
      .filter(Number.isFinite)
  );

  return Number.isFinite(latestTime) ? new Date(latestTime).toISOString() : undefined;
}

function progressInterventionFlags(input: {
  blockedAssignments?: number;
  completionRate: number;
  lmsUnsyncedAssignments?: number;
  overdueAssignments: number;
  visibleAssignments: number;
}): string[] {
  const flags: string[] = [];

  if (!input.visibleAssignments) {
    flags.push("No published assignments are currently visible to students.");
  }

  if (input.completionRate < 0.5 && input.visibleAssignments > 0) {
    flags.push("Completion is below the intervention threshold.");
  }

  if (input.overdueAssignments > 0) {
    flags.push("One or more student-visible assignments are overdue.");
  }

  if ((input.blockedAssignments ?? 0) > 0) {
    flags.push("Some assignments still have delivery blockers.");
  }

  if ((input.lmsUnsyncedAssignments ?? 0) > 0) {
    flags.push("Some delivered assignments are not synced to the LMS.");
  }

  return flags.slice(0, 5);
}

function progressClassroomFromRow(row: QueryResultRow): WorkerProgressClassroom {
  const classroomRow = row as ProgressClassroomRow;
  const classroomId = requiredGeneratedResourceText(
    classroomRow.classroom_external_key,
    "progress_classroom_id"
  );
  const subjectFocus = stringArray(classroomRow.subject_focus);

  return {
    classroomId,
    classroomName: requiredGeneratedResourceText(classroomRow.name, "progress_classroom_name"),
    gradeLevel: requiredGeneratedResourceText(classroomRow.grade_level, "progress_classroom_grade"),
    studentCount: nonNegativeInteger(classroomRow.student_count, 0),
    subjectFocus,
    teacherId: nonEmptyString(classroomRow.teacher_external_key) ?? "unassigned_teacher",
    teacherName: nonEmptyString(classroomRow.teacher_name) ?? "Unassigned teacher"
  };
}

function progressStudentFromRow(row: QueryResultRow): WorkerProgressStudent {
  const studentRow = row as ProgressStudentRow;
  const gradeLevel = nonEmptyString(studentRow.grade_level) ??
    nonEmptyString(studentRow.classroom_grade_level);

  if (!gradeLevel) {
    throw new Error("invalid_progress_student_grade_level");
  }

  return {
    classroomId: requiredGeneratedResourceText(
      studentRow.classroom_external_key,
      "progress_student_classroom"
    ),
    gradeLevel,
    studentId: requiredGeneratedResourceText(
      studentRow.student_external_key,
      "progress_student_id"
    ),
    studentName: requiredGeneratedResourceText(
      studentRow.student_name,
      "progress_student_name"
    )
  };
}

function progressAssignmentFromRow(
  row: QueryResultRow,
  tenantExternalKey: string
): WorkerProgressAssignment {
  const assignmentRow = row as ProgressAssignmentRow;
  const settings = isRecord(assignmentRow.settings) ? assignmentRow.settings : {};
  const legacyAssignment = isRecord(settings.legacyAssignment) ? settings.legacyAssignment : {};
  const lms = isRecord(settings.lms) ? settings.lms : {};
  const deliveryReadiness = isRecord(settings.deliveryReadiness)
    ? settings.deliveryReadiness
    : isRecord(legacyAssignment.deliveryReadiness)
      ? legacyAssignment.deliveryReadiness
      : undefined;

  if (!deliveryReadiness) {
    throw new Error("invalid_progress_assignment_delivery_readiness");
  }

  const classroomId = requiredGeneratedResourceText(
    assignmentRow.classroom_external_key ?? settings.classroomId ?? legacyAssignment.classroomId,
    "progress_assignment_classroom"
  );
  const lmsSyncStatus = optionalSetValue(
    lms.status ?? legacyAssignment.lmsSyncStatus,
    assignmentLmsSyncStatuses,
    "invalid_progress_assignment_lms_sync_status"
  );
  const resource = generatedResourceFromStudentAssignmentRow(
    assignmentRow,
    tenantExternalKey
  ) ?? storedGeneratedResource(legacyAssignment.resource);
  const standardIds = stringArray(settings.standardIds).length
    ? stringArray(settings.standardIds)
    : stringArray(legacyAssignment.standardIds);

  return {
    classroomId,
    deliveryReadiness,
    deliveryStatus: requiredSetValue(
      assignmentRow.delivery_status,
      assignmentDeliveryStatuses,
      "invalid_progress_assignment_delivery_status"
    ),
    dueAt: requiredIsoTimestamp(assignmentRow.due_at, "progress_assignment_due_at"),
    id: requiredGeneratedResourceText(assignmentRow.external_key, "progress_assignment_id"),
    ...(lmsSyncStatus ? { lmsSyncStatus } : {}),
    ...(resource ? { resource } : {}),
    ...(standardIds.length ? { standardIds } : {}),
    status: requiredSetValue(
      assignmentRow.status,
      assignmentStatuses,
      "invalid_progress_assignment_status"
    ),
    studentCompletionRate: progressRateValue(
      settings.studentCompletionRate ?? legacyAssignment.studentCompletionRate,
      "progress_assignment_completion_rate"
    ),
    studentVisible: booleanValue(settings.studentVisible ?? legacyAssignment.studentVisible, false)
  };
}

function progressRubricScores(value: unknown): WorkerProgressRubricScore[] | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (!Array.isArray(value)) {
    throw new Error("invalid_progress_submission_rubric_scores");
  }

  return value.map((item) => {
    if (!isRecord(item)) {
      throw new Error("invalid_progress_submission_rubric_score");
    }

    const score = progressNonNegativeNumber(item.score, "progress_submission_rubric_score");
    const maxScore = progressPositiveNumber(item.maxScore, "progress_submission_rubric_max_score");

    if (score > maxScore) {
      throw new Error("invalid_progress_submission_rubric_score_range");
    }

    return {
      maxScore,
      score,
      standardIds: stringArray(item.standardIds)
    };
  });
}

function progressNonNegativeNumber(value: unknown, context: string): number {
  const parsed = typeof value === "number"
    ? value
    : typeof value === "string" && value.trim()
      ? Number(value)
      : Number.NaN;

  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`invalid_${context}`);
  }

  return parsed;
}

function progressPositiveNumber(value: unknown, context: string): number {
  const parsed = progressNonNegativeNumber(value, context);

  if (parsed <= 0) {
    throw new Error(`invalid_${context}`);
  }

  return parsed;
}

function progressSubmissionFromRow(row: QueryResultRow): WorkerProgressSubmission {
  const submissionRow = row as ProgressSubmissionRow;
  const feedback = isRecord(submissionRow.feedback) ? submissionRow.feedback : {};
  const assignmentSettings = isRecord(submissionRow.assignment_settings)
    ? submissionRow.assignment_settings
    : {};
  const status = requiredSetValue(
    submissionRow.status,
    new Set<StudentSubmissionStatus>(["not_started", "submitted", "reviewed", "returned"]),
    "invalid_progress_submission_status"
  );
  const score = feedback.score === undefined || feedback.score === null
    ? undefined
    : progressNonNegativeNumber(feedback.score, "progress_submission_score");
  const maxScore = feedback.maxScore === undefined || feedback.maxScore === null
    ? 1
    : progressPositiveNumber(feedback.maxScore, "progress_submission_max_score");
  const rubricScores = progressRubricScores(feedback.rubricScores);

  if (score !== undefined && score > maxScore) {
    throw new Error("invalid_progress_submission_score_range");
  }

  const reviewedAt = isoTimestamp(submissionRow.reviewed_at);

  return {
    assignmentId: requiredGeneratedResourceText(
      submissionRow.assignment_external_key,
      "progress_submission_assignment"
    ),
    classroomId: requiredGeneratedResourceText(
      assignmentSettings.classroomId,
      "progress_submission_classroom"
    ),
    maxScore,
    ...(status === "returned" && reviewedAt ? { returnedAt: reviewedAt } : {}),
    ...(reviewedAt ? { reviewedAt } : {}),
    ...(rubricScores?.length ? { rubricScores } : {}),
    ...(score !== undefined ? { score } : {}),
    status,
    studentId: requiredGeneratedResourceText(
      submissionRow.student_external_key,
      "progress_submission_student"
    ),
    ...(isoTimestamp(submissionRow.submitted_at)
      ? { submittedAt: isoTimestamp(submissionRow.submitted_at) }
      : {})
  };
}

function strictStringArrayValue(value: unknown, context: string): string[] {
  if (value === undefined || value === null) {
    return [];
  }

  if (!Array.isArray(value)) {
    throw new Error(`invalid_${context}`);
  }

  return value.map((item) => {
    const text = nonEmptyString(item);

    if (!text) {
      throw new Error(`invalid_${context}`);
    }

    return text;
  });
}

function curriculumCoverageAssignmentStandardIdsFromRow(row: QueryResultRow): string[] {
  const assignmentRow = row as CurriculumCoverageAssignmentRow;
  const settings = isRecord(assignmentRow.settings) ? assignmentRow.settings : undefined;

  if (!settings) {
    throw new Error("invalid_curriculum_coverage_assignment_settings");
  }

  requiredGeneratedResourceText(assignmentRow.external_key, "curriculum_coverage_assignment_id");

  return strictStringArrayValue(
    settings.standardIds,
    "curriculum_coverage_assignment_standard_ids"
  );
}

function curriculumCoverageRubricScoresFromRow(
  row: QueryResultRow
): WorkerProgressRubricScore[] {
  const submissionRow = row as CurriculumCoverageSubmissionRow;

  requiredGeneratedResourceText(
    submissionRow.assignment_external_key,
    "curriculum_coverage_submission_assignment"
  );

  if (!isRecord(submissionRow.feedback)) {
    throw new Error("invalid_curriculum_coverage_submission_feedback");
  }

  return progressRubricScores(submissionRow.feedback.rubricScores) ?? [];
}

async function curriculumStandardFromRow(
  row: QueryResultRow,
  tenantExternalKey: string
): Promise<WorkerCurriculumStandard> {
  const standardRow = row as CurriculumStandardRow;

  await assertOperationalRecordPayloadDigest({
    external_key: nonEmptyString(standardRow.external_key) ?? "curriculum_standard",
    payload: standardRow.payload,
    payload_integrity_version: nonEmptyString(standardRow.payload_integrity_version) ?? null,
    payload_sha256: nonEmptyString(standardRow.payload_sha256) ?? null,
    record_type: "curriculum_standard"
  });

  if (!isRecord(standardRow.payload)) {
    throw new Error("invalid_progress_curriculum_standard_payload");
  }

  const tenantId = nonEmptyString(standardRow.payload.tenantId);

  if (tenantId && tenantId !== tenantExternalKey) {
    throw new Error("progress_curriculum_standard_cross_tenant_payload");
  }

  return {
    code: requiredGeneratedResourceText(
      standardRow.payload.code,
      "progress_curriculum_standard_code"
    ),
    description: requiredGeneratedResourceText(
      standardRow.payload.description,
      "progress_curriculum_standard_description"
    ),
    gradeBand: requiredGeneratedResourceText(
      standardRow.payload.gradeBand,
      "progress_curriculum_standard_grade_band"
    ),
    id: requiredGeneratedResourceText(
      standardRow.payload.id ?? standardRow.external_key,
      "progress_curriculum_standard_id"
    ),
    ...(nonEmptyString(standardRow.payload.strand)
      ? { strand: nonEmptyString(standardRow.payload.strand) }
      : {}),
    subject: requiredGeneratedResourceText(
      standardRow.payload.subject,
      "progress_curriculum_standard_subject"
    ),
    ...(tenantId ? { tenantId } : {})
  };
}

function progressRubricRate(submission: WorkerProgressSubmission): number | undefined {
  if (submission.rubricScores?.length) {
    const total = submission.rubricScores.reduce(
      (sum, score) => ({
        maxScore: sum.maxScore + score.maxScore,
        score: sum.score + score.score
      }),
      { maxScore: 0, score: 0 }
    );

    return total.maxScore ? roundProgressRate(total.score / total.maxScore) : undefined;
  }

  if (
    submission.status === "reviewed" &&
    Number.isFinite(submission.score) &&
    submission.maxScore > 0
  ) {
    return roundProgressRate((submission.score ?? 0) / submission.maxScore);
  }

  return undefined;
}

function buildWorkerCurriculumCoverageReport(input: {
  assignmentStandardIds: string[][];
  generatedAt: string;
  standards: WorkerCurriculumStandard[];
  submissionRubricScores: WorkerProgressRubricScore[][];
  tenantExternalKey: string;
}): WorkerCurriculumCoverageReport {
  const coveredStandardIds = new Set(input.assignmentStandardIds.flat());
  const standardScoreRates = new Map<string, number[]>();

  for (const score of input.submissionRubricScores.flat()) {
    for (const standardId of score.standardIds) {
      const rates = standardScoreRates.get(standardId) ?? [];
      rates.push(score.score / score.maxScore);
      standardScoreRates.set(standardId, rates);
    }
  }

  const assessedStandardIds = new Set(standardScoreRates.keys());
  const gapStandards = input.standards.filter(
    (standard) => !coveredStandardIds.has(standard.id)
  );
  const needsEvidenceStandards = input.standards.filter(
    (standard) => coveredStandardIds.has(standard.id) && !assessedStandardIds.has(standard.id)
  );
  const scoredRates = Array.from(standardScoreRates.values()).flat();
  const masteryRate = scoredRates.length
    ? roundProgressRate(scoredRates.reduce((sum, rate) => sum + rate, 0) / scoredRates.length)
    : 0;
  const subjectSummaries = Array.from(new Set(input.standards.map((standard) => standard.subject)))
    .sort((left, right) => left.localeCompare(right))
    .map((subject) => {
      const standards = input.standards.filter((standard) => standard.subject === subject);
      const coveredCount = standards.filter((standard) => coveredStandardIds.has(standard.id)).length;
      const assessedCount = standards.filter((standard) => assessedStandardIds.has(standard.id)).length;
      const subjectRates = standards.flatMap((standard) => standardScoreRates.get(standard.id) ?? []);

      return {
        assessedStandards: assessedCount,
        coverageRate: standards.length ? roundProgressRate(coveredCount / standards.length) : 0,
        coveredStandards: coveredCount,
        gapCount: standards.length - coveredCount,
        masteryRate: subjectRates.length
          ? roundProgressRate(subjectRates.reduce((sum, rate) => sum + rate, 0) / subjectRates.length)
          : 0,
        standards: standards.length,
        subject
      };
    });

  return {
    assessedStandards: assessedStandardIds.size,
    coverageRate: input.standards.length
      ? roundProgressRate(coveredStandardIds.size / input.standards.length)
      : 0,
    coveredStandards: coveredStandardIds.size,
    gapStandards,
    generatedAt: input.generatedAt,
    masteryRate,
    needsEvidenceStandards,
    standards: input.standards.length,
    subjectSummaries,
    tenantId: input.tenantExternalKey
  };
}

function averageProgressReviewedScore(
  submissions: WorkerProgressSubmission[]
): number | undefined {
  const reviewed = submissions.filter(
    (submission) =>
      submission.status === "reviewed" &&
      Number.isFinite(submission.score) &&
      submission.maxScore > 0
  );

  if (!reviewed.length) {
    return undefined;
  }

  const total = reviewed.reduce(
    (sum, submission) => sum + (submission.score ?? 0) / submission.maxScore,
    0
  );

  return roundProgressRate(total / reviewed.length);
}

function buildWorkerProgressAnalytics(input: {
  assignments: WorkerProgressAssignment[];
  classrooms: WorkerProgressClassroom[];
  generatedAt: string;
  standards: WorkerCurriculumStandard[];
  students: WorkerProgressStudent[];
  submissions: WorkerProgressSubmission[];
  tenantExternalKey: string;
}): WorkerProgressAnalytics {
  const riskRank: Record<ProgressRiskLevel, number> = { high: 3, medium: 2, low: 1 };
  const nowTime = new Date(input.generatedAt).getTime();
  const classroomsById = new Map(
    input.classrooms.map((classroom) => [classroom.classroomId, classroom])
  );
  const assignmentsByClassroom = new Map<string, WorkerProgressAssignment[]>();

  for (const assignment of input.assignments) {
    if (!classroomsById.has(assignment.classroomId)) {
      throw new Error("progress_assignment_classroom_reference_missing");
    }

    const assignments = assignmentsByClassroom.get(assignment.classroomId) ?? [];
    assignments.push(assignment);
    assignmentsByClassroom.set(assignment.classroomId, assignments);
  }

  const visibleAssignments = input.assignments.filter((assignment) => assignment.studentVisible);
  const deliveredAssignments = input.assignments.filter(
    (assignment) => assignment.deliveryStatus === "delivered"
  );
  const overdueAssignments = visibleAssignments.filter((assignment) =>
    progressAssignmentOverdue(assignment, nowTime)
  );
  const blockedAssignments = input.assignments.filter(
    (assignment) => progressAssignmentBlockers(assignment).length > 0
  );
  const lmsUnsyncedAssignments = deliveredAssignments.filter(
    (assignment) => assignment.lmsSyncStatus !== "synced"
  );
  const averageCompletionRate = averageProgressAssignmentCompletion(visibleAssignments);

  const classroomSummaries = input.classrooms.map((classroom) => {
    const classroomAssignments = assignmentsByClassroom.get(classroom.classroomId) ?? [];
    const activeAssignments = classroomAssignments.filter(
      (assignment) => assignment.status !== "draft" && assignment.status !== "closed"
    );
    const studentVisibleAssignments = classroomAssignments.filter(
      (assignment) => assignment.studentVisible
    );
    const classroomOverdueAssignments = studentVisibleAssignments.filter((assignment) =>
      progressAssignmentOverdue(assignment, nowTime)
    );
    const classroomBlockedAssignments = classroomAssignments.filter(
      (assignment) => progressAssignmentBlockers(assignment).length > 0
    );
    const classroomLmsUnsyncedAssignments = classroomAssignments.filter(
      (assignment) =>
        assignment.deliveryStatus === "delivered" && assignment.lmsSyncStatus !== "synced"
    );
    const completionRate = averageProgressAssignmentCompletion(studentVisibleAssignments);

    return {
      activeAssignments: activeAssignments.length,
      averageCompletionRate: completionRate,
      classroomId: classroom.classroomId,
      classroomName: classroom.classroomName,
      deliveredAssignments: classroomAssignments.filter(
        (assignment) => assignment.deliveryStatus === "delivered"
      ).length,
      gradeLevel: classroom.gradeLevel,
      interventionFlags: progressInterventionFlags({
        blockedAssignments: classroomBlockedAssignments.length,
        completionRate,
        lmsUnsyncedAssignments: classroomLmsUnsyncedAssignments.length,
        overdueAssignments: classroomOverdueAssignments.length,
        visibleAssignments: studentVisibleAssignments.length
      }),
      masteryBand: progressMasteryBandForRate(completionRate, studentVisibleAssignments.length),
      overdueAssignments: classroomOverdueAssignments.length,
      riskLevel: progressRiskLevelFor(
        completionRate,
        studentVisibleAssignments.length,
        classroomOverdueAssignments.length,
        classroomBlockedAssignments.length
      ),
      studentCount: classroom.studentCount,
      subjectFocus: classroom.subjectFocus,
      teacherId: classroom.teacherId,
      teacherName: classroom.teacherName
    };
  });

  const studentSummaries = input.students.map((student) => {
    const classroom = classroomsById.get(student.classroomId);

    if (!classroom) {
      throw new Error("progress_student_classroom_reference_missing");
    }

    const classroomAssignments = assignmentsByClassroom.get(student.classroomId) ?? [];
    const studentVisibleAssignments = classroomAssignments.filter(
      (assignment) => assignment.studentVisible
    );
    const visibleAssignmentIds = new Set(studentVisibleAssignments.map((assignment) => assignment.id));
    const studentSubmissions = input.submissions.filter(
      (submission) =>
        submission.studentId === student.studentId &&
        visibleAssignmentIds.has(submission.assignmentId)
    );
    const studentOverdueAssignments = studentVisibleAssignments.filter((assignment) =>
      progressAssignmentOverdue(assignment, nowTime)
    );
    const blockedClassroomAssignments = classroomAssignments.filter(
      (assignment) => progressAssignmentBlockers(assignment).length > 0
    );
    const completionRate = studentVisibleAssignments.length
      ? roundProgressRate(studentSubmissions.length / studentVisibleAssignments.length)
      : 0;
    const rubricRates = studentSubmissions
      .map((submission) => progressRubricRate(submission))
      .filter((rate): rate is number => Number.isFinite(rate));
    const reviewedScoreRate = rubricRates.length
      ? roundProgressRate(rubricRates.reduce((sum, rate) => sum + rate, 0) / rubricRates.length)
      : averageProgressReviewedScore(studentSubmissions);
    const masteryRate = reviewedScoreRate ?? completionRate;

    return {
      assignmentCount: classroomAssignments.length,
      classroomId: student.classroomId,
      classroomName: classroom.classroomName,
      completionRate,
      gradeLevel: student.gradeLevel,
      interventionFlags: progressInterventionFlags({
        blockedAssignments: blockedClassroomAssignments.length,
        completionRate,
        overdueAssignments: studentOverdueAssignments.length,
        visibleAssignments: studentVisibleAssignments.length
      }),
      lastActivityAt:
        progressLatestIso(
          studentSubmissions.flatMap((submission) => [
            submission.submittedAt,
            submission.reviewedAt,
            submission.returnedAt
          ])
        ) ??
        progressLatestIso(
          studentVisibleAssignments.flatMap((assignment) => [
            assignment.resource?.createdAt
          ])
        ),
      masteryBand: progressMasteryBandForRate(masteryRate, studentSubmissions.length),
      overdueAssignments: studentOverdueAssignments.length,
      riskLevel: progressRiskLevelFor(
        completionRate,
        studentVisibleAssignments.length,
        studentOverdueAssignments.length,
        blockedClassroomAssignments.length
      ),
      studentId: student.studentId,
      studentName: student.studentName,
      visibleAssignments: studentVisibleAssignments.length
    };
  });

  const subjectAssignments = new Map<string, WorkerProgressAssignment[]>();

  for (const assignment of input.assignments) {
    const classroom = classroomsById.get(assignment.classroomId);
    const subject = nonEmptyString(assignment.resource?.input.subject) ??
      nonEmptyString(assignment.resource?.subject) ??
      classroom?.subjectFocus[0] ??
      "general";
    const assignments = subjectAssignments.get(subject) ?? [];
    assignments.push(assignment);
    subjectAssignments.set(subject, assignments);
  }

  const subjectSummaries = Array.from(subjectAssignments.entries()).map(([subject, assignments]) => {
    const subjectVisibleAssignments = assignments.filter((assignment) => assignment.studentVisible);
    const subjectOverdueAssignments = subjectVisibleAssignments.filter((assignment) =>
      progressAssignmentOverdue(assignment, nowTime)
    );
    const completionRate = averageProgressAssignmentCompletion(subjectVisibleAssignments);

    return {
      assignmentCount: assignments.length,
      averageCompletionRate: completionRate,
      deliveredAssignments: assignments.filter(
        (assignment) => assignment.deliveryStatus === "delivered"
      ).length,
      masteryBand: progressMasteryBandForRate(completionRate, subjectVisibleAssignments.length),
      riskLevel: progressRiskLevelFor(
        completionRate,
        subjectVisibleAssignments.length,
        subjectOverdueAssignments.length,
        assignments.filter((assignment) => progressAssignmentBlockers(assignment).length > 0).length
      ),
      subject
    };
  });

  const standardSummaries = input.standards
    .map((standard) => {
      const matchingScores = input.submissions.flatMap((submission) =>
        (submission.rubricScores ?? []).filter((score) =>
          score.standardIds.includes(standard.id)
        )
      );
      const averageScore = matchingScores.length
        ? roundProgressRate(
            matchingScores.reduce((sum, score) => sum + score.score / score.maxScore, 0) /
              matchingScores.length
          )
        : 0;

      return {
        averageScore,
        code: standard.code,
        description: standard.description,
        gradeBand: standard.gradeBand,
        masteryBand: progressMasteryBandForRate(averageScore, matchingScores.length),
        reviewedSubmissions: matchingScores.length,
        riskLevel: progressRiskLevelFor(averageScore, matchingScores.length, 0),
        standardId: standard.id,
        subject: standard.subject
      };
    })
    .filter(
      (summary) =>
        summary.reviewedSubmissions > 0 ||
        input.assignments.some((assignment) => assignment.standardIds?.includes(summary.standardId))
    );

  const studentsAtRisk = studentSummaries.filter((student) => student.riskLevel !== "low").length;
  const classroomsAtRisk = classroomSummaries.filter(
    (classroom) => classroom.riskLevel !== "low"
  ).length;

  return {
    averageCompletionRate,
    classroomsAtRisk,
    classroomSummaries,
    deliveredAssignments: deliveredAssignments.length,
    generatedAt: input.generatedAt,
    interventionFlags: progressInterventionFlags({
      blockedAssignments: blockedAssignments.length,
      completionRate: averageCompletionRate,
      lmsUnsyncedAssignments: lmsUnsyncedAssignments.length,
      overdueAssignments: overdueAssignments.length,
      visibleAssignments: visibleAssignments.length
    }),
    masteryBand: progressMasteryBandForRate(averageCompletionRate, visibleAssignments.length),
    overdueAssignments: overdueAssignments.length,
    riskLevel: progressRiskLevelFor(
      averageCompletionRate,
      visibleAssignments.length,
      overdueAssignments.length,
      blockedAssignments.length
    ),
    standardSummaries,
    studentSummaries: studentSummaries
      .sort(
        (first, second) =>
          riskRank[second.riskLevel] - riskRank[first.riskLevel] ||
          first.completionRate - second.completionRate ||
          first.studentName.localeCompare(second.studentName)
      )
      .slice(0, 20),
    studentsAtRisk,
    subjectSummaries,
    tenantId: input.tenantExternalKey,
    visibleAssignments: visibleAssignments.length
  };
}

async function verifiedOperationalPayload(
  row: UsageOperationalRecordRow,
  input: {
    recordType: string;
    tenantExternalKey: string;
  }
): Promise<Record<string, unknown>> {
  await assertOperationalRecordPayloadDigest(row);

  if (row.record_type !== input.recordType || !isRecord(row.payload)) {
    throw new Error(`invalid_${input.recordType}_payload`);
  }

  const payloadTenant = nonEmptyString(row.payload.tenantId);

  if (payloadTenant !== input.tenantExternalKey) {
    throw new Error(`invalid_${input.recordType}_tenant`);
  }

  return row.payload;
}

function enumValue<T extends string>(
  values: ReadonlySet<T>,
  value: unknown,
  context: string
): T {
  const candidate = nonEmptyString(value);

  if (candidate && values.has(candidate as T)) {
    return candidate as T;
  }

  throw new Error(`invalid_${context}`);
}

function requiredIsoTimestamp(value: unknown, context: string): string {
  const timestamp = isoTimestamp(value);

  if (!timestamp) {
    throw new Error(`invalid_${context}`);
  }

  return timestamp;
}

function requiredNonNegativeInteger(value: unknown, context: string): number {
  const parsed = requiredNonNegativeIntegerMetric(value);

  if (parsed === undefined) {
    throw new Error(`invalid_${context}`);
  }

  return parsed;
}

function usageCount(row: QueryResultRow | undefined, key: string): number {
  const value = row?.[key];

  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return Math.round(value);
  }

  if (typeof value === "string" && /^\d+$/.test(value)) {
    return Number(value);
  }

  throw new Error(`invalid_usage_report_count_${key}`);
}

function usageBreakdownRows(rows: QueryResultRow[]): WorkerReportBreakdownItem[] {
  return rows.map((row) => {
    const label = nonEmptyString(row.label);
    const count = requiredNonNegativeIntegerMetric(row.count);

    if (!label || count === undefined) {
      throw new Error("invalid_usage_report_breakdown");
    }

    return {
      count,
      label
    };
  });
}

function usageAuditEntryFromRow(row: QueryResultRow, tenantExternalKey: string) {
  const entry = auditEntryFromRow(row as AuditLogRow, tenantExternalKey);

  if (entry.tenantId !== tenantExternalKey) {
    throw new Error("invalid_usage_report_audit_tenant");
  }

  return entry;
}

async function planUsageFromRow(
  row: UsageOperationalRecordRow,
  tenantExternalKey: string
): Promise<WorkerPlanUsageSnapshot> {
  const payload = await verifiedOperationalPayload(row, {
    recordType: "plan_usage_snapshot",
    tenantExternalKey
  });
  const organizationRows = Array.isArray(payload.organizationUsage)
    ? payload.organizationUsage
    : undefined;

  if (!organizationRows) {
    throw new Error("invalid_plan_usage_snapshot_payload");
  }

  return {
    activeTeacherSeats: requiredNonNegativeInteger(payload.activeTeacherSeats, "active_teacher_seats"),
    billingStatus: enumValue(workerBillingStatuses, payload.billingStatus, "billing_status"),
    invitedTeacherSeats: requiredNonNegativeInteger(payload.invitedTeacherSeats, "invited_teacher_seats"),
    organizationUsage: organizationRows.map((item) => {
      if (!isRecord(item)) {
        throw new Error("invalid_organization_usage");
      }

      return {
        organizationUnitId: nonEmptyString(item.organizationUnitId) ?? "unknown_organization_unit",
        organizationUnitName: nonEmptyString(item.organizationUnitName) ?? "Unknown organization unit",
        studentLimit: requiredNonNegativeInteger(item.studentLimit, "organization_student_limit"),
        studentsUsed: requiredNonNegativeInteger(item.studentsUsed, "organization_students_used"),
        teacherSeatLimit: requiredNonNegativeInteger(item.teacherSeatLimit, "organization_teacher_seat_limit"),
        teacherSeatsUsed: requiredNonNegativeInteger(item.teacherSeatsUsed, "organization_teacher_seats_used")
      };
    }),
    plan: enumValue(workerTenantPlans, payload.plan, "tenant_plan"),
    studentLimit: requiredNonNegativeInteger(payload.studentLimit, "student_limit"),
    studentsUsed: requiredNonNegativeInteger(payload.studentsUsed, "students_used"),
    teacherSeatLimit: requiredNonNegativeInteger(payload.teacherSeatLimit, "teacher_seat_limit"),
    teacherSeatsUsed: requiredNonNegativeInteger(payload.teacherSeatsUsed, "teacher_seats_used"),
    tenantId: tenantExternalKey,
    updatedAt: requiredIsoTimestamp(payload.updatedAt ?? row.updated_at, "plan_usage_updated_at")
  };
}

async function planLimitEventFromRow(
  row: UsageOperationalRecordRow,
  tenantExternalKey: string
): Promise<WorkerPlanLimitEvent> {
  const payload = await verifiedOperationalPayload(row, {
    recordType: "plan_limit_event",
    tenantExternalKey
  });

  return {
    createdAt: requiredIsoTimestamp(payload.createdAt, "plan_limit_created_at"),
    currentValue: requiredNonNegativeInteger(payload.currentValue, "plan_limit_current_value"),
    id: nonEmptyString(payload.id) ?? row.external_key,
    limitValue: requiredNonNegativeInteger(payload.limitValue, "plan_limit_limit_value"),
    message: nonEmptyString(payload.message) ?? row.title ?? "Plan limit event requires review.",
    metric: enumValue(workerPlanLimitMetrics, payload.metric, "plan_limit_metric"),
    organizationUnitId: nonEmptyString(payload.organizationUnitId),
    organizationUnitName: nonEmptyString(payload.organizationUnitName),
    resolvedAt: isoTimestamp(payload.resolvedAt),
    resolvedByName: nonEmptyString(payload.resolvedByName),
    status: enumValue(
      workerPlanLimitEventStatuses,
      payload.status ?? row.status,
      "plan_limit_status"
    ),
    tenantId: tenantExternalKey
  };
}

async function policyViolationFromRow(
  row: UsageOperationalRecordRow,
  tenantExternalKey: string
): Promise<WorkerPolicyViolation> {
  const payload = await verifiedOperationalPayload(row, {
    recordType: "policy_violation",
    tenantExternalKey
  });
  const reasons = stringArray(payload.reasons);
  const entityType = nonEmptyString(payload.entityType);

  if (!entityType || reasons.length === 0) {
    throw new Error("invalid_policy_violation_payload");
  }

  return {
    acknowledgedAt: isoTimestamp(payload.acknowledgedAt),
    acknowledgedBy: nonEmptyString(payload.acknowledgedBy),
    action: enumValue(policyActions, payload.action, "policy_action"),
    actorId: nonEmptyString(payload.actorId) ?? "unknown_actor",
    actorName: nonEmptyString(payload.actorName) ?? "Unknown actor",
    createdAt: requiredIsoTimestamp(payload.createdAt, "policy_violation_created_at"),
    decisionId: nonEmptyString(payload.decisionId) ?? "unknown_decision",
    entityId: nonEmptyString(payload.entityId),
    entityType,
    id: nonEmptyString(payload.id) ?? row.external_key,
    reasons,
    resolutionNote: nonEmptyString(payload.resolutionNote),
    resolvedAt: isoTimestamp(payload.resolvedAt),
    resolvedBy: nonEmptyString(payload.resolvedBy),
    severity: enumValue(policySeverities, payload.severity ?? row.severity, "policy_severity"),
    status: enumValue(policyViolationStatuses, payload.status ?? row.status, "policy_status"),
    tenantId: tenantExternalKey
  };
}

function compliancePolicyPositiveVersion(value: unknown, context: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
    throw new Error(`invalid_${context}`);
  }

  return value;
}

function compliancePolicyVersionFromPayload(value: unknown): WorkerCompliancePolicyRuleVersion {
  if (!isRecord(value)) {
    throw new Error("invalid_compliance_policy_version");
  }

  const organizationUnitIds = compliancePolicyOrganizationUnitIds(value.organizationUnitIds);
  const effectiveAt = isoTimestamp(value.effectiveAt);
  const approvedAt = isoTimestamp(value.approvedAt);
  const createdAt = isoTimestamp(value.createdAt);
  const changeSummary = nonEmptyString(value.changeSummary);
  const approvedByName = nonEmptyString(value.approvedByName);

  if (!createdAt) {
    throw new Error("invalid_compliance_policy_version_created_at");
  }

  return {
    ...(approvedAt ? { approvedAt } : {}),
    ...(approvedByName ? { approvedByName } : {}),
    approvalStatus: enumValue(
      policyRuleApprovalStatuses,
      value.approvalStatus ?? "approved",
      "compliance_policy_approval_status"
    ),
    ...(changeSummary ? { changeSummary } : {}),
    createdAt,
    effect: enumValue(policyRuleEffects, value.effect, "compliance_policy_effect"),
    ...(effectiveAt ? { effectiveAt } : {}),
    ...(organizationUnitIds ? { organizationUnitIds } : {}),
    severity: enumValue(policySeverities, value.severity, "compliance_policy_severity"),
    status: enumValue(policyRuleStatuses, value.status, "compliance_policy_status"),
    version: compliancePolicyPositiveVersion(value.version, "compliance_policy_version")
  };
}

async function compliancePolicyRuleFromRow(input: {
  row: UsageOperationalRecordRow;
  ruleId: string;
  tenantExternalKey: string;
}): Promise<WorkerCompliancePolicyRule> {
  const payload = await verifiedOperationalPayload(input.row, {
    recordType: "compliance_policy",
    tenantExternalKey: input.tenantExternalKey
  });
  const id = nonEmptyString(payload.id) ?? input.row.external_key;
  const tenantId = nonEmptyString(payload.tenantId) ?? input.tenantExternalKey;
  const name = nonEmptyString(payload.name);
  const description = nonEmptyString(payload.description);
  const organizationUnitIds = compliancePolicyOrganizationUnitIds(
    payload.organizationUnitIds
  );
  const versionHistory = Array.isArray(payload.versionHistory)
    ? payload.versionHistory.map(compliancePolicyVersionFromPayload)
    : undefined;
  const effectiveAt = isoTimestamp(payload.effectiveAt);
  const approvedAt = isoTimestamp(payload.approvedAt);
  const updatedAt = isoTimestamp(payload.updatedAt ?? input.row.updated_at);
  const approvedByName = nonEmptyString(payload.approvedByName);
  const changeSummary = nonEmptyString(payload.changeSummary);
  const rollbackVersion = compliancePolicyRollbackVersion(payload.rollbackVersion);
  const previousVersion = payload.previousVersion === undefined
    ? undefined
    : compliancePolicyPositiveVersion(payload.previousVersion, "compliance_policy_previous_version");
  const version = payload.version === undefined
    ? undefined
    : compliancePolicyPositiveVersion(payload.version, "compliance_policy_live_version");

  if (
    id !== input.ruleId ||
    id !== input.row.external_key ||
    tenantId !== input.tenantExternalKey ||
    !name ||
    !description
  ) {
    throw new Error("invalid_compliance_policy_payload");
  }

  return {
    action: enumValue(policyActions, payload.action, "compliance_policy_action"),
    ...(approvedAt ? { approvedAt } : {}),
    ...(approvedByName ? { approvedByName } : {}),
    approvalStatus: enumValue(
      policyRuleApprovalStatuses,
      payload.approvalStatus ?? "approved",
      "compliance_policy_approval_status"
    ),
    ...(changeSummary ? { changeSummary } : {}),
    description,
    effect: enumValue(policyRuleEffects, payload.effect, "compliance_policy_effect"),
    ...(effectiveAt ? { effectiveAt } : {}),
    id,
    name,
    ...(organizationUnitIds ? { organizationUnitIds } : {}),
    ...(previousVersion ? { previousVersion } : {}),
    ...(rollbackVersion ? { rollbackVersion } : {}),
    severity: enumValue(policySeverities, payload.severity ?? input.row.severity, "compliance_policy_severity"),
    status: enumValue(policyRuleStatuses, payload.status ?? input.row.status, "compliance_policy_status"),
    tenantId,
    ...(updatedAt ? { updatedAt } : {}),
    ...(version ? { version } : {}),
    ...(versionHistory?.length ? { versionHistory } : {})
  };
}

async function customerSuccessPlanFromRow(
  row: UsageOperationalRecordRow,
  tenantExternalKey: string
): Promise<WorkerCustomerSuccessPlan> {
  const payload = await verifiedOperationalPayload(row, {
    recordType: "customer_success_plan",
    tenantExternalKey
  });
  const milestones = Array.isArray(payload.milestones) ? payload.milestones : undefined;

  if (!milestones) {
    throw new Error("invalid_customer_success_plan_payload");
  }

  return {
    goals: stringArray(payload.goals),
    lifecycleStage: enumValue(
      customerSuccessLifecycleStages,
      payload.lifecycleStage,
      "customer_success_lifecycle_stage"
    ),
    milestones: milestones.map((item) => {
      if (!isRecord(item)) {
        throw new Error("invalid_customer_success_milestone");
      }

      return {
        completedAt: isoTimestamp(item.completedAt),
        dueAt: isoTimestamp(item.dueAt),
        id: nonEmptyString(item.id) ?? "unknown_customer_success_milestone",
        note: nonEmptyString(item.note),
        ownerRole: safeEnterpriseRole(item.ownerRole, "school_admin"),
        status: enumValue(
          customerSuccessMilestoneStatuses,
          item.status,
          "customer_success_milestone_status"
        ),
        title: nonEmptyString(item.title) ?? "Customer success milestone",
        updatedAt: isoTimestamp(item.updatedAt)
      };
    }),
    ownerName: nonEmptyString(payload.ownerName) ?? "Customer Success",
    tenantId: tenantExternalKey,
    updatedAt: requiredIsoTimestamp(payload.updatedAt ?? row.updated_at, "customer_success_plan_updated_at")
  };
}

async function customerSuccessPlanFromRowForUpdate(
  row: UsageOperationalRecordRow,
  tenantExternalKey: string
): Promise<WorkerCustomerSuccessPlan> {
  const payload = await verifiedOperationalPayload(row, {
    recordType: "customer_success_plan",
    tenantExternalKey
  });
  const milestones = Array.isArray(payload.milestones) ? payload.milestones : undefined;
  const ownerName = nonEmptyString(payload.ownerName);
  const updatedAt = requiredIsoTimestamp(
    payload.updatedAt ?? row.updated_at,
    "customer_success_plan_updated_at"
  );

  if (!milestones?.length || !ownerName) {
    throw new Error("invalid_customer_success_plan_payload");
  }

  const parsedMilestones = milestones.map((item) => {
    if (!isRecord(item)) {
      throw new Error("invalid_customer_success_milestone");
    }

    const completedAt = isoTimestamp(item.completedAt);
    const dueAt = isoTimestamp(item.dueAt);
    const id = nonEmptyString(item.id);
    const milestoneUpdatedAt = isoTimestamp(item.updatedAt);
    const note = nonEmptyString(item.note);
    const status = enumValue(
      customerSuccessMilestoneStatuses,
      item.status,
      "customer_success_milestone_status"
    );
    const title = nonEmptyString(item.title);

    if (
      !id ||
      !title ||
      (item.completedAt !== undefined && item.completedAt !== null && !completedAt) ||
      (item.dueAt !== undefined && item.dueAt !== null && !dueAt) ||
      (item.updatedAt !== undefined && item.updatedAt !== null && !milestoneUpdatedAt) ||
      (completedAt && status !== "completed")
    ) {
      throw new Error("invalid_customer_success_milestone");
    }

    return {
      ...(completedAt ? { completedAt } : {}),
      ...(dueAt ? { dueAt } : {}),
      id,
      ...(note ? { note } : {}),
      ownerRole: enumValue(enterpriseRoles, item.ownerRole, "customer_success_milestone_owner_role"),
      status,
      title,
      ...(milestoneUpdatedAt ? { updatedAt: milestoneUpdatedAt } : {})
    };
  });

  if (new Set(parsedMilestones.map((milestone) => milestone.id)).size !== parsedMilestones.length) {
    throw new Error("invalid_customer_success_milestone_duplicate");
  }

  return {
    goals: stringArray(payload.goals),
    lifecycleStage: enumValue(
      customerSuccessLifecycleStages,
      payload.lifecycleStage,
      "customer_success_lifecycle_stage"
    ),
    milestones: parsedMilestones,
    ownerName,
    tenantId: tenantExternalKey,
    updatedAt
  };
}

function tenantHealthScoreImpact(value: unknown, context: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < -100 || value > 100) {
    throw new Error(`invalid_${context}`);
  }

  return Math.round(value);
}

function tenantHealthSignalFromPayload(
  value: unknown,
  index: number
): WorkerTenantHealthSignal {
  if (!isRecord(value)) {
    throw new Error("invalid_tenant_health_signal");
  }

  const id = nonEmptyString(value.id);
  const label = nonEmptyString(value.label);
  const message = nonEmptyString(value.message);
  const evidence = nonEmptyString(value.evidence);

  if (!id || !label || !message) {
    throw new Error("invalid_tenant_health_signal");
  }

  return {
    ...(evidence ? { evidence } : {}),
    id,
    label,
    message,
    scoreImpact: tenantHealthScoreImpact(value.scoreImpact, `tenant_health_signal_${index}_score_impact`),
    status: enumValue(
      tenantHealthSignalStatuses,
      value.status,
      `tenant_health_signal_${index}_status`
    )
  };
}

async function tenantHealthFromRowForUpdate(
  row: UsageOperationalRecordRow,
  tenantExternalKey: string
): Promise<WorkerTenantHealthScore> {
  const payload = await verifiedOperationalPayload(row, {
    recordType: "tenant_health",
    tenantExternalKey
  });
  const status = enumValue(
    tenantHealthStatuses,
    payload.status ?? row.status,
    "tenant_health_status"
  ) as WorkerTenantHealthScore["status"];
  const generatedAt = requiredIsoTimestamp(
    payload.generatedAt ?? row.updated_at,
    "tenant_health_generated_at"
  );
  const renewalAt = requiredIsoTimestamp(payload.renewalAt, "tenant_health_renewal_at");
  const reviewedAt = isoTimestamp(payload.reviewedAt);
  const reviewedByName = nonEmptyString(payload.reviewedByName);
  const signals = Array.isArray(payload.signals)
    ? payload.signals.map(tenantHealthSignalFromPayload)
    : undefined;
  const recommendedActions = stringArray(payload.recommendedActions);

  if (
    row.external_key !== "tenant_health" ||
    !signals?.length ||
    (Boolean(reviewedAt) !== Boolean(reviewedByName)) ||
    (status !== "healthy" && recommendedActions.length === 0)
  ) {
    throw new Error("invalid_tenant_health_payload");
  }

  return {
    daysToRenewal: requiredNonNegativeInteger(payload.daysToRenewal, "tenant_health_days_to_renewal"),
    generatedAt,
    recommendedActions,
    renewalAt,
    ...(reviewedAt ? { reviewedAt } : {}),
    ...(reviewedByName ? { reviewedByName } : {}),
    score: tenantHealthScoreImpact(payload.score, "tenant_health_score"),
    signals,
    status,
    tenantId: tenantExternalKey
  };
}

function buildWorkerRiskRemediationPlan(input: {
  auditLog: ReturnType<typeof auditEntryFromRow>[];
  generatedAt: string;
  riskRegister: WorkerRiskRegister;
  tenantExternalKey: string;
}): WorkerRiskRemediationPlan | undefined {
  const selectedRisks = input.riskRegister.topRisks
    .filter((risk) => risk.status !== "resolved")
    .slice(0, 8);

  if (!selectedRisks.length) {
    return undefined;
  }

  const creationAudit = input.auditLog.find((entry) =>
    [
      "risk.remediation.plan.created",
      "risk.remediation_plan.created",
      "risk.remediation.created",
      "policy.violation.work_orders.created"
    ].includes(entry.action)
  );

  return {
    actions: selectedRisks.map((risk) => ({
      category: risk.category,
      entityId: risk.entityId,
      entityType: risk.entityType,
      ownerRole: risk.ownerRole,
      recommendedAction: risk.recommendedAction,
      riskId: risk.id,
      severity: risk.severity,
      status: risk.status,
      title: risk.title
    })),
    createdById: creationAudit?.actorId ?? "system",
    createdByName: creationAudit?.actorName ?? "System",
    critical: selectedRisks.filter((risk) => risk.severity === "critical").length,
    generatedAt: creationAudit?.createdAt ?? input.generatedAt,
    info: selectedRisks.filter((risk) => risk.severity === "info").length,
    notificationsCreated: selectedRisks.filter((risk) => risk.ownerRole).length,
    recommendedSequence: uniqueNonEmptyStrings(
      selectedRisks.map((risk) => risk.recommendedAction)
    ).slice(0, 8),
    selectedRiskCount: selectedRisks.length,
    tenantId: input.tenantExternalKey,
    warning: selectedRisks.filter((risk) => risk.severity === "warning").length
  };
}

function buildWorkerTenantHealthScore(input: {
  auditIntegrity: AuditIntegrityReport;
  customerSuccessPlan: WorkerCustomerSuccessPlan;
  generatedAt: string;
  launchReadiness: LaunchReadinessReport;
  policyRemediationEvidence: WorkerPolicyRemediationEvidence;
  renewalAt: string;
  riskRegister: WorkerRiskRegister;
  usageReport: WorkerUsageReport;
}): WorkerTenantHealthScore {
  const generatedAtMs = timestampMs(input.generatedAt) ?? Date.now();
  const renewalAtMs = timestampMs(input.renewalAt) ?? generatedAtMs;
  const daysToRenewal = Math.ceil((renewalAtMs - generatedAtMs) / (24 * 60 * 60 * 1000));
  const blockedMilestones = input.customerSuccessPlan.milestones.filter(
    (milestone) => milestone.status === "blocked"
  ).length;
  const completedMilestones = input.customerSuccessPlan.milestones.filter(
    (milestone) => milestone.status === "completed"
  ).length;
  const openMilestones = input.customerSuccessPlan.milestones.length - completedMilestones;
  const teacherOverage =
    input.usageReport.capacity.teacherSeatLimit > 0 &&
    input.usageReport.capacity.teacherSeatsUsed > input.usageReport.capacity.teacherSeatLimit;
  const studentOverage =
    input.usageReport.capacity.studentLimit > 0 &&
    input.usageReport.capacity.studentsUsed > input.usageReport.capacity.studentLimit;
  const signals: WorkerTenantHealthSignal[] = [
    {
      evidence: `${daysToRenewal} day(s) to renewal`,
      id: "renewal_window",
      label: "Renewal window",
      message:
        daysToRenewal < 0
          ? "Renewal date has passed."
          : daysToRenewal < 30
            ? "Renewal is inside the 30 day window."
            : "Renewal window is healthy.",
      status: daysToRenewal < 0 ? "risk" : daysToRenewal < 30 ? "watch" : "positive"
    },
    {
      evidence: `${input.usageReport.summary.activeTeachers} active teacher(s), ${input.usageReport.summary.activeStudents} active student(s)`,
      id: "adoption",
      label: "Classroom adoption",
      message:
        input.usageReport.summary.activeTeachers && input.usageReport.summary.activeStudents
          ? "Teacher and student adoption evidence is present."
          : "Teacher or student adoption evidence is missing.",
      status:
        input.usageReport.summary.activeTeachers && input.usageReport.summary.activeStudents
          ? "positive"
          : "watch"
    },
    {
      evidence: `${input.launchReadiness.completedRequiredSteps}/${input.launchReadiness.requiredSteps} launch step(s) complete`,
      id: "launch_readiness",
      label: "Launch readiness",
      message: input.launchReadiness.ready
        ? "Launch readiness gates are clear."
        : `${input.launchReadiness.blockers} launch blocker(s) remain.`,
      status: input.launchReadiness.blockers ? "risk" : input.launchReadiness.warnings ? "watch" : "positive"
    },
    {
      evidence: `${input.riskRegister.critical} critical, ${input.riskRegister.open} open risk(s)`,
      id: "enterprise_risk",
      label: "Enterprise risk",
      message: input.riskRegister.critical
        ? "Critical enterprise risk remains open."
        : "Critical enterprise risk is clear.",
      status: input.riskRegister.critical ? "risk" : input.riskRegister.open ? "watch" : "positive"
    },
    {
      evidence: `${input.policyRemediationEvidence.openViolations} open policy violation(s)`,
      id: "policy_remediation",
      label: "Policy remediation",
      message: input.policyRemediationEvidence.openViolations
        ? "Policy remediation evidence is still open."
        : "Policy remediation evidence is clear.",
      status: input.policyRemediationEvidence.criticalOpenViolations
        ? "risk"
        : input.policyRemediationEvidence.openViolations
          ? "watch"
          : "positive"
    },
    {
      evidence: `${completedMilestones}/${input.customerSuccessPlan.milestones.length} milestone(s) complete`,
      id: "customer_success",
      label: "Customer success",
      message: blockedMilestones
        ? "A customer success milestone is blocked."
        : "Customer success milestones are progressing.",
      status: blockedMilestones ? "risk" : openMilestones ? "watch" : "positive"
    },
    {
      evidence: `${input.auditIntegrity.sealedEntries}/${input.auditIntegrity.totalEntries} audit event(s) sealed`,
      id: "audit_integrity",
      label: "Audit integrity",
      message: input.auditIntegrity.valid
        ? "Audit evidence is sealed."
        : input.auditIntegrity.firstInvalidReason ?? "Audit evidence needs review.",
      status: input.auditIntegrity.valid ? "positive" : "risk"
    },
    {
      evidence: `${input.usageReport.capacity.teacherSeatsUsed}/${input.usageReport.capacity.teacherSeatLimit} teacher seats, ${input.usageReport.capacity.studentsUsed}/${input.usageReport.capacity.studentLimit} students`,
      id: "capacity",
      label: "Capacity",
      message: teacherOverage || studentOverage
        ? "Plan capacity is over limit."
        : "Plan capacity is within limits.",
      status: teacherOverage || studentOverage ? "risk" : "positive"
    }
  ];
  const penalty =
    (daysToRenewal < 0 ? 25 : daysToRenewal < 30 ? 10 : daysToRenewal < 90 ? 4 : 0) +
    input.launchReadiness.blockers * 8 +
    input.launchReadiness.warnings * 3 +
    input.riskRegister.critical * 8 +
    input.riskRegister.warning * 2 +
    input.policyRemediationEvidence.criticalOpenViolations * 8 +
    input.policyRemediationEvidence.openViolations * 3 +
    input.policyRemediationEvidence.unresolvedWithoutWorkOrder * 4 +
    (input.auditIntegrity.valid ? 0 : 25) +
    input.usageReport.summary.blockedPlanEvents * 5 +
    blockedMilestones * 8 +
    openMilestones * 2 +
    (teacherOverage || studentOverage ? 12 : 0);
  const score = Math.max(0, Math.min(100, 100 - penalty));
  const status = !input.auditIntegrity.valid ||
    input.riskRegister.critical > 0 ||
    input.launchReadiness.blockers > 0 ||
    score < 60
    ? "critical"
    : score < 75 || signals.some((signal) => signal.status === "risk")
      ? "at_risk"
      : score < 88 || signals.some((signal) => signal.status === "watch")
        ? "watch"
        : "healthy";

  return {
    daysToRenewal,
    generatedAt: input.generatedAt,
    recommendedActions: uniqueNonEmptyStrings(
      signals
        .filter((signal) => signal.status !== "positive")
        .map((signal) => signal.message)
    ).slice(0, 8),
    renewalAt: input.renewalAt,
    score,
    signals,
    status
  };
}

function buildWorkerRenewalEvidencePacket(input: {
  auditIntegrity: AuditIntegrityReport;
  auditLog: ReturnType<typeof auditEntryFromRow>[];
  customerSuccessPlan: WorkerCustomerSuccessPlan;
  generatedAt: string;
  launchReadiness: LaunchReadinessReport;
  policyRemediationEvidence: WorkerPolicyRemediationEvidence;
  riskRegister: WorkerRiskRegister;
  tenantExternalKey: string;
  tenantProfile: RiskRegisterTenantProfile;
  usageReport: WorkerUsageReport;
}): WorkerRenewalEvidencePacket {
  const renewalAt = requiredIsoTimestamp(input.tenantProfile.renewalAt, "renewal_evidence_renewal_at");
  const tenantHealth = buildWorkerTenantHealthScore({
    auditIntegrity: input.auditIntegrity,
    customerSuccessPlan: input.customerSuccessPlan,
    generatedAt: input.generatedAt,
    launchReadiness: input.launchReadiness,
    policyRemediationEvidence: input.policyRemediationEvidence,
    renewalAt,
    riskRegister: input.riskRegister,
    usageReport: input.usageReport
  });
  const riskRemediationPlan = buildWorkerRiskRemediationPlan({
    auditLog: input.auditLog,
    generatedAt: input.generatedAt,
    riskRegister: input.riskRegister,
    tenantExternalKey: input.tenantExternalKey
  });
  const launchBlockers = input.launchReadiness.checks.filter(
    (check) => check.blocking && check.status === "blocked"
  );
  const openPolicyViolations = input.policyRemediationEvidence.items.filter(
    (violation) => violation.status !== "resolved"
  );
  const blockedLimitEvents = input.usageReport.recentLimitEvents.filter(
    (event) => event.status === "blocked"
  );
  const incompleteMilestones = input.customerSuccessPlan.milestones.filter(
    (milestone) => milestone.status !== "completed"
  );
  const risks = [
    ...input.riskRegister.topRisks.map((risk) => ({
      evidence: risk.evidence ?? risk.recommendedAction,
      id: `enterprise_${risk.id}`,
      label: risk.title,
      message: risk.message,
      severity: risk.severity
    })),
    ...tenantHealth.signals
      .filter((signal) => signal.status !== "positive")
      .map((signal) => ({
        evidence: signal.evidence,
        id: `health_${signal.id}`,
        label: signal.label,
        message: signal.message,
        severity: signal.status === "risk" ? "critical" as const : "warning" as const
      })),
    ...launchBlockers.map((check) => ({
      evidence: check.evidence,
      id: `launch_${check.id}`,
      label: check.title,
      message: check.message,
      severity: "critical" as const
    })),
    ...openPolicyViolations.slice(0, 5).map((violation) => ({
      evidence: violation.resolutionNote,
      id: `policy_${violation.violationId}`,
      label: "Policy violation",
      message: violation.reasons.join(" "),
      severity: violation.severity
    })),
    ...blockedLimitEvents.slice(0, 5).map((event) => ({
      evidence: `${event.currentValue}/${event.limitValue}`,
      id: `capacity_${event.id}`,
      label: event.metric.replace(/_/g, " "),
      message: event.message,
      severity: "critical" as const
    }))
  ];
  const uniqueRisks = Array.from(new Map(risks.map((risk) => [risk.id, risk])).values())
    .slice(0, 16);
  const criticalRiskCount = Math.max(
    input.riskRegister.critical,
    uniqueRisks.filter((risk) => risk.severity === "critical").length
  );
  const readinessScore = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        tenantHealth.score +
          (input.launchReadiness.ready ? 6 : -launchBlockers.length * 6) -
          input.riskRegister.critical * 3 -
          openPolicyViolations.length * 4 -
          input.policyRemediationEvidence.criticalOpenViolations * 8 -
          input.policyRemediationEvidence.unresolvedWithoutWorkOrder * 4 -
          (input.auditIntegrity.valid ? 0 : 25) -
          blockedLimitEvents.length * 5 -
          incompleteMilestones.filter((milestone) => milestone.status === "blocked").length * 8
      )
    )
  );
  const readinessStatus =
    !input.auditIntegrity.valid || criticalRiskCount || readinessScore < 60
      ? "blocked"
      : uniqueRisks.length || readinessScore < 82
        ? "needs_attention"
        : "ready";
  const completedMilestones =
    input.customerSuccessPlan.milestones.length - incompleteMilestones.length;
  const proofPoints = [
    `${input.usageReport.summary.resourcesGenerated} classroom resources generated in the current usage window.`,
    `${input.usageReport.summary.pdfExports} printable PDF exports created for classroom delivery.`,
    `${input.usageReport.summary.activeTeachers} active teachers and ${input.usageReport.summary.activeStudents} active students represented in the tenant.`,
    `${input.usageReport.summary.auditEvents} audit events captured for governance evidence.`,
    input.auditIntegrity.valid
      ? `${input.auditIntegrity.sealedEntries}/${input.auditIntegrity.totalEntries} audit event(s) sealed in the integrity chain.`
      : `Audit integrity failed: ${input.auditIntegrity.firstInvalidReason ?? "invalid chain"}.`,
    `${input.policyRemediationEvidence.resolvedViolations} policy violation(s) resolved; ${input.policyRemediationEvidence.completedWorkOrders} remediation work order(s) completed.`,
    `${completedMilestones}/${input.customerSuccessPlan.milestones.length} customer success milestones completed.`
  ];
  const requiredActions = uniqueNonEmptyStrings([
    ...tenantHealth.recommendedActions,
    ...input.riskRegister.topRisks.map((risk) => risk.recommendedAction),
    ...(riskRemediationPlan?.recommendedSequence ?? []),
    input.policyRemediationEvidence.openViolations
      ? "Resolve open policy remediation evidence before renewal sign-off."
      : undefined,
    input.policyRemediationEvidence.unresolvedWithoutWorkOrder
      ? "Create remediation work orders for open policy violations without owners."
      : undefined,
    !input.auditIntegrity.valid
      ? "Resolve audit integrity failure before renewal evidence can be approved."
      : undefined,
    ...launchBlockers.map((check) => check.message),
    ...incompleteMilestones.map((milestone) => `Complete success milestone: ${milestone.title}.`),
    ...openPolicyViolations.slice(0, 3).map((violation) => violation.reasons.join(" "))
  ]).slice(0, 8);

  return {
    auditIntegrity: input.auditIntegrity,
    capacity: input.usageReport.capacity,
    customerSuccessPlan: input.customerSuccessPlan,
    daysToRenewal: tenantHealth.daysToRenewal,
    executiveSummary: [
      `${input.tenantProfile.name} is ${readinessStatus.replace(/_/g, " ")} for renewal with a health score of ${tenantHealth.score}.`,
      `${input.usageReport.summary.resourcesGenerated} resources and ${input.usageReport.summary.pdfExports} PDF exports show classroom adoption this month.`,
      input.launchReadiness.ready
        ? "Launch readiness gates are clear for district-wide rollout evidence."
        : `${input.launchReadiness.blockers} launch blocker(s) must be resolved before renewal review.`,
      `${completedMilestones}/${input.customerSuccessPlan.milestones.length} customer success milestones are complete.`
    ],
    generatedAt: input.generatedAt,
    launchReadiness: input.launchReadiness,
    periodEnd: input.usageReport.periodEnd,
    periodStart: input.usageReport.periodStart,
    policyRemediationEvidence: input.policyRemediationEvidence,
    proofPoints,
    readinessScore,
    readinessStatus,
    renewalAt,
    requiredActions,
    riskRegister: input.riskRegister,
    riskRemediationPlan,
    risks: uniqueRisks,
    sections: [
      {
        heading: "Enterprise Risk Register",
        items: [
          `${input.riskRegister.total} total enterprise risk item(s)`,
          `${input.riskRegister.critical} critical risk item(s)`,
          `${input.riskRegister.open} open risk item(s)`,
          `${input.riskRegister.watch} watch risk item(s)`
        ]
      },
      {
        heading: "Risk Remediation Evidence",
        items: riskRemediationPlan
          ? [
              `${riskRemediationPlan.selectedRiskCount} risk item(s) selected in the latest remediation plan`,
              `${riskRemediationPlan.notificationsCreated} owner notification(s) created`,
              `${riskRemediationPlan.actions.length} remediation action(s) tracked`
            ]
          : ["No risk remediation plan has been created yet."]
      },
      {
        heading: "Adoption Evidence",
        items: [
          `${input.usageReport.summary.activeTeachers} active teachers`,
          `${input.usageReport.summary.resourcesGenerated} generated resources`,
          `${input.usageReport.summary.pdfExports} exported PDFs`
        ]
      },
      {
        heading: "Governance Evidence",
        items: [
          `${input.usageReport.summary.auditEvents} audit events in period`,
          `${input.auditIntegrity.sealedEntries}/${input.auditIntegrity.totalEntries} audit event(s) sealed`,
          input.auditIntegrity.latestHash
            ? `Latest audit hash ${input.auditIntegrity.latestHash}`
            : "No audit hash yet",
          `${input.usageReport.summary.openPolicyViolations} open policy violation(s)`,
          `${input.policyRemediationEvidence.activeWorkOrders} active policy remediation work order(s)`,
          `${input.policyRemediationEvidence.completedWorkOrders} completed policy remediation work order(s)`,
          `${input.policyRemediationEvidence.unresolvedWithoutWorkOrder} open policy violation(s) without an active work order`,
          `${input.usageReport.summary.blockedPlanEvents} blocked plan event(s)`
        ]
      },
      {
        heading: "Implementation Evidence",
        items: [
          `${input.launchReadiness.completedRequiredSteps}/${input.launchReadiness.requiredSteps} required launch steps complete`,
          `${input.launchReadiness.blockers} launch blocker(s)`,
          `${launchEvidenceImplementationSummary(input.launchReadiness).percentComplete}% implementation checklist complete`
        ]
      },
      {
        heading: "Customer Success Evidence",
        items: [
          `${input.customerSuccessPlan.ownerName} owns the success plan`,
          `${completedMilestones}/${input.customerSuccessPlan.milestones.length} milestones complete`,
          `${incompleteMilestones.length} milestone(s) still open`
        ]
      }
    ],
    tenantHealth,
    tenantId: input.tenantExternalKey,
    usageSummary: input.usageReport.summary
  };
}

function workerRiskSeverityScore(severity: WorkerRiskSeverity): number {
  if (severity === "critical") {
    return 3;
  }

  return severity === "warning" ? 2 : 1;
}

function workerRiskStatusScore(status: WorkerRiskStatus): number {
  if (status === "open") {
    return 3;
  }

  return status === "watch" ? 2 : 1;
}

function workerRiskTimestamp(value: string): number {
  return timestampMs(value) ?? 0;
}

function workerRiskIdFor(input: {
  category: WorkerRiskCategory;
  entityId?: string;
  entityType?: string;
  title: string;
}): string {
  return [
    "risk",
    input.category,
    input.entityType ?? "tenant",
    input.entityId ?? input.title
  ]
    .join("_")
    .toLowerCase()
    .replace(/[^a-z0-9_:-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");
}

function safeEnterpriseRole(value: unknown, fallback: EnterpriseRole): EnterpriseRole {
  const candidate = nonEmptyString(value);

  return candidate && enterpriseRoles.has(candidate as EnterpriseRole)
    ? (candidate as EnterpriseRole)
    : fallback;
}

function riskRegisterTenantProfileFromRow(
  row: QueryResultRow | undefined,
  tenantExternalKey: string
): RiskRegisterTenantProfile {
  const baseProfile = procurementTenantProfileFromRow(row, tenantExternalKey);
  const settings = isRecord(row?.settings) ? row.settings : {};
  const billing = isRecord(settings.billing) ? settings.billing : settings;

  return {
    ...baseProfile,
    billingEmail: nonEmptyString(billing.billingEmail),
    billingStatus: enumValue(workerBillingStatuses, row?.billing_status, "risk_register_billing_status"),
    renewalAt: isoTimestamp(billing.renewalAt)
  };
}

async function riskRegisterVerifiedOperationalRows(
  rows: QueryResultRow[],
  tenantExternalKey: string
): Promise<UsageOperationalRecordRow[]> {
  const operationalRows = rows.map((row) =>
    usageOperationalRecordRowFromQueryRow(
      row,
      nonEmptyString(row.record_type) ?? "unknown_operational_record"
    )
  );

  await Promise.all(
    operationalRows.map(async (row) => {
      await assertOperationalRecordPayloadDigest(row);
      const payload = row.payload;

      if (!isRecord(payload)) {
        throw new Error("invalid_risk_register_operational_payload");
      }
      if (nonEmptyString(payload.tenantId) !== tenantExternalKey) {
        throw new Error("invalid_risk_register_operational_tenant");
      }
    })
  );

  return operationalRows;
}

function riskRegisterRowsForType(rows: UsageOperationalRecordRow[], recordType: string) {
  return rows.filter((row) => row.record_type === recordType);
}

async function riskRegisterTenantHealthFromRows(
  rows: UsageOperationalRecordRow[],
  tenantExternalKey: string
): Promise<RiskRegisterTenantProfile["tenantHealth"]> {
  const row = rows[0];

  if (!row) {
    return undefined;
  }

  const payload = await verifiedOperationalPayload(row, {
    recordType: "tenant_health",
    tenantExternalKey
  });
  const status = enumValue(tenantHealthStatuses, payload.status, "tenant_health_status");

  return {
    generatedAt: isoTimestamp(payload.generatedAt ?? row.updated_at),
    recommendedActions: stringArray(payload.recommendedActions),
    score: boundedNumber(payload.score, 0, 0, 100),
    status
  };
}

async function dataSubjectRequestRiskFromRow(
  row: UsageOperationalRecordRow,
  tenantExternalKey: string
): Promise<WorkerRiskItem | undefined> {
  const payload = await verifiedOperationalPayload(row, {
    recordType: "data_subject_request",
    tenantExternalKey
  });
  const status = enumValue(dataSubjectRequestStatuses, payload.status ?? row.status, "data_subject_request_status");

  if (status !== "open" && status !== "in_review") {
    return undefined;
  }

  const requestType = nonEmptyString(payload.requestType) ?? "data request";
  const requesterName = nonEmptyString(payload.requesterName) ?? "Unknown requester";
  const createdAt = requiredIsoTimestamp(payload.createdAt ?? row.updated_at, "data_subject_request_created_at");
  const title = `Data request: ${requestType.replace(/_/g, " ")}`;

  return {
    category: "data_governance",
    detectedAt: createdAt,
    entityId: nonEmptyString(payload.id) ?? row.external_key,
    entityType: "data_subject_request",
    evidence: `${requesterName} - ${status.replace(/_/g, " ")}`,
    id: workerRiskIdFor({
      category: "data_governance",
      entityId: nonEmptyString(payload.id) ?? row.external_key,
      entityType: "data_subject_request",
      title
    }),
    message: "A data subject request is still active and should stay inside SLA.",
    ownerRole: "school_admin",
    recommendedAction: "Review the request, complete required export/deletion steps, and record the outcome.",
    severity: status === "open" ? "warning" : "info",
    status: status === "open" ? "open" : "watch",
    title
  };
}

async function buildWorkerRiskRegister(input: {
  aiSafetyEvaluations: AiSafetyEvaluation[];
  generatedAt: string;
  operationalRows: UsageOperationalRecordRow[];
  policy: LaunchOperationsPolicy;
  tenantExternalKey: string;
  tenantProfile: RiskRegisterTenantProfile;
}): Promise<WorkerRiskRegister> {
  const now = Date.parse(input.generatedAt);
  const items: WorkerRiskItem[] = [];
  const addRisk = (
    risk: Omit<WorkerRiskItem, "detectedAt" | "id" | "status"> &
      Partial<Pick<WorkerRiskItem, "detectedAt" | "id" | "status">>
  ) => {
    items.push({
      ...risk,
      detectedAt: risk.detectedAt ?? input.generatedAt,
      id:
        risk.id ??
        workerRiskIdFor({
          category: risk.category,
          entityId: risk.entityId,
          entityType: risk.entityType,
          title: risk.title
        }),
      status: risk.status ?? (risk.severity === "info" ? "watch" : "open")
    });
  };
  const serviceHealthChecks = riskRegisterRowsForType(input.operationalRows, "service_health_check")
    .map((row) =>
      checkFromServiceHealthRow(
        serviceHealthRowFromQueryRow(row),
        input.tenantExternalKey
      )
    );
  const continuityRows = [
    ...riskRegisterRowsForType(input.operationalRows, "continuity_backup"),
    ...riskRegisterRowsForType(input.operationalRows, "restore_drill")
  ];
  const continuitySummary = buildContinuitySummary({
    backups: continuityRows
      .filter((row) => row.record_type === "continuity_backup")
      .map((row) => continuityBackupFromRow(row, input.tenantExternalKey)),
    restoreDrills: continuityRows
      .filter((row) => row.record_type === "restore_drill")
      .map((row) => restoreDrillFromRow(row, input.tenantExternalKey)),
    tenantExternalKey: input.tenantExternalKey
  });
  const supportSummary = buildSupportSlaSummary(
    riskRegisterRowsForType(input.operationalRows, "support_case")
      .map((row) =>
        supportCaseFromRow(supportCaseRowFromQueryRow(row), input.tenantExternalKey)
      ),
    input.tenantExternalKey
  );
  const accessibilitySummary = buildAccessibilitySummary(
    riskRegisterRowsForType(input.operationalRows, "accessibility_artifact")
      .map((row) =>
        accessibilityArtifactFromRow(
          accessibilityArtifactRowFromQueryRow(row),
          input.tenantExternalKey
        )
      ),
    input.tenantExternalKey
  );
  const legalPrivacySummary = buildLegalPrivacySummary(
    riskRegisterRowsForType(input.operationalRows, "legal_document")
      .map((row) =>
        legalDocumentFromRow(legalDocumentRowFromQueryRow(row), input.tenantExternalKey)
      ),
    input.tenantExternalKey
  );
  const launchWorkOrders = riskRegisterRowsForType(input.operationalRows, "launch_work_order")
    .map((row) => {
      const workOrder = launchWorkOrderFromRow(
        {
          external_key: row.external_key,
          organization_unit_external_key: null,
          organization_unit_name: null,
          payload: row.payload,
          status: row.status,
          title: row.title,
          updated_at: row.updated_at
        },
        input.tenantExternalKey
      );

      return {
        ...workOrder,
        slaStatus: launchWorkOrderSlaStatusFor({
          now,
          policy: input.policy,
          workOrder
        })
      };
    });
  const incidents = riskRegisterRowsForType(input.operationalRows, "enterprise_incident")
    .map((row) => enterpriseIncidentFromRow(row as EnterpriseIncidentRow, input.tenantExternalKey));
  const policyViolations = await Promise.all(
    riskRegisterRowsForType(input.operationalRows, "policy_violation")
      .map((row) => policyViolationFromRow(row, input.tenantExternalKey))
  );
  const planLimitEvents = await Promise.all(
    riskRegisterRowsForType(input.operationalRows, "plan_limit_event")
      .map((row) => planLimitEventFromRow(row, input.tenantExternalKey))
  );
  const dataSubjectRisks = (
    await Promise.all(
      riskRegisterRowsForType(input.operationalRows, "data_subject_request")
        .slice(0, 5)
        .map((row) => dataSubjectRequestRiskFromRow(row, input.tenantExternalKey))
    )
  ).filter((risk): risk is WorkerRiskItem => Boolean(risk));
  const tenantHealth = await riskRegisterTenantHealthFromRows(
    riskRegisterRowsForType(input.operationalRows, "tenant_health"),
    input.tenantExternalKey
  );

  input.aiSafetyEvaluations
    .filter(
      (evaluation) =>
        evaluation.status === "blocked" ||
        evaluation.status === "needs_review" ||
        evaluation.riskLevel === "high" ||
        evaluation.riskLevel === "medium"
    )
    .slice(0, 8)
    .forEach((evaluation) => {
      const severity =
        evaluation.status === "blocked" || evaluation.riskLevel === "high"
          ? "critical"
          : "warning";

      addRisk({
        category: "ai_safety",
        detectedAt: evaluation.checkedAt,
        entityId: evaluation.id,
        entityType: "ai_safety_evaluation",
        evidence: evaluation.flags.length
          ? evaluation.flags.slice(0, 3).map((flag) => flag.message).join(", ")
          : `${evaluation.resourceType} - ${evaluation.gradeLevel}`,
        message:
          severity === "critical"
            ? "A resource is blocked or high risk and should not move to classroom use."
            : "A resource needs curriculum review before broad classroom use.",
        ownerRole: "curriculum_lead",
        recommendedAction:
          "Review the generated resource, resolve the approval decision, or keep it blocked from assignment.",
        severity,
        status: severity === "critical" ? "open" : "watch",
        title: `AI safety review: ${evaluation.resourceTitle}`
      });
    });

  policyViolations
    .filter((violation) => violation.status !== "resolved")
    .slice(0, 8)
    .forEach((violation) => {
      addRisk({
        category: "policy",
        detectedAt: violation.createdAt,
        entityId: violation.id,
        entityType: "policy_violation",
        evidence: violation.reasons.slice(0, 3).join(" "),
        message: violation.reasons[0] ?? "A tenant policy violation needs administrator review.",
        ownerRole: "school_admin",
        recommendedAction:
          violation.status === "open"
            ? "Acknowledge the violation, assign an owner, and document the resolution path."
            : "Confirm the acknowledged violation has a resolution note and close it when remediated.",
        severity: violation.severity,
        status: violation.status === "open" ? "open" : "watch",
        title: `Policy violation: ${violation.entityType}`
      });
    });

  launchWorkOrders
    .filter((workOrder) => workOrder.status !== "completed")
    .forEach((workOrder) => {
      const dueTime = timestampMs(workOrder.dueAt);
      const isOverdue = dueTime !== undefined && dueTime < now;
      const slaStatus = workOrder.slaStatus ?? (isOverdue ? "overdue" : "on_track");
      const shouldInclude =
        workOrder.status === "blocked" ||
        slaStatus === "due_soon" ||
        slaStatus === "overdue" ||
        slaStatus === "breached" ||
        isOverdue;

      if (!shouldInclude) {
        return;
      }

      const severity =
        workOrder.status === "blocked" ||
        slaStatus === "breached" ||
        (workOrder.escalationLevel ?? 0) >= 2
          ? "critical"
          : "warning";

      addRisk({
        category: "launch",
        detectedAt: workOrder.updatedAt ?? workOrder.createdAt,
        entityId: workOrder.id,
        entityType: "launch_work_order",
        evidence: `${workOrder.organizationUnitName} - ${slaStatus.replace(/_/g, " ")} - due ${workOrder.dueAt}`,
        message:
          severity === "critical"
            ? "A launch work order is blocked, breached, or escalated."
            : "A launch work order is due soon or overdue.",
        ownerRole: "school_admin",
        recommendedAction:
          "Assign an owner, update the status, and run the SLA monitor after remediation.",
        severity,
        title: `Launch work order: ${workOrder.title}`
      });
    });

  incidents
    .filter((incident) => incident.status !== "resolved")
    .slice(0, 8)
    .forEach((incident) => {
      const slaStatus = incident.slaStatus ?? "on_track";
      const severity =
        incident.severity === "sev1" || slaStatus === "breached"
          ? "critical"
          : incident.severity === "sev2"
            ? "warning"
            : "info";

      addRisk({
        category: "incident_response",
        detectedAt: incident.updatedAt ?? incident.createdAt,
        entityId: incident.id,
        entityType: "enterprise_incident",
        evidence: `${incident.severity.toUpperCase()} - ${slaStatus.replace(/_/g, " ")} - due ${incident.dueAt}`,
        message: `${incident.impact} Incident status is ${incident.status.replace(/_/g, " ")}.`,
        ownerRole: safeEnterpriseRole(incident.ownerRole, "school_admin"),
        recommendedAction:
          "Run the incident runbook, keep the remediation work order current, and capture postmortem evidence.",
        severity,
        status: severity === "critical" ? "open" : "watch",
        title: `Incident response: ${incident.title}`
      });
    });

  serviceHealthChecks
    .filter((check) => check.status === "down" || check.status === "degraded")
    .slice(0, 8)
    .forEach((check) => {
      addRisk({
        category: "service_health",
        detectedAt: check.checkedAt,
        entityId: check.id,
        entityType: "service_health",
        evidence: check.evidence.slice(0, check.id === "enterprise_storage" ? 3 : 1).join(" ") || undefined,
        message: `${check.name} is ${check.status}; observed latency is ${check.latencyMs}ms with ${check.uptimePercent}% uptime.`,
        ownerRole: safeEnterpriseRole(check.ownerRole, "owner"),
        recommendedAction:
          check.action ??
          (check.status === "down"
            ? "Open an incident and route remediation to the service owner."
            : "Monitor service health and attach remediation evidence if degradation persists."),
        severity: check.status === "down" ? "critical" : "warning",
        status: check.status === "down" ? "open" : "watch",
        title: `${check.name} service health is ${check.status}`
      });
    });

  if (continuitySummary.status !== "ready") {
    addRisk({
      category: "continuity",
      detectedAt: continuitySummary.generatedAt,
      entityId: input.tenantExternalKey,
      entityType: "enterprise",
      evidence:
        continuitySummary.recommendedActions[0] ??
        "Continuity evidence requires a recent successful backup and restore drill.",
      message: `${continuitySummary.completedBackups} completed backup(s), ${continuitySummary.failedBackups} failed backup(s), latest restore drill ${continuitySummary.latestRestoreDrillStatus ?? "missing"}.`,
      ownerRole: "owner",
      recommendedAction:
        continuitySummary.recommendedActions[0] ??
        "Complete continuity backup and restore validation before rollout expansion.",
      severity: continuitySummary.status === "blocked" ? "critical" : "warning",
      status: continuitySummary.status === "blocked" ? "open" : "watch",
      title: "Backup and restore continuity needs evidence"
    });
  }

  if (legalPrivacySummary.status !== "ready") {
    addRisk({
      category: "legal_privacy",
      detectedAt: legalPrivacySummary.generatedAt,
      entityId: input.tenantExternalKey,
      entityType: "enterprise",
      evidence:
        legalPrivacySummary.recommendedActions[0] ??
        "Legal/privacy evidence must be complete before district expansion.",
      message: `${legalPrivacySummary.accepted}/${legalPrivacySummary.documentsTotal} legal document(s) accepted; ${legalPrivacySummary.expired} expired, ${legalPrivacySummary.pending} pending.`,
      ownerRole: "owner",
      recommendedAction:
        legalPrivacySummary.recommendedActions[0] ??
        "Complete legal/privacy review and attach acceptance evidence.",
      severity: legalPrivacySummary.status === "blocked" ? "critical" : "warning",
      status: legalPrivacySummary.status === "blocked" ? "open" : "watch",
      title: "Legal and privacy readiness needs evidence"
    });
  }

  if (supportSummary.status !== "ready") {
    addRisk({
      category: "support_sla",
      detectedAt: supportSummary.generatedAt,
      entityId: supportSummary.cases.find((caseItem) => caseItem.slaStatus === "breached")?.id,
      entityType: "support_case",
      evidence:
        supportSummary.recommendedActions[0] ??
        "Support coverage evidence must be ready before district expansion.",
      message: `${supportSummary.active} active support case(s), ${supportSummary.breached} breached, ${supportSummary.dueSoon} due soon.`,
      ownerRole: "school_admin",
      recommendedAction:
        supportSummary.recommendedActions[0] ??
        "Resolve support SLA issues and attach response evidence.",
      severity: supportSummary.status === "blocked" ? "critical" : "warning",
      status: supportSummary.status === "blocked" ? "open" : "watch",
      title: "Support SLA readiness needs attention"
    });
  }

  if (accessibilitySummary.status !== "ready") {
    addRisk({
      category: "accessibility",
      detectedAt: accessibilitySummary.generatedAt,
      entityId: accessibilitySummary.artifacts.find((artifact) => artifact.status !== "ready")?.id,
      entityType: "accessibility_artifact",
      evidence:
        accessibilitySummary.recommendedActions[0] ??
        "Accessibility evidence must be complete before district procurement review.",
      message: `${accessibilitySummary.ready}/${accessibilitySummary.artifactsTotal} accessibility artifact(s) ready; ${accessibilitySummary.blocked} blocked, ${accessibilitySummary.needsReview} need review.`,
      ownerRole: "school_admin",
      recommendedAction:
        accessibilitySummary.recommendedActions[0] ??
        "Complete accessibility review and attach evidence.",
      severity: accessibilitySummary.status === "blocked" ? "critical" : "warning",
      status: accessibilitySummary.status === "blocked" ? "open" : "watch",
      title: "Accessibility readiness needs evidence"
    });
  }

  if (input.tenantProfile.ssoStatus !== "connected" || !input.tenantProfile.ssoEnforcedForStaff) {
    addRisk({
      category: "security",
      entityId: "tenant_sso",
      entityType: "sso_configuration",
      evidence: `${input.tenantProfile.ssoProvider} - ${input.tenantProfile.ssoStatus} - staff enforcement ${
        input.tenantProfile.ssoEnforcedForStaff ? "on" : "off"
      }`,
      message: "Enterprise launch requires connected and enforced staff identity controls.",
      ownerRole: "owner",
      recommendedAction: "Connect the identity provider and enforce SSO for staff before launch.",
      severity: "critical",
      title: "Staff SSO is not launch-ready"
    });
  }

  if (
    input.tenantProfile.dataRetentionDays <= 0 ||
    !input.tenantProfile.allowedEmailDomains.length
  ) {
    addRisk({
      category: "security",
      detectedAt: input.generatedAt,
      entityId: "tenant_security_policy",
      entityType: "security_policy",
      evidence: `${input.tenantProfile.dataRetentionDays} retention days, ${input.tenantProfile.allowedEmailDomains.length} domain(s)`,
      message: "Allowed email domains and data retention days must be explicit for school rollout.",
      ownerRole: "owner",
      recommendedAction: "Set allowed email domains and a positive retention period.",
      severity: "warning",
      status: "watch",
      title: "Security policy is incomplete"
    });
  }

  if (input.tenantProfile.billingStatus !== "active") {
    const severity = input.tenantProfile.billingStatus === "trialing" ? "warning" : "critical";

    addRisk({
      category: "billing",
      detectedAt: input.tenantProfile.renewalAt ?? input.generatedAt,
      entityId: input.tenantExternalKey,
      entityType: "tenant_account",
      evidence: input.tenantProfile.billingEmail,
      message: `Tenant billing is ${input.tenantProfile.billingStatus.replace(/_/g, " ")}.`,
      ownerRole: "owner",
      recommendedAction:
        severity === "critical"
          ? "Resolve billing before school-wide launch or renewal workflows."
          : "Confirm billing owner and conversion timeline before pilot expansion.",
      severity,
      status: severity === "critical" ? "open" : "watch",
      title: "Billing status needs attention"
    });
  }

  planLimitEvents
    .filter((event) => event.status !== "resolved")
    .slice(0, 8)
    .forEach((event) => {
      addRisk({
        category: "capacity",
        detectedAt: event.createdAt,
        entityId: event.id,
        entityType: "plan_limit_event",
        evidence: `${event.currentValue}/${event.limitValue}${
          event.organizationUnitName ? ` - ${event.organizationUnitName}` : ""
        }`,
        message: event.message,
        ownerRole: "owner",
        recommendedAction: "Increase the relevant plan limit or reduce pending roster changes.",
        severity: event.status === "blocked" ? "critical" : "warning",
        status: event.status === "blocked" ? "open" : "watch",
        title: `Capacity limit: ${event.metric.replace(/_/g, " ")}`
      });
    });

  items.push(...dataSubjectRisks);

  if (tenantHealth?.status === "at_risk" || tenantHealth?.status === "critical") {
    addRisk({
      category: "customer_health",
      detectedAt: tenantHealth.generatedAt ?? input.generatedAt,
      entityId: input.tenantExternalKey,
      entityType: "tenant_health",
      evidence: tenantHealth.recommendedActions[0],
      message: `Tenant health is ${tenantHealth.status.replace(/_/g, " ")} with a score of ${tenantHealth.score}.`,
      ownerRole: "school_admin",
      recommendedAction:
        tenantHealth.recommendedActions[0] ??
        "Run customer success review and assign success-plan remediation owners.",
      severity: tenantHealth.status === "critical" ? "critical" : "warning",
      status: tenantHealth.status === "critical" ? "open" : "watch",
      title: "Tenant health is below target"
    });
  }

  const sortedItems = Array.from(new Map(items.map((item) => [item.id, item])).values())
    .sort((first, second) => {
      const severityDelta =
        workerRiskSeverityScore(second.severity) - workerRiskSeverityScore(first.severity);

      if (severityDelta !== 0) {
        return severityDelta;
      }

      const statusDelta = workerRiskStatusScore(second.status) - workerRiskStatusScore(first.status);

      if (statusDelta !== 0) {
        return statusDelta;
      }

      return workerRiskTimestamp(second.detectedAt) - workerRiskTimestamp(first.detectedAt);
    })
    .slice(0, 50);

  return {
    critical: sortedItems.filter((item) => item.severity === "critical").length,
    generatedAt: input.generatedAt,
    info: sortedItems.filter((item) => item.severity === "info").length,
    items: sortedItems,
    open: sortedItems.filter((item) => item.status === "open").length,
    resolved: sortedItems.filter((item) => item.status === "resolved").length,
    tenantId: input.tenantExternalKey,
    topRisks: sortedItems.slice(0, 5),
    total: sortedItems.length,
    warning: sortedItems.filter((item) => item.severity === "warning").length,
    watch: sortedItems.filter((item) => item.status === "watch").length
  };
}

async function usageReportFromRows(input: {
  actionActivityRows: QueryResultRow[];
  analyticsRow: QueryResultRow | undefined;
  auditCountRow: QueryResultRow | undefined;
  blockedPlanEventsCountRow: QueryResultRow | undefined;
  openPolicyViolationsCountRow: QueryResultRow | undefined;
  periodEnd: string;
  periodStart: string;
  planLimitRows: QueryResultRow[];
  planUsageRow: QueryResultRow | undefined;
  policyViolationRows: QueryResultRow[];
  recentAuditRows: QueryResultRow[];
  roleActivityRows: QueryResultRow[];
  tenantExternalKey: string;
}): Promise<WorkerUsageReport> {
  if (!input.analyticsRow || !input.planUsageRow) {
    throw new Error("usage_report_read_model_missing");
  }

  const analytics = await analyticsFromRow(analyticsRowFromQueryRow(input.analyticsRow));
  const capacity = await planUsageFromRow(
    usageOperationalRecordRowFromQueryRow(input.planUsageRow, "plan_usage_snapshot"),
    input.tenantExternalKey
  );
  const recentLimitEvents = await Promise.all(
    input.planLimitRows.map((row) =>
      planLimitEventFromRow(
        usageOperationalRecordRowFromQueryRow(row, "plan_limit_event"),
        input.tenantExternalKey
      )
    )
  );
  const recentPolicyViolations = await Promise.all(
    input.policyViolationRows.map((row) =>
      policyViolationFromRow(
        usageOperationalRecordRowFromQueryRow(row, "policy_violation"),
        input.tenantExternalKey
      )
    )
  );

  return {
    actionActivity: usageBreakdownRows(input.actionActivityRows),
    capacity,
    generatedAt: new Date().toISOString(),
    periodEnd: input.periodEnd,
    periodStart: input.periodStart,
    recentAudit: input.recentAuditRows.map((row) =>
      usageAuditEntryFromRow(row, input.tenantExternalKey)
    ),
    recentLimitEvents,
    recentPolicyViolations,
    resourceMix: analytics.byResourceType,
    roleActivity: usageBreakdownRows(input.roleActivityRows),
    summary: {
      activeStudents: analytics.activeStudents,
      activeTeachers: analytics.activeTeachers,
      approvalQueueCount: analytics.approvalQueueCount,
      auditEvents: usageCount(input.auditCountRow, "audit_events"),
      averageGenerationSeconds: analytics.averageGenerationSeconds,
      blockedPlanEvents: usageCount(
        input.blockedPlanEventsCountRow,
        "blocked_plan_events"
      ),
      openPolicyViolations: usageCount(
        input.openPolicyViolationsCountRow,
        "open_policy_violations"
      ),
      pdfExports: analytics.pdfExportsThisMonth,
      resourcesGenerated: analytics.resourcesGeneratedThisMonth
    },
    tenantId: input.tenantExternalKey
  };
}

function currentAiBudgetPeriod(now = new Date()): { end: string; start: string } {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));

  return {
    end: end.toISOString().slice(0, 10),
    start: start.toISOString().slice(0, 10)
  };
}

function aiModelConfigQueryProviderKey(value: string | null): EnterpriseAiProviderKey | undefined {
  const candidate = nonEmptyString(value ?? undefined);

  if (candidate === undefined) {
    return undefined;
  }

  if (!enterpriseAiProviderKeys.has(candidate as EnterpriseAiProviderKey)) {
    throw new WorkerAuthorizationError(400, "invalid_query_parameter");
  }

  return candidate as EnterpriseAiProviderKey;
}

function aiModelConfigQueryModality(value: string | null): EnterpriseAiJobModality | undefined {
  const candidate = nonEmptyString(value ?? undefined);

  if (candidate === undefined) {
    return undefined;
  }

  if (!enterpriseAiJobModalities.has(candidate as EnterpriseAiJobModality)) {
    throw new WorkerAuthorizationError(400, "invalid_query_parameter");
  }

  return candidate as EnterpriseAiJobModality;
}

function aiProviderObservabilityWindowHours(params: URLSearchParams): number {
  return boundedIntegerQueryParam(params, "windowHours", 1, 720) ?? 24;
}

function aiJobSubmissionInputError(): WorkerAuthorizationError {
  return new WorkerAuthorizationError(400, "invalid_request_body");
}

async function submitAiJobInputFromRequest(request: Request): Promise<SubmitEnterpriseAiJobInput> {
  return submitAiJobInputFromRequestPrimitive(request, aiJobSubmissionInputError);
}


async function workerAiJobPromptHash(input: {
  input: SubmitEnterpriseAiJobInput;
  providerKey: EnterpriseAiProviderKey;
}): Promise<string> {
  return sha256Hex(
    canonicalOperationalRecordPayload({
      input: input.input.input,
      metadata: input.input.metadata,
      modelId: input.input.modelId,
      modality: input.input.modality,
      providerKey: input.providerKey
    })
  );
}

function requiredAiJobCostPolicyNumber(
  policy: Record<string, unknown>,
  keys: readonly string[],
  errorCode: string
): number {
  for (const key of keys) {
    const value = aiBudgetPolicyNumber(policy, key);

    if (value === undefined) {
      continue;
    }

    if (value <= 0) {
      throw new WorkerAuthorizationError(409, errorCode);
    }

    return value;
  }

  throw new WorkerAuthorizationError(409, errorCode);
}

async function evaluateWorkerAiJobGovernance(input: {
  client: PostgresClientLike;
  jobInput: SubmitEnterpriseAiJobInput;
  providerKey: EnterpriseAiProviderKey;
  tenantUuid: string;
}): Promise<WorkerAiJobGovernanceDecision> {
  const modelConfig = await input.client.query(aiJobApprovedModelConfigForSubmissionSql, [
    input.tenantUuid,
    input.providerKey,
    input.jobInput.modelId,
    input.jobInput.modality
  ]);
  const modelConfigRow = modelConfig.rows[0];
  const modelConfigId = nonEmptyString(modelConfigRow?.id);
  const policy = isRecord(modelConfigRow?.cost_policy) ? modelConfigRow.cost_policy : undefined;

  if (!modelConfigId || !policy) {
    throw new WorkerAuthorizationError(409, "ai_model_not_approved");
  }

  const credential = await input.client.query(aiJobActiveProviderCredentialForSubmissionSql, [
    input.tenantUuid,
    input.providerKey,
    input.jobInput.modality
  ]);
  const credentialId = nonEmptyString(credential.rows[0]?.id);

  if (!credentialId) {
    throw new WorkerAuthorizationError(409, "ai_provider_credential_missing");
  }

  const estimatedCostCents = requiredAiJobCostPolicyNumber(
    policy,
    ["estimatedCostCents", "costCentsPerRun"],
    "ai_cost_policy_invalid"
  );
  const budgetLimitCents = requiredAiJobCostPolicyNumber(
    policy,
    ["monthlyBudgetCents", "tenantMonthlyBudgetCents"],
    "ai_cost_policy_invalid"
  );
  const budgetPeriod = currentAiBudgetPeriod();
  const usage = await input.client.query(aiBudgetUsageSql, [
    input.tenantUuid,
    budgetPeriod.start,
    budgetPeriod.end
  ]);
  const usageRow = usage.rows[0] ?? {};
  const usedCents = decimalCents(usageRow.used_cents) ?? 0;
  const reservedCents = decimalCents(usageRow.reserved_cents) ?? 0;

  if (usedCents + reservedCents + estimatedCostCents > budgetLimitCents) {
    throw new WorkerAuthorizationError(409, "ai_budget_exceeded");
  }

  return {
    budgetLimitCents,
    budgetPeriod,
    credentialId,
    estimatedCostCents,
    modelConfigId
  };
}


function tenantSecurityPolicyUpdatedAuditMetadata(
  policy: TenantSecurityPolicy
): Record<string, string | number | boolean | null> {
  return {
    allowedEmailDomains: policy.allowedEmailDomains.join(","),
    allowStudentSelfAccess: policy.allowStudentSelfAccess,
    dataRetentionDays: policy.dataRetentionDays,
    defaultTemplateVisibility: policy.defaultTemplateVisibility,
    domainCount: policy.allowedEmailDomains.length,
    legalHoldEnabled: policy.legalHoldEnabled,
    legalHoldReason: policy.legalHoldReason ?? null,
    requireApprovalBeforeSharing: policy.requireApprovalBeforeSharing
  };
}


function workerSsoDomain(value: string | undefined): string | undefined {
  const normalized = value?.trim().toLowerCase().replace(/^@/, "");

  return normalized || undefined;
}

function workerSsoClaimComparable(value: string): string {
  return value.trim().toLowerCase();
}

function workerSsoClaimValueMatches(
  value: WorkerSsoClaimValue | undefined,
  matchValue: string
): boolean {
  if (value === undefined) {
    return false;
  }

  const expected = workerSsoClaimComparable(matchValue);

  if (Array.isArray(value)) {
    return value.some((item) => workerSsoClaimComparable(item) === expected);
  }

  return workerSsoClaimComparable(String(value)) === expected;
}

function workerSsoAssignedRoles(
  roles: EnterpriseRole[],
  allowStudentAccess?: boolean
): EnterpriseRole[] {
  const normalizedRoles = Array.from(new Set(roles));

  if (normalizedRoles.length === 0) {
    throw new WorkerAuthorizationError(409, "sso_claim_mapping_roles_invalid");
  }

  if (normalizedRoles.includes("owner")) {
    throw new WorkerAuthorizationError(409, "sso_claim_mapping_owner_role_invalid");
  }

  if (normalizedRoles.includes("student") && !allowStudentAccess) {
    throw new WorkerAuthorizationError(409, "sso_claim_mapping_student_role_invalid");
  }

  return normalizedRoles;
}

function workerSsoMappingMatches(input: {
  claims: Record<string, WorkerSsoClaimValue>;
  email: string;
  mapping: WorkerSsoClaimMapping;
}): boolean {
  if (input.mapping.status !== "enabled") {
    return false;
  }

  if (input.mapping.matchType === "email_domain") {
    const emailDomain = workerSsoDomain(input.email.split("@")[1]);

    return Boolean(emailDomain && emailDomain === workerSsoDomain(input.mapping.matchValue));
  }

  const claimKey = input.mapping.claimKey ??
    (input.mapping.matchType === "group" ? "groups" : undefined);

  if (!claimKey) {
    return false;
  }

  return workerSsoClaimValueMatches(input.claims[claimKey], input.mapping.matchValue);
}

async function readWorkerSsoClaimMappingsForEvaluation(input: {
  client: PostgresClientLike;
  tenantExternalKey: string;
  tenantUuid: string;
}): Promise<WorkerSsoClaimMapping[]> {
  const result = await input.client.query(ssoClaimsMappingsForUpdateSql, [
    input.tenantUuid
  ]);

  for (const row of result.rows) {
    await assertOperationalRecordPayloadDigest(row as OperationalRecordDigestRow);
  }

  return snapshotSsoClaimMappingsFromRows({
    rows: result.rows,
    tenantExternalKey: input.tenantExternalKey
  }).map((mapping) => ({
    ...mapping,
    assignedRoles: workerSsoAssignedRoles(mapping.assignedRoles, mapping.allowStudentAccess)
  }));
}

async function resolveWorkerSsoClaimMappingOrganizationUnit(input: {
  client: PostgresClientLike;
  organizationUnitId?: string;
  tenantUuid: string;
}): Promise<WorkerSsoClaimMappingOrganizationUnit | undefined> {
  if (!input.organizationUnitId) {
    return undefined;
  }

  const result = await input.client.query(organizationUnitForUpdateSql, [
    input.tenantUuid,
    input.organizationUnitId
  ]);
  const row = result.rows[0];

  if (!row) {
    throw new WorkerAuthorizationError(404, "sso_claim_mapping_organization_unit_not_found");
  }

  const status = nonEmptyString(row.status) ?? "unknown";

  if (status === "archived") {
    throw new WorkerAuthorizationError(409, "sso_claim_mapping_organization_unit_archived");
  }

  return {
    id: invitationRowText(row.external_key, "sso_claim_mapping_organization_unit_id", 120),
    name: invitationRowText(row.name, "sso_claim_mapping_organization_unit_name", 160),
    status,
    uuid: invitationRowText(
      row.organization_unit_uuid,
      "sso_claim_mapping_organization_unit_uuid",
      80
    )
  };
}

async function resolveWorkerSsoReadinessOrganizationUnit(input: {
  client: PostgresClientLike;
  organizationUnitId?: string;
  tenantUuid: string;
}): Promise<WorkerSsoClaimMappingOrganizationUnit | undefined> {
  if (input.organizationUnitId) {
    const organizationUnit = await resolveWorkerSsoClaimMappingOrganizationUnit(input);

    if (organizationUnit?.status !== "active") {
      throw new WorkerAuthorizationError(409, "sso_hardening_organization_unit_not_active");
    }

    return organizationUnit;
  }

  const result = await input.client.query(ssoHardeningDefaultOrganizationUnitSql, [
    input.tenantUuid
  ]);
  const row = result.rows[0];

  if (!row) {
    return undefined;
  }

  return {
    id: invitationRowText(row.external_key, "sso_hardening_organization_unit_id", 120),
    name: invitationRowText(row.name, "sso_hardening_organization_unit_name", 160),
    status: invitationRowText(row.status, "sso_hardening_organization_unit_status", 80),
    uuid: invitationRowText(row.organization_unit_uuid, "sso_hardening_organization_unit_uuid", 80)
  };
}


function workerSsoConfigurationOrDefault(
  row: QueryResultRow | undefined
): WorkerSsoConfiguration {
  try {
    return ssoConfigurationFromRow(row);
  } catch {
    return {
      provider: "SAML",
      status: "not_connected",
      enforcedForStaff: false,
      enforcedForStudents: false
    };
  }
}


function buildWorkerSsoClaimsEvaluation(input: {
  mappings: WorkerSsoClaimMapping[];
  policy: TenantSecurityPolicy;
  requestBody: WorkerEvaluateSsoClaimsInput;
  tenantExternalKey: string;
}): WorkerSsoClaimsEvaluation {
  const emailDomain = workerSsoDomain(input.requestBody.email.split("@")[1]);

  if (!emailDomain) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const allowedDomains = input.policy.allowedEmailDomains.map((domain) =>
    domain.trim().toLowerCase()
  );
  const domainAllowed = allowedDomains.length === 0 || allowedDomains.includes(emailDomain);
  const matchedMappings = domainAllowed
    ? input.mappings.filter((mapping) =>
        workerSsoMappingMatches({
          claims: input.requestBody.claims,
          email: input.requestBody.email,
          mapping
        })
      )
    : [];
  const assignedRoles = Array.from(
    new Set(matchedMappings.flatMap((mapping) => mapping.assignedRoles))
  );
  const organizationMapping = matchedMappings.find((mapping) => mapping.organizationUnitId);
  const blockReason = !domainAllowed
    ? "Email domain is not allowed for this tenant."
    : !matchedMappings.length
      ? "No enabled SSO claim mapping matched this identity."
      : !assignedRoles.length
        ? "Matched SSO claim mappings did not assign any roles."
        : undefined;

  return {
    allowed: !blockReason,
    assignedRoles,
    ...(blockReason ? { blockReason } : {}),
    email: input.requestBody.email,
    matchedMappingIds: matchedMappings.map((mapping) => mapping.id),
    normalizedClaims: {},
    ...(organizationMapping?.organizationUnitId
      ? { organizationUnitId: organizationMapping.organizationUnitId }
      : {}),
    ...(organizationMapping?.organizationUnitName
      ? { organizationUnitName: organizationMapping.organizationUnitName }
      : {}),
    tenantId: input.tenantExternalKey
  };
}

function ssoClaimsEvaluatedAuditMetadata(
  evaluation: WorkerSsoClaimsEvaluation
): Record<string, string | number | boolean | null> {
  return {
    allowed: evaluation.allowed,
    assignedRoles: evaluation.assignedRoles.join(","),
    blockReason: evaluation.blockReason ?? null,
    emailDomain: workerSsoDomain(evaluation.email.split("@")[1]) ?? "unknown",
    matchedMappingCount: evaluation.matchedMappingIds.length
  };
}


function tenantPlanUpdatedAuditMetadata(
  plan: WorkerTenantPlanUpdate
): Record<string, string | number | boolean | null> {
  return {
    billingEmail: plan.billingEmail ?? null,
    billingStatus: plan.billingStatus,
    plan: plan.plan,
    renewalAt: plan.renewalAt,
    seatLimit: plan.seatLimit,
    studentLimit: plan.studentLimit
  };
}
function scheduleRequestObservation(input: {
  config: ApiWorkerConfig;
  context: WorkerContext;
  path: string;
  requestId: string;
  startedAt: number;
  status: number;
}) {
  input.context.waitUntil(
    Promise.resolve().then(() => {
      console.info(
        JSON.stringify({
          durationMs: Math.max(0, Date.now() - input.startedAt),
          path: input.path,
          releaseChannel: input.config.releaseChannel,
          requestId: input.requestId,
          service: serviceName,
          status: input.status
        })
      );
    })
  );
}

function finalizedEarlyResponse(
  response: Response,
  input: {
    config: ApiWorkerConfig;
    context: WorkerContext;
    request: Request;
    requestId: string;
    startedAt: number;
  }
): Response {
  applyEnterpriseHeaders(response, input.config, input.requestId);
  scheduleRequestObservation({
    config: input.config,
    context: input.context,
    path: new URL(input.request.url).pathname,
    requestId: input.requestId,
    startedAt: input.startedAt,
    status: response.status
  });

  return response;
}

function retryQueueMessage<T>(
  message: QueueMessageLike<T>,
  delaySeconds: number
): void {
  message.retry({
    delaySeconds
  });
}

function retryQueueBatch<T>(
  batch: QueueBatchLike<T>,
  delaySeconds: number,
  reason: string
): void {
  for (const message of batch.messages) {
    retryQueueMessage(message, delaySeconds);
  }

  console.error(
    JSON.stringify({
      deadLetterQueue: aiOutboxDispatchDeadLetterQueueName,
      error: reason,
      queue: batch.queue,
      service: serviceName
    })
  );
}

async function processAiOutboxDispatchQueueMessage(input: {
  config: ApiWorkerConfig;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  message: QueueMessageLike<AiOutboxDispatchQueueMessage>;
}): Promise<void> {
  let dispatchMessage: AiOutboxDispatchQueueMessage;

  try {
    dispatchMessage = aiOutboxDispatchQueueMessageFromBody(input.message.body);
  } catch (error) {
    input.message.ack();
    console.error(
      JSON.stringify({
        error: "ai_outbox_dispatch_queue_message_rejected",
        errorType: safeErrorType(error),
        service: serviceName
      })
    );
    return;
  }

  if (input.config.aiProviderDispatchExecutionEnabled) {
    retryQueueMessage(input.message, input.config.aiOutboxDispatchQueueRetryDelaySeconds);
    console.error(
      JSON.stringify({
        error: "ai_outbox_dispatch_queue_provider_executor_not_implemented",
        eventType: dispatchMessage.eventType,
        service: serviceName,
        tenantId: dispatchMessage.tenantId
      })
    );
    return;
  }

  try {
    await recordAiOutboxDispatchResultFromQueueInPostgres({
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      eventId: dispatchMessage.eventId,
      result: {
        errorMessage: aiOutboxDispatchQueueProviderNotConfigured,
        outcome: "retrying",
        retryAfterSeconds: input.config.aiOutboxDispatchQueueRetryDelaySeconds
      },
      tenantExternalKey: dispatchMessage.tenantId
    });
    input.message.ack();
  } catch (error) {
    if (error instanceof WorkerAuthorizationError) {
      input.message.ack();
      console.error(
        JSON.stringify({
          error: "ai_outbox_dispatch_queue_event_rejected",
          errorCode: error.code,
          eventType: dispatchMessage.eventType,
          service: serviceName,
          tenantId: dispatchMessage.tenantId
        })
      );
      return;
    }

    retryQueueMessage(input.message, input.config.aiOutboxDispatchQueueRetryDelaySeconds);
    console.error(
      JSON.stringify({
        error: "ai_outbox_dispatch_queue_consumer_failed",
        errorType: safeErrorType(error),
        eventType: dispatchMessage.eventType,
        service: serviceName,
        tenantId: dispatchMessage.tenantId
      })
    );
  }
}

async function handleAiOutboxDispatchQueueBatch(input: {
  batch: QueueBatchLike<AiOutboxDispatchQueueMessage>;
  dependencies: ApiWorkerDependencies;
  env: ApiWorkerBindings;
}): Promise<void> {
  let config: ApiWorkerConfig;

  try {
    config = loadConfig(input.env);
  } catch (error) {
    retryQueueBatch(
      input.batch,
      300,
      "ai_outbox_dispatch_queue_consumer_config_invalid"
    );
    console.error(
      JSON.stringify({
        error: "ai_outbox_dispatch_queue_consumer_config_invalid",
        errorType: safeErrorType(error),
        service: serviceName
      })
    );
    return;
  }

  if (!config.aiOutboxDispatchQueueConsumerEnabled) {
    retryQueueBatch(
      input.batch,
      config.aiOutboxDispatchQueueRetryDelaySeconds,
      "ai_outbox_dispatch_queue_consumer_disabled"
    );
    return;
  }

  if (input.batch.queue !== aiOutboxDispatchQueueName) {
    retryQueueBatch(
      input.batch,
      config.aiOutboxDispatchQueueRetryDelaySeconds,
      "ai_outbox_dispatch_queue_name_mismatch"
    );
    return;
  }

  if (hasForbiddenRuntimeBinding(input.env)) {
    retryQueueBatch(
      input.batch,
      config.aiOutboxDispatchQueueRetryDelaySeconds,
      "forbidden_worker_secret_binding"
    );
    return;
  }

  if (!config.tenantDataHyperdriveCacheDisabled) {
    retryQueueBatch(
      input.batch,
      config.aiOutboxDispatchQueueRetryDelaySeconds,
      "tenant_data_hyperdrive_cache_must_be_disabled"
    );
    return;
  }

  if (!hyperdriveConfigured(input.env)) {
    retryQueueBatch(
      input.batch,
      config.aiOutboxDispatchQueueRetryDelaySeconds,
      "hyperdrive_binding_required"
    );
    return;
  }

  for (const message of input.batch.messages) {
    await processAiOutboxDispatchQueueMessage({
      config,
      connectionString: input.env.HYPERDRIVE?.connectionString ?? "",
      createPostgresClient: input.dependencies.createPostgresClient,
      message
    });
  }
}

const {
  assertTokenMatchesSessionAuthority,
  assertWorkerPermission,
  authorizeWorkerSessionForAnyRoute,
  authorizeWorkerSessionForRoute,
  readWorkerSessionAuthority,
  requiredWorkerSessionProof
} = createSessionAuthority<ApiWorkerConfig>({
  createAuthorizationError(status, code) {
    return new WorkerAuthorizationError(status, code);
  },
  enforceAppRateLimit: enforceWorkerAppRateLimit,
  timestampMs
});

const {
  claimWorkerIdempotencyKey,
  completeWorkerIdempotencyKey,
  workerEnterpriseRequestHash,
  workerIdempotencyKeyFromRequest
} = createIdempotency({
  createAuthorizationError(status, code) {
    if (status === 423) {
      return new WorkerIdempotencyAuthorizationError(code);
    }

    return new WorkerAuthorizationError(status, code);
  },
  nowMs() {
    return Date.now();
  },
  timestampMs
});

async function readEnterpriseSnapshotForWorkerResponse(input: {
  audience: string;
  config: ApiWorkerConfig;
  connectionString: string;
  dependencies: ApiWorkerDependencies;
  request: Request;
  tenantExternalKey: string;
}): Promise<ReturnType<typeof enterpriseSnapshotFromCoreAuthority>> {
  const snapshotAuthority = await readEnterpriseSnapshotCoreAuthorityFromPostgres({
    audience: input.audience,
    connectionString: input.connectionString,
    dependencies: {
      assertPermission: assertWorkerPermission,
      assertTokenMatchesSessionAuthority,
      afterSessionAuthorized(authorized) {
        return enforceWorkerAppRateLimit({
          authority: authorized.authority,
          client: authorized.client,
          config: input.config,
          now: input.dependencies.now?.() ?? new Date(),
          request: authorized.request,
          tenantExternalKey: authorized.tenantExternalKey
        });
      },
      createAuthorizationError(
        status: 400 | 401 | 403 | 404 | 409 | 503,
        code: string
      ) {
        return new WorkerAuthorizationError(status, code);
      },
      createPostgresClient: input.dependencies.createPostgresClient,
      errorType: safeErrorType,
      logError(entry) {
        console.error(JSON.stringify(entry));
      },
      readSessionAuthority: readWorkerSessionAuthority,
      requestSessionProof,
      serviceName,
      sessionTokenHash: workerSessionTokenHash,
      sessionTokenPayload: workerSessionTokenPayload,
      tenantExternalKeyToUuid: workerLegacyIdToUuid
    },
    request: input.request,
    tenantExternalKey: input.tenantExternalKey
  });

  return enterpriseSnapshotFromCoreAuthority(snapshotAuthority);
}

const {
  claimAiOutboxEventsInPostgres,
  recordAiOutboxDispatchResultFromQueueInPostgres,
  recordAiOutboxDispatchResultInPostgres,
  retryAiOutboxEventInPostgres
} = createAiOutboxPostgresWriteModel<ApiWorkerConfig>({
  authorizeWorkerSessionForRoute,
  createAuthorizationError(status, code) {
    return new WorkerAuthorizationError(status, code);
  },
  requiredSessionProof: requiredWorkerSessionProof,
  serviceName,
  tenantExternalKeyToUuid: workerLegacyIdToUuid
});

const { submitAiGenerationJobToPostgres } = createAiJobSubmissionPostgresWriteModel<
  ApiWorkerConfig
>({
  authorizeWorkerSessionForRoute,
  claimIdempotencyKey: claimWorkerIdempotencyKey,
  completeIdempotencyKey: completeWorkerIdempotencyKey,
  createAuthorizationError(status, code) {
    return new WorkerAuthorizationError(status, code);
  },
  evaluateAiJobGovernance: evaluateWorkerAiJobGovernance,
  hashAiJobPrompt: workerAiJobPromptHash,
  hashRequestForIdempotency: workerEnterpriseRequestHash,
  idempotencyKeyFromRequest: workerIdempotencyKeyFromRequest,
  jobBudgetReservationInsertSql: aiJobBudgetReservationInsertSql,
  jobCredentialLastUsedUpdateSql: aiJobCredentialLastUsedUpdateSql,
  jobReadModelSql: aiGenerationJobReadModelSql,
  jobSubmissionInsertSql: aiJobSubmissionInsertSql,
  requiredSessionProof: requiredWorkerSessionProof,
  serviceName,
  tenantExternalKeyToUuid: workerLegacyIdToUuid
});

const { generateResourceInPostgres } = createGenerateResourceWriteModel<ApiWorkerConfig>({
  appendAuditLogEntry: appendWorkerAuditLogEntry,
  authorizeWorkerSessionForRoute,
  claimIdempotencyKey: claimWorkerIdempotencyKey,
  completeIdempotencyKey: completeWorkerIdempotencyKey,
  createAuthorizationError(status, code) {
    return new WorkerAuthorizationError(status, code);
  },
  evaluateAiJobGovernance: evaluateWorkerAiJobGovernance,
  hashAiJobPrompt: workerAiJobPromptHash,
  hashRequestForIdempotency: workerEnterpriseRequestHash,
  idempotencyKeyFromRequest: workerIdempotencyKeyFromRequest,
  insertPolicyDecision: insertWorkerPolicyDecision,
  jobBudgetReservationInsertSql: aiJobBudgetReservationInsertSql,
  jobCredentialLastUsedUpdateSql: aiJobCredentialLastUsedUpdateSql,
  jobSubmissionInsertSql: aiJobSubmissionInsertSql,
  requiredSessionProof: requiredWorkerSessionProof,
  safeErrorType,
  serviceName,
  tenantExternalKeyToUuid: workerLegacyIdToUuid
});

const { mutateAiMediaAssetLifecycleInPostgres } = createAiMediaLifecycleWriteModel<ApiWorkerConfig>({
  aiMediaAssetReadModelSql,
  authorizeWorkerSessionForRoute,
  createAuthorizationError(status, code) {
    return new WorkerAuthorizationError(status, code);
  },
  requiredSessionProof: requiredWorkerSessionProof,
  serviceName,
  tenantExternalKeyToUuid: workerLegacyIdToUuid
});

const {
  rollbackAiModelConfigPolicyInPostgres,
  upsertAiModelConfigInPostgres,
  upsertAiProviderCredentialInPostgres
} = createAiProviderConfigWriteModel<ApiWorkerConfig>({
  authorizeWorkerSessionForRoute,
  createAuthorizationError(status, code) {
    return new WorkerAuthorizationError(status, code);
  },
  requiredSessionProof: requiredWorkerSessionProof,
  serviceName,
  tenantExternalKeyToUuid: workerLegacyIdToUuid
});

const { hardenAiSafetyReadinessInPostgres } = createAiSafetyHardeningWriteModel<
  ApiWorkerConfig,
  Awaited<ReturnType<typeof readPolicyReadinessEvidencePacketsInTransaction>>
>({
  appendAuditLogEntry: appendWorkerAuditLogEntry,
  authorizeWorkerSessionForRoute,
  buildAiSafetyEvaluationSummary,
  createAuthorizationError(status, code) {
    return new WorkerAuthorizationError(status, code);
  },
  evaluationFromRow: aiSafetyEvaluationFromRow,
  readModelSql: aiSafetyEvaluationsReadModelSql,
  readPolicyReadinessEvidencePackets: readPolicyReadinessEvidencePacketsInTransaction,
  requiredSessionProof: requiredWorkerSessionProof,
  rowFromQueryRow: aiSafetyEvaluationRowFromQueryRow,
  serviceName,
  tenantExternalKeyToUuid: workerLegacyIdToUuid
});

const { createEnterpriseSsoSessionInPostgres } = createSsoSessionWriteModel({
  appendAuditLogEntry: appendWorkerAuditLogEntry,
  assertInvitationEmailDomain: assertWorkerInvitationEmailDomain,
  assertInvitationSeatCapacity: assertWorkerInvitationSeatCapacity,
  buildSsoClaimsEvaluation: buildWorkerSsoClaimsEvaluation,
  claimsEvaluatedAuditMetadata: ssoClaimsEvaluatedAuditMetadata,
  createAuthorizationError(status, code) {
    return new WorkerAuthorizationError(status, code);
  },
  emailLockSql: enterpriseInvitationCreateEmailLockSql,
  enterpriseSessionFromRow,
  existingStaffForUpdateSql: enterpriseInvitationExistingStaffForUpdateSql,
  existingStaffFromRow: workerInvitationExistingStaffFromRow,
  normalizeStaffRoles: normalizeWorkerStaffRoles,
  operationalRecordRowFromQueryRow: usageOperationalRecordRowFromQueryRow,
  planUsageFromRow,
  planUsageSql: usageReportPlanUsageSql,
  readSsoClaimMappingsForEvaluation: readWorkerSsoClaimMappingsForEvaluation,
  requestIpAddressForSession,
  requestUserAgentForAudit,
  resolveSsoClaimMappingOrganizationUnit: resolveWorkerSsoClaimMappingOrganizationUnit,
  securityPolicyFromRow: tenantSecurityPolicyFromRow,
  serviceName,
  tenantExternalKeyToUuid: workerLegacyIdToUuid,
  tenantProfileFromRow: procurementTenantProfileFromRow,
  userRoleFromRow,
  userRolesDeleteSql,
  userRolesInsertSql
});

const {
  acceptEnterpriseInvitationInPostgres,
  createEnterpriseInvitationInPostgres,
  revokeEnterpriseInvitationInPostgres
} = createInvitationWriteModel<ApiWorkerConfig>({
  appendAuditLogEntry: appendWorkerAuditLogEntry,
  assertInvitationEmailDomain: assertWorkerInvitationEmailDomain,
  assertInvitationOrganizationUnitAllowed: assertWorkerInvitationOrganizationUnitAllowed,
  assertInvitationSeatCapacity: assertWorkerInvitationSeatCapacity,
  authorizeWorkerSessionForRoute,
  createAuthorizationError(status, code) {
    return new WorkerAuthorizationError(status, code);
  },
  emailLockSql: enterpriseInvitationCreateEmailLockSql,
  enterpriseSessionFromRow,
  existingStaffForUpdateSql: enterpriseInvitationExistingStaffForUpdateSql,
  existingStaffFromRow: workerInvitationExistingStaffFromRow,
  generatedInvitedTeacherExternalKey: generatedWorkerInvitedTeacherExternalKey,
  invitationMetadata,
  invitationOrganizationUnitForUpdateSql: enterpriseInvitationOrganizationUnitForUpdateSql,
  invitationOrganizationUnitFromRow: workerInvitationOrganizationUnitFromRow,
  invitationRoles,
  invitationRowIso,
  invitationRowOptionalIso,
  invitationRowOptionalText,
  invitationRowText,
  operationalRecordRowFromQueryRow: usageOperationalRecordRowFromQueryRow,
  planUsageFromRow,
  planUsageSql: usageReportPlanUsageSql,
  requestIpAddressForSession,
  requestUserAgentForAudit,
  requiredSessionProof: requiredWorkerSessionProof,
  serviceName,
  tenantExternalKeyToUuid: workerLegacyIdToUuid,
  tenantProfileFromRow: procurementTenantProfileFromRow,
  tenantProfileSql: procurementTenantProfileSql,
  timestampMs,
  userRoleFromRow,
  userRolesDeleteSql,
  userRolesInsertSql
});

const {
  createClassroomInPostgres,
  createStudentInPostgres,
  createTeacherSeatInPostgres
} = createRosterIdentityWriteModel<ApiWorkerConfig>({
  appendAuditLogEntry: appendWorkerAuditLogEntry,
  assertOrganizationUnitAllowed: assertWorkerInvitationOrganizationUnitAllowed,
  assertTeacherSeatCapacity: assertWorkerInvitationSeatCapacity,
  authorizeWorkerSessionForRoute,
  classroomCreateInsertSql,
  createAuthorizationError(status, code) {
    return new WorkerAuthorizationError(status, code);
  },
  emailLockSql: enterpriseInvitationCreateEmailLockSql,
  generatedInvitedTeacherExternalKey: generatedWorkerInvitedTeacherExternalKey,
  isEnterpriseRole: (value): value is EnterpriseRole => enterpriseRoles.has(value as EnterpriseRole),
  operationalRecordRowFromQueryRow: usageOperationalRecordRowFromQueryRow,
  organizationUnitForUpdateSql: enterpriseInvitationOrganizationUnitForUpdateSql,
  organizationUnitFromRow: workerInvitationOrganizationUnitFromRow,
  planUsageFromRow,
  planUsageSql: usageReportPlanUsageSql,
  requiredNonNegativeInteger,
  requiredSessionProof: requiredWorkerSessionProof,
  rowOptionalText: invitationRowOptionalText,
  rowText: invitationRowText,
  serviceName,
  studentClassroomCountUpdateSql,
  studentUserInsertSql,
  teacherSeatUserInsertSql,
  tenantExternalKeyToUuid: workerLegacyIdToUuid,
  userRoleFromRow,
  userRolesInsertSql
});

const {
  completeAccessReviewInPostgres,
  createAccessReviewInPostgres,
  hardenAccessReviewReadinessInPostgres
} = createAccessReviewWriteModel<
  ApiWorkerConfig,
  Awaited<ReturnType<typeof readPolicyReadinessEvidencePacketsInTransaction>>
>({
  appendAuditLogEntry: appendWorkerAuditLogEntry,
  authorizeWorkerSessionForRoute,
  createAuthorizationError(status, code) {
    return new WorkerAuthorizationError(status, code);
  },
  enterpriseSessionFromRow,
  enterpriseSessionRolesFromValue: enterpriseSessionRoles,
  isEnterprisePermission: (value) => enterprisePermissions.has(value as EnterprisePermission),
  isEnterpriseRole: (value): value is EnterpriseRole => enterpriseRoles.has(value as EnterpriseRole),
  readPolicyReadinessEvidencePackets: readPolicyReadinessEvidencePacketsInTransaction,
  requiredSessionProof: requiredWorkerSessionProof,
  serviceName,
  tenantExternalKeyToUuid: workerLegacyIdToUuid,
  timestampMs,
  workerAuditActorRoles
});

const {
  deprovisionEnterpriseUserInPostgres,
  revokeEnterpriseSessionInPostgres,
  updateRolePermissionsInPostgres,
  updateUserRolesInPostgres
} = createUserAccessControlWriteModel<ApiWorkerConfig>({
  appendAuditLogEntry: appendWorkerAuditLogEntry,
  assertOperationalRecordPayloadDigest,
  authorizeWorkerSessionForRoute,
  createAuthorizationError(status, code) {
    return new WorkerAuthorizationError(status, code);
  },
  enterpriseSessionForRevokeSql,
  enterpriseSessionFromRow,
  enterpriseSessionRolesFromValue: enterpriseSessionRoles,
  isEnterprisePermission: (value) => enterprisePermissions.has(value as EnterprisePermission),
  isEnterpriseRole: (value): value is EnterpriseRole => enterpriseRoles.has(value as EnterpriseRole),
  normalizeRolePermissions: normalizeWorkerRolePermissions,
  normalizeStaffRoles: normalizeWorkerStaffRoles,
  requiredSessionProof: requiredWorkerSessionProof,
  serviceName,
  tenantExternalKeyToUuid: workerLegacyIdToUuid,
  timestampMs,
  upsertOperationalRecord: upsertWorkerOperationalRecord,
  userDeprovisionSessionsRevokeSql,
  userDeprovisionUpdateSql,
  userRoleFromRow,
  userRolesDeleteSql,
  userRolesInsertSql,
  workerAdminNotificationRecordWrite
});

const {
  createSessionPolicyExceptionApprovalInPostgres,
  updateSessionPolicyExceptionStatusInPostgres
} = createSessionPolicyExceptionWriteModel<ApiWorkerConfig>({
  appendAuditLogEntry: appendWorkerAuditLogEntry,
  assertOperationalRecordPayloadDigest,
  authorizeWorkerSessionForRoute,
  createAuthorizationError(status, code) {
    return new WorkerAuthorizationError(status, code);
  },
  enterpriseSessionForRevokeSql,
  enterpriseSessionFromRow,
  requiredSessionProof: requiredWorkerSessionProof,
  serviceName,
  tenantExternalKeyToUuid: workerLegacyIdToUuid,
  timestampMs,
  upsertOperationalRecord: upsertWorkerOperationalRecord
});

const {
  evaluateSsoClaimsInPostgres,
  hardenSsoReadinessInPostgres,
  updateSsoConfigurationInPostgres,
  upsertSsoClaimMappingInPostgres
} = createSsoGovernanceWriteModel<ApiWorkerConfig, EnterpriseTenantProcurementProfile>({
  appendAuditLogEntry: appendWorkerAuditLogEntry,
  assignedRoles: workerSsoAssignedRoles,
  authorizeWorkerSessionForRoute,
  buildSsoClaimsEvaluation: buildWorkerSsoClaimsEvaluation,
  buildSsoReadinessSummary: buildSsoReadinessSummaryFromPostgres,
  claimsEvaluatedAuditMetadata: ssoClaimsEvaluatedAuditMetadata,
  createAuthorizationError(status, code) {
    return new WorkerAuthorizationError(status, code);
  },
  nonNegativeInteger,
  procurementTenantProfileFromRow,
  procurementTenantProfileSql,
  readSsoClaimMappingsForEvaluation: readWorkerSsoClaimMappingsForEvaluation,
  requiredSessionProof: requiredWorkerSessionProof,
  resolveSsoClaimMappingOrganizationUnit: resolveWorkerSsoClaimMappingOrganizationUnit,
  resolveSsoReadinessOrganizationUnit: resolveWorkerSsoReadinessOrganizationUnit,
  securityPolicyFromRow: tenantSecurityPolicyFromRow,
  serviceName,
  ssoConfigurationForUpdateSql,
  ssoConfigurationFromRow,
  ssoConfigurationOrDefault: workerSsoConfigurationOrDefault,
  ssoReadinessActiveStaffSessionsSql,
  ssoReadinessAuditSignalsSql,
  tenantExternalKeyToUuid: workerLegacyIdToUuid,
  upsertOperationalRecord: upsertWorkerOperationalRecord
});

const {
  createTemplateVersionInPostgres,
  publishTemplateFromApprovalInPostgres,
  recordTemplateUseInPostgres,
  rollbackTemplateVersionInPostgres,
  updateTemplateGovernanceInPostgres
} = createTemplateWriteModel<ApiWorkerConfig, WorkerTemplateLineageReport>({
  appendAuditLogEntry: appendWorkerAuditLogEntry,
  approvalForStatusForUpdateSql: approvalRequestForStatusForUpdateSql,
  approvalRequestFromOperationalRow,
  authorizeWorkerSessionForRoute,
  buildTemplateLineageReport: buildWorkerTemplateLineageReport,
  createAuthorizationError(status, code) {
    return new WorkerAuthorizationError(status, code);
  },
  hasTenantWideTemplateRole: workerHasTenantWideTemplateRole,
  insertPolicyDecision: insertWorkerPolicyDecision,
  requiredSessionProof: requiredWorkerSessionProof,
  reviewNotificationSeverity: approvalSubmissionReviewNotificationSeverity,
  reviewTaskPriority: approvalSubmissionReviewTaskPriority,
  reviewTaskSlaHours: approvalSubmissionReviewTaskSlaHours,
  serviceName,
  storedGeneratedResource,
  templateForUpdateSql: templateGovernanceTemplateForUpdateSql,
  templateFromRow: templateLineageTemplateFromRow,
  templateUseTemplateUpdateSql,
  templateVersionId,
  templateVisibleToAuthority: workerTemplateVisibleToAuthority,
  tenantExternalKeyToUuid: workerLegacyIdToUuid,
  upsertOperationalRecord: upsertWorkerOperationalRecord
});

const {
  createAssignmentInPostgres,
  createTemplateAssignmentInPostgres,
  upsertAssignmentRubricInPostgres
} = createAssignmentWriteModel<ApiWorkerConfig>({
  appendAuditLogEntry: appendWorkerAuditLogEntry,
  approvalForStatusForUpdateSql: approvalRequestForStatusForUpdateSql,
  approvalRequestFromOperationalRow,
  approvalSubmissionTenantPolicySql,
  assignmentRubricSettingsFromRow,
  authorizeWorkerSessionForRoute,
  computeWorkerTemplateAssignmentDeliveryReadiness,
  createAuthorizationError(status, code) {
    return new WorkerAuthorizationError(status, code);
  },
  hasTenantWideTemplateRole: workerHasTenantWideTemplateRole,
  insertPolicyDecision: insertWorkerPolicyDecision,
  requiredSessionProof: requiredWorkerSessionProof,
  serviceName,
  templateAssignmentClassroomForUpdateSql,
  templateAssignmentClassroomFromRow,
  templateAssignmentConnectedLmsIntegrationSql,
  templateAssignmentLmsExternalUrl,
  templateAssignmentLmsIntegrationFromRow,
  templateAssignmentRequestedLmsIntegrationSql,
  templateAssignmentResourceContent,
  templateAssignmentResourceInput,
  templateAssignmentResourceInsertSql,
  templateAssignmentResourceSafetyStatus,
  templateAssignmentSecurityPolicy,
  templateForUpdateSql: templateGovernanceTemplateForUpdateSql,
  templateFromRow: templateLineageTemplateFromRow,
  templateUseTemplateUpdateSql,
  templateVersionId,
  templateVisibleToAuthority: workerTemplateVisibleToAuthority,
  tenantExternalKeyToUuid: workerLegacyIdToUuid
});

const {
  createAssignmentSubmissionInPostgres,
  reviewAssignmentSubmissionInPostgres,
  updateAssignmentDeliveryInPostgres
} = createSubmissionWriteModel<ApiWorkerConfig>({
  appendAuditLogEntry: appendWorkerAuditLogEntry,
  approvalSubmissionTenantPolicySql,
  assertAssignmentDeliveryActionAllowed,
  assertAssignmentDeliveryActorScope,
  assignmentDeliveryApplyAction,
  assignmentDeliveryAssignmentForUpdateSql,
  assignmentDeliveryAssignmentFromRow,
  assignmentDeliveryAuditMetadata,
  assignmentDeliveryPolicyDecision,
  assignmentDeliverySettings,
  assignmentDeliveryUpdateSql,
  authorizeWorkerSessionForRoute,
  createAuthorizationError(status, code) {
    return new WorkerAuthorizationError(status, code);
  },
  insertPolicyDecision: insertWorkerPolicyDecision,
  progressMasteryBandForRate,
  requiredGeneratedResourceText,
  requiredSessionProof: requiredWorkerSessionProof,
  serviceName,
  templateAssignmentClassroomForUpdateSql,
  templateAssignmentClassroomFromRow,
  templateAssignmentConnectedLmsIntegrationSql,
  templateAssignmentLmsIntegrationFromRow,
  templateAssignmentSecurityPolicy,
  tenantExternalKeyToUuid: workerLegacyIdToUuid
});

const {
  hardenLmsReadinessInPostgres,
  retryLmsSyncRunInPostgres,
  syncAssignmentToLmsInPostgres
} = createLmsSyncWriteModel<ApiWorkerConfig>({
  appendAuditLogEntry: appendWorkerAuditLogEntry,
  applyAssignmentLmsSync,
  applyWorkerRetriedLmsSyncRun,
  approvalSubmissionTenantPolicySql,
  assertAssignmentLmsSyncActorScope,
  assignmentDeliveryAssignmentForUpdateSql,
  assignmentDeliveryAssignmentFromRow,
  assignmentDeliveryUpdateSql,
  assignmentLmsSyncedAuditMetadata,
  assignmentLmsSyncRetryAuditMetadata,
  assignmentLmsSyncSettings,
  authorizeWorkerSessionForRoute,
  createAuthorizationError(status, code) {
    return new WorkerAuthorizationError(status, code);
  },
  createWorkerAssignmentLmsSyncRun,
  hardenLmsReadinessInTransaction,
  lmsSyncRunOperationalRowFromQueryRow,
  requiredSessionProof: requiredWorkerSessionProof,
  retryableWorkerLmsSyncRunFromOperationalRow,
  serviceName,
  templateAssignmentClassroomForUpdateSql,
  templateAssignmentClassroomFromRow,
  templateAssignmentLmsExternalUrl,
  templateAssignmentLmsIntegrationFromRow,
  templateAssignmentRequestedLmsIntegrationSql,
  templateAssignmentSecurityPolicy,
  tenantExternalKeyToUuid: workerLegacyIdToUuid,
  upsertOperationalRecord: upsertWorkerOperationalRecord
});

const {
  createApprovalSubmissionInPostgres,
  updateApprovalStatusInPostgres
} = createApprovalsWriteModel<ApiWorkerConfig>({
  appendAuditLogEntry: appendWorkerAuditLogEntry,
  approvalRequestForStatusForUpdateSql,
  approvalRequestFromOperationalRow,
  approvalResourceGovernanceStatus,
  approvalSubmissionReviewNotificationSeverity,
  approvalSubmissionReviewTaskPriority,
  approvalSubmissionReviewTaskSlaHours,
  approvalSubmissionTenantPolicySql,
  approvalStatusAuditMetadata,
  authorizeWorkerSessionForRoute,
  buildWorkerApprovalStatusArtifacts,
  createAuthorizationError(status, code) {
    return new WorkerAuthorizationError(status, code);
  },
  insertPolicyDecision: insertWorkerPolicyDecision,
  requiredSessionProof: requiredWorkerSessionProof,
  reviewTaskFromOperationalRecordRow,
  serviceName,
  syncWorkerTemplateApprovalStatus,
  tenantExternalKeyToUuid: workerLegacyIdToUuid,
  upsertOperationalRecord: upsertWorkerOperationalRecord
});

const {
  createCurriculumStandardInPostgres,
  updateCurriculumStandardInPostgres
} = createCurriculumWriteModel<ApiWorkerConfig>({
  appendAuditLogEntry: appendWorkerAuditLogEntry,
  authorizeWorkerSessionForRoute,
  createAuthorizationError(status, code) {
    return new WorkerAuthorizationError(status, code);
  },
  curriculumStandardFromRow,
  normalizeCurriculumStandardCode,
  requiredSessionProof: requiredWorkerSessionProof,
  serviceName,
  tenantExternalKeyToUuid: workerLegacyIdToUuid,
  upsertOperationalRecord: upsertWorkerOperationalRecord
});

const {
  runRosterImportInPostgres,
  runRosterSyncJobInPostgres,
  updateAdminNotificationStatusInPostgres,
  updateImplementationChecklistItemInPostgres,
  updateRosterImportIssueStatusInPostgres,
  upsertRosterSyncJobInPostgres
} = createRosterOperationsWriteModel<ApiWorkerConfig>({
  adminNotificationFromOperationalRow,
  appendAuditLogEntry: appendWorkerAuditLogEntry,
  applyWorkerImplementationChecklistStatusUpdate,
  assertOperationalRecordPayloadDigest,
  assertRosterSyncPayloadAllowed,
  authorizeWorkerSessionForRoute,
  canonicalWorkerJson,
  classroomCreateInsertSql,
  createAuthorizationError(status, code) {
    return new WorkerAuthorizationError(status, code);
  },
  implementationChecklistAuditMetadata,
  implementationChecklistItemFromOperationalRow,
  nextWorkerRosterSyncRunAt,
  planUsageFromRow,
  requiredNonNegativeInteger,
  requiredSessionProof: requiredWorkerSessionProof,
  rosterSyncPayload,
  serviceName,
  studentClassroomCountUpdateSql,
  studentUserInsertSql,
  teacherSeatUserInsertSql,
  tenantExternalKeyToUuid: workerLegacyIdToUuid,
  upsertOperationalRecord: upsertWorkerOperationalRecord,
  usageOperationalRecordRowFromQueryRow,
  usageReportPlanUsageSql,
  userRoleFromRow,
  userRolesInsertSql,
  workerAdminNotificationRecordWrite,
  workerImplementationChecklistRecordWrite
});

const { enqueueFalAiOutboxEvent } = createOutboxEnqueue({
  createAuthorizationError(status, code) {
    return new WorkerAuthorizationError(status, code);
  }
});

const { processFalAiWebhookInPostgres } = createFalWebhookPostgresWriteModel({
  createAuthorizationError(status, code) {
    return new WorkerAuthorizationError(status, code);
  },
  enqueueOutboxEvent: enqueueFalAiOutboxEvent,
  jobReadModelSql: aiGenerationJobReadModelSql,
  serviceName,
  tenantExternalKeyToUuid: workerLegacyIdToUuid
});

const processClerkWebhookInPostgres = createClerkWebhookPostgresWriteModel({
  createAuthorizationError(status, code) {
    return new WorkerAuthorizationError(status, code);
  },
  enqueueOutboxEvent: enqueueFalAiOutboxEvent,
  serviceName,
  tenantExternalKeyToUuid: workerLegacyIdToUuid
});

const applyDistrictLaunchUnitActionInPostgres =
  createDistrictLaunchUnitActionPostgresWriteModel<ApiWorkerConfig>({
    adminNotificationRecordWrite: workerAdminNotificationRecordWrite,
    appendAuditLogEntry: appendWorkerAuditLogEntry,
    authorizeWorkerSessionForRoute,
    createAuthorizationError(status, code) {
      return new WorkerAuthorizationError(status, code);
    },
    launchWorkOrderRecordWrite: workerLaunchWorkOrderRecordWrite,
    launchWorkOrderScopeIdsForAuthority,
    organizationUnitForUpdateSql,
    organizationUnitFromRow: workerOrganizationUnitFromRow,
    organizationUnitsSql: launchWorkOrderOrganizationUnitsSql,
    resolveLaunchWorkOrderOrganizationUnitUuid,
    requiredSessionProof: requiredWorkerSessionProof,
    serviceName,
    statusUpdateSql: districtLaunchUnitStatusUpdateSql,
    tenantExternalKeyToUuid: workerLegacyIdToUuid,
    timestampMs,
    upsertOperationalRecord: upsertWorkerOperationalRecord
  });

const {
  hardenIdpDirectoryReadinessInPostgres,
  runIdpDirectoryEventRetryInPostgres,
  runIdpDirectorySyncInPostgres,
  runIdpDirectorySyncJobInPostgres,
  runIdpDirectoryWebhookInPostgres,
  upsertIdpDirectorySyncJobInPostgres
} = createIdpDirectoryWriteModel<ApiWorkerConfig>({
  appendAuditLogEntry: appendWorkerAuditLogEntry,
  assertWorkerInvitationSeatCapacity,
  authorizeWorkerSessionForRoute,
  buildIdpDirectoryReadinessSummaryFromPostgres,
  buildWorkerSsoClaimsEvaluation,
  canonicalWorkerJson,
  createAuthorizationError(status, code) {
    return new WorkerAuthorizationError(status, code);
  },
  enterpriseSessionFromRow,
  idpDirectoryPayloadFromRow,
  idpDirectoryReadinessRowFromQueryRow,
  idpDirectoryReadinessSql,
  nextWorkerRosterSyncRunAt,
  normalizeWorkerStaffRoles,
  planUsageFromRow,
  readPolicyReadinessEvidencePacketsInTransaction,
  readWorkerSsoClaimMappingsForEvaluation,
  requiredIsoTimestamp,
  requiredSessionProof: requiredWorkerSessionProof,
  resolveWorkerSsoClaimMappingOrganizationUnit,
  resolveWorkerSsoReadinessOrganizationUnit,
  serviceName,
  ssoConfigurationForUpdateSql,
  stringArrayFromPg,
  tenantExternalKeyToUuid: workerLegacyIdToUuid,
  tenantSecurityPolicyFromRow,
  timestampMs,
  upsertOperationalRecord: upsertWorkerOperationalRecord,
  usageOperationalRecordRowFromQueryRow,
  usageReportPlanUsageSql,
  userDeprovisionSessionsRevokeSql,
  userDeprovisionUpdateSql,
  userRoleFromRow,
  userRolesDeleteSql,
  userRolesInsertSql,
  workerIdpDirectoryAdapter,
  workerIdpDirectoryRequiredProviderName,
  workerIdpDirectorySyncMode,
  workerIdpDirectoryUserRow,
  workerRosterSyncFrequency,
  workerSsoConfigurationOrDefault
});

const {
  createDataExportInPostgres,
  createDataRetentionRunInPostgres,
  createDataSubjectRequestInPostgres,
  createReportExportInPostgres,
  hardenDataGovernanceReadinessInPostgres,
  updateDataSubjectRequestStatusInPostgres
} = createDataGovernanceWriteModel<
  ApiWorkerConfig,
  Awaited<ReturnType<typeof readPolicyReadinessEvidencePacketsInTransaction>>
>({
  appendAuditLogEntry: appendWorkerAuditLogEntry,
  assertOperationalRecordPayloadDigest,
  authorizeWorkerSessionForRoute,
  buildReportExport: buildWorkerReportExport,
  createAuthorizationError(status, code) {
    return new WorkerAuthorizationError(status, code);
  },
  generatedReportExportExternalKey: generatedWorkerReportExportExternalKey,
  readPolicyReadinessEvidencePacketsInTransaction,
  readReportExportMetrics: readWorkerReportExportMetrics,
  reportExportCompletedAuditMetadata,
  reportExportPeriod: workerReportExportPeriod,
  reportExportRecordWrite: workerReportExportRecordWrite,
  reportExportRequestedAuditMetadata,
  requiredSessionProof: requiredWorkerSessionProof,
  serviceName,
  tenantExternalKeyToUuid: workerLegacyIdToUuid,
  tenantSecurityPolicyFromRow,
  upsertOperationalRecord: upsertWorkerOperationalRecord
});

const {
  createOrganizationUnitInPostgres,
  updateLaunchOperationsPolicyInPostgres,
  updateOrganizationUnitInPostgres,
  updateSchoolBrandingInPostgres,
  updateTenantExportPolicyInPostgres,
  updateTenantPlanInPostgres,
  updateTenantSecurityPolicyInPostgres,
  updateWorkspaceModeInPostgres
} = createTenantSettingsWriteModel<ApiWorkerConfig>({
  appendAuditLogEntry: appendWorkerAuditLogEntry,
  assertTenantPlanCapacity,
  authorizeWorkerSessionForRoute,
  createAuthorizationError(status, code) {
    return new WorkerAuthorizationError(status, code);
  },
  launchOperationsPolicyFromRow,
  normalizeEmailDomains: normalizeWorkerEmailDomains,
  optionalWorkspaceModeFromValue: optionalWorkerWorkspaceModeFromValue,
  requiredSessionProof: requiredWorkerSessionProof,
  schoolBrandingFromRow,
  serviceName,
  tenantExportPolicyFromRow,
  tenantExternalKeyToUuid: workerLegacyIdToUuid,
  tenantPlanForUpdateSql,
  tenantPlanFromRow,
  tenantPlanUpdatedAuditMetadata,
  tenantPlanUpdateSql,
  tenantPlanUsageFromRow,
  tenantPlanUsageSql,
  tenantSecurityPolicyForUpdateSql,
  tenantSecurityPolicyFromRow,
  tenantSecurityPolicyUpdatedAuditMetadata,
  tenantSecurityPolicyUpdateSql,
  workerOrganizationUnitForUpdateSql: organizationUnitForUpdateSql,
  workspaceModeFromValue: workerWorkspaceModeFromValue
});

const {
  reviewLaunchWorkOrderSlaInPostgres,
  runLaunchSlaMonitorInPostgres,
  updateLaunchWorkOrderInPostgres
} = createLaunchWorkOrderWriteModel<ApiWorkerConfig>({
  adminNotificationRecordWrite: workerAdminNotificationRecordWrite,
  appendAuditLogEntry: appendWorkerAuditLogEntry,
  applyLaunchWorkOrderUpdate: applyWorkerLaunchWorkOrderUpdate,
  authorizeWorkerSessionForRoute,
  buildLaunchWorkOrderQueueSummary,
  canManageAllLaunchWorkOrdersForAuthority,
  createAuthorizationError(status, code) {
    return new WorkerAuthorizationError(status, code);
  },
  isLaunchWorkOrderVisibleToAuthority,
  launchOperationsPolicyFromRow,
  launchOperationsPolicyReadModelSql,
  launchWorkOrderForUpdateSql,
  launchWorkOrderFromRow,
  launchWorkOrderOrganizationUnitsSql,
  launchWorkOrderRecordWrite: workerLaunchWorkOrderRecordWrite,
  launchWorkOrderRowFromQueryRow,
  launchWorkOrderSlaReviewForUpdateSql,
  launchWorkOrderTargetOwnerForUpdateSql,
  launchWorkOrderUpdatedAuditMetadata,
  organizationUnitFromRow: workerOrganizationUnitFromRow,
  policyViolationForStatusForUpdateSql,
  policyViolationFromRow,
  policyViolationRecordWrite: workerPolicyViolationRecordWrite,
  requiredSessionProof: requiredWorkerSessionProof,
  resolveLaunchWorkOrderOrganizationUnitUuid,
  serviceName,
  tenantExternalKeyToUuid: workerLegacyIdToUuid,
  upsertOperationalRecord: upsertWorkerOperationalRecord
});

const {
  createPolicyViolationWorkOrdersInPostgres,
  reviewTenantHealthInPostgres,
  updateCompliancePolicyRuleInPostgres,
  updateCustomerSuccessMilestoneInPostgres,
  updatePolicyViolationStatusInPostgres
} = createCustomerComplianceWriteModel<ApiWorkerConfig>({
  appendAuditLogEntry: appendWorkerAuditLogEntry,
  applyCompliancePolicyRuleLifecycleUpdate,
  applyWorkerCustomerSuccessMilestoneUpdate,
  applyWorkerPolicyViolationStatusUpdate,
  applyWorkerTenantHealthReview,
  authorizeWorkerSessionForRoute,
  buildLaunchWorkOrderQueueSummary,
  buildWorkerPolicyViolationWorkOrder,
  canManageAllLaunchWorkOrdersForAuthority,
  compliancePolicyOrganizationUnitCountSql,
  compliancePolicyRuleForUpdateSql,
  compliancePolicyRuleFromRow,
  createAuthorizationError(status, code) {
    return new WorkerAuthorizationError(status, code);
  },
  customerSuccessMilestoneRecordWrite,
  customerSuccessMilestoneUpdatedAuditMetadata,
  customerSuccessPlanForUpdateSql,
  customerSuccessPlanFromRowForUpdate,
  findCompliancePolicyRollbackVersion,
  launchOperationsPolicyFromRow,
  launchOperationsPolicyReadModelSql,
  launchWorkOrderFromRow,
  launchWorkOrderOrganizationUnitsSql,
  launchWorkOrderRowFromQueryRow,
  launchWorkOrderSlaReviewForUpdateSql,
  policyViolationForStatusForUpdateSql,
  policyViolationFromRow,
  policyViolationRecordWrite: workerPolicyViolationRecordWrite,
  policyViolationStatusAuditAction,
  policyViolationStatusAuditMetadata,
  policyViolationsForWorkOrdersForUpdateSql,
  policyViolationWorkOrderCreatedAuditMetadata,
  policyViolationWorkOrdersCreatedAuditMetadata,
  requiredSessionProof: requiredWorkerSessionProof,
  resolveLaunchWorkOrderOrganizationUnitUuid,
  selectWorkerPolicyViolationsForWorkOrders,
  serviceName,
  tenantExternalKeyToUuid: workerLegacyIdToUuid,
  tenantHealthForUpdateSql,
  tenantHealthFromRowForUpdate,
  tenantHealthRecordWrite,
  tenantHealthReviewAuditMetadata,
  upsertOperationalRecord: upsertWorkerOperationalRecord,
  workerAdminNotificationRecordWrite,
  workerLaunchWorkOrderRecordWrite,
  workerOrganizationUnitFromRow,
  workerPolicyViolationWorkOrderNotification,
  workerTenantHealthReviewNotification
});

const {
  createEnterpriseIncidentInPostgres,
  updateEnterpriseIncidentInPostgres
} = createIncidentWriteModel<ApiWorkerConfig>({
  appendAuditLogEntry: appendWorkerAuditLogEntry,
  applyWorkerEnterpriseIncidentUpdate,
  assertOperationalRecordPayloadDigest,
  authorizeWorkerSessionForRoute,
  buildEnterpriseIncidentQueueSummary,
  buildWorkerIncidentCreateArtifacts,
  createAuthorizationError(status, code) {
    return new WorkerAuthorizationError(status, code);
  },
  enterpriseIncidentFromRow,
  enterpriseIncidentRowFromQueryRow,
  incidentCreatedAuditMetadata,
  incidentForUpdateSql,
  incidentQueueReadModelSql,
  incidentRunbookUpdatedAuditMetadata,
  incidentUpdatedAuditMetadata,
  incidentWorkOrderCreatedAuditMetadata,
  launchWorkOrderForUpdateSql,
  launchWorkOrderFromRow,
  launchWorkOrderOrganizationUnitsSql,
  requiredSessionProof: requiredWorkerSessionProof,
  resolveLaunchWorkOrderOrganizationUnitUuid,
  resolveWorkerEnterpriseIncidentTargetOwner,
  serviceName,
  tenantExternalKeyToUuid: workerLegacyIdToUuid,
  upsertOperationalRecord: upsertWorkerOperationalRecord,
  workerAdminNotificationRecordWrite,
  workerEnterpriseIncidentRecordWrite,
  workerIncidentWorkOrder,
  workerIncidentWorkOrderOrganizationUnit,
  workerLaunchWorkOrderRecordWrite,
  workerOrganizationUnitFromRow
});

const { createRiskRemediationPlanInPostgres } =
  createRiskRemediationWriteModel<ApiWorkerConfig>({
    adminNotificationFromOperationalRow,
    aiSafetyEvaluationFromRow,
    aiSafetyEvaluationRowFromQueryRow,
    aiSafetyEvaluationsReadModelSql,
    appendAuditLogEntry: appendWorkerAuditLogEntry,
    authorizeWorkerSessionForRoute,
    buildRiskRegister: buildWorkerRiskRegister,
    createAuthorizationError(status, code) {
      return new WorkerAuthorizationError(status, code);
    },
    launchOperationsPolicyFromRow,
    launchOperationsPolicyReadModelSql,
    requiredSessionProof: requiredWorkerSessionProof,
    riskRegisterOperationalReadModelSql,
    riskRegisterOperationalRecordTypes,
    riskRegisterTenantProfileFromRow,
    riskRegisterVerifiedOperationalRows,
    serviceName,
    sha256Hex,
    tenantExternalKeyToUuid: workerLegacyIdToUuid,
    upsertOperationalRecord: upsertWorkerOperationalRecord,
    workerAdminNotificationRecordWrite
  });

const {
  readAccessibilitySummaryFromPostgres,
  readContinuitySummaryFromPostgres,
  readLegalPrivacySummaryFromPostgres,
  readServiceHealthSummaryFromPostgres,
  readSupportSlaSummaryFromPostgres
} = createOperationalSummaryReadModel<ApiWorkerConfig>({
  authorizeWorkerSessionForRoute,
  requiredSessionProof: requiredWorkerSessionProof,
  serviceName,
  tenantExternalKeyToUuid: workerLegacyIdToUuid
});

const {
  readAuditLogFromPostgres,
  readAuditLogIntegrityFromPostgres
} = createAuditReadModel<ApiWorkerConfig>({
  authorizeWorkerSessionForRoute,
  requiredSessionProof: requiredWorkerSessionProof,
  serviceName,
  tenantExternalKeyToUuid: workerLegacyIdToUuid
});

const {
  readIdpDirectoryReadinessFromPostgres,
  readProcurementReadinessFromPostgres,
  readSsoReadinessFromPostgres,
  readTrustEvidenceFromPostgres
} = createTrustReadinessReadModel({
  authorizeWorkerSessionForRoute,
  buildEnterpriseIncidentQueueSummary,
  buildEnterpriseTrustEvidencePacketFromPostgres,
  buildIdpDirectoryReadinessSummaryFromPostgres,
  buildLaunchWorkOrderQueueSummary,
  buildProcurementReadinessPacket,
  buildSsoReadinessSummaryFromPostgres,
  enterpriseIncidentFromRow,
  enterpriseIncidentRowFromQueryRow,
  launchOperationsPolicyFromRow,
  launchOperationsPolicyReadModelSql,
  launchWorkOrderFromRow,
  launchWorkOrderOrganizationUnitsSql,
  launchWorkOrderQueueReadModelSql,
  launchWorkOrderRowFromQueryRow,
  procurementOperationalCountsFromRows,
  procurementTenantProfileFromRow,
  requiredSessionProof: requiredWorkerSessionProof,
  serviceName,
  tenantExternalKeyToUuid: workerLegacyIdToUuid,
  workerOrganizationUnitFromRow
});

const {
  readEnterpriseIncidentQueueFromPostgres,
  readLaunchWorkOrderQueueFromPostgres,
  readLmsSyncQueueFromPostgres,
  readReviewTaskQueueFromPostgres
} = createQueueReadModel({
  authorizeWorkerSessionForRoute,
  buildEnterpriseIncidentQueueSummary,
  buildLaunchWorkOrderQueueSummary,
  buildLmsSyncQueueSummary,
  buildReviewTaskQueueSummary,
  enterpriseIncidentFromRow,
  enterpriseIncidentRowFromQueryRow,
  launchOperationsPolicyFromRow,
  launchOperationsPolicyReadModelSql,
  launchWorkOrderFromRow,
  launchWorkOrderOrganizationUnitsSql,
  launchWorkOrderRowFromQueryRow,
  lmsSyncRunFromRow,
  lmsSyncRunRowFromQueryRow,
  requiredSessionProof: requiredWorkerSessionProof,
  reviewTaskFromRow,
  reviewTaskRowFromQueryRow,
  serviceName,
  tenantExternalKeyToUuid: workerLegacyIdToUuid,
  workerOrganizationUnitFromRow
});

const {
  readAiEvaluationRegressionReportFromPostgres,
  readAiOperationsEvidenceFromPostgres,
  readAiPolicyDecisionsFromPostgres,
  readAiProviderCredentialsFromPostgres,
  readAiProviderObservabilityFromPostgres,
  readAiSafetyEvaluationSummaryFromPostgres
} = createAiGovernanceReadModel({
  aiJobFromRow,
  aiModelConfigFromRow,
  aiModelConfigsReadModelSql,
  aiOperationsEvidenceFromRow,
  aiOperationsEvidenceRecordTypeByCategory,
  aiOperationsEvidenceRecordTypes,
  aiOperationsEvidenceRowFromQueryRow,
  aiProviderCredentialFromRow,
  aiSafetyEvaluationFromRow,
  aiSafetyEvaluationRowFromQueryRow,
  authorizeWorkerSessionForRoute,
  buildAiEvaluationRegressionReport,
  buildAiOperationsEvidenceExport,
  buildAiProviderObservabilityReport,
  buildAiSafetyEvaluationSummary,
  policyDecisionFromQueryRow,
  requiredSessionProof: requiredWorkerSessionProof,
  serviceName,
  tenantExternalKeyToUuid: workerLegacyIdToUuid
});

const {
  readAiBudgetFromPostgres,
  readAiGenerationJobFromPostgres,
  readAiGenerationJobsFromPostgres,
  readAiMediaAssetForAccessFromPostgres,
  readAiMediaAssetsFromPostgres,
  readAiModelConfigsFromPostgres,
  readAiOutboxEventsFromPostgres
} = createAiJobsMediaReadModel({
  aiJobFromRow,
  aiModelConfigFromRow,
  aiOutboxEventFromRow,
  authorizeWorkerSessionForRoute,
  buildAiBudgetSummary,
  createAuthorizationError(status, code) {
    return new WorkerAuthorizationError(status, code);
  },
  currentAiBudgetPeriod,
  mediaAssetFromRow,
  requiredSessionProof: requiredWorkerSessionProof,
  serviceName,
  tenantExternalKeyToUuid: workerLegacyIdToUuid
});

const {
  readCurriculumCoverageFromPostgres,
  readProgressAnalyticsFromPostgres,
  readRiskRegisterFromPostgres,
  readStudentAssignmentsFromPostgres,
  readTemplateLineageFromPostgres
} = createInstructionalReadModel({
  aiSafetyEvaluationFromRow,
  aiSafetyEvaluationRowFromQueryRow,
  aiSafetyEvaluationsReadModelSql,
  appendAuditLogEntry: appendWorkerAuditLogEntry,
  assertStudentAssignmentScope: assertWorkerStudentAssignmentScope,
  authorizeWorkerSessionForAnyRoute,
  authorizeWorkerSessionForRoute,
  buildWorkerCurriculumCoverageReport,
  buildWorkerProgressAnalytics,
  buildWorkerRiskRegister,
  buildWorkerTemplateLineageReport,
  createAuthorizationError(status, code) {
    return new WorkerAuthorizationError(status, code);
  },
  curriculumCoverageAssignmentStandardIdsFromRow,
  curriculumCoverageRubricScoresFromRow,
  curriculumStandardFromRow,
  launchOperationsPolicyFromRow,
  launchOperationsPolicyReadModelSql,
  progressAssignmentFromRow,
  progressClassroomFromRow,
  progressStudentFromRow,
  progressSubmissionFromRow,
  requiredSessionProof: requiredWorkerSessionProof,
  riskRegisterOperationalReadModelSql,
  riskRegisterOperationalRecordTypes,
  riskRegisterTenantProfileFromRow,
  riskRegisterTenantProfileSql,
  riskRegisterVerifiedOperationalRows,
  serviceName,
  studentAssignmentFromRow,
  studentRowFromQueryRow,
  templateLineageTemplateFromRow,
  templateVisibleToAuthority: workerTemplateVisibleToAuthority,
  tenantExternalKeyToUuid: workerLegacyIdToUuid
});

const {
  readGeneratedResourcesFromPostgres,
  readUsageReportFromPostgres
} = createReportReadModel({
  analyticsReadModelSql,
  authorizeWorkerSessionForRoute,
  generatedResourceFromRow,
  requiredSessionProof: requiredWorkerSessionProof,
  serviceName,
  tenantExternalKeyToUuid: workerLegacyIdToUuid,
  usageReportAuditActionActivitySql,
  usageReportAuditCountSql,
  usageReportAuditRoleActivitySql,
  usageReportBlockedPlanEventsCountSql,
  usageReportFromRows,
  usageReportOpenPolicyViolationsCountSql,
  usageReportPlanUsageSql,
  usageReportRecentAuditSql,
  usageReportRecentPlanLimitEventsSql,
  usageReportRecentPolicyViolationsSql
});

const {
  readAnalyticsFromPostgres,
  readDistrictLaunchConsoleFromPostgres,
  readImplementationReadinessFromPostgres,
  readLaunchEvidenceFromPostgres,
  readRenewalEvidenceFromPostgres
} = createLaunchAnalyticsReadModel({
  aiSafetyEvaluationFromRow,
  aiSafetyEvaluationRowFromQueryRow,
  aiSafetyEvaluationsReadModelSql,
  analyticsFromRow,
  analyticsReadModelSql,
  analyticsRowFromQueryRow,
  auditLogEntriesFromRows,
  auditLogIntegrityReadModelSql,
  authorizeWorkerSessionForRoute,
  buildAuditIntegrityReportFromRows,
  buildWorkerDistrictLaunchConsole,
  buildWorkerLaunchEvidencePacket,
  buildWorkerPolicyRemediationEvidence,
  buildWorkerRenewalEvidencePacket,
  buildWorkerRiskRegister,
  customerSuccessPlanFromRow,
  districtLaunchAssignmentFromRow,
  districtLaunchClassroomFromRow,
  districtLaunchClassroomsSql,
  districtLaunchOrganizationUnitsSql,
  districtLaunchUnitFromRow,
  implementationReadinessFromRow,
  implementationReadinessReadModelSql,
  implementationReadinessRowFromQueryRow,
  launchEvidenceOperationalRecordTypes,
  launchEvidenceTenantProfileFromRow,
  launchEvidenceTenantProfileSql,
  launchOperationsPolicyFromRow,
  launchOperationsPolicyReadModelSql,
  launchWorkOrderFromRow,
  launchWorkOrderQueueReadModelSql,
  launchWorkOrderRowFromQueryRow,
  planUsageFromRow,
  policyViolationFromRow,
  progressAnalyticsAssignmentsReadModelSql,
  renewalEvidenceCustomerSuccessPlanSql,
  renewalEvidenceOperationalRecordTypes,
  requiredSessionProof: requiredWorkerSessionProof,
  reviewTaskFromRow,
  reviewTaskQueueReadModelSql,
  reviewTaskRowFromQueryRow,
  riskRegisterOperationalReadModelSql,
  riskRegisterTenantProfileFromRow,
  riskRegisterTenantProfileSql,
  riskRegisterVerifiedOperationalRows,
  serviceName,
  tenantExternalKeyToUuid: workerLegacyIdToUuid,
  usageOperationalRecordRowFromQueryRow,
  usageReportAuditActionActivitySql,
  usageReportAuditCountSql,
  usageReportAuditRoleActivitySql,
  usageReportBlockedPlanEventsCountSql,
  usageReportFromRows,
  usageReportOpenPolicyViolationsCountSql,
  usageReportPlanUsageSql,
  usageReportRecentAuditSql,
  usageReportRecentPlanLimitEventsSql,
  usageReportRecentPolicyViolationsSql
});

const {
  activateTenantLaunchInPostgres,
  createLaunchApprovalWorkOrdersInPostgres,
  hardenAdoptionReadinessInPostgres,
  hardenAdoptionReadinessInTransaction,
  hardenLaunchApprovalInPostgres,
  hardenLaunchReadinessInPostgres,
  hardenPolicyReadinessInPostgres,
  hardenRenewalReadinessInPostgres,
  signOffTenantLaunchInPostgres
} = createLaunchReadinessWriteModel<
  ApiWorkerConfig,
  Awaited<ReturnType<typeof readPolicyReadinessEvidencePacketsInTransaction>>
>({
  adoptionReadinessHardenedAuditMetadata,
  aiSafetyEvaluationFromRow,
  aiSafetyEvaluationRowFromQueryRow,
  aiSafetyEvaluationsReadModelSql,
  analyticsReadModelSql,
  appendAuditLogEntry: appendWorkerAuditLogEntry,
  applyWorkerCustomerSuccessMilestoneUpdate,
  applyWorkerImplementationChecklistStatusUpdate,
  applyWorkerLaunchWorkOrderUpdate,
  applyWorkerPolicyViolationStatusUpdate,
  applyWorkerTenantHealthReview,
  approvalRequestFromOperationalRow,
  approvalStatusAuditMetadata,
  assertTenantPlanCapacity,
  assertWorkerPermission,
  auditLogEntriesFromRows,
  auditLogIntegrityReadModelSql,
  authorizeWorkerSessionForRoute,
  buildLaunchWorkOrderQueueSummary,
  buildAuditIntegrityReportFromRows,
  buildWorkerApprovalStatusArtifacts,
  buildWorkerLaunchApprovalRequirementWorkOrder,
  buildWorkerLaunchEvidencePacket,
  buildWorkerPolicyRemediationEvidence,
  buildWorkerPolicyViolationWorkOrder,
  buildWorkerRenewalEvidencePacket,
  buildWorkerReportExport,
  buildWorkerRiskRegister,
  canManageAllLaunchWorkOrdersForAuthority,
  commitTenantLaunchGateAuditAndReject,
  completeAdoptionReadinessMilestonesInTransaction,
  createAuthorizationError(status, code) {
    return new WorkerAuthorizationError(status, code);
  },
  customerSuccessMilestoneUpdatedAuditMetadata,
  customerSuccessMilestoneRecordWrite,
  customerSuccessPlanFromRow,
  customerSuccessPlanForUpdateSql,
  customerSuccessPlanFromRowForUpdate,
  defaultWorkerAdoptionReadinessNote,
  defaultWorkerPolicyReadinessNote,
  generatedWorkerReportExportExternalKey: generatedWorkerReportExportExternalKey,
  hardenLmsReadinessInTransaction,
  implementationReadinessFromRow,
  implementationReadinessReadModelSql,
  implementationReadinessRowFromQueryRow,
  implementationChecklistAuditMetadata,
  implementationChecklistItemFromOperationalRow,
  isLaunchWorkOrderVisibleToAuthority,
  launchApprovalWorkOrderCreatedAuditMetadata,
  launchApprovalWorkOrdersCreatedAuditMetadata,
  launchEvidenceOperationalRecordTypes,
  launchEvidenceTenantProfileFromRow,
  launchEvidenceTenantProfileSql,
  launchOperationsPolicyFromRow,
  launchOperationsPolicyReadModelSql,
  launchReadinessChecklistItemsForUpdateSql,
  launchReadinessPendingApprovalsForUpdateSql,
  launchReadinessReviewTasksForPendingApprovalsForUpdateSql,
  launchWorkOrderFromRow,
  launchWorkOrderOrganizationUnitsSql,
  launchWorkOrderQueueReadModelSql,
  launchWorkOrderRowFromQueryRow,
  launchWorkOrderSlaReviewForUpdateSql,
  launchWorkOrderUpdatedAuditMetadata,
  policyViolationForStatusForUpdateSql,
  policyViolationFromRow,
  policyViolationStatusAuditAction,
  policyViolationStatusAuditMetadata,
  policyViolationsForWorkOrdersForUpdateSql,
  policyViolationWorkOrderCreatedAuditMetadata,
  policyViolationWorkOrdersCreatedAuditMetadata,
  publishAdoptionReadinessAssignmentsInTransaction,
  readPolicyReadinessEvidencePacketsInTransaction,
  readWorkerReportExportMetrics,
  renewalEvidenceCustomerSuccessPlanSql,
  renewalEvidenceOperationalRecordTypes,
  requiredSessionProof: requiredWorkerSessionProof,
  resolveLaunchWorkOrderOrganizationUnitUuid,
  resolvedWorkerPolicyReadinessViolationIds,
  reviewTaskFromOperationalRecordRow,
  riskRegisterOperationalReadModelSql,
  riskRegisterTenantProfileFromRow,
  riskRegisterTenantProfileSql,
  riskRegisterVerifiedOperationalRows,
  selectActiveWorkerPolicyWorkOrders,
  selectUnresolvedWorkerPolicyViolations,
  selectWorkerLaunchApprovalRequirementsForWorkOrders,
  selectWorkerPolicyViolationsForWorkOrders,
  serviceName,
  syncWorkerTemplateApprovalStatus,
  templateAssignmentConnectedLmsIntegrationSql,
  tenantExternalKeyToUuid: workerLegacyIdToUuid,
  tenantLaunchActivatedAuditMetadata,
  tenantLaunchActivationTenantProfileForUpdateSql,
  tenantLaunchActivationUpdateSql,
  tenantLaunchBlockedAuditMetadata,
  tenantLaunchCriticalRiskBlockedAuditMetadata,
  tenantLaunchSignOffAuditMetadata,
  tenantLaunchWarningAcknowledgementAuditMetadata,
  tenantHealthForUpdateSql,
  tenantHealthFromRowForUpdate,
  tenantHealthRecordWrite,
  tenantHealthReviewAuditMetadata,
  tenantPlanForUpdateSql,
  tenantPlanFromRow,
  tenantPlanUpdatedAuditMetadata,
  tenantPlanUpdateSql,
  tenantPlanUsageFromRow,
  tenantPlanUsageSql,
  upsertOperationalRecord: upsertWorkerOperationalRecord,
  usageOperationalRecordRowFromQueryRow,
  usageReportAuditActionActivitySql,
  usageReportAuditCountSql,
  usageReportAuditRoleActivitySql,
  usageReportBlockedPlanEventsCountSql,
  usageReportFromRows,
  usageReportOpenPolicyViolationsCountSql,
  usageReportPlanUsageSql,
  usageReportRecentAuditSql,
  usageReportRecentPlanLimitEventsSql,
  usageReportRecentPolicyViolationsSql,
  workerAdminNotificationRecordWrite,
  workerLaunchApprovalWorkOrderNotification,
  workerLaunchReadinessBlockedCheckTitles,
  workerLaunchReadinessWarningCheckTitles,
  workerTenantHealthReviewNotification,
  workerImplementationChecklistRecordWrite,
  workerLaunchWorkOrderRecordWrite,
  workerOrganizationUnitFromRow,
  workerPolicyViolationRecordWrite,
  workerPolicyViolationWorkOrderNotification,
  workerReportExportPeriod,
  workerReportExportRecordWrite,
  reportExportCompletedAuditMetadata,
  reportExportRequestedAuditMetadata,
  timestampMs
});

function createApiWorkerApp(dependencies: ApiWorkerDependencies = defaultApiWorkerDependencies) {
  const app = new Hono<{
    Bindings: ApiWorkerBindings;
    Variables: ApiWorkerVariables;
  }>();

  app.use(
    "*",
    secureHeaders({
      contentSecurityPolicy: {
        frameAncestors: ["'none'"],
        objectSrc: ["'none'"]
      },
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: "same-origin",
      crossOriginResourcePolicy: "cross-origin",
      originAgentCluster: "?1",
      permissionsPolicy: {
        camera: false,
        geolocation: false,
        microphone: false
      },
      referrerPolicy: "strict-origin-when-cross-origin",
      strictTransportSecurity: false,
      xContentTypeOptions: "nosniff",
      xFrameOptions: "DENY",
      xPermittedCrossDomainPolicies: "none",
      xXssProtection: "0"
    })
  );

  app.use("*", async (c, next) => {
    const config = loadConfig(c.env);
    const requestId = requestIdFor(c.req.raw);
    const startedAt = Date.now();

    c.set("config", config);
    c.set("requestId", requestId);
    c.set("startedAt", startedAt);

    if (!isAllowedHost(c.req.raw, config)) {
      return finalizedEarlyResponse(
        safeJson(
          {
            error: "host_not_allowed",
            success: false
          },
          421
        ),
        {
          config,
          context: c.executionCtx,
          request: c.req.raw,
          requestId,
          startedAt
        }
      );
    }

    if (hasForbiddenRuntimeBinding(c.env)) {
      return finalizedEarlyResponse(
        safeJson(
          {
            error: "forbidden_worker_secret_binding",
            success: false
          },
          503
        ),
        {
          config,
          context: c.executionCtx,
          request: c.req.raw,
          requestId,
          startedAt
        }
      );
    }

    await next();

    applyEnterpriseHeaders(c.res, config, requestId);
    scheduleRequestObservation({
      config,
      context: c.executionCtx,
      path: new URL(c.req.url).pathname,
      requestId,
      startedAt,
      status: c.res.status
    });
  });

  app.use(
    "*",
    cors({
      allowHeaders: defaultCorsHeaders,
      allowMethods: ["DELETE", "GET", "HEAD", "OPTIONS", "PATCH", "POST", "PUT"],
      credentials: true,
      exposeHeaders: [
        "X-Digentra-Edge",
        "X-Digentra-Edge-Deployment",
        "X-Digentra-Edge-Release-Channel",
        "X-Digentra-Edge-Security-Policy",
        "X-Digentra-Idempotency-Replayed",
        "X-Digentra-Request-Id"
      ],
      maxAge: 600,
      origin: (origin, c) => {
        const config = c.get("config") as ApiWorkerConfig | undefined;

        if (!origin || !config?.allowedOrigins.has(origin)) {
          return null;
        }

        return origin;
      }
    })
  );

  registerWorkerHealthRoutes(app, {
    dependencies,
    serviceName
  });

  registerWorkerSnapshotRoutes(app, {
    dependencies,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    readSnapshot: readEnterpriseSnapshotForWorkerResponse,
    safeErrorType,
    serviceName
  });

  registerWorkerAnalyticsRoutes(app, {
    dependencies,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    readAnalytics: readAnalyticsFromPostgres,
    safeErrorType,
    serviceName
  });

  registerWorkerRiskRegisterRoutes(app, {
    dependencies,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    readRiskRegister: readRiskRegisterFromPostgres,
    safeErrorType,
    serviceName
  });

  registerWorkerRiskRemediationPlanWriteRoutes(app, {
    createRiskRemediationPlan: createRiskRemediationPlanInPostgres,
    dependencies,
    inputFromRequest: riskRemediationPlanInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    safeErrorType,
    serviceName
  });

  registerWorkerImplementationReadRoutes(app, {
    dependencies,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    readImplementationReadiness: readImplementationReadinessFromPostgres,
    readLaunchEvidence: readLaunchEvidenceFromPostgres,
    safeErrorType,
    serviceName
  });

  registerWorkerLaunchReadinessHardeningWriteRoutes(app, {
    dependencies,
    hardenLaunchReadiness: hardenLaunchReadinessInPostgres,
    inputFromRequest: launchReadinessHardeningInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    readEnterpriseSnapshot: readEnterpriseSnapshotForWorkerResponse,
    safeErrorType,
    serviceName
  });

  registerWorkerLaunchApprovalHardeningWriteRoutes(app, {
    dependencies,
    hardenLaunchApproval: hardenLaunchApprovalInPostgres,
    inputFromRequest: launchApprovalHardeningInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    readEnterpriseSnapshot: readEnterpriseSnapshotForWorkerResponse,
    safeErrorType,
    serviceName
  });

  registerWorkerAdoptionReadinessHardeningWriteRoutes(app, {
    dependencies,
    hardenAdoptionReadiness: hardenAdoptionReadinessInPostgres,
    inputFromRequest: adoptionReadinessHardeningInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    readEnterpriseSnapshot: readEnterpriseSnapshotForWorkerResponse,
    safeErrorType,
    serviceName
  });

  registerWorkerRenewalReadinessHardeningWriteRoutes(app, {
    dependencies,
    hardenRenewalReadiness: hardenRenewalReadinessInPostgres,
    inputFromRequest: renewalReadinessHardeningInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    readEnterpriseSnapshot: readEnterpriseSnapshotForWorkerResponse,
    safeErrorType,
    serviceName
  });

  registerWorkerLaunchApprovalWorkOrderWriteRoutes(app, {
    createLaunchApprovalWorkOrders: createLaunchApprovalWorkOrdersInPostgres,
    dependencies,
    inputFromRequest: launchApprovalWorkOrdersInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    readEnterpriseSnapshot: readEnterpriseSnapshotForWorkerResponse,
    safeErrorType,
    serviceName
  });

  registerWorkerTenantLaunchActivationWriteRoutes(app, {
    activateTenantLaunch: activateTenantLaunchInPostgres,
    dependencies,
    inputFromRequest: tenantLaunchActivationInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    readEnterpriseSnapshot: readEnterpriseSnapshotForWorkerResponse,
    safeErrorType,
    serviceName
  });

  registerWorkerTenantLaunchSignOffWriteRoutes(app, {
    dependencies,
    inputFromRequest: tenantLaunchSignOffInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    readLaunchEvidence: readLaunchEvidenceFromPostgres,
    safeErrorType,
    serviceName,
    signOffTenantLaunch: signOffTenantLaunchInPostgres
  });

  registerWorkerDistrictLaunchReadRoutes(app, {
    dependencies,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    readDistrictLaunchConsole: readDistrictLaunchConsoleFromPostgres,
    safeErrorType,
    serviceName
  });

  registerWorkerDistrictLaunchUnitActionWriteRoutes(app, {
    applyDistrictLaunchUnitAction: applyDistrictLaunchUnitActionInPostgres,
    dependencies,
    inputFromRequest: districtLaunchUnitActionInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    readDistrictLaunchConsole: readDistrictLaunchConsoleFromPostgres,
    readEnterpriseSnapshot: readEnterpriseSnapshotForWorkerResponse,
    safeErrorType,
    serviceName
  });

  registerWorkerInstructionalReadRoutes(app, {
    dependencies,
    historyLimitFromRequest: generatedResourceHistoryLimitFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    pathParam: workerPathParam,
    readCurriculumCoverage: readCurriculumCoverageFromPostgres,
    readGeneratedResources: readGeneratedResourcesFromPostgres,
    readProgressAnalytics: readProgressAnalyticsFromPostgres,
    readStudentAssignments: readStudentAssignmentsFromPostgres,
    readTemplateLineage: readTemplateLineageFromPostgres,
    safeErrorType,
    serviceName
  });

  registerWorkerGenerateResourceWriteRoutes(app, {
    dependencies,
    generateResource: generateResourceInPostgres,
    inputFromRequest(request) {
      return generateResourceInputFromRequest(request, (status, code) => new WorkerAuthorizationError(status, code));
    },
    isAuthorizationError(error) {
      return error instanceof WorkerIdempotencyAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    safeErrorType,
    serviceName
  });

  registerWorkerTemplatePublishWriteRoutes(app, {
    dependencies,
    inputFromRequest: templatePublishInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    publicTemplate(template) {
      const {
        organizationUnitParentId: _organizationUnitParentId,
        ...publicTemplate
      } = template as WorkerTemplateLibraryItem & { organizationUnitParentId?: string };

      return publicTemplate;
    },
    publishTemplate: publishTemplateFromApprovalInPostgres,
    safeErrorType,
    serviceName
  });

  registerWorkerTemplateAssignmentWriteRoutes(app, {
    assignTemplate: createTemplateAssignmentInPostgres,
    dependencies,
    inputFromRequest: templateAssignmentInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    pathParam: workerPathParam,
    publicTemplate(template) {
      const {
        organizationUnitParentId: _organizationUnitParentId,
        ...publicTemplate
      } = template as WorkerTemplateLibraryItem & { organizationUnitParentId?: string };

      return publicTemplate;
    },
    safeErrorType,
    serviceName
  });

  registerWorkerTemplateUseWriteRoutes(app, {
    dependencies,
    inputFromRequest: templateUseInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    pathParam: workerPathParam,
    publicTemplate(template) {
      const {
        organizationUnitParentId: _organizationUnitParentId,
        ...publicTemplate
      } = template as WorkerTemplateLibraryItem & { organizationUnitParentId?: string };

      return publicTemplate;
    },
    recordTemplateUse: recordTemplateUseInPostgres,
    safeErrorType,
    serviceName
  });

  registerWorkerTemplateVersionWriteRoutes(app, {
    createTemplateVersion: createTemplateVersionInPostgres,
    dependencies,
    inputFromRequest: templateVersionInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    pathParam: workerPathParam,
    publicTemplate(template) {
      const {
        organizationUnitParentId: _organizationUnitParentId,
        ...publicTemplate
      } = template as WorkerTemplateLibraryItem & { organizationUnitParentId?: string };

      return publicTemplate;
    },
    safeErrorType,
    serviceName
  });

  registerWorkerTemplateRollbackWriteRoutes(app, {
    dependencies,
    inputFromRequest: templateRollbackInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    pathParam: workerPathParam,
    publicTemplate(template) {
      const {
        organizationUnitParentId: _organizationUnitParentId,
        ...publicTemplate
      } = template as WorkerTemplateLibraryItem & { organizationUnitParentId?: string };

      return publicTemplate;
    },
    rollbackTemplate: rollbackTemplateVersionInPostgres,
    safeErrorType,
    serviceName
  });

  registerWorkerTemplateGovernanceWriteRoutes(app, {
    dependencies,
    inputFromRequest: templateGovernanceInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    pathParam: workerPathParam,
    publicTemplate(template) {
      const {
        organizationUnitParentId: _organizationUnitParentId,
        ...publicTemplate
      } = template as WorkerTemplateLibraryItem & { organizationUnitParentId?: string };

      return publicTemplate;
    },
    safeErrorType,
    serviceName,
    updateTemplateGovernance: updateTemplateGovernanceInPostgres
  });

  registerWorkerReportReadRoutes(app, {
    dependencies,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    periodFromRequest: usageReportPeriodFromRequest,
    readRenewalEvidence: readRenewalEvidenceFromPostgres,
    readTrustEvidence: readTrustEvidenceFromPostgres,
    readUsageReport: readUsageReportFromPostgres,
    safeErrorType,
    serviceName
  });

  registerWorkerReportExportCreateWriteRoutes(app, {
    createReportExport: createReportExportInPostgres,
    dependencies,
    inputFromRequest: reportExportCreateInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    safeErrorType,
    serviceName
  });

  registerWorkerSecurityReadinessRoutes(app, {
    dependencies,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    readIdpDirectoryReadiness: readIdpDirectoryReadinessFromPostgres,
    readSsoReadiness: readSsoReadinessFromPostgres,
    safeErrorType,
    serviceName
  });

  registerWorkerIdpDirectorySyncWriteRoutes(app, {
    dependencies,
    inputFromRequest: runIdpDirectorySyncInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    readEnterpriseSnapshot: readEnterpriseSnapshotForWorkerResponse,
    runIdpDirectorySync: runIdpDirectorySyncInPostgres,
    safeErrorType,
    serviceName
  });

  registerWorkerIdpDirectorySyncJobWriteRoutes(app, {
    dependencies,
    inputFromRequest: idpDirectorySyncJobInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    readEnterpriseSnapshot: readEnterpriseSnapshotForWorkerResponse,
    safeErrorType,
    serviceName,
    upsertIdpDirectorySyncJob: upsertIdpDirectorySyncJobInPostgres
  });

  registerWorkerIdpDirectorySyncJobRunWriteRoutes(app, {
    dependencies,
    inputFromRequest: runIdpDirectorySyncJobInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    readEnterpriseSnapshot: readEnterpriseSnapshotForWorkerResponse,
    runIdpDirectorySyncJob: runIdpDirectorySyncJobInPostgres,
    safeErrorType,
    serviceName
  });

  registerWorkerIdpDirectoryWebhookWriteRoutes(app, {
    dependencies,
    inputFromRequest: runIdpDirectoryWebhookInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    runIdpDirectoryWebhook: runIdpDirectoryWebhookInPostgres,
    safeErrorType,
    serviceName
  });

  registerWorkerIdpDirectoryEventRetryWriteRoutes(app, {
    dependencies,
    inputFromEventIdParam: retryIdpDirectoryEventInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    readEnterpriseSnapshot: readEnterpriseSnapshotForWorkerResponse,
    runIdpDirectoryEventRetry: runIdpDirectoryEventRetryInPostgres,
    safeErrorType,
    serviceName
  });

  registerWorkerIdpDirectoryHardeningWriteRoutes(app, {
    dependencies,
    hardenIdpDirectoryReadiness: hardenIdpDirectoryReadinessInPostgres,
    inputFromRequest: hardenIdpDirectoryReadinessInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    readEnterpriseSnapshot: readEnterpriseSnapshotForWorkerResponse,
    safeErrorType,
    serviceName
  });

  registerWorkerAuditReadRoutes(app, {
    dependencies,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    readAuditLog: readAuditLogFromPostgres,
    readAuditLogIntegrity: readAuditLogIntegrityFromPostgres,
    safeErrorType,
    serviceName
  });

  registerWorkerDemoSessionWriteRoutes(app, {
    inputFromRequest: createDemoSessionInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    safeErrorType,
    serviceName
  });

  registerWorkerSessionRevokeWriteRoutes(app, {
    dependencies,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    pathParam: workerPathParam,
    revokeSession: revokeEnterpriseSessionInPostgres,
    safeErrorType,
    serviceName
  });

  registerWorkerSessionPolicyExceptionApprovalWriteRoutes(app, {
    createApproval: createSessionPolicyExceptionApprovalInPostgres,
    dependencies,
    inputFromRequest: sessionPolicyExceptionApprovalInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    pathParam: workerPathParam,
    safeErrorType,
    serviceName
  });

  registerWorkerSessionPolicyExceptionStatusWriteRoutes(app, {
    dependencies,
    inputFromRequest: sessionPolicyExceptionStatusInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    pathParam: workerPathParam,
    safeErrorType,
    serviceName,
    updateStatus: updateSessionPolicyExceptionStatusInPostgres
  });

  registerWorkerImplementationChecklistWriteRoutes(app, {
    dependencies,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    pathParam: workerPathParam,
    safeErrorType,
    serviceName,
    statusInputFromRequest: implementationChecklistStatusInputFromRequest,
    updateImplementationChecklistItem: updateImplementationChecklistItemInPostgres
  });

  registerWorkerDataExportCreateWriteRoutes(app, {
    createDataExport: createDataExportInPostgres,
    dependencies,
    inputFromRequest: dataExportCreateInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    safeErrorType,
    serviceName
  });

  registerWorkerDataRetentionRunWriteRoutes(app, {
    createDataRetentionRun: createDataRetentionRunInPostgres,
    dependencies,
    inputFromRequest: dataRetentionRunInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    safeErrorType,
    serviceName
  });

  registerWorkerDataSubjectRequestCreateWriteRoutes(app, {
    createDataSubjectRequest: createDataSubjectRequestInPostgres,
    dependencies,
    inputFromRequest: dataSubjectRequestCreateInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    safeErrorType,
    serviceName
  });

  registerWorkerDataSubjectRequestStatusWriteRoutes(app, {
    dependencies,
    inputFromRequest: dataSubjectRequestStatusInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    pathParam: workerPathParam,
    safeErrorType,
    serviceName,
    updateDataSubjectRequestStatus: updateDataSubjectRequestStatusInPostgres
  });

  registerWorkerDataGovernanceHardeningWriteRoutes(app, {
    dependencies,
    hardenDataGovernanceReadiness: hardenDataGovernanceReadinessInPostgres,
    inputFromRequest: dataGovernanceHardeningInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    readEnterpriseSnapshot: readEnterpriseSnapshotForWorkerResponse,
    safeErrorType,
    serviceName
  });

  registerWorkerAccessControlWriteRoutes(app, {
    dependencies,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    pathParam: workerPathParam,
    rolePathParam: workerRolePathParam,
    rolePermissionsInputFromRequest,
    safeErrorType,
    serviceName,
    updateRolePermissions: updateRolePermissionsInPostgres,
    updateUserRoles: updateUserRolesInPostgres,
    userRolesInputFromRequest
  });

  registerWorkerUserDeprovisionWriteRoutes(app, {
    dependencies,
    deprovisionUser: deprovisionEnterpriseUserInPostgres,
    inputFromRequest: userDeprovisionInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    pathParam: workerPathParam,
    safeErrorType,
    serviceName
  });

  registerWorkerAccessReviewCreationWriteRoutes(app, {
    createAccessReview: createAccessReviewInPostgres,
    dependencies,
    inputFromRequest: accessReviewCreationInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    safeErrorType,
    serviceName
  });

  registerWorkerAccessReviewCompletionWriteRoutes(app, {
    completeAccessReview: completeAccessReviewInPostgres,
    dependencies,
    inputFromRequest: accessReviewCompletionInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    pathParam: workerPathParam,
    safeErrorType,
    serviceName
  });

  registerWorkerAccessReviewHardeningWriteRoutes(app, {
    dependencies,
    hardenAccessReviewReadiness: hardenAccessReviewReadinessInPostgres,
    inputFromRequest: accessReviewHardeningInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    readEnterpriseSnapshot: readEnterpriseSnapshotForWorkerResponse,
    safeErrorType,
    serviceName
  });

  registerWorkerInvitationCreateWriteRoutes(app, {
    createInvitation: createEnterpriseInvitationInPostgres,
    dependencies,
    inputFromRequest: createEnterpriseInvitationInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    safeErrorType,
    serviceName
  });

  registerWorkerSsoSessionWriteRoutes(app, {
    createSession: createEnterpriseSsoSessionInPostgres,
    dependencies,
    inputFromRequest: createSsoSessionInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    readSnapshot: readEnterpriseSnapshotForWorkerResponse,
    requestWithSessionProof: requestWithEnterpriseSessionProof,
    resolveInput: resolveWorkerSsoSessionInput,
    safeErrorType,
    serviceName,
    sessionCookieHeader: enterpriseSessionTokenCookieHeader
  });

  registerWorkerInvitationAcceptWriteRoutes(app, {
    acceptInvitation: acceptEnterpriseInvitationInPostgres,
    dependencies,
    inputFromRequest: acceptEnterpriseInvitationInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    readSnapshot: readEnterpriseSnapshotForWorkerResponse,
    requestWithSessionProof: requestWithEnterpriseSessionProof,
    safeErrorType,
    serviceName,
    sessionCookieHeader: enterpriseSessionTokenCookieHeader
  });

  registerWorkerTeacherSeatWriteRoutes(app, {
    createTeacherSeat: createTeacherSeatInPostgres,
    dependencies,
    inputFromRequest: createTeacherSeatInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    safeErrorType,
    serviceName
  });

  registerWorkerClassroomCreateWriteRoutes(app, {
    createClassroom: createClassroomInPostgres,
    dependencies,
    inputFromRequest: createClassroomInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    safeErrorType,
    serviceName
  });

  registerWorkerStudentCreateWriteRoutes(app, {
    createStudent: createStudentInPostgres,
    dependencies,
    inputFromRequest: createStudentInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    safeErrorType,
    serviceName
  });

  registerWorkerInvitationRevokeWriteRoutes(app, {
    dependencies,
    emptyInputFromRequest: emptyJsonObjectInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    pathParam: workerPathParam,
    revokeInvitation: revokeEnterpriseInvitationInPostgres,
    safeErrorType,
    serviceName
  });

  registerWorkerAssignmentCreateWriteRoutes(app, {
    createAssignment: createAssignmentInPostgres,
    dependencies,
    inputFromRequest: assignmentCreationInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    safeErrorType,
    serviceName
  });

  registerWorkerAssignmentRubricWriteRoutes(app, {
    dependencies,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    pathParam: workerPathParam,
    rubricInputFromRequest: assignmentRubricInputFromRequest,
    safeErrorType,
    serviceName,
    upsertAssignmentRubric: upsertAssignmentRubricInPostgres
  });

  registerWorkerAssignmentDeliveryWriteRoutes(app, {
    dependencies,
    inputFromRequest: assignmentDeliveryInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    pathParam: workerPathParam,
    safeErrorType,
    serviceName,
    updateAssignmentDelivery: updateAssignmentDeliveryInPostgres
  });

  registerWorkerAssignmentSubmissionWriteRoutes(app, {
    createAssignmentSubmission: createAssignmentSubmissionInPostgres,
    dependencies,
    inputFromRequest: assignmentSubmissionInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    pathParam: workerPathParam,
    safeErrorType,
    serviceName
  });

  registerWorkerAssignmentSubmissionReviewWriteRoutes(app, {
    dependencies,
    inputFromRequest: assignmentSubmissionReviewInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    pathParam: workerPathParam,
    reviewAssignmentSubmission: reviewAssignmentSubmissionInPostgres,
    safeErrorType,
    serviceName
  });

  registerWorkerAssignmentLmsSyncWriteRoutes(app, {
    dependencies,
    inputFromRequest: assignmentLmsSyncInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    pathParam: workerPathParam,
    safeErrorType,
    serviceName,
    syncAssignmentToLms: syncAssignmentToLmsInPostgres
  });

  registerWorkerLmsSyncRetryWriteRoutes(app, {
    dependencies,
    inputFromRequest: lmsSyncRetryInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    pathParam: workerPathParam,
    retryLmsSyncRun: retryLmsSyncRunInPostgres,
    safeErrorType,
    serviceName
  });

  registerWorkerLmsReadinessHardeningWriteRoutes(app, {
    dependencies,
    hardenLmsReadiness: hardenLmsReadinessInPostgres,
    inputFromRequest: lmsReadinessHardeningInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    readEnterpriseSnapshot: readEnterpriseSnapshotForWorkerResponse,
    safeErrorType,
    serviceName
  });

  registerWorkerCurriculumStandardWriteRoutes(app, {
    createCurriculumStandard: createCurriculumStandardInPostgres,
    dependencies,
    inputFromRequest: curriculumStandardInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    pathParam: workerPathParam,
    safeErrorType,
    serviceName,
    updateCurriculumStandard: updateCurriculumStandardInPostgres
  });

  registerWorkerPolicyViolationStatusWriteRoutes(app, {
    dependencies,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    pathParam: workerPathParam,
    safeErrorType,
    serviceName,
    statusInputFromRequest: policyViolationStatusInputFromRequest,
    updatePolicyViolationStatus: updatePolicyViolationStatusInPostgres
  });

  registerWorkerPolicyViolationAcknowledgeWriteRoutes(app, {
    dependencies,
    emptyInputFromRequest: emptyJsonObjectInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    pathParam: workerPathParam,
    safeErrorType,
    serviceName,
    updatePolicyViolationStatus: updatePolicyViolationStatusInPostgres
  });

  registerWorkerPolicyViolationWorkOrderWriteRoutes(app, {
    createPolicyViolationWorkOrders: createPolicyViolationWorkOrdersInPostgres,
    dependencies,
    inputFromRequest: policyViolationWorkOrdersInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    readEnterpriseSnapshot: readEnterpriseSnapshotForWorkerResponse,
    safeErrorType,
    serviceName
  });

  registerWorkerPolicyReadinessHardeningWriteRoutes(app, {
    dependencies,
    hardenPolicyReadiness: hardenPolicyReadinessInPostgres,
    inputFromRequest: policyReadinessHardeningInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    readEnterpriseSnapshot: readEnterpriseSnapshotForWorkerResponse,
    safeErrorType,
    serviceName
  });

  registerWorkerRosterImportWriteRoutes(app, {
    dependencies,
    inputFromRequest: rosterImportInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    readEnterpriseSnapshot: readEnterpriseSnapshotForWorkerResponse,
    runRosterImport: runRosterImportInPostgres,
    safeErrorType,
    serviceName
  });

  registerWorkerRosterSyncJobWriteRoutes(app, {
    dependencies,
    inputFromRequest: rosterSyncJobInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    readEnterpriseSnapshot: readEnterpriseSnapshotForWorkerResponse,
    safeErrorType,
    serviceName,
    upsertRosterSyncJob: upsertRosterSyncJobInPostgres
  });

  registerWorkerRosterSyncJobRunWriteRoutes(app, {
    dependencies,
    inputFromRequest: emptyJsonObjectInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    pathParam: workerPathParam,
    readEnterpriseSnapshot: readEnterpriseSnapshotForWorkerResponse,
    runRosterSyncJob: runRosterSyncJobInPostgres,
    safeErrorType,
    serviceName
  });

  registerWorkerRosterImportIssueWriteRoutes(app, {
    dependencies,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    pathParam: workerPathParam,
    safeErrorType,
    serviceName,
    statusInputFromRequest: rosterImportIssueStatusInputFromRequest,
    updateRosterImportIssueStatus: updateRosterImportIssueStatusInPostgres
  });

  registerWorkerAdminNotificationWriteRoutes(app, {
    dependencies,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    pathParam: workerPathParam,
    safeErrorType,
    serviceName,
    statusInputFromRequest: adminNotificationStatusInputFromRequest,
    updateAdminNotificationStatus: updateAdminNotificationStatusInPostgres
  });

  registerWorkerApprovalsWriteRoutes(app, {
    approvalStatusFromRequest: approvalStatusInputFromRequest,
    approvalSubmissionFromRequest: approvalSubmissionInputFromRequest,
    createApprovalSubmission: createApprovalSubmissionInPostgres,
    dependencies,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    pathParam: workerPathParam,
    safeErrorType,
    serviceName,
    updateApprovalStatus: updateApprovalStatusInPostgres
  });

  registerWorkerAiConfigWriteRoutes(app, {
    dependencies,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    modelConfigFromRequest: aiModelConfigWriteInputFromRequest,
    now() {
      return dependencies.now?.() ?? new Date();
    },
    pathParam: workerPathParam,
    providerCredentialFromRequest: aiProviderCredentialWriteInputFromRequest,
    rollbackAiModelConfigPolicy: rollbackAiModelConfigPolicyInPostgres,
    rollbackFromRequest: aiModelConfigPolicyRollbackInputFromRequest,
    safeErrorType,
    serviceName,
    upsertAiModelConfig: upsertAiModelConfigInPostgres,
    upsertAiProviderCredential: upsertAiProviderCredentialInPostgres
  });

  registerWorkerAiConfigReadRoutes(app, {
    dependencies,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    modalityFromQuery: aiModelConfigQueryModality,
    now() {
      return dependencies.now?.() ?? new Date();
    },
    providerKeyFromQuery: aiModelConfigQueryProviderKey,
    readAiBudget: readAiBudgetFromPostgres,
    readAiModelConfigs: readAiModelConfigsFromPostgres,
    readAiProviderCredentials: readAiProviderCredentialsFromPostgres,
    safeErrorType,
    serviceName
  });

  registerWorkerAiGovernanceReadRoutes(app, {
    dependencies,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    policyDecisionsLimitFromQuery(query) {
      return boundedIntegerQueryParam(query, "limit", 1, 100) ?? 50;
    },
    readAiEvaluationRegressionReport: readAiEvaluationRegressionReportFromPostgres,
    readAiPolicyDecisions: readAiPolicyDecisionsFromPostgres,
    readAiProviderObservability: readAiProviderObservabilityFromPostgres,
    readAiSafetyEvaluationSummary: readAiSafetyEvaluationSummaryFromPostgres,
    safeErrorType,
    serviceName,
    windowHoursFromQuery: aiProviderObservabilityWindowHours
  });

  registerWorkerAiSafetyHardeningWriteRoutes(app, {
    dependencies,
    hardenAiSafetyReadiness: hardenAiSafetyReadinessInPostgres,
    inputFromRequest: aiSafetyHardeningInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    readEnterpriseSnapshot: readEnterpriseSnapshotForWorkerResponse,
    safeErrorType,
    serviceName
  });

  registerWorkerQueueReadRoutes(app, {
    dependencies,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    readLaunchWorkOrderQueue: readLaunchWorkOrderQueueFromPostgres,
    readLmsSyncQueue: readLmsSyncQueueFromPostgres,
    safeErrorType,
    serviceName
  });

  registerWorkerLaunchOperationsPolicyWriteRoutes(app, {
    dependencies,
    inputFromRequest: launchOperationsPolicyInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    safeErrorType,
    serviceName,
    updateLaunchOperationsPolicy: updateLaunchOperationsPolicyInPostgres
  });

  registerWorkerWorkspaceModeWriteRoutes(app, {
    dependencies,
    inputFromRequest: workspaceModeInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    safeErrorType,
    serviceName,
    updateWorkspaceMode: updateWorkspaceModeInPostgres
  });

  registerWorkerBrandingWriteRoutes(app, {
    dependencies,
    inputFromRequest: schoolBrandingInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    safeErrorType,
    serviceName,
    updateSchoolBranding: updateSchoolBrandingInPostgres
  });

  registerWorkerTenantExportPolicyWriteRoutes(app, {
    dependencies,
    inputFromRequest: tenantExportPolicyInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    safeErrorType,
    serviceName,
    updateTenantExportPolicy: updateTenantExportPolicyInPostgres
  });

  registerWorkerSsoConfigurationWriteRoutes(app, {
    dependencies,
    inputFromRequest: ssoConfigurationInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    safeErrorType,
    serviceName,
    updateSsoConfiguration: updateSsoConfigurationInPostgres
  });

  registerWorkerSsoHardeningWriteRoutes(app, {
    dependencies,
    hardenSsoReadiness: hardenSsoReadinessInPostgres,
    inputFromRequest: hardenSsoReadinessInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    safeErrorType,
    serviceName
  });

  registerWorkerSsoClaimMappingWriteRoutes(app, {
    dependencies,
    inputFromRequest: ssoClaimMappingInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    safeErrorType,
    serviceName,
    upsertSsoClaimMapping: upsertSsoClaimMappingInPostgres
  });

  registerWorkerSsoClaimsEvaluationWriteRoutes(app, {
    dependencies,
    evaluateSsoClaims: evaluateSsoClaimsInPostgres,
    inputFromRequest: evaluateSsoClaimsInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    safeErrorType,
    serviceName
  });

  registerWorkerTenantSecurityPolicyWriteRoutes(app, {
    dependencies,
    inputFromRequest: tenantSecurityPolicyInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    safeErrorType,
    serviceName,
    updateTenantSecurityPolicy: updateTenantSecurityPolicyInPostgres
  });

  registerWorkerTenantPlanWriteRoutes(app, {
    dependencies,
    inputFromRequest: tenantPlanInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    safeErrorType,
    serviceName,
    updateTenantPlan: updateTenantPlanInPostgres
  });

  registerWorkerOrganizationUnitCreateWriteRoutes(app, {
    createOrganizationUnit: createOrganizationUnitInPostgres,
    dependencies,
    inputFromRequest: organizationUnitUpdateInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    safeErrorType,
    serviceName
  });

  registerWorkerOrganizationUnitUpdateWriteRoutes(app, {
    dependencies,
    inputFromRequest: organizationUnitUpdateInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    pathParam: workerPathParam,
    safeErrorType,
    serviceName,
    updateOrganizationUnit: updateOrganizationUnitInPostgres
  });

  registerWorkerCompliancePolicyWriteRoutes(app, {
    dependencies,
    inputFromRequest: compliancePolicyRuleInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    policyRuleIdFromParam: validatedCompliancePolicyRuleId,
    safeErrorType,
    serviceName,
    updateCompliancePolicyRule: updateCompliancePolicyRuleInPostgres
  });

  registerWorkerTenantHealthReviewWriteRoutes(app, {
    dependencies,
    emptyInputFromRequest: emptyJsonObjectInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    reviewTenantHealth: reviewTenantHealthInPostgres,
    safeErrorType,
    serviceName
  });

  registerWorkerCustomerSuccessMilestoneWriteRoutes(app, {
    dependencies,
    inputFromRequest: customerSuccessMilestoneInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    milestoneIdFromParam: validatedCustomerSuccessMilestoneId,
    now() {
      return dependencies.now?.() ?? new Date();
    },
    safeErrorType,
    serviceName,
    updateCustomerSuccessMilestone: updateCustomerSuccessMilestoneInPostgres
  });

  registerWorkerLaunchWorkOrderSlaReviewWriteRoutes(app, {
    dependencies,
    inputFromRequest: launchWorkOrderSlaReviewInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    reviewLaunchWorkOrderSla: reviewLaunchWorkOrderSlaInPostgres,
    safeErrorType,
    serviceName
  });

  registerWorkerLaunchWorkOrderSlaMonitorWriteRoutes(app, {
    dependencies,
    inputFromRequest: launchSlaMonitorInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    runLaunchSlaMonitor: runLaunchSlaMonitorInPostgres,
    safeErrorType,
    serviceName
  });

  registerWorkerLaunchWorkOrderUpdateWriteRoutes(app, {
    dependencies,
    inputFromRequest: launchWorkOrderUpdateInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    pathParam: workerPathParam,
    safeErrorType,
    serviceName,
    updateLaunchWorkOrder: updateLaunchWorkOrderInPostgres
  });

  registerWorkerIncidentReviewReadRoutes(app, {
    dependencies,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    readEnterpriseIncidentQueue: readEnterpriseIncidentQueueFromPostgres,
    readReviewTaskQueue: readReviewTaskQueueFromPostgres,
    safeErrorType,
    serviceName
  });

  registerWorkerIncidentCreateWriteRoutes(app, {
    createEnterpriseIncident: createEnterpriseIncidentInPostgres,
    dependencies,
    inputFromRequest: enterpriseIncidentCreateInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    safeErrorType,
    serviceName
  });

  registerWorkerIncidentUpdateWriteRoutes(app, {
    dependencies,
    inputFromRequest: enterpriseIncidentUpdateInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    pathParam: workerPathParam,
    safeErrorType,
    serviceName,
    updateEnterpriseIncident: updateEnterpriseIncidentInPostgres
  });

  registerWorkerAiOperationsReadRoutes(app, {
    dependencies,
    filtersFromRequest: aiOperationsEvidenceFiltersFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    readAiOperationsEvidence: readAiOperationsEvidenceFromPostgres,
    safeErrorType,
    serviceName
  });

  registerWorkerAiJobSubmissionWriteRoutes(app, {
    dependencies,
    inputFromRequest: submitAiJobInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerIdempotencyAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    safeErrorType,
    serviceName,
    submitAiGenerationJob: submitAiGenerationJobToPostgres
  });

  registerWorkerAiJobsReadRoutes(app, {
    dependencies,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    jobsLimitFromRequest: aiGenerationJobsLimitFromRequest,
    now() {
      return dependencies.now?.() ?? new Date();
    },
    pathParam: workerPathParam,
    readAiGenerationJob: readAiGenerationJobFromPostgres,
    readAiGenerationJobs: readAiGenerationJobsFromPostgres,
    safeErrorType,
    serviceName
  });

  registerWorkerClerkWebhookWriteRoutes(app, {
    dependencies,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    payloadFromRequest(request) {
      return clerkWebhookPayloadFromRequest(
        request,
        () => new WorkerAuthorizationError(400, "invalid_clerk_webhook_payload")
      );
    },
    processWebhook: processClerkWebhookInPostgres,
    requiredSignedWebhookHeader(input) {
      return requiredWorkerSignedWebhookHeader(
        input.request,
        input.headerName,
        input.pattern,
        input.requiredErrorCode,
        input.invalidErrorCode,
        (status, code) => new WorkerAuthorizationError(status, code)
      );
    },
    safeErrorType,
    serviceName,
    svixIdPattern: workerClerkWebhookSvixIdPattern,
    svixSignaturePattern: workerClerkWebhookSvixSignaturePattern,
    svixTimestampPattern: workerClerkWebhookSvixTimestampPattern,
    tenantExternalKeyFromEvent: clerkWebhookTenantExternalKey,
    verifyWebhookSignature(input) {
      return verifyWorkerClerkWebhookSignature({
        createError: (status, code) => new WorkerAuthorizationError(status, code),
        rawBody: input.rawBody,
        secret: input.secret,
        svixId: input.svixId,
        svixSignature: input.svixSignature,
        svixTimestamp: input.svixTimestamp
      });
    }
  });

  registerWorkerFalWebhookWriteRoutes(app, {
    dependencies,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    payloadFromRequest(request) {
      return falWebhookPayloadFromRequest(
        request,
        () => new WorkerAuthorizationError(400, "invalid_ai_webhook_payload")
      );
    },
    processWebhook: processFalAiWebhookInPostgres,
    requiredSignedWebhookHeader(input) {
      return requiredWorkerSignedWebhookHeader(
        input.request,
        input.headerName,
        input.pattern,
        input.requiredErrorCode,
        input.invalidErrorCode,
        (status, code) => new WorkerAuthorizationError(status, code)
      );
    },
    safeErrorType,
    serviceName,
    signatureHeaderPattern: workerSignedWebhookSignaturePattern,
    timestampHeaderPattern: workerSignedWebhookTimestampPattern,
    verifyWebhookSignature(input) {
      return verifyWorkerAiWebhookSignature({
        createError: (status, code) => new WorkerAuthorizationError(status, code),
        payload: input.payload,
        secret: input.secret,
        signature: input.signature,
        timestamp: input.timestamp
      });
    }
  });

  registerWorkerAiMediaReadRoutes(app, {
    createMediaStorageError(status, code) {
      return new WorkerAuthorizationError(status, code);
    },
    createSignedMediaAssetAccess: createWorkerSignedMediaAssetAccess,
    dependencies,
    expiresFromRequest: aiMediaAssetAccessExpiresFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    mediaAssetsLimitFromRequest: aiMediaAssetsLimitFromRequest,
    now() {
      return dependencies.now?.() ?? new Date();
    },
    pathParam: workerPathParam,
    readAiMediaAssetForAccess: readAiMediaAssetForAccessFromPostgres,
    readAiMediaAssets: readAiMediaAssetsFromPostgres,
    safeErrorType,
    serviceName
  });

  registerWorkerAiMediaWriteRoutes(app, {
    dependencies,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    lifecycleFromRequest: aiMediaAssetLifecycleInputFromRequest,
    mutateAiMediaAssetLifecycle: mutateAiMediaAssetLifecycleInPostgres,
    now() {
      return dependencies.now?.() ?? new Date();
    },
    pathParam: workerPathParam,
    safeErrorType,
    serviceName
  });

  registerWorkerAiOutboxRetryWriteRoutes(app, {
    dependencies,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    pathParam: workerPathParam,
    retryOutboxEvent: retryAiOutboxEventInPostgres,
    safeErrorType,
    serviceName
  });

  registerWorkerAiOutboxClaimWriteRoutes(app, {
    claimOutboxEvents: claimAiOutboxEventsInPostgres,
    dependencies,
    enqueueDispatchQueueMessages: enqueueAiOutboxDispatchQueueMessages,
    inputFromRequest: aiOutboxClaimInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    safeErrorType,
    serviceName
  });

  registerWorkerAiOutboxDispatchWriteRoutes(app, {
    claimOutboxEvents: claimAiOutboxEventsInPostgres,
    dependencies,
    enqueueDispatchQueueMessages: enqueueAiOutboxDispatchQueueMessages,
    inputFromRequest: aiOutboxClaimInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    safeErrorType,
    serviceName
  });

  registerWorkerAiOutboxDispatchResultWriteRoutes(app, {
    dependencies,
    inputFromRequest: aiOutboxDispatchResultInputFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    pathParam: workerPathParam,
    recordDispatchResult: recordAiOutboxDispatchResultInPostgres,
    safeErrorType,
    serviceName
  });

  registerWorkerAiOutboxReadRoutes(app, {
    dependencies,
    filtersFromRequest: aiOutboxEventsFiltersFromRequest,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    readAiOutboxEvents: readAiOutboxEventsFromPostgres,
    safeErrorType,
    serviceName
  });

  registerWorkerOperationalReadRoutes(app, {
    dependencies,
    isAuthorizationError(error) {
      return error instanceof WorkerAuthorizationError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined;
    },
    now() {
      return dependencies.now?.() ?? new Date();
    },
    readAccessibilitySummary: readAccessibilitySummaryFromPostgres,
    readContinuitySummary: readContinuitySummaryFromPostgres,
    readLegalPrivacySummary: readLegalPrivacySummaryFromPostgres,
    readProcurementReadiness: readProcurementReadinessFromPostgres,
    readServiceHealthSummary: readServiceHealthSummaryFromPostgres,
    readSupportSlaSummary: readSupportSlaSummaryFromPostgres,
    safeErrorType,
    serviceName
  });

  app.notFound((c) => {
    return c.json(
      {
        error: "route_not_found",
        success: false
      },
      404
    );
  });

  app.onError((error, c) => {
    const requestId = c.get("requestId") ?? requestIdFor(c.req.raw);

    console.error(
      JSON.stringify({
        error: "api_worker_unhandled_error",
        errorType: safeErrorType(error),
        requestId,
        service: serviceName
      })
    );

    return c.json(
      {
        error: "internal_error",
        requestId,
        success: false
      },
      500
    );
  });

  return app;
}

function createApiWorkerEntrypoint(
  dependencies: ApiWorkerDependencies = defaultApiWorkerDependencies
) {
  const app = createApiWorkerApp(dependencies);

  return {
    fetch(request: Request, env: ApiWorkerBindings, context: WorkerContext) {
      return app.fetch(request, env, context as never);
    },
    queue(
      batch: QueueBatchLike<AiOutboxDispatchQueueMessage>,
      env: ApiWorkerBindings,
      context?: WorkerContext
    ) {
      void context;
      return handleAiOutboxDispatchQueueBatch({
        batch,
        dependencies,
        env
      });
    }
  };
}

const workerEntrypoint = createApiWorkerEntrypoint();

export { createApiWorkerApp, createApiWorkerEntrypoint };
export type { AiOutboxDispatchQueueMessage, ApiWorkerBindings, PostgresClientLike };
export default workerEntrypoint;
