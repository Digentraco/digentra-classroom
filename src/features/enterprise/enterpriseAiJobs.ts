export type EnterpriseAiProviderKey = "openai" | "fal" | "google";

export type EnterpriseAiJobStatus =
  | "queued"
  | "running"
  | "succeeded"
  | "failed"
  | "cancelled";

export type EnterpriseAiJobModality =
  | "text"
  | "image"
  | "video"
  | "audio"
  | "model3d"
  | "multimodal"
  | "embedding";

export type EnterpriseAiModelConfigStatus = "sandbox" | "approved" | "disabled";
export type EnterpriseAiProviderCredentialStatus = "active" | "disabled" | "rotating";
export type EnterpriseAiProviderCredentialType = "env" | "encrypted_secret" | "external_vault";

export interface EnterpriseAiModelConfig {
  id: string;
  tenantId?: string;
  providerKey: EnterpriseAiProviderKey;
  modelId: string;
  displayName: string;
  modality: EnterpriseAiJobModality;
  status: EnterpriseAiModelConfigStatus;
  capabilities: Record<string, unknown>;
  safetyPolicy: Record<string, unknown>;
  costPolicy: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface EnterpriseAiProviderCredentialResponse {
  id: string;
  tenantId: string;
  providerKey: EnterpriseAiProviderKey;
  externalKey?: string;
  displayName: string;
  status: EnterpriseAiProviderCredentialStatus;
  credentialType: EnterpriseAiProviderCredentialType;
  secretRef: string;
  allowedModalities: EnterpriseAiJobModality[];
  metadata: Record<string, unknown>;
  rotatedFromCredentialId?: string;
  rotationReason?: string;
  rotationDueAt?: string;
  rotatedAt?: string;
  lastUsedAt?: string;
  disabledAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface EnterpriseAiProviderCredential extends EnterpriseAiProviderCredentialResponse {
  secretHash?: string;
}

export interface EnterpriseAiBudgetSummary {
  budgetAvailableCents?: number;
  budgetLimitCents?: number;
  budgetReservedCents: number;
  budgetUsedCents: number;
  periodEnd: string;
  periodStart: string;
}

export type EnterpriseAiProviderSlaStatus = "on_track" | "degraded" | "breached" | "insufficient_data";

export interface EnterpriseAiProviderSlaMetric {
  averageCostCents: number;
  averageLatencyMs: number;
  completedJobs: number;
  failedJobs: number;
  failureRate: number;
  failureRateThreshold: number;
  jobCount: number;
  latencySlaMs: number;
  minimumSampleSize: number;
  modelId: string;
  modality: EnterpriseAiJobModality;
  p95LatencyMs: number;
  providerKey: EnterpriseAiProviderKey;
  status: EnterpriseAiProviderSlaStatus;
  succeededJobs: number;
  totalCostCents: number;
  windowHours: number;
}

export interface EnterpriseAiCostAnomaly {
  actualCostCents: number;
  detectedAt: string;
  expectedCostCents: number;
  jobId: string;
  modelId: string;
  modality: EnterpriseAiJobModality;
  providerKey: EnterpriseAiProviderKey;
  ratio: number;
  recommendedAction: string;
  severity: "warning" | "critical";
}

export interface EnterpriseAiProviderObservabilityReport {
  costAnomalies: EnterpriseAiCostAnomaly[];
  generatedAt: string;
  periodEnd: string;
  periodStart: string;
  recommendations: string[];
  slaMetrics: EnterpriseAiProviderSlaMetric[];
  windowHours: number;
}

export type EnterpriseAiEvaluationRegressionStatus = "passed" | "warning" | "failed";

export interface EnterpriseAiEvaluationRegressionCase {
  actualValue: number | string;
  category:
    | "coverage"
    | "metadata"
    | "policy"
    | "provider"
    | "review"
    | "risk";
  evidence: string;
  expectedValue: number | string;
  id: string;
  recommendedAction?: string;
  status: EnterpriseAiEvaluationRegressionStatus;
  title: string;
}

export interface EnterpriseAiEvaluationRegressionReport {
  cases: EnterpriseAiEvaluationRegressionCase[];
  failed: number;
  generatedAt: string;
  passed: number;
  recommendations: string[];
  status: EnterpriseAiEvaluationRegressionStatus;
  tenantId: string;
  total: number;
  warnings: number;
}

export interface EnterpriseAiProviderFailoverAttempt {
  completedAt: string;
  errorMessage?: string;
  providerKey: EnterpriseAiProviderKey;
  startedAt: string;
  status: "failed" | "succeeded";
}

export interface EnterpriseAiProviderFailoverReport {
  attempts: EnterpriseAiProviderFailoverAttempt[];
  enabled: boolean;
  explicitProviderRequested: boolean;
  failoverUsed: boolean;
  maxAttempts: number;
  selectedProviderKey?: EnterpriseAiProviderKey;
}

export type EnterpriseAiOperationsEvidenceCategory =
  | "ai_evaluation_regression"
  | "ai_provider_failover"
  | "ai_provider_observability";

export type EnterpriseAiOperationsEvidenceStatus = "failed" | "passed";
export type EnterpriseAiOperationsEvidenceSeverity = "critical" | "info";
export type EnterpriseAiOperationsEvidenceExportProfile = "incident_review" | "procurement";

export interface EnterpriseAiOperationsEvidenceRecord {
  category: EnterpriseAiOperationsEvidenceCategory;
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
  severity: EnterpriseAiOperationsEvidenceSeverity;
  sourceAction: "ai_operations_evidence_archive";
  sourceEntityId: string;
  sourceEntityType: "enterprise_readiness_report";
  sourceReport: {
    path: string;
    sha256: string;
  };
  status: EnterpriseAiOperationsEvidenceStatus;
  tenantId: string;
  title: string;
}

export interface EnterpriseAiOperationsEvidenceFilter {
  category?: EnterpriseAiOperationsEvidenceCategory;
  exportProfile?: EnterpriseAiOperationsEvidenceExportProfile;
  limit?: number;
  releaseGate?: string;
  status?: EnterpriseAiOperationsEvidenceStatus;
}

export interface EnterpriseAiOperationsEvidenceExportBundle {
  checklist: string[];
  filters: EnterpriseAiOperationsEvidenceFilter;
  generatedAt: string;
  includedRecordIds: string[];
  profile: EnterpriseAiOperationsEvidenceExportProfile;
  summary: {
    byCategory: Record<EnterpriseAiOperationsEvidenceCategory, number>;
    critical: number;
    failed: number;
    passed: number;
    total: number;
  };
}

export interface EnterpriseAiOperationsEvidenceResult {
  evidence: EnterpriseAiOperationsEvidenceRecord[];
  exportBundle?: EnterpriseAiOperationsEvidenceExportBundle;
}

export type EnterpriseMediaAssetStorageProvider = "r2" | "s3" | "local";
export type EnterpriseMediaAssetStatus = "available" | "quarantined" | "deleted";

export interface EnterpriseMediaAsset {
  id: string;
  tenantId: string;
  createdByUserId?: string;
  generationJobId?: string;
  storageProvider: EnterpriseMediaAssetStorageProvider;
  storageKey: string;
  contentType: string;
  byteSize?: number;
  checksum?: string;
  status: EnterpriseMediaAssetStatus;
  metadata: Record<string, unknown>;
  createdAt: string;
  deletedAt?: string;
}

export interface EnterpriseMediaAssetAccess {
  expiresAt: string;
  method: "GET";
  storageKey: string;
  storageProvider: EnterpriseMediaAssetStorageProvider;
  url: string;
}

export interface EnterpriseMediaAssetLifecycleInput {
  reason?: string;
}

export type EnterpriseWebhookEventStatus = "received" | "processed" | "failed" | "ignored";

export interface EnterpriseWebhookEvent {
  id: string;
  tenantId?: string;
  providerKey: EnterpriseAiProviderKey;
  eventType: string;
  externalEventId?: string;
  status: EnterpriseWebhookEventStatus;
  headers: Record<string, unknown>;
  payload: Record<string, unknown>;
  errorMessage?: string;
  receivedAt: string;
  processedAt?: string;
}

export type EnterpriseOutboxEventStatus = "pending" | "processing" | "sent" | "failed";

export interface EnterpriseOutboxEvent {
  id: string;
  tenantId?: string;
  aggregateType: string;
  aggregateId?: string;
  eventType: string;
  payload: Record<string, unknown>;
  status: EnterpriseOutboxEventStatus;
  attempts: number;
  availableAt: string;
  createdAt: string;
  lastAttemptedAt?: string;
  lastError?: string;
  processedAt?: string;
}

export interface UpsertEnterpriseAiModelConfigInput {
  providerKey: EnterpriseAiProviderKey;
  modelId: string;
  displayName: string;
  modality: EnterpriseAiJobModality;
  status?: EnterpriseAiModelConfigStatus;
  capabilities?: Record<string, unknown>;
  safetyPolicy?: Record<string, unknown>;
  costPolicy?: Record<string, unknown>;
}

export interface RollbackEnterpriseAiModelPolicyInput {
  capabilities?: Record<string, unknown>;
  costPolicy?: Record<string, unknown>;
  rollbackReason: string;
  rollbackTicket?: string;
  safetyPolicy?: Record<string, unknown>;
  status?: EnterpriseAiModelConfigStatus;
}

export interface EnterpriseAiModelPolicyRollbackResult {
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
}

export interface UpsertEnterpriseAiProviderCredentialInput {
  providerKey: EnterpriseAiProviderKey;
  externalKey?: string;
  displayName: string;
  status?: EnterpriseAiProviderCredentialStatus;
  credentialType?: EnterpriseAiProviderCredentialType;
  secretRef: string;
  secretHash?: string;
  allowedModalities?: EnterpriseAiJobModality[];
  metadata?: Record<string, unknown>;
  rotateFromCredentialId?: string;
  rotationReason?: string;
  rotationDueAt?: string;
}

export interface SubmitEnterpriseAiJobInput {
  providerKey?: EnterpriseAiProviderKey;
  modelId: string;
  modality: EnterpriseAiJobModality;
  input: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  priority?: "low" | "normal";
  startTimeoutSeconds?: number;
  webhookUrl?: string;
}

export interface EnterpriseAiJob {
  id: string;
  tenantId: string;
  requestedByUserId?: string;
  providerKey: EnterpriseAiProviderKey;
  modelId: string;
  modality: EnterpriseAiJobModality;
  status: EnterpriseAiJobStatus;
  externalRequestId?: string;
  externalGatewayRequestId?: string;
  promptHash?: string;
  input: Record<string, unknown>;
  output?: unknown;
  errorMessage?: string;
  costCents?: number;
  latencyMs?: number;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

export interface SubmitEnterpriseAiJobResult {
  job: EnterpriseAiJob;
  submitted: boolean;
}

export type EnterpriseAiOutboxDispatchOutcome = "sent" | "retrying" | "failed";

export interface EnterpriseAiOutboxDispatchAttempt {
  errorMessage?: string;
  event: EnterpriseOutboxEvent;
  outcome: EnterpriseAiOutboxDispatchOutcome;
}

export interface DispatchEnterpriseAiOutboxInput {
  limit?: number;
  maxAttempts?: number;
  retryBaseDelaySeconds?: number;
  retryMaxDelaySeconds?: number;
  staleProcessingSeconds?: number;
}

export interface DispatchEnterpriseAiOutboxResult {
  attempts: EnterpriseAiOutboxDispatchAttempt[];
  claimed: number;
  failed: number;
  queued?: number;
  retrying: number;
  sent: number;
}

export interface ProcessEnterpriseAiWebhookResult {
  job?: EnterpriseAiJob;
  mediaAssets: EnterpriseMediaAsset[];
  outboxEvents: EnterpriseOutboxEvent[];
  webhookEvent: EnterpriseWebhookEvent;
}
