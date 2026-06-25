import { Hono } from "hono";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";
import type { Context } from "hono";
import { Client } from "pg";
import type { QueryResultRow } from "pg";

type HyperdriveBinding = {
  connectionString: string;
};

type QueueBindingLike<T> = {
  send(message: T, options?: { delaySeconds?: number }): Promise<void>;
};

type AiOutboxDispatchQueueMessage = {
  attempt?: number;
  claimedAt?: string;
  eventId: string;
  eventType: string;
  tenantId: string;
};

type QueueMessageLike<T> = {
  attempts?: number;
  body: T;
  ack(): void;
  retry(options?: { delaySeconds?: number }): void;
};

type QueueBatchLike<T> = {
  messages: Iterable<QueueMessageLike<T>>;
  queue: string;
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
  ENABLE_WORKER_AI_BUDGET_READ_MODEL?: string;
  ENABLE_WORKER_AI_EVALUATION_REGRESSIONS_READ_MODEL?: string;
  ENABLE_WORKER_AI_JOB_SUBMISSION_WRITE_MODEL?: string;
  ENABLE_WORKER_AI_JOBS_READ_MODEL?: string;
  ENABLE_WORKER_AI_MEDIA_ASSET_ACCESS_READ_MODEL?: string;
  ENABLE_WORKER_AI_MEDIA_ASSET_LIFECYCLE_WRITE_MODEL?: string;
  ENABLE_WORKER_AI_MEDIA_ASSETS_READ_MODEL?: string;
  ENABLE_WORKER_AI_MODEL_CONFIGS_READ_MODEL?: string;
  ENABLE_WORKER_AI_OPERATIONS_EVIDENCE_READ_MODEL?: string;
  ENABLE_WORKER_AI_OUTBOX_CLAIM_WRITE_MODEL?: string;
  ENABLE_WORKER_AI_OUTBOX_DISPATCH_QUEUE_CONSUMER?: string;
  ENABLE_WORKER_AI_OUTBOX_DISPATCH_RESULT_WRITE_MODEL?: string;
  ENABLE_WORKER_AI_OUTBOX_EVENTS_READ_MODEL?: string;
  ENABLE_WORKER_AI_POLICY_DECISIONS_READ_MODEL?: string;
  ENABLE_WORKER_AI_PROVIDER_DISPATCH_EXECUTION?: string;
  ENABLE_WORKER_AI_PROVIDER_CREDENTIALS_READ_MODEL?: string;
  ENABLE_WORKER_AI_PROVIDER_OBSERVABILITY_READ_MODEL?: string;
  ENABLE_WORKER_AI_SAFETY_EVALUATIONS_READ_MODEL?: string;
  ENABLE_WORKER_CONTINUITY_READ_MODEL?: string;
  ENABLE_WORKER_GENERATED_RESOURCES_READ_MODEL?: string;
  ENABLE_WORKER_INCIDENT_QUEUE_READ_MODEL?: string;
  ENABLE_WORKER_LAUNCH_WORK_ORDER_QUEUE_READ_MODEL?: string;
  ENABLE_WORKER_LEGAL_PRIVACY_READ_MODEL?: string;
  ENABLE_WORKER_LMS_SYNC_QUEUE_READ_MODEL?: string;
  ENABLE_WORKER_PROCUREMENT_READINESS_READ_MODEL?: string;
  ENABLE_WORKER_REVIEW_TASK_QUEUE_READ_MODEL?: string;
  ENABLE_WORKER_SERVICE_HEALTH_READ_MODEL?: string;
  ENABLE_WORKER_SUPPORT_SLA_READ_MODEL?: string;
  ENABLE_WORKER_USAGE_REPORT_READ_MODEL?: string;
  ENTERPRISE_SESSION_TOKEN_AUDIENCE?: string;
  ENTERPRISE_MEDIA_LOCAL_BASE_URL?: string;
  ENTERPRISE_MEDIA_STORAGE_ACCESS_KEY_ID?: string;
  ENTERPRISE_MEDIA_STORAGE_ACCOUNT_ID?: string;
  ENTERPRISE_MEDIA_STORAGE_BUCKET?: string;
  ENTERPRISE_MEDIA_STORAGE_ENDPOINT?: string;
  ENTERPRISE_MEDIA_STORAGE_REGION?: string;
  ENTERPRISE_MEDIA_STORAGE_SECRET_ACCESS_KEY?: string;
  HYPERDRIVE?: HyperdriveBinding;
  REQUIRE_HYPERDRIVE?: string;
  WORKER_AI_OUTBOX_DISPATCH_QUEUE_RETRY_DELAY_SECONDS?: string;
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
  releaseChannel: string;
  auditLogReadModelEnabled: boolean;
  auditLogIntegrityReadModelEnabled: boolean;
  accessibilityReadModelEnabled: boolean;
  analyticsReadModelEnabled: boolean;
  aiBudgetReadModelEnabled: boolean;
  aiEvaluationRegressionsReadModelEnabled: boolean;
  aiJobSubmissionWriteModelEnabled: boolean;
  aiJobsReadModelEnabled: boolean;
  aiMediaAssetAccessReadModelEnabled: boolean;
  aiMediaAssetLifecycleWriteModelEnabled: boolean;
  aiMediaAssetsReadModelEnabled: boolean;
  aiModelConfigsReadModelEnabled: boolean;
  aiOperationsEvidenceReadModelEnabled: boolean;
  aiOutboxClaimWriteModelEnabled: boolean;
  aiOutboxDispatchQueueConsumerEnabled: boolean;
  aiOutboxDispatchQueueRetryDelaySeconds: number;
  aiOutboxDispatchResultWriteModelEnabled: boolean;
  aiOutboxEventsReadModelEnabled: boolean;
  aiPolicyDecisionsReadModelEnabled: boolean;
  aiProviderDispatchExecutionEnabled: boolean;
  aiProviderCredentialsReadModelEnabled: boolean;
  aiProviderObservabilityReadModelEnabled: boolean;
  aiSafetyEvaluationsReadModelEnabled: boolean;
  continuityReadModelEnabled: boolean;
  generatedResourcesReadModelEnabled: boolean;
  incidentQueueReadModelEnabled: boolean;
  launchWorkOrderQueueReadModelEnabled: boolean;
  legalPrivacyReadModelEnabled: boolean;
  lmsSyncQueueReadModelEnabled: boolean;
  procurementReadinessReadModelEnabled: boolean;
  reviewTaskQueueReadModelEnabled: boolean;
  requireHyperdrive: boolean;
  securityPolicyId: string;
  serviceHealthReadModelEnabled: boolean;
  sessionTokenAudience: string;
  supportSlaReadModelEnabled: boolean;
  tenantDataHyperdriveCacheDisabled: boolean;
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
type EnterpriseRole =
  | "owner"
  | "school_admin"
  | "curriculum_lead"
  | "teacher"
  | "student"
  | "reviewer";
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
type EnterpriseTenantSsoStatus = "not_configured" | "configured" | "connected";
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
  ssoProvider: string;
  ssoStatus: EnterpriseTenantSsoStatus;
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
  user_status: string | null;
};

type WorkerSessionAuthority = {
  expiresAt: string;
  externalKey: string;
  organizationUnitId?: string;
  organizationUnitName?: string;
  roles: string[];
  userExternalKey: string;
  userUuid: string;
};

const serviceName = "digentra-classroom-api";
const securityPolicyFallback = "digentra-cloudflare-enterprise-security-2026-06-19";
const defaultSessionTokenAudience = "digentra-classroom-api";
const operationalRecordPayloadIntegrityVersion = "canonical-json-sha256-v1";
const aiJobSubmissionOperationKey = "enterprise.ai.jobs.submit";
const aiJobSubmissionRoutePath = "/api/enterprise/ai/jobs";
const aiOutboxClaimRoutePath = "/api/enterprise/ai/outbox-events/claim";
const aiOutboxDispatchResultRoutePath = "/api/enterprise/ai/outbox-events/:id/dispatch-result";
const aiOutboxDispatchQueueName = "digentra-classroom-ai-outbox-dispatch";
const aiOutboxDispatchDeadLetterQueueName = "digentra-classroom-ai-outbox-dispatch-dlq";
const aiOutboxDispatchQueueProviderNotConfigured =
  "worker_ai_provider_dispatch_executor_not_configured";
const enterpriseSessionTokenCookieName = "__Host-digentra-enterprise-session-token";
const enterpriseSessionTokenAudiencePattern = /^[A-Za-z0-9][A-Za-z0-9_.:-]{2,120}$/;
const enterpriseSessionTokenIdPattern = /^[A-Za-z0-9_-]{32,128}$/;
const enterpriseSessionProofMaxLength = 1024;
const enterpriseSessionProofPattern = /^dst1\.[A-Za-z0-9_-]{16,768}\.[A-Za-z0-9_-]{32,128}$/;
const tenantExternalKeyPattern = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,159}$/;
const aiOutboxDispatchQueueEventTypePattern = /^ai\.[A-Za-z0-9_.:-]{1,120}$/;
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
const enterpriseRoles = new Set<EnterpriseRole>([
  "owner",
  "school_admin",
  "curriculum_lead",
  "teacher",
  "student",
  "reviewer"
]);
const approvalRequestTypes = new Set<ApprovalRequestType>([
  "resource",
  "template_version",
  "session_policy_exception"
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
const analyticsReadModelSql = `
SELECT external_key, record_type, payload, payload_sha256, payload_integrity_version, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND record_type = 'analytics_snapshot'
  AND deleted_at IS NULL
ORDER BY updated_at DESC, external_key ASC
LIMIT 1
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
const workerSessionAuthoritySql = `
SELECT sessions.external_key, sessions.status, sessions.expires_at, sessions.revoked_at,
  sessions.token_hash, users.id::text AS user_id,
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
    aiBudgetReadModelEnabled: boolEnabled(env.ENABLE_WORKER_AI_BUDGET_READ_MODEL, false),
    aiEvaluationRegressionsReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_AI_EVALUATION_REGRESSIONS_READ_MODEL,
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
    aiModelConfigsReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_AI_MODEL_CONFIGS_READ_MODEL,
      false
    ),
    aiOperationsEvidenceReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_AI_OPERATIONS_EVIDENCE_READ_MODEL,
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
    aiOutboxDispatchResultWriteModelEnabled: boolEnabled(
      env.ENABLE_WORKER_AI_OUTBOX_DISPATCH_RESULT_WRITE_MODEL,
      false
    ),
    aiOutboxEventsReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_AI_OUTBOX_EVENTS_READ_MODEL,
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
    launchWorkOrderQueueReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_LAUNCH_WORK_ORDER_QUEUE_READ_MODEL,
      false
    ),
    legalPrivacyReadModelEnabled: boolEnabled(env.ENABLE_WORKER_LEGAL_PRIVACY_READ_MODEL, false),
    lmsSyncQueueReadModelEnabled: boolEnabled(env.ENABLE_WORKER_LMS_SYNC_QUEUE_READ_MODEL, false),
    procurementReadinessReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_PROCUREMENT_READINESS_READ_MODEL,
      false
    ),
    reviewTaskQueueReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_REVIEW_TASK_QUEUE_READ_MODEL,
      false
    ),
    requireHyperdrive: boolEnabled(env.REQUIRE_HYPERDRIVE, isProduction),
    securityPolicyId: securityPolicyId || securityPolicyFallback,
    serviceHealthReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_SERVICE_HEALTH_READ_MODEL,
      false
    ),
    sessionTokenAudience: sessionTokenAudienceFor(env, isProduction),
    supportSlaReadModelEnabled: boolEnabled(env.ENABLE_WORKER_SUPPORT_SLA_READ_MODEL, false),
    tenantDataHyperdriveCacheDisabled: boolEnabled(
      env.DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA,
      true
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

function aiOutboxDispatchQueueValidationError(): WorkerAuthorizationError {
  return new WorkerAuthorizationError(400, "invalid_ai_outbox_dispatch_queue_message");
}

function aiOutboxDispatchQueueMessageFromBody(
  body: unknown
): AiOutboxDispatchQueueMessage {
  if (!isRecord(body)) {
    throw aiOutboxDispatchQueueValidationError();
  }

  assertNoOutboxSecretFields(body, aiOutboxDispatchQueueValidationError);

  const keys = Object.keys(body);

  if (
    keys.some((key) =>
      key !== "attempt" &&
      key !== "claimedAt" &&
      key !== "eventId" &&
      key !== "eventType" &&
      key !== "tenantId"
    )
  ) {
    throw aiOutboxDispatchQueueValidationError();
  }

  const tenantId = nonEmptyString(body.tenantId);
  const eventId = nonEmptyString(body.eventId);
  const eventType = nonEmptyString(body.eventType);

  if (
    !tenantId ||
    !tenantExternalKeyPattern.test(tenantId) ||
    !eventId ||
    !workerPathParamPattern.test(eventId) ||
    !eventType ||
    !aiOutboxDispatchQueueEventTypePattern.test(eventType)
  ) {
    throw aiOutboxDispatchQueueValidationError();
  }

  if (body.claimedAt !== undefined) {
    const claimedAt = isoTimestamp(body.claimedAt);
    const claimedAtMs = timestampMs(claimedAt);

    if (
      !claimedAt ||
      claimedAtMs === undefined ||
      claimedAtMs > Date.now() + 300_000
    ) {
      throw aiOutboxDispatchQueueValidationError();
    }
  }

  if (body.attempt !== undefined) {
    const attempt = typeof body.attempt === "number" && Number.isInteger(body.attempt)
      ? body.attempt
      : Number.NaN;

    if (!Number.isInteger(attempt) || attempt < 0 || attempt > 100) {
      throw aiOutboxDispatchQueueValidationError();
    }
  }

  return {
    ...(typeof body.attempt === "number" ? { attempt: body.attempt } : {}),
    ...(typeof body.claimedAt === "string" ? { claimedAt: body.claimedAt } : {}),
    eventId,
    eventType,
    tenantId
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
  const userUuid = nonEmptyString(authority.user_id);

  if (
    authority.status !== "active" ||
    authority.user_status !== "active" ||
    authority.revoked_at !== null ||
    !authority.token_hash ||
    !externalKey ||
    !userExternalKey ||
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
    ssoProvider: nonEmptyString(sso.provider) ?? "unconfigured",
    ssoStatus: tenantSsoStatus(sso.status)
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
      case "idp_directory_sync_run": {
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

function requiredNonNegativeNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : undefined;
}

function requiredNonNegativeIntegerMetric(value: unknown): number | undefined {
  const numberValue = requiredNonNegativeNumber(value);

  return numberValue === undefined ? undefined : Math.round(numberValue);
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

  const healthPaths = ["/healthz", "/api/healthz", "/api/enterprise/health"];

  for (const path of healthPaths) {
    app.get(path, (c) => {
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
    });
  }

  const readinessPaths = ["/readyz", "/api/readyz"];

  for (const path of readinessPaths) {
    app.get(path, (c) => {
      const config = c.get("config");
      const hasHyperdrive = hyperdriveConfigured(c.env);

      if (config.requireHyperdrive && !hasHyperdrive) {
        return c.json(
          {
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
            error: "tenant_data_hyperdrive_cache_must_be_disabled",
            ok: false,
            service: serviceName
          },
          503
        );
      }

      return c.json({
        hyperdriveConfigured: hasHyperdrive,
        ok: true,
        service: serviceName,
        tenantDataQueryCache: "disabled"
      });
    });
  }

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
      const outboxEvents = await claimAiOutboxEventsInPostgres({
        audience: config.sessionTokenAudience,
        claim: await aiOutboxClaimInputFromRequest(c.req.raw),
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json(
        {
          outboxEvents,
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
