import { Hono } from "hono";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";
import type { Context } from "hono";
import { Client } from "pg";
import type { QueryResultRow } from "pg";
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
  readEnterpriseSnapshotCoreAuthorityFromPostgres
} from "./api-worker/snapshotReadModel";
import { buildEnterpriseSessionRiskAssessment } from "../src/features/enterprise/enterpriseSessionSecurityPolicy";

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
  ENABLE_WORKER_ACCESSIBILITY_READ_MODEL?: string;
  ENABLE_WORKER_ANALYTICS_READ_MODEL?: string;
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
  ENABLE_WORKER_CONTINUITY_READ_MODEL?: string;
  ENABLE_WORKER_GENERATED_RESOURCES_READ_MODEL?: string;
  ENABLE_WORKER_INCIDENT_QUEUE_READ_MODEL?: string;
  ENABLE_WORKER_IMPLEMENTATION_READINESS_READ_MODEL?: string;
  ENABLE_WORKER_DISTRICT_LAUNCH_CONSOLE_READ_MODEL?: string;
  ENABLE_WORKER_LAUNCH_EVIDENCE_READ_MODEL?: string;
  ENABLE_WORKER_LAUNCH_WORK_ORDER_QUEUE_READ_MODEL?: string;
  ENABLE_WORKER_LEGAL_PRIVACY_READ_MODEL?: string;
  ENABLE_WORKER_LMS_SYNC_QUEUE_READ_MODEL?: string;
  ENABLE_WORKER_PROGRESS_ANALYTICS_READ_MODEL?: string;
  ENABLE_WORKER_PROCUREMENT_READINESS_READ_MODEL?: string;
  ENABLE_WORKER_RISK_REGISTER_READ_MODEL?: string;
  ENABLE_WORKER_REVIEW_TASK_QUEUE_READ_MODEL?: string;
  ENABLE_WORKER_RENEWAL_EVIDENCE_READ_MODEL?: string;
  ENABLE_WORKER_ROSTER_IMPORT_ISSUE_STATUS_WRITE_MODEL?: string;
  ENABLE_WORKER_ADMIN_NOTIFICATION_STATUS_WRITE_MODEL?: string;
  ENABLE_WORKER_APPROVAL_SUBMISSION_WRITE_MODEL?: string;
  ENABLE_WORKER_APPROVAL_STATUS_WRITE_MODEL?: string;
  ENABLE_WORKER_SESSION_POLICY_EXCEPTION_APPROVAL_WRITE_MODEL?: string;
  ENABLE_WORKER_SESSION_POLICY_EXCEPTION_STATUS_WRITE_MODEL?: string;
  ENABLE_WORKER_SESSION_REVOKE_WRITE_MODEL?: string;
  ENABLE_WORKER_SNAPSHOT_READ_MODEL?: string;
  ENABLE_WORKER_SERVICE_HEALTH_READ_MODEL?: string;
  ENABLE_WORKER_IDP_DIRECTORY_READINESS_READ_MODEL?: string;
  ENABLE_WORKER_SSO_READINESS_READ_MODEL?: string;
  ENABLE_WORKER_STUDENT_ASSIGNMENTS_READ_MODEL?: string;
  ENABLE_WORKER_SUPPORT_SLA_READ_MODEL?: string;
  ENABLE_WORKER_TEMPLATE_LINEAGE_READ_MODEL?: string;
  ENABLE_WORKER_TRUST_EVIDENCE_READ_MODEL?: string;
  ENABLE_WORKER_USAGE_REPORT_READ_MODEL?: string;
  ENTERPRISE_METRICS_ACCESS_TOKEN?: string;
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
  REQUIRE_HYPERDRIVE?: string;
  WORKER_AI_OUTBOX_DISPATCH_QUEUE_RETRY_DELAY_SECONDS?: string;
};

type ApiWorkerVariables = {
  config: ApiWorkerConfig;
  requestId: string;
  startedAt: number;
};

type ApiWorkerHonoContext = Context<{
  Bindings: ApiWorkerBindings;
  Variables: ApiWorkerVariables;
}>;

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
  accessibilityReadModelEnabled: boolean;
  analyticsReadModelEnabled: boolean;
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
  continuityReadModelEnabled: boolean;
  generatedResourcesReadModelEnabled: boolean;
  incidentQueueReadModelEnabled: boolean;
  implementationReadinessReadModelEnabled: boolean;
  districtLaunchConsoleReadModelEnabled: boolean;
  launchEvidenceReadModelEnabled: boolean;
  launchWorkOrderQueueReadModelEnabled: boolean;
  legalPrivacyReadModelEnabled: boolean;
  lmsSyncQueueReadModelEnabled: boolean;
  progressAnalyticsReadModelEnabled: boolean;
  procurementReadinessReadModelEnabled: boolean;
  riskRegisterReadModelEnabled: boolean;
  reviewTaskQueueReadModelEnabled: boolean;
  renewalEvidenceReadModelEnabled: boolean;
  rosterImportIssueStatusWriteModelEnabled: boolean;
  adminNotificationStatusWriteModelEnabled: boolean;
  approvalSubmissionWriteModelEnabled: boolean;
  approvalStatusWriteModelEnabled: boolean;
  requireHyperdrive: boolean;
  securityPolicyId: string;
  sessionPolicyExceptionApprovalWriteModelEnabled: boolean;
  sessionPolicyExceptionStatusWriteModelEnabled: boolean;
  sessionRevokeWriteModelEnabled: boolean;
  snapshotReadModelEnabled: boolean;
  serviceHealthReadModelEnabled: boolean;
  sessionTokenAudience: string;
  idpDirectoryReadinessReadModelEnabled: boolean;
  ssoReadinessReadModelEnabled: boolean;
  studentAssignmentsReadModelEnabled: boolean;
  supportSlaReadModelEnabled: boolean;
  templateLineageReadModelEnabled: boolean;
  tenantDataHyperdriveCacheDisabled: boolean;
  trustEvidenceReadModelEnabled: boolean;
  usageReportReadModelEnabled: boolean;
};

type WorkerContext = {
  waitUntil(promise: Promise<unknown>): void;
};

type ApiWorkerDependencies = {
  createPostgresClient(connectionString: string): PostgresClientLike;
  now?(): Date;
};

type PostgresQueryResult = {
  rows: QueryResultRow[];
};

type PostgresClientLike = {
  connect(): Promise<unknown>;
  end(): Promise<void>;
  query(text: string, values?: readonly unknown[]): Promise<PostgresQueryResult>;
};

type ServiceHealthStatus = "operational" | "degraded" | "down" | "maintenance";
type ContinuityStatus = "ready" | "needs_attention" | "blocked";
type BackupRunStatus = "completed" | "failed" | "running";
type BackupScope = "tenant_state" | "audit_log" | "resources" | "student_records" | "reports";
type RestoreDrillStatus = "passed" | "failed" | "scheduled" | "needs_review";
type SupportCaseCategory =
  | "technical"
  | "billing"
  | "training"
  | "content_quality"
  | "security"
  | "privacy"
  | "lms";
type SupportCasePriority = "p1" | "p2" | "p3" | "p4";
type SupportCaseStatus = "open" | "in_progress" | "waiting_on_customer" | "resolved" | "closed";
type SupportChannel = "admin_portal" | "email" | "chat" | "phone";
type SupportSlaStatus = "on_track" | "due_soon" | "breached" | "resolved";
type SupportSlaReadinessStatus = "ready" | "needs_attention" | "blocked";
type AccessibilityArtifactCategory =
  | "wcag_ui"
  | "keyboard_navigation"
  | "screen_reader"
  | "pdf_accessibility"
  | "language_access"
  | "print_accessibility";
type AccessibilityArtifactStatus = "ready" | "needs_review" | "blocked";
type AccessibilityReadinessStatus = "ready" | "needs_attention" | "blocked";
type LegalDocumentCategory =
  | "dpa"
  | "privacy_notice"
  | "subprocessor_list"
  | "data_processing_terms"
  | "security_addendum";
type LegalDocumentStatus = "accepted" | "pending" | "needs_review" | "expired";
type LegalPrivacyStatus = "ready" | "needs_attention" | "blocked";
type LmsSyncRunStatus = "queued" | "synced" | "failed" | "retrying";
type WorkerRosterImportIssueRowType = "teacher" | "classroom" | "student";
type WorkerRosterImportIssueLevel = "warning" | "error";
type WorkerRosterImportIssueStatus = "open" | "resolved" | "ignored";
type EnterpriseRole =
  | "owner"
  | "school_admin"
  | "curriculum_lead"
  | "teacher"
  | "student"
  | "reviewer";
type EnterpriseSessionStatus = "active" | "revoked" | "expired";
type EnterpriseDeviceTrustLevel = "managed" | "trusted" | "untrusted";
type ApprovalStatus = "pending" | "approved" | "changes_requested" | "rejected";
type SessionPolicyExceptionApprovalStatus = "pending" | "approved" | "rejected";
type SessionPolicyExceptionRiskLevel = "medium" | "high" | "critical";
type TemplateVisibility = "private" | "school" | "district";
type TemplateLifecycleStatus = "published" | "needs_review" | "archived";
type TemplateGovernanceStatus = "school_safe" | "needs_review" | "blocked";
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
type OrganizationUnitType = "district" | "school";
type OrganizationUnitStatus = "active" | "pending" | "archived";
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
type AiSafetyEvaluationStatus = "cleared" | "needs_review" | "blocked";
type AiSafetyRiskLevel = "low" | "medium" | "high";
type AiSafetyFlagSeverity = "info" | "warning" | "critical";
type AiSafetyModelProvider = "demo" | "openai" | "fal" | "google" | "fallback";
type EnterpriseAiProviderKey = "openai" | "fal" | "google";
type EnterpriseAiJobStatus = "queued" | "running" | "succeeded" | "failed" | "cancelled";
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
type EnterpriseMediaAssetStorageProvider = "r2" | "s3" | "local";
type EnterpriseMediaAssetStatus = "available" | "quarantined" | "deleted";
type EnterpriseAiModelConfigStatus = "sandbox" | "approved" | "disabled";
type EnterpriseAiProviderCredentialStatus = "active" | "disabled" | "rotating";
type EnterpriseAiProviderCredentialType = "env" | "encrypted_secret" | "external_vault";
type EnterpriseAiProviderCredentialResponse = {
  allowedModalities: EnterpriseAiJobModality[];
  createdAt: string;
  credentialType: EnterpriseAiProviderCredentialType;
  disabledAt?: string;
  displayName: string;
  externalKey?: string;
  id: string;
  lastUsedAt?: string;
  metadata: Record<string, unknown>;
  providerKey: EnterpriseAiProviderKey;
  rotatedAt?: string;
  rotatedFromCredentialId?: string;
  rotationDueAt?: string;
  rotationReason?: string;
  secretRef: string;
  status: EnterpriseAiProviderCredentialStatus;
  tenantId: string;
  updatedAt: string;
};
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
type PolicyDecision = {
  action: "resource.generate";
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
type AiOperationsEvidenceCategory =
  | "ai_evaluation_regression"
  | "ai_provider_failover"
  | "ai_provider_observability";
type AiOperationsEvidenceRecordType =
  | "ai_evaluation_regression_evidence"
  | "ai_provider_failover_evidence"
  | "ai_provider_observability_evidence";
type AiOperationsEvidenceStatus = "failed" | "passed";
type AiOperationsEvidenceSeverity = "critical" | "info";
type AiOperationsEvidenceExportProfile = "incident_review" | "procurement";
type EnterpriseAiProviderSlaStatus =
  | "on_track"
  | "degraded"
  | "breached"
  | "insufficient_data";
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
type EnterpriseTenantSsoStatus = "not_configured" | "configured" | "connected";
type WorkerTenantStatus = "implementation" | "active" | "suspended";
type WorkerTenantPlan = "pilot" | "school" | "district" | "enterprise";
type WorkerBillingStatus = "trialing" | "active" | "past_due" | "paused";
type WorkerPlanLimitMetric =
  | "teacher_seats"
  | "students"
  | "organization_teacher_seats"
  | "organization_students";
type WorkerPlanLimitEventStatus = "warning" | "blocked" | "resolved";
type DataSubjectRequestStatus = "open" | "in_review" | "fulfilled" | "rejected";
type PolicyAction =
  | "resource.generate"
  | "resource.share"
  | "assignment.create"
  | "assignment.deliver"
  | "template.publish"
  | "student.access"
  | "source.import";
type PolicyViolationStatus = "open" | "acknowledged" | "resolved";
type PolicySeverity = "info" | "warning" | "critical";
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

type AuditIntegrityReport = {
  checkedAt: string;
  firstInvalidEntryId?: string;
  firstInvalidReason?: string;
  latestHash?: string;
  sealedEntries: number;
  totalEntries: number;
  valid: boolean;
};

type AuditLogRow = QueryResultRow & {
  action: string | null;
  actor_name: string | null;
  actor_roles: unknown;
  actor_external_key: string | null;
  created_at: Date | string | null;
  entity_id: string | null;
  entity_type: string | null;
  external_key: string | null;
  hash: string | null;
  ip_address: string | null;
  metadata: unknown;
  previous_hash: string | null;
  request_id: string | null;
  tenant_external_key: string | null;
  user_agent: string | null;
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

type GeneratedResource = {
  answerKey?: Record<string, unknown>[];
  createdAt: string;
  governance?: Record<string, unknown>;
  gradeLevel: string;
  id: string;
  input: Record<string, unknown>;
  questions?: Record<string, unknown>[];
  resourceType: string;
  sections: Record<string, unknown>[];
  studentInstructions?: string;
  subject: string;
  subtitle?: string;
  teacherNote?: string;
  title: string;
  vocabulary?: Record<string, unknown>[];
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
  subject: string;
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

type EnterpriseAiBudgetSummary = {
  budgetAvailableCents?: number;
  budgetLimitCents?: number;
  budgetReservedCents: number;
  budgetUsedCents: number;
  periodEnd: string;
  periodStart: string;
};

type EnterpriseAiModelConfig = {
  capabilities: Record<string, unknown>;
  costPolicy: Record<string, unknown>;
  createdAt: string;
  displayName: string;
  id: string;
  modality: EnterpriseAiJobModality;
  modelId: string;
  providerKey: EnterpriseAiProviderKey;
  safetyPolicy: Record<string, unknown>;
  status: EnterpriseAiModelConfigStatus;
  tenantId?: string;
  updatedAt: string;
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
type EnterpriseAiModelPolicyRollbackResult = {
  modelConfig: EnterpriseAiModelConfig;
  rollback: {
    modelConfigId: string;
    previousStatus: EnterpriseAiModelConfigStatus;
    rollbackAt: string;
    rollbackReason: string;
    rollbackTicket?: string;
    rolledBackByExternalKey: string;
    targetStatus: EnterpriseAiModelConfigStatus;
  };
};

type EnterpriseAiJob = {
  completedAt?: string;
  costCents?: number;
  createdAt: string;
  errorMessage?: string;
  externalGatewayRequestId?: string;
  externalRequestId?: string;
  id: string;
  input: Record<string, unknown>;
  latencyMs?: number;
  metadata: Record<string, unknown>;
  modality: EnterpriseAiJobModality;
  modelId: string;
  output?: unknown;
  promptHash?: string;
  providerKey: EnterpriseAiProviderKey;
  requestedByUserId?: string;
  status: EnterpriseAiJobStatus;
  tenantId: string;
  updatedAt: string;
};

type SubmitEnterpriseAiJobInput = {
  input: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  modality: EnterpriseAiJobModality;
  modelId: string;
  priority?: "low" | "normal";
  providerKey?: EnterpriseAiProviderKey;
  startTimeoutSeconds?: number;
  webhookUrl?: string;
};

type SubmitEnterpriseAiJobResult = {
  job: EnterpriseAiJob;
  submitted: boolean;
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

type WorkerIdempotencyClaim =
  | {
      recordId: string;
      status: "started";
    }
  | {
      responseBody: Record<string, unknown>;
      responseStatus: number;
      status: "replayed";
    };

type EnterpriseMediaAsset = {
  byteSize?: number;
  checksum?: string;
  contentType: string;
  createdAt: string;
  createdByUserId?: string;
  deletedAt?: string;
  generationJobId?: string;
  id: string;
  metadata: Record<string, unknown>;
  status: EnterpriseMediaAssetStatus;
  storageKey: string;
  storageProvider: EnterpriseMediaAssetStorageProvider;
  tenantId: string;
};

type EnterpriseMediaAssetAccess = {
  expiresAt: string;
  method: "GET";
  storageKey: string;
  storageProvider: EnterpriseMediaAssetStorageProvider;
  url: string;
};

type EnterpriseMediaAssetLifecycleInput = {
  reason?: string;
};

type EnterpriseMediaAssetLifecycleAction = "delete" | "quarantine";

type EnterpriseWebhookEventStatus = "received" | "processed" | "failed" | "ignored";

type EnterpriseWebhookEvent = {
  errorMessage?: string;
  eventType: string;
  externalEventId?: string;
  headers: Record<string, unknown>;
  id: string;
  payload: Record<string, unknown>;
  processedAt?: string;
  providerKey: EnterpriseAiProviderKey;
  receivedAt: string;
  status: EnterpriseWebhookEventStatus;
  tenantId?: string;
};

type EnterpriseOutboxEvent = {
  aggregateId?: string;
  aggregateType: string;
  attempts: number;
  availableAt: string;
  createdAt: string;
  eventType: string;
  id: string;
  lastAttemptedAt?: string;
  lastError?: string;
  payload: Record<string, unknown>;
  processedAt?: string;
  status: EnterpriseOutboxEventStatus;
  tenantId: string;
};

type ProcessEnterpriseAiWebhookResult = {
  job?: EnterpriseAiJob;
  mediaAssets: EnterpriseMediaAsset[];
  outboxEvents: EnterpriseOutboxEvent[];
  webhookEvent: EnterpriseWebhookEvent;
};

type EnterpriseAiProviderSlaMetric = {
  averageCostCents: number;
  averageLatencyMs: number;
  completedJobs: number;
  failedJobs: number;
  failureRate: number;
  failureRateThreshold: number;
  jobCount: number;
  latencySlaMs: number;
  minimumSampleSize: number;
  modality: EnterpriseAiJobModality;
  modelId: string;
  p95LatencyMs: number;
  providerKey: EnterpriseAiProviderKey;
  status: EnterpriseAiProviderSlaStatus;
  succeededJobs: number;
  totalCostCents: number;
  windowHours: number;
};

type EnterpriseAiCostAnomaly = {
  actualCostCents: number;
  detectedAt: string;
  expectedCostCents: number;
  jobId: string;
  modality: EnterpriseAiJobModality;
  modelId: string;
  providerKey: EnterpriseAiProviderKey;
  ratio: number;
  recommendedAction: string;
  severity: "warning" | "critical";
};

type EnterpriseAiProviderObservabilityReport = {
  costAnomalies: EnterpriseAiCostAnomaly[];
  generatedAt: string;
  periodEnd: string;
  periodStart: string;
  recommendations: string[];
  slaMetrics: EnterpriseAiProviderSlaMetric[];
  windowHours: number;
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
  status: "positive" | "watch" | "risk";
};

type WorkerTenantHealthScore = {
  daysToRenewal: number;
  generatedAt: string;
  recommendedActions: string[];
  renewalAt: string;
  score: number;
  signals: WorkerTenantHealthSignal[];
  status: "healthy" | "watch" | "at_risk" | "critical";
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

type ProviderObservabilityPolicy = {
  costAnomalyMultiplier: number;
  failureRateThreshold: number;
  latencySlaMs: number;
  minimumSampleSize: number;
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

type ServiceHealthRow = QueryResultRow & {
  external_key: string;
  payload: unknown;
  status: string | null;
  title: string | null;
  updated_at: Date | string | null;
};

type ServiceHealthCheck = {
  action?: string;
  category: string;
  checkedAt: string;
  evidence: string[];
  id: string;
  latencyMs: number;
  name: string;
  ownerRole: string;
  status: ServiceHealthStatus;
  tenantId: string;
  uptimePercent: number;
};

type ContinuityBackupRun = {
  checksum?: string;
  completedAt?: string;
  encrypted: boolean;
  evidence: string[];
  failureReason?: string;
  id: string;
  recordCount: number;
  retentionUntil: string;
  rpoMinutes: number;
  scope: BackupScope;
  startedAt: string;
  status: BackupRunStatus;
  storageRegion: string;
  tenantId: string;
};

type RestoreDrill = {
  action?: string;
  backupRunId: string;
  evidence: string[];
  id: string;
  nextDueAt?: string;
  recoveredRecords: number;
  restoreDrillCadenceDays?: number;
  rtoMinutes?: number;
  scheduledAt?: string;
  status: RestoreDrillStatus;
  tenantId: string;
  testedAt?: string;
  testedByName?: string;
  validationSummary: string;
};

type ContinuityRow = QueryResultRow & {
  external_key: string;
  payload: unknown;
  record_type: string | null;
  status: string | null;
  title: string | null;
  updated_at: Date | string | null;
};

type SupportCaseRow = QueryResultRow & {
  external_key: string;
  payload: unknown;
  status: string | null;
  title: string | null;
  updated_at: Date | string | null;
};

type SupportCase = {
  action?: string;
  category: SupportCaseCategory;
  channel: SupportChannel;
  createdAt: string;
  description: string;
  escalationLevel: number;
  evidence: string[];
  firstRespondedAt?: string;
  firstResponseDueAt: string;
  id: string;
  ownerName?: string;
  ownerRole: string;
  priority: SupportCasePriority;
  requesterName: string;
  requesterRole: string;
  resolvedAt?: string;
  resolutionDueAt: string;
  slaStatus?: SupportSlaStatus;
  status: SupportCaseStatus;
  tenantId: string;
  title: string;
};

type AccessibilityArtifactRow = QueryResultRow & {
  external_key: string;
  payload: unknown;
  status: string | null;
  title: string | null;
  updated_at: Date | string | null;
};

type AccessibilityArtifact = {
  action?: string;
  category: AccessibilityArtifactCategory;
  dueAt?: string;
  evidence: string[];
  id: string;
  ownerRole: string;
  reviewedAt?: string;
  standard: string;
  status: AccessibilityArtifactStatus;
  tenantId: string;
  title: string;
};

type LegalDocumentRow = QueryResultRow & {
  external_key: string;
  payload: unknown;
  status: string | null;
  title: string | null;
  updated_at: Date | string | null;
};

type LegalDocument = {
  acceptedAt?: string;
  action?: string;
  category: LegalDocumentCategory;
  effectiveAt?: string;
  evidence: string[];
  expiresAt?: string;
  id: string;
  ownerRole: string;
  reviewedAt?: string;
  status: LegalDocumentStatus;
  tenantId: string;
  title: string;
  version: string;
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

type AiModelConfigRow = QueryResultRow & {
  capabilities: unknown;
  cost_policy: unknown;
  created_at: Date | string | null;
  display_name: unknown;
  id: unknown;
  modality: unknown;
  model_id: unknown;
  provider_key: unknown;
  safety_policy: unknown;
  status: unknown;
  tenant_external_key: unknown;
  updated_at: Date | string | null;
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

type AiJobRow = QueryResultRow & {
  completed_at: Date | string | null;
  cost_cents: unknown;
  created_at: Date | string | null;
  error_message: string | null;
  external_gateway_request_id: string | null;
  external_request_id: string | null;
  id: string | null;
  input: unknown;
  latency_ms: unknown;
  metadata: unknown;
  model_id: string | null;
  output: unknown;
  prompt_hash: string | null;
  provider_key: string | null;
  requested_by_external_key: string | null;
  status: string | null;
  tenant_external_key: string | null;
  updated_at: Date | string | null;
};

type MediaAssetRow = QueryResultRow & {
  byte_size: unknown;
  checksum: unknown;
  content_type: unknown;
  created_at: Date | string | null;
  created_by_external_key: string | null;
  deleted_at: Date | string | null;
  generation_job_id: string | null;
  id: string | null;
  metadata: unknown;
  status: unknown;
  storage_key: unknown;
  storage_provider: unknown;
  tenant_external_key: string | null;
};

type AiOutboxEventRow = QueryResultRow & {
  aggregate_id: unknown;
  aggregate_type: unknown;
  attempts: unknown;
  available_at: Date | string | null;
  created_at: Date | string | null;
  event_type: unknown;
  id: unknown;
  last_attempted_at: Date | string | null;
  last_error: unknown;
  payload: unknown;
  processed_at: Date | string | null;
  status: unknown;
  tenant_external_key: unknown;
};

type WebhookEventRow = QueryResultRow & {
  error_message: string | null;
  event_type: string | null;
  external_event_id: string | null;
  headers: unknown;
  id: string | null;
  payload: unknown;
  processed_at: Date | string | null;
  provider_key: string | null;
  received_at: Date | string | null;
  status: string | null;
  tenant_external_key: string | null;
};

type WorkerFalWebhookRegistration = {
  event: EnterpriseWebhookEvent;
  replayed: boolean;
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

type LaunchOperationsPolicy = {
  dueSoonHours: number;
  escalateOverdueHours: number;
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

type RosterImportIssueOperationalRow = OperationalRecordDigestRow & {
  status: string | null;
  title: string | null;
  updated_at: Date | string | null;
};

type AdminNotificationOperationalRow = OperationalRecordDigestRow & {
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

type AiOperationsEvidenceRow = OperationalRecordDigestRow & {
  record_type: string;
};

type AiOperationsEvidenceRecord = {
  category: AiOperationsEvidenceCategory;
  checks: {
    failed: string[];
    passed: number;
    total: number;
  };
  completedAt: string;
  evidence: string[];
  generatedAt: string;
  id: string;
  incidentUse: string;
  recommendations: string[];
  releaseGate: string;
  severity: AiOperationsEvidenceSeverity;
  sourceAction: "ai_operations_evidence_archive";
  sourceEntityId: string;
  sourceEntityType: "enterprise_readiness_report";
  sourceReport: {
    path: string;
    sha256: string;
  };
  status: AiOperationsEvidenceStatus;
  tenantId: string;
  title: string;
};

type AiOperationsEvidenceFilter = {
  category?: AiOperationsEvidenceCategory;
  exportProfile?: AiOperationsEvidenceExportProfile;
  limit?: number;
  releaseGate?: string;
  status?: AiOperationsEvidenceStatus;
};

type AiOperationsEvidenceExportBundle = {
  checklist: string[];
  filters: AiOperationsEvidenceFilter;
  generatedAt: string;
  includedRecordIds: string[];
  profile: AiOperationsEvidenceExportProfile;
  summary: {
    byCategory: Record<AiOperationsEvidenceCategory, number>;
    critical: number;
    failed: number;
    passed: number;
    total: number;
  };
};

type WorkerSessionTokenPayload = {
  audience: string;
  createdAt?: string;
  expiresAt: string;
  sessionId: string;
  tenantId?: string;
  tokenId: string;
  userId: string;
  version: 1;
};

type WorkerSessionAuthorityRow = QueryResultRow & {
  expires_at: Date | string | null;
  external_key: string | null;
  revoked_at: Date | string | null;
  roles: unknown;
  status: string | null;
  token_hash: string | null;
  user_organization_unit_external_key: string | null;
  user_organization_unit_name: string | null;
  user_external_key: string | null;
  user_id: string | null;
  user_name: string | null;
  user_status: string | null;
};

type WorkerSessionAuthority = {
  expiresAt: string;
  externalKey: string;
  organizationUnitId?: string;
  organizationUnitName?: string;
  roles: string[];
  userExternalKey: string;
  userName: string;
  userUuid: string;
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

type SessionPolicyExceptionApproval = {
  createdAt: string;
  deviceName: string;
  exceptionExpiresAt?: string;
  exceptionTtlHours: number;
  id: string;
  ipAddress: string;
  mobileRecoveryRequired: boolean;
  privilegedSession: boolean;
  reasonCodes: string[];
  recommendedAction: string;
  requestedById: string;
  requestedByName: string;
  reviewDueAt: string;
  reviewedAt?: string;
  reviewedById?: string;
  reviewedByName?: string;
  reviewerNote?: string;
  riskLevel: SessionPolicyExceptionRiskLevel;
  riskScore: number;
  sessionId: string;
  status: SessionPolicyExceptionApprovalStatus;
  tenantId: string;
  userId: string;
  userName: string;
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

type WorkerApprovalSubmissionInput = {
  organizationUnitId?: string;
  requestType: Exclude<ApprovalRequestType, "session_policy_exception">;
  resource: GeneratedResource;
  resourceType: string;
  reviewerNote?: string;
  riskFlags: string[];
  subject: string;
  templateId?: string;
  templateTitle?: string;
  templateVersion?: number;
  templateVersionId?: string;
  title: string;
};

type WorkerApprovalPolicyDecision = {
  action: "resource.share";
  actorId: string;
  actorName: string;
  allowed: boolean;
  createdAt: string;
  effect: PolicyRuleEffect;
  entityId: string;
  entityType: "resource";
  id: string;
  reasons: string[];
  requestId: string;
  requiresApproval: boolean;
  ruleIds: string[];
  tenantId: string;
};

type WorkerRosterImportIssue = {
  field?: string;
  level: WorkerRosterImportIssueLevel;
  message: string;
  rowIndex: number;
  rowType: WorkerRosterImportIssueRowType;
};

type WorkerRosterImportIssueQueueItem = {
  createdAt: string;
  id: string;
  importRunId: string;
  issue: WorkerRosterImportIssue;
  resolutionNote?: string;
  resolvedAt?: string;
  resolvedByName?: string;
  status: WorkerRosterImportIssueStatus;
  tenantId: string;
  updatedAt?: string;
};

type WorkerRosterImportIssueStatusInput = {
  resolutionNote?: string;
  status: Exclude<WorkerRosterImportIssueStatus, "open">;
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

type ApprovalStatusInput = {
  status: ApprovalStatus;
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
const defaultSessionTokenAudience = "digentra-classroom-api";
const operationalRecordPayloadIntegrityVersion = "canonical-json-sha256-v1";
const aiJobSubmissionOperationKey = "enterprise.ai.jobs.submit";
const aiJobSubmissionRoutePath = "/api/enterprise/ai/jobs";
const aiOutboxClaimRoutePath = "/api/enterprise/ai/outbox-events/claim";
const aiOutboxDispatchResultRoutePath = "/api/enterprise/ai/outbox-events/:id/dispatch-result";
const enterpriseSessionTokenCookieName = "__Host-digentra-enterprise-session-token";
const enterpriseSessionTokenAudiencePattern = /^[A-Za-z0-9][A-Za-z0-9_.:-]{2,120}$/;
const enterpriseSessionTokenIdPattern = /^[A-Za-z0-9_-]{32,128}$/;
const enterpriseSessionProofMaxLength = 1024;
const enterpriseSessionProofPattern = /^dst1\.[A-Za-z0-9_-]{16,768}\.[A-Za-z0-9_-]{32,128}$/;
const tenantExternalKeyPattern = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,159}$/;
const serviceHealthStatuses = new Set<ServiceHealthStatus>([
  "operational",
  "degraded",
  "down",
  "maintenance"
]);
const backupRunStatuses = new Set<BackupRunStatus>(["completed", "failed", "running"]);
const backupScopes = new Set<BackupScope>([
  "tenant_state",
  "audit_log",
  "resources",
  "student_records",
  "reports"
]);
const restoreDrillStatuses = new Set<RestoreDrillStatus>([
  "passed",
  "failed",
  "scheduled",
  "needs_review"
]);
const supportCaseCategories = new Set<SupportCaseCategory>([
  "technical",
  "billing",
  "training",
  "content_quality",
  "security",
  "privacy",
  "lms"
]);
const supportCasePriorities = new Set<SupportCasePriority>(["p1", "p2", "p3", "p4"]);
const supportCaseStatuses = new Set<SupportCaseStatus>([
  "open",
  "in_progress",
  "waiting_on_customer",
  "resolved",
  "closed"
]);
const supportChannels = new Set<SupportChannel>(["admin_portal", "email", "chat", "phone"]);
const supportSlaStatuses = new Set<SupportSlaStatus>([
  "on_track",
  "due_soon",
  "breached",
  "resolved"
]);
const accessibilityArtifactCategories = new Set<AccessibilityArtifactCategory>([
  "wcag_ui",
  "keyboard_navigation",
  "screen_reader",
  "pdf_accessibility",
  "language_access",
  "print_accessibility"
]);
const requiredAccessibilityArtifactCategories = [
  "wcag_ui",
  "keyboard_navigation",
  "screen_reader",
  "pdf_accessibility",
  "print_accessibility"
] as const satisfies readonly AccessibilityArtifactCategory[];
const accessibilityArtifactStatuses = new Set<AccessibilityArtifactStatus>([
  "ready",
  "needs_review",
  "blocked"
]);
const legalDocumentCategories = new Set<LegalDocumentCategory>([
  "dpa",
  "privacy_notice",
  "subprocessor_list",
  "data_processing_terms",
  "security_addendum"
]);
const requiredLegalDocumentCategories = [
  "dpa",
  "privacy_notice",
  "subprocessor_list",
  "data_processing_terms",
  "security_addendum"
] as const satisfies readonly LegalDocumentCategory[];
const legalDocumentStatuses = new Set<LegalDocumentStatus>([
  "accepted",
  "pending",
  "needs_review",
  "expired"
]);
const lmsSyncRunStatuses = new Set<LmsSyncRunStatus>([
  "queued",
  "synced",
  "failed",
  "retrying"
]);
const rosterImportIssueRowTypes = new Set<WorkerRosterImportIssueRowType>([
  "teacher",
  "classroom",
  "student"
]);
const rosterImportIssueLevels = new Set<WorkerRosterImportIssueLevel>([
  "warning",
  "error"
]);
const rosterImportIssueStatuses = new Set<WorkerRosterImportIssueStatus>([
  "open",
  "resolved",
  "ignored"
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
const approvalSubmissionRequestTypes = new Set<WorkerApprovalSubmissionInput["requestType"]>([
  "resource",
  "template_version"
]);
const approvalSubmissionResourceTypes = new Set([
  "worksheet",
  "quiz",
  "flashcards",
  "vocabulary",
  "exit_ticket",
  "infographic"
]);
const approvalSubmissionSubjects = new Set([
  "science",
  "social_studies",
  "history",
  "geography",
  "english_language_arts",
  "esl",
  "general"
]);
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
const sessionPolicyExceptionApprovalStatuses = new Set<SessionPolicyExceptionApprovalStatus>([
  "pending",
  "approved",
  "rejected"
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
const organizationUnitTypes = new Set<OrganizationUnitType>(["district", "school"]);
const organizationUnitStatuses = new Set<OrganizationUnitStatus>([
  "active",
  "pending",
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
const enterpriseAiJobStatuses = new Set<EnterpriseAiJobStatus>([
  "queued",
  "running",
  "succeeded",
  "failed",
  "cancelled"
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
const enterpriseAiModelConfigStatuses = new Set<EnterpriseAiModelConfigStatus>([
  "sandbox",
  "approved",
  "disabled"
]);
const enterpriseAiProviderSlaStatuses = new Set<EnterpriseAiProviderSlaStatus>([
  "on_track",
  "degraded",
  "breached",
  "insufficient_data"
]);
const enterpriseTenantSsoStatuses = new Set<EnterpriseTenantSsoStatus>([
  "not_configured",
  "configured",
  "connected"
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
const policyViolationStatuses = new Set<PolicyViolationStatus>([
  "open",
  "acknowledged",
  "resolved"
]);
const policySeverities = new Set<PolicySeverity>(["info", "warning", "critical"]);
const reportExportStatuses = new Set<ReportExportStatus>(["queued", "completed", "failed"]);
const retentionRunStatuses = new Set<RetentionRunStatus>([
  "scheduled",
  "running",
  "completed",
  "failed"
]);
const aiOperationsEvidenceCategories = [
  "ai_evaluation_regression",
  "ai_provider_failover",
  "ai_provider_observability"
] as const satisfies readonly AiOperationsEvidenceCategory[];
const aiOperationsEvidenceCategorySet = new Set<AiOperationsEvidenceCategory>(
  aiOperationsEvidenceCategories
);
const aiOperationsEvidenceRecordTypes = [
  "ai_evaluation_regression_evidence",
  "ai_provider_failover_evidence",
  "ai_provider_observability_evidence"
] as const satisfies readonly AiOperationsEvidenceRecordType[];
const aiOperationsEvidenceRecordTypeByCategory = {
  ai_evaluation_regression: "ai_evaluation_regression_evidence",
  ai_provider_failover: "ai_provider_failover_evidence",
  ai_provider_observability: "ai_provider_observability_evidence"
} as const satisfies Record<AiOperationsEvidenceCategory, AiOperationsEvidenceRecordType>;
const aiOperationsEvidenceCategoryByRecordType = {
  ai_evaluation_regression_evidence: "ai_evaluation_regression",
  ai_provider_failover_evidence: "ai_provider_failover",
  ai_provider_observability_evidence: "ai_provider_observability"
} as const satisfies Record<AiOperationsEvidenceRecordType, AiOperationsEvidenceCategory>;
const aiOperationsEvidenceStatuses = new Set<AiOperationsEvidenceStatus>([
  "failed",
  "passed"
]);
const aiOperationsEvidenceSeverities = new Set<AiOperationsEvidenceSeverity>([
  "critical",
  "info"
]);
const aiOperationsEvidenceExportProfiles = new Set<AiOperationsEvidenceExportProfile>([
  "incident_review",
  "procurement"
]);
const continuityRecordTypes = ["continuity_backup", "restore_drill"] as const;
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
const procurementOperationalRecordTypes = [
  "accessibility_artifact",
  "compliance_policy",
  "continuity_backup",
  "data_export",
  "data_retention_run",
  "data_subject_request",
  "enterprise_incident",
  "idp_directory_event",
  "idp_directory_sync_job",
  "idp_directory_sync_run",
  "launch_readiness",
  "launch_work_order",
  "legal_document",
  "policy_violation",
  "report_export",
  "restore_drill",
  "role_permission",
  "roster_import_issue",
  "roster_sync_run",
  "service_health_check",
  "sso_claim_mapping",
  "support_case"
] as const;
const idpDirectoryReadinessRecordTypes = [
  "idp_directory_sync_job",
  "idp_directory_sync_run",
  "idp_directory_event"
] as const;
const idpDirectorySyncRunStatuses = new Set<IdpDirectorySyncRunStatus>([
  "completed",
  "blocked",
  "failed"
]);
const idpDirectoryEventStatuses = new Set<IdpDirectoryEventStatus>([
  "queued",
  "processing",
  "completed",
  "retrying",
  "dead_letter"
]);
const idpDirectorySyncModes = new Set<IdpDirectorySyncMode>(["dry_run", "apply"]);
const serviceHealthReadModelSql = `
SELECT external_key, status, title, payload, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND record_type = 'service_health_check'
  AND deleted_at IS NULL
ORDER BY order_index ASC, title ASC, external_key ASC
`;
const continuityReadModelSql = `
SELECT external_key, record_type, status, title, payload, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND record_type = ANY($2::text[])
  AND deleted_at IS NULL
ORDER BY record_type ASC, order_index ASC, updated_at DESC, external_key ASC
`;
const supportSlaReadModelSql = `
SELECT external_key, status, title, payload, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND record_type = 'support_case'
  AND deleted_at IS NULL
ORDER BY order_index ASC, updated_at DESC, external_key ASC
`;
const accessibilityReadModelSql = `
SELECT external_key, status, title, payload, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND record_type = 'accessibility_artifact'
  AND deleted_at IS NULL
ORDER BY order_index ASC, title ASC, external_key ASC
`;
const legalPrivacyReadModelSql = `
SELECT external_key, status, title, payload, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND record_type = 'legal_document'
  AND deleted_at IS NULL
ORDER BY order_index ASC, title ASC, external_key ASC
`;
const lmsSyncQueueReadModelSql = `
SELECT external_key, status, title, payload, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND record_type = 'lms_sync_run'
  AND deleted_at IS NULL
ORDER BY order_index ASC, updated_at DESC, external_key ASC
`;
const launchWorkOrderQueueReadModelSql = `
SELECT records.external_key, records.status, records.title, records.payload,
  records.updated_at, org.external_key AS organization_unit_external_key,
  org.name AS organization_unit_name
FROM enterprise_operational_records records
LEFT JOIN enterprise_organization_units org
  ON org.id = records.organization_unit_id
  AND org.tenant_id = records.tenant_id
WHERE records.tenant_id = $1
  AND records.record_type = 'launch_work_order'
  AND records.deleted_at IS NULL
ORDER BY records.order_index ASC, records.updated_at DESC, records.external_key ASC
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
const procurementTenantProfileSql = `
SELECT external_key, name, settings
FROM enterprise_tenants
WHERE id = $1
  AND deleted_at IS NULL
LIMIT 1
`;
const ssoReadinessClaimMappingsSql = `
SELECT external_key, status, payload, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND record_type = 'sso_claim_mapping'
  AND deleted_at IS NULL
ORDER BY order_index ASC, updated_at DESC, external_key ASC
`;
const ssoReadinessActiveStaffSessionsSql = `
SELECT COUNT(DISTINCT staff_sessions.id)::int AS active_staff_sessions
FROM enterprise_sessions staff_sessions
JOIN enterprise_users users
  ON users.id = staff_sessions.user_id
  AND users.tenant_id = staff_sessions.tenant_id
  AND users.deleted_at IS NULL
JOIN enterprise_user_roles roles
  ON roles.user_id = users.id
  AND roles.tenant_id = staff_sessions.tenant_id
WHERE staff_sessions.tenant_id = $1
  AND staff_sessions.status = 'active'
  AND staff_sessions.revoked_at IS NULL
  AND staff_sessions.expires_at > now()
  AND users.status = 'active'
  AND users.user_type = 'staff'
  AND roles.role <> 'student'
`;
const ssoReadinessAuditSignalsSql = `
SELECT
  COUNT(*) FILTER (
    WHERE audit.action = 'session.blocked'
      AND (
        audit.metadata->>'reason' ~* 'sso|identity provider|claim'
        OR audit.metadata->>'blockReason' ~* 'sso|identity provider|claim'
      )
  )::int AS blocked_session_attempts,
  MAX(audit.created_at) FILTER (
    WHERE audit.action = 'sso.claims.evaluated'
  ) AS latest_evaluation_at,
  MAX(audit.created_at) FILTER (
    WHERE audit.action = 'session.created'
      AND audit.metadata->>'source' = 'sso'
  ) AS latest_sso_session_at
FROM enterprise_audit_log audit
WHERE audit.tenant_id = $1
`;
const idpDirectoryReadinessSql = `
SELECT external_key, record_type, status, title, payload, payload_sha256,
  payload_integrity_version, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND record_type = ANY($2::text[])
  AND deleted_at IS NULL
ORDER BY
  CASE record_type
    WHEN 'idp_directory_sync_run' THEN 0
    WHEN 'idp_directory_sync_job' THEN 1
    ELSE 2
  END,
  updated_at DESC,
  external_key ASC
`;
const procurementOperationalReadModelSql = `
SELECT external_key, record_type, status, title, payload, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND record_type = ANY($2::text[])
  AND deleted_at IS NULL
ORDER BY record_type ASC, order_index ASC, updated_at DESC, external_key ASC
`;
const procurementIdentityCountsSql = `
SELECT
  COUNT(DISTINCT users.id) FILTER (
    WHERE users.user_type = 'staff'
      AND users.status = 'active'
      AND roles.role = 'teacher'
  )::int AS active_teachers,
  COUNT(DISTINCT users.id) FILTER (
    WHERE users.user_type = 'student'
      AND users.status = 'active'
  )::int AS active_students,
  COUNT(DISTINCT users.id) FILTER (
    WHERE users.user_type = 'staff'
      AND users.status = 'deprovisioned'
  )::int AS deprovisioned_teachers,
  (
    SELECT COUNT(*)::int
    FROM enterprise_sessions sessions
    WHERE sessions.tenant_id = $1
      AND sessions.status = 'active'
      AND sessions.revoked_at IS NULL
      AND sessions.expires_at > now()
  ) AS active_sessions,
  (
    SELECT COUNT(*)::int
    FROM enterprise_sessions sessions
    WHERE sessions.tenant_id = $1
      AND sessions.status = 'revoked'
  ) AS revoked_sessions,
  (
    SELECT COUNT(*)::int
    FROM enterprise_access_reviews reviews
    WHERE reviews.tenant_id = $1
      AND reviews.status = 'completed'
      AND reviews.deleted_at IS NULL
  ) AS completed_access_reviews
FROM enterprise_users users
LEFT JOIN enterprise_user_roles roles
  ON roles.user_id = users.id
  AND roles.tenant_id = users.tenant_id
WHERE users.tenant_id = $1
  AND users.deleted_at IS NULL
`;
const incidentQueueReadModelSql = `
SELECT external_key, status, title, payload, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND record_type = 'enterprise_incident'
  AND deleted_at IS NULL
ORDER BY updated_at DESC, external_key ASC
`;
const reviewTaskQueueReadModelSql = `
SELECT external_key, status, title, payload, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND record_type = 'review_task'
  AND deleted_at IS NULL
ORDER BY updated_at DESC, external_key ASC
`;
const aiSafetyEvaluationsReadModelSql = `
SELECT jobs.id::text AS id, jobs.external_key,
  jobs.requested_by_user_id::text AS requested_by_user_id,
  requesters.external_key AS requester_external_key,
  requesters.name AS requester_name,
  jobs.provider_key,
  jobs.prompt_hash,
  jobs.input,
  jobs.output,
  jobs.created_at,
  jobs.completed_at
FROM enterprise_ai_generation_jobs jobs
LEFT JOIN enterprise_users requesters
  ON requesters.id = jobs.requested_by_user_id
  AND requesters.tenant_id = jobs.tenant_id
  AND requesters.deleted_at IS NULL
WHERE jobs.tenant_id = $1
  AND jobs.metadata ? 'aiSafetyEvaluationId'
ORDER BY jobs.completed_at DESC NULLS LAST, jobs.created_at DESC, jobs.external_key ASC
`;
const aiGenerationJobsReadModelSql = `
SELECT jobs.id, tenants.external_key AS tenant_external_key,
  requesters.external_key AS requested_by_external_key,
  jobs.provider_key, jobs.model_id, jobs.status,
  jobs.external_request_id, jobs.external_gateway_request_id,
  jobs.prompt_hash, jobs.input, jobs.output, jobs.error_message,
  jobs.cost_cents, jobs.latency_ms, jobs.metadata,
  jobs.created_at, jobs.updated_at, jobs.completed_at
FROM enterprise_ai_generation_jobs jobs
JOIN enterprise_tenants tenants
  ON tenants.id = jobs.tenant_id
  AND tenants.deleted_at IS NULL
LEFT JOIN enterprise_users requesters
  ON requesters.id = jobs.requested_by_user_id
  AND requesters.tenant_id = jobs.tenant_id
  AND requesters.deleted_at IS NULL
WHERE jobs.tenant_id = $1
ORDER BY jobs.created_at DESC, jobs.id DESC
LIMIT $2
`;
const aiGenerationJobReadModelSql = `
SELECT jobs.id::text AS id, tenants.external_key AS tenant_external_key,
  requesters.external_key AS requested_by_external_key,
  jobs.provider_key, jobs.model_id, jobs.status,
  jobs.external_request_id, jobs.external_gateway_request_id,
  jobs.prompt_hash, jobs.input, jobs.output, jobs.error_message,
  jobs.cost_cents, jobs.latency_ms, jobs.metadata,
  jobs.created_at, jobs.updated_at, jobs.completed_at
FROM enterprise_ai_generation_jobs jobs
JOIN enterprise_tenants tenants
  ON tenants.id = jobs.tenant_id
  AND tenants.deleted_at IS NULL
LEFT JOIN enterprise_users requesters
  ON requesters.id = jobs.requested_by_user_id
  AND requesters.tenant_id = jobs.tenant_id
  AND requesters.deleted_at IS NULL
WHERE jobs.tenant_id = $1
  AND jobs.id::text = $2
LIMIT 1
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
const apiIdempotencyInsertSql = `
INSERT INTO enterprise_api_idempotency_keys (
  tenant_id, actor_user_id, operation_key, idempotency_key,
  request_hash, request_method, request_path, status, locked_until
)
VALUES ($1, $2, $3, $4, $5, 'POST', $6, 'processing', now() + make_interval(secs => $7::int))
ON CONFLICT (tenant_id, operation_key, idempotency_key) DO NOTHING
RETURNING id::text AS id
`;
const apiIdempotencySelectForUpdateSql = `
SELECT id::text AS id, request_hash, response_body, response_status,
  status, locked_until
FROM enterprise_api_idempotency_keys
WHERE tenant_id = $1
  AND operation_key = $2
  AND idempotency_key = $3
FOR UPDATE
`;
const apiIdempotencyRestartSql = `
UPDATE enterprise_api_idempotency_keys
SET actor_user_id = $2,
  request_hash = $3,
  request_method = 'POST',
  request_path = $4,
  status = 'processing',
  response_body = NULL,
  response_status = NULL,
  locked_until = now() + make_interval(secs => $5::int),
  updated_at = now()
WHERE id = $1
  AND tenant_id = $6
RETURNING id::text AS id
`;
const apiIdempotencyCompleteSql = `
UPDATE enterprise_api_idempotency_keys
SET status = 'completed',
  response_body = $2::jsonb,
  response_status = $3,
  locked_until = now(),
  updated_at = now()
WHERE id = $1
  AND tenant_id = $4
RETURNING id::text AS id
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
const aiJobSubmissionOutboxInsertSql = `
INSERT INTO enterprise_outbox_events (
  tenant_id, aggregate_type, aggregate_id, event_type, payload, status
)
VALUES ($1, 'ai_generation_job', $2, 'ai.generation.queued', $3::jsonb, 'pending')
RETURNING id::text AS id
`;
const falWebhookEventInsertSql = `
INSERT INTO enterprise_webhook_events (
  tenant_id, provider_key, event_type, external_event_id, status,
  headers, payload, error_message, received_at, processed_at
)
VALUES ($1, 'fal', $2, $3, 'received', $4::jsonb, $5::jsonb, NULL, now(), NULL)
ON CONFLICT DO NOTHING
RETURNING id::text AS id, $6::text AS tenant_external_key, provider_key,
  event_type, external_event_id, status, headers, payload, error_message,
  received_at, processed_at
`;
const falWebhookEventReplaySelectSql = `
SELECT events.id::text AS id, tenants.external_key AS tenant_external_key,
  events.provider_key, events.event_type, events.external_event_id,
  events.status, events.headers, events.payload, events.error_message,
  events.received_at, events.processed_at
FROM enterprise_webhook_events events
JOIN enterprise_tenants tenants
  ON tenants.id = events.tenant_id
  AND tenants.deleted_at IS NULL
WHERE events.provider_key = 'fal'
  AND events.external_event_id = $1
FOR UPDATE
`;
const falWebhookEventReplayResetSql = `
UPDATE enterprise_webhook_events events
SET event_type = $3,
  status = 'received',
  headers = $4::jsonb,
  payload = $5::jsonb,
  error_message = NULL,
  received_at = now(),
  processed_at = NULL
WHERE events.id::text = $1
  AND events.tenant_id = $2
RETURNING events.id::text AS id, $6::text AS tenant_external_key,
  events.provider_key, events.event_type, events.external_event_id,
  events.status, events.headers, events.payload, events.error_message,
  events.received_at, events.processed_at
`;
const falWebhookEventStatusUpdateSql = `
UPDATE enterprise_webhook_events events
SET status = $2,
  error_message = $3,
  processed_at = CASE WHEN $2 IN ('processed', 'failed', 'ignored') THEN now() ELSE processed_at END
WHERE events.id::text = $1
  AND events.tenant_id = $4
RETURNING events.id::text AS id, $5::text AS tenant_external_key,
  events.provider_key, events.event_type, events.external_event_id,
  events.status, events.headers, events.payload, events.error_message,
  events.received_at, events.processed_at
`;
const falAiGenerationJobByExternalRequestSql = `
SELECT jobs.id::text AS id, tenants.external_key AS tenant_external_key,
  requesters.external_key AS requested_by_external_key,
  jobs.provider_key, jobs.model_id, jobs.status,
  jobs.external_request_id, jobs.external_gateway_request_id,
  jobs.prompt_hash, jobs.input, jobs.output, jobs.error_message,
  jobs.cost_cents, jobs.latency_ms, jobs.metadata,
  jobs.created_at, jobs.updated_at, jobs.completed_at
FROM enterprise_ai_generation_jobs jobs
JOIN enterprise_tenants tenants
  ON tenants.id = jobs.tenant_id
  AND tenants.deleted_at IS NULL
LEFT JOIN enterprise_users requesters
  ON requesters.id = jobs.requested_by_user_id
  AND requesters.tenant_id = jobs.tenant_id
  AND requesters.deleted_at IS NULL
WHERE jobs.tenant_id = $1
  AND jobs.provider_key = 'fal'
  AND jobs.external_request_id = $2
LIMIT 1
FOR UPDATE OF jobs
`;
const falAiGenerationJobUpdateSql = `
UPDATE enterprise_ai_generation_jobs
SET status = $2,
  output = CASE WHEN $2 = 'succeeded' THEN $3::jsonb ELSE output END,
  error_message = CASE WHEN $2 = 'failed' THEN $4 ELSE NULL END,
  cost_cents = COALESCE($5, cost_cents),
  latency_ms = COALESCE($6, latency_ms),
  metadata = metadata || $7::jsonb,
  updated_at = now(),
  completed_at = CASE WHEN $2 IN ('succeeded', 'failed', 'cancelled') THEN now() ELSE completed_at END
WHERE id::text = $1
  AND tenant_id = $8
RETURNING id::text AS id
`;
const falAiBudgetCommitSql = `
UPDATE enterprise_ai_budget_ledger
SET status = 'committed',
  amount_cents = COALESCE($2, amount_cents),
  metadata = metadata || $3::jsonb,
  updated_at = now()
WHERE generation_job_id::text = $1
  AND tenant_id = $4
RETURNING id::text AS id
`;
const falAiBudgetReleaseSql = `
UPDATE enterprise_ai_budget_ledger
SET status = 'released',
  amount_cents = 0,
  metadata = metadata || $2::jsonb,
  updated_at = now()
WHERE generation_job_id::text = $1
  AND tenant_id = $3
  AND status <> 'committed'
RETURNING id::text AS id
`;
const falMediaAssetUpsertSql = `
INSERT INTO enterprise_media_assets (
  tenant_id, created_by_user_id, generation_job_id, storage_provider,
  storage_key, content_type, byte_size, checksum, status, metadata
)
VALUES ($1, NULL, $2, $3, $4, $5, $6, $7, 'available', $8::jsonb)
ON CONFLICT (tenant_id, storage_provider, storage_key)
DO UPDATE SET
  generation_job_id = EXCLUDED.generation_job_id,
  content_type = EXCLUDED.content_type,
  byte_size = EXCLUDED.byte_size,
  checksum = EXCLUDED.checksum,
  status = 'available',
  metadata = EXCLUDED.metadata,
  deleted_at = NULL
RETURNING id::text AS id, $9::text AS tenant_external_key,
  NULL::text AS created_by_external_key, generation_job_id::text AS generation_job_id,
  storage_provider, storage_key, content_type, byte_size, checksum,
  status, metadata, created_at, deleted_at
`;
const falOutboxEventInsertSql = `
INSERT INTO enterprise_outbox_events (
  tenant_id, aggregate_type, aggregate_id, event_type, payload, status
)
VALUES ($1, $2, $3, $4, $5::jsonb, 'pending')
RETURNING id::text AS id, $6::text AS tenant_external_key,
  aggregate_type, aggregate_id, event_type, payload, status, attempts,
  available_at, created_at, last_attempted_at, last_error, processed_at
`;
const aiMediaAssetsReadModelSql = `
SELECT assets.id::text AS id, tenants.external_key AS tenant_external_key,
  creators.external_key AS created_by_external_key,
  assets.generation_job_id::text AS generation_job_id,
  assets.storage_provider, assets.storage_key,
  assets.content_type, assets.byte_size, assets.checksum, assets.status,
  assets.metadata, assets.created_at, assets.deleted_at
FROM enterprise_media_assets assets
JOIN enterprise_tenants tenants
  ON tenants.id = assets.tenant_id
  AND tenants.deleted_at IS NULL
LEFT JOIN enterprise_users creators
  ON creators.id = assets.created_by_user_id
  AND creators.tenant_id = assets.tenant_id
  AND creators.deleted_at IS NULL
WHERE assets.tenant_id = $1
ORDER BY assets.created_at DESC, assets.id DESC
LIMIT $2
`;
const aiMediaAssetReadModelSql = `
SELECT assets.id::text AS id, tenants.external_key AS tenant_external_key,
  creators.external_key AS created_by_external_key,
  assets.generation_job_id::text AS generation_job_id,
  assets.storage_provider, assets.storage_key,
  assets.content_type, assets.byte_size, assets.checksum, assets.status,
  assets.metadata, assets.created_at, assets.deleted_at
FROM enterprise_media_assets assets
JOIN enterprise_tenants tenants
  ON tenants.id = assets.tenant_id
  AND tenants.deleted_at IS NULL
LEFT JOIN enterprise_users creators
  ON creators.id = assets.created_by_user_id
  AND creators.tenant_id = assets.tenant_id
  AND creators.deleted_at IS NULL
WHERE assets.tenant_id = $1
  AND assets.id::text = $2
LIMIT 1
`;
const aiMediaAssetQuarantineMutationSql = `
WITH updated AS (
  UPDATE enterprise_media_assets assets
  SET status = 'quarantined',
    metadata = assets.metadata || $3::jsonb,
    deleted_at = NULL
  WHERE assets.tenant_id = $1
    AND assets.id::text = $2
  RETURNING assets.id, assets.tenant_id, assets.created_by_user_id,
    assets.generation_job_id, assets.storage_provider, assets.storage_key,
    assets.content_type, assets.byte_size, assets.checksum, assets.status,
    assets.metadata, assets.created_at, assets.deleted_at
)
SELECT updated.id::text AS id, tenants.external_key AS tenant_external_key,
  creators.external_key AS created_by_external_key,
  updated.generation_job_id::text AS generation_job_id,
  updated.storage_provider, updated.storage_key,
  updated.content_type, updated.byte_size, updated.checksum, updated.status,
  updated.metadata, updated.created_at, updated.deleted_at
FROM updated
JOIN enterprise_tenants tenants
  ON tenants.id = updated.tenant_id
  AND tenants.deleted_at IS NULL
LEFT JOIN enterprise_users creators
  ON creators.id = updated.created_by_user_id
  AND creators.tenant_id = updated.tenant_id
  AND creators.deleted_at IS NULL
LIMIT 1
`;
const aiMediaAssetDeleteMutationSql = `
WITH updated AS (
  UPDATE enterprise_media_assets assets
  SET status = 'deleted',
    metadata = assets.metadata || $3::jsonb,
    deleted_at = now()
  WHERE assets.tenant_id = $1
    AND assets.id::text = $2
  RETURNING assets.id, assets.tenant_id, assets.created_by_user_id,
    assets.generation_job_id, assets.storage_provider, assets.storage_key,
    assets.content_type, assets.byte_size, assets.checksum, assets.status,
    assets.metadata, assets.created_at, assets.deleted_at
)
SELECT updated.id::text AS id, tenants.external_key AS tenant_external_key,
  creators.external_key AS created_by_external_key,
  updated.generation_job_id::text AS generation_job_id,
  updated.storage_provider, updated.storage_key,
  updated.content_type, updated.byte_size, updated.checksum, updated.status,
  updated.metadata, updated.created_at, updated.deleted_at
FROM updated
JOIN enterprise_tenants tenants
  ON tenants.id = updated.tenant_id
  AND tenants.deleted_at IS NULL
LEFT JOIN enterprise_users creators
  ON creators.id = updated.created_by_user_id
  AND creators.tenant_id = updated.tenant_id
  AND creators.deleted_at IS NULL
LIMIT 1
`;
const aiMediaAssetLifecycleOutboxInsertSql = `
INSERT INTO enterprise_outbox_events (
  tenant_id, aggregate_type, aggregate_id, event_type, payload
)
SELECT $1, 'media_asset', assets.id, $3, $4::jsonb
FROM enterprise_media_assets assets
WHERE assets.tenant_id = $1
  AND assets.id::text = $2
RETURNING id::text AS id
`;
const aiPolicyDecisionsReadModelSql = `
SELECT decisions.id::text AS id, decisions.external_key,
  decisions.actor_user_id::text AS actor_user_id,
  actors.external_key AS actor_external_key,
  actors.name AS actor_name,
  decisions.action,
  decisions.effect,
  decisions.reasons,
  decisions.context,
  decisions.created_at
FROM enterprise_policy_decisions decisions
LEFT JOIN enterprise_users actors
  ON actors.id = decisions.actor_user_id
  AND actors.tenant_id = decisions.tenant_id
  AND actors.deleted_at IS NULL
WHERE decisions.tenant_id = $1
  AND decisions.action = 'resource.generate'
ORDER BY decisions.created_at DESC, decisions.external_key ASC
LIMIT $2
`;
const aiProviderCredentialsReadModelSql = `
SELECT credentials.id::text AS id,
  tenants.external_key AS tenant_external_key,
  credentials.provider_key,
  credentials.external_key,
  credentials.display_name,
  credentials.status,
  credentials.credential_type,
  credentials.secret_ref,
  credentials.allowed_modalities,
  credentials.metadata,
  credentials.rotated_from_credential_id::text AS rotated_from_credential_id,
  credentials.rotation_reason,
  credentials.rotation_due_at,
  credentials.rotated_at,
  credentials.last_used_at,
  credentials.disabled_at,
  credentials.created_at,
  credentials.updated_at
FROM enterprise_ai_provider_credentials credentials
JOIN enterprise_tenants tenants
  ON tenants.id = credentials.tenant_id
  AND tenants.deleted_at IS NULL
WHERE credentials.tenant_id = $1
ORDER BY credentials.updated_at DESC, credentials.id ASC
`;
const aiProviderCredentialPreviousForUpdateSql = `
SELECT credentials.id::text AS id,
  tenants.external_key AS tenant_external_key,
  credentials.provider_key,
  credentials.external_key,
  credentials.display_name,
  credentials.status,
  credentials.credential_type,
  credentials.secret_ref,
  credentials.allowed_modalities,
  credentials.metadata,
  credentials.rotated_from_credential_id::text AS rotated_from_credential_id,
  credentials.rotation_reason,
  credentials.rotation_due_at,
  credentials.rotated_at,
  credentials.last_used_at,
  credentials.disabled_at,
  credentials.created_at,
  credentials.updated_at
FROM enterprise_ai_provider_credentials credentials
JOIN enterprise_tenants tenants
  ON tenants.id = credentials.tenant_id
  AND tenants.deleted_at IS NULL
WHERE credentials.tenant_id = $1
  AND credentials.id = $2::uuid
  AND credentials.provider_key = $3
FOR UPDATE
`;
const aiProviderCredentialUpsertSql = `
INSERT INTO enterprise_ai_provider_credentials (
  tenant_id, provider_key, external_key, display_name, status,
  credential_type, secret_ref, secret_hash, allowed_modalities, metadata,
  rotated_from_credential_id, rotation_reason, rotation_due_at, rotated_at,
  disabled_at
)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb,
  $11::uuid, $12, $13::timestamptz, $14::timestamptz,
  CASE WHEN $5 = 'disabled' THEN now() ELSE NULL END)
ON CONFLICT (tenant_id, provider_key, external_key)
WHERE external_key IS NOT NULL
DO UPDATE SET
  display_name = EXCLUDED.display_name,
  status = EXCLUDED.status,
  credential_type = EXCLUDED.credential_type,
  secret_ref = EXCLUDED.secret_ref,
  secret_hash = EXCLUDED.secret_hash,
  allowed_modalities = EXCLUDED.allowed_modalities,
  metadata = EXCLUDED.metadata,
  rotated_from_credential_id = COALESCE(
    EXCLUDED.rotated_from_credential_id,
    enterprise_ai_provider_credentials.rotated_from_credential_id
  ),
  rotation_reason = COALESCE(
    EXCLUDED.rotation_reason,
    enterprise_ai_provider_credentials.rotation_reason
  ),
  rotation_due_at = COALESCE(
    EXCLUDED.rotation_due_at,
    enterprise_ai_provider_credentials.rotation_due_at
  ),
  rotated_at = COALESCE(
    EXCLUDED.rotated_at,
    enterprise_ai_provider_credentials.rotated_at
  ),
  disabled_at = CASE
    WHEN EXCLUDED.status = 'disabled' THEN COALESCE(enterprise_ai_provider_credentials.disabled_at, now())
    ELSE NULL
  END,
  updated_at = now()
RETURNING id::text AS id,
  $15::text AS tenant_external_key,
  provider_key,
  external_key,
  display_name,
  status,
  credential_type,
  secret_ref,
  allowed_modalities,
  metadata,
  rotated_from_credential_id::text AS rotated_from_credential_id,
  rotation_reason,
  rotation_due_at,
  rotated_at,
  last_used_at,
  disabled_at,
  created_at,
  updated_at
`;
const aiProviderCredentialDisablePreviousSql = `
UPDATE enterprise_ai_provider_credentials
SET status = 'disabled',
  disabled_at = COALESCE(disabled_at, now()),
  metadata = COALESCE(metadata, '{}'::jsonb) || $3::jsonb,
  updated_at = now()
WHERE tenant_id = $1
  AND id = $2::uuid
  AND id <> $4::uuid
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
const generatedResourcesReadModelSql = `
SELECT resources.id::text AS id,
  tenants.external_key AS tenant_external_key,
  resources.external_key,
  resources.title,
  resources.resource_type,
  resources.subject,
  resources.grade_level,
  resources.input,
  resources.content,
  resources.governance,
  resources.created_at,
  resources.updated_at
FROM enterprise_resources resources
JOIN enterprise_tenants tenants
  ON tenants.id = resources.tenant_id
  AND tenants.deleted_at IS NULL
WHERE resources.tenant_id = $1
  AND resources.deleted_at IS NULL
  AND resources.content->>'source' = 'runtime:generation'
ORDER BY resources.created_at DESC, resources.title ASC
LIMIT $2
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
const aiBudgetUsageSql = `
SELECT
  COALESCE(SUM(amount_cents) FILTER (WHERE status = 'committed'), 0) AS used_cents,
  COALESCE(SUM(amount_cents) FILTER (WHERE status = 'reserved'), 0) AS reserved_cents
FROM enterprise_ai_budget_ledger
WHERE tenant_id = $1
  AND period_start = $2::date
  AND period_end = $3::date
`;
const aiBudgetLimitSql = `
SELECT cost_policy
FROM enterprise_ai_model_configs
WHERE (tenant_id = $1 OR tenant_id IS NULL)
  AND status = 'approved'
  AND (
    cost_policy ? 'monthlyBudgetCents'
    OR cost_policy ? 'tenantMonthlyBudgetCents'
  )
`;
const aiModelConfigsReadModelSql = `
SELECT configs.id, tenants.external_key AS tenant_external_key,
  configs.provider_key, configs.model_id, configs.display_name,
  configs.modality, configs.status, configs.capabilities,
  configs.safety_policy, configs.cost_policy,
  configs.created_at, configs.updated_at
FROM enterprise_ai_model_configs configs
LEFT JOIN enterprise_tenants tenants ON tenants.id = configs.tenant_id
WHERE (configs.tenant_id = $1 OR configs.tenant_id IS NULL)
  AND ($2::text IS NULL OR configs.provider_key = $2)
  AND ($3::text IS NULL OR configs.modality = $3)
ORDER BY configs.tenant_id NULLS LAST,
  configs.provider_key ASC,
  configs.modality ASC,
  configs.model_id ASC
`;
const aiModelProviderUpsertSql = `
INSERT INTO enterprise_ai_providers (provider_key, display_name, status, base_url, config)
VALUES ($1, $2, 'sandbox', $3, $4::jsonb)
ON CONFLICT (provider_key) DO NOTHING
`;
const aiModelConfigUpsertSql = `
INSERT INTO enterprise_ai_model_configs (
  tenant_id, provider_key, model_id, display_name, modality, status,
  capabilities, safety_policy, cost_policy
)
VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb)
ON CONFLICT (tenant_id, provider_key, model_id, modality)
WHERE tenant_id IS NOT NULL
DO UPDATE SET
  display_name = EXCLUDED.display_name,
  status = EXCLUDED.status,
  capabilities = EXCLUDED.capabilities,
  safety_policy = EXCLUDED.safety_policy,
  cost_policy = EXCLUDED.cost_policy,
  updated_at = now()
`;
const aiModelConfigReadbackSql = `
SELECT configs.id, tenants.external_key AS tenant_external_key,
  configs.provider_key, configs.model_id, configs.display_name,
  configs.modality, configs.status, configs.capabilities,
  configs.safety_policy, configs.cost_policy,
  configs.created_at, configs.updated_at
FROM enterprise_ai_model_configs configs
JOIN enterprise_tenants tenants
  ON tenants.id = configs.tenant_id
  AND tenants.deleted_at IS NULL
WHERE configs.tenant_id = $1
  AND configs.provider_key = $2
  AND configs.model_id = $3
  AND configs.modality = $4
LIMIT 1
`;
const aiModelConfigByIdForUpdateSql = `
SELECT configs.id, tenants.external_key AS tenant_external_key,
  configs.provider_key, configs.model_id, configs.display_name,
  configs.modality, configs.status, configs.capabilities,
  configs.safety_policy, configs.cost_policy,
  configs.created_at, configs.updated_at
FROM enterprise_ai_model_configs configs
JOIN enterprise_tenants tenants
  ON tenants.id = configs.tenant_id
  AND tenants.deleted_at IS NULL
WHERE configs.tenant_id = $1
  AND configs.id::text = $2
FOR UPDATE
`;
const aiModelConfigPolicyRollbackUpdateSql = `
UPDATE enterprise_ai_model_configs
SET status = $3,
  capabilities = $4::jsonb,
  safety_policy = $5::jsonb,
  cost_policy = $6::jsonb,
  updated_at = now()
WHERE tenant_id = $1
  AND id::text = $2
`;
const aiModelConfigByIdReadbackSql = `
SELECT configs.id, tenants.external_key AS tenant_external_key,
  configs.provider_key, configs.model_id, configs.display_name,
  configs.modality, configs.status, configs.capabilities,
  configs.safety_policy, configs.cost_policy,
  configs.created_at, configs.updated_at
FROM enterprise_ai_model_configs configs
JOIN enterprise_tenants tenants
  ON tenants.id = configs.tenant_id
  AND tenants.deleted_at IS NULL
WHERE configs.tenant_id = $1
  AND configs.id::text = $2
LIMIT 1
`;
const aiProviderObservabilityJobsSql = `
SELECT jobs.id, tenants.external_key AS tenant_external_key,
  requesters.external_key AS requested_by_external_key,
  jobs.provider_key, jobs.model_id, jobs.status,
  jobs.external_request_id, jobs.external_gateway_request_id,
  jobs.prompt_hash, jobs.input, jobs.output, jobs.error_message,
  jobs.cost_cents, jobs.latency_ms, jobs.metadata,
  jobs.created_at, jobs.updated_at, jobs.completed_at
FROM enterprise_ai_generation_jobs jobs
JOIN enterprise_tenants tenants ON tenants.id = jobs.tenant_id
LEFT JOIN enterprise_users requesters ON requesters.id = jobs.requested_by_user_id
WHERE jobs.tenant_id = $1
  AND jobs.created_at >= now() - ($2::int * interval '1 hour')
ORDER BY jobs.created_at DESC
LIMIT 2000
`;
const aiOperationsEvidenceReadModelSql = `
SELECT external_key, record_type, payload, payload_sha256, payload_integrity_version
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND deleted_at IS NULL
  AND record_type = ANY($2::text[])
  AND ($3::text IS NULL OR status = $3)
  AND ($4::text IS NULL OR payload->>'releaseGate' = $4)
ORDER BY occurred_at DESC NULLS LAST, updated_at DESC, order_index
LIMIT $5
`;
const aiOutboxEventsReadModelSql = `
SELECT events.id::text AS id,
  tenants.external_key AS tenant_external_key,
  events.aggregate_type,
  events.aggregate_id,
  events.event_type,
  events.payload,
  events.status,
  events.attempts,
  events.available_at,
  events.created_at,
  events.last_attempted_at,
  events.last_error,
  events.processed_at
FROM enterprise_outbox_events events
JOIN enterprise_tenants tenants
  ON tenants.id = events.tenant_id
  AND tenants.deleted_at IS NULL
WHERE events.tenant_id = $1
  AND ($2::text IS NULL OR events.status = $2)
ORDER BY events.created_at DESC, events.id DESC
LIMIT $3
`;
const aiOutboxEventsClaimSql = `
WITH claimable AS (
  SELECT events.id
  FROM enterprise_outbox_events events
  WHERE events.tenant_id = $1
    AND events.event_type LIKE 'ai.%'
    AND (
      (events.status = 'pending' AND events.available_at <= now())
      OR (
        events.status = 'processing'
        AND (
          events.last_attempted_at IS NULL
          OR events.last_attempted_at <= now() - ($3::int * interval '1 second')
        )
      )
    )
  ORDER BY events.available_at ASC, events.created_at ASC, events.id ASC
  LIMIT $2
  FOR UPDATE SKIP LOCKED
)
UPDATE enterprise_outbox_events events
SET status = 'processing',
  attempts = events.attempts + 1,
  last_attempted_at = now(),
  last_error = NULL
FROM claimable
WHERE events.id = claimable.id
RETURNING events.id::text AS id,
  $4::text AS tenant_external_key,
  events.aggregate_type,
  events.aggregate_id,
  events.event_type,
  events.payload,
  events.status,
  events.attempts,
  events.available_at,
  events.created_at,
  events.last_attempted_at,
  events.last_error,
  events.processed_at
`;
const aiOutboxDispatchSuccessSql = `
UPDATE enterprise_outbox_events events
SET status = 'sent',
  last_error = NULL,
  processed_at = now()
WHERE events.tenant_id = $1
  AND events.id::text = $2
  AND events.status = 'processing'
  AND events.event_type LIKE 'ai.%'
RETURNING events.id::text AS id,
  $3::text AS tenant_external_key,
  events.aggregate_type,
  events.aggregate_id,
  events.event_type,
  events.payload,
  events.status,
  events.attempts,
  events.available_at,
  events.created_at,
  events.last_attempted_at,
  events.last_error,
  events.processed_at
`;
const aiOutboxDispatchFailureSql = `
UPDATE enterprise_outbox_events events
SET status = CASE WHEN $3::text = 'failed' THEN 'failed' ELSE 'pending' END,
  available_at = CASE
    WHEN $3::text = 'failed' THEN events.available_at
    ELSE now() + ($4::int * interval '1 second')
  END,
  last_error = $5,
  processed_at = CASE WHEN $3::text = 'failed' THEN now() ELSE NULL END
WHERE events.tenant_id = $1
  AND events.id::text = $2
  AND events.status = 'processing'
  AND events.event_type LIKE 'ai.%'
RETURNING events.id::text AS id,
  $6::text AS tenant_external_key,
  events.aggregate_type,
  events.aggregate_id,
  events.event_type,
  events.payload,
  events.status,
  events.attempts,
  events.available_at,
  events.created_at,
  events.last_attempted_at,
  events.last_error,
  events.processed_at
`;
const aiOutboxRetrySql = `
UPDATE enterprise_outbox_events events
SET status = 'pending',
  attempts = 0,
  available_at = now(),
  processed_at = NULL
WHERE events.tenant_id = $1
  AND events.id::text = $2
  AND events.status IN ('failed', 'processing')
  AND events.event_type LIKE 'ai.%'
RETURNING events.id::text AS id,
  $3::text AS tenant_external_key,
  events.aggregate_type,
  events.aggregate_id,
  events.event_type,
  events.payload,
  events.status,
  events.attempts,
  events.available_at,
  events.created_at,
  events.last_attempted_at,
  events.last_error,
  events.processed_at
`;
const workerSessionAuthoritySql = `
SELECT sessions.external_key, sessions.status, sessions.expires_at, sessions.revoked_at,
  sessions.token_hash, users.id::text AS user_id, users.name AS user_name,
  users.external_key AS user_external_key, users.status AS user_status,
  user_org.external_key AS user_organization_unit_external_key,
  user_org.name AS user_organization_unit_name,
  COALESCE(array_agg(roles.role ORDER BY roles.role) FILTER (WHERE roles.role IS NOT NULL), '{}') AS roles
FROM enterprise_sessions sessions
JOIN enterprise_users users
  ON users.id = sessions.user_id
  AND users.tenant_id = sessions.tenant_id
  AND users.deleted_at IS NULL
LEFT JOIN enterprise_organization_units user_org
  ON user_org.id = users.organization_unit_id
  AND user_org.tenant_id = users.tenant_id
  AND user_org.deleted_at IS NULL
LEFT JOIN enterprise_user_roles roles
  ON roles.user_id = users.id
  AND roles.tenant_id = sessions.tenant_id
WHERE sessions.tenant_id = $1
  AND sessions.token_hash = $2
  AND sessions.status = 'active'
  AND sessions.revoked_at IS NULL
  AND sessions.expires_at > now()
GROUP BY sessions.id, users.id, user_org.id
LIMIT 1
`;
const workerRolePermissionSql = `
SELECT EXISTS (
  SELECT 1
  FROM enterprise_operational_records permissions
  WHERE permissions.tenant_id = $1
    AND permissions.record_type = 'role_permission'
    AND permissions.deleted_at IS NULL
    AND permissions.external_key = ANY($2::text[])
    AND permissions.payload->'permissions' ? $3
) AS allowed
`;
const workerRoleAnyPermissionSql = `
SELECT EXISTS (
  SELECT 1
  FROM enterprise_operational_records permissions
  WHERE permissions.tenant_id = $1
    AND permissions.record_type = 'role_permission'
    AND permissions.deleted_at IS NULL
    AND permissions.external_key = ANY($2::text[])
    AND permissions.payload->'permissions' ?| $3::text[]
) AS allowed
`;
const studentAssignmentsStudentReadModelSql = `
SELECT students.external_key AS student_external_key,
  students.name AS student_name,
  students.status,
  student_org.external_key AS organization_unit_external_key,
  classrooms.external_key AS classroom_external_key,
  classrooms.name AS classroom_name,
  teachers.external_key AS teacher_external_key
FROM enterprise_users students
LEFT JOIN enterprise_organization_units student_org
  ON student_org.id = students.organization_unit_id
  AND student_org.tenant_id = students.tenant_id
  AND student_org.deleted_at IS NULL
LEFT JOIN enterprise_classrooms classrooms
  ON classrooms.external_key = students.metadata->>'classroomId'
  AND classrooms.tenant_id = students.tenant_id
  AND classrooms.deleted_at IS NULL
LEFT JOIN enterprise_users teachers
  ON teachers.id = classrooms.teacher_user_id
  AND teachers.tenant_id = students.tenant_id
  AND teachers.deleted_at IS NULL
WHERE students.tenant_id = $1
  AND students.external_key = $2
  AND students.user_type = 'student'
  AND students.deleted_at IS NULL
LIMIT 1
`;
const studentAssignmentsReadModelSql = `
SELECT assignments.external_key, assignments.title, assignments.status,
  assignments.delivery_status, assignments.due_at, assignments.settings,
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
  AND assignments.settings->>'classroomId' = $2
  AND COALESCE((assignments.settings->>'studentVisible')::boolean, false) = true
ORDER BY assignments.due_at ASC NULLS LAST, assignments.created_at DESC
`;
const progressAnalyticsClassroomsReadModelSql = `
SELECT classrooms.external_key AS classroom_external_key,
  classrooms.name,
  classrooms.grade_level,
  classrooms.student_count,
  classrooms.subject_focus,
  teachers.external_key AS teacher_external_key,
  teachers.name AS teacher_name
FROM enterprise_classrooms classrooms
LEFT JOIN enterprise_users teachers
  ON teachers.id = classrooms.teacher_user_id
  AND teachers.tenant_id = classrooms.tenant_id
  AND teachers.deleted_at IS NULL
WHERE classrooms.tenant_id = $1
  AND classrooms.deleted_at IS NULL
  AND classrooms.status = 'active'
ORDER BY classrooms.name ASC, classrooms.external_key ASC
`;
const progressAnalyticsStudentsReadModelSql = `
SELECT students.external_key AS student_external_key,
  students.name AS student_name,
  students.metadata->>'classroomId' AS classroom_external_key,
  students.metadata->>'gradeLevel' AS grade_level,
  classrooms.grade_level AS classroom_grade_level
FROM enterprise_users students
LEFT JOIN enterprise_classrooms classrooms
  ON classrooms.external_key = students.metadata->>'classroomId'
  AND classrooms.tenant_id = students.tenant_id
  AND classrooms.deleted_at IS NULL
WHERE students.tenant_id = $1
  AND students.user_type = 'student'
  AND students.status = 'active'
  AND students.deleted_at IS NULL
ORDER BY students.name ASC, students.external_key ASC
`;
const progressAnalyticsAssignmentsReadModelSql = `
SELECT assignments.external_key, assignments.title, assignments.status,
  assignments.delivery_status, assignments.due_at, assignments.settings,
  assignments.created_at,
  assignments.settings->>'classroomId' AS classroom_external_key,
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
ORDER BY assignments.due_at ASC NULLS LAST, assignments.created_at DESC
`;
const progressAnalyticsSubmissionsReadModelSql = `
SELECT assignments.external_key AS assignment_external_key,
  assignments.settings AS assignment_settings,
  students.external_key AS student_external_key,
  students.name AS student_name,
  reviewers.external_key AS reviewed_by_external_key,
  reviewers.name AS reviewed_by_name,
  submissions.status,
  submissions.response,
  submissions.feedback,
  submissions.submitted_at,
  submissions.reviewed_at
FROM enterprise_student_submissions submissions
LEFT JOIN enterprise_assignments assignments
  ON assignments.id = submissions.assignment_id
  AND assignments.tenant_id = submissions.tenant_id
  AND assignments.deleted_at IS NULL
LEFT JOIN enterprise_users students
  ON students.id = submissions.student_user_id
  AND students.tenant_id = submissions.tenant_id
  AND students.deleted_at IS NULL
LEFT JOIN enterprise_users reviewers
  ON reviewers.id = submissions.reviewed_by_user_id
  AND reviewers.tenant_id = submissions.tenant_id
  AND reviewers.deleted_at IS NULL
WHERE submissions.tenant_id = $1
  AND submissions.deleted_at IS NULL
ORDER BY submissions.submitted_at DESC NULLS LAST, submissions.created_at DESC
`;
const progressAnalyticsCurriculumStandardsReadModelSql = `
SELECT external_key, record_type, payload, payload_sha256, payload_integrity_version
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND record_type = 'curriculum_standard'
  AND deleted_at IS NULL
ORDER BY order_index ASC, external_key ASC
`;
const curriculumCoverageAssignmentsReadModelSql = `
SELECT assignments.external_key, assignments.settings
FROM enterprise_assignments assignments
WHERE assignments.tenant_id = $1
  AND assignments.deleted_at IS NULL
ORDER BY assignments.created_at DESC, assignments.external_key ASC
`;
const curriculumCoverageSubmissionRubricScoresReadModelSql = `
SELECT assignments.external_key AS assignment_external_key,
  submissions.feedback
FROM enterprise_student_submissions submissions
LEFT JOIN enterprise_assignments assignments
  ON assignments.id = submissions.assignment_id
  AND assignments.tenant_id = submissions.tenant_id
  AND assignments.deleted_at IS NULL
WHERE submissions.tenant_id = $1
  AND submissions.deleted_at IS NULL
ORDER BY submissions.submitted_at DESC NULLS LAST, submissions.created_at DESC
`;
const curriculumCoverageCurriculumStandardsReadModelSql =
  progressAnalyticsCurriculumStandardsReadModelSql;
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
  users.email AS user_email, sessions.roles, sessions.device_name,
  sessions.device_trust_level, sessions.device_trust_attested_at,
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
const enterpriseSessionRevokeSql = `
UPDATE enterprise_sessions sessions
SET status = 'revoked',
  revoked_at = $3::timestamptz,
  metadata = sessions.metadata || $4::jsonb
FROM enterprise_users users
WHERE sessions.tenant_id = $1
  AND sessions.external_key = $2
  AND sessions.status = 'active'
  AND sessions.revoked_at IS NULL
  AND users.id = sessions.user_id
  AND users.tenant_id = sessions.tenant_id
  AND users.deleted_at IS NULL
RETURNING sessions.external_key, $5::text AS tenant_external_key,
  users.external_key AS user_external_key, users.name AS user_name,
  users.email AS user_email, sessions.roles, sessions.device_name,
  sessions.device_trust_level, sessions.device_trust_attested_at,
  sessions.ip_address::text AS ip_address, sessions.status,
  sessions.created_at, sessions.last_seen_at, sessions.expires_at,
  sessions.revoked_at, sessions.metadata
`;
const sessionPolicyExceptionActiveApprovalForUpdateSql = `
SELECT records.external_key, records.status, records.payload
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'session_policy_exception_approval'
  AND records.payload->>'sessionId' = $2
  AND records.status IN ('pending', 'approved')
  AND records.deleted_at IS NULL
FOR UPDATE
`;
const sessionPolicyExceptionApprovalForStatusForUpdateSql = `
SELECT records.external_key, records.record_type, records.status, records.title,
  records.payload, records.payload_sha256, records.payload_integrity_version
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'session_policy_exception_approval'
  AND records.external_key = $2
  AND records.deleted_at IS NULL
FOR UPDATE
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
const approvalReviewTasksForUpdateSql = `
SELECT records.external_key, records.record_type, records.status, records.title,
  records.payload, records.payload_sha256, records.payload_integrity_version
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'review_task'
  AND records.payload->>'approvalId' = $2
  AND records.deleted_at IS NULL
FOR UPDATE
`;
const rosterImportIssueForStatusForUpdateSql = `
SELECT records.external_key, records.record_type, records.status, records.title,
  records.payload, records.payload_sha256, records.payload_integrity_version, records.updated_at
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'roster_import_issue'
  AND records.external_key = $2
  AND records.deleted_at IS NULL
FOR UPDATE
`;
const adminNotificationForStatusForUpdateSql = `
SELECT records.external_key, records.record_type, records.status, records.title,
  records.payload, records.payload_sha256, records.payload_integrity_version, records.updated_at
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'admin_notification'
  AND records.external_key = $2
  AND records.deleted_at IS NULL
FOR UPDATE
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
const templateLineageTemplateReadModelSql = `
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
LIMIT 1
`;
const templateLineageAssignmentsReadModelSql = `
SELECT assignments.external_key, assignments.title, assignments.status,
  assignments.delivery_status, assignments.due_at, assignments.settings,
  assignments.created_at,
  resources.external_key AS resource_external_key,
  resources.title AS resource_title,
  resources.resource_type AS resource_type,
  resources.subject AS resource_subject,
  resources.grade_level AS resource_grade_level,
  resources.input AS resource_input,
  resources.content AS resource_content,
  resources.governance AS resource_governance,
  resources.created_at AS resource_created_at,
  classrooms.external_key AS classroom_external_key,
  classrooms.name AS classroom_name,
  teachers.name AS teacher_name
FROM enterprise_assignments assignments
LEFT JOIN enterprise_resources resources
  ON resources.id = assignments.resource_id
  AND resources.tenant_id = assignments.tenant_id
  AND resources.deleted_at IS NULL
LEFT JOIN enterprise_classrooms classrooms
  ON classrooms.external_key = assignments.settings->>'classroomId'
  AND classrooms.tenant_id = assignments.tenant_id
  AND classrooms.deleted_at IS NULL
LEFT JOIN enterprise_users teachers
  ON teachers.id = classrooms.teacher_user_id
  AND teachers.tenant_id = assignments.tenant_id
  AND teachers.deleted_at IS NULL
WHERE assignments.tenant_id = $1
  AND assignments.deleted_at IS NULL
  AND (
    assignments.settings->'legacyAssignment'->>'sourceTemplateId' = $2
    OR EXISTS (
      SELECT 1
      FROM enterprise_audit_log audit
      WHERE audit.tenant_id = assignments.tenant_id
        AND audit.action = 'template.assignment.created'
        AND audit.entity_id = $2
        AND audit.metadata->>'assignmentId' = assignments.external_key
    )
  )
ORDER BY assignments.created_at DESC, assignments.external_key
`;
const templateLineageAuditReadModelSql = `
SELECT audit.entity_id, audit.metadata, audit.created_at,
  audit.metadata->>'assignmentId' AS assignment_id,
  audit.metadata->>'templateVersion' AS template_version,
  audit.metadata->>'templateVersionId' AS template_version_id
FROM enterprise_audit_log audit
WHERE audit.tenant_id = $1
  AND audit.action = 'template.assignment.created'
  AND audit.entity_id = $2
ORDER BY audit.created_at DESC
`;
const auditLogIntegrityReadModelSql = `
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
GROUP BY audit.id, tenants.external_key, users.external_key, users.name
ORDER BY (audit.metadata->>'legacyOrder')::integer ASC NULLS LAST,
  audit.created_at DESC,
  audit.id DESC
`;
const auditLogReadModelSql = auditLogIntegrityReadModelSql;
const procurementAuditLogReadModelSql = auditLogIntegrityReadModelSql;
const forbiddenRuntimeBindings = [
  "DATABASE_URL",
  "DATABASE_MIGRATION_URL",
  "DATABASE_BACKUP_URL",
  "DATABASE_BACKUP_ENCRYPTION_KEY",
  "OPENAI_API_KEY",
  "GEMINI_API_KEY",
  "GOOGLE_GENERATIVE_AI_API_KEY",
  "FAL_KEY",
  "ENTERPRISE_SESSION_TOKEN_SECRET"
];

const defaultCorsHeaders = [
  "Authorization",
  "Content-Type",
  "X-Digentra-Ai-Signature",
  "X-Digentra-Ai-Timestamp",
  "X-Digentra-Actor-Id",
  "X-Digentra-Request-Id",
  "X-Digentra-Session-Id",
  "X-Digentra-Session-Token",
  "X-Digentra-Tenant-Id"
];

class WorkerAuthorizationError extends Error {
  constructor(
    public readonly status: 400 | 401 | 403 | 404 | 409 | 503,
    public readonly code: string
  ) {
    super(code);
    this.name = "WorkerAuthorizationError";
  }
}

const defaultApiWorkerDependencies: ApiWorkerDependencies = {
  createPostgresClient(connectionString: string): PostgresClientLike {
    return new Client({
      connectionString
    });
  }
};

function boolEnabled(value: string | undefined, fallback: boolean): boolean {
  if (!value?.trim()) {
    return fallback;
  }

  return ["1", "true", "yes", "on", "required"].includes(value.trim().toLowerCase());
}

function boundedIntegerEnv(
  env: ApiWorkerBindings,
  key: keyof ApiWorkerBindings,
  fallback: number,
  min: number,
  max: number
): number {
  const value = env[key];

  if (typeof value !== "string" || !value.trim()) {
    return fallback;
  }

  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`${key} must be an integer between ${min} and ${max}.`);
  }

  return parsed;
}

function parseList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function headerValue(value: string | undefined, fallback: string): string {
  return value?.trim() || fallback;
}

function sessionTokenAudienceFor(env: ApiWorkerBindings, isProduction: boolean): string {
  const audience = env.ENTERPRISE_SESSION_TOKEN_AUDIENCE?.trim();

  if (!audience) {
    if (isProduction) {
      throw new Error("ENTERPRISE_SESSION_TOKEN_AUDIENCE is required for production API Workers.");
    }

    return defaultSessionTokenAudience;
  }

  if (!enterpriseSessionTokenAudiencePattern.test(audience)) {
    throw new Error("ENTERPRISE_SESSION_TOKEN_AUDIENCE must be a bounded product audience.");
  }

  return audience;
}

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
    accessibilityReadModelEnabled: boolEnabled(env.ENABLE_WORKER_ACCESSIBILITY_READ_MODEL, false),
    analyticsReadModelEnabled: boolEnabled(env.ENABLE_WORKER_ANALYTICS_READ_MODEL, false),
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
    continuityReadModelEnabled: boolEnabled(env.ENABLE_WORKER_CONTINUITY_READ_MODEL, false),
    generatedResourcesReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_GENERATED_RESOURCES_READ_MODEL,
      false
    ),
    incidentQueueReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_INCIDENT_QUEUE_READ_MODEL,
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
    launchEvidenceReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_LAUNCH_EVIDENCE_READ_MODEL,
      false
    ),
    launchWorkOrderQueueReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_LAUNCH_WORK_ORDER_QUEUE_READ_MODEL,
      false
    ),
    legalPrivacyReadModelEnabled: boolEnabled(env.ENABLE_WORKER_LEGAL_PRIVACY_READ_MODEL, false),
    lmsSyncQueueReadModelEnabled: boolEnabled(env.ENABLE_WORKER_LMS_SYNC_QUEUE_READ_MODEL, false),
    progressAnalyticsReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_PROGRESS_ANALYTICS_READ_MODEL,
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
    reviewTaskQueueReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_REVIEW_TASK_QUEUE_READ_MODEL,
      false
    ),
    renewalEvidenceReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_RENEWAL_EVIDENCE_READ_MODEL,
      false
    ),
    rosterImportIssueStatusWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_ROSTER_IMPORT_ISSUE_STATUS_WRITE_MODEL,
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
    idpDirectoryReadinessReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_IDP_DIRECTORY_READINESS_READ_MODEL,
      false
    ),
    ssoReadinessReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_SSO_READINESS_READ_MODEL,
      false
    ),
    studentAssignmentsReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_STUDENT_ASSIGNMENTS_READ_MODEL,
      false
    ),
    supportSlaReadModelEnabled: boolEnabled(env.ENABLE_WORKER_SUPPORT_SLA_READ_MODEL, false),
    templateLineageReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_TEMPLATE_LINEAGE_READ_MODEL,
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

function requestIdFor(request: Request): string {
  return request.headers.get("X-Digentra-Request-Id") ?? crypto.randomUUID();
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

function hyperdriveConfigured(env: ApiWorkerBindings): boolean {
  return Boolean(env.HYPERDRIVE?.connectionString?.trim());
}

function uuidFromHex(hex: string): string {
  const normalized = hex.slice(0, 32).padEnd(32, "0").split("");

  normalized[12] = "5";
  normalized[16] = ((parseInt(normalized[16] ?? "0", 16) & 0x3) | 0x8).toString(16);

  const value = normalized.join("");

  return [
    value.slice(0, 8),
    value.slice(8, 12),
    value.slice(12, 16),
    value.slice(16, 20),
    value.slice(20, 32)
  ].join("-");
}

async function workerLegacyIdToUuid(scope: string, legacyId: string | undefined): Promise<string> {
  const input = new TextEncoder().encode(`digentra-classroom:${scope}:${legacyId || "missing"}`);
  const digest = await crypto.subtle.digest("SHA-256", input);
  const hex = [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

  return uuidFromHex(hex);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function boundedNumber(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(min, Math.min(max, value))
    : fallback;
}

function nonNegativeInteger(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.round(value))
    : fallback;
}

function isoTimestamp(value: unknown): string | undefined {
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    return value.toISOString();
  }

  if (typeof value !== "string" || !value.trim()) {
    return undefined;
  }

  const timestamp = Date.parse(value);

  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : undefined;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && Boolean(item.trim()))
    : [];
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

function approvalSubmissionError(
  status: 400 | 401 | 403 | 404 | 409 | 503,
  code: string
): WorkerAuthorizationError {
  return new WorkerAuthorizationError(status, code);
}

function assertApprovalSubmissionKeys(
  value: Record<string, unknown>,
  allowedKeys: ReadonlySet<string>
): void {
  if (Object.keys(value).some((key) => !allowedKeys.has(key))) {
    throw approvalSubmissionInvalidRequest();
  }
}

const approvalSubmissionIdPattern = /^[A-Za-z0-9_.:-]{1,160}$/;
const approvalSubmissionSafeTextPattern =
  /^[^\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]+$/;
const approvalSubmissionBodyKeys = new Set([
  "organizationUnitId",
  "requestType",
  "resource",
  "resourceType",
  "reviewerNote",
  "riskFlags",
  "subject",
  "templateId",
  "templateTitle",
  "templateVersion",
  "templateVersionId",
  "title"
]);
const approvalSubmissionResourceKeys = new Set([
  "answerKey",
  "createdAt",
  "governance",
  "gradeLevel",
  "id",
  "input",
  "questions",
  "resourceType",
  "sections",
  "studentInstructions",
  "subject",
  "subtitle",
  "teacherNote",
  "title",
  "vocabulary"
]);
const approvalSubmissionResourceInputKeys = new Set([
  "colorMode",
  "detailLevel",
  "difficulty",
  "gradeLevel",
  "includeAnswerKey",
  "questionCount",
  "resourceType",
  "subject",
  "topic",
  "visualStyle"
]);
const approvalSubmissionDifficulties = new Set(["easy", "medium", "hard"]);
const approvalSubmissionDetailLevels = new Set(["short", "standard", "detailed"]);
const approvalSubmissionVisualStyles = new Set([
  "clean",
  "kid_friendly",
  "minimal",
  "illustrated",
  "low_ink"
]);
const approvalSubmissionColorModes = new Set(["color", "black_white", "low_ink"]);

function approvalSubmissionText(input: {
  maxLength: number;
  minLength?: number;
  value: unknown;
}): string {
  const value = nonEmptyString(input.value);

  if (
    !value ||
    value.length < (input.minLength ?? 1) ||
    value.length > input.maxLength ||
    !approvalSubmissionSafeTextPattern.test(value)
  ) {
    throw approvalSubmissionInvalidRequest();
  }

  return value;
}

function approvalSubmissionOptionalText(
  value: unknown,
  maxLength: number
): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  return approvalSubmissionText({ maxLength, value });
}

function approvalSubmissionId(value: unknown): string {
  const id = approvalSubmissionText({ maxLength: 160, value });

  if (!approvalSubmissionIdPattern.test(id)) {
    throw approvalSubmissionInvalidRequest();
  }

  return id;
}

function approvalSubmissionOptionalId(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  return approvalSubmissionId(value);
}

function approvalSubmissionSetValue<T extends string>(
  value: unknown,
  allowed: ReadonlySet<T>
): T {
  const candidate = nonEmptyString(value);

  if (!candidate || !allowed.has(candidate as T)) {
    throw approvalSubmissionInvalidRequest();
  }

  return candidate as T;
}

function approvalSubmissionRecordArray(
  value: unknown,
  maxItems: number
): Record<string, unknown>[] | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (!Array.isArray(value) || value.length > maxItems) {
    throw approvalSubmissionInvalidRequest();
  }

  return value.map((item) => {
    if (!isRecord(item)) {
      throw approvalSubmissionInvalidRequest();
    }

    return item;
  });
}

function approvalSubmissionStringList(value: unknown, maxItems: number): string[] {
  if (value === undefined || value === null) {
    return [];
  }

  if (!Array.isArray(value) || value.length > maxItems) {
    throw approvalSubmissionInvalidRequest();
  }

  return value.map((item) =>
    approvalSubmissionText({
      maxLength: 120,
      value: item
    })
  );
}

function approvalSubmissionResourceInput(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) {
    throw approvalSubmissionInvalidRequest();
  }

  assertApprovalSubmissionKeys(value, approvalSubmissionResourceInputKeys);
  const questionCount = value.questionCount;

  if (
    typeof questionCount !== "number" ||
    !Number.isInteger(questionCount) ||
    questionCount < 1 ||
    questionCount > 30 ||
    typeof value.includeAnswerKey !== "boolean"
  ) {
    throw approvalSubmissionInvalidRequest();
  }

  return {
    colorMode: approvalSubmissionSetValue(value.colorMode, approvalSubmissionColorModes),
    detailLevel: approvalSubmissionSetValue(value.detailLevel, approvalSubmissionDetailLevels),
    difficulty: approvalSubmissionSetValue(value.difficulty, approvalSubmissionDifficulties),
    gradeLevel: approvalSubmissionText({ maxLength: 80, value: value.gradeLevel }),
    includeAnswerKey: value.includeAnswerKey,
    questionCount,
    resourceType: approvalSubmissionSetValue(value.resourceType, approvalSubmissionResourceTypes),
    subject: approvalSubmissionSetValue(value.subject, approvalSubmissionSubjects),
    topic: approvalSubmissionText({ maxLength: 1000, minLength: 3, value: value.topic }),
    visualStyle: approvalSubmissionSetValue(value.visualStyle, approvalSubmissionVisualStyles)
  };
}

function approvalSubmissionGeneratedResource(value: unknown): GeneratedResource {
  if (!isRecord(value)) {
    throw approvalSubmissionInvalidRequest();
  }

  assertApprovalSubmissionKeys(value, approvalSubmissionResourceKeys);
  const createdAt = isoTimestamp(value.createdAt);
  const createdAtMs = timestampMs(createdAt);

  if (!createdAt || createdAtMs === undefined || createdAtMs > Date.now() + 300_000) {
    throw approvalSubmissionInvalidRequest();
  }

  const input = approvalSubmissionResourceInput(value.input);
  const resourceType = approvalSubmissionSetValue(value.resourceType, approvalSubmissionResourceTypes);
  const subject = approvalSubmissionSetValue(value.subject, approvalSubmissionSubjects);

  if (input.resourceType !== resourceType || input.subject !== subject) {
    throw approvalSubmissionInvalidRequest();
  }

  const governance = value.governance;
  if (governance !== undefined && governance !== null && !isRecord(governance)) {
    throw approvalSubmissionInvalidRequest();
  }

  return {
    ...(approvalSubmissionRecordArray(value.answerKey, 80)
      ? { answerKey: approvalSubmissionRecordArray(value.answerKey, 80) }
      : {}),
    createdAt,
    ...(governance ? { governance } : {}),
    gradeLevel: approvalSubmissionText({ maxLength: 80, value: value.gradeLevel }),
    id: approvalSubmissionId(value.id),
    input,
    ...(approvalSubmissionRecordArray(value.questions, 80)
      ? { questions: approvalSubmissionRecordArray(value.questions, 80) }
      : {}),
    resourceType,
    sections: approvalSubmissionRecordArray(value.sections, 100) ?? [],
    ...(approvalSubmissionOptionalText(value.studentInstructions, 2000)
      ? { studentInstructions: approvalSubmissionOptionalText(value.studentInstructions, 2000) }
      : {}),
    subject,
    ...(approvalSubmissionOptionalText(value.subtitle, 180)
      ? { subtitle: approvalSubmissionOptionalText(value.subtitle, 180) }
      : {}),
    ...(approvalSubmissionOptionalText(value.teacherNote, 2000)
      ? { teacherNote: approvalSubmissionOptionalText(value.teacherNote, 2000) }
      : {}),
    title: approvalSubmissionText({ maxLength: 180, value: value.title }),
    ...(approvalSubmissionRecordArray(value.vocabulary, 100)
      ? { vocabulary: approvalSubmissionRecordArray(value.vocabulary, 100) }
      : {})
  };
}

async function approvalSubmissionInputFromRequest(
  request: Request
): Promise<WorkerApprovalSubmissionInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 65_536) {
    throw approvalSubmissionInvalidRequest();
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw approvalSubmissionInvalidRequest();
  }

  const rawBody = await request.text();

  if (rawBody.length > 65_536) {
    throw approvalSubmissionInvalidRequest();
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw approvalSubmissionInvalidRequest();
  }

  if (!isRecord(parsed)) {
    throw approvalSubmissionInvalidRequest();
  }

  assertApprovalSubmissionKeys(parsed, approvalSubmissionBodyKeys);
  const requestType = parsed.requestType === undefined
    ? "resource"
    : approvalSubmissionSetValue(parsed.requestType, approvalSubmissionRequestTypes);
  const resource = approvalSubmissionGeneratedResource(parsed.resource);
  const resourceType = approvalSubmissionSetValue(
    parsed.resourceType,
    approvalSubmissionResourceTypes
  );
  const subject = approvalSubmissionSetValue(parsed.subject, approvalSubmissionSubjects);
  const templateVersion = parsed.templateVersion;

  if (resource.resourceType !== resourceType || resource.subject !== subject) {
    throw approvalSubmissionInvalidRequest();
  }

  if (
    templateVersion !== undefined &&
    (typeof templateVersion !== "number" ||
      !Number.isInteger(templateVersion) ||
      templateVersion < 1 ||
      templateVersion > 100_000)
  ) {
    throw approvalSubmissionInvalidRequest();
  }

  const input: WorkerApprovalSubmissionInput = {
    ...(approvalSubmissionOptionalId(parsed.organizationUnitId)
      ? { organizationUnitId: approvalSubmissionOptionalId(parsed.organizationUnitId) }
      : {}),
    requestType,
    resource,
    resourceType,
    ...(approvalSubmissionOptionalText(parsed.reviewerNote, 500)
      ? { reviewerNote: approvalSubmissionOptionalText(parsed.reviewerNote, 500) }
      : {}),
    riskFlags: approvalSubmissionStringList(parsed.riskFlags, 12),
    subject,
    ...(approvalSubmissionOptionalId(parsed.templateId)
      ? { templateId: approvalSubmissionOptionalId(parsed.templateId) }
      : {}),
    ...(approvalSubmissionOptionalText(parsed.templateTitle, 120)
      ? { templateTitle: approvalSubmissionOptionalText(parsed.templateTitle, 120) }
      : {}),
    ...(templateVersion ? { templateVersion } : {}),
    ...(approvalSubmissionOptionalId(parsed.templateVersionId)
      ? { templateVersionId: approvalSubmissionOptionalId(parsed.templateVersionId) }
      : {}),
    title: approvalSubmissionText({ maxLength: 120, value: parsed.title })
  };

  if (
    input.requestType === "template_version" &&
    (!input.templateId || !input.templateVersion || !input.templateVersionId)
  ) {
    throw approvalSubmissionInvalidRequest();
  }

  return input;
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

const workerPathParamPattern = /^[A-Za-z0-9_.:-]{1,160}$/;

function workerPathParam(value: string | undefined): string {
  const trimmed = value?.trim() ?? "";

  if (!workerPathParamPattern.test(trimmed)) {
    throw new WorkerAuthorizationError(400, "invalid_path_parameter");
  }

  return trimmed;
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

function aiModelProviderDefaults(providerKey: EnterpriseAiProviderKey): {
  baseUrl: string;
  config: Record<string, unknown>;
  displayName: string;
} {
  if (providerKey === "fal") {
    return {
      baseUrl: "https://fal.ai",
      config: { recommendedMode: "queue", secretEnv: "FAL_KEY" },
      displayName: "fal.ai"
    };
  }

  if (providerKey === "google") {
    return {
      baseUrl: "https://generativelanguage.googleapis.com",
      config: { secretEnv: "GOOGLE_GENERATIVE_AI_API_KEY" },
      displayName: "Google Generative AI"
    };
  }

  return {
    baseUrl: "https://api.openai.com",
    config: { secretEnv: "OPENAI_API_KEY" },
    displayName: "OpenAI"
  };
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
    !enterpriseAiModelConfigStatuses.has(candidate as EnterpriseAiModelConfigStatus)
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

function canonicalOperationalRecordPayload(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalOperationalRecordPayload).join(",")}]`;
  }

  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;

    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalOperationalRecordPayload(record[key])}`)
      .join(",")}}`;
  }

  return value === undefined ? "null" : JSON.stringify(value);
}

async function operationalRecordPayloadDigest(value: unknown): Promise<string> {
  return sha256Hex(canonicalOperationalRecordPayload(value));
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

function decodeCookieValue(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return "";
  }
}

function enterpriseSessionTokenFromCookie(request: Request): string | undefined {
  const cookieHeader = request.headers.get("Cookie");

  if (!cookieHeader) {
    return undefined;
  }

  for (const cookie of cookieHeader.split(";")) {
    const [name, ...valueParts] = cookie.trim().split("=");

    if (name !== enterpriseSessionTokenCookieName) {
      continue;
    }

    const value = decodeCookieValue(valueParts.join("=")).trim();

    return value || undefined;
  }

  return undefined;
}

function sanitizedEnterpriseSessionProof(value: string | undefined): string | undefined {
  const trimmed = value?.trim();

  if (!trimmed) {
    return undefined;
  }

  if (
    trimmed.length > enterpriseSessionProofMaxLength ||
    !enterpriseSessionProofPattern.test(trimmed)
  ) {
    throw new WorkerAuthorizationError(401, "enterprise_session_invalid");
  }

  return trimmed;
}

function requestSessionProof(request: Request): string | undefined {
  const explicitProof = sanitizedEnterpriseSessionProof(
    request.headers.get("X-Digentra-Session-Token") ?? undefined
  );

  if (explicitProof) {
    return explicitProof;
  }

  const cookieProof = sanitizedEnterpriseSessionProof(enterpriseSessionTokenFromCookie(request));

  if (cookieProof) {
    return cookieProof;
  }

  const authorization = request.headers.get("Authorization")?.trim();
  const bearerMatch = authorization?.match(/^Bearer\s+(.+)$/i);

  return sanitizedEnterpriseSessionProof(bearerMatch?.[1]);
}

function requestMetricsToken(request: Request): string | undefined {
  const authorization = request.headers.get("Authorization")?.trim();
  const bearerMatch = authorization?.match(/^Bearer\s+(.+)$/i);

  return nonEmptyString(bearerMatch?.[1]) ??
    nonEmptyString(request.headers.get("X-Digentra-Metrics-Token"));
}

async function timingSafeTokenMatch(
  provided: string | undefined,
  expected: string | undefined
): Promise<boolean> {
  if (!provided || !expected) {
    return false;
  }

  const encoder = new TextEncoder();
  const providedDigest = encoder.encode(await sha256Hex(provided));
  const expectedDigest = encoder.encode(await sha256Hex(expected));
  const subtle = crypto.subtle as SubtleCrypto & {
    timingSafeEqual?(
      left: ArrayBuffer | ArrayBufferView,
      right: ArrayBuffer | ArrayBufferView
    ): boolean;
  };

  if (typeof subtle.timingSafeEqual === "function") {
    return subtle.timingSafeEqual(providedDigest, expectedDigest);
  }

  let diff = providedDigest.length ^ expectedDigest.length;

  for (let index = 0; index < Math.max(providedDigest.length, expectedDigest.length); index += 1) {
    diff |= (providedDigest[index] ?? 0) ^ (expectedDigest[index] ?? 0);
  }

  return diff === 0;
}

async function unauthorizedMetricsResponse(
  c: ApiWorkerHonoContext
): Promise<Response | undefined> {
  const config = c.get("config");

  if (!config.isProduction) {
    return undefined;
  }

  if (!config.metricsAccessToken) {
    return c.json(
      {
        error: "metrics_access_token_not_configured",
        ok: false,
        service: serviceName
      },
      503
    );
  }

  if (await timingSafeTokenMatch(requestMetricsToken(c.req.raw), config.metricsAccessToken)) {
    return undefined;
  }

  c.header("WWW-Authenticate", 'Bearer realm="digentra-metrics"');

  return c.json(
    {
      error: "Metrics access token is required.",
      ok: false
    },
    401
  );
}

function base64UrlJsonPayload(value: string): unknown {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));

  return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
}

function workerSessionTokenPayload(token: string): WorkerSessionTokenPayload | undefined {
  const [version, encodedPayload, signature, extra] = token.trim().split(".");

  if (version !== "dst1" || !encodedPayload || !signature || extra !== undefined) {
    return undefined;
  }

  try {
    const decoded = base64UrlJsonPayload(encodedPayload);

    if (!isRecord(decoded)) {
      return undefined;
    }

    if (
      decoded.version !== 1 ||
      typeof decoded.audience !== "string" ||
      typeof decoded.sessionId !== "string" ||
      typeof decoded.tokenId !== "string" ||
      !enterpriseSessionTokenIdPattern.test(decoded.tokenId) ||
      typeof decoded.userId !== "string" ||
      typeof decoded.expiresAt !== "string" ||
      (decoded.tenantId !== undefined && typeof decoded.tenantId !== "string") ||
      (decoded.createdAt !== undefined && typeof decoded.createdAt !== "string")
    ) {
      return undefined;
    }

    return decoded as WorkerSessionTokenPayload;
  } catch {
    return undefined;
  }
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));

  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function workerSessionTokenHash(token: string): Promise<string> {
  return `sha256:${await sha256Hex(token.trim())}`;
}

function timestampMs(value: unknown): number | undefined {
  const parsed = typeof value === "string" || value instanceof Date ? Date.parse(String(value)) : NaN;

  return Number.isFinite(parsed) ? parsed : undefined;
}

function stringArrayFromPg(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && Boolean(item.trim()))
    : [];
}

function sessionAuthorityFromQueryRow(row: QueryResultRow): WorkerSessionAuthority | undefined {
  const authority = row as WorkerSessionAuthorityRow;
  const expiresAt = isoTimestamp(authority.expires_at);
  const roles = stringArrayFromPg(authority.roles);
  const externalKey = nonEmptyString(authority.external_key);
  const organizationUnitId = nonEmptyString(authority.user_organization_unit_external_key);
  const organizationUnitName = nonEmptyString(authority.user_organization_unit_name);
  const userExternalKey = nonEmptyString(authority.user_external_key);
  const userName = nonEmptyString(authority.user_name);
  const userUuid = nonEmptyString(authority.user_id);

  if (
    authority.status !== "active" ||
    authority.user_status !== "active" ||
    authority.revoked_at !== null ||
    !authority.token_hash ||
    !externalKey ||
    !userExternalKey ||
    !userName ||
    !userUuid ||
    !expiresAt ||
    roles.length === 0 ||
    (timestampMs(expiresAt) ?? 0) <= Date.now()
  ) {
    return undefined;
  }

  return {
    expiresAt,
    externalKey,
    ...(organizationUnitId ? { organizationUnitId } : {}),
    ...(organizationUnitName ? { organizationUnitName } : {}),
    roles,
    userExternalKey,
    userName,
    userUuid
  };
}

function assertTokenMatchesSessionAuthority(input: {
  audience: string;
  authority: WorkerSessionAuthority;
  payload: WorkerSessionTokenPayload | undefined;
  tenantExternalKey: string;
}) {
  const payloadExpiresAtMs = timestampMs(input.payload?.expiresAt);
  const authorityExpiresAtMs = timestampMs(input.authority.expiresAt);

  if (
    !input.payload ||
    input.payload.audience !== input.audience ||
    input.payload.sessionId !== input.authority.externalKey ||
    input.payload.userId !== input.authority.userExternalKey ||
    input.payload.tenantId !== input.tenantExternalKey ||
    !payloadExpiresAtMs ||
    !authorityExpiresAtMs ||
    payloadExpiresAtMs !== authorityExpiresAtMs ||
    payloadExpiresAtMs <= Date.now()
  ) {
    throw new WorkerAuthorizationError(401, "enterprise_session_invalid");
  }
}

async function readWorkerSessionAuthority(input: {
  client: PostgresClientLike;
  sessionTokenHash: string;
  tenantUuid: string;
}): Promise<WorkerSessionAuthority> {
  const result = await input.client.query(workerSessionAuthoritySql, [
    input.tenantUuid,
    input.sessionTokenHash
  ]);
  const authority = result.rows[0] ? sessionAuthorityFromQueryRow(result.rows[0]) : undefined;

  if (!authority) {
    throw new WorkerAuthorizationError(401, "enterprise_session_invalid");
  }

  return authority;
}

async function assertWorkerPermission(input: {
  client: PostgresClientLike;
  permission: string;
  roles: string[];
  tenantUuid: string;
}): Promise<void> {
  const result = await input.client.query(workerRolePermissionSql, [
    input.tenantUuid,
    input.roles,
    input.permission
  ]);
  const allowed = result.rows[0]?.allowed === true;

  if (!allowed) {
    throw new WorkerAuthorizationError(403, "enterprise_permission_denied");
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

function sessionPolicyExceptionDueHours(riskLevel: SessionPolicyExceptionRiskLevel): number {
  if (riskLevel === "critical") {
    return 4;
  }

  return riskLevel === "high" ? 12 : 24;
}

function sessionPolicyExceptionTtlHours(input: {
  privileged: boolean;
  riskLevel: SessionPolicyExceptionRiskLevel;
}): number {
  if (input.privileged || input.riskLevel === "critical") {
    return 8;
  }

  return input.riskLevel === "high" ? 24 : 48;
}

function sessionPolicyExceptionPriority(
  riskLevel: SessionPolicyExceptionRiskLevel
): ReviewTaskPriority {
  return riskLevel === "critical" ? "urgent" : riskLevel === "high" ? "high" : "normal";
}

function sessionPolicyExceptionSeverity(
  riskLevel: SessionPolicyExceptionRiskLevel
): "critical" | "warning" {
  return riskLevel === "critical" ? "critical" : "warning";
}

function sessionPolicyExceptionError(
  status: 400 | 401 | 403 | 404 | 409 | 503,
  code: string
): WorkerAuthorizationError {
  return new WorkerAuthorizationError(status, code);
}

function sessionPolicyExceptionApprovalPayloadError(): Error {
  return new Error("invalid_session_policy_exception_approval_payload");
}

function sessionPolicyExceptionApprovalString(
  payload: Record<string, unknown>,
  key: keyof SessionPolicyExceptionApproval
): string {
  const value = nonEmptyString(payload[key]);

  if (!value) {
    throw sessionPolicyExceptionApprovalPayloadError();
  }

  return value;
}

function sessionPolicyExceptionApprovalBoolean(
  payload: Record<string, unknown>,
  key: keyof SessionPolicyExceptionApproval
): boolean {
  const value = payload[key];

  if (typeof value !== "boolean") {
    throw sessionPolicyExceptionApprovalPayloadError();
  }

  return value;
}

function sessionPolicyExceptionApprovalRiskLevel(
  value: unknown
): SessionPolicyExceptionRiskLevel {
  const candidate = nonEmptyString(value);

  if (candidate === "medium" || candidate === "high" || candidate === "critical") {
    return candidate;
  }

  throw sessionPolicyExceptionApprovalPayloadError();
}

function sessionPolicyExceptionApprovalStatusValue(
  value: unknown
): SessionPolicyExceptionApprovalStatus {
  const candidate = nonEmptyString(value);

  if (
    candidate &&
    sessionPolicyExceptionApprovalStatuses.has(candidate as SessionPolicyExceptionApprovalStatus)
  ) {
    return candidate as SessionPolicyExceptionApprovalStatus;
  }

  throw sessionPolicyExceptionApprovalPayloadError();
}

function sessionPolicyExceptionApprovalBoundedInteger(
  value: unknown,
  min: number,
  max: number
): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw sessionPolicyExceptionApprovalPayloadError();
  }

  return value;
}

async function sessionPolicyExceptionApprovalFromOperationalRow(input: {
  approvalId: string;
  row: OperationalRecordDigestRow;
  tenantExternalKey: string;
}): Promise<SessionPolicyExceptionApproval> {
  await assertOperationalRecordPayloadDigest(input.row);

  if (input.row.record_type !== "session_policy_exception_approval" || !isRecord(input.row.payload)) {
    throw sessionPolicyExceptionApprovalPayloadError();
  }

  const payload = input.row.payload;
  const id = sessionPolicyExceptionApprovalString(payload, "id");
  const tenantId = sessionPolicyExceptionApprovalString(payload, "tenantId");
  const status = sessionPolicyExceptionApprovalStatusValue(payload.status ?? input.row.status);
  const createdAt = isoTimestamp(payload.createdAt);
  const reviewDueAt = isoTimestamp(payload.reviewDueAt);
  const exceptionExpiresAt = isoTimestamp(payload.exceptionExpiresAt);
  const reviewedAt = isoTimestamp(payload.reviewedAt);
  const createdAtMs = timestampMs(createdAt);
  const reviewDueAtMs = timestampMs(reviewDueAt);
  const exceptionExpiresAtMs = timestampMs(exceptionExpiresAt);
  const reviewedAtMs = timestampMs(reviewedAt);
  const riskScore = sessionPolicyExceptionApprovalBoundedInteger(payload.riskScore, 0, 100);
  const exceptionTtlHours = sessionPolicyExceptionApprovalBoundedInteger(
    payload.exceptionTtlHours,
    1,
    168
  );
  const reasonCodes = stringArray(payload.reasonCodes);

  if (
    id !== input.approvalId ||
    id !== input.row.external_key ||
    tenantId !== input.tenantExternalKey ||
    input.row.status !== status ||
    !createdAt ||
    !reviewDueAt ||
    createdAtMs === undefined ||
    reviewDueAtMs === undefined ||
    createdAtMs > Date.now() + 300_000 ||
    reviewDueAtMs < createdAtMs ||
    reasonCodes.length === 0 ||
    (status !== "pending" && (!reviewedAt || reviewedAtMs === undefined)) ||
    (status === "approved" && (!exceptionExpiresAt || exceptionExpiresAtMs === undefined)) ||
    (exceptionExpiresAtMs !== undefined && exceptionExpiresAtMs < createdAtMs)
  ) {
    throw sessionPolicyExceptionApprovalPayloadError();
  }

  return {
    createdAt,
    deviceName: sessionPolicyExceptionApprovalString(payload, "deviceName"),
    ...(exceptionExpiresAt ? { exceptionExpiresAt } : {}),
    exceptionTtlHours,
    id,
    ipAddress: sessionPolicyExceptionApprovalString(payload, "ipAddress"),
    mobileRecoveryRequired: sessionPolicyExceptionApprovalBoolean(payload, "mobileRecoveryRequired"),
    privilegedSession: sessionPolicyExceptionApprovalBoolean(payload, "privilegedSession"),
    reasonCodes,
    recommendedAction: sessionPolicyExceptionApprovalString(payload, "recommendedAction"),
    requestedById: sessionPolicyExceptionApprovalString(payload, "requestedById"),
    requestedByName: sessionPolicyExceptionApprovalString(payload, "requestedByName"),
    reviewDueAt,
    ...(reviewedAt ? { reviewedAt } : {}),
    ...(nonEmptyString(payload.reviewedById)
      ? { reviewedById: nonEmptyString(payload.reviewedById) }
      : {}),
    ...(nonEmptyString(payload.reviewedByName)
      ? { reviewedByName: nonEmptyString(payload.reviewedByName) }
      : {}),
    ...(nonEmptyString(payload.reviewerNote)
      ? { reviewerNote: nonEmptyString(payload.reviewerNote) }
      : {}),
    riskLevel: sessionPolicyExceptionApprovalRiskLevel(payload.riskLevel),
    riskScore,
    sessionId: sessionPolicyExceptionApprovalString(payload, "sessionId"),
    status,
    tenantId,
    userId: sessionPolicyExceptionApprovalString(payload, "userId"),
    userName: sessionPolicyExceptionApprovalString(payload, "userName")
  };
}

async function workerOperationalRecordDatabaseId(
  recordType: string,
  externalKey: string
): Promise<string> {
  return workerLegacyIdToUuid("enterprise_operational_record", `${recordType}:${externalKey}`);
}

async function upsertWorkerOperationalRecord(input: {
  client: PostgresClientLike;
  record: WorkerOperationalRecordWrite;
  tenantUuid: string;
}): Promise<void> {
  assertNoOutboxSecretFields(input.record.payload, () =>
    sessionPolicyExceptionError(400, "invalid_operational_record_payload")
  );

  await input.client.query(workerOperationalRecordUpsertSql, [
    await workerOperationalRecordDatabaseId(input.record.recordType, input.record.externalKey),
    input.tenantUuid,
    input.record.externalKey,
    input.record.recordType,
    input.record.status ?? null,
    input.record.title ?? input.record.externalKey,
    input.record.severity ?? null,
    null,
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

async function buildWorkerSessionPolicyExceptionApprovalArtifacts(input: {
  authority: WorkerSessionAuthority;
  now: Date;
  requestId: string;
  reviewerNote?: string;
  session: EnterpriseSession;
  tenantExternalKey: string;
}): Promise<{
  approval: SessionPolicyExceptionApproval;
  notification: WorkerOperationalRecordWrite;
  task: WorkerOperationalRecordWrite;
}> {
  if (!input.session.ipAddress) {
    throw sessionPolicyExceptionError(409, "session_policy_exception_session_ip_required");
  }

  const nowIso = input.now.toISOString();
  const nowMs = input.now.getTime();
  const assessment = buildEnterpriseSessionRiskAssessment(input.session, nowMs);

  if (assessment.reasonCodes.includes("expired_session")) {
    throw sessionPolicyExceptionError(409, "session_policy_exception_expired_session");
  }

  if (assessment.riskLevel === "low") {
    throw sessionPolicyExceptionError(409, "session_policy_exception_not_required");
  }

  const riskLevel = assessment.riskLevel as SessionPolicyExceptionRiskLevel;
  const privileged = input.session.roles.some((role) => role !== "student");
  const dueHours = sessionPolicyExceptionDueHours(riskLevel);
  const exceptionTtlHours = sessionPolicyExceptionTtlHours({
    privileged,
    riskLevel
  });
  const reviewDueAt = new Date(nowMs + dueHours * 60 * 60 * 1000).toISOString();
  const mobileRecoveryRequired =
    privileged || riskLevel === "critical" || assessment.reasonCodes.includes("reauth_due");
  const approvalHash = await sha256Hex([
    input.tenantExternalKey,
    input.session.id,
    input.authority.userExternalKey,
    input.requestId,
    nowIso
  ].join(":"));
  const approvalId = `session_policy_exception_${approvalHash.slice(0, 32)}`;
  const reviewerNote = input.reviewerNote?.trim() || undefined;
  const approval: SessionPolicyExceptionApproval = {
    createdAt: nowIso,
    deviceName: assessment.deviceName,
    exceptionTtlHours,
    id: approvalId,
    ipAddress: input.session.ipAddress,
    mobileRecoveryRequired,
    privilegedSession: privileged,
    reasonCodes: assessment.reasonCodes,
    recommendedAction: assessment.recommendedAction,
    requestedById: input.authority.userExternalKey,
    requestedByName: input.authority.userName,
    reviewDueAt,
    ...(reviewerNote ? { reviewerNote } : {}),
    riskLevel,
    riskScore: assessment.riskScore,
    sessionId: input.session.id,
    status: "pending",
    tenantId: input.tenantExternalKey,
    userId: input.session.userId,
    userName: input.session.userName
  };
  const priority = sessionPolicyExceptionPriority(riskLevel);
  const taskId = `task_${approvalId}`;
  const notificationId = `notification_${approvalId}`;
  const taskPayload: Record<string, unknown> = {
    approvalId,
    approvalRequestType: "session_policy_exception",
    assignedRole: privileged ? "owner" : "school_admin",
    createdAt: nowIso,
    dueAt: reviewDueAt,
    escalationNote: privileged
      ? "Privileged session anomaly requires owner review, mobile recovery, and short-lived exception expiry."
      : riskLevel === "critical"
        ? "Critical session risk requires security owner approval or session revocation."
        : "Review the device trust exception before the next access attestation.",
    id: taskId,
    notificationId,
    priority,
    slaHours: dueHours,
    status: "open",
    taskType: "session_policy_exception_approval",
    tenantId: input.tenantExternalKey,
    title: `${privileged ? "Privileged" : "Session"} policy exception review for ${input.session.userName}`
  };
  const notificationPayload: Record<string, unknown> = {
    category: "security",
    createdAt: nowIso,
    entityId: taskId,
    entityType: "review_task",
    id: notificationId,
    message: privileged
      ? `${input.session.userName} has a privileged session anomaly; require owner approval, mobile recovery, and an ${exceptionTtlHours}-hour exception expiry review.`
      : `${input.session.userName} has ${assessment.reasonCodes.join(", ")} and needs a security owner approval decision before the ${exceptionTtlHours}-hour expiry window.`,
    severity: sessionPolicyExceptionSeverity(riskLevel),
    status: "unread",
    tenantId: input.tenantExternalKey,
    title: privileged
      ? "Privileged session anomaly requires approval"
      : "Session policy exception requires approval"
  };

  return {
    approval,
    notification: {
      externalKey: notificationId,
      occurredAt: nowIso,
      orderIndex: 2,
      payload: notificationPayload,
      recordType: "admin_notification",
      relatedEntityId: taskId,
      relatedEntityType: "review_task",
      severity: String(notificationPayload.severity),
      status: "unread",
      title: String(notificationPayload.title)
    },
    task: {
      dueAt: reviewDueAt,
      externalKey: taskId,
      occurredAt: nowIso,
      orderIndex: 1,
      payload: taskPayload,
      recordType: "review_task",
      relatedEntityId: approvalId,
      status: "open",
      title: String(taskPayload.title),
      severity: priority
    }
  };
}

function buildWorkerSessionPolicyExceptionStatusArtifacts(input: {
  approval: SessionPolicyExceptionApproval;
  authority: WorkerSessionAuthority;
  now: Date;
  reviewerNote?: string;
  status: Exclude<SessionPolicyExceptionApprovalStatus, "pending">;
}): {
  approval: SessionPolicyExceptionApproval;
  notification: WorkerOperationalRecordWrite;
  task: WorkerOperationalRecordWrite;
} {
  if (input.approval.status !== "pending") {
    throw sessionPolicyExceptionError(409, "session_policy_exception_approval_already_reviewed");
  }

  const nowIso = input.now.toISOString();
  const nowMs = input.now.getTime();
  const reviewerNote = input.reviewerNote?.trim() || input.approval.reviewerNote;
  const exceptionExpiresAt =
    input.status === "approved"
      ? new Date(nowMs + input.approval.exceptionTtlHours * 60 * 60 * 1000).toISOString()
      : input.approval.exceptionExpiresAt;
  const nextApproval: SessionPolicyExceptionApproval = {
    ...input.approval,
    ...(exceptionExpiresAt ? { exceptionExpiresAt } : {}),
    reviewedAt: nowIso,
    reviewedById: input.authority.userExternalKey,
    reviewedByName: input.authority.userName,
    ...(reviewerNote ? { reviewerNote } : {}),
    status: input.status
  };
  const taskId = `task_${input.approval.id}`;
  const notificationId = `notification_${input.approval.id}`;
  const priority = sessionPolicyExceptionPriority(input.approval.riskLevel);
  const dueHours = sessionPolicyExceptionDueHours(input.approval.riskLevel);
  const taskPayload: Record<string, unknown> = {
    approvalId: input.approval.id,
    approvalRequestType: "session_policy_exception",
    assignedRole: input.approval.privilegedSession ? "owner" : "school_admin",
    completedAt: nowIso,
    completedById: input.authority.userExternalKey,
    completedByName: input.authority.userName,
    createdAt: input.approval.createdAt,
    dueAt: input.approval.reviewDueAt,
    escalationNote: input.approval.privilegedSession
      ? "Privileged session anomaly requires owner review, mobile recovery, and short-lived exception expiry."
      : input.approval.riskLevel === "critical"
        ? "Critical session risk requires security owner approval or session revocation."
        : "Review the device trust exception before the next access attestation.",
    id: taskId,
    notificationId,
    priority,
    slaHours: dueHours,
    status: "completed",
    taskType: "session_policy_exception_approval",
    tenantId: input.approval.tenantId,
    title: `${input.approval.privilegedSession ? "Privileged" : "Session"} policy exception review for ${input.approval.userName}`
  };
  const notificationPayload: Record<string, unknown> = {
    category: "security",
    createdAt: input.approval.createdAt,
    entityId: taskId,
    entityType: "review_task",
    id: notificationId,
    message: input.approval.privilegedSession
      ? `${input.approval.userName} has a privileged session anomaly; require owner approval, mobile recovery, and an ${input.approval.exceptionTtlHours}-hour exception expiry review.`
      : `${input.approval.userName} has ${input.approval.reasonCodes.join(", ")} and needs a security owner approval decision before the ${input.approval.exceptionTtlHours}-hour expiry window.`,
    readAt: nowIso,
    resolvedAt: nowIso,
    severity: sessionPolicyExceptionSeverity(input.approval.riskLevel),
    status: "resolved",
    tenantId: input.approval.tenantId,
    title: input.approval.privilegedSession
      ? "Privileged session anomaly review completed"
      : "Session policy exception review completed"
  };

  return {
    approval: nextApproval,
    notification: {
      completedAt: nowIso,
      externalKey: notificationId,
      occurredAt: input.approval.createdAt,
      orderIndex: 2,
      payload: notificationPayload,
      recordType: "admin_notification",
      relatedEntityId: taskId,
      relatedEntityType: "review_task",
      severity: String(notificationPayload.severity),
      status: "resolved",
      title: String(notificationPayload.title)
    },
    task: {
      completedAt: nowIso,
      dueAt: input.approval.reviewDueAt,
      externalKey: taskId,
      occurredAt: input.approval.createdAt,
      orderIndex: 1,
      payload: taskPayload,
      recordType: "review_task",
      relatedEntityId: input.approval.id,
      relatedEntityType: null,
      severity: input.approval.riskLevel,
      status: "completed",
      title: String(taskPayload.title)
    }
  };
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

function approvalSubmissionGovernance(input: WorkerApprovalSubmissionInput): Record<string, unknown> | undefined {
  return isRecord(input.resource.governance) ? input.resource.governance : undefined;
}

function approvalSubmissionSafetyReviewFlags(input: WorkerApprovalSubmissionInput): string[] {
  const governance = approvalSubmissionGovernance(input);
  const flags = Array.isArray(governance?.flags) ? governance.flags : [];
  const flagMessages = flags
    .map((flag) => isRecord(flag) ? nonEmptyString(flag.message) : undefined)
    .filter((message): message is string => Boolean(message));
  const status = nonEmptyString(governance?.status);
  const riskLevel = nonEmptyString(governance?.riskLevel);
  const safetyFlags = [...flagMessages];

  if (status === "needs_review") {
    safetyFlags.push("AI safety evaluation requires curriculum review.");
  }

  if (status === "blocked") {
    safetyFlags.push("AI safety evaluation blocked this resource.");
  }

  if (riskLevel === "high") {
    safetyFlags.push("AI safety evaluation marked this resource high risk.");
  }

  return Array.from(new Set(safetyFlags));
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

function buildWorkerApprovalSubmissionArtifacts(input: {
  authority: WorkerSessionAuthority;
  now: Date;
  organizationUnitId?: string;
  organizationUnitName?: string;
  request: WorkerApprovalSubmissionInput;
  tenantExternalKey: string;
}): {
  approval: WorkerApprovalRequest;
  notification: WorkerOperationalRecordWrite;
  task: WorkerOperationalRecordWrite;
} {
  const nowIso = input.now.toISOString();
  const approvalId = `approval_${input.now.getTime()}_${crypto.randomUUID().slice(0, 8)}`;
  const riskFlags = Array.from(
    new Set([
      ...(input.request.riskFlags.length
        ? input.request.riskFlags
        : ["Teacher submitted for curriculum review"]),
      ...approvalSubmissionSafetyReviewFlags(input.request)
    ])
  );
  const approval: WorkerApprovalRequest = {
    id: approvalId,
    ...(input.organizationUnitId ? { organizationUnitId: input.organizationUnitId } : {}),
    ...(input.organizationUnitName ? { organizationUnitName: input.organizationUnitName } : {}),
    requestType: input.request.requestType,
    requesterId: input.authority.userExternalKey,
    requesterName: input.authority.userName,
    resource: input.request.resource,
    resourceType: input.request.resourceType,
    riskFlags,
    status: "pending",
    subject: input.request.subject,
    submittedAt: nowIso,
    ...(input.request.templateId ? { templateId: input.request.templateId } : {}),
    ...(input.request.templateTitle ? { templateTitle: input.request.templateTitle } : {}),
    ...(input.request.templateVersion ? { templateVersion: input.request.templateVersion } : {}),
    ...(input.request.templateVersionId ? { templateVersionId: input.request.templateVersionId } : {}),
    tenantId: input.tenantExternalKey,
    title: input.request.title
  };
  const slaHours = approvalSubmissionReviewTaskSlaHours(approval);
  const dueAt = new Date(input.now.getTime() + slaHours * 60 * 60 * 1000).toISOString();
  const priority = approvalSubmissionReviewTaskPriority({
    approval,
    dueAt,
    now: input.now
  });
  const taskId = `task_review_${approval.id}`;
  const notificationId = `notification_review_${approval.id}`;
  const taskPayload: ReviewTask = {
    approvalId: approval.id,
    approvalRequestType: approval.requestType,
    assignedRole: "curriculum_lead",
    createdAt: approval.submittedAt,
    dueAt,
    id: taskId,
    notificationId,
    ...(approval.organizationUnitId ? { organizationUnitId: approval.organizationUnitId } : {}),
    ...(approval.organizationUnitName ? { organizationUnitName: approval.organizationUnitName } : {}),
    priority,
    slaHours,
    ...(approval.templateId ? { sourceTemplateId: approval.templateId } : {}),
    ...(approval.templateVersion ? { sourceTemplateVersion: approval.templateVersion } : {}),
    ...(approval.templateVersionId ? { sourceTemplateVersionId: approval.templateVersionId } : {}),
    status: "open",
    taskType: approval.requestType === "template_version"
      ? "template_version_approval"
      : "resource_approval",
    tenantId: input.tenantExternalKey,
    title: approval.requestType === "template_version"
      ? `Review ${approval.templateTitle ?? approval.title} v${approval.templateVersion ?? "?"}`
      : `Review ${approval.title}`,
    ...(priority === "urgent"
      ? { escalationNote: "SLA is under pressure; assign a curriculum reviewer before the due time." }
      : {})
  };
  const notificationPayload = {
    category: "review_queue",
    createdAt: taskPayload.createdAt,
    entityId: taskPayload.id,
    entityType: "review_task",
    id: notificationId,
    message: `${approval.title} is waiting for ${
      approval.requestType === "template_version" ? "template version" : "resource"
    } review.`,
    severity: approvalSubmissionReviewNotificationSeverity(priority),
    status: "unread",
    tenantId: input.tenantExternalKey,
    title: priority === "urgent"
      ? "Curriculum review SLA needs attention"
      : "Curriculum review queued"
  };

  return {
    approval,
    notification: {
      externalKey: notificationId,
      occurredAt: taskPayload.createdAt,
      orderIndex: 2,
      payload: notificationPayload,
      recordType: "admin_notification",
      relatedEntityId: taskPayload.id,
      relatedEntityType: "review_task",
      severity: notificationPayload.severity,
      status: notificationPayload.status,
      title: notificationPayload.title
    },
    task: {
      dueAt,
      externalKey: taskPayload.id,
      occurredAt: taskPayload.createdAt,
      orderIndex: 1,
      payload: taskPayload,
      recordType: "review_task",
      relatedEntityId: approval.id,
      relatedEntityType: "approval_request",
      severity: priority,
      status: taskPayload.status,
      title: taskPayload.title
    }
  };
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

function rosterImportIssueInvalidPayload(): Error {
  return new Error("invalid_roster_import_issue_operational_payload");
}

function rosterImportIssueStatus(
  value: unknown,
  fallback: unknown
): WorkerRosterImportIssueStatus {
  const candidate = nonEmptyString(value) ?? nonEmptyString(fallback);

  if (!candidate || !rosterImportIssueStatuses.has(candidate as WorkerRosterImportIssueStatus)) {
    throw rosterImportIssueInvalidPayload();
  }

  return candidate as WorkerRosterImportIssueStatus;
}

function rosterImportIssueRowType(value: unknown): WorkerRosterImportIssueRowType {
  const candidate = nonEmptyString(value);

  if (!candidate || !rosterImportIssueRowTypes.has(candidate as WorkerRosterImportIssueRowType)) {
    throw rosterImportIssueInvalidPayload();
  }

  return candidate as WorkerRosterImportIssueRowType;
}

function rosterImportIssueLevel(value: unknown): WorkerRosterImportIssueLevel {
  const candidate = nonEmptyString(value);

  if (!candidate || !rosterImportIssueLevels.has(candidate as WorkerRosterImportIssueLevel)) {
    throw rosterImportIssueInvalidPayload();
  }

  return candidate as WorkerRosterImportIssueLevel;
}

function requiredRosterImportIssueText(value: unknown, maxLength = 240): string {
  const candidate = nonEmptyString(value);

  if (!candidate || candidate.length > maxLength) {
    throw rosterImportIssueInvalidPayload();
  }

  return candidate;
}

function optionalRosterImportIssueText(value: unknown, maxLength = 500): string | undefined {
  const candidate = nonEmptyString(value);

  if (!candidate) {
    return undefined;
  }

  if (candidate.length > maxLength) {
    throw rosterImportIssueInvalidPayload();
  }

  return candidate;
}

function rosterImportIssueTimestamp(value: unknown, fallback?: unknown): string {
  const timestamp = isoTimestamp(value) ?? isoTimestamp(fallback);

  if (!timestamp) {
    throw rosterImportIssueInvalidPayload();
  }

  return timestamp;
}

function rosterImportIssueRowIndex(value: unknown): number {
  const index = typeof value === "number" ? value : Number(value);

  if (!Number.isSafeInteger(index) || index < 0 || index > 1_000_000) {
    throw rosterImportIssueInvalidPayload();
  }

  return index;
}

function rosterImportIssueDetailFromPayload(payload: Record<string, unknown>): WorkerRosterImportIssue {
  return {
    ...(optionalRosterImportIssueText(payload.field, 120)
      ? { field: optionalRosterImportIssueText(payload.field, 120) }
      : {}),
    level: rosterImportIssueLevel(payload.level),
    message: requiredRosterImportIssueText(payload.message, 1000),
    rowIndex: rosterImportIssueRowIndex(payload.rowIndex),
    rowType: rosterImportIssueRowType(payload.rowType)
  };
}

async function rosterImportIssueFromOperationalRow(input: {
  row: RosterImportIssueOperationalRow;
  tenantExternalKey: string;
}): Promise<WorkerRosterImportIssueQueueItem> {
  await assertOperationalRecordPayloadDigest(input.row);

  if (input.row.record_type !== "roster_import_issue" || !isRecord(input.row.payload)) {
    throw rosterImportIssueInvalidPayload();
  }

  const payload = input.row.payload;
  const id = requiredRosterImportIssueText(payload.id);
  const tenantId = requiredRosterImportIssueText(payload.tenantId);

  if (id !== input.row.external_key || tenantId !== input.tenantExternalKey) {
    throw rosterImportIssueInvalidPayload();
  }

  if (!isRecord(payload.issue)) {
    throw rosterImportIssueInvalidPayload();
  }

  const updatedAt = isoTimestamp(payload.updatedAt) ?? isoTimestamp(input.row.updated_at);
  const issue: WorkerRosterImportIssueQueueItem = {
    createdAt: rosterImportIssueTimestamp(payload.createdAt, input.row.updated_at),
    id,
    importRunId: requiredRosterImportIssueText(payload.importRunId),
    issue: rosterImportIssueDetailFromPayload(payload.issue),
    ...(optionalRosterImportIssueText(payload.resolutionNote)
      ? { resolutionNote: optionalRosterImportIssueText(payload.resolutionNote) }
      : {}),
    ...(isoTimestamp(payload.resolvedAt) ? { resolvedAt: isoTimestamp(payload.resolvedAt) } : {}),
    ...(optionalRosterImportIssueText(payload.resolvedByName, 120)
      ? { resolvedByName: optionalRosterImportIssueText(payload.resolvedByName, 120) }
      : {}),
    status: rosterImportIssueStatus(payload.status, input.row.status),
    tenantId,
    ...(updatedAt ? { updatedAt } : {})
  };

  return issue;
}

function applyWorkerRosterImportIssueStatusUpdate(input: {
  actorName: string;
  issue: WorkerRosterImportIssueQueueItem;
  now: string;
  request: WorkerRosterImportIssueStatusInput;
}): WorkerRosterImportIssueQueueItem {
  const { resolutionNote: _resolutionNote, ...issueWithoutResolutionNote } = input.issue;

  return {
    ...issueWithoutResolutionNote,
    ...(input.request.resolutionNote ? { resolutionNote: input.request.resolutionNote } : {}),
    resolvedAt: input.now,
    resolvedByName: input.actorName,
    status: input.request.status,
    updatedAt: input.now
  };
}

function workerRosterImportIssueRecordWrite(input: {
  issue: WorkerRosterImportIssueQueueItem;
  occurredAt: string;
}): WorkerOperationalRecordWrite {
  return {
    externalKey: input.issue.id,
    occurredAt: input.occurredAt,
    orderIndex: 0,
    payload: { ...input.issue },
    recordType: "roster_import_issue",
    relatedEntityId: input.issue.importRunId,
    relatedEntityType: "roster_import",
    severity: input.issue.issue.level,
    status: input.issue.status,
    title: "Roster issue"
  };
}

function rosterImportIssueAuditMetadata(
  request: WorkerRosterImportIssueStatusInput
): Record<string, string | number | boolean | null> {
  return {
    resolutionNote: request.resolutionNote ?? null,
    status: request.status
  };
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

function applyWorkerAdminNotificationStatusUpdate(input: {
  notification: WorkerAdminNotification;
  now: string;
  status: WorkerAdminNotificationStatusInput["status"];
}): WorkerAdminNotification {
  return {
    ...input.notification,
    ...(input.status === "read" ? { readAt: input.notification.readAt ?? input.now } : {}),
    ...(input.status === "resolved" ? { resolvedAt: input.now } : {}),
    status: input.status
  };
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

function adminNotificationAuditMetadata(
  notification: WorkerAdminNotification,
  status: WorkerAdminNotificationStatusInput["status"]
): Record<string, string | number | boolean | null> {
  return {
    category: notification.category,
    severity: notification.severity,
    status
  };
}

async function assertWorkerAnyPermission(input: {
  client: PostgresClientLike;
  permissions: string[];
  roles: string[];
  tenantUuid: string;
}): Promise<void> {
  const result = await input.client.query(workerRoleAnyPermissionSql, [
    input.tenantUuid,
    input.roles,
    input.permissions
  ]);
  const allowed = result.rows[0]?.allowed === true;

  if (!allowed) {
    throw new WorkerAuthorizationError(403, "enterprise_permission_denied");
  }
}

function serviceHealthStatus(value: unknown, fallback: unknown): ServiceHealthStatus {
  const candidate = nonEmptyString(value) ?? nonEmptyString(fallback);

  return candidate && serviceHealthStatuses.has(candidate as ServiceHealthStatus)
    ? (candidate as ServiceHealthStatus)
    : "operational";
}

function serviceHealthPriority(status: ServiceHealthStatus): number {
  if (status === "down") {
    return 4;
  }

  if (status === "degraded") {
    return 3;
  }

  if (status === "maintenance") {
    return 2;
  }

  return 1;
}

function roundServiceMetric(value: number): number {
  return Math.round(value * 100) / 100;
}

function checkFromServiceHealthRow(
  row: ServiceHealthRow,
  tenantExternalKey: string
): ServiceHealthCheck {
  const payload = isRecord(row.payload) ? row.payload : {};
  const status = serviceHealthStatus(payload.status, row.status);
  const name = nonEmptyString(payload.name) ?? row.title ?? row.external_key;

  return {
    action:
      nonEmptyString(payload.action) ??
      (status === "down"
        ? "Open an incident and route ownership to operations."
        : status === "degraded"
          ? "Monitor service health and attach remediation evidence if degradation persists."
          : undefined),
    category: nonEmptyString(payload.category) ?? "core_api",
    checkedAt:
      isoTimestamp(payload.checkedAt) ??
      isoTimestamp(row.updated_at) ??
      new Date().toISOString(),
    evidence: stringArray(payload.evidence),
    id: nonEmptyString(payload.id) ?? row.external_key,
    latencyMs: nonNegativeInteger(payload.latencyMs, 0),
    name,
    ownerRole: nonEmptyString(payload.ownerRole) ?? "owner",
    status,
    tenantId: tenantExternalKey,
    uptimePercent: boundedNumber(payload.uptimePercent, 99.9, 0, 100)
  };
}

function serviceHealthRowFromQueryRow(row: QueryResultRow): ServiceHealthRow {
  return {
    external_key: nonEmptyString(row.external_key) ?? "unknown_service",
    payload: row.payload,
    status: nonEmptyString(row.status) ?? null,
    title: nonEmptyString(row.title) ?? null,
    updated_at: row.updated_at instanceof Date || typeof row.updated_at === "string"
      ? row.updated_at
      : null
  };
}

function buildServiceHealthSummary(checks: ServiceHealthCheck[], tenantExternalKey: string) {
  const sortedChecks = [...checks].sort((first, second) => {
    const priority = serviceHealthPriority(second.status) - serviceHealthPriority(first.status);

    return priority || first.name.localeCompare(second.name);
  });
  const operational = sortedChecks.filter((check) => check.status === "operational").length;
  const degraded = sortedChecks.filter((check) => check.status === "degraded").length;
  const down = sortedChecks.filter((check) => check.status === "down").length;
  const maintenance = sortedChecks.filter((check) => check.status === "maintenance").length;
  const averageUptimePercent = sortedChecks.length
    ? roundServiceMetric(
        sortedChecks.reduce((sum, check) => sum + check.uptimePercent, 0) / sortedChecks.length
      )
    : 100;
  const latencyValues = sortedChecks.map((check) => check.latencyMs).sort((a, b) => a - b);
  const p95Index = latencyValues.length
    ? Math.max(0, Math.ceil(latencyValues.length * 0.95) - 1)
    : 0;
  const status: ServiceHealthStatus =
    down > 0 ? "down" : degraded > 0 ? "degraded" : maintenance > 0 ? "maintenance" : "operational";

  return {
    averageUptimePercent,
    checks: sortedChecks,
    degraded,
    down,
    generatedAt: new Date().toISOString(),
    maintenance,
    operational,
    p95LatencyMs: latencyValues[p95Index] ?? 0,
    recommendedActions: sortedChecks
      .filter((check) => check.status !== "operational")
      .map((check) => check.action ?? `Review ${check.name} health evidence.`)
      .slice(0, 6),
    servicesTotal: sortedChecks.length,
    status,
    tenantId: tenantExternalKey
  };
}

function booleanValue(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function optionalNonNegativeInteger(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.round(value))
    : undefined;
}

function backupRunStatus(value: unknown, fallback: unknown): BackupRunStatus {
  const candidate = nonEmptyString(value) ?? nonEmptyString(fallback);

  return candidate && backupRunStatuses.has(candidate as BackupRunStatus)
    ? (candidate as BackupRunStatus)
    : "completed";
}

function backupScope(value: unknown): BackupScope {
  const candidate = nonEmptyString(value);

  return candidate && backupScopes.has(candidate as BackupScope)
    ? (candidate as BackupScope)
    : "tenant_state";
}

function restoreDrillStatus(value: unknown, fallback: unknown): RestoreDrillStatus {
  const candidate = nonEmptyString(value) ?? nonEmptyString(fallback);

  return candidate && restoreDrillStatuses.has(candidate as RestoreDrillStatus)
    ? (candidate as RestoreDrillStatus)
    : "scheduled";
}

function continuityBackupFromRow(row: ContinuityRow, tenantExternalKey: string): ContinuityBackupRun {
  const payload = isRecord(row.payload) ? row.payload : {};
  const status = backupRunStatus(payload.status, row.status);

  return {
    checksum: nonEmptyString(payload.checksum),
    completedAt: isoTimestamp(payload.completedAt),
    encrypted: booleanValue(payload.encrypted, true),
    evidence: stringArray(payload.evidence),
    failureReason: nonEmptyString(payload.failureReason),
    id: nonEmptyString(payload.id) ?? row.external_key,
    recordCount: nonNegativeInteger(payload.recordCount, 0),
    retentionUntil:
      isoTimestamp(payload.retentionUntil) ??
      new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString(),
    rpoMinutes: nonNegativeInteger(payload.rpoMinutes, 60),
    scope: backupScope(payload.scope),
    startedAt:
      isoTimestamp(payload.startedAt) ??
      isoTimestamp(row.updated_at) ??
      new Date().toISOString(),
    status,
    storageRegion: nonEmptyString(payload.storageRegion) ?? "us-east-1",
    tenantId: tenantExternalKey
  };
}

function restoreDrillFromRow(row: ContinuityRow, tenantExternalKey: string): RestoreDrill {
  const payload = isRecord(row.payload) ? row.payload : {};
  const status = restoreDrillStatus(payload.status, row.status);

  return {
    action:
      nonEmptyString(payload.action) ??
      (status === "failed"
        ? "Open an incident and rerun restore validation after remediation."
        : status === "scheduled" || status === "needs_review"
          ? "Complete restore drill validation and attach evidence."
          : undefined),
    backupRunId: nonEmptyString(payload.backupRunId) ?? "unknown_backup",
    evidence: stringArray(payload.evidence),
    id: nonEmptyString(payload.id) ?? row.external_key,
    nextDueAt: isoTimestamp(payload.nextDueAt),
    recoveredRecords: nonNegativeInteger(payload.recoveredRecords, 0),
    restoreDrillCadenceDays: optionalNonNegativeInteger(payload.restoreDrillCadenceDays),
    rtoMinutes: optionalNonNegativeInteger(payload.rtoMinutes),
    scheduledAt: isoTimestamp(payload.scheduledAt),
    status,
    tenantId: tenantExternalKey,
    testedAt: isoTimestamp(payload.testedAt),
    testedByName: nonEmptyString(payload.testedByName),
    validationSummary:
      nonEmptyString(payload.validationSummary) ?? "Restore drill validation is pending."
  };
}

function continuityRowFromQueryRow(row: QueryResultRow): ContinuityRow {
  return {
    external_key: nonEmptyString(row.external_key) ?? "unknown_continuity_record",
    payload: row.payload,
    record_type: nonEmptyString(row.record_type) ?? null,
    status: nonEmptyString(row.status) ?? null,
    title: nonEmptyString(row.title) ?? null,
    updated_at: row.updated_at instanceof Date || typeof row.updated_at === "string"
      ? row.updated_at
      : null
  };
}

function buildContinuitySummary(input: {
  backups: ContinuityBackupRun[];
  restoreDrills: RestoreDrill[];
  tenantExternalKey: string;
}) {
  const backups = [...input.backups].sort((first, second) => {
    const secondTime = timestampMs(second.completedAt ?? second.startedAt) ?? 0;
    const firstTime = timestampMs(first.completedAt ?? first.startedAt) ?? 0;

    return secondTime - firstTime || first.id.localeCompare(second.id);
  });
  const restoreDrills = [...input.restoreDrills].sort((first, second) => {
    const secondTime = timestampMs(second.testedAt ?? second.scheduledAt) ?? 0;
    const firstTime = timestampMs(first.testedAt ?? first.scheduledAt) ?? 0;

    return secondTime - firstTime || first.id.localeCompare(second.id);
  });
  const completedBackups = backups.filter((backup) => backup.status === "completed");
  const failedBackups = backups.filter((backup) => backup.status === "failed");
  const encryptedBackups = backups.filter((backup) => backup.encrypted);
  const retainedBackups = backups.filter((backup) => {
    const retentionTime = timestampMs(backup.retentionUntil);

    return retentionTime !== undefined && retentionTime > Date.now();
  });
  const latestBackup = completedBackups[0];
  const latestRestoreDrill = restoreDrills[0];
  const latestPassedRestoreDrill = restoreDrills.find((drill) => drill.status === "passed");
  const latestRestoreDrillTime = timestampMs(
    latestRestoreDrill?.testedAt ?? latestRestoreDrill?.scheduledAt
  );
  const restoreDrillStale =
    latestRestoreDrillTime === undefined ||
    Date.now() - latestRestoreDrillTime > 90 * 24 * 60 * 60 * 1000;
  const status: ContinuityStatus =
    !latestBackup || failedBackups.length > 0 || latestRestoreDrill?.status === "failed"
      ? "blocked"
      : restoreDrillStale || !latestPassedRestoreDrill
        ? "needs_attention"
        : "ready";

  return {
    backupRuns: backups.length,
    backups,
    completedBackups: completedBackups.length,
    encryptedBackups: encryptedBackups.length,
    failedBackups: failedBackups.length,
    generatedAt: new Date().toISOString(),
    latestBackupAt: latestBackup?.completedAt ?? latestBackup?.startedAt,
    latestRestoreDrillAt: latestRestoreDrill?.testedAt ?? latestRestoreDrill?.scheduledAt,
    latestRestoreDrillStatus: latestRestoreDrill?.status,
    recommendedActions: [
      ...(!latestBackup ? ["Schedule and complete a tenant-state backup run."] : []),
      ...(failedBackups.length ? ["Resolve failed backup runs and document remediation."] : []),
      ...(restoreDrillStale || !latestPassedRestoreDrill
        ? ["Run a restore drill and attach validation evidence before launch expansion."]
        : []),
      ...(encryptedBackups.length < backups.length
        ? ["Encrypt every retained backup before enterprise launch."]
        : [])
    ].slice(0, 6),
    restoreDrills,
    retainedBackups: retainedBackups.length,
    rpoMinutes: latestBackup?.rpoMinutes,
    rtoMinutes: latestPassedRestoreDrill?.rtoMinutes,
    status,
    tenantId: input.tenantExternalKey
  };
}

function supportCaseCategory(value: unknown): SupportCaseCategory {
  const candidate = nonEmptyString(value);

  return candidate && supportCaseCategories.has(candidate as SupportCaseCategory)
    ? (candidate as SupportCaseCategory)
    : "technical";
}

function supportCasePriority(value: unknown): SupportCasePriority {
  const candidate = nonEmptyString(value);

  return candidate && supportCasePriorities.has(candidate as SupportCasePriority)
    ? (candidate as SupportCasePriority)
    : "p3";
}

function supportCaseStatus(value: unknown, fallback: unknown): SupportCaseStatus {
  const candidate = nonEmptyString(value) ?? nonEmptyString(fallback);

  return candidate && supportCaseStatuses.has(candidate as SupportCaseStatus)
    ? (candidate as SupportCaseStatus)
    : "open";
}

function supportChannel(value: unknown): SupportChannel {
  const candidate = nonEmptyString(value);

  return candidate && supportChannels.has(candidate as SupportChannel)
    ? (candidate as SupportChannel)
    : "admin_portal";
}

function supportSlaStatusValue(value: unknown): SupportSlaStatus | undefined {
  const candidate = nonEmptyString(value);

  return candidate && supportSlaStatuses.has(candidate as SupportSlaStatus)
    ? (candidate as SupportSlaStatus)
    : undefined;
}

function supportCaseSlaStatus(caseItem: SupportCase): SupportSlaStatus {
  if (caseItem.status === "resolved" || caseItem.status === "closed") {
    return "resolved";
  }

  if (caseItem.slaStatus) {
    return caseItem.slaStatus;
  }

  const firstResponseDue = Date.parse(caseItem.firstResponseDueAt);
  const resolutionDue = Date.parse(caseItem.resolutionDueAt);
  const dueAt = caseItem.firstRespondedAt
    ? resolutionDue
    : Math.min(firstResponseDue, resolutionDue);

  if (Number.isFinite(dueAt) && dueAt < Date.now()) {
    return "breached";
  }

  if (Number.isFinite(dueAt) && dueAt - Date.now() <= 24 * 60 * 60 * 1000) {
    return "due_soon";
  }

  return "on_track";
}

function supportCasePriorityScore(priority: SupportCasePriority): number {
  if (priority === "p1") {
    return 4;
  }

  if (priority === "p2") {
    return 3;
  }

  if (priority === "p3") {
    return 2;
  }

  return 1;
}

function supportCaseRowFromQueryRow(row: QueryResultRow): SupportCaseRow {
  return {
    external_key: nonEmptyString(row.external_key) ?? "unknown_support_case",
    payload: row.payload,
    status: nonEmptyString(row.status) ?? null,
    title: nonEmptyString(row.title) ?? null,
    updated_at: row.updated_at instanceof Date || typeof row.updated_at === "string"
      ? row.updated_at
      : null
  };
}

function supportCaseFromRow(row: SupportCaseRow, tenantExternalKey: string): SupportCase {
  const payload = isRecord(row.payload) ? row.payload : {};
  const createdAt =
    isoTimestamp(payload.createdAt) ??
    isoTimestamp(row.updated_at) ??
    new Date().toISOString();
  const normalized: SupportCase = {
    action: nonEmptyString(payload.action),
    category: supportCaseCategory(payload.category),
    channel: supportChannel(payload.channel),
    createdAt,
    description: nonEmptyString(payload.description) ?? "Support case description is pending.",
    escalationLevel: nonNegativeInteger(payload.escalationLevel, 0),
    evidence: stringArray(payload.evidence),
    firstRespondedAt: isoTimestamp(payload.firstRespondedAt),
    firstResponseDueAt: isoTimestamp(payload.firstResponseDueAt) ?? createdAt,
    id: nonEmptyString(payload.id) ?? row.external_key,
    ownerName: nonEmptyString(payload.ownerName),
    ownerRole: nonEmptyString(payload.ownerRole) ?? "school_admin",
    priority: supportCasePriority(payload.priority),
    requesterName: nonEmptyString(payload.requesterName) ?? "Unknown requester",
    requesterRole: nonEmptyString(payload.requesterRole) ?? "teacher",
    resolvedAt: isoTimestamp(payload.resolvedAt),
    resolutionDueAt: isoTimestamp(payload.resolutionDueAt) ?? createdAt,
    slaStatus: supportSlaStatusValue(payload.slaStatus),
    status: supportCaseStatus(payload.status, row.status),
    tenantId: tenantExternalKey,
    title: nonEmptyString(payload.title) ?? row.title ?? row.external_key
  };
  const slaStatus = supportCaseSlaStatus(normalized);

  return {
    ...normalized,
    action:
      normalized.action ??
      (slaStatus === "breached"
        ? "Escalate the support case and attach remediation evidence."
        : slaStatus === "due_soon"
          ? "Confirm owner response before the support SLA expires."
          : undefined),
    slaStatus
  };
}

function buildSupportSlaSummary(cases: SupportCase[], tenantExternalKey: string) {
  const sortedCases = [...cases].sort((first, second) => {
    const priority = supportCasePriorityScore(second.priority) - supportCasePriorityScore(first.priority);

    if (priority !== 0) {
      return priority;
    }

    return (timestampMs(second.createdAt) ?? 0) - (timestampMs(first.createdAt) ?? 0);
  });
  const activeCases = sortedCases.filter((caseItem) => {
    return caseItem.status !== "resolved" && caseItem.status !== "closed";
  });
  const resolved = sortedCases.length - activeCases.length;
  const p1 = activeCases.filter((caseItem) => caseItem.priority === "p1").length;
  const p2 = activeCases.filter((caseItem) => caseItem.priority === "p2").length;
  const dueSoon = activeCases.filter((caseItem) => caseItem.slaStatus === "due_soon").length;
  const breached = activeCases.filter((caseItem) => caseItem.slaStatus === "breached").length;
  const latestCaseAt = sortedCases
    .map((caseItem) => caseItem.createdAt)
    .sort()
    .at(-1);
  const firstResponseMinutes = sortedCases
    .filter((caseItem) => caseItem.firstRespondedAt)
    .map((caseItem) => {
      const respondedAt = timestampMs(caseItem.firstRespondedAt);
      const createdAt = timestampMs(caseItem.createdAt);

      return respondedAt !== undefined && createdAt !== undefined
        ? Math.max(0, Math.round((respondedAt - createdAt) / 60_000))
        : undefined;
    })
    .filter((value): value is number => typeof value === "number");
  const averageFirstResponseMinutes = firstResponseMinutes.length
    ? Math.round(
        firstResponseMinutes.reduce((sum, value) => sum + value, 0) / firstResponseMinutes.length
      )
    : undefined;
  const status: SupportSlaReadinessStatus =
    breached > 0 || p1 > 0
      ? "blocked"
      : dueSoon > 0 || p2 > 0 || sortedCases.length === 0
        ? "needs_attention"
        : "ready";

  return {
    active: activeCases.length,
    averageFirstResponseMinutes,
    breached,
    cases: sortedCases,
    casesTotal: sortedCases.length,
    dueSoon,
    generatedAt: new Date().toISOString(),
    latestCaseAt,
    p1,
    p2,
    recommendedActions: [
      ...(breached ? ["Escalate breached support cases and attach remediation evidence."] : []),
      ...(p1 ? ["Resolve active P1 support cases before district expansion."] : []),
      ...(dueSoon ? ["Confirm owners for support cases due within 24 hours."] : []),
      ...(p2 ? ["Review active P2 support cases during launch standup."] : []),
      ...(!sortedCases.length ? ["Create support coverage evidence before procurement review."] : [])
    ].slice(0, 6),
    resolved,
    status,
    tenantId: tenantExternalKey
  };
}

function accessibilityArtifactCategory(value: unknown): AccessibilityArtifactCategory {
  const candidate = nonEmptyString(value);

  return candidate && accessibilityArtifactCategories.has(candidate as AccessibilityArtifactCategory)
    ? (candidate as AccessibilityArtifactCategory)
    : "wcag_ui";
}

function accessibilityArtifactStatus(
  value: unknown,
  fallback: unknown
): AccessibilityArtifactStatus {
  const candidate = nonEmptyString(value) ?? nonEmptyString(fallback);

  return candidate && accessibilityArtifactStatuses.has(candidate as AccessibilityArtifactStatus)
    ? (candidate as AccessibilityArtifactStatus)
    : "needs_review";
}

function accessibilityArtifactPriority(status: AccessibilityArtifactStatus): number {
  if (status === "blocked") {
    return 3;
  }

  if (status === "needs_review") {
    return 2;
  }

  return 1;
}

function accessibilityArtifactRowFromQueryRow(row: QueryResultRow): AccessibilityArtifactRow {
  return {
    external_key: nonEmptyString(row.external_key) ?? "unknown_accessibility_artifact",
    payload: row.payload,
    status: nonEmptyString(row.status) ?? null,
    title: nonEmptyString(row.title) ?? null,
    updated_at: row.updated_at instanceof Date || typeof row.updated_at === "string"
      ? row.updated_at
      : null
  };
}

function accessibilityArtifactFromRow(
  row: AccessibilityArtifactRow,
  tenantExternalKey: string
): AccessibilityArtifact {
  const payload = isRecord(row.payload) ? row.payload : {};
  const status = accessibilityArtifactStatus(payload.status, row.status);

  return {
    action:
      nonEmptyString(payload.action) ??
      (status === "blocked"
        ? "Resolve accessibility blocker before district procurement review."
        : status === "needs_review"
          ? "Complete accessibility review and attach evidence."
          : undefined),
    category: accessibilityArtifactCategory(payload.category),
    dueAt: isoTimestamp(payload.dueAt),
    evidence: stringArray(payload.evidence),
    id: nonEmptyString(payload.id) ?? row.external_key,
    ownerRole: nonEmptyString(payload.ownerRole) ?? "school_admin",
    reviewedAt: isoTimestamp(payload.reviewedAt),
    standard: nonEmptyString(payload.standard) ?? "WCAG 2.2 AA",
    status,
    tenantId: tenantExternalKey,
    title: nonEmptyString(payload.title) ?? row.title ?? row.external_key
  };
}

function buildAccessibilitySummary(
  artifacts: AccessibilityArtifact[],
  tenantExternalKey: string
) {
  const sortedArtifacts = [...artifacts].sort((first, second) => {
    const priority =
      accessibilityArtifactPriority(second.status) - accessibilityArtifactPriority(first.status);

    if (priority !== 0) {
      return priority;
    }

    return first.title.localeCompare(second.title);
  });
  const ready = sortedArtifacts.filter((artifact) => artifact.status === "ready").length;
  const needsReview = sortedArtifacts.filter((artifact) => artifact.status === "needs_review").length;
  const blocked = sortedArtifacts.filter((artifact) => artifact.status === "blocked").length;
  const latestReviewAt = sortedArtifacts
    .map((artifact) => artifact.reviewedAt)
    .filter((value): value is string => Boolean(value))
    .sort()
    .at(-1);
  const readyCategories = new Set(
    sortedArtifacts
      .filter((artifact) => artifact.status === "ready")
      .map((artifact) => artifact.category)
  );
  const missingRequired = requiredAccessibilityArtifactCategories.filter(
    (category) => !readyCategories.has(category)
  );
  const status: AccessibilityReadinessStatus =
    blocked > 0 || missingRequired.includes("wcag_ui") || missingRequired.includes("pdf_accessibility")
      ? "blocked"
      : needsReview > 0 || missingRequired.length > 0 || sortedArtifacts.length === 0
        ? "needs_attention"
        : "ready";

  return {
    artifacts: sortedArtifacts,
    artifactsTotal: sortedArtifacts.length,
    blocked,
    generatedAt: new Date().toISOString(),
    latestReviewAt,
    needsReview,
    ready,
    recommendedActions: [
      ...(blocked ? ["Resolve blocked accessibility artifacts before procurement review."] : []),
      ...(missingRequired.length
        ? [`Complete required accessibility evidence: ${missingRequired.join(", ")}.`]
        : []),
      ...(needsReview ? ["Complete pending accessibility reviews and attach evidence."] : []),
      ...(!sortedArtifacts.length ? ["Create accessibility evidence before district procurement review."] : [])
    ].slice(0, 6),
    status,
    tenantId: tenantExternalKey
  };
}

function legalDocumentCategory(value: unknown): LegalDocumentCategory {
  const candidate = nonEmptyString(value);

  return candidate && legalDocumentCategories.has(candidate as LegalDocumentCategory)
    ? (candidate as LegalDocumentCategory)
    : "dpa";
}

function legalDocumentStatus(
  value: unknown,
  fallback: unknown,
  expiresAt?: string
): LegalDocumentStatus {
  const expiresAtMs = timestampMs(expiresAt);

  if (expiresAtMs !== undefined && expiresAtMs < Date.now()) {
    return "expired";
  }

  const candidate = nonEmptyString(value) ?? nonEmptyString(fallback);

  return candidate && legalDocumentStatuses.has(candidate as LegalDocumentStatus)
    ? (candidate as LegalDocumentStatus)
    : "pending";
}

function legalDocumentPriority(status: LegalDocumentStatus): number {
  if (status === "expired") {
    return 4;
  }

  if (status === "pending") {
    return 3;
  }

  if (status === "needs_review") {
    return 2;
  }

  return 1;
}

function legalDocumentRowFromQueryRow(row: QueryResultRow): LegalDocumentRow {
  return {
    external_key: nonEmptyString(row.external_key) ?? "unknown_legal_document",
    payload: row.payload,
    status: nonEmptyString(row.status) ?? null,
    title: nonEmptyString(row.title) ?? null,
    updated_at: row.updated_at instanceof Date || typeof row.updated_at === "string"
      ? row.updated_at
      : null
  };
}

function legalDocumentFromRow(row: LegalDocumentRow, tenantExternalKey: string): LegalDocument {
  const payload = isRecord(row.payload) ? row.payload : {};
  const expiresAt = isoTimestamp(payload.expiresAt);
  const status = legalDocumentStatus(payload.status, row.status, expiresAt);

  return {
    acceptedAt: isoTimestamp(payload.acceptedAt),
    action:
      nonEmptyString(payload.action) ??
      (status === "expired"
        ? "Renew or re-accept this legal document before expansion."
        : status === "pending" || status === "needs_review"
          ? "Review, accept, and attach legal evidence."
          : undefined),
    category: legalDocumentCategory(payload.category),
    effectiveAt: isoTimestamp(payload.effectiveAt),
    evidence: stringArray(payload.evidence),
    expiresAt,
    id: nonEmptyString(payload.id) ?? row.external_key,
    ownerRole: nonEmptyString(payload.ownerRole) ?? "owner",
    reviewedAt: isoTimestamp(payload.reviewedAt),
    status,
    tenantId: tenantExternalKey,
    title: nonEmptyString(payload.title) ?? row.title ?? row.external_key,
    version: nonEmptyString(payload.version) ?? "2026.1"
  };
}

function buildLegalPrivacySummary(
  documents: LegalDocument[],
  tenantExternalKey: string
) {
  const sortedDocuments = [...documents].sort((first, second) => {
    const priority = legalDocumentPriority(second.status) - legalDocumentPriority(first.status);

    if (priority !== 0) {
      return priority;
    }

    return first.title.localeCompare(second.title);
  });
  const accepted = sortedDocuments.filter((document) => document.status === "accepted").length;
  const pending = sortedDocuments.filter((document) => document.status === "pending").length;
  const needsReview = sortedDocuments.filter((document) => document.status === "needs_review").length;
  const expired = sortedDocuments.filter((document) => document.status === "expired").length;
  const latestAcceptedAt = sortedDocuments
    .map((document) => document.acceptedAt)
    .filter((value): value is string => Boolean(value))
    .sort()
    .at(-1);
  const acceptedCategories = new Set(
    sortedDocuments
      .filter((document) => document.status === "accepted")
      .map((document) => document.category)
  );
  const missingRequired = requiredLegalDocumentCategories.filter(
    (category) => !acceptedCategories.has(category)
  );
  const status: LegalPrivacyStatus =
    expired > 0 || missingRequired.includes("dpa") || missingRequired.includes("privacy_notice")
      ? "blocked"
      : pending > 0 || needsReview > 0 || missingRequired.length > 0
        ? "needs_attention"
        : "ready";

  return {
    accepted,
    documents: sortedDocuments,
    documentsTotal: sortedDocuments.length,
    expired,
    generatedAt: new Date().toISOString(),
    latestAcceptedAt,
    needsReview,
    pending,
    recommendedActions: [
      ...(expired ? ["Renew expired legal/privacy documents."] : []),
      ...(missingRequired.length
        ? [`Accept required legal document(s): ${missingRequired.join(", ")}.`]
        : []),
      ...(pending || needsReview ? ["Complete pending legal/privacy reviews."] : [])
    ].slice(0, 6),
    status,
    tenantId: tenantExternalKey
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
    : "not_configured";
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

function sortAuditMetadata(metadata: unknown): Record<string, string | number | boolean | null> | undefined {
  if (!isRecord(metadata)) {
    return undefined;
  }

  const entries = Object.entries(metadata)
    .filter((entry): entry is [string, string | number | boolean | null] => {
      const value = entry[1];

      return value === null || ["string", "number", "boolean"].includes(typeof value);
    })
    .sort(([left], [right]) => left.localeCompare(right));

  return entries.length ? Object.fromEntries(entries) : undefined;
}

function auditEntryFromRow(row: AuditLogRow, tenantExternalKey: string) {
  return {
    action: nonEmptyString(row.action) ?? "enterprise.read",
    actorId: nonEmptyString(row.actor_external_key) ?? "system",
    actorName: nonEmptyString(row.actor_name) ?? "System",
    actorRoles: stringArray(row.actor_roles).filter((role) =>
      enterpriseRoles.has(role as EnterpriseRole)
    ),
    createdAt: isoTimestamp(row.created_at) ?? new Date(0).toISOString(),
    entityId: nonEmptyString(row.entity_id),
    entityType: nonEmptyString(row.entity_type) ?? "enterprise",
    hash: nonEmptyString(row.hash),
    id: nonEmptyString(row.external_key) ?? "unknown_audit_entry",
    ipAddress: nonEmptyString(row.ip_address),
    metadata: sortAuditMetadata(row.metadata),
    previousHash: nonEmptyString(row.previous_hash),
    requestId: nonEmptyString(row.request_id),
    tenantId: nonEmptyString(row.tenant_external_key) ?? tenantExternalKey,
    userAgent: nonEmptyString(row.user_agent)
  };
}

function auditLogEntriesFromRows(rows: QueryResultRow[], tenantExternalKey: string) {
  return rows.map((row) => {
    const entry = auditEntryFromRow(row as AuditLogRow, tenantExternalKey);

    if (entry.tenantId !== tenantExternalKey) {
      throw new Error("audit_log_read_model_tenant_mismatch");
    }

    if (entry.id === "unknown_audit_entry" || entry.createdAt === new Date(0).toISOString()) {
      throw new Error("audit_log_read_model_invalid_identity_or_timestamp");
    }

    if (!entry.hash || !entry.previousHash) {
      throw new Error("audit_log_read_model_unsealed_entry");
    }

    return entry;
  });
}

function auditHashPayload(entry: ReturnType<typeof auditEntryFromRow>, previousHash: string) {
  return {
    id: entry.id,
    tenantId: entry.tenantId,
    requestId: entry.requestId,
    actorId: entry.actorId,
    actorName: entry.actorName,
    actorRoles: entry.actorRoles,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    createdAt: entry.createdAt,
    ipAddress: entry.ipAddress,
    userAgent: entry.userAgent,
    metadata: entry.metadata,
    previousHash
  };
}

async function auditEntryHash(
  entry: ReturnType<typeof auditEntryFromRow>,
  previousHash: string
): Promise<string> {
  return sha256Hex(JSON.stringify(auditHashPayload(entry, previousHash)));
}

async function buildAuditIntegrityReportFromRows(
  rows: QueryResultRow[],
  tenantExternalKey: string
): Promise<AuditIntegrityReport> {
  const auditLog = rows.map((row) => auditEntryFromRow(row as AuditLogRow, tenantExternalKey));
  let previousHash = "GENESIS";
  let sealedEntries = 0;

  for (const entry of [...auditLog].reverse()) {
    if (!entry.previousHash || !entry.hash) {
      return {
        checkedAt: new Date().toISOString(),
        firstInvalidEntryId: entry.id,
        firstInvalidReason: "Audit entry is missing hash seal.",
        latestHash: previousHash === "GENESIS" ? undefined : previousHash,
        sealedEntries,
        totalEntries: auditLog.length,
        valid: false
      };
    }

    if (entry.previousHash !== previousHash) {
      return {
        checkedAt: new Date().toISOString(),
        firstInvalidEntryId: entry.id,
        firstInvalidReason: "Audit entry previous hash does not match the chain.",
        latestHash: previousHash === "GENESIS" ? undefined : previousHash,
        sealedEntries,
        totalEntries: auditLog.length,
        valid: false
      };
    }

    const expectedHash = await auditEntryHash(entry, previousHash);

    if (entry.hash !== expectedHash) {
      return {
        checkedAt: new Date().toISOString(),
        firstInvalidEntryId: entry.id,
        firstInvalidReason: "Audit entry hash does not match its payload.",
        latestHash: previousHash === "GENESIS" ? undefined : previousHash,
        sealedEntries,
        totalEntries: auditLog.length,
        valid: false
      };
    }

    sealedEntries += 1;
    previousHash = entry.hash;
  }

  return {
    checkedAt: new Date().toISOString(),
    latestHash: previousHash === "GENESIS" ? undefined : previousHash,
    sealedEntries,
    totalEntries: auditLog.length,
    valid: true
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
  dueSoonHours: 24,
  escalateOverdueHours: 24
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
    )
  };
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
  organizationUnits: WorkerOrganizationUnit[];
  policy: LaunchOperationsPolicy;
  tenantExternalKey: string;
  workOrders: LaunchWorkOrder[];
}): LaunchWorkOrderQueueSummary {
  const now = Date.now();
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
  authority: WorkerSessionAuthority;
  client: PostgresClientLike;
  createdAt: Date;
  entityId: string;
  entityType: string;
  metadata: Record<string, string | number | boolean | null>;
  request: Request;
  requestId: string;
  tenantExternalKey: string;
  tenantUuid: string;
}): Promise<void> {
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
    input.authority.userUuid,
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
}

async function revokeEnterpriseSessionInPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  now: Date;
  request: Request;
  requestId: string;
  sessionId: string;
  tenantExternalKey: string;
}): Promise<EnterpriseSession> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "security.manage",
      roles: authority.roles,
      tenantUuid
    });

    const existingResult = await client.query(enterpriseSessionForRevokeSql, [
      tenantUuid,
      input.sessionId
    ]);
    const existingSession = existingResult.rows[0]
      ? enterpriseSessionFromRow(existingResult.rows[0] as EnterpriseSessionRow, input.tenantExternalKey)
      : undefined;

    if (!existingSession) {
      throw new WorkerAuthorizationError(404, "session_not_found");
    }

    if (existingSession.status !== "active") {
      throw new WorkerAuthorizationError(409, "session_not_revocable");
    }

    const revokedAt = input.now.toISOString();
    const metadataPatch = {
      revokedByExternalKey: authority.userExternalKey,
      revokedByName: authority.userName,
      revokedVia: "cloudflare-worker"
    };

    assertNoOutboxSecretFields(metadataPatch, enterpriseSessionPayloadError);

    const updateResult = await client.query(enterpriseSessionRevokeSql, [
      tenantUuid,
      input.sessionId,
      revokedAt,
      metadataPatch,
      input.tenantExternalKey
    ]);
    const revokedSession = updateResult.rows[0]
      ? enterpriseSessionFromRow(updateResult.rows[0] as EnterpriseSessionRow, input.tenantExternalKey)
      : undefined;

    if (!revokedSession || revokedSession.status !== "revoked" || revokedSession.revokedAt !== revokedAt) {
      throw new WorkerAuthorizationError(409, "session_not_revocable");
    }

    await appendWorkerAuditLogEntry({
      action: "session.revoked",
      authority,
      client,
      createdAt: input.now,
      entityId: input.sessionId,
      entityType: "session",
      metadata: {
        deviceName: existingSession.deviceName,
        userId: existingSession.userId
      },
      request: input.request,
      requestId: input.requestId,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid
    });

    await client.query("COMMIT");
    inTransaction = false;

    return revokedSession;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "session_revoke_write_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "session_revoke_write_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function updateRosterImportIssueStatusInPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  issueId: string;
  now: Date;
  request: Request;
  requestBody: WorkerRosterImportIssueStatusInput;
  requestId: string;
  tenantExternalKey: string;
}): Promise<WorkerRosterImportIssueQueueItem> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "roster.manage",
      roles: authority.roles,
      tenantUuid
    });

    const issueResult = await client.query(rosterImportIssueForStatusForUpdateSql, [
      tenantUuid,
      input.issueId
    ]);
    const existingIssue = issueResult.rows[0]
      ? await rosterImportIssueFromOperationalRow({
          row: issueResult.rows[0] as RosterImportIssueOperationalRow,
          tenantExternalKey: input.tenantExternalKey
        })
      : undefined;

    if (!existingIssue) {
      throw new WorkerAuthorizationError(404, "roster_import_issue_not_found");
    }

    const occurredAt = input.now.toISOString();
    const issue = applyWorkerRosterImportIssueStatusUpdate({
      actorName: authority.userName,
      issue: existingIssue,
      now: occurredAt,
      request: input.requestBody
    });

    await upsertWorkerOperationalRecord({
      client,
      record: workerRosterImportIssueRecordWrite({
        issue,
        occurredAt
      }),
      tenantUuid
    });
    await appendWorkerAuditLogEntry({
      action: "roster.import_issue.updated",
      authority,
      client,
      createdAt: input.now,
      entityId: issue.id,
      entityType: "roster_import",
      metadata: rosterImportIssueAuditMetadata(input.requestBody),
      request: input.request,
      requestId: input.requestId,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid
    });

    await client.query("COMMIT");
    inTransaction = false;

    return issue;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "roster_import_issue_status_write_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "roster_import_issue_status_write_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function updateAdminNotificationStatusInPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  notificationId: string;
  now: Date;
  request: Request;
  requestId: string;
  status: WorkerAdminNotificationStatusInput["status"];
  tenantExternalKey: string;
}): Promise<WorkerAdminNotification> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "roster.manage",
      roles: authority.roles,
      tenantUuid
    });

    const notificationResult = await client.query(adminNotificationForStatusForUpdateSql, [
      tenantUuid,
      input.notificationId
    ]);
    const existingNotification = notificationResult.rows[0]
      ? await adminNotificationFromOperationalRow({
          row: notificationResult.rows[0] as AdminNotificationOperationalRow,
          tenantExternalKey: input.tenantExternalKey
        })
      : undefined;

    if (!existingNotification) {
      throw new WorkerAuthorizationError(404, "admin_notification_not_found");
    }

    const occurredAt = input.now.toISOString();
    const notification = applyWorkerAdminNotificationStatusUpdate({
      notification: existingNotification,
      now: occurredAt,
      status: input.status
    });

    await upsertWorkerOperationalRecord({
      client,
      record: workerAdminNotificationRecordWrite({
        notification,
        occurredAt
      }),
      tenantUuid
    });
    await appendWorkerAuditLogEntry({
      action: "admin.notification.updated",
      authority,
      client,
      createdAt: input.now,
      entityId: notification.id,
      entityType: "notification",
      metadata: adminNotificationAuditMetadata(existingNotification, input.status),
      request: input.request,
      requestId: input.requestId,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid
    });

    await client.query("COMMIT");
    inTransaction = false;

    return notification;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "admin_notification_status_write_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "admin_notification_status_write_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function createSessionPolicyExceptionApprovalInPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  now: Date;
  request: Request;
  requestId: string;
  reviewerNote?: string;
  sessionId: string;
  tenantExternalKey: string;
}): Promise<SessionPolicyExceptionApproval> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "security.manage",
      roles: authority.roles,
      tenantUuid
    });

    const sessionResult = await client.query(enterpriseSessionForRevokeSql, [
      tenantUuid,
      input.sessionId
    ]);
    const session = sessionResult.rows[0]
      ? enterpriseSessionFromRow(sessionResult.rows[0] as EnterpriseSessionRow, input.tenantExternalKey)
      : undefined;

    if (!session) {
      throw new WorkerAuthorizationError(404, "session_not_found");
    }

    if (session.status !== "active") {
      throw sessionPolicyExceptionError(409, "session_policy_exception_session_not_active");
    }

    const duplicateResult = await client.query(sessionPolicyExceptionActiveApprovalForUpdateSql, [
      tenantUuid,
      input.sessionId
    ]);

    if (duplicateResult.rows.length > 0) {
      throw sessionPolicyExceptionError(409, "session_policy_exception_approval_exists");
    }

    const artifacts = await buildWorkerSessionPolicyExceptionApprovalArtifacts({
      authority,
      now: input.now,
      requestId: input.requestId,
      reviewerNote: input.reviewerNote,
      session,
      tenantExternalKey: input.tenantExternalKey
    });
    const approvalPayload: Record<string, unknown> = { ...artifacts.approval };

    await upsertWorkerOperationalRecord({
      client,
      record: {
        dueAt: artifacts.approval.reviewDueAt,
        externalKey: artifacts.approval.id,
        occurredAt: artifacts.approval.createdAt,
        orderIndex: 0,
        payload: approvalPayload,
        recordType: "session_policy_exception_approval",
        severity: artifacts.approval.riskLevel,
        status: artifacts.approval.status,
        title: artifacts.approval.id
      },
      tenantUuid
    });
    await upsertWorkerOperationalRecord({
      client,
      record: artifacts.task,
      tenantUuid
    });
    await upsertWorkerOperationalRecord({
      client,
      record: artifacts.notification,
      tenantUuid
    });

    await appendWorkerAuditLogEntry({
      action: "review.task.created",
      authority,
      client,
      createdAt: input.now,
      entityId: String(artifacts.task.payload.id),
      entityType: "review_task",
      metadata: {
        approvalId: artifacts.approval.id,
        assignedRole: String(artifacts.task.payload.assignedRole),
        dueAt: artifacts.approval.reviewDueAt,
        exceptionTtlHours: artifacts.approval.exceptionTtlHours,
        mobileRecoveryRequired: artifacts.approval.mobileRecoveryRequired,
        priority: String(artifacts.task.payload.priority),
        privilegedSession: artifacts.approval.privilegedSession,
        requestType: "session_policy_exception"
      },
      request: input.request,
      requestId: input.requestId,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid
    });
    await appendWorkerAuditLogEntry({
      action: "session.policy_exception.requested",
      authority,
      client,
      createdAt: input.now,
      entityId: artifacts.approval.sessionId,
      entityType: "session",
      metadata: {
        approvalId: artifacts.approval.id,
        exceptionTtlHours: artifacts.approval.exceptionTtlHours,
        mobileRecoveryRequired: artifacts.approval.mobileRecoveryRequired,
        privilegedSession: artifacts.approval.privilegedSession,
        riskLevel: artifacts.approval.riskLevel,
        riskScore: artifacts.approval.riskScore,
        status: artifacts.approval.status
      },
      request: input.request,
      requestId: input.requestId,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid
    });

    await client.query("COMMIT");
    inTransaction = false;

    return artifacts.approval;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "session_policy_exception_approval_write_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "session_policy_exception_approval_write_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function updateSessionPolicyExceptionStatusInPostgres(input: {
  approvalId: string;
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  now: Date;
  request: Request;
  requestId: string;
  reviewerNote?: string;
  status: Exclude<SessionPolicyExceptionApprovalStatus, "pending">;
  tenantExternalKey: string;
}): Promise<SessionPolicyExceptionApproval> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "security.manage",
      roles: authority.roles,
      tenantUuid
    });

    const approvalResult = await client.query(sessionPolicyExceptionApprovalForStatusForUpdateSql, [
      tenantUuid,
      input.approvalId
    ]);
    const approvalRow = approvalResult.rows[0] as OperationalRecordDigestRow | undefined;

    if (!approvalRow) {
      throw sessionPolicyExceptionError(404, "session_policy_exception_approval_not_found");
    }

    const approval = await sessionPolicyExceptionApprovalFromOperationalRow({
      approvalId: input.approvalId,
      row: approvalRow,
      tenantExternalKey: input.tenantExternalKey
    });
    const artifacts = buildWorkerSessionPolicyExceptionStatusArtifacts({
      approval,
      authority,
      now: input.now,
      reviewerNote: input.reviewerNote,
      status: input.status
    });
    const approvalPayload: Record<string, unknown> = { ...artifacts.approval };

    await upsertWorkerOperationalRecord({
      client,
      record: {
        completedAt: artifacts.approval.reviewedAt ?? input.now.toISOString(),
        dueAt: artifacts.approval.reviewDueAt,
        externalKey: artifacts.approval.id,
        occurredAt: artifacts.approval.createdAt,
        orderIndex: 0,
        payload: approvalPayload,
        recordType: "session_policy_exception_approval",
        severity: artifacts.approval.riskLevel,
        status: artifacts.approval.status,
        title: artifacts.approval.id
      },
      tenantUuid
    });
    await upsertWorkerOperationalRecord({
      client,
      record: artifacts.task,
      tenantUuid
    });
    await upsertWorkerOperationalRecord({
      client,
      record: artifacts.notification,
      tenantUuid
    });

    await appendWorkerAuditLogEntry({
      action: "review.task.completed",
      authority,
      client,
      createdAt: input.now,
      entityId: String(artifacts.task.payload.id),
      entityType: "review_task",
      metadata: {
        approvalId: artifacts.approval.id,
        approvalStatus: artifacts.approval.status,
        completedAt: input.now.toISOString(),
        exceptionExpiresAt: artifacts.approval.exceptionExpiresAt ?? null,
        mobileRecoveryRequired: artifacts.approval.mobileRecoveryRequired
      },
      request: input.request,
      requestId: input.requestId,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid
    });
    await appendWorkerAuditLogEntry({
      action: "session.policy_exception.reviewed",
      authority,
      client,
      createdAt: input.now,
      entityId: artifacts.approval.sessionId,
      entityType: "session",
      metadata: {
        approvalId: artifacts.approval.id,
        exceptionExpiresAt: artifacts.approval.exceptionExpiresAt ?? null,
        mobileRecoveryRequired: artifacts.approval.mobileRecoveryRequired,
        privilegedSession: artifacts.approval.privilegedSession,
        riskLevel: artifacts.approval.riskLevel,
        riskScore: artifacts.approval.riskScore,
        status: artifacts.approval.status
      },
      request: input.request,
      requestId: input.requestId,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid
    });

    await client.query("COMMIT");
    inTransaction = false;

    return artifacts.approval;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "session_policy_exception_status_write_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "session_policy_exception_status_write_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function approvalSubmissionRequiresApprovalBeforeSharing(input: {
  client: PostgresClientLike;
  tenantUuid: string;
}): Promise<boolean> {
  const result = await input.client.query(approvalSubmissionTenantPolicySql, [
    input.tenantUuid
  ]);
  const settings = isRecord(result.rows[0]?.settings) ? result.rows[0]?.settings : {};
  const securityPolicy = isRecord(settings.securityPolicy) ? settings.securityPolicy : settings;

  return booleanValue(securityPolicy.requireApprovalBeforeSharing, true);
}

function approvalSubmissionPolicyDecisionSeverity(
  effect: PolicyRuleEffect
): "critical" | "info" | "warning" {
  if (effect === "block") {
    return "critical";
  }

  return effect === "require_approval" ? "warning" : "info";
}

function buildWorkerApprovalSubmissionPolicyDecision(input: {
  approvalRequest: WorkerApprovalSubmissionInput;
  authority: WorkerSessionAuthority;
  now: Date;
  requestId: string;
  requireApprovalBeforeSharing: boolean;
  tenantExternalKey: string;
}): WorkerApprovalPolicyDecision {
  const effect: PolicyRuleEffect = input.requireApprovalBeforeSharing
    ? "require_approval"
    : "allow";

  return {
    action: "resource.share",
    actorId: input.authority.userExternalKey,
    actorName: input.authority.userName,
    allowed: effect === "allow",
    createdAt: input.now.toISOString(),
    effect,
    entityId: input.approvalRequest.resource.id,
    entityType: "resource",
    id: `policy_decision_${input.now.getTime()}_${crypto.randomUUID().slice(0, 8)}`,
    reasons: effect === "require_approval"
      ? ["Tenant policy requires curriculum approval before school-wide sharing."]
      : ["Policy check passed."],
    requestId: input.requestId,
    requiresApproval: effect === "require_approval",
    ruleIds: [],
    tenantId: input.tenantExternalKey
  };
}

async function insertWorkerPolicyDecision(input: {
  authority: WorkerSessionAuthority;
  client: PostgresClientLike;
  decision: WorkerApprovalPolicyDecision;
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

function approvalSubmissionOrganizationScope(input: {
  authority: WorkerSessionAuthority;
  request: WorkerApprovalSubmissionInput;
}): { organizationUnitId?: string; organizationUnitName?: string } {
  const requestedOrganizationUnitId = input.request.organizationUnitId;
  const authorityOrganizationUnitId = input.authority.organizationUnitId;
  const privileged = input.authority.roles.some((role) =>
    role === "owner" || role === "school_admin" || role === "curriculum_lead"
  );

  if (
    requestedOrganizationUnitId &&
    authorityOrganizationUnitId &&
    requestedOrganizationUnitId !== authorityOrganizationUnitId &&
    !privileged
  ) {
    throw approvalSubmissionError(403, "approval_submission_scope_denied");
  }

  const organizationUnitId = requestedOrganizationUnitId ?? authorityOrganizationUnitId;

  return {
    ...(organizationUnitId ? { organizationUnitId } : {}),
    ...(organizationUnitId &&
    organizationUnitId === authorityOrganizationUnitId &&
    input.authority.organizationUnitName
      ? { organizationUnitName: input.authority.organizationUnitName }
      : {})
  };
}

function approvalSubmissionReviewTaskAuditMetadata(input: {
  approval: WorkerApprovalRequest;
  task: WorkerOperationalRecordWrite;
}): Record<string, string | number | boolean | null> {
  const payload = input.task.payload;

  return {
    approvalId: input.approval.id,
    dueAt: String(payload.dueAt),
    priority: String(payload.priority),
    requestType: input.approval.requestType
  };
}

function approvalSubmissionSubmittedAuditMetadata(
  approval: WorkerApprovalRequest
): Record<string, string | number | boolean | null> {
  return {
    organizationUnitId: approval.organizationUnitId ?? null,
    requestType: approval.requestType,
    resourceId: nonEmptyString(approval.resource?.id) ?? null,
    resourceType: approval.resourceType,
    subject: approval.subject,
    templateId: approval.templateId ?? null,
    templateVersion: approval.templateVersion ?? null,
    templateVersionId: approval.templateVersionId ?? null
  };
}

function approvalSubmissionPolicyAuditMetadata(
  decision: WorkerApprovalPolicyDecision
): Record<string, string | number | boolean | null> {
  return {
    action: decision.action,
    allowed: decision.allowed,
    effect: decision.effect,
    entityId: decision.entityId,
    entityType: decision.entityType,
    ruleIds: decision.ruleIds.join(",")
  };
}

async function createApprovalSubmissionInPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  now: Date;
  request: Request;
  requestBody: WorkerApprovalSubmissionInput;
  requestId: string;
  tenantExternalKey: string;
}): Promise<WorkerApprovalRequest> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "approval.submit",
      roles: authority.roles,
      tenantUuid
    });

    const requireApprovalBeforeSharing =
      await approvalSubmissionRequiresApprovalBeforeSharing({
        client,
        tenantUuid
      });
    const organizationScope = approvalSubmissionOrganizationScope({
      authority,
      request: input.requestBody
    });
    const decision = buildWorkerApprovalSubmissionPolicyDecision({
      approvalRequest: input.requestBody,
      authority,
      now: input.now,
      requestId: input.requestId,
      requireApprovalBeforeSharing,
      tenantExternalKey: input.tenantExternalKey
    });

    await insertWorkerPolicyDecision({
      authority,
      client,
      decision,
      tenantUuid
    });

    const artifacts = buildWorkerApprovalSubmissionArtifacts({
      authority,
      now: input.now,
      ...organizationScope,
      request: input.requestBody,
      tenantExternalKey: input.tenantExternalKey
    });

    await upsertWorkerOperationalRecord({
      client,
      record: {
        externalKey: artifacts.approval.id,
        occurredAt: artifacts.approval.submittedAt,
        orderIndex: 0,
        payload: { ...artifacts.approval },
        recordType: "approval_request",
        status: artifacts.approval.status,
        title: artifacts.approval.title
      },
      tenantUuid
    });
    await upsertWorkerOperationalRecord({
      client,
      record: artifacts.task,
      tenantUuid
    });
    await upsertWorkerOperationalRecord({
      client,
      record: artifacts.notification,
      tenantUuid
    });

    await appendWorkerAuditLogEntry({
      action: "policy.decision.recorded",
      authority,
      client,
      createdAt: input.now,
      entityId: decision.id,
      entityType: "policy",
      metadata: approvalSubmissionPolicyAuditMetadata(decision),
      request: input.request,
      requestId: input.requestId,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid
    });
    await appendWorkerAuditLogEntry({
      action: "review.task.created",
      authority,
      client,
      createdAt: input.now,
      entityId: String(artifacts.task.payload.id),
      entityType: "review_task",
      metadata: approvalSubmissionReviewTaskAuditMetadata({
        approval: artifacts.approval,
        task: artifacts.task
      }),
      request: input.request,
      requestId: input.requestId,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid
    });
    await appendWorkerAuditLogEntry({
      action: "approval.submitted",
      authority,
      client,
      createdAt: input.now,
      entityId: artifacts.approval.id,
      entityType: "approval",
      metadata: approvalSubmissionSubmittedAuditMetadata(artifacts.approval),
      request: input.request,
      requestId: input.requestId,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid
    });

    await client.query("COMMIT");
    inTransaction = false;

    return artifacts.approval;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "approval_submission_write_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "approval_submission_write_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function updateApprovalStatusInPostgres(input: {
  approvalId: string;
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  now: Date;
  request: Request;
  requestId: string;
  status: ApprovalStatus;
  tenantExternalKey: string;
}): Promise<WorkerApprovalRequest> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "approval.review",
      roles: authority.roles,
      tenantUuid
    });

    const approvalResult = await client.query(approvalRequestForStatusForUpdateSql, [
      tenantUuid,
      input.approvalId
    ]);
    const approvalRow = approvalResult.rows[0] as OperationalRecordDigestRow | undefined;

    if (!approvalRow) {
      throw approvalStatusError(404, "approval_not_found");
    }

    const approval = await approvalRequestFromOperationalRow({
      approvalId: input.approvalId,
      row: approvalRow,
      tenantExternalKey: input.tenantExternalKey
    });

    if (
      input.status === "approved" &&
      approvalResourceGovernanceStatus(approval) === "blocked"
    ) {
      throw approvalStatusError(409, "approval_resource_governance_blocked");
    }

    const taskResult = input.status === "pending"
      ? { rows: [] as QueryResultRow[] }
      : await client.query(approvalReviewTasksForUpdateSql, [
          tenantUuid,
          input.approvalId
        ]);
    const reviewTasks = await Promise.all(
      taskResult.rows.map((row) =>
        reviewTaskFromOperationalRecordRow(row as OperationalRecordDigestRow, input.tenantExternalKey)
      )
    );
    const artifacts = buildWorkerApprovalStatusArtifacts({
      approval,
      authority,
      now: input.now,
      reviewTasks,
      status: input.status
    });

    await upsertWorkerOperationalRecord({
      client,
      record: {
        completedAt: input.status === "pending" ? null : input.now.toISOString(),
        externalKey: artifacts.approval.id,
        occurredAt: artifacts.approval.submittedAt,
        orderIndex: 0,
        payload: { ...artifacts.approval },
        recordType: "approval_request",
        status: artifacts.approval.status,
        title: artifacts.approval.title
      },
      tenantUuid
    });

    for (const task of artifacts.tasks) {
      await upsertWorkerOperationalRecord({
        client,
        record: task,
        tenantUuid
      });
    }

    for (const notification of artifacts.notifications) {
      await upsertWorkerOperationalRecord({
        client,
        record: notification,
        tenantUuid
      });
    }

    await syncWorkerTemplateApprovalStatus({
      approval: artifacts.approval,
      client,
      now: input.now,
      status: input.status,
      tenantUuid
    });

    for (const task of artifacts.tasks) {
      await appendWorkerAuditLogEntry({
        action: "review.task.completed",
        authority,
        client,
        createdAt: input.now,
        entityId: task.externalKey,
        entityType: "review_task",
        metadata: {
          approvalId: artifacts.approval.id,
          approvalStatus: input.status,
          completedAt: input.now.toISOString()
        },
        request: input.request,
        requestId: input.requestId,
        tenantExternalKey: input.tenantExternalKey,
        tenantUuid
      });
    }

    await appendWorkerAuditLogEntry({
      action: "approval.status.updated",
      authority,
      client,
      createdAt: input.now,
      entityId: artifacts.approval.id,
      entityType: "approval_request",
      metadata: approvalStatusAuditMetadata(approval, input.status),
      request: input.request,
      requestId: input.requestId,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid
    });

    await client.query("COMMIT");
    inTransaction = false;

    return artifacts.approval;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "approval_status_write_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "approval_status_write_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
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
    subject: requiredGeneratedResourceText(
      standardRow.payload.subject,
      "progress_curriculum_standard_subject"
    )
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

async function readCurriculumCoverageFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  generatedAt: Date;
  request: Request;
  tenantExternalKey: string;
}): Promise<WorkerCurriculumCoverageReport> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "analytics.read",
      roles: authority.roles,
      tenantUuid
    });

    const assignmentResult = await client.query(curriculumCoverageAssignmentsReadModelSql, [
      tenantUuid
    ]);
    const submissionResult = await client.query(curriculumCoverageSubmissionRubricScoresReadModelSql, [
      tenantUuid
    ]);
    const standardResult = await client.query(curriculumCoverageCurriculumStandardsReadModelSql, [
      tenantUuid
    ]);
    const standards = await Promise.all(
      standardResult.rows.map((row) => curriculumStandardFromRow(row, input.tenantExternalKey))
    );
    const coverage = buildWorkerCurriculumCoverageReport({
      assignmentStandardIds: assignmentResult.rows.map(curriculumCoverageAssignmentStandardIdsFromRow),
      generatedAt: input.generatedAt.toISOString(),
      standards,
      submissionRubricScores: submissionResult.rows.map(curriculumCoverageRubricScoresFromRow),
      tenantExternalKey: input.tenantExternalKey
    });

    await client.query("COMMIT");
    inTransaction = false;

    return coverage;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "curriculum_coverage_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "curriculum_coverage_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readRiskRegisterFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  generatedAt: Date;
  request: Request;
  tenantExternalKey: string;
}): Promise<WorkerRiskRegister> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "analytics.read",
      roles: authority.roles,
      tenantUuid
    });

    const tenantProfileResult = await client.query(riskRegisterTenantProfileSql, [tenantUuid]);
    const launchPolicyResult = await client.query(launchOperationsPolicyReadModelSql, [tenantUuid]);
    const operationalResult = await client.query(riskRegisterOperationalReadModelSql, [
      tenantUuid,
      [...riskRegisterOperationalRecordTypes]
    ]);
    const aiSafetyResult = await client.query(aiSafetyEvaluationsReadModelSql, [tenantUuid]);
    const operationalRows = await riskRegisterVerifiedOperationalRows(
      operationalResult.rows,
      input.tenantExternalKey
    );
    const riskRegister = await buildWorkerRiskRegister({
      aiSafetyEvaluations: aiSafetyResult.rows.map((row) =>
        aiSafetyEvaluationFromRow(aiSafetyEvaluationRowFromQueryRow(row), input.tenantExternalKey)
      ),
      generatedAt: input.generatedAt.toISOString(),
      operationalRows,
      policy: launchOperationsPolicyFromRow(launchPolicyResult.rows[0]),
      tenantExternalKey: input.tenantExternalKey,
      tenantProfile: riskRegisterTenantProfileFromRow(
        tenantProfileResult.rows[0],
        input.tenantExternalKey
      )
    });

    await client.query("COMMIT");
    inTransaction = false;

    return riskRegister;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "risk_register_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "risk_register_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readProgressAnalyticsFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  generatedAt: Date;
  request: Request;
  tenantExternalKey: string;
}): Promise<WorkerProgressAnalytics> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "analytics.read",
      roles: authority.roles,
      tenantUuid
    });

    const classroomResult = await client.query(progressAnalyticsClassroomsReadModelSql, [
      tenantUuid
    ]);
    const studentResult = await client.query(progressAnalyticsStudentsReadModelSql, [tenantUuid]);
    const assignmentResult = await client.query(progressAnalyticsAssignmentsReadModelSql, [
      tenantUuid
    ]);
    const submissionResult = await client.query(progressAnalyticsSubmissionsReadModelSql, [
      tenantUuid
    ]);
    const standardResult = await client.query(progressAnalyticsCurriculumStandardsReadModelSql, [
      tenantUuid
    ]);
    const standards = await Promise.all(
      standardResult.rows.map((row) => curriculumStandardFromRow(row, input.tenantExternalKey))
    );
    const analytics = buildWorkerProgressAnalytics({
      assignments: assignmentResult.rows.map((row) =>
        progressAssignmentFromRow(row, input.tenantExternalKey)
      ),
      classrooms: classroomResult.rows.map(progressClassroomFromRow),
      generatedAt: input.generatedAt.toISOString(),
      standards,
      students: studentResult.rows.map(progressStudentFromRow),
      submissions: submissionResult.rows.map(progressSubmissionFromRow),
      tenantExternalKey: input.tenantExternalKey
    });

    await client.query("COMMIT");
    inTransaction = false;

    return analytics;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "progress_analytics_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "progress_analytics_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readStudentAssignmentsFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  now: Date;
  request: Request;
  requestId: string;
  studentId: string;
  tenantExternalKey: string;
}): Promise<WorkerStudentAssignment[]> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerAnyPermission({
      client,
      permissions: ["student.access", "assignment.review"],
      roles: authority.roles,
      tenantUuid
    });

    const studentResult = await client.query(studentAssignmentsStudentReadModelSql, [
      tenantUuid,
      input.studentId
    ]);
    const student = studentResult.rows[0]
      ? studentRowFromQueryRow(studentResult.rows[0])
      : undefined;

    if (!student?.student_external_key) {
      throw new WorkerAuthorizationError(404, "student_not_found");
    }

    if (student.status !== "active") {
      throw new WorkerAuthorizationError(403, "student_account_inactive");
    }

    if (!student.classroom_external_key) {
      throw new WorkerAuthorizationError(503, "student_classroom_reference_invalid");
    }

    const classroomId = student.classroom_external_key;

    assertWorkerStudentAssignmentScope({
      authority,
      student,
      studentId: input.studentId
    });

    const assignmentsResult = await client.query(studentAssignmentsReadModelSql, [
      tenantUuid,
      classroomId
    ]);
    const assignments = assignmentsResult.rows.map((row) =>
      studentAssignmentFromRow(row, {
        classroomId,
        tenantExternalKey: input.tenantExternalKey
      })
    );

    await appendWorkerAuditLogEntry({
      action: "student.assignments.read",
      authority,
      client,
      createdAt: input.now,
      entityId: input.studentId,
      entityType: "student",
      metadata: {
        assignmentCount: assignments.length,
        classroomId,
        organizationUnitId: student.organization_unit_external_key,
        sessionId: authority.externalKey
      },
      request: input.request,
      requestId: input.requestId,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid
    });

    await client.query("COMMIT");
    inTransaction = false;

    return assignments;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "student_assignments_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "student_assignments_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readTemplateLineageFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  generatedAt: string;
  request: Request;
  templateId: string;
  tenantExternalKey: string;
}): Promise<WorkerTemplateLineageReport> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "enterprise.read",
      roles: authority.roles,
      tenantUuid
    });

    const templateResult = await client.query(templateLineageTemplateReadModelSql, [
      tenantUuid,
      input.templateId
    ]);
    const templateRow = templateResult.rows[0];

    if (!templateRow) {
      throw new WorkerAuthorizationError(404, "template_not_found");
    }

    const template = templateLineageTemplateFromRow(templateRow, input.tenantExternalKey);

    if (!workerTemplateVisibleToAuthority({ authority, template })) {
      throw new WorkerAuthorizationError(403, "template_not_visible");
    }

    const auditResult = await client.query(templateLineageAuditReadModelSql, [
      tenantUuid,
      input.templateId
    ]);
    const assignmentResult = await client.query(templateLineageAssignmentsReadModelSql, [
      tenantUuid,
      input.templateId
    ]);
    const lineage = buildWorkerTemplateLineageReport({
      assignmentRows: assignmentResult.rows,
      auditRows: auditResult.rows,
      generatedAt: input.generatedAt,
      template,
      tenantExternalKey: input.tenantExternalKey
    });

    await client.query("COMMIT");
    inTransaction = false;

    return lineage;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "template_lineage_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "template_lineage_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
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

function decimalCents(value: unknown): number | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }

  if (typeof value === "number") {
    return Number.isFinite(value) ? value : undefined;
  }

  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);

    return Number.isFinite(parsed) ? parsed : undefined;
  }

  return undefined;
}

const aiCostPolicyDecimalStoragePattern = /^[0-9]+([.][0-9]{1,4})?$/;
const aiCostPolicyMaxCents = 99_999_999.9999;

function aiBudgetPolicyNumber(policy: Record<string, unknown>, key: string): number | undefined {
  if (!Object.prototype.hasOwnProperty.call(policy, key)) {
    return undefined;
  }

  const rawValue = policy[key];
  const value = decimalCents(rawValue);

  if (
    value === undefined ||
    value < 0 ||
    value > aiCostPolicyMaxCents ||
    (typeof rawValue === "string" && !aiCostPolicyDecimalStoragePattern.test(rawValue))
  ) {
    throw new Error("invalid_ai_budget_cost_policy");
  }

  return value;
}

function aiBudgetLimitFromRows(rows: QueryResultRow[]): number | undefined {
  const limits = rows
    .flatMap((row) => {
      const policy = isRecord(row.cost_policy) ? row.cost_policy : {};

      return [
        aiBudgetPolicyNumber(policy, "monthlyBudgetCents"),
        aiBudgetPolicyNumber(policy, "tenantMonthlyBudgetCents")
      ];
    })
    .filter((value): value is number => value !== undefined);

  return limits.length ? Math.max(...limits) : undefined;
}

function buildAiBudgetSummary(input: {
  costPolicyRows: QueryResultRow[];
  period: { end: string; start: string };
  usageRows: QueryResultRow[];
}): EnterpriseAiBudgetSummary {
  const usageRow = input.usageRows[0] ?? {};
  const budgetUsedCents = decimalCents(usageRow.used_cents) ?? 0;
  const budgetReservedCents = decimalCents(usageRow.reserved_cents) ?? 0;
  const budgetLimitCents = aiBudgetLimitFromRows(input.costPolicyRows);
  const budgetAvailableCents = budgetLimitCents === undefined
    ? undefined
    : Math.max(budgetLimitCents - budgetUsedCents - budgetReservedCents, 0);

  return {
    budgetAvailableCents,
    budgetLimitCents,
    budgetReservedCents,
    budgetUsedCents,
    periodEnd: input.period.end,
    periodStart: input.period.start
  };
}

function aiModelConfigPayloadError(): Error {
  return new Error("invalid_ai_model_config_payload");
}

function aiModelConfigProviderKey(value: unknown): EnterpriseAiProviderKey {
  const candidate = nonEmptyString(value);

  if (!candidate || !enterpriseAiProviderKeys.has(candidate as EnterpriseAiProviderKey)) {
    throw aiModelConfigPayloadError();
  }

  return candidate as EnterpriseAiProviderKey;
}

function aiModelConfigModality(value: unknown): EnterpriseAiJobModality {
  const candidate = nonEmptyString(value);

  if (!candidate || !enterpriseAiJobModalities.has(candidate as EnterpriseAiJobModality)) {
    throw aiModelConfigPayloadError();
  }

  return candidate as EnterpriseAiJobModality;
}

function aiModelConfigStatus(value: unknown): EnterpriseAiModelConfigStatus {
  const candidate = nonEmptyString(value);

  if (
    !candidate ||
    !enterpriseAiModelConfigStatuses.has(candidate as EnterpriseAiModelConfigStatus)
  ) {
    throw aiModelConfigPayloadError();
  }

  return candidate as EnterpriseAiModelConfigStatus;
}

function aiModelConfigPolicyObject(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) {
    throw aiModelConfigPayloadError();
  }

  return value;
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

function aiModelConfigFromRow(
  row: AiModelConfigRow,
  tenantExternalKey: string
): EnterpriseAiModelConfig {
  const id = nonEmptyString(row.id);
  const modelId = nonEmptyString(row.model_id);
  const displayName = nonEmptyString(row.display_name);
  const tenantId = nonEmptyString(row.tenant_external_key);
  const createdAt = isoTimestamp(row.created_at);
  const updatedAt = isoTimestamp(row.updated_at);

  if (
    !id ||
    !modelId ||
    !displayName ||
    !createdAt ||
    !updatedAt ||
    (tenantId !== undefined && tenantId !== tenantExternalKey)
  ) {
    throw aiModelConfigPayloadError();
  }

  return {
    capabilities: aiModelConfigPolicyObject(row.capabilities),
    costPolicy: aiModelConfigPolicyObject(row.cost_policy),
    createdAt,
    displayName,
    id,
    modality: aiModelConfigModality(row.modality),
    modelId,
    providerKey: aiModelConfigProviderKey(row.provider_key),
    safetyPolicy: aiModelConfigPolicyObject(row.safety_policy),
    status: aiModelConfigStatus(row.status),
    ...(tenantId ? { tenantId } : {}),
    updatedAt
  };
}

function aiProviderCredentialPayloadError(): Error {
  return new Error("invalid_ai_provider_credential_payload");
}

function aiProviderCredentialStatus(value: unknown): EnterpriseAiProviderCredentialStatus {
  const candidate = nonEmptyString(value);
  const statuses = new Set<EnterpriseAiProviderCredentialStatus>([
    "active",
    "disabled",
    "rotating"
  ]);

  if (!candidate || !statuses.has(candidate as EnterpriseAiProviderCredentialStatus)) {
    throw aiProviderCredentialPayloadError();
  }

  return candidate as EnterpriseAiProviderCredentialStatus;
}

function aiProviderCredentialType(value: unknown): EnterpriseAiProviderCredentialType {
  const candidate = nonEmptyString(value);
  const types = new Set<EnterpriseAiProviderCredentialType>([
    "encrypted_secret",
    "env",
    "external_vault"
  ]);

  if (!candidate || !types.has(candidate as EnterpriseAiProviderCredentialType)) {
    throw aiProviderCredentialPayloadError();
  }

  return candidate as EnterpriseAiProviderCredentialType;
}

function aiProviderCredentialModalities(value: unknown): EnterpriseAiJobModality[] {
  if (!Array.isArray(value)) {
    throw aiProviderCredentialPayloadError();
  }

  const modalities = value.map((item) => {
    const candidate = nonEmptyString(item);

    if (!candidate || !enterpriseAiJobModalities.has(candidate as EnterpriseAiJobModality)) {
      throw aiProviderCredentialPayloadError();
    }

    return candidate as EnterpriseAiJobModality;
  });

  return [...new Set(modalities)];
}

function safeAiProviderCredentialMetadata(metadata: unknown): Record<string, unknown> {
  if (!isRecord(metadata)) {
    throw aiProviderCredentialPayloadError();
  }

  const credentialRotation = isRecord(metadata.credentialRotation)
    ? metadata.credentialRotation
    : undefined;

  if (!credentialRotation) {
    return {};
  }

  return {
    credentialRotation: {
      rotatedAt: nonEmptyString(credentialRotation.rotatedAt),
      rotatedFromCredentialId: nonEmptyString(credentialRotation.rotatedFromCredentialId),
      rotatedToCredentialId: nonEmptyString(credentialRotation.rotatedToCredentialId),
      rotationDueAt: nonEmptyString(credentialRotation.rotationDueAt),
      rotationReason: nonEmptyString(credentialRotation.rotationReason)
    }
  };
}

async function aiProviderCredentialSecretPreview(secretRef: string): Promise<string> {
  const scheme = secretRef.includes("://")
    ? secretRef.split("://")[0]?.toLowerCase() || "secret"
    : "env";

  return `${scheme}:configured:${(await sha256Hex(secretRef)).slice(0, 12)}`;
}

async function aiProviderCredentialFromRow(
  row: QueryResultRow,
  tenantExternalKey: string
): Promise<EnterpriseAiProviderCredentialResponse> {
  const id = nonEmptyString(row.id);
  const tenantId = nonEmptyString(row.tenant_external_key);
  const displayName = nonEmptyString(row.display_name);
  const secretRef = nonEmptyString(row.secret_ref);
  const status = aiProviderCredentialStatus(row.status);
  const disabledAt = isoTimestamp(row.disabled_at);
  const rotatedFromCredentialId = nonEmptyString(row.rotated_from_credential_id);
  const rotationReason = nonEmptyString(row.rotation_reason);
  const rotationDueAt = isoTimestamp(row.rotation_due_at);
  const rotatedAt = isoTimestamp(row.rotated_at);
  const createdAt = isoTimestamp(row.created_at);
  const updatedAt = isoTimestamp(row.updated_at);
  const lastUsedAt = isoTimestamp(row.last_used_at);

  if (
    !id ||
    tenantId !== tenantExternalKey ||
    !displayName ||
    !secretRef ||
    !createdAt ||
    !updatedAt
  ) {
    throw aiProviderCredentialPayloadError();
  }

  if (
    (status === "disabled" && !disabledAt) ||
    (status !== "disabled" && disabledAt)
  ) {
    throw aiProviderCredentialPayloadError();
  }

  if (rotatedFromCredentialId && (!rotatedAt || !rotationReason)) {
    throw aiProviderCredentialPayloadError();
  }

  return {
    allowedModalities: aiProviderCredentialModalities(row.allowed_modalities),
    createdAt,
    credentialType: aiProviderCredentialType(row.credential_type),
    ...(disabledAt ? { disabledAt } : {}),
    displayName,
    ...(nonEmptyString(row.external_key) ? { externalKey: nonEmptyString(row.external_key) } : {}),
    id,
    ...(lastUsedAt ? { lastUsedAt } : {}),
    metadata: safeAiProviderCredentialMetadata(row.metadata),
    providerKey: aiModelConfigProviderKey(row.provider_key),
    ...(rotatedAt ? { rotatedAt } : {}),
    ...(rotatedFromCredentialId ? { rotatedFromCredentialId } : {}),
    ...(rotationDueAt ? { rotationDueAt } : {}),
    ...(rotationReason ? { rotationReason } : {}),
    secretRef: await aiProviderCredentialSecretPreview(secretRef),
    status,
    tenantId,
    updatedAt
  };
}

const defaultProviderObservabilityPolicy: ProviderObservabilityPolicy = {
  costAnomalyMultiplier: 2,
  failureRateThreshold: 0.1,
  latencySlaMs: 60_000,
  minimumSampleSize: 5
};

function aiJobPayloadError(): Error {
  return new Error("invalid_ai_job_payload");
}

function aiJobStatus(value: unknown): EnterpriseAiJobStatus {
  const candidate = nonEmptyString(value);

  if (!candidate || !enterpriseAiJobStatuses.has(candidate as EnterpriseAiJobStatus)) {
    throw aiJobPayloadError();
  }

  return candidate as EnterpriseAiJobStatus;
}

function aiJobOptionalPositiveNumber(value: unknown): number | undefined {
  const parsed = decimalCents(value);

  if (parsed === undefined) {
    return undefined;
  }

  if (parsed < 0) {
    throw aiJobPayloadError();
  }

  return parsed;
}

function aiJobOptionalNonNegativeInteger(value: unknown): number | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }

  const parsed = Number(value);

  if (!Number.isFinite(parsed) || parsed < 0) {
    throw aiJobPayloadError();
  }

  return Math.round(parsed);
}

function aiProviderObservabilityWindowHours(params: URLSearchParams): number {
  return boundedIntegerQueryParam(params, "windowHours", 1, 720) ?? 24;
}

const aiJobSubmissionAllowedKeys = new Set([
  "input",
  "metadata",
  "modality",
  "modelId",
  "priority",
  "providerKey",
  "startTimeoutSeconds",
  "webhookUrl"
]);
const aiJobPayloadBinaryFieldPattern =
  /(^|[_-])(b64[_-]?json|b64|base64|base64[_-]?content|image[_-]?base64|audio[_-]?base64|video[_-]?base64|model3d[_-]?base64|binary|bytes|byte[_-]?array|raw[_-]?data)([_-]|$)/i;
const aiJobPayloadInlineDataUrlPattern = /^data:[^;,\s]+;base64,/i;
const aiJobPayloadMaxDepth = 6;
const aiJobPayloadMaxEntries = 200;
const workerIdempotencyKeyPattern = /^[A-Za-z0-9._:-]+$/;

function aiJobSubmissionInputError(): WorkerAuthorizationError {
  return new WorkerAuthorizationError(400, "invalid_request_body");
}

function normalizedFieldName(value: string): string {
  return value.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
}

function assertAiJobSubmissionPayloadValue(
  value: unknown,
  state: { entries: number; seen: WeakSet<object> },
  path: (string | number)[] = []
): void {
  if (path.length > aiJobPayloadMaxDepth) {
    throw aiJobSubmissionInputError();
  }

  if (typeof value === "string") {
    if (aiJobPayloadInlineDataUrlPattern.test(value.trim())) {
      throw aiJobSubmissionInputError();
    }

    return;
  }

  if (value === null || typeof value !== "object") {
    return;
  }

  if (state.seen.has(value)) {
    throw aiJobSubmissionInputError();
  }

  state.seen.add(value);

  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) {
      state.entries += 1;

      if (state.entries > aiJobPayloadMaxEntries) {
        throw aiJobSubmissionInputError();
      }

      assertAiJobSubmissionPayloadValue(item, state, [...path, index]);
    }

    return;
  }

  for (const [key, nestedValue] of Object.entries(value)) {
    state.entries += 1;

    if (state.entries > aiJobPayloadMaxEntries) {
      throw aiJobSubmissionInputError();
    }

    const normalized = normalizedFieldName(key);

    if (
      outboxSecretFieldPattern.test(normalized) ||
      aiJobPayloadBinaryFieldPattern.test(normalized)
    ) {
      throw aiJobSubmissionInputError();
    }

    assertAiJobSubmissionPayloadValue(nestedValue, state, [...path, key]);
  }
}

function aiJobSubmissionPayloadObject(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) {
    throw aiJobSubmissionInputError();
  }

  assertAiJobSubmissionPayloadValue(value, {
    entries: 0,
    seen: new WeakSet<object>()
  });

  return value;
}

function aiJobSubmissionProviderKey(value: unknown): EnterpriseAiProviderKey | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  const candidate = nonEmptyString(value);

  if (!candidate || !enterpriseAiProviderKeys.has(candidate as EnterpriseAiProviderKey)) {
    throw aiJobSubmissionInputError();
  }

  return candidate as EnterpriseAiProviderKey;
}

function aiJobSubmissionModality(value: unknown): EnterpriseAiJobModality {
  const candidate = nonEmptyString(value);

  if (!candidate || !enterpriseAiJobModalities.has(candidate as EnterpriseAiJobModality)) {
    throw aiJobSubmissionInputError();
  }

  return candidate as EnterpriseAiJobModality;
}

function workerDefaultProviderForModality(
  modality: EnterpriseAiJobModality
): EnterpriseAiProviderKey {
  if (modality === "image" || modality === "embedding") {
    return "openai";
  }

  if (modality === "video" || modality === "audio" || modality === "model3d") {
    return "fal";
  }

  return "google";
}

function optionalAiJobPriority(value: unknown): "low" | "normal" | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (value === "low" || value === "normal") {
    return value;
  }

  throw aiJobSubmissionInputError();
}

function optionalAiJobStartTimeoutSeconds(value: unknown): number | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > 600
  ) {
    throw aiJobSubmissionInputError();
  }

  return value;
}

function optionalHttpsWebhookUrl(value: unknown): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  const candidate = nonEmptyString(value);

  if (!candidate || candidate.length > 2000) {
    throw aiJobSubmissionInputError();
  }

  try {
    const parsed = new URL(candidate);

    if (parsed.protocol !== "https:") {
      throw aiJobSubmissionInputError();
    }

    return parsed.toString();
  } catch (error) {
    if (error instanceof WorkerAuthorizationError) {
      throw error;
    }

    throw aiJobSubmissionInputError();
  }
}

async function submitAiJobInputFromRequest(request: Request): Promise<SubmitEnterpriseAiJobInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 32_768) {
    throw aiJobSubmissionInputError();
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (!contentType.includes("application/json")) {
    throw aiJobSubmissionInputError();
  }

  const rawBody = await request.text();

  if (!rawBody.trim() || rawBody.length > 32_768) {
    throw aiJobSubmissionInputError();
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(rawBody) as unknown;
  } catch {
    throw aiJobSubmissionInputError();
  }

  if (!isRecord(parsed) || Object.keys(parsed).some((key) => !aiJobSubmissionAllowedKeys.has(key))) {
    throw aiJobSubmissionInputError();
  }

  const modality = aiJobSubmissionModality(parsed.modality);
  const providerKey = aiJobSubmissionProviderKey(parsed.providerKey);
  const modelId = nonEmptyString(parsed.modelId);

  if (!modelId || modelId.length > 240) {
    throw aiJobSubmissionInputError();
  }

  return {
    input: aiJobSubmissionPayloadObject(parsed.input),
    ...(parsed.metadata !== undefined
      ? { metadata: aiJobSubmissionPayloadObject(parsed.metadata) }
      : {}),
    modality,
    modelId,
    ...(optionalAiJobPriority(parsed.priority)
      ? { priority: optionalAiJobPriority(parsed.priority) }
      : {}),
    ...(providerKey ? { providerKey } : {}),
    ...(optionalAiJobStartTimeoutSeconds(parsed.startTimeoutSeconds)
      ? { startTimeoutSeconds: optionalAiJobStartTimeoutSeconds(parsed.startTimeoutSeconds) }
      : {}),
    ...(optionalHttpsWebhookUrl(parsed.webhookUrl)
      ? { webhookUrl: optionalHttpsWebhookUrl(parsed.webhookUrl) }
      : {})
  };
}

function workerIdempotencyKeyFromRequest(request: Request): string {
  const key = request.headers.get("Idempotency-Key")?.trim();

  if (!key) {
    throw new WorkerAuthorizationError(400, "idempotency_key_required");
  }

  if (key.length < 8 || key.length > 160 || !workerIdempotencyKeyPattern.test(key)) {
    throw new WorkerAuthorizationError(400, "invalid_idempotency_key");
  }

  return key;
}

async function workerEnterpriseRequestHash(input: {
  body: unknown;
  operationKey: string;
  requestMethod: string;
  requestPath: string;
}): Promise<string> {
  return sha256Hex(
    canonicalOperationalRecordPayload({
      body: input.body,
      operationKey: input.operationKey,
      requestMethod: input.requestMethod.toUpperCase(),
      requestPath: input.requestPath
    })
  );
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

function idempotencyLockedUntilExpired(value: unknown): boolean {
  const timestamp = timestampMs(value);

  return timestamp === undefined || timestamp <= Date.now();
}

function idempotencyResponseBody(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new WorkerAuthorizationError(409, "idempotency_replay_invalid");
  }

  assertNoOutboxSecretFields(value, () => new WorkerAuthorizationError(409, "idempotency_replay_invalid"));
  return value;
}

async function claimWorkerIdempotencyKey(input: {
  actorUserUuid: string;
  client: PostgresClientLike;
  idempotencyKey: string;
  requestHash: string;
  tenantUuid: string;
}): Promise<WorkerIdempotencyClaim> {
  const lockTtlSeconds = 15 * 60;
  const inserted = await input.client.query(apiIdempotencyInsertSql, [
    input.tenantUuid,
    input.actorUserUuid,
    aiJobSubmissionOperationKey,
    input.idempotencyKey,
    input.requestHash,
    aiJobSubmissionRoutePath,
    lockTtlSeconds
  ]);
  const insertedId = nonEmptyString(inserted.rows[0]?.id);

  if (insertedId) {
    return {
      recordId: insertedId,
      status: "started"
    };
  }

  const existing = await input.client.query(apiIdempotencySelectForUpdateSql, [
    input.tenantUuid,
    aiJobSubmissionOperationKey,
    input.idempotencyKey
  ]);
  const row = existing.rows[0];

  if (!row) {
    throw new WorkerAuthorizationError(409, "idempotency_key_unavailable");
  }

  if (row.request_hash !== input.requestHash) {
    throw new WorkerAuthorizationError(409, "idempotency_key_conflict");
  }

  if (row.status === "completed") {
    const responseStatus = Number(row.response_status ?? 0);

    if (responseStatus < 200 || responseStatus > 599) {
      throw new WorkerAuthorizationError(409, "idempotency_replay_invalid");
    }

    return {
      responseBody: idempotencyResponseBody(row.response_body),
      responseStatus,
      status: "replayed"
    };
  }

  if (row.status === "processing" && !idempotencyLockedUntilExpired(row.locked_until)) {
    throw new WorkerAuthorizationError(409, "idempotency_key_processing");
  }

  const restarted = await input.client.query(apiIdempotencyRestartSql, [
    nonEmptyString(row.id) ?? "",
    input.actorUserUuid,
    input.requestHash,
    aiJobSubmissionRoutePath,
    lockTtlSeconds,
    input.tenantUuid
  ]);
  const restartedId = nonEmptyString(restarted.rows[0]?.id);

  if (!restartedId) {
    throw new WorkerAuthorizationError(409, "idempotency_key_unavailable");
  }

  return {
    recordId: restartedId,
    status: "started"
  };
}

async function completeWorkerIdempotencyKey(input: {
  client: PostgresClientLike;
  recordId: string;
  responseBody: Record<string, unknown>;
  responseStatus: number;
  tenantUuid: string;
}): Promise<void> {
  assertNoOutboxSecretFields(
    input.responseBody,
    () => new WorkerAuthorizationError(409, "idempotency_response_invalid")
  );
  const result = await input.client.query(apiIdempotencyCompleteSql, [
    input.recordId,
    input.responseBody,
    input.responseStatus,
    input.tenantUuid
  ]);

  if (!result.rows[0]) {
    throw new WorkerAuthorizationError(409, "idempotency_key_unavailable");
  }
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

function aiJobFromRow(row: AiJobRow, tenantExternalKey: string): EnterpriseAiJob {
  const id = nonEmptyString(row.id);
  const tenantId = nonEmptyString(row.tenant_external_key);
  const providerKey = aiModelConfigProviderKey(row.provider_key);
  const modelId = nonEmptyString(row.model_id);
  const metadata = aiModelConfigPolicyObject(row.metadata);
  const modality = aiModelConfigModality(metadata.modality ?? "multimodal");
  const input = aiModelConfigPolicyObject(row.input);
  const createdAt = isoTimestamp(row.created_at);
  const updatedAt = isoTimestamp(row.updated_at);
  const completedAt = isoTimestamp(row.completed_at);
  const createdAtMs = createdAt ? timestampMs(createdAt) : undefined;
  const updatedAtMs = updatedAt ? timestampMs(updatedAt) : undefined;
  const completedAtMs = completedAt ? timestampMs(completedAt) : undefined;
  const costCents = aiJobOptionalPositiveNumber(row.cost_cents);
  const errorMessage = nonEmptyString(row.error_message);
  const externalGatewayRequestId = nonEmptyString(row.external_gateway_request_id);
  const externalRequestId = nonEmptyString(row.external_request_id);
  const latencyMs = aiJobOptionalNonNegativeInteger(row.latency_ms);
  const promptHash = nonEmptyString(row.prompt_hash);
  const requestedByUserId = nonEmptyString(row.requested_by_external_key);
  const status = aiJobStatus(row.status);

  assertNoOutboxSecretFields(input, aiJobPayloadError);
  assertNoOutboxSecretFields(metadata, aiJobPayloadError);

  if (row.output !== null && row.output !== undefined) {
    assertNoOutboxSecretFields(row.output, aiJobPayloadError);
  }

  if (
    !id ||
    tenantId !== tenantExternalKey ||
    !modelId ||
    !createdAt ||
    !updatedAt ||
    createdAtMs === undefined ||
    updatedAtMs === undefined ||
    createdAtMs > Date.now() + 300_000 ||
    updatedAtMs < createdAtMs ||
    (completedAtMs !== undefined && completedAtMs < createdAtMs) ||
    (["succeeded", "failed", "cancelled"].includes(status) && !completedAt)
  ) {
    throw aiJobPayloadError();
  }

  return {
    ...(completedAt ? { completedAt } : {}),
    ...(costCents !== undefined ? { costCents } : {}),
    createdAt,
    ...(errorMessage ? { errorMessage } : {}),
    ...(externalGatewayRequestId ? { externalGatewayRequestId } : {}),
    ...(externalRequestId ? { externalRequestId } : {}),
    id,
    input,
    ...(latencyMs !== undefined ? { latencyMs } : {}),
    metadata,
    modality,
    modelId,
    ...(row.output !== null && row.output !== undefined ? { output: row.output } : {}),
    ...(promptHash ? { promptHash } : {}),
    providerKey,
    ...(requestedByUserId ? { requestedByUserId } : {}),
    status,
    tenantId,
    updatedAt
  };
}

function mediaAssetPayloadError(): Error {
  return new Error("invalid_ai_media_asset_payload");
}

function mediaAssetStorageProvider(value: unknown): EnterpriseMediaAssetStorageProvider {
  const candidate = nonEmptyString(value);

  if (candidate === "r2" || candidate === "s3" || candidate === "local") {
    return candidate;
  }

  throw mediaAssetPayloadError();
}

function mediaAssetStatus(value: unknown): EnterpriseMediaAssetStatus {
  const candidate = nonEmptyString(value);

  if (candidate === "available" || candidate === "quarantined" || candidate === "deleted") {
    return candidate;
  }

  throw mediaAssetPayloadError();
}

function mediaAssetOptionalByteSize(value: unknown): number | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }

  const parsed = typeof value === "number"
    ? value
    : typeof value === "string" && value.trim()
      ? Number(value)
      : Number.NaN;

  if (!Number.isFinite(parsed) || parsed < 0) {
    throw mediaAssetPayloadError();
  }

  const rounded = Math.round(parsed);

  if (!Number.isSafeInteger(rounded)) {
    throw mediaAssetPayloadError();
  }

  return rounded;
}

function mediaAssetFromRow(
  row: MediaAssetRow,
  tenantExternalKey: string
): EnterpriseMediaAsset {
  const id = nonEmptyString(row.id);
  const tenantId = nonEmptyString(row.tenant_external_key);
  const createdByUserId = nonEmptyString(row.created_by_external_key);
  const generationJobId = nonEmptyString(row.generation_job_id);
  const storageProvider = mediaAssetStorageProvider(row.storage_provider);
  const storageKey = nonEmptyString(row.storage_key);
  const contentType = nonEmptyString(row.content_type);
  const byteSize = mediaAssetOptionalByteSize(row.byte_size);
  const checksum = nonEmptyString(row.checksum);
  const status = mediaAssetStatus(row.status);
  const metadata = aiModelConfigPolicyObject(row.metadata);
  const createdAt = isoTimestamp(row.created_at);
  const deletedAt = isoTimestamp(row.deleted_at);
  const createdAtMs = createdAt ? timestampMs(createdAt) : undefined;
  const deletedAtMs = deletedAt ? timestampMs(deletedAt) : undefined;

  assertNoOutboxSecretFields(metadata, mediaAssetPayloadError);

  if (
    !id ||
    tenantId !== tenantExternalKey ||
    !storageKey ||
    !contentType ||
    !createdAt ||
    createdAtMs === undefined ||
    createdAtMs > Date.now() + 300_000 ||
    (checksum !== undefined && !/^[a-f0-9]{64}$/i.test(checksum)) ||
    (deletedAtMs !== undefined && deletedAtMs < createdAtMs) ||
    (status === "deleted" && !deletedAt) ||
    (status !== "deleted" && deletedAt)
  ) {
    throw mediaAssetPayloadError();
  }

  return {
    ...(byteSize !== undefined ? { byteSize } : {}),
    ...(checksum ? { checksum } : {}),
    contentType,
    createdAt,
    ...(createdByUserId ? { createdByUserId } : {}),
    ...(deletedAt ? { deletedAt } : {}),
    ...(generationJobId ? { generationJobId } : {}),
    id,
    metadata,
    status,
    storageKey,
    storageProvider,
    tenantId
  };
}

function webhookEventPayloadError(): Error {
  return new Error("invalid_ai_webhook_event_payload");
}

function webhookEventStatus(value: unknown): EnterpriseWebhookEventStatus {
  const candidate = nonEmptyString(value);

  if (
    candidate === "received" ||
    candidate === "processed" ||
    candidate === "failed" ||
    candidate === "ignored"
  ) {
    return candidate;
  }

  throw webhookEventPayloadError();
}

function webhookJsonObject(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) {
    throw webhookEventPayloadError();
  }

  assertNoOutboxSecretFields(value, webhookEventPayloadError);
  return value;
}

function webhookEventFromRow(
  row: WebhookEventRow,
  tenantExternalKey: string
): EnterpriseWebhookEvent {
  const id = nonEmptyString(row.id);
  const tenantId = nonEmptyString(row.tenant_external_key);
  const providerKey = aiModelConfigProviderKey(row.provider_key);
  const eventType = nonEmptyString(row.event_type);
  const externalEventId = nonEmptyString(row.external_event_id);
  const status = webhookEventStatus(row.status);
  const receivedAt = isoTimestamp(row.received_at);
  const processedAt = isoTimestamp(row.processed_at);
  const receivedAtMs = receivedAt ? timestampMs(receivedAt) : undefined;
  const processedAtMs = processedAt ? timestampMs(processedAt) : undefined;
  const headers = webhookJsonObject(row.headers);
  const payload = webhookJsonObject(row.payload);
  const errorMessage = nonEmptyString(row.error_message);

  if (
    !id ||
    tenantId !== tenantExternalKey ||
    providerKey !== "fal" ||
    !eventType ||
    !receivedAt ||
    receivedAtMs === undefined ||
    receivedAtMs > Date.now() + 300_000 ||
    (processedAtMs !== undefined && processedAtMs < receivedAtMs) ||
    (status === "received" && processedAt !== undefined) ||
    (status !== "received" && processedAt === undefined) ||
    (status === "failed" && !errorMessage)
  ) {
    throw webhookEventPayloadError();
  }

  return {
    ...(errorMessage ? { errorMessage } : {}),
    eventType,
    ...(externalEventId ? { externalEventId } : {}),
    headers,
    id,
    payload,
    ...(processedAt ? { processedAt } : {}),
    providerKey,
    receivedAt,
    status,
    ...(tenantId ? { tenantId } : {})
  };
}

function optionalWorkerNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function workerFalWebhookInputError(): WorkerAuthorizationError {
  return new WorkerAuthorizationError(400, "invalid_ai_webhook_payload");
}

const workerFalWebhookPayloadMaxBytes = 1_048_576;
const workerFalWebhookPayloadMaxDepth = 8;
const workerFalWebhookPayloadMaxEntries = 1_000;
const workerSignedWebhookTimestampPattern =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/;
const workerSignedWebhookSignaturePattern = /^(?:sha256=)?[A-Fa-f0-9]{64}$/;

function assertWorkerFalWebhookPayloadValue(
  value: unknown,
  state: { entries: number; seen: WeakSet<object> },
  depth = 0
): void {
  if (depth > workerFalWebhookPayloadMaxDepth) {
    throw workerFalWebhookInputError();
  }

  if (value === null || value === undefined) {
    return;
  }

  if (typeof value === "string") {
    if (value.length > 64_000) {
      throw workerFalWebhookInputError();
    }

    return;
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw workerFalWebhookInputError();
    }

    return;
  }

  if (typeof value === "boolean") {
    return;
  }

  if (typeof value !== "object") {
    throw workerFalWebhookInputError();
  }

  if (state.seen.has(value)) {
    throw workerFalWebhookInputError();
  }

  state.seen.add(value);

  if (Array.isArray(value)) {
    for (const item of value) {
      state.entries += 1;

      if (state.entries > workerFalWebhookPayloadMaxEntries) {
        throw workerFalWebhookInputError();
      }

      assertWorkerFalWebhookPayloadValue(item, state, depth + 1);
    }

    return;
  }

  for (const [key, nestedValue] of Object.entries(value)) {
    if (!key.trim() || key.length > 120) {
      throw workerFalWebhookInputError();
    }

    state.entries += 1;

    if (state.entries > workerFalWebhookPayloadMaxEntries) {
      throw workerFalWebhookInputError();
    }

    assertWorkerFalWebhookPayloadValue(nestedValue, state, depth + 1);
  }
}

async function falWebhookPayloadFromRequest(request: Request): Promise<Record<string, unknown>> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > workerFalWebhookPayloadMaxBytes) {
    throw workerFalWebhookInputError();
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (!contentType.includes("application/json")) {
    throw workerFalWebhookInputError();
  }

  const rawBody = await request.text();

  if (!rawBody.trim() || rawBody.length > workerFalWebhookPayloadMaxBytes) {
    throw workerFalWebhookInputError();
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(rawBody) as unknown;
  } catch {
    throw workerFalWebhookInputError();
  }

  if (!isRecord(parsed)) {
    throw workerFalWebhookInputError();
  }

  assertWorkerFalWebhookPayloadValue(parsed, {
    entries: 0,
    seen: new WeakSet<object>()
  });

  return parsed;
}

function requiredWorkerSignedWebhookHeader(
  request: Request,
  name: string,
  pattern: RegExp,
  missingCode: string,
  invalidCode: string
): string {
  const value = request.headers.get(name)?.trim();

  if (!value) {
    throw new WorkerAuthorizationError(400, missingCode);
  }

  if (/[\u0000-\u001f\u007f]/.test(value) || value.length > 240 || !pattern.test(value)) {
    throw new WorkerAuthorizationError(400, invalidCode);
  }

  return value;
}

function canonicalAiWebhookJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalAiWebhookJson).join(",")}]`;
  }

  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;

    return `{${Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalAiWebhookJson(record[key])}`)
      .join(",")}}`;
  }

  return JSON.stringify(value);
}

async function verifyWorkerAiWebhookSignature(input: {
  payload: Record<string, unknown>;
  secret?: string;
  signature: string;
  timestamp: string;
}): Promise<void> {
  const secret = input.secret?.trim();

  if (!secret) {
    throw new WorkerAuthorizationError(409, "ai_provider_webhook_secret_not_configured");
  }

  const timestamp = Date.parse(input.timestamp);

  if (!Number.isFinite(timestamp)) {
    throw new WorkerAuthorizationError(400, "ai_provider_webhook_timestamp_invalid");
  }

  if (Math.abs(Date.now() - timestamp) > 10 * 60 * 1000) {
    throw new WorkerAuthorizationError(401, "ai_provider_webhook_timestamp_outside_replay_window");
  }

  const providedSignature = input.signature.trim().replace(/^sha256=/i, "").toLowerCase();
  const expectedSignature = hexBytes(
    await hmacSha256(
      secret,
      `${input.timestamp}.${canonicalAiWebhookJson(input.payload)}`
    )
  );

  if (!(await timingSafeTokenMatch(providedSignature, expectedSignature))) {
    throw new WorkerAuthorizationError(401, "ai_provider_webhook_signature_invalid");
  }
}

function safeFalResultUrl(value: unknown): string | undefined {
  const raw = nonEmptyString(value);

  if (!raw) {
    return undefined;
  }

  try {
    const url = new URL(raw);

    if (url.protocol !== "https:" && url.protocol !== "http:") {
      return undefined;
    }

    url.username = "";
    url.password = "";
    url.search = "";
    url.hash = "";

    return url.toString();
  } catch {
    return undefined;
  }
}

function sanitizeFalMediaAssetForPersistence(value: unknown): Record<string, unknown> | undefined {
  const asset = typeof value === "string" ? { url: value } : isRecord(value) ? value : {};
  const output: Record<string, unknown> = {};
  const url = safeFalResultUrl(asset.url ?? asset.sourceUrl ?? asset.file_url ?? asset.fileUrl);
  const storageKey = nonEmptyString(asset.storageKey) ?? nonEmptyString(asset.storage_key);
  const storageProvider = nonEmptyString(asset.storageProvider) ?? nonEmptyString(asset.storage_provider);
  const contentType = nonEmptyString(asset.contentType) ?? nonEmptyString(asset.content_type);
  const fileName = nonEmptyString(asset.fileName) ?? nonEmptyString(asset.file_name);
  const width = optionalWorkerNumber(asset.width);
  const height = optionalWorkerNumber(asset.height);
  const durationSeconds =
    optionalWorkerNumber(asset.durationSeconds) ?? optionalWorkerNumber(asset.duration_seconds);
  const byteSize =
    optionalWorkerNumber(asset.byteSize) ??
    optionalWorkerNumber(asset.byte_size) ??
    optionalWorkerNumber(asset.file_size);
  const checksum = nonEmptyString(asset.checksum) ?? nonEmptyString(asset.sha256);

  if (url) {
    output.url = url;
  }

  if (storageKey) {
    output.storageKey = storageKey;
  }

  if (storageProvider) {
    output.storageProvider = storageProvider;
  }

  if (contentType) {
    output.contentType = contentType;
  }

  if (fileName) {
    output.fileName = fileName;
  }

  if (width !== undefined) {
    output.width = width;
  }

  if (height !== undefined) {
    output.height = height;
  }

  if (durationSeconds !== undefined) {
    output.durationSeconds = durationSeconds;
  }

  if (byteSize !== undefined) {
    output.byteSize = byteSize;
  }

  if (checksum) {
    output.checksum = checksum;
  }

  return Object.keys(output).length ? output : undefined;
}

function sanitizeFalMediaAssetListForPersistence(value: unknown): Record<string, unknown>[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }

  const assets = value
    .map((item) => sanitizeFalMediaAssetForPersistence(item))
    .filter((item): item is Record<string, unknown> => Boolean(item));

  return assets.length ? assets : undefined;
}

function sanitizeFalResultDataForPersistence(value: unknown): Record<string, unknown> {
  const data = isRecord(value) ? value : {};
  const output: Record<string, unknown> = {};
  const images = sanitizeFalMediaAssetListForPersistence(data.images);
  const mediaAssets = sanitizeFalMediaAssetListForPersistence(data.mediaAssets ?? data.media_assets);
  const seed = optionalWorkerNumber(data.seed);

  if (images) {
    output.images = images;
  }

  for (const key of ["image", "video", "audio", "model3d"] as const) {
    const asset = sanitizeFalMediaAssetForPersistence(data[key]);

    if (asset) {
      output[key] = asset;
    }
  }

  if (mediaAssets) {
    output.mediaAssets = mediaAssets;
  }

  if (seed !== undefined) {
    output.seed = seed;
  }

  return output;
}

function sanitizeFalWebhookPayloadForPersistence(payload: Record<string, unknown>): Record<string, unknown> {
  const error = isRecord(payload.error) ? payload.error : {};
  const output: Record<string, unknown> = {};
  const requestId =
    nonEmptyString(payload.requestId) ?? nonEmptyString(payload.request_id) ?? nonEmptyString(payload.id);
  const eventId = nonEmptyString(payload.eventId) ?? nonEmptyString(payload.event_id);
  const eventType =
    nonEmptyString(payload.eventType) ?? nonEmptyString(payload.event_type) ?? nonEmptyString(payload.type);
  const status = nonEmptyString(payload.status);
  const costCents = optionalWorkerNumber(payload.costCents) ?? optionalWorkerNumber(payload.cost_cents);
  const latencyMs = optionalWorkerNumber(payload.latencyMs) ?? optionalWorkerNumber(payload.latency_ms);
  const errorCode =
    nonEmptyString(payload.errorCode) ?? nonEmptyString(payload.error_code) ?? nonEmptyString(error.code);
  const data = sanitizeFalResultDataForPersistence(payload.data ?? payload.output ?? payload.result);
  const mediaAssets = sanitizeFalMediaAssetListForPersistence(payload.mediaAssets ?? payload.media_assets);

  if (requestId) {
    output.requestId = requestId;
  }

  if (eventId) {
    output.eventId = eventId;
  }

  if (eventType) {
    output.eventType = eventType;
  }

  if (status) {
    output.status = status;
  }

  if (costCents !== undefined) {
    output.costCents = costCents;
  }

  if (latencyMs !== undefined) {
    output.latencyMs = latencyMs;
  }

  if (Object.keys(data).length) {
    output.data = data;
  }

  if (mediaAssets) {
    output.mediaAssets = mediaAssets;
  }

  if (errorCode) {
    output.errorCode = errorCode;
  }

  output.redacted = true;

  return output;
}

function sanitizeFalWebhookHeadersForPersistence(headers: Record<string, unknown>): Record<string, unknown> {
  const output: Record<string, unknown> = {};
  const allowedHeaders = new Set([
    "content-type",
    "user-agent",
    "x-digentra-ai-timestamp",
    "x-fal-event-id",
    "x-fal-request-id",
    "x-request-id"
  ]);

  for (const [key, value] of Object.entries(headers)) {
    const normalizedKey = key.toLowerCase();

    if (!allowedHeaders.has(normalizedKey)) {
      continue;
    }

    const stringValue = nonEmptyString(value);

    if (stringValue) {
      output[normalizedKey] = stringValue.slice(0, 512);
    }
  }

  output.redacted = true;

  return output;
}

function falWebhookExternalRequestId(payload: Record<string, unknown>): string {
  const requestId =
    nonEmptyString(payload.request_id) ??
    nonEmptyString(payload.requestId) ??
    nonEmptyString(payload.external_request_id) ??
    nonEmptyString(payload.externalRequestId);

  if (!requestId) {
    throw new WorkerAuthorizationError(400, "fal_webhook_request_id_required");
  }

  return requestId;
}

function falWebhookStatus(payload: Record<string, unknown>): EnterpriseAiJobStatus {
  const status = (nonEmptyString(payload.status) ?? "succeeded").toLowerCase();

  if (status === "completed" || status === "success" || status === "succeeded") {
    return "succeeded";
  }

  if (status === "failed" || status === "error") {
    return "failed";
  }

  if (status === "cancelled" || status === "canceled") {
    return "cancelled";
  }

  if (status === "running" || status === "in_progress") {
    return "running";
  }

  return "queued";
}

function falWebhookData(payload: Record<string, unknown>): Record<string, unknown> {
  return sanitizeFalResultDataForPersistence(payload.data ?? payload.output ?? payload.result);
}

function sanitizeAiProviderCostCentsForWebhook(value: unknown): number | undefined {
  return typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 99_999_999.9999 &&
    Number(value.toFixed(4)) === value
    ? value
    : undefined;
}

function sanitizeAiProviderLatencyMsForWebhook(value: unknown): number | undefined {
  return typeof value === "number" &&
    Number.isFinite(value) &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= 2_147_483_647
    ? value
    : undefined;
}

function redactWorkerAiProviderErrorMessage(message: string): string {
  const redacted = message
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, "Bearer [redacted]")
    .replace(/\bBasic\s+[A-Za-z0-9._~+/-]+=*/gi, "Basic [redacted]")
    .replace(/\bsk-(?:proj-)?[A-Za-z0-9_-]{8,}\b/g, "[redacted]")
    .replace(/\bvault:\/\/[^\s,;]+/gi, "vault://[redacted]")
    .replace(/\b([a-z][a-z0-9+.-]*):\/\/([^/\s:@]+):([^/\s@]+)@/gi, "$1://[redacted]@")
    .replace(
      /\b(api[_-]?key|authorization|client[_-]?secret|password|secret|signature|token)=['"]?[^'"\s,;]+/gi,
      "$1=[redacted]"
    )
    .trim();

  return redacted.slice(0, 2_000) || "AI provider request failed.";
}

function falWebhookMediaAssetInputRows(input: {
  data: Record<string, unknown>;
  payload: Record<string, unknown>;
}): Record<string, unknown>[] {
  const explicitAssets =
    input.payload.mediaAssets ??
    input.payload.media_assets ??
    input.data.mediaAssets ??
    input.data.media_assets;
  const sanitizedExplicitAssets = sanitizeFalMediaAssetListForPersistence(explicitAssets);

  if (sanitizedExplicitAssets) {
    return sanitizedExplicitAssets;
  }

  const assets: Record<string, unknown>[] = [];
  const images = sanitizeFalMediaAssetListForPersistence(input.data.images);

  if (images) {
    for (const image of images) {
      assets.push({
        contentType: "image/png",
        ...image
      });
    }
  }

  for (const key of ["image", "video", "audio", "model3d"] as const) {
    const asset = sanitizeFalMediaAssetForPersistence(input.data[key]);

    if (asset) {
      assets.push(asset);
    }
  }

  return assets;
}

function falWebhookContentTypeForAsset(asset: Record<string, unknown>): string {
  const explicit = nonEmptyString(asset.contentType) ?? nonEmptyString(asset.content_type);

  if (explicit) {
    return explicit;
  }

  const url = nonEmptyString(asset.url) ?? nonEmptyString(asset.sourceUrl);

  if (url?.match(/\.(mp4|mov|webm)(?:$|\?)/i)) {
    return "video/mp4";
  }

  if (url?.match(/\.(mp3|wav|m4a)(?:$|\?)/i)) {
    return "audio/mpeg";
  }

  if (url?.match(/\.(glb|gltf)(?:$|\?)/i)) {
    return "model/gltf-binary";
  }

  if (url?.match(/\.obj(?:$|\?)/i)) {
    return "model/obj";
  }

  if (url?.match(/\.usdz(?:$|\?)/i)) {
    return "model/vnd.usdz+zip";
  }

  return "image/png";
}

function falWebhookExtensionForContentType(contentType: string): string {
  if (contentType.includes("video")) {
    return "mp4";
  }

  if (contentType.includes("audio")) {
    return "mp3";
  }

  if (contentType.includes("usdz")) {
    return "usdz";
  }

  if (contentType.includes("obj")) {
    return "obj";
  }

  if (contentType.includes("gltf")) {
    return "glb";
  }

  return "png";
}

async function falWebhookStorageKeyForAsset(input: {
  asset: Record<string, unknown>;
  contentType: string;
  externalRequestId: string;
  index: number;
}): Promise<string> {
  const explicitKey = nonEmptyString(input.asset.storageKey) ?? nonEmptyString(input.asset.storage_key);

  if (explicitKey) {
    return explicitKey;
  }

  return [
    "ai",
    "fal",
    input.externalRequestId,
    `${input.index + 1}-${(await sha256Hex(JSON.stringify(input.asset ?? null))).slice(0, 16)}.${falWebhookExtensionForContentType(input.contentType)}`
  ].join("/");
}

async function falCanonicalSha256Checksum(value: unknown, fallback: unknown): Promise<string> {
  const explicit = nonEmptyString(value)?.toLowerCase();

  return explicit?.match(/^[a-f0-9]{64}$/)
    ? explicit
    : sha256Hex(JSON.stringify(fallback ?? null));
}

async function insertFalWebhookEvent(input: {
  client: PostgresClientLike;
  eventType: string;
  externalEventId: string;
  headers: Record<string, unknown>;
  payload: Record<string, unknown>;
  tenantExternalKey: string;
  tenantUuid: string;
}): Promise<WorkerFalWebhookRegistration> {
  const inserted = await input.client.query(falWebhookEventInsertSql, [
    input.tenantUuid,
    input.eventType,
    input.externalEventId,
    input.headers,
    input.payload,
    input.tenantExternalKey
  ]);
  const insertedRow = inserted.rows[0];

  if (insertedRow) {
    return {
      event: webhookEventFromRow(insertedRow as WebhookEventRow, input.tenantExternalKey),
      replayed: false
    };
  }

  const existing = await input.client.query(falWebhookEventReplaySelectSql, [
    input.externalEventId
  ]);
  const existingEvent = existing.rows[0]
    ? webhookEventFromRow(existing.rows[0] as WebhookEventRow, nonEmptyString(existing.rows[0].tenant_external_key) ?? "")
    : undefined;

  if (!existingEvent) {
    throw new WorkerAuthorizationError(409, "fal_webhook_replay_unavailable");
  }

  if (existingEvent.tenantId && existingEvent.tenantId !== input.tenantExternalKey) {
    throw new WorkerAuthorizationError(403, "fal_webhook_replay_cross_tenant");
  }

  if (existingEvent.status === "processed" || existingEvent.status === "ignored") {
    return {
      event: existingEvent,
      replayed: true
    };
  }

  const reset = await input.client.query(falWebhookEventReplayResetSql, [
    existingEvent.id,
    input.tenantUuid,
    input.eventType,
    input.headers,
    input.payload,
    input.tenantExternalKey
  ]);
  const resetRow = reset.rows[0];

  if (!resetRow) {
    throw new WorkerAuthorizationError(409, "fal_webhook_replay_reset_failed");
  }

  return {
    event: webhookEventFromRow(resetRow as WebhookEventRow, input.tenantExternalKey),
    replayed: false
  };
}

async function updateFalWebhookEventStatus(input: {
  client: PostgresClientLike;
  errorMessage?: string;
  status: EnterpriseWebhookEventStatus;
  tenantExternalKey: string;
  tenantUuid: string;
  webhookEventId: string;
}): Promise<EnterpriseWebhookEvent> {
  const updated = await input.client.query(falWebhookEventStatusUpdateSql, [
    input.webhookEventId,
    input.status,
    input.errorMessage ?? null,
    input.tenantUuid,
    input.tenantExternalKey
  ]);
  const row = updated.rows[0];

  if (!row) {
    throw new WorkerAuthorizationError(404, "fal_webhook_event_not_found");
  }

  return webhookEventFromRow(row as WebhookEventRow, input.tenantExternalKey);
}

async function readFalAiJobByExternalRequestId(input: {
  client: PostgresClientLike;
  externalRequestId: string;
  tenantExternalKey: string;
  tenantUuid: string;
}): Promise<EnterpriseAiJob> {
  const result = await input.client.query(falAiGenerationJobByExternalRequestSql, [
    input.tenantUuid,
    input.externalRequestId
  ]);
  const row = result.rows[0];

  if (!row) {
    throw new WorkerAuthorizationError(404, "fal_webhook_job_not_found");
  }

  return aiJobFromRow(row as AiJobRow, input.tenantExternalKey);
}

async function readFalAiJobById(input: {
  client: PostgresClientLike;
  jobId: string;
  tenantExternalKey: string;
  tenantUuid: string;
}): Promise<EnterpriseAiJob> {
  const result = await input.client.query(aiGenerationJobReadModelSql, [
    input.tenantUuid,
    input.jobId
  ]);
  const row = result.rows[0];

  if (!row) {
    throw new WorkerAuthorizationError(404, "fal_webhook_job_not_found");
  }

  return aiJobFromRow(row as AiJobRow, input.tenantExternalKey);
}

async function enqueueFalAiOutboxEvent(input: {
  aggregateId?: string;
  aggregateType: string;
  client: PostgresClientLike;
  eventType: string;
  payload: Record<string, unknown>;
  tenantExternalKey: string;
  tenantUuid: string;
}): Promise<EnterpriseOutboxEvent> {
  assertNoOutboxSecretFields(input.payload, aiOutboxEventPayloadError);
  const result = await input.client.query(falOutboxEventInsertSql, [
    input.tenantUuid,
    input.aggregateType,
    input.aggregateId ?? null,
    input.eventType,
    input.payload,
    input.tenantExternalKey
  ]);
  const row = result.rows[0];

  if (!row) {
    throw new WorkerAuthorizationError(409, "fal_webhook_outbox_insert_failed");
  }

  return aiOutboxEventFromRow(row as AiOutboxEventRow, input.tenantExternalKey);
}

async function upsertFalWebhookMediaAssets(input: {
  client: PostgresClientLike;
  data: Record<string, unknown>;
  externalRequestId: string;
  jobId: string;
  payload: Record<string, unknown>;
  tenantExternalKey: string;
  tenantUuid: string;
}): Promise<EnterpriseMediaAsset[]> {
  const assetInputs = falWebhookMediaAssetInputRows({
    data: input.data,
    payload: input.payload
  });
  const assets: EnterpriseMediaAsset[] = [];

  for (const [index, asset] of assetInputs.entries()) {
    const contentType = falWebhookContentTypeForAsset(asset);
    const sourceUrl =
      nonEmptyString(asset.url) ??
      nonEmptyString(asset.sourceUrl) ??
      nonEmptyString(asset.file_url);
    const storageKey = await falWebhookStorageKeyForAsset({
      asset,
      contentType,
      externalRequestId: input.externalRequestId,
      index
    });
    const byteSize = optionalWorkerNumber(asset.byteSize) ?? optionalWorkerNumber(asset.byte_size);
    const metadata = {
      ...asset,
      externalRequestId: input.externalRequestId,
      sourceUrl
    };

    assertNoOutboxSecretFields(metadata, mediaAssetPayloadError);

    const result = await input.client.query(falMediaAssetUpsertSql, [
      input.tenantUuid,
      input.jobId,
      nonEmptyString(asset.storageProvider) ?? nonEmptyString(asset.storage_provider) ?? "r2",
      storageKey,
      contentType,
      byteSize ?? null,
      await falCanonicalSha256Checksum(asset.checksum, sourceUrl ?? asset),
      metadata,
      input.tenantExternalKey
    ]);
    const row = result.rows[0];

    if (!row) {
      throw new WorkerAuthorizationError(409, "fal_webhook_media_asset_upsert_failed");
    }

    assets.push(mediaAssetFromRow(row as MediaAssetRow, input.tenantExternalKey));
  }

  return assets;
}

async function processFalAiWebhookInPostgres(input: {
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  headers: Record<string, unknown>;
  payload: Record<string, unknown>;
  tenantExternalKey: string;
}): Promise<ProcessEnterpriseAiWebhookResult> {
  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);

    const safeHeaders = sanitizeFalWebhookHeadersForPersistence(input.headers);
    const safeWebhookPayload = sanitizeFalWebhookPayloadForPersistence(input.payload);
    const externalRequestId = falWebhookExternalRequestId(input.payload);
    const externalEventId =
      nonEmptyString(input.payload.eventId) ??
      nonEmptyString(input.payload.event_id) ??
      nonEmptyString(input.payload.id) ??
      `fal_${externalRequestId}_${(await sha256Hex(JSON.stringify(safeWebhookPayload ?? null))).slice(0, 16)}`;
    const eventType =
      nonEmptyString(input.payload.eventType) ??
      nonEmptyString(input.payload.event_type) ??
      nonEmptyString(input.payload.type) ??
      "fal.queue.result";
    const webhookRegistration = await insertFalWebhookEvent({
      client,
      eventType,
      externalEventId,
      headers: safeHeaders,
      payload: safeWebhookPayload,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid
    });
    const job = await readFalAiJobByExternalRequestId({
      client,
      externalRequestId,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid
    });

    if (webhookRegistration.replayed) {
      await client.query("COMMIT");
      inTransaction = false;

      return {
        job,
        mediaAssets: [],
        outboxEvents: [],
        webhookEvent: webhookRegistration.event
      };
    }

    const status = falWebhookStatus(input.payload);
    const data = falWebhookData(input.payload);
    const costCents = sanitizeAiProviderCostCentsForWebhook(
      optionalWorkerNumber(input.payload.costCents) ?? optionalWorkerNumber(input.payload.cost_cents)
    );
    const latencyMs = sanitizeAiProviderLatencyMsForWebhook(
      optionalWorkerNumber(input.payload.latencyMs) ?? optionalWorkerNumber(input.payload.latency_ms)
    );
    const errorRecord = isRecord(input.payload.error) ? input.payload.error : {};
    const rawErrorMessage =
      nonEmptyString(input.payload.error) ??
      nonEmptyString(input.payload.errorMessage) ??
      nonEmptyString(errorRecord.message);
    const errorMessage = rawErrorMessage
      ? redactWorkerAiProviderErrorMessage(rawErrorMessage)
      : undefined;

    assertNoOutboxSecretFields(data, aiJobPayloadError);

    const updatedJob = await client.query(falAiGenerationJobUpdateSql, [
      job.id,
      status,
      data,
      errorMessage ?? null,
      costCents ?? null,
      latencyMs ?? null,
      {
        providerWebhook: safeWebhookPayload,
        webhookEventId: webhookRegistration.event.id,
        webhookProcessedAt: new Date().toISOString()
      },
      tenantUuid
    ]);

    if (!updatedJob.rows[0]) {
      throw new WorkerAuthorizationError(404, "fal_webhook_job_not_found");
    }

    if (status === "succeeded") {
      await client.query(falAiBudgetCommitSql, [
        job.id,
        costCents ?? null,
        {
          committedAt: new Date().toISOString()
        },
        tenantUuid
      ]);
    } else if (status === "failed" || status === "cancelled") {
      await client.query(falAiBudgetReleaseSql, [
        job.id,
        {
          releaseReason: `provider_${status}`,
          releasedAt: new Date().toISOString()
        },
        tenantUuid
      ]);
    }

    const completedJob = await readFalAiJobById({
      client,
      jobId: job.id,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid
    });
    const mediaAssets = status === "succeeded"
      ? await upsertFalWebhookMediaAssets({
          client,
          data,
          externalRequestId,
          jobId: job.id,
          payload: safeWebhookPayload,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        })
      : [];
    const outboxEvents: EnterpriseOutboxEvent[] = [
      await enqueueFalAiOutboxEvent({
        aggregateId: job.id,
        aggregateType: "ai_generation_job",
        client,
        eventType: status === "succeeded" ? "ai.generation.succeeded" : "ai.generation.updated",
        payload: {
          externalRequestId,
          jobId: job.id,
          providerKey: "fal",
          status,
          webhookEventId: webhookRegistration.event.id
        },
        tenantExternalKey: input.tenantExternalKey,
        tenantUuid
      })
    ];

    for (const asset of mediaAssets) {
      outboxEvents.push(await enqueueFalAiOutboxEvent({
        aggregateId: asset.id,
        aggregateType: "media_asset",
        client,
        eventType: "ai.media_asset.available",
        payload: {
          assetId: asset.id,
          contentType: asset.contentType,
          generationJobId: job.id,
          storageKey: asset.storageKey
        },
        tenantExternalKey: input.tenantExternalKey,
        tenantUuid
      }));
    }

    const webhookEvent = await updateFalWebhookEventStatus({
      client,
      status: "processed",
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid,
      webhookEventId: webhookRegistration.event.id
    });

    await client.query("COMMIT");
    inTransaction = false;

    return {
      job: completedJob,
      mediaAssets,
      outboxEvents,
      webhookEvent
    };
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "ai_fal_webhook_write_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "ai_fal_webhook_write_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

const mediaAssetAccessDefaultSeconds = 300;

type RemoteMediaStorageConfig = {
  accessKeyId: string;
  bucket: string;
  endpoint: string;
  region: string;
  secretAccessKey: string;
};

function mediaStorageEnvValue(env: ApiWorkerBindings, key: keyof ApiWorkerBindings): string | undefined {
  const value = env[key];

  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function mediaAssetAccessExpiresAt(now: Date, expiresInSeconds?: number): string {
  return new Date(now.getTime() + (expiresInSeconds ?? mediaAssetAccessDefaultSeconds) * 1000)
    .toISOString();
}

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (char) =>
    `%${char.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function encodedPathSegments(...segments: string[]): string {
  return `/${segments
    .flatMap((segment) => segment.split("/"))
    .filter(Boolean)
    .map(encodeRfc3986)
    .join("/")}`;
}

function canonicalQueryString(params: [string, string][]): string {
  return [...params]
    .sort(([leftKey, leftValue], [rightKey, rightValue]) =>
      leftKey === rightKey ? leftValue.localeCompare(rightValue) : leftKey.localeCompare(rightKey)
    )
    .map(([key, value]) => `${encodeRfc3986(key)}=${encodeRfc3986(value)}`)
    .join("&");
}

function arrayBufferFromBytes(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);

  copy.set(bytes);

  return copy.buffer;
}

async function hmacSha256(key: string | Uint8Array, value: string): Promise<Uint8Array> {
  const rawKey = typeof key === "string" ? new TextEncoder().encode(key) : key;
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    arrayBufferFromBytes(rawKey),
    {
      hash: "SHA-256",
      name: "HMAC"
    },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    cryptoKey,
    arrayBufferFromBytes(new TextEncoder().encode(value))
  );

  return new Uint8Array(signature);
}

function hexBytes(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function mediaAssetSigningKey(
  secretAccessKey: string,
  dateScope: string,
  region: string
): Promise<Uint8Array> {
  const dateKey = await hmacSha256(`AWS4${secretAccessKey}`, dateScope);
  const regionKey = await hmacSha256(dateKey, region);
  const serviceKey = await hmacSha256(regionKey, "s3");

  return hmacSha256(serviceKey, "aws4_request");
}

function amzTimestamp(now: Date): { dateScope: string; timestamp: string } {
  const timestamp = now.toISOString().replace(/[:-]|\.\d{3}/g, "");

  return {
    dateScope: timestamp.slice(0, 8),
    timestamp
  };
}

function mediaStorageEndpoint(
  env: ApiWorkerBindings,
  provider: EnterpriseMediaAssetStorageProvider
): string | undefined {
  const endpoint = mediaStorageEnvValue(env, "ENTERPRISE_MEDIA_STORAGE_ENDPOINT");

  if (endpoint) {
    return endpoint;
  }

  if (provider !== "r2") {
    return undefined;
  }

  const accountId = mediaStorageEnvValue(env, "ENTERPRISE_MEDIA_STORAGE_ACCOUNT_ID")
    ?? mediaStorageEnvValue(env, "CLOUDFLARE_ACCOUNT_ID");

  return accountId ? `https://${accountId}.r2.cloudflarestorage.com` : undefined;
}

function remoteMediaStorageConfig(
  env: ApiWorkerBindings,
  provider: EnterpriseMediaAssetStorageProvider
): RemoteMediaStorageConfig | undefined {
  if (provider !== "r2" && provider !== "s3") {
    return undefined;
  }

  const endpoint = mediaStorageEndpoint(env, provider);
  const bucket = mediaStorageEnvValue(env, "ENTERPRISE_MEDIA_STORAGE_BUCKET");
  const accessKeyId = mediaStorageEnvValue(env, "ENTERPRISE_MEDIA_STORAGE_ACCESS_KEY_ID");
  const secretAccessKey = mediaStorageEnvValue(env, "ENTERPRISE_MEDIA_STORAGE_SECRET_ACCESS_KEY");

  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
    return undefined;
  }

  return {
    accessKeyId,
    bucket,
    endpoint,
    region: mediaStorageEnvValue(env, "ENTERPRISE_MEDIA_STORAGE_REGION") ?? (provider === "r2" ? "auto" : "us-east-1"),
    secretAccessKey
  };
}

function assertHttpsUrl(value: string, code: string): URL {
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw new WorkerAuthorizationError(409, code);
  }

  if (url.protocol !== "https:") {
    throw new WorkerAuthorizationError(409, code);
  }

  return url;
}

async function createRemoteSignedMediaAssetAccess(input: {
  asset: EnterpriseMediaAsset;
  config: RemoteMediaStorageConfig;
  expiresInSeconds: number;
  now: Date;
}): Promise<EnterpriseMediaAssetAccess> {
  const { dateScope, timestamp } = amzTimestamp(input.now);
  const credentialScope = `${dateScope}/${input.config.region}/s3/aws4_request`;
  const credential = `${input.config.accessKeyId}/${credentialScope}`;
  const endpoint = assertHttpsUrl(
    input.config.endpoint,
    "ai_media_asset_storage_endpoint_invalid"
  );
  const canonicalUri = encodedPathSegments(input.config.bucket, input.asset.storageKey);
  const params: [string, string][] = [
    ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
    ["X-Amz-Content-Sha256", "UNSIGNED-PAYLOAD"],
    ["X-Amz-Credential", credential],
    ["X-Amz-Date", timestamp],
    ["X-Amz-Expires", String(input.expiresInSeconds)],
    ["X-Amz-SignedHeaders", "host"]
  ];
  const canonicalQuery = canonicalQueryString(params);
  const canonicalRequest = [
    "GET",
    canonicalUri,
    canonicalQuery,
    `host:${endpoint.host}`,
    "",
    "host",
    "UNSIGNED-PAYLOAD"
  ].join("\n");
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    timestamp,
    credentialScope,
    await sha256Hex(canonicalRequest)
  ].join("\n");
  const signature = hexBytes(
    await hmacSha256(
      await mediaAssetSigningKey(
        input.config.secretAccessKey,
        dateScope,
        input.config.region
      ),
      stringToSign
    )
  );

  endpoint.pathname = canonicalUri;
  endpoint.search = `${canonicalQuery}&X-Amz-Signature=${signature}`;

  return {
    expiresAt: mediaAssetAccessExpiresAt(input.now, input.expiresInSeconds),
    method: "GET",
    storageKey: input.asset.storageKey,
    storageProvider: input.asset.storageProvider,
    url: endpoint.toString()
  };
}

function createLocalMediaAssetAccess(input: {
  asset: EnterpriseMediaAsset;
  env: ApiWorkerBindings;
  expiresInSeconds: number;
  now: Date;
}): EnterpriseMediaAssetAccess {
  const baseUrl = mediaStorageEnvValue(input.env, "ENTERPRISE_MEDIA_LOCAL_BASE_URL");

  if (!baseUrl) {
    throw new WorkerAuthorizationError(409, "ai_media_asset_local_base_url_required");
  }

  if (input.env.APP_ENV?.trim() === "production") {
    assertHttpsUrl(baseUrl, "ai_media_asset_local_base_url_invalid");
  }

  const url = new URL(
    encodedPathSegments(input.asset.storageKey),
    baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`
  );

  return {
    expiresAt: mediaAssetAccessExpiresAt(input.now, input.expiresInSeconds),
    method: "GET",
    storageKey: input.asset.storageKey,
    storageProvider: input.asset.storageProvider,
    url: url.toString()
  };
}

async function createWorkerSignedMediaAssetAccess(input: {
  asset: EnterpriseMediaAsset;
  env: ApiWorkerBindings;
  expiresInSeconds?: number;
  now: Date;
}): Promise<EnterpriseMediaAssetAccess> {
  const expiresInSeconds = input.expiresInSeconds ?? mediaAssetAccessDefaultSeconds;

  if (input.asset.storageProvider === "local") {
    return createLocalMediaAssetAccess({
      asset: input.asset,
      env: input.env,
      expiresInSeconds,
      now: input.now
    });
  }

  const config = remoteMediaStorageConfig(input.env, input.asset.storageProvider);

  if (!config) {
    throw new WorkerAuthorizationError(409, "ai_media_asset_storage_not_configured");
  }

  return createRemoteSignedMediaAssetAccess({
    asset: input.asset,
    config,
    expiresInSeconds,
    now: input.now
  });
}

function aiOutboxEventPayloadError(): Error {
  return new Error("invalid_ai_outbox_event_payload");
}

function aiOutboxEventStatus(value: unknown): EnterpriseOutboxEventStatus {
  const candidate = nonEmptyString(value);

  if (!candidate || !enterpriseOutboxEventStatuses.has(candidate as EnterpriseOutboxEventStatus)) {
    throw aiOutboxEventPayloadError();
  }

  return candidate as EnterpriseOutboxEventStatus;
}

function requiredOutboxAttempts(value: unknown): number {
  const parsed = typeof value === "number"
    ? value
    : typeof value === "string" && value.trim()
      ? Number(value)
      : Number.NaN;

  if (!Number.isFinite(parsed) || parsed < 0) {
    throw aiOutboxEventPayloadError();
  }

  return Math.round(parsed);
}

function aiOutboxPayloadObject(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) {
    throw aiOutboxEventPayloadError();
  }

  return value;
}

const outboxSecretFieldPattern =
  /(^|[_-])(api[_-]?key|authorization|bearer|access[_-]?token|refresh[_-]?token|id[_-]?token|client[_-]?secret|private[_-]?key|secret|password|credential|signature|webhook[_-]?secret)([_-]|$)/i;
const outboxPayloadMaxDepth = 8;
const outboxPayloadMaxEntries = 500;

function assertNoOutboxSecretFields(
  value: unknown,
  errorFactory: () => Error = aiOutboxEventPayloadError,
  state: { entries: number; seen: WeakSet<object> } = {
    entries: 0,
    seen: new WeakSet<object>()
  },
  path: (string | number)[] = []
): void {
  if (path.length > outboxPayloadMaxDepth) {
    throw errorFactory();
  }

  if (value === null || typeof value !== "object") {
    return;
  }

  if (state.seen.has(value)) {
    throw errorFactory();
  }

  state.seen.add(value);

  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) {
      state.entries += 1;

      if (state.entries > outboxPayloadMaxEntries) {
        throw errorFactory();
      }

      assertNoOutboxSecretFields(item, errorFactory, state, [...path, index]);
    }

    return;
  }

  for (const [key, nestedValue] of Object.entries(value)) {
    state.entries += 1;

    if (state.entries > outboxPayloadMaxEntries) {
      throw errorFactory();
    }

    if (outboxSecretFieldPattern.test(key.replace(/([a-z0-9])([A-Z])/g, "$1_$2"))) {
      throw errorFactory();
    }

    assertNoOutboxSecretFields(nestedValue, errorFactory, state, [...path, key]);
  }
}

function aiOutboxEventFromRow(
  row: AiOutboxEventRow,
  tenantExternalKey: string
): EnterpriseOutboxEvent {
  const id = nonEmptyString(row.id);
  const tenantId = nonEmptyString(row.tenant_external_key);
  const aggregateType = nonEmptyString(row.aggregate_type);
  const aggregateId = nonEmptyString(row.aggregate_id);
  const eventType = nonEmptyString(row.event_type);
  const payload = aiOutboxPayloadObject(row.payload);
  const availableAt = isoTimestamp(row.available_at);
  const createdAt = isoTimestamp(row.created_at);
  const lastAttemptedAt = isoTimestamp(row.last_attempted_at);
  const lastError = nonEmptyString(row.last_error);
  const processedAt = isoTimestamp(row.processed_at);
  const status = aiOutboxEventStatus(row.status);
  const attempts = requiredOutboxAttempts(row.attempts);
  const createdAtMs = createdAt ? timestampMs(createdAt) : undefined;
  const availableAtMs = availableAt ? timestampMs(availableAt) : undefined;
  const lastAttemptedAtMs = lastAttemptedAt ? timestampMs(lastAttemptedAt) : undefined;
  const processedAtMs = processedAt ? timestampMs(processedAt) : undefined;

  assertNoOutboxSecretFields(payload);

  if (
    !id ||
    tenantId !== tenantExternalKey ||
    !aggregateType ||
    !eventType ||
    !availableAt ||
    !createdAt ||
    createdAtMs === undefined ||
    createdAtMs > Date.now() + 300_000 ||
    availableAtMs === undefined ||
    (lastAttemptedAtMs !== undefined && lastAttemptedAtMs < createdAtMs) ||
    (processedAtMs !== undefined && processedAtMs < createdAtMs) ||
    (status === "sent" && !processedAt)
  ) {
    throw aiOutboxEventPayloadError();
  }

  return {
    ...(aggregateId ? { aggregateId } : {}),
    aggregateType,
    attempts,
    availableAt,
    createdAt,
    eventType,
    id,
    ...(lastAttemptedAt ? { lastAttemptedAt } : {}),
    ...(lastError ? { lastError } : {}),
    payload,
    ...(processedAt ? { processedAt } : {}),
    status,
    tenantId
  };
}

function aiOutboxEventLimit(limit: number | undefined): number {
  return Number.isFinite(limit)
    ? Math.min(Math.max(Math.trunc(limit as number), 1), 100)
    : 25;
}

function modelObservabilityKey(input: {
  modality: EnterpriseAiJobModality;
  modelId: string;
  providerKey: EnterpriseAiProviderKey;
}): string {
  return JSON.stringify([input.providerKey, input.modelId, input.modality]);
}

function modelObservabilityKeyParts(key: string): [
  EnterpriseAiProviderKey,
  string,
  EnterpriseAiJobModality
] {
  const parsed = JSON.parse(key) as unknown;

  if (!Array.isArray(parsed) || parsed.length !== 3) {
    throw aiJobPayloadError();
  }

  const providerKey = aiModelConfigProviderKey(parsed[0]);
  const modelId = nonEmptyString(parsed[1]);
  const modality = aiModelConfigModality(parsed[2]);

  if (!modelId) {
    throw aiJobPayloadError();
  }

  return [providerKey, modelId, modality];
}

function numericPolicyValue(
  policy: Record<string, unknown>,
  key: string,
  fallback: number
): number {
  const value = policy[key];

  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return value;
  }

  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);

    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }

  return fallback;
}

function policyForObservedModel(
  config: EnterpriseAiModelConfig | undefined
): ProviderObservabilityPolicy {
  if (!config) {
    return defaultProviderObservabilityPolicy;
  }

  return {
    costAnomalyMultiplier: numericPolicyValue(
      config.costPolicy,
      "costAnomalyMultiplier",
      defaultProviderObservabilityPolicy.costAnomalyMultiplier
    ),
    failureRateThreshold: numericPolicyValue(
      config.safetyPolicy,
      "providerFailureRateThreshold",
      defaultProviderObservabilityPolicy.failureRateThreshold
    ),
    latencySlaMs: numericPolicyValue(
      config.safetyPolicy,
      "providerLatencySlaMs",
      defaultProviderObservabilityPolicy.latencySlaMs
    ),
    minimumSampleSize: Math.max(
      1,
      Math.trunc(
        numericPolicyValue(
          config.safetyPolicy,
          "providerMinimumSampleSize",
          defaultProviderObservabilityPolicy.minimumSampleSize
        )
      )
    )
  };
}

function observedQuantile(values: number[], percentile: number): number {
  if (!values.length) {
    return 0;
  }

  const sorted = [...values].sort((left, right) => left - right);
  const index = Math.max(0, Math.ceil(sorted.length * percentile) - 1);

  return sorted[index] ?? 0;
}

function observedAverage(values: number[]): number {
  if (!values.length) {
    return 0;
  }

  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
}

function roundedRatio(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

function providerSlaStatus(input: {
  completedJobs: number;
  failureRate: number;
  p95LatencyMs: number;
  policy: ProviderObservabilityPolicy;
}): EnterpriseAiProviderSlaStatus {
  const status = input.completedJobs < input.policy.minimumSampleSize
    ? "insufficient_data"
    : input.failureRate >= input.policy.failureRateThreshold ||
        input.p95LatencyMs > input.policy.latencySlaMs
      ? "breached"
      : input.failureRate >= input.policy.failureRateThreshold * 0.8 ||
          input.p95LatencyMs > input.policy.latencySlaMs * 0.8
        ? "degraded"
        : "on_track";

  if (!enterpriseAiProviderSlaStatuses.has(status)) {
    throw aiJobPayloadError();
  }

  return status;
}

function expectedCostCentsForObservedJob(
  job: EnterpriseAiJob,
  config: EnterpriseAiModelConfig | undefined
): number | undefined {
  const aiBudget = job.metadata.aiBudget;

  if (isRecord(aiBudget)) {
    const estimated = numericPolicyValue(aiBudget, "estimatedCostCents", 0);

    if (estimated > 0) {
      return estimated;
    }
  }

  if (!config) {
    return undefined;
  }

  const estimated =
    numericPolicyValue(config.costPolicy, "estimatedCostCents", 0) ||
    numericPolicyValue(config.costPolicy, "costCentsPerRun", 0);

  return estimated > 0 ? estimated : undefined;
}

function costAnomalyForObservedJob(input: {
  config: EnterpriseAiModelConfig | undefined;
  generatedAt: string;
  job: EnterpriseAiJob;
  policy: ProviderObservabilityPolicy;
}): EnterpriseAiCostAnomaly | undefined {
  const actualCostCents = input.job.costCents;

  if (actualCostCents === undefined || actualCostCents <= 0) {
    return undefined;
  }

  const expectedCostCents = expectedCostCentsForObservedJob(input.job, input.config);

  if (!expectedCostCents || actualCostCents <= expectedCostCents) {
    return undefined;
  }

  const ratio = actualCostCents / expectedCostCents;

  if (ratio < input.policy.costAnomalyMultiplier) {
    return undefined;
  }

  return {
    actualCostCents,
    detectedAt: input.generatedAt,
    expectedCostCents,
    jobId: input.job.id,
    modality: input.job.modality,
    modelId: input.job.modelId,
    providerKey: input.job.providerKey,
    ratio: roundedRatio(ratio),
    recommendedAction:
      "Review model cost policy, provider billing evidence, and rollback or disable the model if variance is unexplained.",
    severity: ratio >= input.policy.costAnomalyMultiplier * 2 ? "critical" : "warning"
  };
}

function buildAiProviderObservabilityReport(input: {
  generatedAt?: string;
  jobs: EnterpriseAiJob[];
  modelConfigs: EnterpriseAiModelConfig[];
  periodEnd: string;
  periodStart: string;
  windowHours: number;
}): EnterpriseAiProviderObservabilityReport {
  const generatedAt = input.generatedAt ?? new Date().toISOString();
  const configsByModel = new Map(
    input.modelConfigs.map((config) => [modelObservabilityKey(config), config])
  );
  const jobsByModel = new Map<string, EnterpriseAiJob[]>();

  for (const job of input.jobs) {
    const key = modelObservabilityKey(job);
    jobsByModel.set(key, [...(jobsByModel.get(key) ?? []), job]);
  }

  const slaMetrics: EnterpriseAiProviderSlaMetric[] = [];
  const costAnomalies: EnterpriseAiCostAnomaly[] = [];

  for (const [key, jobs] of jobsByModel) {
    const config = configsByModel.get(key);
    const policy = policyForObservedModel(config);
    const completedJobs = jobs.filter((job) =>
      ["succeeded", "failed", "cancelled"].includes(job.status)
    );
    const succeededJobs = completedJobs.filter((job) => job.status === "succeeded").length;
    const failedJobs = completedJobs.length - succeededJobs;
    const latencies = completedJobs
      .map((job) => job.latencyMs)
      .filter((value): value is number => typeof value === "number" && Number.isFinite(value));
    const costs = completedJobs
      .map((job) => job.costCents)
      .filter((value): value is number => typeof value === "number" && Number.isFinite(value));
    const [providerKey, modelId, modality] = modelObservabilityKeyParts(key);
    const p95LatencyMs = observedQuantile(latencies, 0.95);
    const failureRate = completedJobs.length ? failedJobs / completedJobs.length : 0;

    slaMetrics.push({
      averageCostCents: observedAverage(costs),
      averageLatencyMs: observedAverage(latencies),
      completedJobs: completedJobs.length,
      failedJobs,
      failureRate: roundedRatio(failureRate),
      failureRateThreshold: policy.failureRateThreshold,
      jobCount: jobs.length,
      latencySlaMs: policy.latencySlaMs,
      minimumSampleSize: policy.minimumSampleSize,
      modality,
      modelId,
      p95LatencyMs,
      providerKey,
      status: providerSlaStatus({
        completedJobs: completedJobs.length,
        failureRate,
        p95LatencyMs,
        policy
      }),
      succeededJobs,
      totalCostCents: costs.reduce((sum, value) => sum + value, 0),
      windowHours: input.windowHours
    });

    for (const job of jobs) {
      const anomaly = costAnomalyForObservedJob({
        config,
        generatedAt,
        job,
        policy
      });

      if (anomaly) {
        costAnomalies.push(anomaly);
      }
    }
  }

  slaMetrics.sort((left, right) =>
    left.providerKey.localeCompare(right.providerKey) ||
    left.modelId.localeCompare(right.modelId) ||
    left.modality.localeCompare(right.modality)
  );
  costAnomalies.sort((left, right) =>
    right.severity.localeCompare(left.severity) ||
    right.ratio - left.ratio ||
    left.providerKey.localeCompare(right.providerKey)
  );

  return {
    costAnomalies,
    generatedAt,
    periodEnd: input.periodEnd,
    periodStart: input.periodStart,
    recommendations: [
      ...slaMetrics
        .filter((metric) => metric.status === "breached")
        .map((metric) =>
          `Review ${metric.providerKey}/${metric.modelId} SLA breach before approving additional production traffic.`
        ),
      ...costAnomalies
        .slice(0, 5)
        .map((anomaly) =>
          `Investigate ${anomaly.providerKey}/${anomaly.modelId} job ${anomaly.jobId} cost variance (${anomaly.ratio}x expected).`
        )
    ],
    slaMetrics,
    windowHours: input.windowHours
  };
}

function aiOperationsEvidenceLimit(limit: number | undefined): number {
  return Number.isFinite(limit)
    ? Math.min(Math.max(Math.trunc(limit as number), 1), 100)
    : 50;
}

function aiOperationsEvidenceRowFromQueryRow(row: QueryResultRow): AiOperationsEvidenceRow {
  return {
    external_key: nonEmptyString(row.external_key) ?? "unknown_ai_operations_evidence",
    payload: row.payload,
    payload_integrity_version: nonEmptyString(row.payload_integrity_version) ?? null,
    payload_sha256: nonEmptyString(row.payload_sha256) ?? null,
    record_type: nonEmptyString(row.record_type) ?? "unknown_ai_operations_evidence_type"
  };
}

function aiOperationsEvidenceCategory(value: unknown): AiOperationsEvidenceCategory | undefined {
  const candidate = nonEmptyString(value);

  return candidate && aiOperationsEvidenceCategorySet.has(candidate as AiOperationsEvidenceCategory)
    ? (candidate as AiOperationsEvidenceCategory)
    : undefined;
}

function aiOperationsEvidenceRecordType(
  value: unknown
): AiOperationsEvidenceRecordType | undefined {
  const candidate = nonEmptyString(value);

  return candidate &&
    (aiOperationsEvidenceRecordTypes as readonly string[]).includes(candidate)
    ? (candidate as AiOperationsEvidenceRecordType)
    : undefined;
}

function aiOperationsEvidenceStatus(value: unknown): AiOperationsEvidenceStatus | undefined {
  const candidate = nonEmptyString(value);

  return candidate && aiOperationsEvidenceStatuses.has(candidate as AiOperationsEvidenceStatus)
    ? (candidate as AiOperationsEvidenceStatus)
    : undefined;
}

function aiOperationsEvidenceSeverity(value: unknown): AiOperationsEvidenceSeverity | undefined {
  const candidate = nonEmptyString(value);

  return candidate && aiOperationsEvidenceSeverities.has(candidate as AiOperationsEvidenceSeverity)
    ? (candidate as AiOperationsEvidenceSeverity)
    : undefined;
}

function aiOperationsEvidenceChecks(value: unknown): AiOperationsEvidenceRecord["checks"] | undefined {
  if (!isRecord(value)) {
    return undefined;
  }

  const passed = optionalNonNegativeInteger(value.passed);
  const total = optionalNonNegativeInteger(value.total);
  const failed = stringArray(value.failed);

  if (passed === undefined || total === undefined) {
    return undefined;
  }

  return {
    failed,
    passed,
    total
  };
}

function aiOperationsEvidenceSourceReport(
  value: unknown
): AiOperationsEvidenceRecord["sourceReport"] | undefined {
  if (!isRecord(value)) {
    return undefined;
  }

  const path = nonEmptyString(value.path);
  const sha256 = nonEmptyString(value.sha256);

  return path && sha256
    ? {
        path,
        sha256
      }
    : undefined;
}

async function aiOperationsEvidenceFromRow(
  row: AiOperationsEvidenceRow,
  tenantExternalKey: string
): Promise<AiOperationsEvidenceRecord> {
  await assertOperationalRecordPayloadDigest(row);

  const payload = isRecord(row.payload) ? row.payload : undefined;
  const recordType = aiOperationsEvidenceRecordType(row.record_type);
  const category = aiOperationsEvidenceCategory(payload?.category);
  const checks = aiOperationsEvidenceChecks(payload?.checks);
  const severity = aiOperationsEvidenceSeverity(payload?.severity);
  const sourceReport = aiOperationsEvidenceSourceReport(payload?.sourceReport);
  const status = aiOperationsEvidenceStatus(payload?.status);
  const completedAt = isoTimestamp(payload?.completedAt);
  const generatedAt = isoTimestamp(payload?.generatedAt);
  const id = nonEmptyString(payload?.id);
  const incidentUse = nonEmptyString(payload?.incidentUse);
  const releaseGate = nonEmptyString(payload?.releaseGate);
  const sourceEntityId = nonEmptyString(payload?.sourceEntityId);
  const tenantId = nonEmptyString(payload?.tenantId);
  const title = nonEmptyString(payload?.title);

  if (
    !payload ||
    !recordType ||
    !category ||
    aiOperationsEvidenceCategoryByRecordType[recordType] !== category ||
    !checks ||
    !completedAt ||
    !generatedAt ||
    !id ||
    !incidentUse ||
    !releaseGate ||
    !severity ||
    !sourceEntityId ||
    !sourceReport ||
    !status ||
    tenantId !== tenantExternalKey ||
    !title ||
    payload.sourceAction !== "ai_operations_evidence_archive" ||
    payload.sourceEntityType !== "enterprise_readiness_report"
  ) {
    throw new Error("invalid_ai_operations_evidence_payload");
  }

  return {
    category,
    checks,
    completedAt,
    evidence: stringArray(payload.evidence),
    generatedAt,
    id,
    incidentUse,
    recommendations: stringArray(payload.recommendations),
    releaseGate,
    severity,
    sourceAction: "ai_operations_evidence_archive",
    sourceEntityId,
    sourceEntityType: "enterprise_readiness_report",
    sourceReport,
    status,
    tenantId,
    title
  };
}

function emptyAiOperationsEvidenceCategorySummary(): Record<AiOperationsEvidenceCategory, number> {
  return {
    ai_evaluation_regression: 0,
    ai_provider_failover: 0,
    ai_provider_observability: 0
  };
}

function aiOperationsEvidenceChecklistForProfile(input: {
  evidence: AiOperationsEvidenceRecord[];
  profile: AiOperationsEvidenceExportProfile;
}): string[] {
  const failedRecords = input.evidence.filter((record) => record.status === "failed");
  const common = [
    "Attach source report checksums and release gate names to the evidence packet.",
    "Regenerate the archive after every AI readiness gate run before production promotion."
  ];

  if (input.profile === "incident_review") {
    return [
      "Review failed or critical AI operations evidence before reopening provider traffic.",
      "Link incident tickets to failed check names and the affected release gate.",
      ...common,
      failedRecords.length
        ? `Escalate ${failedRecords.length} failed AI evidence record(s) for incident commander review.`
        : "No failed AI evidence records are included in this incident-review export."
    ];
  }

  return [
    "Include only tenant-scoped records approved for procurement and trust review.",
    "Confirm every included AI evidence record is passed before marking procurement ready.",
    ...common,
    failedRecords.length
      ? `Procurement packet is not ready: ${failedRecords.length} failed evidence record(s) included.`
      : "Procurement packet can cite the included passed evidence records."
  ];
}

function buildAiOperationsEvidenceExport(input: {
  evidence: AiOperationsEvidenceRecord[];
  filters: AiOperationsEvidenceFilter;
  profile: AiOperationsEvidenceExportProfile;
}): AiOperationsEvidenceExportBundle {
  const byCategory = emptyAiOperationsEvidenceCategorySummary();

  for (const record of input.evidence) {
    byCategory[record.category] += 1;
  }

  return {
    checklist: aiOperationsEvidenceChecklistForProfile({
      evidence: input.evidence,
      profile: input.profile
    }),
    filters: input.filters,
    generatedAt: new Date().toISOString(),
    includedRecordIds: input.evidence.map((record) => record.id),
    profile: input.profile,
    summary: {
      byCategory,
      critical: input.evidence.filter((record) => record.severity === "critical").length,
      failed: input.evidence.filter((record) => record.status === "failed").length,
      passed: input.evidence.filter((record) => record.status === "passed").length,
      total: input.evidence.length
    }
  };
}

async function readServiceHealthSummaryFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  request: Request;
  tenantExternalKey: string;
}) {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "enterprise.read",
      roles: authority.roles,
      tenantUuid
    });

    const result = await client.query(serviceHealthReadModelSql, [tenantUuid]);
    await client.query("COMMIT");
    inTransaction = false;

    return buildServiceHealthSummary(
      result.rows.map((row) =>
        checkFromServiceHealthRow(serviceHealthRowFromQueryRow(row), input.tenantExternalKey)
      ),
      input.tenantExternalKey
    );
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "service_health_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "service_health_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readContinuitySummaryFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  request: Request;
  tenantExternalKey: string;
}) {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "enterprise.read",
      roles: authority.roles,
      tenantUuid
    });

    const result = await client.query(continuityReadModelSql, [
      tenantUuid,
      [...continuityRecordTypes]
    ]);
    await client.query("COMMIT");
    inTransaction = false;

    const continuityRows = result.rows.map(continuityRowFromQueryRow);

    return buildContinuitySummary({
      backups: continuityRows
        .filter((row) => row.record_type === "continuity_backup")
        .map((row) => continuityBackupFromRow(row, input.tenantExternalKey)),
      restoreDrills: continuityRows
        .filter((row) => row.record_type === "restore_drill")
        .map((row) => restoreDrillFromRow(row, input.tenantExternalKey)),
      tenantExternalKey: input.tenantExternalKey
    });
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "continuity_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "continuity_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readSupportSlaSummaryFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  request: Request;
  tenantExternalKey: string;
}) {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "enterprise.read",
      roles: authority.roles,
      tenantUuid
    });

    const result = await client.query(supportSlaReadModelSql, [tenantUuid]);
    await client.query("COMMIT");
    inTransaction = false;

    return buildSupportSlaSummary(
      result.rows.map((row) => supportCaseFromRow(supportCaseRowFromQueryRow(row), input.tenantExternalKey)),
      input.tenantExternalKey
    );
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "support_sla_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "support_sla_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readAccessibilitySummaryFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  request: Request;
  tenantExternalKey: string;
}) {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "enterprise.read",
      roles: authority.roles,
      tenantUuid
    });

    const result = await client.query(accessibilityReadModelSql, [tenantUuid]);
    await client.query("COMMIT");
    inTransaction = false;

    return buildAccessibilitySummary(
      result.rows.map((row) =>
        accessibilityArtifactFromRow(accessibilityArtifactRowFromQueryRow(row), input.tenantExternalKey)
      ),
      input.tenantExternalKey
    );
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "accessibility_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "accessibility_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readLegalPrivacySummaryFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  request: Request;
  tenantExternalKey: string;
}) {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "enterprise.read",
      roles: authority.roles,
      tenantUuid
    });

    const result = await client.query(legalPrivacyReadModelSql, [tenantUuid]);
    await client.query("COMMIT");
    inTransaction = false;

    return buildLegalPrivacySummary(
      result.rows.map((row) =>
        legalDocumentFromRow(legalDocumentRowFromQueryRow(row), input.tenantExternalKey)
      ),
      input.tenantExternalKey
    );
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "legal_privacy_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "legal_privacy_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readAuditLogFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  request: Request;
  tenantExternalKey: string;
}): Promise<ReturnType<typeof auditEntryFromRow>[]> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "audit.read",
      roles: authority.roles,
      tenantUuid
    });

    const result = await client.query(auditLogReadModelSql, [tenantUuid]);
    const auditLog = auditLogEntriesFromRows(result.rows, input.tenantExternalKey);
    await client.query("COMMIT");
    inTransaction = false;

    return auditLog;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "audit_log_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "audit_log_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readAuditLogIntegrityFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  request: Request;
  tenantExternalKey: string;
}): Promise<AuditIntegrityReport> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "audit.read",
      roles: authority.roles,
      tenantUuid
    });

    const result = await client.query(auditLogIntegrityReadModelSql, [tenantUuid]);
    const integrity = await buildAuditIntegrityReportFromRows(
      result.rows,
      input.tenantExternalKey
    );
    await client.query("COMMIT");
    inTransaction = false;

    return integrity;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "audit_log_integrity_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "audit_log_integrity_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readProcurementReadinessFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  request: Request;
  tenantExternalKey: string;
}) {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "enterprise.read",
      roles: authority.roles,
      tenantUuid
    });

    const tenantResult = await client.query(procurementTenantProfileSql, [tenantUuid]);
    const identityCountsResult = await client.query(procurementIdentityCountsSql, [tenantUuid]);
    const operationalResult = await client.query(procurementOperationalReadModelSql, [
      tenantUuid,
      [...procurementOperationalRecordTypes]
    ]);
    const organizationUnitsResult = await client.query(launchWorkOrderOrganizationUnitsSql, [
      tenantUuid
    ]);
    const launchPolicyResult = await client.query(launchOperationsPolicyReadModelSql, [tenantUuid]);
    const launchWorkOrderResult = await client.query(launchWorkOrderQueueReadModelSql, [tenantUuid]);
    const auditResult = await client.query(procurementAuditLogReadModelSql, [tenantUuid]);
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
      authority,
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
        .map((row) => enterpriseIncidentFromRow(row, input.tenantExternalKey)),
      input.tenantExternalKey
    );
    const auditIntegrity = await buildAuditIntegrityReportFromRows(
      auditResult.rows,
      input.tenantExternalKey
    );
    const packet = buildProcurementReadinessPacket({
      accessibility,
      auditIntegrity,
      continuity,
      counts: procurementOperationalCountsFromRows(
        operationalRows,
        identityCountsResult.rows[0]
      ),
      incidentQueue,
      launchWorkOrders,
      legalPrivacy,
      serviceHealth,
      supportSla,
      tenantExternalKey: input.tenantExternalKey,
      tenantProfile
    });

    await client.query("COMMIT");
    inTransaction = false;

    return packet;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "procurement_readiness_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "procurement_readiness_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readSsoReadinessFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  request: Request;
  tenantExternalKey: string;
}): Promise<EnterpriseSsoReadinessSummary> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "enterprise.read",
      roles: authority.roles,
      tenantUuid
    });

    const tenantResult = await client.query(procurementTenantProfileSql, [tenantUuid]);
    const mappingsResult = await client.query(ssoReadinessClaimMappingsSql, [tenantUuid]);
    const activeStaffSessionsResult = await client.query(
      ssoReadinessActiveStaffSessionsSql,
      [tenantUuid]
    );
    const auditSignalsResult = await client.query(ssoReadinessAuditSignalsSql, [tenantUuid]);
    const tenantProfile = procurementTenantProfileFromRow(
      tenantResult.rows[0],
      input.tenantExternalKey
    );
    const summary = buildSsoReadinessSummaryFromPostgres({
      activeStaffSessions: nonNegativeInteger(
        activeStaffSessionsResult.rows[0]?.active_staff_sessions,
        0
      ),
      auditSignalsRow: auditSignalsResult.rows[0],
      mappingRows: mappingsResult.rows,
      tenantExternalKey: input.tenantExternalKey,
      tenantProfile
    });

    await client.query("COMMIT");
    inTransaction = false;

    return summary;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "sso_readiness_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "sso_readiness_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readWorkerDatabaseReadinessFromPostgres(input: {
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
}): Promise<{
  latencyMs: number;
  status: "pass";
}> {
  const startedAt = Date.now();
  const client = input.createPostgresClient(input.connectionString);

  try {
    await client.connect();
    const result = await client.query("SELECT 1::int AS ok");
    const ok = result.rows[0]?.ok;

    if (ok !== 1 && ok !== "1") {
      throw new Error("worker_database_readiness_query_failed");
    }

    return {
      latencyMs: Math.max(0, Date.now() - startedAt),
      status: "pass"
    };
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "worker_database_readiness_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readIdpDirectoryReadinessFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  request: Request;
  tenantExternalKey: string;
}): Promise<EnterpriseIdpDirectoryReadinessSummary> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "enterprise.read",
      roles: authority.roles,
      tenantUuid
    });

    const idpDirectoryResult = await client.query(idpDirectoryReadinessSql, [
      tenantUuid,
      [...idpDirectoryReadinessRecordTypes]
    ]);
    const summary = await buildIdpDirectoryReadinessSummaryFromPostgres({
      rows: idpDirectoryResult.rows,
      tenantExternalKey: input.tenantExternalKey
    });

    await client.query("COMMIT");
    inTransaction = false;

    return summary;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "idp_directory_readiness_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "idp_directory_readiness_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readTrustEvidenceFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  request: Request;
  tenantExternalKey: string;
}) {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "reports.export",
      roles: authority.roles,
      tenantUuid
    });

    const tenantResult = await client.query(procurementTenantProfileSql, [tenantUuid]);
    const identityCountsResult = await client.query(procurementIdentityCountsSql, [tenantUuid]);
    const operationalResult = await client.query(procurementOperationalReadModelSql, [
      tenantUuid,
      [...procurementOperationalRecordTypes]
    ]);
    const organizationUnitsResult = await client.query(launchWorkOrderOrganizationUnitsSql, [
      tenantUuid
    ]);
    const launchPolicyResult = await client.query(launchOperationsPolicyReadModelSql, [tenantUuid]);
    const launchWorkOrderResult = await client.query(launchWorkOrderQueueReadModelSql, [tenantUuid]);
    const auditResult = await client.query(procurementAuditLogReadModelSql, [tenantUuid]);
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
      authority,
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
        .map((row) => enterpriseIncidentFromRow(row, input.tenantExternalKey)),
      input.tenantExternalKey
    );
    const auditIntegrity = await buildAuditIntegrityReportFromRows(
      auditResult.rows,
      input.tenantExternalKey
    );
    const packet = buildEnterpriseTrustEvidencePacketFromPostgres({
      accessibility,
      auditIntegrity,
      continuity,
      counts: procurementOperationalCountsFromRows(
        operationalRows,
        identityCountsResult.rows[0]
      ),
      incidentQueue,
      launchWorkOrders,
      legalPrivacy,
      serviceHealth,
      supportSla,
      tenantExternalKey: input.tenantExternalKey,
      tenantProfile
    });

    await client.query("COMMIT");
    inTransaction = false;

    return packet;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "trust_evidence_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "trust_evidence_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readLmsSyncQueueFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  request: Request;
  tenantExternalKey: string;
}) {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "assignment.lms_sync",
      roles: authority.roles,
      tenantUuid
    });

    const result = await client.query(lmsSyncQueueReadModelSql, [tenantUuid]);
    await client.query("COMMIT");
    inTransaction = false;

    return buildLmsSyncQueueSummary(
      result.rows.map((row) =>
        lmsSyncRunFromRow(lmsSyncRunRowFromQueryRow(row), input.tenantExternalKey)
      ),
      input.tenantExternalKey
    );
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "lms_sync_queue_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "lms_sync_queue_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readLaunchWorkOrderQueueFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  request: Request;
  tenantExternalKey: string;
}): Promise<LaunchWorkOrderQueueSummary> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "implementation.manage",
      roles: authority.roles,
      tenantUuid
    });

    const organizationUnitResult = await client.query(launchWorkOrderOrganizationUnitsSql, [
      tenantUuid
    ]);
    const policyResult = await client.query(launchOperationsPolicyReadModelSql, [tenantUuid]);
    const workOrderResult = await client.query(launchWorkOrderQueueReadModelSql, [tenantUuid]);
    const queue = buildLaunchWorkOrderQueueSummary({
      authority,
      organizationUnits: organizationUnitResult.rows.map(workerOrganizationUnitFromRow),
      policy: launchOperationsPolicyFromRow(policyResult.rows[0]),
      tenantExternalKey: input.tenantExternalKey,
      workOrders: workOrderResult.rows.map((row) =>
        launchWorkOrderFromRow(launchWorkOrderRowFromQueryRow(row), input.tenantExternalKey)
      )
    });

    await client.query("COMMIT");
    inTransaction = false;

    return queue;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "launch_work_order_queue_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "launch_work_order_queue_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readEnterpriseIncidentQueueFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  request: Request;
  tenantExternalKey: string;
}) {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "implementation.manage",
      roles: authority.roles,
      tenantUuid
    });

    const result = await client.query(incidentQueueReadModelSql, [tenantUuid]);
    const queue = buildEnterpriseIncidentQueueSummary(
      result.rows.map((row) =>
        enterpriseIncidentFromRow(enterpriseIncidentRowFromQueryRow(row), input.tenantExternalKey)
      ),
      input.tenantExternalKey
    );

    await client.query("COMMIT");
    inTransaction = false;

    return queue;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "incident_queue_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "incident_queue_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readReviewTaskQueueFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  request: Request;
  tenantExternalKey: string;
}) {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "approval.review",
      roles: authority.roles,
      tenantUuid
    });

    const result = await client.query(reviewTaskQueueReadModelSql, [tenantUuid]);
    const queue = buildReviewTaskQueueSummary(
      result.rows.map((row) =>
        reviewTaskFromRow(reviewTaskRowFromQueryRow(row), input.tenantExternalKey)
      ),
      input.tenantExternalKey
    );

    await client.query("COMMIT");
    inTransaction = false;

    return queue;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "review_task_queue_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "review_task_queue_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readAiSafetyEvaluationSummaryFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  request: Request;
  tenantExternalKey: string;
}) {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "approval.review",
      roles: authority.roles,
      tenantUuid
    });

    const result = await client.query(aiSafetyEvaluationsReadModelSql, [tenantUuid]);
    const evaluations = result.rows.map((row) =>
      aiSafetyEvaluationFromRow(aiSafetyEvaluationRowFromQueryRow(row), input.tenantExternalKey)
    );

    await client.query("COMMIT");
    inTransaction = false;

    return buildAiSafetyEvaluationSummary(evaluations, input.tenantExternalKey);
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "ai_safety_evaluations_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "ai_safety_evaluations_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readAiEvaluationRegressionReportFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  request: Request;
  tenantExternalKey: string;
}) {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "security.manage",
      roles: authority.roles,
      tenantUuid
    });

    const result = await client.query(aiSafetyEvaluationsReadModelSql, [tenantUuid]);
    const evaluations = result.rows.map((row) =>
      aiSafetyEvaluationFromRow(aiSafetyEvaluationRowFromQueryRow(row), input.tenantExternalKey)
    );

    await client.query("COMMIT");
    inTransaction = false;

    return buildAiEvaluationRegressionReport(evaluations, input.tenantExternalKey);
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "ai_evaluation_regressions_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "ai_evaluation_regressions_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readAiPolicyDecisionsFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  limit: number;
  request: Request;
  tenantExternalKey: string;
}) {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "security.manage",
      roles: authority.roles,
      tenantUuid
    });

    const result = await client.query(aiPolicyDecisionsReadModelSql, [
      tenantUuid,
      input.limit
    ]);
    const policyDecisions = result.rows.map((row) =>
      policyDecisionFromQueryRow(row, input.tenantExternalKey)
    );

    await client.query("COMMIT");
    inTransaction = false;

    return policyDecisions;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "ai_policy_decisions_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "ai_policy_decisions_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readAiProviderCredentialsFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  request: Request;
  tenantExternalKey: string;
}): Promise<EnterpriseAiProviderCredentialResponse[]> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "security.manage",
      roles: authority.roles,
      tenantUuid
    });

    const result = await client.query(aiProviderCredentialsReadModelSql, [tenantUuid]);
    const providerCredentials: EnterpriseAiProviderCredentialResponse[] = [];

    for (const row of result.rows) {
      providerCredentials.push(
        await aiProviderCredentialFromRow(row, input.tenantExternalKey)
      );
    }

    await client.query("COMMIT");
    inTransaction = false;

    return providerCredentials;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "ai_provider_credentials_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "ai_provider_credentials_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readAiOperationsEvidenceFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  filters: AiOperationsEvidenceFilter;
  request: Request;
  tenantExternalKey: string;
}) {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "security.manage",
      roles: authority.roles,
      tenantUuid
    });

    const recordTypes = input.filters.category
      ? [aiOperationsEvidenceRecordTypeByCategory[input.filters.category]]
      : [...aiOperationsEvidenceRecordTypes];
    const result = await client.query(aiOperationsEvidenceReadModelSql, [
      tenantUuid,
      recordTypes,
      input.filters.status ?? null,
      input.filters.releaseGate ?? null,
      aiOperationsEvidenceLimit(input.filters.limit)
    ]);
    const evidence: AiOperationsEvidenceRecord[] = [];

    for (const row of result.rows) {
      evidence.push(
        await aiOperationsEvidenceFromRow(
          aiOperationsEvidenceRowFromQueryRow(row),
          input.tenantExternalKey
        )
      );
    }

    await client.query("COMMIT");
    inTransaction = false;

    return {
      evidence,
      ...(input.filters.exportProfile
        ? {
            exportBundle: buildAiOperationsEvidenceExport({
              evidence,
              filters: input.filters,
              profile: input.filters.exportProfile
            })
          }
        : {})
    };
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "ai_operations_evidence_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "ai_operations_evidence_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function submitAiGenerationJobToPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  jobInput: SubmitEnterpriseAiJobInput;
  request: Request;
  tenantExternalKey: string;
}): Promise<{ replayed: boolean; responseBody: Record<string, unknown>; responseStatus: number }> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const idempotencyKey = workerIdempotencyKeyFromRequest(input.request);
  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const requestHash = await workerEnterpriseRequestHash({
    body: input.jobInput,
    operationKey: aiJobSubmissionOperationKey,
    requestMethod: "POST",
    requestPath: aiJobSubmissionRoutePath
  });
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "resource.generate",
      roles: authority.roles,
      tenantUuid
    });

    const idempotencyClaim = await claimWorkerIdempotencyKey({
      actorUserUuid: authority.userUuid,
      client,
      idempotencyKey,
      requestHash,
      tenantUuid
    });

    if (idempotencyClaim.status === "replayed") {
      await client.query("COMMIT");
      inTransaction = false;

      return {
        replayed: true,
        responseBody: idempotencyClaim.responseBody,
        responseStatus: idempotencyClaim.responseStatus
      };
    }

    const providerKey = input.jobInput.providerKey ??
      workerDefaultProviderForModality(input.jobInput.modality);
    const governance = await evaluateWorkerAiJobGovernance({
      client,
      jobInput: input.jobInput,
      providerKey,
      tenantUuid
    });
    const promptHash = await workerAiJobPromptHash({
      input: input.jobInput,
      providerKey
    });
    const metadata = {
      ...(input.jobInput.metadata ?? {}),
      aiBudget: {
        estimatedCostCents: governance.estimatedCostCents,
        limitCents: governance.budgetLimitCents,
        periodEnd: governance.budgetPeriod.end,
        periodStart: governance.budgetPeriod.start
      },
      aiModelConfigId: governance.modelConfigId,
      aiProviderAuthRecordId: governance.credentialId,
      modality: input.jobInput.modality,
      providerMode: "queue",
      queuedBy: "cloudflare-worker",
      ...(input.jobInput.priority ? { priority: input.jobInput.priority } : {}),
      ...(input.jobInput.startTimeoutSeconds
        ? { startTimeoutSeconds: input.jobInput.startTimeoutSeconds }
        : {}),
      ...(input.jobInput.webhookUrl ? { webhookUrl: input.jobInput.webhookUrl } : {})
    };

    assertNoOutboxSecretFields(input.jobInput.input, aiJobPayloadError);
    assertNoOutboxSecretFields(metadata, aiJobPayloadError);

    const insertResult = await client.query(aiJobSubmissionInsertSql, [
      tenantUuid,
      authority.userUuid,
      providerKey,
      input.jobInput.modelId,
      promptHash,
      input.jobInput.input,
      metadata
    ]);
    const jobId = nonEmptyString(insertResult.rows[0]?.id);

    if (!jobId) {
      throw new Error("ai_job_submission_insert_failed");
    }

    await client.query(aiJobBudgetReservationInsertSql, [
      tenantUuid,
      jobId,
      providerKey,
      input.jobInput.modelId,
      input.jobInput.modality,
      governance.estimatedCostCents,
      governance.budgetPeriod.start,
      governance.budgetPeriod.end,
      {
        budgetLimitCents: governance.budgetLimitCents,
        credentialId: governance.credentialId,
        modelConfigId: governance.modelConfigId
      }
    ]);

    const credentialUpdate = await client.query(aiJobCredentialLastUsedUpdateSql, [
      tenantUuid,
      governance.credentialId
    ]);

    if (!credentialUpdate.rows[0]) {
      throw new WorkerAuthorizationError(409, "ai_provider_credential_missing");
    }

    const outboxPayload = {
      jobId,
      modality: input.jobInput.modality,
      modelId: input.jobInput.modelId,
      providerKey,
      queuedAt: new Date().toISOString(),
      tenantId: input.tenantExternalKey
    };

    assertNoOutboxSecretFields(outboxPayload, aiOutboxEventPayloadError);
    const outboxInsert = await client.query(aiJobSubmissionOutboxInsertSql, [
      tenantUuid,
      jobId,
      outboxPayload
    ]);

    if (!outboxInsert.rows[0]) {
      throw new Error("ai_job_submission_outbox_insert_failed");
    }

    const jobResult = await client.query(aiGenerationJobReadModelSql, [
      tenantUuid,
      jobId
    ]);
    const jobRow = jobResult.rows[0];

    if (!jobRow) {
      throw new Error("ai_job_submission_readback_failed");
    }

    const responseBody = {
      result: {
        job: aiJobFromRow(jobRow as AiJobRow, input.tenantExternalKey),
        submitted: false
      } satisfies SubmitEnterpriseAiJobResult,
      success: true
    };

    await completeWorkerIdempotencyKey({
      client,
      recordId: idempotencyClaim.recordId,
      responseBody,
      responseStatus: 202,
      tenantUuid
    });
    await client.query("COMMIT");
    inTransaction = false;

    return {
      replayed: false,
      responseBody,
      responseStatus: 202
    };
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "ai_job_submission_write_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "ai_job_submission_write_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readAiGenerationJobsFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  limit: number;
  request: Request;
  tenantExternalKey: string;
}): Promise<EnterpriseAiJob[]> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "resource.generate",
      roles: authority.roles,
      tenantUuid
    });

    const result = await client.query(aiGenerationJobsReadModelSql, [
      tenantUuid,
      input.limit
    ]);
    const jobs = result.rows.map((row) =>
      aiJobFromRow(row as AiJobRow, input.tenantExternalKey)
    );

    await client.query("COMMIT");
    inTransaction = false;

    return jobs;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "ai_jobs_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "ai_jobs_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readAiGenerationJobFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  jobId: string;
  request: Request;
  tenantExternalKey: string;
}): Promise<EnterpriseAiJob> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "resource.generate",
      roles: authority.roles,
      tenantUuid
    });

    const result = await client.query(aiGenerationJobReadModelSql, [
      tenantUuid,
      input.jobId
    ]);
    const row = result.rows[0];

    if (!row) {
      throw new WorkerAuthorizationError(404, "not_found");
    }

    const job = aiJobFromRow(row as AiJobRow, input.tenantExternalKey);

    await client.query("COMMIT");
    inTransaction = false;

    return job;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "ai_job_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "ai_job_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readAiMediaAssetsFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  limit: number;
  request: Request;
  tenantExternalKey: string;
}): Promise<EnterpriseMediaAsset[]> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "resource.generate",
      roles: authority.roles,
      tenantUuid
    });

    const result = await client.query(aiMediaAssetsReadModelSql, [
      tenantUuid,
      input.limit
    ]);
    const mediaAssets = result.rows.map((row) =>
      mediaAssetFromRow(row as MediaAssetRow, input.tenantExternalKey)
    );

    await client.query("COMMIT");
    inTransaction = false;

    return mediaAssets;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "ai_media_assets_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "ai_media_assets_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readAiMediaAssetForAccessFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  mediaAssetId: string;
  request: Request;
  tenantExternalKey: string;
}): Promise<EnterpriseMediaAsset> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "resource.generate",
      roles: authority.roles,
      tenantUuid
    });

    const result = await client.query(aiMediaAssetReadModelSql, [
      tenantUuid,
      input.mediaAssetId
    ]);
    const mediaAsset = result.rows[0]
      ? mediaAssetFromRow(result.rows[0] as MediaAssetRow, input.tenantExternalKey)
      : undefined;

    if (!mediaAsset) {
      throw new WorkerAuthorizationError(404, "ai_media_asset_not_found");
    }

    if (mediaAsset.status !== "available") {
      throw new WorkerAuthorizationError(409, "ai_media_asset_not_available");
    }

    await client.query("COMMIT");
    inTransaction = false;

    return mediaAsset;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "ai_media_asset_access_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "ai_media_asset_access_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function mutateAiMediaAssetLifecycleInPostgres(input: {
  action: EnterpriseMediaAssetLifecycleAction;
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  lifecycle: EnterpriseMediaAssetLifecycleInput;
  mediaAssetId: string;
  now: Date;
  request: Request;
  tenantExternalKey: string;
}): Promise<EnterpriseMediaAsset> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "security.manage",
      roles: authority.roles,
      tenantUuid
    });

    const existingResult = await client.query(aiMediaAssetReadModelSql, [
      tenantUuid,
      input.mediaAssetId
    ]);
    const existing = existingResult.rows[0]
      ? mediaAssetFromRow(existingResult.rows[0] as MediaAssetRow, input.tenantExternalKey)
      : undefined;

    if (!existing) {
      throw new WorkerAuthorizationError(404, "ai_media_asset_not_found");
    }

    if (input.action === "quarantine" && existing.status === "deleted") {
      throw new WorkerAuthorizationError(409, "ai_media_asset_already_deleted");
    }

    if (input.action === "delete" && existing.status === "deleted") {
      await client.query("COMMIT");
      inTransaction = false;

      return existing;
    }

    const changedAt = input.now.toISOString();
    const metadataPatch = {
      lifecycle: {
        action: input.action,
        actorExternalKey: authority.userExternalKey,
        ...(input.lifecycle.reason ? { reason: input.lifecycle.reason } : {}),
        updatedAt: changedAt
      }
    };
    const mutationSql = input.action === "quarantine"
      ? aiMediaAssetQuarantineMutationSql
      : aiMediaAssetDeleteMutationSql;
    const mutationResult = await client.query(mutationSql, [
      tenantUuid,
      input.mediaAssetId,
      metadataPatch
    ]);
    const mediaAsset = mutationResult.rows[0]
      ? mediaAssetFromRow(mutationResult.rows[0] as MediaAssetRow, input.tenantExternalKey)
      : undefined;

    if (!mediaAsset) {
      throw new WorkerAuthorizationError(404, "ai_media_asset_not_found");
    }

    const outboxPayload = {
      assetId: mediaAsset.id,
      ...(input.lifecycle.reason ? { reason: input.lifecycle.reason } : {}),
      storageKey: mediaAsset.storageKey,
      updatedAt: changedAt
    };

    assertNoOutboxSecretFields(outboxPayload, mediaAssetPayloadError);

    const outboxResult = await client.query(aiMediaAssetLifecycleOutboxInsertSql, [
      tenantUuid,
      mediaAsset.id,
      input.action === "quarantine"
        ? "ai.media_asset.quarantined"
        : "ai.media_asset.deleted",
      outboxPayload
    ]);

    if (!outboxResult.rows[0]) {
      throw new Error("ai_media_asset_lifecycle_outbox_insert_failed");
    }

    await client.query("COMMIT");
    inTransaction = false;

    return mediaAsset;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "ai_media_asset_lifecycle_write_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "ai_media_asset_lifecycle_write_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readAiOutboxEventsFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  filters: AiOutboxEventsFilter;
  request: Request;
  tenantExternalKey: string;
}): Promise<EnterpriseOutboxEvent[]> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "security.manage",
      roles: authority.roles,
      tenantUuid
    });

    const result = await client.query(aiOutboxEventsReadModelSql, [
      tenantUuid,
      input.filters.status ?? null,
      aiOutboxEventLimit(input.filters.limit)
    ]);
    const outboxEvents = result.rows.map((row) =>
      aiOutboxEventFromRow(row as AiOutboxEventRow, input.tenantExternalKey)
    );

    await client.query("COMMIT");
    inTransaction = false;

    return outboxEvents;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "ai_outbox_events_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "ai_outbox_events_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function claimAiOutboxEventsInPostgres(input: {
  audience: string;
  claim: AiOutboxClaimInput;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  request: Request;
  tenantExternalKey: string;
}): Promise<EnterpriseOutboxEvent[]> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "security.manage",
      roles: authority.roles,
      tenantUuid
    });

    const result = await client.query(aiOutboxEventsClaimSql, [
      tenantUuid,
      input.claim.limit,
      input.claim.staleProcessingSeconds,
      input.tenantExternalKey
    ]);
    const outboxEvents = result.rows.map((row) =>
      aiOutboxEventFromRow(row as AiOutboxEventRow, input.tenantExternalKey)
    );

    await client.query("COMMIT");
    inTransaction = false;

    return outboxEvents;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "ai_outbox_claim_write_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "ai_outbox_claim_write_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function recordAiOutboxDispatchResultInPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  eventId: string;
  request: Request;
  result: AiOutboxDispatchResultInput;
  tenantExternalKey: string;
}): Promise<EnterpriseOutboxEvent> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "security.manage",
      roles: authority.roles,
      tenantUuid
    });

    const queryResult = input.result.outcome === "sent"
      ? await client.query(aiOutboxDispatchSuccessSql, [
          tenantUuid,
          input.eventId,
          input.tenantExternalKey
        ])
      : await client.query(aiOutboxDispatchFailureSql, [
          tenantUuid,
          input.eventId,
          input.result.outcome,
          input.result.retryAfterSeconds,
          input.result.errorMessage,
          input.tenantExternalKey
        ]);
    const row = queryResult.rows[0];

    if (!row) {
      throw new WorkerAuthorizationError(404, "ai_outbox_event_not_claimable");
    }

    const outboxEvent = aiOutboxEventFromRow(row as AiOutboxEventRow, input.tenantExternalKey);
    await client.query("COMMIT");
    inTransaction = false;

    return outboxEvent;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "ai_outbox_dispatch_result_write_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "ai_outbox_dispatch_result_write_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function retryAiOutboxEventInPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  eventId: string;
  request: Request;
  tenantExternalKey: string;
}): Promise<EnterpriseOutboxEvent> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "security.manage",
      roles: authority.roles,
      tenantUuid
    });

    const result = await client.query(aiOutboxRetrySql, [
      tenantUuid,
      input.eventId,
      input.tenantExternalKey
    ]);
    const row = result.rows[0];

    if (!row) {
      throw new WorkerAuthorizationError(404, "ai_outbox_event_not_retryable");
    }

    const outboxEvent = aiOutboxEventFromRow(row as AiOutboxEventRow, input.tenantExternalKey);
    await client.query("COMMIT");
    inTransaction = false;

    return outboxEvent;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "ai_outbox_retry_write_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "ai_outbox_retry_write_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function recordAiOutboxDispatchResultFromQueueInPostgres(input: {
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  eventId: string;
  result: AiOutboxDispatchResultInput;
  tenantExternalKey: string;
}): Promise<EnterpriseOutboxEvent> {
  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);

    const queryResult = input.result.outcome === "sent"
      ? await client.query(aiOutboxDispatchSuccessSql, [
          tenantUuid,
          input.eventId,
          input.tenantExternalKey
        ])
      : await client.query(aiOutboxDispatchFailureSql, [
          tenantUuid,
          input.eventId,
          input.result.outcome,
          input.result.retryAfterSeconds,
          input.result.errorMessage,
          input.tenantExternalKey
        ]);
    const row = queryResult.rows[0];

    if (!row) {
      throw new WorkerAuthorizationError(404, "ai_outbox_event_not_claimable");
    }

    const outboxEvent = aiOutboxEventFromRow(row as AiOutboxEventRow, input.tenantExternalKey);
    await client.query("COMMIT");
    inTransaction = false;

    return outboxEvent;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "ai_outbox_dispatch_queue_consumer_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "ai_outbox_dispatch_queue_consumer_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readAnalyticsFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  request: Request;
  tenantExternalKey: string;
}) {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "analytics.read",
      roles: authority.roles,
      tenantUuid
    });

    const result = await client.query(analyticsReadModelSql, [tenantUuid]);
    const row = result.rows[0] ? analyticsRowFromQueryRow(result.rows[0]) : undefined;

    if (!row) {
      throw new Error("analytics_read_model_missing");
    }

    const analytics = await analyticsFromRow(row);
    await client.query("COMMIT");
    inTransaction = false;

    return analytics;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "analytics_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "analytics_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readImplementationReadinessFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  request: Request;
  tenantExternalKey: string;
}): Promise<LaunchReadinessReport> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "implementation.manage",
      roles: authority.roles,
      tenantUuid
    });

    const result = await client.query(implementationReadinessReadModelSql, [tenantUuid]);
    const row = result.rows[0]
      ? implementationReadinessRowFromQueryRow(result.rows[0])
      : undefined;
    const readiness = await implementationReadinessFromRow(row);

    await client.query("COMMIT");
    inTransaction = false;

    return readiness;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "implementation_readiness_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "implementation_readiness_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readLaunchEvidenceFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  generatedAt: Date;
  request: Request;
  tenantExternalKey: string;
}): Promise<WorkerLaunchEvidencePacket> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "implementation.manage",
      roles: authority.roles,
      tenantUuid
    });

    const tenantProfileResult = await client.query(launchEvidenceTenantProfileSql, [tenantUuid]);
    const launchPolicyResult = await client.query(launchOperationsPolicyReadModelSql, [tenantUuid]);
    const readinessResult = await client.query(implementationReadinessReadModelSql, [tenantUuid]);
    const operationalResult = await client.query(riskRegisterOperationalReadModelSql, [
      tenantUuid,
      [...launchEvidenceOperationalRecordTypes]
    ]);
    const launchWorkOrderResult = await client.query(launchWorkOrderQueueReadModelSql, [
      tenantUuid
    ]);
    const auditResult = await client.query(auditLogIntegrityReadModelSql, [tenantUuid]);
    const aiSafetyResult = await client.query(aiSafetyEvaluationsReadModelSql, [tenantUuid]);
    const generatedAt = input.generatedAt.toISOString();
    const tenantProfile = launchEvidenceTenantProfileFromRow(
      tenantProfileResult.rows[0],
      input.tenantExternalKey
    );
    const readiness = await implementationReadinessFromRow(
      readinessResult.rows[0]
        ? implementationReadinessRowFromQueryRow(readinessResult.rows[0])
        : undefined
    );
    const operationalRows = await riskRegisterVerifiedOperationalRows(
      operationalResult.rows,
      input.tenantExternalKey
    );
    const launchWorkOrders = launchWorkOrderResult.rows.map((row) =>
      launchWorkOrderFromRow(launchWorkOrderRowFromQueryRow(row), input.tenantExternalKey)
    );
    const auditIntegrity = await buildAuditIntegrityReportFromRows(
      auditResult.rows,
      input.tenantExternalKey
    );
    const auditLog = auditLogEntriesFromRows(auditResult.rows, input.tenantExternalKey);
    const aiSafetyEvaluations = aiSafetyResult.rows.map((row) =>
      aiSafetyEvaluationFromRow(aiSafetyEvaluationRowFromQueryRow(row), input.tenantExternalKey)
    );
    const riskRegister = await buildWorkerRiskRegister({
      aiSafetyEvaluations,
      generatedAt,
      operationalRows,
      policy: launchOperationsPolicyFromRow(launchPolicyResult.rows[0]),
      tenantExternalKey: input.tenantExternalKey,
      tenantProfile
    });
    const packet = await buildWorkerLaunchEvidencePacket({
      aiSafetyEvaluations,
      auditIntegrity,
      auditLog,
      generatedAt,
      launchWorkOrders,
      operationalRows,
      readiness,
      riskRegister,
      tenantExternalKey: input.tenantExternalKey,
      tenantProfile
    });

    await client.query("COMMIT");
    inTransaction = false;

    return packet;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "launch_evidence_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "launch_evidence_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readDistrictLaunchConsoleFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  generatedAt: Date;
  request: Request;
  tenantExternalKey: string;
}): Promise<WorkerDistrictLaunchConsole> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "implementation.manage",
      roles: authority.roles,
      tenantUuid
    });

    const tenantProfileResult = await client.query(launchEvidenceTenantProfileSql, [tenantUuid]);
    const readinessResult = await client.query(implementationReadinessReadModelSql, [tenantUuid]);
    const planUsageResult = await client.query(usageReportPlanUsageSql, [tenantUuid]);
    const organizationUnitResult = await client.query(districtLaunchOrganizationUnitsSql, [
      tenantUuid
    ]);
    const classroomResult = await client.query(districtLaunchClassroomsSql, [tenantUuid]);
    const assignmentResult = await client.query(progressAnalyticsAssignmentsReadModelSql, [
      tenantUuid
    ]);
    const reviewTaskResult = await client.query(reviewTaskQueueReadModelSql, [tenantUuid]);
    const aiSafetyResult = await client.query(aiSafetyEvaluationsReadModelSql, [tenantUuid]);
    const classrooms = classroomResult.rows.map(districtLaunchClassroomFromRow);
    const classroomOrganizationUnitById = new Map(
      classrooms.map((classroom) => [classroom.id, classroom.organizationUnitId])
    );
    const console = buildWorkerDistrictLaunchConsole({
      aiSafetyEvaluations: aiSafetyResult.rows.map((row) =>
        aiSafetyEvaluationFromRow(aiSafetyEvaluationRowFromQueryRow(row), input.tenantExternalKey)
      ),
      assignments: assignmentResult.rows.map((row) =>
        districtLaunchAssignmentFromRow(row, classroomOrganizationUnitById)
      ),
      classrooms,
      generatedAt: input.generatedAt.toISOString(),
      planUsage: await planUsageFromRow(
        usageOperationalRecordRowFromQueryRow(
          planUsageResult.rows[0] ?? {},
          "plan_usage_snapshot"
        ),
        input.tenantExternalKey
      ),
      readiness: await implementationReadinessFromRow(
        readinessResult.rows[0]
          ? implementationReadinessRowFromQueryRow(readinessResult.rows[0])
          : undefined
      ),
      reviewTasks: reviewTaskResult.rows.map((row) =>
        reviewTaskFromRow(reviewTaskRowFromQueryRow(row), input.tenantExternalKey)
      ),
      tenantExternalKey: input.tenantExternalKey,
      tenantProfile: launchEvidenceTenantProfileFromRow(
        tenantProfileResult.rows[0],
        input.tenantExternalKey
      ),
      units: organizationUnitResult.rows.map(districtLaunchUnitFromRow)
    });

    await client.query("COMMIT");
    inTransaction = false;

    return console;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "district_launch_console_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "district_launch_console_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readRenewalEvidenceFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  generatedAt: Date;
  periodEnd: string;
  periodStart: string;
  request: Request;
  tenantExternalKey: string;
}): Promise<WorkerRenewalEvidencePacket> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "reports.export",
      roles: authority.roles,
      tenantUuid
    });

    const periodValues = [tenantUuid, input.periodStart, input.periodEnd] as const;
    const tenantProfileResult = await client.query(riskRegisterTenantProfileSql, [tenantUuid]);
    const launchPolicyResult = await client.query(launchOperationsPolicyReadModelSql, [tenantUuid]);
    const readinessResult = await client.query(implementationReadinessReadModelSql, [tenantUuid]);
    const analyticsResult = await client.query(analyticsReadModelSql, [tenantUuid]);
    const planUsageResult = await client.query(usageReportPlanUsageSql, [tenantUuid]);
    const auditCountResult = await client.query(usageReportAuditCountSql, periodValues);
    const actionActivityResult = await client.query(
      usageReportAuditActionActivitySql,
      periodValues
    );
    const roleActivityResult = await client.query(
      usageReportAuditRoleActivitySql,
      periodValues
    );
    const recentAuditResult = await client.query(usageReportRecentAuditSql, periodValues);
    const blockedPlanEventsCountResult = await client.query(
      usageReportBlockedPlanEventsCountSql,
      periodValues
    );
    const planLimitResult = await client.query(
      usageReportRecentPlanLimitEventsSql,
      periodValues
    );
    const openPolicyViolationsCountResult = await client.query(
      usageReportOpenPolicyViolationsCountSql,
      periodValues
    );
    const policyViolationResult = await client.query(
      usageReportRecentPolicyViolationsSql,
      periodValues
    );
    const operationalResult = await client.query(riskRegisterOperationalReadModelSql, [
      tenantUuid,
      [...renewalEvidenceOperationalRecordTypes]
    ]);
    const launchWorkOrderResult = await client.query(launchWorkOrderQueueReadModelSql, [
      tenantUuid
    ]);
    const customerSuccessPlanResult = await client.query(renewalEvidenceCustomerSuccessPlanSql, [
      tenantUuid
    ]);
    const auditIntegrityResult = await client.query(auditLogIntegrityReadModelSql, [tenantUuid]);
    const aiSafetyResult = await client.query(aiSafetyEvaluationsReadModelSql, [tenantUuid]);
    const operationalRows = await riskRegisterVerifiedOperationalRows(
      operationalResult.rows,
      input.tenantExternalKey
    );
    const readiness = await implementationReadinessFromRow(
      readinessResult.rows[0]
        ? implementationReadinessRowFromQueryRow(readinessResult.rows[0])
        : undefined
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
    const launchWorkOrders = launchWorkOrderResult.rows.map((row) =>
      launchWorkOrderFromRow(row as LaunchWorkOrderRow, input.tenantExternalKey)
    );
    const policyViolations = await Promise.all(
      operationalRows
        .filter((row) => row.record_type === "policy_violation")
        .map((row) => policyViolationFromRow(row, input.tenantExternalKey))
    );
    const auditLog = auditLogEntriesFromRows(
      auditIntegrityResult.rows,
      input.tenantExternalKey
    );
    const auditIntegrity = await buildAuditIntegrityReportFromRows(
      auditIntegrityResult.rows,
      input.tenantExternalKey
    );
    const riskRegister = await buildWorkerRiskRegister({
      aiSafetyEvaluations: aiSafetyResult.rows.map((row) =>
        aiSafetyEvaluationFromRow(aiSafetyEvaluationRowFromQueryRow(row), input.tenantExternalKey)
      ),
      generatedAt: input.generatedAt.toISOString(),
      operationalRows,
      policy: launchOperationsPolicyFromRow(launchPolicyResult.rows[0]),
      tenantExternalKey: input.tenantExternalKey,
      tenantProfile: riskRegisterTenantProfileFromRow(
        tenantProfileResult.rows[0],
        input.tenantExternalKey
      )
    });
    const customerSuccessPlan = await customerSuccessPlanFromRow(
      usageOperationalRecordRowFromQueryRow(
        customerSuccessPlanResult.rows[0] ?? {},
        "customer_success_plan"
      ),
      input.tenantExternalKey
    );
    const packet = buildWorkerRenewalEvidencePacket({
      auditIntegrity,
      auditLog,
      customerSuccessPlan,
      generatedAt: input.generatedAt.toISOString(),
      launchReadiness: readiness,
      policyRemediationEvidence: buildWorkerPolicyRemediationEvidence(
        policyViolations,
        launchWorkOrders
      ),
      riskRegister,
      tenantExternalKey: input.tenantExternalKey,
      tenantProfile: riskRegisterTenantProfileFromRow(
        tenantProfileResult.rows[0],
        input.tenantExternalKey
      ),
      usageReport
    });

    await client.query("COMMIT");
    inTransaction = false;

    return packet;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "renewal_evidence_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "renewal_evidence_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readGeneratedResourcesFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  limit: number;
  request: Request;
  tenantExternalKey: string;
}): Promise<GeneratedResource[]> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "resource.generate",
      roles: authority.roles,
      tenantUuid
    });

    const result = await client.query(generatedResourcesReadModelSql, [
      tenantUuid,
      input.limit
    ]);
    const resources = result.rows.map((row) =>
      generatedResourceFromRow(row, input.tenantExternalKey)
    );
    await client.query("COMMIT");
    inTransaction = false;

    return resources;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "generated_resources_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "generated_resources_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readUsageReportFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  periodEnd: string;
  periodStart: string;
  request: Request;
  tenantExternalKey: string;
}): Promise<WorkerUsageReport> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "analytics.read",
      roles: authority.roles,
      tenantUuid
    });

    const periodValues = [tenantUuid, input.periodStart, input.periodEnd] as const;
    const analyticsResult = await client.query(analyticsReadModelSql, [tenantUuid]);
    const planUsageResult = await client.query(usageReportPlanUsageSql, [tenantUuid]);
    const auditCountResult = await client.query(usageReportAuditCountSql, periodValues);
    const actionActivityResult = await client.query(
      usageReportAuditActionActivitySql,
      periodValues
    );
    const roleActivityResult = await client.query(
      usageReportAuditRoleActivitySql,
      periodValues
    );
    const recentAuditResult = await client.query(usageReportRecentAuditSql, periodValues);
    const blockedPlanEventsCountResult = await client.query(
      usageReportBlockedPlanEventsCountSql,
      periodValues
    );
    const planLimitResult = await client.query(
      usageReportRecentPlanLimitEventsSql,
      periodValues
    );
    const openPolicyViolationsCountResult = await client.query(
      usageReportOpenPolicyViolationsCountSql,
      periodValues
    );
    const policyViolationResult = await client.query(
      usageReportRecentPolicyViolationsSql,
      periodValues
    );
    const report = await usageReportFromRows({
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

    await client.query("COMMIT");
    inTransaction = false;

    return report;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "usage_report_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "usage_report_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readAiBudgetFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  request: Request;
  tenantExternalKey: string;
}) {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  const period = currentAiBudgetPeriod();
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "security.manage",
      roles: authority.roles,
      tenantUuid
    });

    const usageResult = await client.query(aiBudgetUsageSql, [
      tenantUuid,
      period.start,
      period.end
    ]);
    const costPolicyResult = await client.query(aiBudgetLimitSql, [tenantUuid]);
    const budget = buildAiBudgetSummary({
      costPolicyRows: costPolicyResult.rows,
      period,
      usageRows: usageResult.rows
    });

    await client.query("COMMIT");
    inTransaction = false;

    return budget;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "ai_budget_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "ai_budget_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readAiModelConfigsFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  modality?: EnterpriseAiJobModality;
  providerKey?: EnterpriseAiProviderKey;
  request: Request;
  tenantExternalKey: string;
}): Promise<EnterpriseAiModelConfig[]> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "enterprise.read",
      roles: authority.roles,
      tenantUuid
    });

    const result = await client.query(aiModelConfigsReadModelSql, [
      tenantUuid,
      input.providerKey ?? null,
      input.modality ?? null
    ]);
    const modelConfigs = result.rows.map((row) =>
      aiModelConfigFromRow(row as AiModelConfigRow, input.tenantExternalKey)
    );

    await client.query("COMMIT");
    inTransaction = false;

    return modelConfigs;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "ai_model_configs_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "ai_model_configs_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function upsertAiModelConfigInPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  modelConfig: AiModelConfigWriteInput;
  request: Request;
  tenantExternalKey: string;
}): Promise<EnterpriseAiModelConfig> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "security.manage",
      roles: authority.roles,
      tenantUuid
    });

    const providerDefaults = aiModelProviderDefaults(input.modelConfig.providerKey);
    await client.query(aiModelProviderUpsertSql, [
      input.modelConfig.providerKey,
      providerDefaults.displayName,
      providerDefaults.baseUrl,
      providerDefaults.config
    ]);
    await client.query(aiModelConfigUpsertSql, [
      tenantUuid,
      input.modelConfig.providerKey,
      input.modelConfig.modelId,
      input.modelConfig.displayName,
      input.modelConfig.modality,
      input.modelConfig.status ?? "sandbox",
      input.modelConfig.capabilities ?? {},
      input.modelConfig.safetyPolicy ?? {},
      input.modelConfig.costPolicy ?? {}
    ]);
    const result = await client.query(aiModelConfigReadbackSql, [
      tenantUuid,
      input.modelConfig.providerKey,
      input.modelConfig.modelId,
      input.modelConfig.modality
    ]);
    const row = result.rows[0];

    if (!row) {
      throw new WorkerAuthorizationError(404, "ai_model_config_not_found");
    }

    const modelConfig = aiModelConfigFromRow(row as AiModelConfigRow, input.tenantExternalKey);
    await client.query("COMMIT");
    inTransaction = false;

    return modelConfig;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "ai_model_config_write_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "ai_model_config_write_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function rollbackAiModelConfigPolicyInPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  modelConfigId: string;
  now: Date;
  request: Request;
  rollback: AiModelConfigPolicyRollbackInput;
  tenantExternalKey: string;
}): Promise<EnterpriseAiModelPolicyRollbackResult> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "security.manage",
      roles: authority.roles,
      tenantUuid
    });

    const currentResult = await client.query(aiModelConfigByIdForUpdateSql, [
      tenantUuid,
      input.modelConfigId
    ]);
    const currentRow = currentResult.rows[0];

    if (!currentRow) {
      throw new WorkerAuthorizationError(404, "ai_model_config_not_found");
    }

    const current = aiModelConfigFromRow(
      currentRow as AiModelConfigRow,
      input.tenantExternalKey
    );
    const rollbackAt = input.now.toISOString();
    const targetStatus = input.rollback.status ?? current.status;
    const rollbackMetadata = {
      modelConfigId: current.id,
      previousStatus: current.status,
      rollbackAt,
      rollbackReason: input.rollback.rollbackReason,
      ...(input.rollback.rollbackTicket
        ? { rollbackTicket: input.rollback.rollbackTicket }
        : {}),
      rolledBackByExternalKey: authority.userExternalKey,
      targetStatus
    };
    const capabilities = {
      ...(input.rollback.capabilities ?? current.capabilities),
      modelPolicyRollback: {
        ...rollbackMetadata,
        previousCapabilities: current.capabilities
      }
    };
    const safetyPolicy = {
      ...(input.rollback.safetyPolicy ?? current.safetyPolicy),
      modelPolicyRollback: {
        ...rollbackMetadata,
        previousSafetyPolicy: current.safetyPolicy
      }
    };
    const costPolicy = {
      ...(input.rollback.costPolicy ?? current.costPolicy),
      modelPolicyRollback: {
        ...rollbackMetadata,
        previousCostPolicy: current.costPolicy
      }
    };

    await client.query(aiModelConfigPolicyRollbackUpdateSql, [
      tenantUuid,
      current.id,
      targetStatus,
      capabilities,
      safetyPolicy,
      costPolicy
    ]);

    const readbackResult = await client.query(aiModelConfigByIdReadbackSql, [
      tenantUuid,
      current.id
    ]);
    const modelConfig = readbackResult.rows[0]
      ? aiModelConfigFromRow(readbackResult.rows[0] as AiModelConfigRow, input.tenantExternalKey)
      : undefined;

    if (!modelConfig) {
      throw new WorkerAuthorizationError(404, "ai_model_config_not_found");
    }

    await client.query("COMMIT");
    inTransaction = false;

    return {
      modelConfig,
      rollback: rollbackMetadata
    };
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "ai_model_config_policy_rollback_write_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "ai_model_config_policy_rollback_write_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function upsertAiProviderCredentialInPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  providerCredential: AiProviderCredentialWriteInput;
  request: Request;
  tenantExternalKey: string;
}): Promise<EnterpriseAiProviderCredentialResponse> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "security.manage",
      roles: authority.roles,
      tenantUuid
    });

    const providerDefaults = aiModelProviderDefaults(input.providerCredential.providerKey);
    await client.query(aiModelProviderUpsertSql, [
      input.providerCredential.providerKey,
      providerDefaults.displayName,
      providerDefaults.baseUrl,
      providerDefaults.config
    ]);

    const effectiveStatus = input.providerCredential.status ?? "active";
    const rotatedAt = input.providerCredential.rotateFromCredentialId
      ? new Date().toISOString()
      : undefined;
    const rotationReason = input.providerCredential.rotationReason?.trim() ||
      (input.providerCredential.rotateFromCredentialId ? "credential_rotation" : undefined);
    let previousCredential: EnterpriseAiProviderCredentialResponse | undefined;

    if (input.providerCredential.rotateFromCredentialId) {
      if (effectiveStatus !== "active") {
        throw new WorkerAuthorizationError(400, "rotated_provider_credential_must_be_active");
      }

      if (!input.providerCredential.externalKey?.trim()) {
        throw new WorkerAuthorizationError(400, "rotated_provider_credential_requires_external_key");
      }

      const previousResult = await client.query(aiProviderCredentialPreviousForUpdateSql, [
        tenantUuid,
        input.providerCredential.rotateFromCredentialId,
        input.providerCredential.providerKey
      ]);

      if (!previousResult.rows[0]) {
        throw new WorkerAuthorizationError(404, "provider_credential_to_rotate_not_found");
      }

      previousCredential = await aiProviderCredentialFromRow(
        previousResult.rows[0],
        input.tenantExternalKey
      );

      if (previousCredential.status === "disabled") {
        throw new WorkerAuthorizationError(409, "disabled_provider_credential_cannot_be_rotated");
      }

      if (previousCredential.externalKey === input.providerCredential.externalKey) {
        throw new WorkerAuthorizationError(409, "rotated_provider_credential_requires_new_external_key");
      }
    }

    const metadata = {
      ...(input.providerCredential.metadata ?? {}),
      ...(previousCredential
        ? {
            credentialRotation: {
              rotatedAt,
              rotatedFromCredentialId: previousCredential.id,
              rotatedFromExternalKey: previousCredential.externalKey ?? null,
              rotationDueAt: input.providerCredential.rotationDueAt ?? null,
              rotationReason: rotationReason ?? null
            }
          }
        : {})
    };
    const result = await client.query(aiProviderCredentialUpsertSql, [
      tenantUuid,
      input.providerCredential.providerKey,
      input.providerCredential.externalKey ?? `default_${input.providerCredential.providerKey}`,
      input.providerCredential.displayName,
      effectiveStatus,
      input.providerCredential.credentialType ?? "env",
      input.providerCredential.secretRef,
      input.providerCredential.secretHash ?? null,
      JSON.stringify(input.providerCredential.allowedModalities ?? []),
      JSON.stringify(metadata),
      previousCredential?.id ?? null,
      rotationReason ?? null,
      input.providerCredential.rotationDueAt ?? null,
      rotatedAt ?? null,
      input.tenantExternalKey
    ]);
    const row = result.rows[0];

    if (!row) {
      throw new WorkerAuthorizationError(404, "ai_provider_credential_not_found");
    }

    const credential = await aiProviderCredentialFromRow(row, input.tenantExternalKey);

    if (previousCredential) {
      await client.query(aiProviderCredentialDisablePreviousSql, [
        tenantUuid,
        previousCredential.id,
        JSON.stringify({
          credentialRotation: {
            rotatedAt,
            rotatedToCredentialId: credential.id,
            rotatedToExternalKey: credential.externalKey ?? null,
            rotationDueAt: input.providerCredential.rotationDueAt ?? null,
            rotationReason: rotationReason ?? null
          }
        }),
        credential.id
      ]);
    }

    await client.query("COMMIT");
    inTransaction = false;

    return credential;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "ai_provider_credential_write_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "ai_provider_credential_write_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

async function readAiProviderObservabilityFromPostgres(input: {
  audience: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  request: Request;
  tenantExternalKey: string;
  windowHours: number;
}): Promise<EnterpriseAiProviderObservabilityReport> {
  const sessionProof = requestSessionProof(input.request);

  if (!sessionProof) {
    throw new WorkerAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const sessionTokenHash = await workerSessionTokenHash(sessionProof);
  const sessionPayload = workerSessionTokenPayload(sessionProof);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await readWorkerSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertWorkerPermission({
      client,
      permission: "security.manage",
      roles: authority.roles,
      tenantUuid
    });

    const jobsResult = await client.query(aiProviderObservabilityJobsSql, [
      tenantUuid,
      input.windowHours
    ]);
    const configsResult = await client.query(aiModelConfigsReadModelSql, [
      tenantUuid,
      null,
      null
    ]);
    const periodEnd = new Date().toISOString();
    const periodStart = new Date(Date.now() - input.windowHours * 60 * 60 * 1000).toISOString();
    const report = buildAiProviderObservabilityReport({
      jobs: jobsResult.rows.map((row) =>
        aiJobFromRow(row as AiJobRow, input.tenantExternalKey)
      ),
      modelConfigs: configsResult.rows.map((row) =>
        aiModelConfigFromRow(row as AiModelConfigRow, input.tenantExternalKey)
      ),
      periodEnd,
      periodStart,
      windowHours: input.windowHours
    });

    await client.query("COMMIT");
    inTransaction = false;

    return report;
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "ai_provider_observability_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "ai_provider_observability_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

function validatedTenantExternalKey(request: Request): string | undefined {
  const tenantExternalKey = request.headers.get("X-Digentra-Tenant-Id")?.trim();

  return tenantExternalKey && tenantExternalKeyPattern.test(tenantExternalKey)
    ? tenantExternalKey
    : undefined;
}

function applyEnterpriseHeaders(response: Response, config: ApiWorkerConfig, requestId: string): void {
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Content-Security-Policy", `frame-ancestors ${config.frameAncestors}`);
  response.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Digentra-Edge", "cloudflare-workers");
  response.headers.set("X-Digentra-Edge-Deployment", config.deploymentId);
  response.headers.set("X-Digentra-Edge-Release-Channel", config.releaseChannel);
  response.headers.set("X-Digentra-Edge-Security-Policy", config.securityPolicyId);
  response.headers.set("X-Digentra-Request-Id", requestId);
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("X-Permitted-Cross-Domain-Policies", "none");

  if (config.isProduction) {
    response.headers.set(
      "Strict-Transport-Security",
      `max-age=${config.hstsMaxAge}; includeSubDomains; preload`
    );
  }
}

function safeJson(
  body: Record<string, unknown>,
  status: 200 | 400 | 404 | 421 | 500 | 503
): Response {
  return new Response(JSON.stringify(body), {
    headers: {
      "Content-Type": "application/json; charset=utf-8"
    },
    status
  });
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
      crossOriginResourcePolicy: "same-site",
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

  const handleWorkerHealth = (c: ApiWorkerHonoContext) => {
    const config = c.get("config");

    return c.json({
      edge: "cloudflare-workers",
      hyperdriveConfigured: hyperdriveConfigured(c.env),
      ok: true,
      releaseChannel: config.releaseChannel,
      runtime: "cloudflare-workers",
      service: serviceName,
      tenantDataQueryCache: config.tenantDataHyperdriveCacheDisabled ? "disabled" : "enabled"
    });
  };

  app.get("/health", handleWorkerHealth);

  for (const path of ["/healthz", "/api/healthz", "/api/enterprise/health"]) {
    app.get(path, handleWorkerHealth);
  }

  const handleWorkerReadiness = async (c: ApiWorkerHonoContext) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const hasHyperdrive = hyperdriveConfigured(c.env);
    const checks: {
      details?: Record<string, unknown>;
      name: string;
      required: boolean;
      status: "pass" | "fail" | "warn";
    }[] = [
      {
        name: "runtime-config",
        required: true,
        status: "pass"
      },
      {
        details: {
          configured: hasHyperdrive
        },
        name: "hyperdrive-binding",
        required: config.requireHyperdrive,
        status: hasHyperdrive || !config.requireHyperdrive ? "pass" : "fail"
      },
      {
        details: {
          tenantDataQueryCache: config.tenantDataHyperdriveCacheDisabled ? "disabled" : "enabled"
        },
        name: "tenant-data-hyperdrive-cache",
        required: true,
        status: config.tenantDataHyperdriveCacheDisabled ? "pass" : "fail"
      }
    ];

    if (config.requireHyperdrive && !hasHyperdrive) {
      return c.json(
        {
          checks,
          error: "hyperdrive_binding_required",
          ok: false,
          service: serviceName
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          checks,
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          ok: false,
          service: serviceName
        },
        503
      );
    }

    if (hasHyperdrive) {
      try {
        const database = await readWorkerDatabaseReadinessFromPostgres({
          connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
          createPostgresClient: dependencies.createPostgresClient
        });

        checks.push({
          details: {
            latencyMs: database.latencyMs
          },
          name: "database",
          required: true,
          status: database.status
        });
      } catch (error) {
        checks.push({
          name: "database",
          required: true,
          status: "fail"
        });
        console.error(
          JSON.stringify({
            error: "worker_database_readiness_failed",
            errorType: safeErrorType(error),
            requestId,
            service: serviceName
          })
        );

        return c.json(
          {
            checks,
            error: "worker_database_readiness_unavailable",
            ok: false,
            requestId,
            service: serviceName
          },
          503
        );
      }
    }

    return c.json({
      checks,
      environment: config.isProduction ? "production" : "development",
      generatedAt: new Date().toISOString(),
      hyperdriveConfigured: hasHyperdrive,
      ok: checks.every((check) => check.status === "pass" || !check.required),
      releaseChannel: config.releaseChannel,
      service: serviceName,
      tenantDataQueryCache: "disabled"
    });
  };

  app.get("/ready", handleWorkerReadiness);

  for (const path of ["/readyz", "/api/readyz"]) {
    app.get(path, handleWorkerReadiness);
  }

  app.get("/metrics", async (c) => {
    const unauthorizedResponse = await unauthorizedMetricsResponse(c);

    if (unauthorizedResponse) {
      return unauthorizedResponse;
    }

    const config = c.get("config");
    const requestId = c.get("requestId");
    const hasHyperdrive = hyperdriveConfigured(c.env);
    let database: Record<string, unknown> = {
      configured: hasHyperdrive,
      required: config.requireHyperdrive,
      status: hasHyperdrive || !config.requireHyperdrive ? "pass" : "fail"
    };

    if (hasHyperdrive) {
      try {
        database = {
          ...database,
          ...(await readWorkerDatabaseReadinessFromPostgres({
            connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
            createPostgresClient: dependencies.createPostgresClient
          }))
        };
      } catch (error) {
        database = {
          configured: true,
          required: true,
          status: "fail"
        };
        console.error(
          JSON.stringify({
            error: "worker_metrics_database_readiness_failed",
            errorType: safeErrorType(error),
            requestId,
            service: serviceName
          })
        );
      }
    }

    return c.json({
      database,
      edge: "cloudflare-workers",
      generatedAt: new Date().toISOString(),
      ok: true,
      releaseChannel: config.releaseChannel,
      requestId,
      service: serviceName,
      tenantDataQueryCache: config.tenantDataHyperdriveCacheDisabled ? "disabled" : "enabled"
    });
  });

  app.get("/api/enterprise/snapshot", async (c) => {
    const config = c.get("config");

    if (!config.snapshotReadModelEnabled) {
      return c.json(
        {
          error: "worker_snapshot_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const snapshotAuthority = await readEnterpriseSnapshotCoreAuthorityFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        dependencies: {
          assertPermission: assertWorkerPermission,
          assertTokenMatchesSessionAuthority,
          createAuthorizationError(
            status: 400 | 401 | 403 | 404 | 409 | 503,
            code: string
          ) {
            return new WorkerAuthorizationError(status, code);
          },
          createPostgresClient: dependencies.createPostgresClient,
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
        request: c.req.raw,
        tenantExternalKey
      });
      const snapshot = enterpriseSnapshotFromCoreAuthority(snapshotAuthority);

      return c.json({
        snapshot,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "worker_snapshot_read_model_failed",
          errorType: safeErrorType(error),
          requestId: c.get("requestId"),
          service: serviceName
        })
      );

      return c.json(
        {
          error: "worker_snapshot_read_model_unavailable",
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/analytics", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.analyticsReadModelEnabled) {
      return c.json(
        {
          error: "worker_analytics_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const analytics = await readAnalyticsFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        analytics,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "analytics_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "analytics_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/risk-register", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.riskRegisterReadModelEnabled) {
      return c.json(
        {
          error: "worker_risk_register_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const register = await readRiskRegisterFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        generatedAt: dependencies.now?.() ?? new Date(),
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        register,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "risk_register_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "risk_register_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/implementation-readiness", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.implementationReadinessReadModelEnabled) {
      return c.json(
        {
          error: "worker_implementation_readiness_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const readiness = await readImplementationReadinessFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        readiness,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "implementation_readiness_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "implementation_readiness_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/implementation/launch-evidence", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.launchEvidenceReadModelEnabled) {
      return c.json(
        {
          error: "worker_launch_evidence_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const packet = await readLaunchEvidenceFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        generatedAt: dependencies.now?.() ?? new Date(),
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        packet,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "launch_evidence_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "launch_evidence_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/district-launch-console", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.districtLaunchConsoleReadModelEnabled) {
      return c.json(
        {
          error: "worker_district_launch_console_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const districtConsole = await readDistrictLaunchConsoleFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        generatedAt: dependencies.now?.() ?? new Date(),
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        console: districtConsole,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "district_launch_console_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "district_launch_console_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/progress-analytics", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.progressAnalyticsReadModelEnabled) {
      return c.json(
        {
          error: "worker_progress_analytics_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const progress = await readProgressAnalyticsFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        generatedAt: dependencies.now?.() ?? new Date(),
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        progress,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "progress_analytics_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "progress_analytics_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/curriculum/coverage", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.curriculumCoverageReadModelEnabled) {
      return c.json(
        {
          error: "worker_curriculum_coverage_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const coverage = await readCurriculumCoverageFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        generatedAt: dependencies.now?.() ?? new Date(),
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        coverage,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "curriculum_coverage_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "curriculum_coverage_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/resources/generated", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.generatedResourcesReadModelEnabled) {
      return c.json(
        {
          error: "worker_generated_resources_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const resources = await readGeneratedResourcesFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        limit: generatedResourceHistoryLimitFromRequest(c.req.raw),
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        resources,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "generated_resources_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "generated_resources_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/templates/:id/lineage", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.templateLineageReadModelEnabled) {
      return c.json(
        {
          error: "worker_template_lineage_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const lineage = await readTemplateLineageFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        generatedAt: (dependencies.now?.() ?? new Date()).toISOString(),
        request: c.req.raw,
        templateId: workerPathParam(c.req.param("id")),
        tenantExternalKey
      });

      return c.json({
        lineage,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "template_lineage_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "template_lineage_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/students/:studentId/assignments", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.studentAssignmentsReadModelEnabled) {
      return c.json(
        {
          error: "worker_student_assignments_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const assignments = await readStudentAssignmentsFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        now: dependencies.now?.() ?? new Date(),
        request: c.req.raw,
        requestId,
        studentId: workerPathParam(c.req.param("studentId")),
        tenantExternalKey
      });

      return c.json({
        assignments,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "student_assignments_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "student_assignments_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/reports/usage", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    let period: { periodEnd: string; periodStart: string };

    try {
      period = usageReportPeriodFromRequest(c.req.raw);
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      throw error;
    }

    if (!config.usageReportReadModelEnabled) {
      return c.json(
        {
          error: "worker_usage_report_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const report = await readUsageReportFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        periodEnd: period.periodEnd,
        periodStart: period.periodStart,
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        report,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "usage_report_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "usage_report_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/reports/renewal-evidence", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    let period: { periodEnd: string; periodStart: string };

    try {
      period = usageReportPeriodFromRequest(c.req.raw);
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      throw error;
    }

    if (!config.renewalEvidenceReadModelEnabled) {
      return c.json(
        {
          error: "worker_renewal_evidence_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const packet = await readRenewalEvidenceFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        generatedAt: dependencies.now?.() ?? new Date(),
        periodEnd: period.periodEnd,
        periodStart: period.periodStart,
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        packet,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "renewal_evidence_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "renewal_evidence_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/reports/trust-evidence", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.trustEvidenceReadModelEnabled) {
      return c.json(
        {
          error: "worker_trust_evidence_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const packet = await readTrustEvidenceFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        packet,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "trust_evidence_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "trust_evidence_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/security/idp-directory-readiness", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.idpDirectoryReadinessReadModelEnabled) {
      return c.json(
        {
          error: "worker_idp_directory_readiness_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const summary = await readIdpDirectoryReadinessFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        success: true,
        summary
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "idp_directory_readiness_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "idp_directory_readiness_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/security/sso-readiness", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.ssoReadinessReadModelEnabled) {
      return c.json(
        {
          error: "worker_sso_readiness_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const summary = await readSsoReadinessFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        success: true,
        summary
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "sso_readiness_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "sso_readiness_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/audit-log", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.auditLogReadModelEnabled) {
      return c.json(
        {
          error: "worker_audit_log_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const auditLog = await readAuditLogFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        auditLog,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "audit_log_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "audit_log_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/audit-log/integrity", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.auditLogIntegrityReadModelEnabled) {
      return c.json(
        {
          error: "worker_audit_log_integrity_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const integrity = await readAuditLogIntegrityFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        integrity,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "audit_log_integrity_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "audit_log_integrity_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.post("/api/enterprise/sessions/:id/revoke", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.sessionRevokeWriteModelEnabled) {
      return c.json(
        {
          error: "worker_session_revoke_write_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const session = await revokeEnterpriseSessionInPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        now: dependencies.now?.() ?? new Date(),
        request: c.req.raw,
        requestId,
        sessionId: workerPathParam(c.req.param("id")),
        tenantExternalKey
      });

      return c.json({
        session,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "session_revoke_write_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "session_revoke_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.post("/api/enterprise/sessions/:id/policy-exception-approvals", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.sessionPolicyExceptionApprovalWriteModelEnabled) {
      return c.json(
        {
          error: "worker_session_policy_exception_approval_write_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const sessionId = workerPathParam(c.req.param("id"));
      const requestBody = await sessionPolicyExceptionApprovalInputFromRequest(c.req.raw);
      const approval = await createSessionPolicyExceptionApprovalInPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        now: dependencies.now?.() ?? new Date(),
        request: c.req.raw,
        requestId,
        reviewerNote: requestBody.reviewerNote,
        sessionId,
        tenantExternalKey
      });

      return c.json(
        {
          result: {
            approval
          },
          success: true
        },
        201
      );
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "session_policy_exception_approval_write_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "session_policy_exception_approval_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.post("/api/enterprise/session-policy-exceptions/:id/status", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.sessionPolicyExceptionStatusWriteModelEnabled) {
      return c.json(
        {
          error: "worker_session_policy_exception_status_write_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const approvalId = workerPathParam(c.req.param("id"));
      const requestBody = await sessionPolicyExceptionStatusInputFromRequest(c.req.raw);
      const approval = await updateSessionPolicyExceptionStatusInPostgres({
        approvalId,
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        now: dependencies.now?.() ?? new Date(),
        request: c.req.raw,
        requestId,
        reviewerNote: requestBody.reviewerNote,
        status: requestBody.status,
        tenantExternalKey
      });

      return c.json({
        result: {
          approval
        },
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "session_policy_exception_status_write_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "session_policy_exception_status_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.patch("/api/enterprise/roster/import-issues/:id", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.rosterImportIssueStatusWriteModelEnabled) {
      return c.json(
        {
          error: "worker_roster_import_issue_status_write_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const issueId = workerPathParam(c.req.param("id"));
      const requestBody = await rosterImportIssueStatusInputFromRequest(c.req.raw);
      const issue = await updateRosterImportIssueStatusInPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        issueId,
        now: dependencies.now?.() ?? new Date(),
        request: c.req.raw,
        requestBody,
        requestId,
        tenantExternalKey
      });

      return c.json({
        result: {
          issue
        },
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "roster_import_issue_status_write_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "roster_import_issue_status_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.patch("/api/enterprise/admin-notifications/:id", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.adminNotificationStatusWriteModelEnabled) {
      return c.json(
        {
          error: "worker_admin_notification_status_write_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const notificationId = workerPathParam(c.req.param("id"));
      const requestBody = await adminNotificationStatusInputFromRequest(c.req.raw);
      const notification = await updateAdminNotificationStatusInPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        notificationId,
        now: dependencies.now?.() ?? new Date(),
        request: c.req.raw,
        requestId,
        status: requestBody.status,
        tenantExternalKey
      });

      return c.json({
        result: {
          notification
        },
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "admin_notification_status_write_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "admin_notification_status_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.post("/api/enterprise/approvals", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.approvalSubmissionWriteModelEnabled) {
      return c.json(
        {
          error: "worker_approval_submission_write_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const requestBody = await approvalSubmissionInputFromRequest(c.req.raw);
      const approval = await createApprovalSubmissionInPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        now: dependencies.now?.() ?? new Date(),
        request: c.req.raw,
        requestBody,
        requestId,
        tenantExternalKey
      });

      return c.json(
        {
          result: {
            approval
          },
          success: true
        },
        201
      );
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "approval_submission_write_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "approval_submission_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.post("/api/enterprise/approvals/:id/status", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.approvalStatusWriteModelEnabled) {
      return c.json(
        {
          error: "worker_approval_status_write_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const approvalId = workerPathParam(c.req.param("id"));
      const requestBody = await approvalStatusInputFromRequest(c.req.raw);
      const approval = await updateApprovalStatusInPostgres({
        approvalId,
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        now: dependencies.now?.() ?? new Date(),
        request: c.req.raw,
        requestId,
        status: requestBody.status,
        tenantExternalKey
      });

      return c.json({
        result: {
          approval
        },
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "approval_status_write_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "approval_status_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.put("/api/enterprise/ai/provider-credentials", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.aiProviderCredentialsWriteModelEnabled) {
      return c.json(
        {
          error: "worker_ai_provider_credentials_write_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const providerCredential = await upsertAiProviderCredentialInPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        providerCredential: await aiProviderCredentialWriteInputFromRequest(c.req.raw),
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        providerCredential,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "ai_provider_credentials_write_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "ai_provider_credentials_write_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/ai/provider-credentials", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.aiProviderCredentialsReadModelEnabled) {
      return c.json(
        {
          error: "worker_ai_provider_credentials_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const providerCredentials = await readAiProviderCredentialsFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        providerCredentials,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "ai_provider_credentials_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "ai_provider_credentials_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/ai/budget", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.aiBudgetReadModelEnabled) {
      return c.json(
        {
          error: "worker_ai_budget_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const budget = await readAiBudgetFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        budget,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "ai_budget_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "ai_budget_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.put("/api/enterprise/ai/model-configs", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.aiModelConfigsWriteModelEnabled) {
      return c.json(
        {
          error: "worker_ai_model_configs_write_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const modelConfig = await upsertAiModelConfigInPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        modelConfig: await aiModelConfigWriteInputFromRequest(c.req.raw),
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        modelConfig,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "ai_model_configs_write_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "ai_model_configs_write_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.post("/api/enterprise/ai/model-configs/:id/rollback", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.aiModelConfigsRollbackWriteModelEnabled) {
      return c.json(
        {
          error: "worker_ai_model_config_policy_rollback_write_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const result = await rollbackAiModelConfigPolicyInPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        modelConfigId: workerPathParam(c.req.param("id")),
        now: dependencies.now?.() ?? new Date(),
        request: c.req.raw,
        rollback: await aiModelConfigPolicyRollbackInputFromRequest(c.req.raw),
        tenantExternalKey
      });

      return c.json({
        result,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "ai_model_config_policy_rollback_write_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "ai_model_config_policy_rollback_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/ai/model-configs", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.aiModelConfigsReadModelEnabled) {
      return c.json(
        {
          error: "worker_ai_model_configs_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const query = new URL(c.req.raw.url).searchParams;
      const modelConfigs = await readAiModelConfigsFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        modality: aiModelConfigQueryModality(query.get("modality")),
        providerKey: aiModelConfigQueryProviderKey(query.get("providerKey")),
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        modelConfigs,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "ai_model_configs_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "ai_model_configs_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/ai/provider-observability", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.aiProviderObservabilityReadModelEnabled) {
      return c.json(
        {
          error: "worker_ai_provider_observability_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const query = new URL(c.req.raw.url).searchParams;
      const observability = await readAiProviderObservabilityFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        request: c.req.raw,
        tenantExternalKey,
        windowHours: aiProviderObservabilityWindowHours(query)
      });

      return c.json({
        observability,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "ai_provider_observability_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "ai_provider_observability_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/ai/evaluation-regressions", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.aiEvaluationRegressionsReadModelEnabled) {
      return c.json(
        {
          error: "worker_ai_evaluation_regressions_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const report = await readAiEvaluationRegressionReportFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        report,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "ai_evaluation_regressions_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "ai_evaluation_regressions_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/ai/policy-decisions", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.aiPolicyDecisionsReadModelEnabled) {
      return c.json(
        {
          error: "worker_ai_policy_decisions_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const query = new URL(c.req.raw.url).searchParams;
      const policyDecisions = await readAiPolicyDecisionsFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        limit: boundedIntegerQueryParam(query, "limit", 1, 100) ?? 50,
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        policyDecisions,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "ai_policy_decisions_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "ai_policy_decisions_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/ai-safety/evaluations", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.aiSafetyEvaluationsReadModelEnabled) {
      return c.json(
        {
          error: "worker_ai_safety_evaluations_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const summary = await readAiSafetyEvaluationSummaryFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        success: true,
        summary
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "ai_safety_evaluations_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "ai_safety_evaluations_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/lms-sync-queue", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.lmsSyncQueueReadModelEnabled) {
      return c.json(
        {
          error: "worker_lms_sync_queue_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const queue = await readLmsSyncQueueFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        queue,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "lms_sync_queue_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "lms_sync_queue_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/launch-work-orders", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.launchWorkOrderQueueReadModelEnabled) {
      return c.json(
        {
          error: "worker_launch_work_order_queue_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const queue = await readLaunchWorkOrderQueueFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        queue,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "launch_work_order_queue_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "launch_work_order_queue_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/incidents", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.incidentQueueReadModelEnabled) {
      return c.json(
        {
          error: "worker_incident_queue_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const queue = await readEnterpriseIncidentQueueFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        queue,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "incident_queue_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "incident_queue_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/review-tasks", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.reviewTaskQueueReadModelEnabled) {
      return c.json(
        {
          error: "worker_review_task_queue_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const queue = await readReviewTaskQueueFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        queue,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "review_task_queue_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "review_task_queue_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/ai/operations-evidence", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.aiOperationsEvidenceReadModelEnabled) {
      return c.json(
        {
          error: "worker_ai_operations_evidence_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const result = await readAiOperationsEvidenceFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        filters: aiOperationsEvidenceFiltersFromRequest(c.req.raw),
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        result,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "ai_operations_evidence_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "ai_operations_evidence_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.post("/api/enterprise/ai/jobs", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.aiJobSubmissionWriteModelEnabled) {
      return c.json(
        {
          error: "worker_ai_job_submission_write_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const jobInput = await submitAiJobInputFromRequest(c.req.raw);
      const result = await submitAiGenerationJobToPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        jobInput,
        request: c.req.raw,
        tenantExternalKey
      });

      if (result.replayed) {
        c.header("X-Digentra-Idempotency-Replayed", "true");
      }

      return c.json(result.responseBody, result.responseStatus as 200 | 202 | 400 | 409 | 500);
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "ai_job_submission_write_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "ai_job_submission_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/ai/jobs", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.aiJobsReadModelEnabled) {
      return c.json(
        {
          error: "worker_ai_jobs_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const jobs = await readAiGenerationJobsFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        limit: aiGenerationJobsLimitFromRequest(c.req.raw),
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        jobs,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "ai_jobs_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "ai_jobs_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/ai/jobs/:id", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.aiJobsReadModelEnabled) {
      return c.json(
        {
          error: "worker_ai_jobs_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const job = await readAiGenerationJobFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        jobId: workerPathParam(c.req.param("id")),
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        job,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "ai_job_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "ai_job_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.post("/api/enterprise/ai/webhooks/fal", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.aiFalWebhookWriteModelEnabled) {
      return c.json(
        {
          error: "worker_ai_fal_webhook_write_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const timestamp = requiredWorkerSignedWebhookHeader(
        c.req.raw,
        "X-Digentra-Ai-Timestamp",
        workerSignedWebhookTimestampPattern,
        "ai_provider_webhook_timestamp_required",
        "invalid_ai_provider_webhook_timestamp_header"
      );
      const signature = requiredWorkerSignedWebhookHeader(
        c.req.raw,
        "X-Digentra-Ai-Signature",
        workerSignedWebhookSignaturePattern,
        "ai_provider_webhook_signature_required",
        "invalid_ai_provider_webhook_signature_header"
      );
      const payload = await falWebhookPayloadFromRequest(c.req.raw);

      await verifyWorkerAiWebhookSignature({
        payload,
        secret: c.env.FAL_WEBHOOK_SECRET,
        signature,
        timestamp
      });

      const result = await processFalAiWebhookInPostgres({
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        headers: {
          "content-type": c.req.raw.headers.get("Content-Type") ?? undefined,
          "user-agent": c.req.raw.headers.get("User-Agent") ?? undefined,
          "x-digentra-ai-signature": signature ? "present" : "missing",
          "x-digentra-ai-timestamp": timestamp,
          "x-fal-event-id": c.req.raw.headers.get("X-Fal-Event-Id") ?? undefined,
          "x-fal-request-id": c.req.raw.headers.get("X-Fal-Request-Id") ?? undefined,
          "x-request-id": c.req.raw.headers.get("X-Request-Id") ?? undefined
        },
        payload,
        tenantExternalKey
      });

      return c.json(
        {
          result,
          success: true
        },
        202
      );
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "ai_fal_webhook_write_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "ai_fal_webhook_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/ai/media-assets", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.aiMediaAssetsReadModelEnabled) {
      return c.json(
        {
          error: "worker_ai_media_assets_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const mediaAssets = await readAiMediaAssetsFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        limit: aiMediaAssetsLimitFromRequest(c.req.raw),
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        mediaAssets,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "ai_media_assets_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "ai_media_assets_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/ai/media-assets/:id/access", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.aiMediaAssetAccessReadModelEnabled) {
      return c.json(
        {
          error: "worker_ai_media_asset_access_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const mediaAssetId = workerPathParam(c.req.param("id"));
      const expiresInSeconds = aiMediaAssetAccessExpiresFromRequest(c.req.raw);
      const mediaAsset = await readAiMediaAssetForAccessFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        mediaAssetId,
        request: c.req.raw,
        tenantExternalKey
      });
      const access = await createWorkerSignedMediaAssetAccess({
        asset: mediaAsset,
        env: c.env,
        expiresInSeconds,
        now: dependencies.now?.() ?? new Date()
      });

      return c.json({
        access,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "ai_media_asset_access_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "ai_media_asset_access_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  async function handleAiMediaAssetLifecycle(
    c: Context<{
      Bindings: ApiWorkerBindings;
      Variables: ApiWorkerVariables;
    }>,
    action: EnterpriseMediaAssetLifecycleAction
  ) {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.aiMediaAssetLifecycleWriteModelEnabled) {
      return c.json(
        {
          error: "worker_ai_media_asset_lifecycle_write_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const mediaAssetId = workerPathParam(c.req.param("id"));
      const lifecycle = await aiMediaAssetLifecycleInputFromRequest(c.req.raw);
      const mediaAsset = await mutateAiMediaAssetLifecycleInPostgres({
        action,
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        lifecycle,
        mediaAssetId,
        now: dependencies.now?.() ?? new Date(),
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        mediaAsset,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "ai_media_asset_lifecycle_write_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "ai_media_asset_lifecycle_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  }

  app.post("/api/enterprise/ai/media-assets/:id/quarantine", async (c) =>
    handleAiMediaAssetLifecycle(c, "quarantine")
  );

  app.delete("/api/enterprise/ai/media-assets/:id", async (c) =>
    handleAiMediaAssetLifecycle(c, "delete")
  );

  app.post("/api/enterprise/ai/outbox-events/:id/retry", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.aiOutboxRetryWriteModelEnabled) {
      return c.json(
        {
          error: "worker_ai_outbox_retry_write_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const outboxEvent = await retryAiOutboxEventInPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        eventId: workerPathParam(c.req.param("id")),
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        outboxEvent,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "ai_outbox_retry_write_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "ai_outbox_retry_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.post(aiOutboxClaimRoutePath, async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.aiOutboxClaimWriteModelEnabled) {
      return c.json(
        {
          error: "worker_ai_outbox_claim_write_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const aiOutboxClaimQueue = config.aiOutboxClaimQueueEnqueueEnabled
      ? c.env.AI_OUTBOX_DISPATCH_QUEUE
      : undefined;

    if (config.aiOutboxClaimQueueEnqueueEnabled && !aiOutboxClaimQueue) {
      return c.json(
        {
          error: "worker_ai_outbox_claim_queue_enqueue_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    let outboxEvents: EnterpriseOutboxEvent[];

    try {
      outboxEvents = await claimAiOutboxEventsInPostgres({
        audience: config.sessionTokenAudience,
        claim: await aiOutboxClaimInputFromRequest(c.req.raw),
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        request: c.req.raw,
        tenantExternalKey
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "ai_outbox_claim_write_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "ai_outbox_claim_unavailable",
          requestId,
          success: false
        },
        503
      );
    }

    let queuedDispatchMessages: number | undefined;

    if (aiOutboxClaimQueue) {
      try {
        queuedDispatchMessages = await enqueueAiOutboxDispatchQueueMessages({
          outboxEvents,
          queue: aiOutboxClaimQueue
        });
      } catch (error) {
        console.error(
          JSON.stringify({
            error: "ai_outbox_claim_queue_enqueue_failed",
            errorType: safeErrorType(error),
            requestId,
            service: serviceName
          })
        );

        return c.json(
          {
            error: "ai_outbox_dispatch_queue_unavailable",
            requestId,
            success: false
          },
          503
        );
      }
    }

    return c.json(
      {
        outboxEvents,
        ...(queuedDispatchMessages !== undefined ? { queuedDispatchMessages } : {}),
        success: true
      },
      202
    );
  });

  app.post("/api/enterprise/ai/outbox-events/dispatch", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.aiOutboxDispatchWriteModelEnabled) {
      return c.json(
        {
          error: "worker_ai_outbox_dispatch_write_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    if (!c.env.AI_OUTBOX_DISPATCH_QUEUE) {
      return c.json(
        {
          error: "worker_ai_outbox_dispatch_queue_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    let outboxEvents: EnterpriseOutboxEvent[];

    try {
      outboxEvents = await claimAiOutboxEventsInPostgres({
        audience: config.sessionTokenAudience,
        claim: await aiOutboxClaimInputFromRequest(c.req.raw),
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        request: c.req.raw,
        tenantExternalKey
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "ai_outbox_dispatch_write_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "ai_outbox_dispatch_unavailable",
          requestId,
          success: false
        },
        503
      );
    }

    try {
      const queuedDispatchMessages = await enqueueAiOutboxDispatchQueueMessages({
        outboxEvents,
        queue: c.env.AI_OUTBOX_DISPATCH_QUEUE
      });

      return c.json(
        {
          result: {
            attempts: [],
            claimed: outboxEvents.length,
            failed: 0,
            queued: queuedDispatchMessages,
            retrying: 0,
            sent: 0
          },
          success: true
        },
        202
      );
    } catch (error) {
      console.error(
        JSON.stringify({
          error: "ai_outbox_dispatch_queue_enqueue_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "ai_outbox_dispatch_queue_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.post(aiOutboxDispatchResultRoutePath, async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.aiOutboxDispatchResultWriteModelEnabled) {
      return c.json(
        {
          error: "worker_ai_outbox_dispatch_result_write_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const outboxEvent = await recordAiOutboxDispatchResultInPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        eventId: workerPathParam(c.req.param("id")),
        request: c.req.raw,
        result: await aiOutboxDispatchResultInputFromRequest(c.req.raw),
        tenantExternalKey
      });

      return c.json(
        {
          outboxEvent,
          success: true
        },
        202
      );
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "ai_outbox_dispatch_result_write_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "ai_outbox_dispatch_result_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/ai/outbox-events", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.aiOutboxEventsReadModelEnabled) {
      return c.json(
        {
          error: "worker_ai_outbox_events_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const outboxEvents = await readAiOutboxEventsFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        filters: aiOutboxEventsFiltersFromRequest(c.req.raw),
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        outboxEvents,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "ai_outbox_events_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "ai_outbox_events_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/service-health", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.serviceHealthReadModelEnabled) {
      return c.json(
        {
          error: "worker_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const summary = await readServiceHealthSummaryFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        success: true,
        summary
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "service_health_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "service_health_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/continuity", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.continuityReadModelEnabled) {
      return c.json(
        {
          error: "worker_continuity_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const summary = await readContinuitySummaryFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        success: true,
        summary
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "continuity_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "continuity_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/support-sla", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.supportSlaReadModelEnabled) {
      return c.json(
        {
          error: "worker_support_sla_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const summary = await readSupportSlaSummaryFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        success: true,
        summary
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "support_sla_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "support_sla_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/accessibility", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.accessibilityReadModelEnabled) {
      return c.json(
        {
          error: "worker_accessibility_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const summary = await readAccessibilitySummaryFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        success: true,
        summary
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "accessibility_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "accessibility_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/legal-privacy", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.legalPrivacyReadModelEnabled) {
      return c.json(
        {
          error: "worker_legal_privacy_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const summary = await readLegalPrivacySummaryFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        success: true,
        summary
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "legal_privacy_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "legal_privacy_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/procurement-readiness", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.procurementReadinessReadModelEnabled) {
      return c.json(
        {
          error: "worker_procurement_readiness_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const packet = await readProcurementReadinessFromPostgres({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        packet,
        success: true
      });
    } catch (error) {
      if (error instanceof WorkerAuthorizationError) {
        return c.json(
          {
            error: error.code,
            success: false
          },
          error.status
        );
      }

      console.error(
        JSON.stringify({
          error: "procurement_readiness_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "procurement_readiness_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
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
