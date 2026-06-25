import { Hono } from "hono";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";
import { Client } from "pg";
import type { QueryResultRow } from "pg";

type HyperdriveBinding = {
  connectionString: string;
};

type ApiWorkerBindings = {
  ALLOWED_ORIGINS?: string;
  API_WORKER_ALLOWED_HOSTS?: string;
  API_WORKER_DEPLOYMENT_ID?: string;
  API_WORKER_FRAME_ANCESTORS?: string;
  API_WORKER_HSTS_MAX_AGE?: string;
  API_WORKER_RELEASE_CHANNEL?: string;
  API_WORKER_SECURITY_POLICY_ID?: string;
  APP_ENV?: string;
  DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA?: string;
  ENABLE_WORKER_ACCESSIBILITY_READ_MODEL?: string;
  ENABLE_WORKER_ANALYTICS_READ_MODEL?: string;
  ENABLE_WORKER_AI_BUDGET_READ_MODEL?: string;
  ENABLE_WORKER_AI_MODEL_CONFIGS_READ_MODEL?: string;
  ENABLE_WORKER_AI_OPERATIONS_EVIDENCE_READ_MODEL?: string;
  ENABLE_WORKER_AI_PROVIDER_OBSERVABILITY_READ_MODEL?: string;
  ENABLE_WORKER_AI_SAFETY_EVALUATIONS_READ_MODEL?: string;
  ENABLE_WORKER_CONTINUITY_READ_MODEL?: string;
  ENABLE_WORKER_INCIDENT_QUEUE_READ_MODEL?: string;
  ENABLE_WORKER_LAUNCH_WORK_ORDER_QUEUE_READ_MODEL?: string;
  ENABLE_WORKER_LEGAL_PRIVACY_READ_MODEL?: string;
  ENABLE_WORKER_LMS_SYNC_QUEUE_READ_MODEL?: string;
  ENABLE_WORKER_REVIEW_TASK_QUEUE_READ_MODEL?: string;
  ENABLE_WORKER_SERVICE_HEALTH_READ_MODEL?: string;
  ENABLE_WORKER_SUPPORT_SLA_READ_MODEL?: string;
  ENTERPRISE_SESSION_TOKEN_AUDIENCE?: string;
  HYPERDRIVE?: HyperdriveBinding;
  REQUIRE_HYPERDRIVE?: string;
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
  accessibilityReadModelEnabled: boolean;
  analyticsReadModelEnabled: boolean;
  aiBudgetReadModelEnabled: boolean;
  aiModelConfigsReadModelEnabled: boolean;
  aiOperationsEvidenceReadModelEnabled: boolean;
  aiProviderObservabilityReadModelEnabled: boolean;
  aiSafetyEvaluationsReadModelEnabled: boolean;
  continuityReadModelEnabled: boolean;
  incidentQueueReadModelEnabled: boolean;
  launchWorkOrderQueueReadModelEnabled: boolean;
  legalPrivacyReadModelEnabled: boolean;
  lmsSyncQueueReadModelEnabled: boolean;
  reviewTaskQueueReadModelEnabled: boolean;
  requireHyperdrive: boolean;
  securityPolicyId: string;
  serviceHealthReadModelEnabled: boolean;
  sessionTokenAudience: string;
  supportSlaReadModelEnabled: boolean;
  tenantDataHyperdriveCacheDisabled: boolean;
};

type WorkerContext = {
  waitUntil(promise: Promise<unknown>): void;
};

type ApiWorkerDependencies = {
  createPostgresClient(connectionString: string): PostgresClientLike;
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
type EnterpriseAiJobModality =
  | "text"
  | "image"
  | "video"
  | "audio"
  | "model3d"
  | "multimodal"
  | "embedding";
type EnterpriseAiModelConfigStatus = "sandbox" | "approved" | "disabled";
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
  user_status: string | null;
};

type WorkerSessionAuthority = {
  expiresAt: string;
  externalKey: string;
  organizationUnitId?: string;
  organizationUnitName?: string;
  roles: string[];
  userExternalKey: string;
};

const serviceName = "digentra-classroom-api";
const securityPolicyFallback = "digentra-cloudflare-enterprise-security-2026-06-19";
const defaultSessionTokenAudience = "digentra-classroom-api";
const operationalRecordPayloadIntegrityVersion = "canonical-json-sha256-v1";
const enterpriseSessionTokenCookieName = "__Host-digentra-enterprise-session-token";
const enterpriseSessionTokenAudiencePattern = /^[A-Za-z0-9][A-Za-z0-9_.:-]{2,120}$/;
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
const analyticsReadModelSql = `
SELECT external_key, record_type, payload, payload_sha256, payload_integrity_version, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND record_type = 'analytics_snapshot'
  AND deleted_at IS NULL
ORDER BY updated_at DESC, external_key ASC
LIMIT 1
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
const workerSessionAuthoritySql = `
SELECT sessions.external_key, sessions.status, sessions.expires_at, sessions.revoked_at,
  sessions.token_hash, users.external_key AS user_external_key, users.status AS user_status,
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
    public readonly status: 400 | 401 | 403 | 503,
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
    accessibilityReadModelEnabled: boolEnabled(env.ENABLE_WORKER_ACCESSIBILITY_READ_MODEL, false),
    analyticsReadModelEnabled: boolEnabled(env.ENABLE_WORKER_ANALYTICS_READ_MODEL, false),
    aiBudgetReadModelEnabled: boolEnabled(env.ENABLE_WORKER_AI_BUDGET_READ_MODEL, false),
    aiModelConfigsReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_AI_MODEL_CONFIGS_READ_MODEL,
      false
    ),
    aiOperationsEvidenceReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_AI_OPERATIONS_EVIDENCE_READ_MODEL,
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
    )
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

  if (
    authority.status !== "active" ||
    authority.user_status !== "active" ||
    authority.revoked_at !== null ||
    !authority.token_hash ||
    !externalKey ||
    !userExternalKey ||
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
    userExternalKey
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

const defaultProviderObservabilityPolicy: ProviderObservabilityPolicy = {
  costAnomalyMultiplier: 2,
  failureRateThreshold: 0.1,
  latencySlaMs: 60_000,
  minimumSampleSize: 5
};

function aiJobPayloadError(): Error {
  return new Error("invalid_ai_provider_observability_payload");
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
  const costCents = aiJobOptionalPositiveNumber(row.cost_cents);
  const errorMessage = nonEmptyString(row.error_message);
  const externalGatewayRequestId = nonEmptyString(row.external_gateway_request_id);
  const externalRequestId = nonEmptyString(row.external_request_id);
  const latencyMs = aiJobOptionalNonNegativeInteger(row.latency_ms);
  const promptHash = nonEmptyString(row.prompt_hash);
  const requestedByUserId = nonEmptyString(row.requested_by_external_key);

  if (!id || tenantId !== tenantExternalKey || !modelId || !createdAt || !updatedAt) {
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
    status: aiJobStatus(row.status),
    tenantId,
    updatedAt
  };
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
      allowMethods: ["GET", "HEAD", "OPTIONS"],
      credentials: true,
      exposeHeaders: [
        "X-Digentra-Edge",
        "X-Digentra-Edge-Deployment",
        "X-Digentra-Edge-Release-Channel",
        "X-Digentra-Edge-Security-Policy",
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

const app = createApiWorkerApp();

export { createApiWorkerApp };
export type { ApiWorkerBindings, PostgresClientLike };
export default app;
