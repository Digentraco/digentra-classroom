import { afterEach, describe, expect, it, vi } from "vitest";
import type { QueryResultRow } from "pg";
import { createHash } from "crypto";
import apiWorker, {
  createApiWorkerApp,
  createApiWorkerEntrypoint,
  type AiOutboxDispatchQueueMessage,
  type ApiWorkerBindings,
  type PostgresClientLike
} from "./api-worker";
import { legacyIdToUuid } from "../server/db/legacyIds";

const env = {
  ALLOWED_ORIGINS: "https://app.digentra.example,https://admin.digentra.example",
  API_WORKER_ALLOWED_HOSTS: "api.digentra.example",
  API_WORKER_DEPLOYMENT_ID: "api-worker-preview-sha",
  API_WORKER_FRAME_ANCESTORS: "'none'",
  API_WORKER_HSTS_MAX_AGE: "63072000",
  API_WORKER_RELEASE_CHANNEL: "production",
  API_WORKER_SECURITY_POLICY_ID: "digentra-cloudflare-enterprise-security-2026-06-19",
  APP_ENV: "production",
  DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "true",
  ENABLE_WORKER_AUDIT_LOG_READ_MODEL: "false",
  ENABLE_WORKER_AUDIT_LOG_INTEGRITY_READ_MODEL: "false",
  ENABLE_WORKER_ACCESSIBILITY_READ_MODEL: "false",
  ENABLE_WORKER_ANALYTICS_READ_MODEL: "false",
  ENABLE_WORKER_AI_BUDGET_READ_MODEL: "false",
  ENABLE_WORKER_AI_EVALUATION_REGRESSIONS_READ_MODEL: "false",
  ENABLE_WORKER_AI_JOB_SUBMISSION_WRITE_MODEL: "false",
  ENABLE_WORKER_AI_JOBS_READ_MODEL: "false",
  ENABLE_WORKER_AI_MEDIA_ASSET_ACCESS_READ_MODEL: "false",
  ENABLE_WORKER_AI_MEDIA_ASSET_LIFECYCLE_WRITE_MODEL: "false",
  ENABLE_WORKER_AI_MEDIA_ASSETS_READ_MODEL: "false",
  ENABLE_WORKER_AI_MODEL_CONFIGS_READ_MODEL: "false",
  ENABLE_WORKER_AI_OPERATIONS_EVIDENCE_READ_MODEL: "false",
  ENABLE_WORKER_AI_OUTBOX_CLAIM_QUEUE_ENQUEUE: "false",
  ENABLE_WORKER_AI_OUTBOX_CLAIM_WRITE_MODEL: "false",
  ENABLE_WORKER_AI_OUTBOX_DISPATCH_QUEUE_CONSUMER: "false",
  ENABLE_WORKER_AI_OUTBOX_DISPATCH_RESULT_WRITE_MODEL: "false",
  ENABLE_WORKER_AI_OUTBOX_EVENTS_READ_MODEL: "false",
  ENABLE_WORKER_AI_POLICY_DECISIONS_READ_MODEL: "false",
  ENABLE_WORKER_AI_PROVIDER_DISPATCH_EXECUTION: "false",
  ENABLE_WORKER_AI_PROVIDER_CREDENTIALS_READ_MODEL: "false",
  ENABLE_WORKER_AI_PROVIDER_OBSERVABILITY_READ_MODEL: "false",
  ENABLE_WORKER_AI_SAFETY_EVALUATIONS_READ_MODEL: "false",
  ENABLE_WORKER_CONTINUITY_READ_MODEL: "false",
  ENABLE_WORKER_GENERATED_RESOURCES_READ_MODEL: "false",
  ENABLE_WORKER_INCIDENT_QUEUE_READ_MODEL: "false",
  ENABLE_WORKER_LAUNCH_WORK_ORDER_QUEUE_READ_MODEL: "false",
  ENABLE_WORKER_LEGAL_PRIVACY_READ_MODEL: "false",
  ENABLE_WORKER_LMS_SYNC_QUEUE_READ_MODEL: "false",
  ENABLE_WORKER_PROCUREMENT_READINESS_READ_MODEL: "false",
  ENABLE_WORKER_REVIEW_TASK_QUEUE_READ_MODEL: "false",
  ENABLE_WORKER_SERVICE_HEALTH_READ_MODEL: "false",
  ENABLE_WORKER_SUPPORT_SLA_READ_MODEL: "false",
  ENABLE_WORKER_USAGE_REPORT_READ_MODEL: "false",
  ENTERPRISE_SESSION_TOKEN_AUDIENCE: "digentra-classroom-api",
  HYPERDRIVE: {
    connectionString: "postgres://hyperdrive.internal/digentra_classroom"
  },
  REQUIRE_HYPERDRIVE: "true",
  WORKER_AI_OUTBOX_DISPATCH_QUEUE_RETRY_DELAY_SECONDS: "300"
} satisfies ApiWorkerBindings;

type RecordedQuery = {
  text: string;
  values?: readonly unknown[];
};

type WorkerSessionProofFixture = {
  expiresAt: string;
  hash: string;
  payload: {
    audience: string;
    createdAt: string;
    expiresAt: string;
    sessionId: string;
    tenantId: string;
    tokenId: string;
    userId: string;
    version: 1;
  };
  token: string;
};

function base64UrlJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

function createWorkerSessionProof(
  overrides: Partial<WorkerSessionProofFixture["payload"]> = {}
): WorkerSessionProofFixture {
  const payload = {
    audience: "digentra-classroom-api",
    createdAt: "2026-06-25T09:00:00.000Z",
    expiresAt: "2036-06-25T09:00:00.000Z",
    sessionId: "session_worker_valid",
    tenantId: "tenant_northview",
    tokenId: "a".repeat(43),
    userId: "user_admin",
    version: 1 as const,
    ...overrides
  };
  const token = `dst1.${base64UrlJson(payload)}.${"a".repeat(43)}`;

  return {
    expiresAt: payload.expiresAt,
    hash: `sha256:${createHash("sha256").update(token.trim(), "utf8").digest("hex")}`,
    payload,
    token
  };
}

function sessionAuthorityRow(input: {
  organizationUnitId?: string;
  organizationUnitName?: string;
  proof: WorkerSessionProofFixture;
  roles?: string[];
  status?: string;
  userStatus?: string;
}): QueryResultRow {
  return {
    expires_at: new Date(input.proof.expiresAt),
    external_key: input.proof.payload.sessionId,
    revoked_at: null,
    roles: input.roles ?? ["school_admin"],
    status: input.status ?? "active",
    token_hash: input.proof.hash,
    user_organization_unit_external_key: input.organizationUnitId ?? null,
    user_organization_unit_name: input.organizationUnitName ?? null,
    user_external_key: input.proof.payload.userId,
    user_id: legacyIdToUuid("enterprise_user", input.proof.payload.userId),
    user_status: input.userStatus ?? "active"
  };
}

function serviceHealthPreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_SERVICE_HEALTH_READ_MODEL: "true",
    ...overrides
  };
}

function auditLogIntegrityPreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_AUDIT_LOG_INTEGRITY_READ_MODEL: "true",
    ...overrides
  };
}

function auditLogPreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_AUDIT_LOG_READ_MODEL: "true",
    ...overrides
  };
}

function continuityPreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_CONTINUITY_READ_MODEL: "true",
    ...overrides
  };
}

function supportSlaPreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_SUPPORT_SLA_READ_MODEL: "true",
    ...overrides
  };
}

function accessibilityPreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_ACCESSIBILITY_READ_MODEL: "true",
    ...overrides
  };
}

function analyticsPreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_ANALYTICS_READ_MODEL: "true",
    ...overrides
  };
}

function usageReportPreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_USAGE_REPORT_READ_MODEL: "true",
    ...overrides
  };
}

function generatedResourcesPreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_GENERATED_RESOURCES_READ_MODEL: "true",
    ...overrides
  };
}

function aiBudgetPreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_AI_BUDGET_READ_MODEL: "true",
    ...overrides
  };
}

function aiEvaluationRegressionsPreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_AI_EVALUATION_REGRESSIONS_READ_MODEL: "true",
    ...overrides
  };
}

function aiModelConfigsPreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_AI_MODEL_CONFIGS_READ_MODEL: "true",
    ...overrides
  };
}

function aiPolicyDecisionsPreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_AI_POLICY_DECISIONS_READ_MODEL: "true",
    ...overrides
  };
}

function aiProviderCredentialsPreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_AI_PROVIDER_CREDENTIALS_READ_MODEL: "true",
    ...overrides
  };
}

function aiSafetyEvaluationsPreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_AI_SAFETY_EVALUATIONS_READ_MODEL: "true",
    ...overrides
  };
}

function legalPrivacyPreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_LEGAL_PRIVACY_READ_MODEL: "true",
    ...overrides
  };
}

function lmsSyncQueuePreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_LMS_SYNC_QUEUE_READ_MODEL: "true",
    ...overrides
  };
}

function procurementReadinessPreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_PROCUREMENT_READINESS_READ_MODEL: "true",
    ...overrides
  };
}

function incidentQueuePreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_INCIDENT_QUEUE_READ_MODEL: "true",
    ...overrides
  };
}

function launchWorkOrderQueuePreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_LAUNCH_WORK_ORDER_QUEUE_READ_MODEL: "true",
    ...overrides
  };
}

function reviewTaskQueuePreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_REVIEW_TASK_QUEUE_READ_MODEL: "true",
    ...overrides
  };
}

function aiOperationsEvidencePreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_AI_OPERATIONS_EVIDENCE_READ_MODEL: "true",
    ...overrides
  };
}

function aiOutboxEventsPreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_AI_OUTBOX_EVENTS_READ_MODEL: "true",
    ...overrides
  };
}

function aiOutboxClaimPreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...aiOutboxEventsPreviewEnv(),
    ENABLE_WORKER_AI_OUTBOX_CLAIM_WRITE_MODEL: "true",
    ...overrides
  };
}

function aiOutboxDispatchResultPreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...aiOutboxEventsPreviewEnv(),
    ENABLE_WORKER_AI_OUTBOX_DISPATCH_RESULT_WRITE_MODEL: "true",
    ...overrides
  };
}

function aiOutboxDispatchQueuePreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...aiOutboxEventsPreviewEnv(),
    ENABLE_WORKER_AI_OUTBOX_DISPATCH_QUEUE_CONSUMER: "true",
    ENABLE_WORKER_AI_PROVIDER_DISPATCH_EXECUTION: "false",
    WORKER_AI_OUTBOX_DISPATCH_QUEUE_RETRY_DELAY_SECONDS: "180",
    ...overrides
  };
}

function aiJobsPreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_AI_JOBS_READ_MODEL: "true",
    ...overrides
  };
}

function aiJobSubmissionPreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...aiJobsPreviewEnv(),
    ENABLE_WORKER_AI_JOB_SUBMISSION_WRITE_MODEL: "true",
    ...overrides
  };
}

function aiMediaAssetsPreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_AI_MEDIA_ASSET_ACCESS_READ_MODEL: "true",
    ENABLE_WORKER_AI_MEDIA_ASSET_LIFECYCLE_WRITE_MODEL: "true",
    ENABLE_WORKER_AI_MEDIA_ASSETS_READ_MODEL: "true",
    ...overrides
  };
}

function aiProviderObservabilityPreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_AI_PROVIDER_OBSERVABILITY_READ_MODEL: "true",
    ...overrides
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

function operationalRecordPayloadDigest(value: unknown): string {
  return createHash("sha256")
    .update(canonicalOperationalRecordPayload(value), "utf8")
    .digest("hex");
}

function sortedAuditMetadata(
  metadata?: Record<string, string | number | boolean | null>
): Record<string, string | number | boolean | null> | undefined {
  if (!metadata) {
    return undefined;
  }

  return Object.fromEntries(
    Object.entries(metadata).sort(([left], [right]) => left.localeCompare(right))
  );
}

function auditEntryHashFixture(input: {
  action: string;
  actorId: string;
  actorName: string;
  actorRoles: string[];
  createdAt: string;
  entityId?: string;
  entityType: string;
  id: string;
  ipAddress?: string;
  metadata?: Record<string, string | number | boolean | null>;
  previousHash: string;
  requestId?: string;
  tenantId: string;
  userAgent?: string;
}): string {
  return createHash("sha256")
    .update(
      JSON.stringify({
        id: input.id,
        tenantId: input.tenantId,
        requestId: input.requestId,
        actorId: input.actorId,
        actorName: input.actorName,
        actorRoles: input.actorRoles,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        createdAt: input.createdAt,
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
        metadata: sortedAuditMetadata(input.metadata),
        previousHash: input.previousHash
      }),
      "utf8"
    )
    .digest("hex");
}

function sealedAuditRow(input: {
  action: string;
  actorExternalKey?: string;
  actorName?: string;
  actorRoles?: string[];
  createdAt: string;
  entityId?: string;
  entityType: string;
  externalKey: string;
  hash?: string;
  ipAddress?: string;
  metadata?: Record<string, string | number | boolean | null>;
  previousHash: string;
  requestId?: string;
  tenantExternalKey?: string;
}): QueryResultRow {
  const actorExternalKey = input.actorExternalKey ?? "user_admin";
  const actorName = input.actorName ?? "Admin User";
  const actorRoles = input.actorRoles ?? ["owner"];
  const tenantExternalKey = input.tenantExternalKey ?? "tenant_northview";
  const hash =
    input.hash ??
    auditEntryHashFixture({
      action: input.action,
      actorId: actorExternalKey,
      actorName,
      actorRoles,
      createdAt: input.createdAt,
      entityId: input.entityId,
      entityType: input.entityType,
      id: input.externalKey,
      ipAddress: input.ipAddress,
      metadata: input.metadata,
      previousHash: input.previousHash,
      requestId: input.requestId,
      tenantId: tenantExternalKey
    });

  return {
    action: input.action,
    actor_external_key: actorExternalKey,
    actor_name: actorName,
    actor_roles: actorRoles,
    created_at: new Date(input.createdAt),
    entity_id: input.entityId ?? null,
    entity_type: input.entityType,
    external_key: input.externalKey,
    hash,
    ip_address: input.ipAddress ?? null,
    metadata: input.metadata ?? {},
    previous_hash: input.previousHash,
    request_id: input.requestId ?? null,
    tenant_external_key: tenantExternalKey,
    user_agent: null
  };
}

function sealedAiOperationsEvidenceRow(input: {
  externalKey: string;
  payload: Record<string, unknown>;
  recordType: string;
  tamperDigest?: boolean;
}): QueryResultRow {
  return {
    external_key: input.externalKey,
    payload: input.payload,
    payload_integrity_version: "canonical-json-sha256-v1",
    payload_sha256: input.tamperDigest
      ? "0".repeat(64)
      : operationalRecordPayloadDigest(input.payload),
    record_type: input.recordType
  };
}

function sealedAnalyticsRow(input: {
  payload: Record<string, unknown>;
  tamperDigest?: boolean;
}): QueryResultRow {
  return {
    ...sealedAiOperationsEvidenceRow({
      externalKey: "analytics_snapshot",
      payload: input.payload,
      recordType: "analytics_snapshot",
      tamperDigest: input.tamperDigest
    }),
    updated_at: new Date("2026-06-25T09:00:00.000Z")
  };
}

function sealedUsageOperationalRow(input: {
  externalKey: string;
  payload: Record<string, unknown>;
  recordType: string;
  severity?: string;
  status?: string;
  tamperDigest?: boolean;
  title?: string;
}): QueryResultRow {
  return {
    ...sealedAiOperationsEvidenceRow({
      externalKey: input.externalKey,
      payload: input.payload,
      recordType: input.recordType,
      tamperDigest: input.tamperDigest
    }),
    severity: input.severity ?? null,
    status: input.status ?? null,
    title: input.title ?? null,
    updated_at: new Date("2026-06-25T09:00:00.000Z")
  };
}

function fakePostgresClient(input: {
  accessibilityRows?: QueryResultRow[];
  aiBudgetCostPolicyRows?: QueryResultRow[];
  aiBudgetUsageRows?: QueryResultRow[];
  aiJobDetailRows?: QueryResultRow[];
  aiJobRows?: QueryResultRow[];
  aiJobSubmissionCredentialRows?: QueryResultRow[];
  aiJobSubmissionIdempotencyCompleteRows?: QueryResultRow[];
  aiJobSubmissionIdempotencyInsertRows?: QueryResultRow[];
  aiJobSubmissionIdempotencyRestartRows?: QueryResultRow[];
  aiJobSubmissionIdempotencySelectRows?: QueryResultRow[];
  aiJobSubmissionInsertRows?: QueryResultRow[];
  aiJobSubmissionModelConfigRows?: QueryResultRow[];
  aiJobSubmissionOutboxRows?: QueryResultRow[];
  aiJobSubmissionReadbackRows?: QueryResultRow[];
  aiMediaAssetLifecycleMutationRows?: QueryResultRow[];
  aiMediaAssetRows?: QueryResultRow[];
  aiModelConfigRows?: QueryResultRow[];
  aiPolicyDecisionRows?: QueryResultRow[];
  aiProviderCredentialRows?: QueryResultRow[];
  aiProviderObservabilityJobRows?: QueryResultRow[];
  aiOutboxClaimRows?: QueryResultRow[];
  aiOutboxDispatchResultRows?: QueryResultRow[];
  aiOutboxEventRows?: QueryResultRow[];
  auditLogRows?: QueryResultRow[];
  auditLogIntegrityRows?: QueryResultRow[];
  analyticsRows?: QueryResultRow[];
  aiOperationsEvidenceRows?: QueryResultRow[];
  aiSafetyEvaluationRows?: QueryResultRow[];
  continuityRows?: QueryResultRow[];
  failUsageReportPlanLimitSelect?: boolean;
  failUsageReportPlanUsageSelect?: boolean;
  failUsageReportPolicyViolationSelect?: boolean;
  failAiBudgetCostPolicySelect?: boolean;
  failAiBudgetUsageSelect?: boolean;
  failAiJobDetailSelect?: boolean;
  failAiJobsSelect?: boolean;
  failAiJobSubmissionBudgetReserve?: boolean;
  failAiJobSubmissionCredentialUpdate?: boolean;
  failAiJobSubmissionInsert?: boolean;
  failAiJobSubmissionOutboxInsert?: boolean;
  failAiMediaAssetLifecycleMutation?: boolean;
  failAiMediaAssetLifecycleOutboxInsert?: boolean;
  failAiMediaAssetsSelect?: boolean;
  failAiModelConfigsSelect?: boolean;
  failAiOperationsEvidenceSelect?: boolean;
  failAiOutboxClaim?: boolean;
  failAiOutboxDispatchResult?: boolean;
  failAiOutboxEventsSelect?: boolean;
  failAiPolicyDecisionsSelect?: boolean;
  failAiProviderCredentialsSelect?: boolean;
  failAiProviderObservabilityJobsSelect?: boolean;
  failAiSafetyEvaluationsSelect?: boolean;
  failAuditLogSelect?: boolean;
  failAuditLogIntegritySelect?: boolean;
  failAccessibilitySelect?: boolean;
  failAnalyticsSelect?: boolean;
  failContinuitySelect?: boolean;
  failGeneratedResourcesSelect?: boolean;
  failIncidentQueueSelect?: boolean;
  failLaunchOperationsPolicySelect?: boolean;
  failLaunchWorkOrderOrganizationUnitsSelect?: boolean;
  failLaunchWorkOrderQueueSelect?: boolean;
  failLegalPrivacySelect?: boolean;
  failLmsSyncQueueSelect?: boolean;
  failProcurementAuditSelect?: boolean;
  failProcurementIdentityCountsSelect?: boolean;
  failProcurementOperationalSelect?: boolean;
  failProcurementTenantProfileSelect?: boolean;
  failReviewTaskQueueSelect?: boolean;
  failServiceHealthSelect?: boolean;
  failSupportSlaSelect?: boolean;
  legalPrivacyRows?: QueryResultRow[];
  incidentRows?: QueryResultRow[];
  launchOperationsPolicyRows?: QueryResultRow[];
  launchWorkOrderOrganizationUnitRows?: QueryResultRow[];
  launchWorkOrderRows?: QueryResultRow[];
  lmsSyncRows?: QueryResultRow[];
  permissionAllowed?: boolean;
  procurementAuditRows?: QueryResultRow[];
  procurementIdentityCountRows?: QueryResultRow[];
  procurementOperationalRows?: QueryResultRow[];
  procurementTenantProfileRows?: QueryResultRow[];
  resourceRows?: QueryResultRow[];
  reviewTaskRows?: QueryResultRow[];
  rows?: QueryResultRow[];
  sessionRows?: QueryResultRow[];
  supportRows?: QueryResultRow[];
  usageReportAuditActionActivityRows?: QueryResultRow[];
  usageReportBlockedPlanEventsCountRows?: QueryResultRow[];
  usageReportAuditCountRows?: QueryResultRow[];
  usageReportAuditRoleActivityRows?: QueryResultRow[];
  usageReportPlanLimitRows?: QueryResultRow[];
  usageReportPlanUsageRows?: QueryResultRow[];
  usageReportPolicyViolationCountRows?: QueryResultRow[];
  usageReportPolicyViolationRows?: QueryResultRow[];
  usageReportRecentAuditRows?: QueryResultRow[];
} = {}) {
  const calls: RecordedQuery[] = [];
  const connect = vi.fn(async () => {});
  const end = vi.fn(async () => {});
  const query = vi.fn(
    async (text: string, values?: readonly unknown[]) => {
      calls.push({ text, values });
      const recordTypes = Array.isArray(values?.[1]) ? values[1] as unknown[] : [];

      if (
        input.failServiceHealthSelect &&
        text.includes("record_type = 'service_health_check'")
      ) {
        throw new Error("simulated service-health read-model failure");
      }

      if (
        input.failContinuitySelect &&
        text.includes("record_type = ANY($2::text[])") &&
        recordTypes.includes("continuity_backup")
      ) {
        throw new Error("simulated continuity read-model failure");
      }

      if (
        input.failAiOperationsEvidenceSelect &&
        text.includes("record_type = ANY($2::text[])") &&
        recordTypes.includes("ai_provider_failover_evidence")
      ) {
        throw new Error("simulated AI operations evidence read-model failure");
      }

      if (
        input.failAiOutboxClaim &&
        text.includes("WITH claimable") &&
        text.includes("UPDATE enterprise_outbox_events events")
      ) {
        throw new Error("simulated AI outbox claim failure");
      }

      if (
        input.failAiOutboxDispatchResult &&
        text.includes("UPDATE enterprise_outbox_events events") &&
        text.includes("events.id::text = $2") &&
        text.includes("events.status = 'processing'")
      ) {
        throw new Error("simulated AI outbox dispatch result failure");
      }

      if (
        input.failAiOutboxEventsSelect &&
        text.includes("FROM enterprise_outbox_events events")
      ) {
        throw new Error("simulated AI outbox events read-model failure");
      }

      if (
        input.failAiBudgetUsageSelect &&
        text.includes("FROM enterprise_ai_budget_ledger")
      ) {
        throw new Error("simulated AI budget usage failure");
      }

      if (
        input.failAiJobDetailSelect &&
        text.includes("FROM enterprise_ai_generation_jobs jobs") &&
        text.includes("AND jobs.id::text = $2")
      ) {
        throw new Error("simulated AI job detail read-model failure");
      }

      if (
        input.failAiJobsSelect &&
        text.includes("FROM enterprise_ai_generation_jobs jobs") &&
        text.includes("ORDER BY jobs.created_at DESC, jobs.id DESC")
      ) {
        throw new Error("simulated AI jobs read-model failure");
      }

      if (
        input.failAiJobSubmissionInsert &&
        text.includes("INSERT INTO enterprise_ai_generation_jobs")
      ) {
        throw new Error("simulated AI job submission insert failure");
      }

      if (
        input.failAiJobSubmissionBudgetReserve &&
        text.includes("INSERT INTO enterprise_ai_budget_ledger")
      ) {
        throw new Error("simulated AI job budget reservation failure");
      }

      if (
        input.failAiJobSubmissionCredentialUpdate &&
        text.includes("UPDATE enterprise_ai_provider_credentials")
      ) {
        throw new Error("simulated AI credential update failure");
      }

      if (
        input.failAiJobSubmissionOutboxInsert &&
        text.includes("INSERT INTO enterprise_outbox_events") &&
        text.includes("'ai.generation.queued'")
      ) {
        throw new Error("simulated AI job outbox failure");
      }

      if (
        input.failAiMediaAssetsSelect &&
        text.includes("FROM enterprise_media_assets assets") &&
        !text.includes("INSERT INTO enterprise_outbox_events")
      ) {
        throw new Error("simulated AI media assets read-model failure");
      }

      if (
        input.failAiMediaAssetLifecycleMutation &&
        text.includes("UPDATE enterprise_media_assets assets")
      ) {
        throw new Error("simulated AI media asset lifecycle mutation failure");
      }

      if (
        input.failAiMediaAssetLifecycleOutboxInsert &&
        text.includes("INSERT INTO enterprise_outbox_events")
      ) {
        throw new Error("simulated AI media asset lifecycle outbox failure");
      }

      if (
        input.failAiProviderObservabilityJobsSelect &&
        text.includes("FROM enterprise_ai_generation_jobs") &&
        text.includes("jobs.created_at >= now() - ($2::int * interval '1 hour')")
      ) {
        throw new Error("simulated AI provider observability read-model failure");
      }

      if (
        input.failAiModelConfigsSelect &&
        text.includes("FROM enterprise_ai_model_configs") &&
        text.includes("configs.provider_key")
      ) {
        throw new Error("simulated AI model configs read-model failure");
      }

      if (
        input.failAiPolicyDecisionsSelect &&
        text.includes("FROM enterprise_policy_decisions")
      ) {
        throw new Error("simulated AI policy decisions read-model failure");
      }

      if (
        input.failAiProviderCredentialsSelect &&
        text.includes("FROM enterprise_ai_provider_credentials")
      ) {
        throw new Error("simulated AI provider credentials read-model failure");
      }

      if (
        input.failAuditLogSelect &&
        text.includes("FROM enterprise_audit_log audit")
      ) {
        throw new Error("simulated audit log read-model failure");
      }

      if (
        input.failAuditLogIntegritySelect &&
        text.includes("FROM enterprise_audit_log audit")
      ) {
        throw new Error("simulated audit log integrity read-model failure");
      }

      if (
        input.failAiBudgetCostPolicySelect &&
        text.includes("FROM enterprise_ai_model_configs") &&
        text.includes("cost_policy")
      ) {
        throw new Error("simulated AI budget cost policy failure");
      }

      if (
        input.failAiSafetyEvaluationsSelect &&
        text.includes("FROM enterprise_ai_generation_jobs") &&
        text.includes("aiSafetyEvaluationId")
      ) {
        throw new Error("simulated AI safety evaluations read-model failure");
      }

      if (
        input.failSupportSlaSelect &&
        text.includes("record_type = 'support_case'")
      ) {
        throw new Error("simulated support-sla read-model failure");
      }

      if (
        input.failAccessibilitySelect &&
        text.includes("record_type = 'accessibility_artifact'")
      ) {
        throw new Error("simulated accessibility read-model failure");
      }

      if (
        input.failAnalyticsSelect &&
        text.includes("record_type = 'analytics_snapshot'")
      ) {
        throw new Error("simulated analytics read-model failure");
      }

      if (
        input.failGeneratedResourcesSelect &&
        text.includes("FROM enterprise_resources resources")
      ) {
        throw new Error("simulated generated resources read-model failure");
      }

      if (
        input.failUsageReportPlanUsageSelect &&
        text.includes("record_type = 'plan_usage_snapshot'")
      ) {
        throw new Error("simulated usage report plan usage failure");
      }

      if (
        input.failUsageReportPlanLimitSelect &&
        text.includes("record_type = 'plan_limit_event'")
      ) {
        throw new Error("simulated usage report plan-limit failure");
      }

      if (
        input.failUsageReportPolicyViolationSelect &&
        text.includes("record_type = 'policy_violation'")
      ) {
        throw new Error("simulated usage report policy violation failure");
      }

      if (
        input.failLegalPrivacySelect &&
        text.includes("record_type = 'legal_document'")
      ) {
        throw new Error("simulated legal-privacy read-model failure");
      }

      if (
        input.failLmsSyncQueueSelect &&
        text.includes("record_type = 'lms_sync_run'")
      ) {
        throw new Error("simulated LMS sync queue read-model failure");
      }

      if (
        input.failIncidentQueueSelect &&
        text.includes("record_type = 'enterprise_incident'")
      ) {
        throw new Error("simulated incident queue read-model failure");
      }

      if (
        input.failLaunchWorkOrderOrganizationUnitsSelect &&
        text.includes("FROM enterprise_organization_units unit")
      ) {
        throw new Error("simulated launch work-order organization-unit read-model failure");
      }

      if (
        input.failLaunchOperationsPolicySelect &&
        text.includes("FROM enterprise_tenants") &&
        text.includes("settings")
      ) {
        throw new Error("simulated launch operations policy read-model failure");
      }

      if (
        input.failLaunchWorkOrderQueueSelect &&
        text.includes("record_type = 'launch_work_order'")
      ) {
        throw new Error("simulated launch work-order queue read-model failure");
      }

      if (
        input.failReviewTaskQueueSelect &&
        text.includes("record_type = 'review_task'")
      ) {
        throw new Error("simulated review task queue read-model failure");
      }

      if (
        input.failProcurementTenantProfileSelect &&
        text.includes("SELECT external_key, name, settings") &&
        text.includes("FROM enterprise_tenants")
      ) {
        throw new Error("simulated procurement tenant profile failure");
      }

      if (
        input.failProcurementIdentityCountsSelect &&
        text.includes("FROM enterprise_users users") &&
        text.includes("completed_access_reviews")
      ) {
        throw new Error("simulated procurement identity counts failure");
      }

      if (
        input.failProcurementOperationalSelect &&
        text.includes("record_type = ANY($2::text[])") &&
        recordTypes.includes("service_health_check")
      ) {
        throw new Error("simulated procurement operational read-model failure");
      }

      if (
        input.failProcurementAuditSelect &&
        text.includes("FROM enterprise_audit_log audit")
      ) {
        throw new Error("simulated procurement audit read-model failure");
      }

      if (
        text.includes("SELECT external_key, name, settings") &&
        text.includes("FROM enterprise_tenants")
      ) {
        return {
          rows: input.procurementTenantProfileRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_users users") &&
        text.includes("completed_access_reviews")
      ) {
        return {
          rows: input.procurementIdentityCountRows ?? []
        };
      }

      if (text.includes("FROM enterprise_sessions")) {
        return {
          rows: input.sessionRows ?? []
        };
      }

      if (text.includes("record_type = 'role_permission'")) {
        return {
          rows: [
            {
              allowed: input.permissionAllowed ?? true
            }
          ]
        };
      }

      if (
        text.includes("record_type = ANY($2::text[])") &&
        recordTypes.includes("ai_provider_failover_evidence")
      ) {
        return {
          rows: input.aiOperationsEvidenceRows ?? []
        };
      }

      if (
        text.includes("WITH claimable") &&
        text.includes("UPDATE enterprise_outbox_events events")
      ) {
        return {
          rows: input.aiOutboxClaimRows ?? []
        };
      }

      if (
        text.includes("UPDATE enterprise_outbox_events events") &&
        text.includes("events.id::text = $2") &&
        text.includes("events.status = 'processing'")
      ) {
        return {
          rows: input.aiOutboxDispatchResultRows ?? []
        };
      }

      if (text.includes("FROM enterprise_outbox_events events")) {
        return {
          rows: input.aiOutboxEventRows ?? []
        };
      }

      if (
        text.includes("record_type = ANY($2::text[])") &&
        recordTypes.includes("service_health_check")
      ) {
        return {
          rows: input.procurementOperationalRows ?? []
        };
      }

      if (text.includes("FROM enterprise_ai_budget_ledger")) {
        return {
          rows: input.aiBudgetUsageRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_ai_generation_jobs jobs") &&
        text.includes("AND jobs.id::text = $2")
      ) {
        return {
          rows: input.aiJobSubmissionReadbackRows ?? input.aiJobDetailRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_ai_generation_jobs jobs") &&
        text.includes("ORDER BY jobs.created_at DESC, jobs.id DESC")
      ) {
        return {
          rows: input.aiJobRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_media_assets assets") &&
        !text.includes("INSERT INTO enterprise_outbox_events")
      ) {
        return {
          rows: input.aiMediaAssetRows ?? []
        };
      }

      if (text.includes("UPDATE enterprise_media_assets assets")) {
        return {
          rows: input.aiMediaAssetLifecycleMutationRows ?? input.aiMediaAssetRows ?? []
        };
      }

      if (
        text.includes("INSERT INTO enterprise_outbox_events") &&
        !text.includes("'ai.generation.queued'")
      ) {
        return {
          rows: [
            {
              id: "outbox_event_media_asset_lifecycle_001"
            }
          ]
        };
      }

      if (
        text.includes("INSERT INTO enterprise_api_idempotency_keys")
      ) {
        return {
          rows: input.aiJobSubmissionIdempotencyInsertRows ?? [
            {
              id: "idem_worker_ai_job_001"
            }
          ]
        };
      }

      if (
        text.includes("FROM enterprise_api_idempotency_keys") &&
        text.includes("FOR UPDATE")
      ) {
        return {
          rows: input.aiJobSubmissionIdempotencySelectRows ?? []
        };
      }

      if (
        text.includes("UPDATE enterprise_api_idempotency_keys") &&
        text.includes("status = 'processing'")
      ) {
        return {
          rows: input.aiJobSubmissionIdempotencyRestartRows ?? [
            {
              id: "idem_worker_ai_job_001"
            }
          ]
        };
      }

      if (
        text.includes("UPDATE enterprise_api_idempotency_keys") &&
        text.includes("status = 'completed'")
      ) {
        return {
          rows: input.aiJobSubmissionIdempotencyCompleteRows ?? [
            {
              id: "idem_worker_ai_job_001"
            }
          ]
        };
      }

      if (
        text.includes("FROM enterprise_ai_model_configs configs") &&
        text.includes("configs.status = 'approved'")
      ) {
        return {
          rows: input.aiJobSubmissionModelConfigRows ?? [
            {
              cost_policy: {
                estimatedCostCents: "12.5000",
                tenantMonthlyBudgetCents: "100000.0000"
              },
              id: "model_config_worker_ai_job_001"
            }
          ]
        };
      }

      if (
        text.includes("FROM enterprise_ai_provider_credentials credentials") &&
        text.includes("jsonb_array_length")
      ) {
        return {
          rows: input.aiJobSubmissionCredentialRows ?? [
            {
              id: "credential_worker_ai_job_001"
            }
          ]
        };
      }

      if (text.includes("INSERT INTO enterprise_ai_generation_jobs")) {
        return {
          rows: input.aiJobSubmissionInsertRows ?? [
            {
              id: "job_worker_ai_generation_001"
            }
          ]
        };
      }

      if (text.includes("INSERT INTO enterprise_ai_budget_ledger")) {
        return {
          rows: []
        };
      }

      if (text.includes("UPDATE enterprise_ai_provider_credentials")) {
        return {
          rows: input.aiJobSubmissionCredentialRows ?? [
            {
              id: "credential_worker_ai_job_001"
            }
          ]
        };
      }

      if (
        text.includes("INSERT INTO enterprise_outbox_events") &&
        text.includes("'ai.generation.queued'")
      ) {
        return {
          rows: input.aiJobSubmissionOutboxRows ?? [
            {
              id: "outbox_event_worker_ai_job_001"
            }
          ]
        };
      }

      if (
        text.includes("FROM enterprise_ai_generation_jobs") &&
        text.includes("jobs.created_at >= now() - ($2::int * interval '1 hour')")
      ) {
        return {
          rows: input.aiProviderObservabilityJobRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_ai_model_configs") &&
        text.includes("configs.provider_key")
      ) {
        return {
          rows: input.aiModelConfigRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_ai_model_configs") &&
        text.includes("cost_policy")
      ) {
        return {
          rows: input.aiBudgetCostPolicyRows ?? []
        };
      }

      if (text.includes("FROM enterprise_policy_decisions")) {
        return {
          rows: input.aiPolicyDecisionRows ?? []
        };
      }

      if (text.includes("FROM enterprise_ai_provider_credentials")) {
        return {
          rows: input.aiProviderCredentialRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_ai_generation_jobs") &&
        text.includes("aiSafetyEvaluationId")
      ) {
        return {
          rows: input.aiSafetyEvaluationRows ?? []
        };
      }

      if (text.includes("record_type = ANY($2::text[])")) {
        return {
          rows: input.continuityRows ?? []
        };
      }

      if (text.includes("record_type = 'support_case'")) {
        return {
          rows: input.supportRows ?? []
        };
      }

      if (text.includes("record_type = 'accessibility_artifact'")) {
        return {
          rows: input.accessibilityRows ?? []
        };
      }

      if (text.includes("record_type = 'analytics_snapshot'")) {
        return {
          rows: input.analyticsRows ?? []
        };
      }

      if (text.includes("FROM enterprise_resources resources")) {
        return {
          rows: input.resourceRows ?? []
        };
      }

      if (text.includes("record_type = 'plan_usage_snapshot'")) {
        return {
          rows: input.usageReportPlanUsageRows ?? []
        };
      }

      if (text.includes("COUNT(*)::int AS audit_events")) {
        return {
          rows: input.usageReportAuditCountRows ?? [{ audit_events: 0 }]
        };
      }

      if (text.includes("GROUP BY audit.action")) {
        return {
          rows: input.usageReportAuditActionActivityRows ?? []
        };
      }

      if (text.includes("WITH audit_roles AS")) {
        return {
          rows: input.usageReportAuditRoleActivityRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_audit_log audit") &&
        text.includes("LIMIT 10")
      ) {
        return {
          rows: input.usageReportRecentAuditRows ?? []
        };
      }

      if (text.includes("COUNT(*)::int AS blocked_plan_events")) {
        return {
          rows: input.usageReportBlockedPlanEventsCountRows ?? [{ blocked_plan_events: 0 }]
        };
      }

      if (text.includes("record_type = 'plan_limit_event'")) {
        return {
          rows: input.usageReportPlanLimitRows ?? []
        };
      }

      if (text.includes("COUNT(*)::int AS open_policy_violations")) {
        return {
          rows: input.usageReportPolicyViolationCountRows ?? [{ open_policy_violations: 0 }]
        };
      }

      if (text.includes("record_type = 'policy_violation'")) {
        return {
          rows: input.usageReportPolicyViolationRows ?? []
        };
      }

      if (text.includes("record_type = 'legal_document'")) {
        return {
          rows: input.legalPrivacyRows ?? []
        };
      }

      if (text.includes("record_type = 'lms_sync_run'")) {
        return {
          rows: input.lmsSyncRows ?? []
        };
      }

      if (text.includes("record_type = 'enterprise_incident'")) {
        return {
          rows: input.incidentRows ?? []
        };
      }

      if (text.includes("FROM enterprise_organization_units unit")) {
        return {
          rows: input.launchWorkOrderOrganizationUnitRows ?? []
        };
      }

      if (text.includes("FROM enterprise_tenants") && text.includes("settings")) {
        return {
          rows: input.launchOperationsPolicyRows ?? []
        };
      }

      if (text.includes("record_type = 'launch_work_order'")) {
        return {
          rows: input.launchWorkOrderRows ?? []
        };
      }

      if (text.includes("record_type = 'review_task'")) {
        return {
          rows: input.reviewTaskRows ?? []
        };
      }

      if (text.includes("FROM enterprise_audit_log audit")) {
        return {
          rows: input.auditLogRows ?? input.auditLogIntegrityRows ?? input.procurementAuditRows ?? []
        };
      }

      return {
        rows: text.includes("record_type = 'service_health_check'")
          ? input.rows ?? []
          : []
      };
    }
  );
  const client: PostgresClientLike = {
    connect,
    end,
    query
  };

  return {
    calls,
    client,
    connect,
    end,
    query
  };
}

function operationalRow(input: {
  externalKey: string;
  payload?: Record<string, unknown>;
  recordType: string;
  status?: string;
  title?: string;
  updatedAt?: string;
}): QueryResultRow {
  return {
    external_key: input.externalKey,
    payload: input.payload ?? {},
    record_type: input.recordType,
    status: input.status ?? null,
    title: input.title ?? null,
    updated_at: input.updatedAt ? new Date(input.updatedAt) : new Date("2026-06-25T09:00:00.000Z")
  };
}

function generatedResourceRow(input: {
  content?: Record<string, unknown>;
  externalKey?: string;
  governance?: Record<string, unknown>;
  gradeLevel?: string;
  id?: string;
  input?: Record<string, unknown>;
  resourceType?: string;
  subject?: string;
  tenantExternalKey?: string;
  title?: string;
} = {}): QueryResultRow {
  return {
    content: input.content ?? {
      sections: [
        {
          body: "Explain evaporation, condensation, and precipitation.",
          title: "Water cycle mini lesson"
        }
      ],
      source: "runtime:generation"
    },
    created_at: new Date("2026-06-25T10:30:00.000Z"),
    external_key: input.externalKey ?? "resource_runtime_generation_001",
    governance: input.governance ?? {
      riskLevel: "low",
      status: "cleared"
    },
    grade_level: input.gradeLevel ?? "Grade 5",
    id: input.id ?? "resource_uuid_001",
    input: input.input ?? {
      includeAnswerKey: true,
      questionCount: 8
    },
    resource_type: input.resourceType ?? "worksheet",
    subject: input.subject ?? "science",
    tenant_external_key: input.tenantExternalKey ?? "tenant_northview",
    title: input.title ?? "Water cycle worksheet",
    updated_at: new Date("2026-06-25T10:31:00.000Z")
  };
}

function aiGenerationJobRow(input: {
  completedAt?: string | null;
  costCents?: number | string | null;
  createdAt?: string;
  errorMessage?: string | null;
  externalGatewayRequestId?: string | null;
  externalRequestId?: string | null;
  id: string;
  input?: Record<string, unknown>;
  latencyMs?: number | string | null;
  metadata?: Record<string, unknown>;
  modelId?: string;
  output?: unknown;
  promptHash?: string | null;
  providerKey?: string;
  requestedByUserId?: string | null;
  status?: string;
  tenantId?: string;
  updatedAt?: string;
}): QueryResultRow {
  return {
    completed_at: input.completedAt === undefined
      ? new Date("2026-06-25T09:04:00.000Z")
      : input.completedAt === null
        ? null
        : new Date(input.completedAt),
    cost_cents: input.costCents ?? "12.5000",
    created_at: new Date(input.createdAt ?? "2026-06-25T09:00:00.000Z"),
    error_message: input.errorMessage ?? null,
    external_gateway_request_id: input.externalGatewayRequestId ?? null,
    external_request_id: input.externalRequestId ?? "fal_req_001",
    id: input.id,
    input: input.input ?? {
      gradeLevel: "Grade 5",
      resourceType: "worksheet",
      subject: "Mathematics"
    },
    latency_ms: input.latencyMs ?? 2400,
    metadata: input.metadata ?? {
      modality: "text",
      requestClass: "interactive"
    },
    model_id: input.modelId ?? "gemini-3.5-flash",
    output: input.output === undefined
      ? {
          resourceId: "resource_fraction_intervention",
          title: "Fractions intervention worksheet"
        }
      : input.output,
    prompt_hash: input.promptHash ?? "prompt_hash_001",
    provider_key: input.providerKey ?? "google",
    requested_by_external_key: input.requestedByUserId ?? "user_teacher",
    status: input.status ?? "succeeded",
    tenant_external_key: input.tenantId ?? "tenant_northview",
    updated_at: new Date(input.updatedAt ?? "2026-06-25T09:05:00.000Z")
  };
}

function aiMediaAssetRow(input: {
  byteSize?: number | string | null;
  checksum?: string | null;
  contentType?: string;
  createdAt?: string;
  createdByUserId?: string | null;
  deletedAt?: string | null;
  generationJobId?: string | null;
  id: string;
  metadata?: Record<string, unknown>;
  status?: string;
  storageKey?: string;
  storageProvider?: string;
  tenantId?: string;
}): QueryResultRow {
  return {
    byte_size: input.byteSize ?? "2048",
    checksum: input.checksum ?? "a".repeat(64),
    content_type: input.contentType ?? "image/png",
    created_at: new Date(input.createdAt ?? "2026-06-25T09:06:00.000Z"),
    created_by_external_key: input.createdByUserId ?? "user_teacher",
    deleted_at: input.deletedAt === undefined
      ? null
      : input.deletedAt === null
        ? null
        : new Date(input.deletedAt),
    generation_job_id: input.generationJobId ?? "job_ai_generation_001",
    id: input.id,
    metadata: input.metadata ?? {
      modality: "image",
      providerKey: "fal",
      source: "provider_result"
    },
    status: input.status ?? "available",
    storage_key: input.storageKey ?? "tenant_northview/ai/job_ai_generation_001/image.png",
    storage_provider: input.storageProvider ?? "r2",
    tenant_external_key: input.tenantId ?? "tenant_northview"
  };
}

function aiOutboxEventRow(input: {
  aggregateId?: string;
  aggregateType?: string;
  attempts?: number;
  availableAt?: string;
  createdAt?: string;
  eventType?: string;
  id: string;
  lastAttemptedAt?: string | null;
  lastError?: string | null;
  payload?: Record<string, unknown>;
  processedAt?: string | null;
  status?: string;
  tenantId?: string;
}): QueryResultRow {
  return {
    aggregate_id: input.aggregateId ?? "job_ai_generation_001",
    aggregate_type: input.aggregateType ?? "enterprise_ai_generation_job",
    attempts: input.attempts ?? 0,
    available_at: new Date(input.availableAt ?? "2026-06-25T09:05:00.000Z"),
    created_at: new Date(input.createdAt ?? "2026-06-25T09:00:00.000Z"),
    event_type: input.eventType ?? "enterprise.ai.job.completed",
    id: input.id,
    last_attempted_at: input.lastAttemptedAt === undefined
      ? null
      : input.lastAttemptedAt === null
        ? null
        : new Date(input.lastAttemptedAt),
    last_error: input.lastError ?? null,
    payload: input.payload ?? {
      jobId: "job_ai_generation_001",
      providerKey: "fal",
      status: "succeeded"
    },
    processed_at: input.processedAt === undefined
      ? null
      : input.processedAt === null
        ? null
        : new Date(input.processedAt),
    status: input.status ?? "pending",
    tenant_external_key: input.tenantId ?? "tenant_northview"
  };
}

function procurementTenantProfileRow(): QueryResultRow {
  return {
    external_key: "tenant_northview",
    name: "Northview Learning Group",
    settings: {
      securityPolicy: {
        allowedEmailDomains: ["northview.edu", "secure.edu"],
        dataRetentionDays: 730,
        legalHoldEnabled: false
      },
      sso: {
        enforcedForStaff: true,
        provider: "SAML",
        status: "connected"
      }
    }
  };
}

function context() {
  return {
    passThroughOnException: vi.fn(),
    props: {},
    waitUntil: vi.fn()
  };
}

type TestQueueMessage<T = AiOutboxDispatchQueueMessage> = {
  attempts: number;
  body: T;
  ack: () => void;
  retry: (options?: { delaySeconds?: number }) => void;
};

function queueMessage<T = AiOutboxDispatchQueueMessage>(
  body: T,
  attempts = 1
): TestQueueMessage<T> {
  return {
    attempts,
    body,
    ack: vi.fn() as () => void,
    retry: vi.fn() as (options?: { delaySeconds?: number }) => void
  };
}

function aiOutboxDispatchQueueBatch<T = AiOutboxDispatchQueueMessage>(
  messages: TestQueueMessage<T>[]
) {
  return {
    messages,
    queue: "digentra-classroom-ai-outbox-dispatch"
  };
}

function aiOutboxDispatchQueueBinding(input: {
  failSendBatch?: boolean;
  onSendBatch?(messages: { body: AiOutboxDispatchQueueMessage }[]): void;
} = {}): NonNullable<ApiWorkerBindings["AI_OUTBOX_DISPATCH_QUEUE"]> {
  return {
    send: vi.fn(async () => undefined),
    sendBatch: vi.fn(async (messages: Iterable<{ body: AiOutboxDispatchQueueMessage }>) => {
      const batch = [...messages];
      input.onSendBatch?.(batch);

      if (input.failSendBatch) {
        throw new Error("simulated Cloudflare Queue sendBatch failure");
      }

      return undefined;
    })
  };
}

describe("Cloudflare API Worker", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("serves the first migrated read-only health endpoint with enterprise headers", async () => {
    const executionContext = context();
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/health", {
        headers: {
          Origin: "https://app.digentra.example"
        }
      }),
      env,
      executionContext
    );

    await expect(response.json()).resolves.toEqual({
      edge: "cloudflare-workers",
      hyperdriveConfigured: true,
      ok: true,
      releaseChannel: "production",
      runtime: "cloudflare-workers",
      service: "digentra-classroom-api",
      tenantDataQueryCache: "disabled"
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe(
      "https://app.digentra.example"
    );
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
    expect(response.headers.get("Content-Security-Policy")).toContain("object-src 'none'");
    expect(response.headers.get("Strict-Transport-Security")).toContain("includeSubDomains");
    expect(response.headers.get("X-Digentra-Edge")).toBe("cloudflare-workers");
    expect(response.headers.get("X-Digentra-Edge-Deployment")).toBe("api-worker-preview-sha");
    expect(response.headers.get("X-Digentra-Request-Id")).toBeTruthy();
    expect(executionContext.waitUntil).toHaveBeenCalledOnce();
  });

  it("rejects hosts outside the API Worker allowlist", async () => {
    const response = await apiWorker.fetch(
      new Request("https://evil.digentra.example/api/enterprise/health"),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "host_not_allowed",
      success: false
    });
    expect(response.status).toBe(421);
  });

  it("fails closed when a raw database URL is accidentally bound to the Worker", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/health"),
      ({
        ...env,
        DATABASE_URL: "postgres://must-not-be-in-worker-env"
      } as ApiWorkerBindings),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "forbidden_worker_secret_binding",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("requires Hyperdrive for production readiness without exposing the connection string", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/readyz"),
      {
        ...env,
        HYPERDRIVE: undefined
      },
      context()
    );
    const body = await response.json();

    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      ok: false,
      service: "digentra-classroom-api"
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(response.status).toBe(503);
  });

  it("keeps tenant-scoped Hyperdrive query caching fail-closed", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/readyz"),
      {
        ...env,
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      },
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      ok: false,
      service: "digentra-classroom-api"
    });
    expect(response.status).toBe(503);
  });

  it("rejects launch work-order tenant reads when Hyperdrive tenant-data cache is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/launch-work-orders", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      launchWorkOrderQueuePreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(response.status).toBe(503);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects procurement readiness tenant reads when Hyperdrive tenant-data cache is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/procurement-readiness", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      procurementReadinessPreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(response.status).toBe(503);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects AI evaluation regression tenant reads when Hyperdrive tenant-data cache is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/evaluation-regressions", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiEvaluationRegressionsPreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(response.status).toBe(503);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects AI policy decision tenant reads when Hyperdrive tenant-data cache is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/policy-decisions", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiPolicyDecisionsPreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(response.status).toBe(503);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects AI provider credential tenant reads when Hyperdrive tenant-data cache is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/provider-credentials", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiProviderCredentialsPreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(response.status).toBe(503);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects audit-log integrity tenant reads when Hyperdrive tenant-data cache is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/audit-log/integrity", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      auditLogIntegrityPreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(response.status).toBe(503);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects audit-log tenant reads when Hyperdrive tenant-data cache is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/audit-log", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      auditLogPreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(response.status).toBe(503);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects AI outbox event tenant reads when Hyperdrive tenant-data cache is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiOutboxEventsPreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(response.status).toBe(503);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects AI job tenant reads when Hyperdrive tenant-data cache is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiJobsPreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(response.status).toBe(503);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects AI media asset tenant reads when Hyperdrive tenant-data cache is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiMediaAssetsPreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(response.status).toBe(503);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects AI media asset signed access when Hyperdrive tenant-data cache is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_001/access", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiMediaAssetsPreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(response.status).toBe(503);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects AI media asset lifecycle writes when Hyperdrive tenant-data cache is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_001/quarantine", {
        body: JSON.stringify({ reason: "Moderation hold." }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiMediaAssetsPreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(response.status).toBe(503);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects usage report tenant reads when Hyperdrive tenant-data cache is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/reports/usage", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      usageReportPreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(response.status).toBe(503);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid usage report periods before opening PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request(
        "https://api.digentra.example/api/enterprise/reports/usage?periodStart=2026-07-01T00:00:00.000Z&periodEnd=2026-06-01T00:00:00.000Z",
        {
          headers: {
            "X-Digentra-Tenant-Id": "tenant_northview"
          }
        }
      ),
      usageReportPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "invalid_query_parameter",
      success: false
    });
    expect(response.status).toBe(400);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("keeps the service-health read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/service-health", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the continuity read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/continuity", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_continuity_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the support SLA read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/support-sla", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_support_sla_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the accessibility read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/accessibility", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_accessibility_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the analytics read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/analytics", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_analytics_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the generated resources read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/resources/generated", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_generated_resources_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the usage report read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/reports/usage", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_usage_report_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the audit-log integrity read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/audit-log/integrity", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_audit_log_integrity_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the audit-log read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/audit-log", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_audit_log_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the legal privacy read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/legal-privacy", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_legal_privacy_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the procurement readiness read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/procurement-readiness", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_procurement_readiness_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the LMS sync queue read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/lms-sync-queue", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_lms_sync_queue_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the incident queue read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/incidents", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_incident_queue_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the launch work-order queue read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/launch-work-orders", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_launch_work_order_queue_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the review task queue read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/review-tasks", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_review_task_queue_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the AI operations evidence read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/operations-evidence", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_ai_operations_evidence_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the AI budget read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/budget", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_ai_budget_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the AI evaluation regression read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/evaluation-regressions", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_ai_evaluation_regressions_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the AI policy decisions read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/policy-decisions", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_ai_policy_decisions_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the AI provider credentials read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/provider-credentials", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_ai_provider_credentials_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the AI outbox events read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_ai_outbox_events_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the AI jobs read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_ai_jobs_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the AI job detail read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs/job_ai_generation_001", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_ai_jobs_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the AI media assets read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_ai_media_assets_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps AI media asset signed access disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_001/access", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_ai_media_asset_access_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps AI media asset lifecycle writes disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_001/quarantine", {
        body: JSON.stringify({ reason: "Moderation hold." }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_ai_media_asset_lifecycle_write_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the AI model configs read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/model-configs", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_ai_model_configs_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the AI provider observability read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/provider-observability", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_ai_provider_observability_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the AI safety evaluations read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai-safety/evaluations", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_ai_safety_evaluations_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("requires a session proof before production service-health reads can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/service-health", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      {
        ...env,
        ENABLE_WORKER_SERVICE_HEALTH_READ_MODEL: "true"
      },
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before continuity reads can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/continuity", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      continuityPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before support SLA reads can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/support-sla", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      supportSlaPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before accessibility reads can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/accessibility", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      accessibilityPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before analytics reads can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/analytics", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      analyticsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before generated resource reads can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/resources/generated", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      generatedResourcesPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before usage report reads can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/reports/usage", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      usageReportPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before audit-log integrity can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/audit-log/integrity", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      auditLogIntegrityPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before audit-log reads can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/audit-log", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      auditLogPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before AI budget reads can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/budget", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiBudgetPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before AI model configs can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/model-configs", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiModelConfigsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before AI provider observability can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/provider-observability", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiProviderObservabilityPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before AI evaluation regressions can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/evaluation-regressions", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiEvaluationRegressionsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before AI policy decisions can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/policy-decisions", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiPolicyDecisionsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before AI provider credentials can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/provider-credentials", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiProviderCredentialsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before AI outbox events can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiOutboxEventsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before AI jobs can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiJobsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before AI job detail can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs/job_ai_generation_001", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiJobsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before AI media assets can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before AI media asset signed access can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_001/access", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before AI media asset lifecycle writes can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_001/quarantine", {
        body: JSON.stringify({ reason: "Moderation hold." }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects repeated AI policy decision limit parameters before opening PostgreSQL", async () => {
    const sessionProof = createWorkerSessionProof();
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/policy-decisions?limit=2&limit=3", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiPolicyDecisionsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "invalid_query_parameter",
      success: false
    });
    expect(response.status).toBe(400);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid AI jobs limit parameters before opening PostgreSQL", async () => {
    const sessionProof = createWorkerSessionProof();
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs?limit=0", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiJobsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "invalid_query_parameter",
      success: false
    });
    expect(response.status).toBe(400);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid AI media asset limit parameters before opening PostgreSQL", async () => {
    const sessionProof = createWorkerSessionProof();
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets?limit=0", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "invalid_query_parameter",
      success: false
    });
    expect(response.status).toBe(400);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid AI media asset signed access query parameters before opening PostgreSQL", async () => {
    const sessionProof = createWorkerSessionProof();
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_001/access?expiresInSeconds=59", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "invalid_query_parameter",
      success: false
    });
    expect(response.status).toBe(400);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid AI media asset signed access path parameters before opening PostgreSQL", async () => {
    const sessionProof = createWorkerSessionProof();
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media*asset/access", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "invalid_path_parameter",
      success: false
    });
    expect(response.status).toBe(400);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid AI media asset lifecycle path parameters before opening PostgreSQL", async () => {
    const sessionProof = createWorkerSessionProof();
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media*asset/quarantine", {
        body: JSON.stringify({ reason: "Moderation hold." }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "invalid_path_parameter",
      success: false
    });
    expect(response.status).toBe(400);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid AI media asset lifecycle bodies before opening PostgreSQL", async () => {
    const sessionProof = createWorkerSessionProof();
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_001/quarantine", {
        body: JSON.stringify({ reason: "", secret: "should-not-pass" }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "invalid_request_body",
      success: false
    });
    expect(response.status).toBe(400);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid AI job detail path parameters before opening PostgreSQL", async () => {
    const sessionProof = createWorkerSessionProof();
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs/bad,secret", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiJobsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "invalid_path_parameter",
      success: false
    });
    expect(response.status).toBe(400);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid AI outbox event status filters before opening PostgreSQL", async () => {
    const sessionProof = createWorkerSessionProof();
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events?status=deadletter", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiOutboxEventsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "invalid_query_parameter",
      success: false
    });
    expect(response.status).toBe(400);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before AI safety evaluations can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai-safety/evaluations", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiSafetyEvaluationsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before legal privacy reads can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/legal-privacy", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      legalPrivacyPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before LMS sync queue reads can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/lms-sync-queue", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      lmsSyncQueuePreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before incident queue reads can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/incidents", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      incidentQueuePreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before launch work-order queue reads can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/launch-work-orders", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      launchWorkOrderQueuePreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before review task queue reads can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/review-tasks", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      reviewTaskQueuePreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before AI operations evidence reads can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/operations-evidence", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiOperationsEvidencePreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid AI operations evidence filters before opening PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const sessionProof = createWorkerSessionProof();
    const response = await worker.fetch(
      new Request(
        "https://api.digentra.example/api/enterprise/ai/operations-evidence?category=bad&limit=101",
        {
          headers: {
            "X-Digentra-Session-Token": sessionProof.token,
            "X-Digentra-Tenant-Id": "tenant_northview"
          }
        }
      ),
      aiOperationsEvidencePreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "invalid_query_parameter",
      success: false
    });
    expect(response.status).toBe(400);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid AI model config filters before opening PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const sessionProof = createWorkerSessionProof();
    const response = await worker.fetch(
      new Request(
        "https://api.digentra.example/api/enterprise/ai/model-configs?providerKey=bad&modality=bad",
        {
          headers: {
            "X-Digentra-Session-Token": sessionProof.token,
            "X-Digentra-Tenant-Id": "tenant_northview"
          }
        }
      ),
      aiModelConfigsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "invalid_query_parameter",
      success: false
    });
    expect(response.status).toBe(400);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid AI provider observability windows before opening PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const sessionProof = createWorkerSessionProof();
    const response = await worker.fetch(
      new Request(
        "https://api.digentra.example/api/enterprise/ai/provider-observability?windowHours=721",
        {
          headers: {
            "X-Digentra-Session-Token": sessionProof.token,
            "X-Digentra-Tenant-Id": "tenant_northview"
          }
        }
      ),
      aiProviderObservabilityPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "invalid_query_parameter",
      success: false
    });
    expect(response.status).toBe(400);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires an explicit tenant header before issuing service-health SQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/service-health"),
      serviceHealthPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(response.status).toBe(400);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("reads service-health through Hyperdrive with tenant RLS context and no tenant cache headers", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })],
      rows: [
        {
          external_key: "svc_resources",
          payload: {
            category: "learning",
            checkedAt: "2026-06-25T09:00:00.000Z",
            evidence: ["Resource read model is within latency budget."],
            id: "svc_resources",
            latencyMs: 40,
            name: "Resource Read Model",
            ownerRole: "platform_ops",
            status: "operational",
            uptimePercent: 100
          },
          status: "operational",
          title: "Resource Read Model",
          updated_at: new Date("2026-06-25T09:00:00.000Z")
        },
        {
          external_key: "svc_ai_gateway",
          payload: {
            action: "Review provider failover queue before promotion.",
            category: "ai",
            checkedAt: "2026-06-25T09:05:00.000Z",
            evidence: ["Gemini latency is elevated in the last probe."],
            id: "svc_ai_gateway",
            latencyMs: 220,
            name: "AI Provider Gateway",
            ownerRole: "ai_ops",
            status: "degraded",
            uptimePercent: 98
          },
          status: "operational",
          title: "AI Provider Gateway",
          updated_at: new Date("2026-06-25T09:05:00.000Z")
        }
      ]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/service-health", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      serviceHealthPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      success: boolean;
      summary: {
        averageUptimePercent: number;
        checks: { id: string; status: string; tenantId: string }[];
        degraded: number;
        operational: number;
        p95LatencyMs: number;
        recommendedActions: string[];
        servicesTotal: number;
        status: string;
        tenantId: string;
      };
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.summary).toMatchObject({
      averageUptimePercent: 99,
      degraded: 1,
      operational: 1,
      p95LatencyMs: 220,
      servicesTotal: 2,
      status: "degraded",
      tenantId: "tenant_northview"
    });
    expect(body.summary.checks.map((check) => check.id)).toEqual([
      "svc_ai_gateway",
      "svc_resources"
    ]);
    expect(body.summary.checks.every((check) => check.tenantId === "tenant_northview")).toBe(true);
    expect(body.summary.recommendedActions).toEqual([
      "Review provider failover queue before promotion."
    ]);
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "enterprise.read"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_operational_records");
    expect(fakeClient.calls[4]?.text).toContain("record_type = 'service_health_check'");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads continuity through Hyperdrive with tenant RLS context and PostgreSQL session authority", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      continuityRows: [
        {
          external_key: "backup_daily",
          payload: {
            completedAt: "2026-06-25T08:20:00.000Z",
            encrypted: true,
            evidence: ["Encrypted backup manifest verified."],
            id: "backup_daily",
            recordCount: 1200,
            retentionUntil: "2026-09-25T08:20:00.000Z",
            rpoMinutes: 30,
            scope: "tenant_state",
            startedAt: "2026-06-25T08:00:00.000Z",
            status: "completed",
            storageRegion: "nyc3"
          },
          record_type: "continuity_backup",
          status: "completed",
          title: "Daily Backup",
          updated_at: new Date("2026-06-25T08:20:00.000Z")
        },
        {
          external_key: "restore_daily",
          payload: {
            backupRunId: "backup_daily",
            evidence: ["Restore drill evidence archived."],
            id: "restore_daily",
            recoveredRecords: 1200,
            rtoMinutes: 25,
            status: "passed",
            testedAt: "2026-06-25T09:00:00.000Z",
            validationSummary: "Restore validation passed."
          },
          record_type: "restore_drill",
          status: "passed",
          title: "Daily Restore Drill",
          updated_at: new Date("2026-06-25T09:00:00.000Z")
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/continuity", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      continuityPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      success: boolean;
      summary: {
        backupRuns: number;
        completedBackups: number;
        encryptedBackups: number;
        failedBackups: number;
        latestBackupAt?: string;
        latestRestoreDrillAt?: string;
        latestRestoreDrillStatus?: string;
        recommendedActions: string[];
        retainedBackups: number;
        rpoMinutes?: number;
        rtoMinutes?: number;
        status: string;
        tenantId: string;
      };
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.summary).toMatchObject({
      backupRuns: 1,
      completedBackups: 1,
      encryptedBackups: 1,
      failedBackups: 0,
      latestBackupAt: "2026-06-25T08:20:00.000Z",
      latestRestoreDrillAt: "2026-06-25T09:00:00.000Z",
      latestRestoreDrillStatus: "passed",
      retainedBackups: 1,
      rpoMinutes: 30,
      rtoMinutes: 25,
      status: "ready",
      tenantId: "tenant_northview"
    });
    expect(body.summary.recommendedActions).toEqual([]);
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "enterprise.read"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("record_type = ANY($2::text[])");
    expect(fakeClient.calls[4]?.values).toEqual([
      expectedTenantUuid,
      ["continuity_backup", "restore_drill"]
    ]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads support SLA through Hyperdrive with tenant RLS context and PostgreSQL session authority", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })],
      supportRows: [
        {
          external_key: "support_case_p2",
          payload: {
            action: "Confirm owner response before SLA expiry.",
            category: "technical",
            channel: "chat",
            createdAt: "2026-06-25T08:00:00.000Z",
            description: "LMS roster sync assistance requested.",
            evidence: ["Support case was assigned to launch support."],
            firstRespondedAt: "2026-06-25T08:15:00.000Z",
            firstResponseDueAt: "2026-06-25T12:00:00.000Z",
            id: "support_case_p2",
            ownerName: "Launch Support",
            ownerRole: "support_ops",
            priority: "p2",
            requesterName: "Northview Admin",
            requesterRole: "school_admin",
            resolutionDueAt: "2036-06-26T08:00:00.000Z",
            slaStatus: "due_soon",
            status: "open",
            title: "Roster sync support"
          },
          status: "open",
          title: "Roster sync support",
          updated_at: new Date("2026-06-25T08:15:00.000Z")
        },
        {
          external_key: "support_case_p3",
          payload: {
            category: "training",
            channel: "email",
            createdAt: "2026-06-25T07:00:00.000Z",
            description: "Teacher onboarding question.",
            evidence: ["Training response queued."],
            firstResponseDueAt: "2036-06-25T12:00:00.000Z",
            id: "support_case_p3",
            ownerRole: "customer_success",
            priority: "p3",
            requesterName: "Teacher Lead",
            requesterRole: "teacher",
            resolutionDueAt: "2036-06-26T12:00:00.000Z",
            slaStatus: "on_track",
            status: "open",
            title: "Teacher onboarding support"
          },
          status: "open",
          title: "Teacher onboarding support",
          updated_at: new Date("2026-06-25T07:00:00.000Z")
        },
        {
          external_key: "support_case_resolved",
          payload: {
            category: "content_quality",
            channel: "admin_portal",
            createdAt: "2026-06-25T06:00:00.000Z",
            description: "Worksheet quality fix completed.",
            evidence: ["Resolution evidence archived."],
            firstResponseDueAt: "2026-06-25T10:00:00.000Z",
            id: "support_case_resolved",
            ownerRole: "content_ops",
            priority: "p3",
            requesterName: "Curriculum Director",
            requesterRole: "school_admin",
            resolvedAt: "2026-06-25T09:30:00.000Z",
            resolutionDueAt: "2026-06-26T10:00:00.000Z",
            status: "resolved",
            title: "Worksheet issue"
          },
          status: "resolved",
          title: "Worksheet issue",
          updated_at: new Date("2026-06-25T09:30:00.000Z")
        }
      ]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/support-sla", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      supportSlaPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      success: boolean;
      summary: {
        active: number;
        averageFirstResponseMinutes?: number;
        breached: number;
        cases: { id: string; slaStatus?: string; tenantId: string }[];
        casesTotal: number;
        dueSoon: number;
        latestCaseAt?: string;
        p1: number;
        p2: number;
        recommendedActions: string[];
        resolved: number;
        status: string;
        tenantId: string;
      };
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.summary).toMatchObject({
      active: 2,
      averageFirstResponseMinutes: 15,
      breached: 0,
      casesTotal: 3,
      dueSoon: 1,
      latestCaseAt: "2026-06-25T08:00:00.000Z",
      p1: 0,
      p2: 1,
      resolved: 1,
      status: "needs_attention",
      tenantId: "tenant_northview"
    });
    expect(body.summary.cases.map((caseItem) => caseItem.id)).toEqual([
      "support_case_p2",
      "support_case_p3",
      "support_case_resolved"
    ]);
    expect(body.summary.cases.every((caseItem) => caseItem.tenantId === "tenant_northview")).toBe(true);
    expect(body.summary.cases.find((caseItem) => caseItem.id === "support_case_resolved")?.slaStatus)
      .toBe("resolved");
    expect(body.summary.recommendedActions).toEqual([
      "Confirm owners for support cases due within 24 hours.",
      "Review active P2 support cases during launch standup."
    ]);
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "enterprise.read"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("record_type = 'support_case'");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads accessibility through Hyperdrive with tenant RLS context and PostgreSQL session authority", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      accessibilityRows: [
        {
          external_key: "a11y_pdf",
          payload: {
            action: "Remediate PDF export tags before procurement review.",
            category: "pdf_accessibility",
            dueAt: "2026-06-30T00:00:00.000Z",
            evidence: ["PDF audit found missing structure tags."],
            id: "a11y_pdf",
            ownerRole: "content_ops",
            reviewedAt: "2026-06-25T09:00:00.000Z",
            standard: "WCAG 2.2 AA",
            status: "blocked",
            title: "PDF accessibility review"
          },
          status: "blocked",
          title: "PDF accessibility review",
          updated_at: new Date("2026-06-25T09:00:00.000Z")
        },
        {
          external_key: "a11y_keyboard",
          payload: {
            category: "keyboard_navigation",
            evidence: ["Keyboard walkthrough is scheduled."],
            id: "a11y_keyboard",
            ownerRole: "qa_ops",
            standard: "WCAG 2.2 AA",
            status: "needs_review",
            title: "Keyboard navigation"
          },
          status: "needs_review",
          title: "Keyboard navigation",
          updated_at: new Date("2026-06-25T08:30:00.000Z")
        },
        {
          external_key: "a11y_wcag",
          payload: {
            category: "wcag_ui",
            evidence: ["WCAG UI review passed."],
            id: "a11y_wcag",
            ownerRole: "design_ops",
            reviewedAt: "2026-06-25T08:00:00.000Z",
            standard: "WCAG 2.2 AA",
            status: "ready",
            title: "WCAG UI review"
          },
          status: "ready",
          title: "WCAG UI review",
          updated_at: new Date("2026-06-25T08:00:00.000Z")
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/accessibility", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      accessibilityPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      success: boolean;
      summary: {
        artifacts: { id: string; status: string; tenantId: string }[];
        artifactsTotal: number;
        blocked: number;
        latestReviewAt?: string;
        needsReview: number;
        ready: number;
        recommendedActions: string[];
        status: string;
        tenantId: string;
      };
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.summary).toMatchObject({
      artifactsTotal: 3,
      blocked: 1,
      latestReviewAt: "2026-06-25T09:00:00.000Z",
      needsReview: 1,
      ready: 1,
      status: "blocked",
      tenantId: "tenant_northview"
    });
    expect(body.summary.artifacts.map((artifact) => artifact.id)).toEqual([
      "a11y_pdf",
      "a11y_keyboard",
      "a11y_wcag"
    ]);
    expect(body.summary.artifacts.every((artifact) => artifact.tenantId === "tenant_northview")).toBe(true);
    expect(body.summary.recommendedActions).toEqual([
      "Resolve blocked accessibility artifacts before procurement review.",
      "Complete required accessibility evidence: keyboard_navigation, screen_reader, pdf_accessibility, print_accessibility.",
      "Complete pending accessibility reviews and attach evidence."
    ]);
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "enterprise.read"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("record_type = 'accessibility_artifact'");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads analytics through Hyperdrive with digest verification and PostgreSQL session authority", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const analyticsPayload = {
      activeStudents: 360,
      activeTeachers: 18,
      approvalQueueCount: 7,
      averageGenerationSeconds: 11.5,
      byResourceType: [
        { count: 90, resourceType: "worksheet" },
        { count: 54, resourceType: "quiz" }
      ],
      pdfExportsThisMonth: 42,
      resourcesGeneratedThisMonth: 144
    };
    const fakeClient = fakePostgresClient({
      analyticsRows: [
        sealedAnalyticsRow({
          payload: analyticsPayload
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/analytics", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      analyticsPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      analytics: {
        activeStudents: number;
        activeTeachers: number;
        approvalQueueCount: number;
        averageGenerationSeconds: number;
        byResourceType: { count: number; resourceType: string }[];
        pdfExportsThisMonth: number;
        resourcesGeneratedThisMonth: number;
      };
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body).toEqual({
      analytics: analyticsPayload,
      success: true
    });
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "analytics.read"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("record_type = 'analytics_snapshot'");
    expect(fakeClient.calls[4]?.text).toContain("payload_sha256");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads generated resources through Hyperdrive with tenant RLS and PostgreSQL session authority", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      resourceRows: [
        generatedResourceRow({
          content: {
            questions: [
              {
                answer: "Condensation",
                prompt: "Which process forms clouds?"
              }
            ],
            sections: [
              {
                body: "Students trace water as it changes state.",
                title: "Water cycle lab"
              }
            ],
            source: "runtime:generation"
          }
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/resources/generated?limit=1", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      generatedResourcesPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      resources: {
        createdAt: string;
        governance?: Record<string, unknown>;
        id: string;
        input: Record<string, unknown>;
        questions?: Record<string, unknown>[];
        sections: Record<string, unknown>[];
        title: string;
      }[];
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body).toEqual({
      resources: [
        {
          createdAt: "2026-06-25T10:30:00.000Z",
          governance: {
            riskLevel: "low",
            status: "cleared"
          },
          gradeLevel: "Grade 5",
          id: "resource_runtime_generation_001",
          input: {
            gradeLevel: "Grade 5",
            includeAnswerKey: true,
            questionCount: 8,
            resourceType: "worksheet",
            subject: "science",
            topic: "Water cycle worksheet"
          },
          questions: [
            {
              answer: "Condensation",
              prompt: "Which process forms clouds?"
            }
          ],
          resourceType: "worksheet",
          sections: [
            {
              body: "Students trace water as it changes state.",
              title: "Water cycle lab"
            }
          ],
          subject: "science",
          title: "Water cycle worksheet"
        }
      ],
      success: true
    });
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "resource.generate"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_resources resources");
    expect(fakeClient.calls[4]?.text).toContain("content->>'source' = 'runtime:generation'");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid, 1]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads usage reports through Hyperdrive with tenant RLS, period filters, digest verification, and PostgreSQL session authority", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const periodStart = "2026-06-01T00:00:00.000Z";
    const periodEnd = "2026-06-25T00:00:00.000Z";
    const periodValues = [expectedTenantUuid, periodStart, periodEnd];
    const sessionProof = createWorkerSessionProof();
    const analyticsPayload = {
      activeStudents: 360,
      activeTeachers: 18,
      approvalQueueCount: 7,
      averageGenerationSeconds: 11.5,
      byResourceType: [
        { count: 90, resourceType: "worksheet" },
        { count: 54, resourceType: "quiz" }
      ],
      pdfExportsThisMonth: 42,
      resourcesGeneratedThisMonth: 144
    };
    const planUsagePayload = {
      activeTeacherSeats: 18,
      billingStatus: "active",
      invitedTeacherSeats: 2,
      organizationUsage: [
        {
          organizationUnitId: "org_northview_high",
          organizationUnitName: "Northview High",
          studentLimit: 1000,
          studentsUsed: 240,
          teacherSeatLimit: 40,
          teacherSeatsUsed: 12
        }
      ],
      plan: "district",
      studentLimit: 2500,
      studentsUsed: 360,
      teacherSeatLimit: 120,
      teacherSeatsUsed: 20,
      tenantId: "tenant_northview",
      updatedAt: "2026-06-25T09:00:00.000Z"
    };
    const planLimitPayload = {
      createdAt: "2026-06-24T10:00:00.000Z",
      currentValue: 2501,
      id: "plan_limit_001",
      limitValue: 2500,
      message: "Student limit reached.",
      metric: "students",
      status: "blocked",
      tenantId: "tenant_northview"
    };
    const policyViolationPayload = {
      action: "resource.generate",
      actorId: "user_admin",
      actorName: "Admin User",
      createdAt: "2026-06-24T11:00:00.000Z",
      decisionId: "decision_001",
      entityId: "resource_001",
      entityType: "resource",
      id: "policy_violation_001",
      reasons: ["PII policy violation."],
      severity: "critical",
      status: "open",
      tenantId: "tenant_northview"
    };
    const fakeClient = fakePostgresClient({
      analyticsRows: [
        sealedAnalyticsRow({
          payload: analyticsPayload
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })],
      usageReportAuditActionActivityRows: [
        { count: 2, label: "report.export.completed" },
        { count: 1, label: "resource.generated" }
      ],
      usageReportAuditCountRows: [{ audit_events: 3 }],
      usageReportAuditRoleActivityRows: [{ count: 3, label: "owner" }],
      usageReportBlockedPlanEventsCountRows: [{ blocked_plan_events: 1 }],
      usageReportPlanLimitRows: [
        sealedUsageOperationalRow({
          externalKey: "plan_limit_001",
          payload: planLimitPayload,
          recordType: "plan_limit_event",
          status: "blocked"
        })
      ],
      usageReportPlanUsageRows: [
        sealedUsageOperationalRow({
          externalKey: "plan_usage_snapshot",
          payload: planUsagePayload,
          recordType: "plan_usage_snapshot"
        })
      ],
      usageReportPolicyViolationCountRows: [{ open_policy_violations: 1 }],
      usageReportPolicyViolationRows: [
        sealedUsageOperationalRow({
          externalKey: "policy_violation_001",
          payload: policyViolationPayload,
          recordType: "policy_violation",
          severity: "critical",
          status: "open"
        })
      ],
      usageReportRecentAuditRows: [
        sealedAuditRow({
          action: "report.export.completed",
          createdAt: "2026-06-24T12:00:00.000Z",
          entityType: "report_export",
          externalKey: "audit_usage_001",
          previousHash: "GENESIS"
        })
      ]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request(
        `https://api.digentra.example/api/enterprise/reports/usage?periodStart=${encodeURIComponent(periodStart)}&periodEnd=${encodeURIComponent(periodEnd)}`,
        {
          headers: {
            "X-Digentra-Session-Token": sessionProof.token,
            "X-Digentra-Tenant-Id": "tenant_northview"
          }
        }
      ),
      usageReportPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      report: {
        actionActivity: { count: number; label: string }[];
        capacity: typeof planUsagePayload;
        periodEnd: string;
        periodStart: string;
        recentAudit: { id: string; tenantId: string }[];
        recentLimitEvents: { id: string; status: string; tenantId: string }[];
        recentPolicyViolations: { id: string; severity: string; status: string; tenantId: string }[];
        resourceMix: { count: number; resourceType: string }[];
        roleActivity: { count: number; label: string }[];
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
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.report).toMatchObject({
      actionActivity: [
        { count: 2, label: "report.export.completed" },
        { count: 1, label: "resource.generated" }
      ],
      capacity: {
        ...planUsagePayload,
        tenantId: "tenant_northview"
      },
      periodEnd,
      periodStart,
      resourceMix: analyticsPayload.byResourceType,
      roleActivity: [{ count: 3, label: "owner" }],
      summary: {
        activeStudents: 360,
        activeTeachers: 18,
        approvalQueueCount: 7,
        auditEvents: 3,
        averageGenerationSeconds: 11.5,
        blockedPlanEvents: 1,
        openPolicyViolations: 1,
        pdfExports: 42,
        resourcesGenerated: 144
      },
      tenantId: "tenant_northview"
    });
    expect(body.report.recentAudit).toEqual([
      expect.objectContaining({
        id: "audit_usage_001",
        tenantId: "tenant_northview"
      })
    ]);
    expect(body.report.recentLimitEvents).toEqual([
      expect.objectContaining({
        id: "plan_limit_001",
        status: "blocked",
        tenantId: "tenant_northview"
      })
    ]);
    expect(body.report.recentPolicyViolations).toEqual([
      expect.objectContaining({
        id: "policy_violation_001",
        severity: "critical",
        status: "open",
        tenantId: "tenant_northview"
      })
    ]);
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "analytics.read"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("record_type = 'analytics_snapshot'");
    expect(fakeClient.calls[5]?.text).toContain("record_type = 'plan_usage_snapshot'");
    expect(fakeClient.calls[6]?.text).toContain("COUNT(*)::int AS audit_events");
    expect(fakeClient.calls[6]?.values).toEqual(periodValues);
    expect(fakeClient.calls[7]?.text).toContain("GROUP BY audit.action");
    expect(fakeClient.calls[7]?.values).toEqual(periodValues);
    expect(fakeClient.calls[8]?.text).toContain("WITH audit_roles AS");
    expect(fakeClient.calls[8]?.values).toEqual(periodValues);
    expect(fakeClient.calls[9]?.text).toContain("FROM enterprise_audit_log audit");
    expect(fakeClient.calls[9]?.values).toEqual(periodValues);
    expect(fakeClient.calls[10]?.text).toContain("COUNT(*)::int AS blocked_plan_events");
    expect(fakeClient.calls[10]?.values).toEqual(periodValues);
    expect(fakeClient.calls[11]?.text).toContain("record_type = 'plan_limit_event'");
    expect(fakeClient.calls[11]?.values).toEqual(periodValues);
    expect(fakeClient.calls[12]?.text).toContain("COUNT(*)::int AS open_policy_violations");
    expect(fakeClient.calls[12]?.values).toEqual(periodValues);
    expect(fakeClient.calls[13]?.text).toContain("record_type = 'policy_violation'");
    expect(fakeClient.calls[13]?.values).toEqual(periodValues);
    expect(fakeClient.calls[14]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads audit-log integrity through Hyperdrive with tenant RLS context and audit permission", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const firstAudit = sealedAuditRow({
      action: "tenant.created",
      createdAt: "2026-06-25T08:00:00.000Z",
      entityId: "tenant_northview",
      entityType: "enterprise_tenant",
      externalKey: "audit_001",
      metadata: { sequence: 1 },
      previousHash: "GENESIS",
      requestId: "request_001"
    });
    const secondAudit = sealedAuditRow({
      action: "policy.updated",
      createdAt: "2026-06-25T09:00:00.000Z",
      entityId: "policy_ai",
      entityType: "enterprise_policy",
      externalKey: "audit_002",
      metadata: { sequence: 2 },
      previousHash: String(firstAudit.hash),
      requestId: "request_002"
    });
    const fakeClient = fakePostgresClient({
      auditLogIntegrityRows: [secondAudit, firstAudit],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["owner"] })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/audit-log/integrity", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      auditLogIntegrityPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      integrity: {
        latestHash?: string;
        sealedEntries: number;
        totalEntries: number;
        valid: boolean;
      };
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.integrity).toMatchObject({
      latestHash: secondAudit.hash,
      sealedEntries: 2,
      totalEntries: 2,
      valid: true
    });
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([expectedTenantUuid, ["owner"], "audit.read"]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_audit_log audit");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads audit-log entries through Hyperdrive with tenant RLS context and audit permission", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const firstAudit = sealedAuditRow({
      action: "tenant.created",
      createdAt: "2026-06-25T08:00:00.000Z",
      entityId: "tenant_northview",
      entityType: "enterprise_tenant",
      externalKey: "audit_001",
      metadata: { sequence: 1 },
      previousHash: "GENESIS",
      requestId: "request_001"
    });
    const secondAudit = sealedAuditRow({
      action: "policy.updated",
      createdAt: "2026-06-25T09:00:00.000Z",
      entityId: "policy_ai",
      entityType: "enterprise_policy",
      externalKey: "audit_002",
      metadata: { sequence: 2 },
      previousHash: String(firstAudit.hash),
      requestId: "request_002"
    });
    const fakeClient = fakePostgresClient({
      auditLogRows: [secondAudit, firstAudit],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["owner"] })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/audit-log", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      auditLogPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      auditLog: {
        action: string;
        actorId: string;
        createdAt: string;
        hash?: string;
        id: string;
        metadata?: Record<string, unknown>;
        previousHash?: string;
        tenantId: string;
      }[];
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.auditLog).toHaveLength(2);
    expect(body.auditLog[0]).toMatchObject({
      action: "policy.updated",
      actorId: "user_admin",
      id: "audit_002",
      metadata: { sequence: 2 },
      previousHash: firstAudit.hash,
      tenantId: "tenant_northview"
    });
    expect(body.auditLog[1]).toMatchObject({
      action: "tenant.created",
      id: "audit_001",
      previousHash: "GENESIS",
      tenantId: "tenant_northview"
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([expectedTenantUuid, ["owner"], "audit.read"]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_audit_log audit");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads AI budget through Hyperdrive with tenant RLS context and PostgreSQL session authority", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const now = new Date();
    const periodStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
      .toISOString()
      .slice(0, 10);
    const periodEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1))
      .toISOString()
      .slice(0, 10);
    const fakeClient = fakePostgresClient({
      aiBudgetCostPolicyRows: [
        {
          cost_policy: {
            monthlyBudgetCents: "2500.0000"
          }
        },
        {
          cost_policy: {
            tenantMonthlyBudgetCents: 3000
          }
        }
      ],
      aiBudgetUsageRows: [
        {
          reserved_cents: "300.25",
          used_cents: "1250.5"
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/budget", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiBudgetPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      budget: {
        budgetAvailableCents: number;
        budgetLimitCents: number;
        budgetReservedCents: number;
        budgetUsedCents: number;
        periodEnd: string;
        periodStart: string;
      };
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body).toEqual({
      budget: {
        budgetAvailableCents: 1449.25,
        budgetLimitCents: 3000,
        budgetReservedCents: 300.25,
        budgetUsedCents: 1250.5,
        periodEnd,
        periodStart
      },
      success: true
    });
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "security.manage"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_ai_budget_ledger");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid, periodStart, periodEnd]);
    expect(fakeClient.calls[5]?.text).toContain("FROM enterprise_ai_model_configs");
    expect(fakeClient.calls[5]?.text).toContain("cost_policy");
    expect(fakeClient.calls[5]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[6]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads AI model configs through Hyperdrive with tenant RLS context and enterprise read permission", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiModelConfigRows: [
        {
          capabilities: {
            maxOutputTokens: 8192,
            textGeneration: true
          },
          cost_policy: {
            estimatedCostCents: "2.5000",
            monthlyBudgetCents: 250000
          },
          created_at: new Date("2026-06-25T08:00:00.000Z"),
          display_name: "Gemini 3.5 Flash",
          id: "model_config_google_gemini_35_flash",
          modality: "text",
          model_id: "gemini-3.5-flash",
          provider_key: "google",
          safety_policy: {
            providerLatencySlaMs: 60000,
            requireHumanReviewForHighRisk: true
          },
          status: "approved",
          tenant_external_key: "tenant_northview",
          updated_at: "2026-06-25T09:00:00.000Z"
        },
        {
          capabilities: {
            fallbackOnly: true
          },
          cost_policy: {},
          created_at: "2026-06-25T08:30:00.000Z",
          display_name: "Global Gemini Text Fallback",
          id: "model_config_global_google_text",
          modality: "text",
          model_id: "gemini-3.5-flash-lite",
          provider_key: "google",
          safety_policy: {},
          status: "sandbox",
          tenant_external_key: null,
          updated_at: "2026-06-25T09:30:00.000Z"
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request(
        "https://api.digentra.example/api/enterprise/ai/model-configs?providerKey=google&modality=text",
        {
          headers: {
            "X-Digentra-Session-Token": sessionProof.token,
            "X-Digentra-Tenant-Id": "tenant_northview"
          }
        }
      ),
      aiModelConfigsPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      modelConfigs: {
        costPolicy: Record<string, unknown>;
        id: string;
        modality: string;
        providerKey: string;
        safetyPolicy: Record<string, unknown>;
        status: string;
        tenantId?: string;
      }[];
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.modelConfigs.map((config) => config.id)).toEqual([
      "model_config_google_gemini_35_flash",
      "model_config_global_google_text"
    ]);
    expect(body.modelConfigs[0]).toMatchObject({
      costPolicy: {
        estimatedCostCents: "2.5000",
        monthlyBudgetCents: 250000
      },
      modality: "text",
      providerKey: "google",
      safetyPolicy: {
        providerLatencySlaMs: 60000,
        requireHumanReviewForHighRisk: true
      },
      status: "approved",
      tenantId: "tenant_northview"
    });
    expect(body.modelConfigs[1]?.tenantId).toBeUndefined();
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "enterprise.read"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_ai_model_configs");
    expect(fakeClient.calls[4]?.text).toContain("configs.provider_key");
    expect(fakeClient.calls[4]?.text).toContain("configs.modality");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid, "google", "text"]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads AI provider observability through Hyperdrive with tenant RLS context and security permission", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiModelConfigRows: [
        {
          capabilities: {
            maxTokens: 8192
          },
          cost_policy: {
            costAnomalyMultiplier: 2,
            estimatedCostCents: 3
          },
          created_at: new Date("2026-06-25T08:00:00.000Z"),
          display_name: "Gemini 3.5 Flash",
          id: "model_config_google_gemini_35_flash",
          modality: "text",
          model_id: "gemini-3.5-flash",
          provider_key: "google",
          safety_policy: {
            providerFailureRateThreshold: 0.2,
            providerLatencySlaMs: 1000,
            providerMinimumSampleSize: 2
          },
          status: "approved",
          tenant_external_key: "tenant_northview",
          updated_at: "2026-06-25T09:00:00.000Z"
        }
      ],
      aiProviderObservabilityJobRows: [
        {
          completed_at: new Date("2026-06-25T11:00:00.000Z"),
          cost_cents: "12.0000",
          created_at: new Date("2026-06-25T10:59:00.000Z"),
          error_message: null,
          external_gateway_request_id: "gw_req_1",
          external_request_id: "provider_req_1",
          id: "job_cost_anomaly",
          input: {
            prompt: "Create a fractions worksheet."
          },
          latency_ms: 1500,
          metadata: {
            aiBudget: {
              estimatedCostCents: 3
            },
            modality: "text"
          },
          model_id: "gemini-3.5-flash",
          output: {
            resourceId: "resource_001"
          },
          prompt_hash: "prompt_hash_1",
          provider_key: "google",
          requested_by_external_key: "user_teacher",
          status: "succeeded",
          tenant_external_key: "tenant_northview",
          updated_at: new Date("2026-06-25T11:00:01.000Z")
        },
        {
          completed_at: new Date("2026-06-25T10:58:00.000Z"),
          cost_cents: 2,
          created_at: new Date("2026-06-25T10:57:00.000Z"),
          error_message: "Provider returned a retryable 500.",
          external_gateway_request_id: null,
          external_request_id: null,
          id: "job_failed",
          input: {},
          latency_ms: 900,
          metadata: {
            modality: "text"
          },
          model_id: "gemini-3.5-flash",
          output: null,
          prompt_hash: "prompt_hash_2",
          provider_key: "google",
          requested_by_external_key: "user_teacher",
          status: "failed",
          tenant_external_key: "tenant_northview",
          updated_at: new Date("2026-06-25T10:58:01.000Z")
        },
        {
          completed_at: new Date("2026-06-25T10:56:00.000Z"),
          cost_cents: 2,
          created_at: new Date("2026-06-25T10:55:00.000Z"),
          error_message: null,
          external_gateway_request_id: null,
          external_request_id: null,
          id: "job_success_two",
          input: {},
          latency_ms: 800,
          metadata: {
            modality: "text"
          },
          model_id: "gemini-3.5-flash",
          output: {},
          prompt_hash: null,
          provider_key: "google",
          requested_by_external_key: null,
          status: "succeeded",
          tenant_external_key: "tenant_northview",
          updated_at: new Date("2026-06-25T10:56:01.000Z")
        },
        {
          completed_at: new Date("2026-06-25T10:54:00.000Z"),
          cost_cents: 1,
          created_at: new Date("2026-06-25T10:53:00.000Z"),
          error_message: null,
          external_gateway_request_id: null,
          external_request_id: null,
          id: "job_success_three",
          input: {},
          latency_ms: 700,
          metadata: {
            modality: "text"
          },
          model_id: "gemini-3.5-flash",
          output: {},
          prompt_hash: null,
          provider_key: "google",
          requested_by_external_key: null,
          status: "succeeded",
          tenant_external_key: "tenant_northview",
          updated_at: new Date("2026-06-25T10:54:01.000Z")
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request(
        "https://api.digentra.example/api/enterprise/ai/provider-observability?windowHours=48",
        {
          headers: {
            "X-Digentra-Session-Token": sessionProof.token,
            "X-Digentra-Tenant-Id": "tenant_northview"
          }
        }
      ),
      aiProviderObservabilityPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      observability: {
        costAnomalies: {
          jobId: string;
          ratio: number;
          severity: string;
        }[];
        recommendations: string[];
        slaMetrics: {
          completedJobs: number;
          failedJobs: number;
          failureRate: number;
          latencySlaMs: number;
          modelId: string;
          p95LatencyMs: number;
          providerKey: string;
          status: string;
          succeededJobs: number;
          totalCostCents: number;
          windowHours: number;
        }[];
        windowHours: number;
      };
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.observability.windowHours).toBe(48);
    expect(body.observability.slaMetrics).toEqual([
      expect.objectContaining({
        completedJobs: 4,
        failedJobs: 1,
        failureRate: 0.25,
        latencySlaMs: 1000,
        modelId: "gemini-3.5-flash",
        p95LatencyMs: 1500,
        providerKey: "google",
        status: "breached",
        succeededJobs: 3,
        totalCostCents: 17,
        windowHours: 48
      })
    ]);
    expect(body.observability.costAnomalies).toEqual([
      expect.objectContaining({
        jobId: "job_cost_anomaly",
        ratio: 4,
        severity: "critical"
      })
    ]);
    expect(body.observability.recommendations).toEqual([
      "Review google/gemini-3.5-flash SLA breach before approving additional production traffic.",
      "Investigate google/gemini-3.5-flash job job_cost_anomaly cost variance (4x expected)."
    ]);
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "security.manage"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_ai_generation_jobs");
    expect(fakeClient.calls[4]?.text).toContain(
      "jobs.created_at >= now() - ($2::int * interval '1 hour')"
    );
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid, 48]);
    expect(fakeClient.calls[5]?.text).toContain("FROM enterprise_ai_model_configs");
    expect(fakeClient.calls[5]?.values).toEqual([expectedTenantUuid, null, null]);
    expect(fakeClient.calls[6]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads AI evaluation regressions through Hyperdrive with tenant RLS context and security permission", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiSafetyEvaluationRows: [
        {
          completed_at: new Date("2026-06-25T11:00:00.000Z"),
          created_at: new Date("2026-06-25T10:59:00.000Z"),
          external_key: "eval_blocked",
          id: "job_blocked",
          input: {
            sourceTopic: "Fractions"
          },
          output: {
            flags: [
              {
                code: "ai_safety.high_risk",
                message: "The generated resource requires human review before release.",
                severity: "critical"
              }
            ],
            gradeLevel: "Grade 5",
            inputFingerprint: "fingerprint_blocked",
            promptPolicyVersion: "digentra-resource-policy-2026-06",
            resourceId: "resource_blocked",
            resourceTitle: "Fractions intervention",
            resourceType: "worksheet",
            riskLevel: "high",
            sourceTopic: "Fractions",
            status: "blocked",
            subject: "Mathematics",
            teacherReviewRequired: true
          },
          prompt_hash: "fingerprint_blocked",
          provider_key: "openai",
          requester_external_key: "user_reviewer",
          requester_name: "Curriculum Reviewer",
          requested_by_user_id: "uuid_user_reviewer"
        },
        {
          completed_at: new Date("2026-06-25T10:30:00.000Z"),
          created_at: new Date("2026-06-25T10:29:00.000Z"),
          external_key: "eval_review_demo",
          id: "job_review_demo",
          input: {
            sourceTopic: "Textbook excerpt"
          },
          output: {
            flags: [
              {
                code: "copyright.permission_review",
                message: "Confirm permission before classroom distribution.",
                severity: "warning"
              }
            ],
            gradeLevel: "Grade 6",
            inputFingerprint: "fingerprint_review",
            promptPolicyVersion: "digentra-resource-policy-2026-06",
            resourceId: "resource_review",
            resourceTitle: "Source text practice",
            resourceType: "quiz",
            riskLevel: "medium",
            sourceTopic: "Textbook excerpt",
            status: "needs_review",
            subject: "English / Language Arts",
            teacherReviewRequired: false
          },
          prompt_hash: "unused_review_hash",
          provider_key: "demo",
          requester_external_key: "user_teacher",
          requester_name: "Teacher Lead",
          requested_by_user_id: "uuid_user_teacher"
        },
        {
          completed_at: new Date("2026-06-25T10:00:00.000Z"),
          created_at: new Date("2026-06-25T09:59:00.000Z"),
          external_key: "eval_cleared",
          id: "job_cleared",
          input: {
            sourceTopic: "The water cycle"
          },
          output: {
            flags: [],
            gradeLevel: "Grade 4",
            inputFingerprint: "fingerprint_cleared",
            promptPolicyVersion: "digentra-resource-policy-2026-06",
            resourceId: "resource_cleared",
            resourceTitle: "The Water Cycle",
            resourceType: "worksheet",
            riskLevel: "low",
            sourceTopic: "The water cycle",
            status: "cleared",
            subject: "Science",
            teacherReviewRequired: false
          },
          prompt_hash: "unused_cleared_hash",
          provider_key: "google",
          requester_external_key: null,
          requester_name: null,
          requested_by_user_id: null
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/evaluation-regressions", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiEvaluationRegressionsPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      report: {
        cases: { actualValue: number | string; id: string; status: string }[];
        failed: number;
        passed: number;
        recommendations: string[];
        status: string;
        tenantId: string;
        total: number;
        warnings: number;
      };
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.report).toMatchObject({
      failed: 3,
      passed: 3,
      status: "failed",
      tenantId: "tenant_northview",
      total: 7,
      warnings: 1
    });
    expect(body.report.cases).toEqual([
      expect.objectContaining({ actualValue: 3, id: "ai-eval-ledger-present", status: "passed" }),
      expect.objectContaining({ actualValue: 0, id: "ai-eval-policy-metadata", status: "passed" }),
      expect.objectContaining({ actualValue: 1, id: "ai-eval-no-blocked-high-risk", status: "failed" }),
      expect.objectContaining({ actualValue: 1, id: "ai-eval-review-queue-empty", status: "warning" }),
      expect.objectContaining({ actualValue: 1, id: "ai-eval-teacher-review-boundary", status: "failed" }),
      expect.objectContaining({ actualValue: 1, id: "ai-eval-no-demo-provider", status: "failed" }),
      expect.objectContaining({
        actualValue: 1,
        id: "ai-eval-policy-version-consistency",
        status: "passed"
      })
    ]);
    expect(body.report.recommendations).toEqual([
      "Run AI safety hardening and curriculum review before approving production generation traffic.",
      "Keep launch blocked until teacher or curriculum review clears the evaluation queue.",
      "Restore teacher review requirements for every non-cleared generated resource.",
      "Regenerate production regression evidence through governed OpenAI or fal.ai provider paths."
    ]);
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "security.manage"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_ai_generation_jobs");
    expect(fakeClient.calls[4]?.text).toContain("metadata ? 'aiSafetyEvaluationId'");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads AI policy decisions through Hyperdrive with tenant RLS context and security permission", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiPolicyDecisionRows: [
        {
          actor_external_key: "user_admin",
          actor_name: "Admin Lead",
          actor_user_id: "uuid_user_admin",
          action: "resource.generate",
          context: {
            allowed: true,
            entityId: "resource_fraction_intervention",
            entityType: "resource",
            requestId: "req_policy_allow",
            requiresApproval: false,
            ruleIds: ["rule_ai_budget"]
          },
          created_at: new Date("2026-06-25T12:00:00.000Z"),
          effect: "allow",
          external_key: "policy_decision_allow",
          id: "uuid_policy_decision_allow",
          reasons: ["Approved model and budget controls passed."]
        },
        {
          actor_external_key: null,
          actor_name: null,
          actor_user_id: null,
          action: "resource.generate",
          context: {
            allowed: false,
            entityId: "resource_review_needed",
            entityType: "resource",
            legacyActorId: "user_curriculum_lead",
            legacyDecision: {
              actorName: "Curriculum Lead"
            },
            requestId: "req_policy_review",
            requiresApproval: true,
            ruleIds: ["rule_ai_review"]
          },
          created_at: new Date("2026-06-25T11:30:00.000Z"),
          effect: "require_approval",
          external_key: "policy_decision_review",
          id: "uuid_policy_decision_review",
          reasons: ["Generated resource requires curriculum review."]
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/policy-decisions?limit=2", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiPolicyDecisionsPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      policyDecisions: {
        actorId: string;
        actorName: string;
        allowed: boolean;
        effect: string;
        id: string;
        reasons: string[];
        requiresApproval: boolean;
        tenantId: string;
      }[];
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body).toEqual({
      policyDecisions: [
        expect.objectContaining({
          actorId: "user_admin",
          actorName: "Admin Lead",
          allowed: true,
          effect: "allow",
          id: "policy_decision_allow",
          reasons: ["Approved model and budget controls passed."],
          requiresApproval: false,
          tenantId: "tenant_northview"
        }),
        expect.objectContaining({
          actorId: "user_curriculum_lead",
          actorName: "Curriculum Lead",
          allowed: false,
          effect: "require_approval",
          id: "policy_decision_review",
          reasons: ["Generated resource requires curriculum review."],
          requiresApproval: true,
          tenantId: "tenant_northview"
        })
      ],
      success: true
    });
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "security.manage"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_policy_decisions");
    expect(fakeClient.calls[4]?.text).toContain("decisions.action = 'resource.generate'");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid, 2]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads AI provider credentials through Hyperdrive with tenant RLS context and redacted secret refs", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const rawSecretRef = "vault://openai/raw-provider-secret-ref";
    const expectedSecretPreview = `vault:configured:${createHash("sha256")
      .update(rawSecretRef, "utf8")
      .digest("hex")
      .slice(0, 12)}`;
    const fakeClient = fakePostgresClient({
      aiProviderCredentialRows: [
        {
          allowed_modalities: ["text", "image"],
          created_at: new Date("2026-06-25T09:00:00.000Z"),
          credential_type: "external_vault",
          disabled_at: null,
          display_name: "OpenAI Production Vault",
          external_key: "openai-prod",
          id: "uuid_credential_openai",
          last_used_at: new Date("2026-06-25T10:00:00.000Z"),
          metadata: {
            credentialRotation: {
              rotatedAt: "2026-06-24T10:00:00.000Z",
              rotatedFromCredentialId: "uuid_credential_old",
              rotationDueAt: "2026-09-24T10:00:00.000Z",
              rotationReason: "scheduled_rotation"
            },
            operatorSecretNote: "raw-secret-note-must-not-leak"
          },
          provider_key: "openai",
          rotated_at: new Date("2026-06-24T10:00:00.000Z"),
          rotated_from_credential_id: "uuid_credential_old",
          rotation_due_at: new Date("2026-09-24T10:00:00.000Z"),
          rotation_reason: "scheduled_rotation",
          secret_ref: rawSecretRef,
          status: "active",
          tenant_external_key: "tenant_northview",
          updated_at: new Date("2026-06-25T10:15:00.000Z")
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/provider-credentials", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiProviderCredentialsPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      providerCredentials: Record<string, unknown>[];
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.providerCredentials).toEqual([
      expect.objectContaining({
        allowedModalities: ["text", "image"],
        credentialType: "external_vault",
        displayName: "OpenAI Production Vault",
        externalKey: "openai-prod",
        id: "uuid_credential_openai",
        providerKey: "openai",
        rotatedFromCredentialId: "uuid_credential_old",
        rotationReason: "scheduled_rotation",
        secretRef: expectedSecretPreview,
        status: "active",
        tenantId: "tenant_northview"
      })
    ]);
    expect(body.providerCredentials[0]?.metadata).toEqual({
      credentialRotation: expect.objectContaining({
        rotatedAt: "2026-06-24T10:00:00.000Z",
        rotatedFromCredentialId: "uuid_credential_old",
        rotationDueAt: "2026-09-24T10:00:00.000Z",
        rotationReason: "scheduled_rotation"
      })
    });
    expect(JSON.stringify(body)).not.toContain(rawSecretRef);
    expect(JSON.stringify(body)).not.toContain("raw-provider-secret-ref");
    expect(JSON.stringify(body)).not.toContain("raw-secret-note-must-not-leak");
    expect(JSON.stringify(body)).not.toContain("secretHash");
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "security.manage"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_ai_provider_credentials");
    expect(fakeClient.calls[4]?.text).not.toContain("secret_hash");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads AI outbox events through Hyperdrive with tenant RLS context and security permission", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiOutboxEventRows: [
        aiOutboxEventRow({
          attempts: 3,
          id: "outbox_failed_001",
          lastAttemptedAt: "2026-06-25T09:10:00.000Z",
          lastError: "Webhook destination returned 503.",
          payload: {
            jobId: "job_ai_generation_001",
            providerKey: "fal",
            status: "failed"
          },
          status: "failed"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events?status=failed&limit=1", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiOutboxEventsPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      outboxEvents: Record<string, unknown>[];
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body).toEqual({
      outboxEvents: [
        expect.objectContaining({
          aggregateId: "job_ai_generation_001",
          aggregateType: "enterprise_ai_generation_job",
          attempts: 3,
          eventType: "enterprise.ai.job.completed",
          id: "outbox_failed_001",
          lastAttemptedAt: "2026-06-25T09:10:00.000Z",
          lastError: "Webhook destination returned 503.",
          payload: {
            jobId: "job_ai_generation_001",
            providerKey: "fal",
            status: "failed"
          },
          status: "failed",
          tenantId: "tenant_northview"
        })
      ],
      success: true
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "security.manage"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_outbox_events events");
    expect(fakeClient.calls[4]?.text).toContain("events.status = $2");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid, "failed", 1]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("keeps Worker AI outbox claim disabled by default in production config", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events/claim", {
        body: JSON.stringify({ limit: 1 }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      env,
      context()
    );
    const body = await response.json() as { error: string; success: boolean };

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "worker_ai_outbox_claim_write_model_route_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid Worker AI outbox claim bodies before opening PostgreSQL", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events/claim", {
        body: JSON.stringify({
          limit: 500,
          unsafe: true
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiOutboxClaimPreviewEnv(),
      context()
    );
    const body = await response.json() as { error: string; success: boolean };

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_request_body",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("claims AI outbox events through Hyperdrive with tenant RLS context and security permission", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiOutboxClaimRows: [
        aiOutboxEventRow({
          attempts: 1,
          eventType: "ai.generation.queued",
          id: "outbox_ai_generation_queued_001",
          lastAttemptedAt: "2026-06-25T09:12:00.000Z",
          payload: {
            jobId: "job_ai_generation_001",
            providerKey: "fal",
            status: "queued"
          },
          status: "processing"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events/claim", {
        body: JSON.stringify({
          limit: 2,
          staleProcessingSeconds: 60
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiOutboxClaimPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      outboxEvents: Record<string, unknown>[];
      success: boolean;
    };

    expect(response.status).toBe(202);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body).toEqual({
      outboxEvents: [
        expect.objectContaining({
          attempts: 1,
          eventType: "ai.generation.queued",
          id: "outbox_ai_generation_queued_001",
          lastAttemptedAt: "2026-06-25T09:12:00.000Z",
          payload: {
            jobId: "job_ai_generation_001",
            providerKey: "fal",
            status: "queued"
          },
          status: "processing",
          tenantId: "tenant_northview"
        })
      ],
      success: true
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "security.manage"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("WITH claimable");
    expect(fakeClient.calls[4]?.text).toContain("FOR UPDATE SKIP LOCKED");
    expect(fakeClient.calls[4]?.text).toContain("events.event_type LIKE 'ai.%'");
    expect(fakeClient.calls[4]?.text).toContain("SET status = 'processing'");
    expect(fakeClient.calls[4]?.values).toEqual([
      expectedTenantUuid,
      2,
      60,
      "tenant_northview"
    ]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("requires the Cloudflare Queue binding before claim mutation when claim enqueue is enabled", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events/claim", {
        body: JSON.stringify({
          limit: 1,
          staleProcessingSeconds: 60
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiOutboxClaimPreviewEnv({
        AI_OUTBOX_DISPATCH_QUEUE: undefined,
        ENABLE_WORKER_AI_OUTBOX_CLAIM_QUEUE_ENQUEUE: "true"
      }),
      context()
    );
    const body = await response.json() as { error: string; success: boolean };

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "worker_ai_outbox_claim_queue_enqueue_binding_required",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("enqueues claimed AI outbox events into the Cloudflare Queue producer binding", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiOutboxClaimRows: [
        aiOutboxEventRow({
          attempts: 2,
          eventType: "ai.generation.queued",
          id: "outbox_ai_generation_queued_001",
          lastAttemptedAt: "2026-06-25T09:15:00.000Z",
          payload: {
            jobId: "job_ai_generation_001",
            providerKey: "fal",
            status: "queued"
          },
          status: "processing"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const queue = aiOutboxDispatchQueueBinding({
      onSendBatch: () => {
        expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(true);
      }
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events/claim", {
        body: JSON.stringify({
          limit: 1,
          staleProcessingSeconds: 60
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiOutboxClaimPreviewEnv({
        AI_OUTBOX_DISPATCH_QUEUE: queue,
        ENABLE_WORKER_AI_OUTBOX_CLAIM_QUEUE_ENQUEUE: "true"
      }),
      context()
    );
    const body = await response.json() as {
      outboxEvents: Record<string, unknown>[];
      queuedDispatchMessages: number;
      success: boolean;
    };

    expect(response.status).toBe(202);
    expect(body).toEqual({
      outboxEvents: [
        expect.objectContaining({
          attempts: 2,
          eventType: "ai.generation.queued",
          id: "outbox_ai_generation_queued_001",
          lastAttemptedAt: "2026-06-25T09:15:00.000Z",
          status: "processing",
          tenantId: "tenant_northview"
        })
      ],
      queuedDispatchMessages: 1,
      success: true
    });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(queue.sendBatch).toHaveBeenCalledOnce();
    expect(queue.sendBatch).toHaveBeenCalledWith([
      {
        body: {
          attempt: 2,
          claimedAt: "2026-06-25T09:15:00.000Z",
          eventId: "outbox_ai_generation_queued_001",
          eventType: "ai.generation.queued",
          tenantId: "tenant_northview"
        }
      }
    ]);
  });

  it("returns Queue unavailable when enqueue fails after a successful claim commit", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiOutboxClaimRows: [
        aiOutboxEventRow({
          attempts: 1,
          eventType: "ai.generation.queued",
          id: "outbox_ai_generation_queued_001",
          lastAttemptedAt: "2026-06-25T09:15:00.000Z",
          status: "processing"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const queue = aiOutboxDispatchQueueBinding({ failSendBatch: true });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events/claim", {
        body: JSON.stringify({
          limit: 1,
          staleProcessingSeconds: 60
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiOutboxClaimPreviewEnv({
        AI_OUTBOX_DISPATCH_QUEUE: queue,
        ENABLE_WORKER_AI_OUTBOX_CLAIM_QUEUE_ENQUEUE: "true"
      }),
      context()
    );
    const body = await response.json() as Record<string, unknown>;

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_outbox_dispatch_queue_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(false);
    expect(queue.sendBatch).toHaveBeenCalledOnce();
  });

  it("rolls back Worker AI outbox claim failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAiOutboxClaim: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events/claim", {
        body: JSON.stringify({
          limit: 1,
          staleProcessingSeconds: 60
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiOutboxClaimPreviewEnv(),
      context()
    );
    const body = await response.json() as Record<string, unknown>;

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_outbox_claim_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("exposes the Cloudflare Queue consumer and keeps AI outbox dispatch disabled by default", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerEntrypoint({
      createPostgresClient: createPostgresClient as never
    });
    const message = queueMessage({
      eventId: "outbox_ai_generation_queued_001",
      eventType: "ai.generation.queued",
      tenantId: "tenant_northview"
    });

    expect(typeof apiWorker.fetch).toBe("function");
    expect(typeof apiWorker.queue).toBe("function");

    await worker.queue(aiOutboxDispatchQueueBatch([message]), env, context());

    expect(message.retry).toHaveBeenCalledWith({ delaySeconds: 300 });
    expect(message.ack).not.toHaveBeenCalled();
    expect(createPostgresClient).not.toHaveBeenCalled();
    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining("ai_outbox_dispatch_queue_consumer_disabled")
    );
  });

  it("rejects invalid AI outbox dispatch queue messages before opening PostgreSQL", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerEntrypoint({
      createPostgresClient: createPostgresClient as never
    });
    const message = queueMessage({
      apiKey: "sk-this-must-never-reach-postgres",
      eventId: "outbox_ai_generation_queued_001",
      eventType: "ai.generation.queued",
      tenantId: "tenant_northview"
    });

    await worker.queue(
      aiOutboxDispatchQueueBatch([message]) as never,
      aiOutboxDispatchQueuePreviewEnv(),
      context()
    );

    expect(message.ack).toHaveBeenCalledOnce();
    expect(message.retry).not.toHaveBeenCalled();
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("records AI outbox dispatch queue provider gaps as PostgreSQL retry transitions", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const fakeClient = fakePostgresClient({
      aiOutboxDispatchResultRows: [
        aiOutboxEventRow({
          attempts: 2,
          availableAt: "2026-06-25T09:18:00.000Z",
          eventType: "ai.generation.queued",
          id: "outbox_ai_generation_queued_001",
          lastError: "worker_ai_provider_dispatch_executor_not_configured",
          payload: {
            jobId: "job_ai_generation_001",
            providerKey: "fal",
            status: "queued"
          },
          status: "pending"
        })
      ]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerEntrypoint({ createPostgresClient });
    const message = queueMessage({
      attempt: 2,
      claimedAt: "2026-06-25T09:15:00.000Z",
      eventId: "outbox_ai_generation_queued_001",
      eventType: "ai.generation.queued",
      tenantId: "tenant_northview"
    });

    await worker.queue(
      aiOutboxDispatchQueueBatch([message]),
      aiOutboxDispatchQueuePreviewEnv(),
      context()
    );

    expect(message.ack).toHaveBeenCalledOnce();
    expect(message.retry).not.toHaveBeenCalled();
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("UPDATE enterprise_outbox_events events");
    expect(fakeClient.calls[2]?.text).toContain("events.status = 'processing'");
    expect(fakeClient.calls[2]?.values).toEqual([
      expectedTenantUuid,
      "outbox_ai_generation_queued_001",
      "retrying",
      180,
      "worker_ai_provider_dispatch_executor_not_configured",
      "tenant_northview"
    ]);
    expect(fakeClient.calls[3]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.calls.map((call) => call.text).join("\n")).not.toContain(
      "FROM enterprise_sessions"
    );
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI outbox dispatch queue database failures and retries the Queue message", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fakeClient = fakePostgresClient({
      failAiOutboxDispatchResult: true
    });
    const worker = createApiWorkerEntrypoint({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const message = queueMessage({
      eventId: "outbox_ai_generation_queued_001",
      eventType: "ai.generation.queued",
      tenantId: "tenant_northview"
    });

    await worker.queue(
      aiOutboxDispatchQueueBatch([message]),
      aiOutboxDispatchQueuePreviewEnv(),
      context()
    );

    expect(message.retry).toHaveBeenCalledWith({ delaySeconds: 180 });
    expect(message.ack).not.toHaveBeenCalled();
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("keeps Worker AI outbox dispatch-result disabled by default in production config", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events/outbox_001/dispatch-result", {
        body: JSON.stringify({ outcome: "sent" }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      env,
      context()
    );
    const body = await response.json() as { error: string; success: boolean };

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "worker_ai_outbox_dispatch_result_write_model_route_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid Worker AI outbox dispatch-result bodies before opening PostgreSQL", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events/outbox_001/dispatch-result", {
        body: JSON.stringify({
          errorMessage: "provider failed with postgres://user:pass@example.internal/db",
          outcome: "retrying",
          retryAfterSeconds: 60
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiOutboxDispatchResultPreviewEnv(),
      context()
    );
    const body = await response.json() as { error: string; success: boolean };

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_request_body",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("records sent AI outbox dispatch results through Hyperdrive with tenant RLS context", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiOutboxDispatchResultRows: [
        aiOutboxEventRow({
          attempts: 1,
          eventType: "ai.generation.queued",
          id: "outbox_ai_generation_queued_001",
          payload: {
            jobId: "job_ai_generation_001",
            providerKey: "fal",
            status: "queued"
          },
          processedAt: "2026-06-25T09:14:00.000Z",
          status: "sent"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events/outbox_ai_generation_queued_001/dispatch-result", {
        body: JSON.stringify({ outcome: "sent" }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiOutboxDispatchResultPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      outboxEvent: Record<string, unknown>;
      success: boolean;
    };

    expect(response.status).toBe(202);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body).toEqual({
      outboxEvent: expect.objectContaining({
        eventType: "ai.generation.queued",
        id: "outbox_ai_generation_queued_001",
        processedAt: "2026-06-25T09:14:00.000Z",
        status: "sent",
        tenantId: "tenant_northview"
      }),
      success: true
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "security.manage"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("UPDATE enterprise_outbox_events events");
    expect(fakeClient.calls[4]?.text).toContain("SET status = 'sent'");
    expect(fakeClient.calls[4]?.text).toContain("events.status = 'processing'");
    expect(fakeClient.calls[4]?.text).toContain("events.event_type LIKE 'ai.%'");
    expect(fakeClient.calls[4]?.values).toEqual([
      expectedTenantUuid,
      "outbox_ai_generation_queued_001",
      "tenant_northview"
    ]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("records retrying AI outbox dispatch failures without leaking provider errors", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiOutboxDispatchResultRows: [
        aiOutboxEventRow({
          attempts: 2,
          availableAt: "2026-06-25T09:16:00.000Z",
          eventType: "ai.generation.queued",
          id: "outbox_ai_generation_queued_001",
          lastError: "provider temporarily unavailable",
          payload: {
            jobId: "job_ai_generation_001",
            providerKey: "fal",
            status: "queued"
          },
          status: "pending"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events/outbox_ai_generation_queued_001/dispatch-result", {
        body: JSON.stringify({
          errorMessage: "provider temporarily unavailable",
          outcome: "retrying",
          retryAfterSeconds: 120
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiOutboxDispatchResultPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      outboxEvent: Record<string, unknown>;
      success: boolean;
    };

    expect(response.status).toBe(202);
    expect(body).toEqual({
      outboxEvent: expect.objectContaining({
        eventType: "ai.generation.queued",
        id: "outbox_ai_generation_queued_001",
        lastError: "provider temporarily unavailable",
        status: "pending",
        tenantId: "tenant_northview"
      }),
      success: true
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls[4]?.text).toContain("CASE WHEN $3::text = 'failed'");
    expect(fakeClient.calls[4]?.text).toContain("events.status = 'processing'");
    expect(fakeClient.calls[4]?.values).toEqual([
      expectedTenantUuid,
      "outbox_ai_generation_queued_001",
      "retrying",
      120,
      "provider temporarily unavailable",
      "tenant_northview"
    ]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back Worker AI outbox dispatch-result failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAiOutboxDispatchResult: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events/outbox_ai_generation_queued_001/dispatch-result", {
        body: JSON.stringify({
          errorMessage: "provider temporarily unavailable",
          outcome: "failed"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiOutboxDispatchResultPreviewEnv(),
      context()
    );
    const body = await response.json() as Record<string, unknown>;

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_outbox_dispatch_result_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("keeps Worker AI job submission disabled by default in production config", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs", {
        body: JSON.stringify({
          input: { topic: "Fractions" },
          modality: "text",
          modelId: "gemini-3.5-flash"
        }),
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "ai-job-unit-0001",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      env,
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "worker_ai_job_submission_write_model_route_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid Worker AI job submission payloads before opening PostgreSQL", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs", {
        body: JSON.stringify({
          input: {
            apiKey: "sk-should-never-enter-db",
            topic: "Fractions"
          },
          modality: "text",
          modelId: "gemini-3.5-flash"
        }),
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "ai-job-unit-0002",
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiJobSubmissionPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_request_body",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("sk-should-never-enter-db");
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("submits AI jobs through a single Hyperdrive transaction with idempotency, budget, and outbox authority", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const expectedUserUuid = legacyIdToUuid("enterprise_user", "user_admin");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiJobSubmissionReadbackRows: [
        aiGenerationJobRow({
          completedAt: null,
          costCents: null,
          externalRequestId: null,
          id: "job_worker_ai_generation_001",
          input: {
            topic: "Fractions"
          },
          latencyMs: null,
          metadata: {
            aiBudget: {
              estimatedCostCents: 12.5,
              limitCents: 100000,
              periodEnd: "2026-07-01",
              periodStart: "2026-06-01"
            },
            aiModelConfigId: "model_config_worker_ai_job_001",
            aiProviderAuthRecordId: "credential_worker_ai_job_001",
            modality: "text",
            providerMode: "queue",
            queuedBy: "cloudflare-worker"
          },
          modelId: "gemini-3.5-flash",
          output: null,
          promptHash: "prompt_hash_worker_queued",
          providerKey: "google",
          requestedByUserId: "user_admin",
          status: "queued"
        })
      ],
      aiBudgetUsageRows: [
        {
          reserved_cents: "25.0000",
          used_cents: "100.0000"
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs", {
        body: JSON.stringify({
          input: {
            topic: "Fractions"
          },
          modality: "text",
          modelId: "gemini-3.5-flash"
        }),
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "ai-job-unit-0003",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiJobSubmissionPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      result: {
        job: {
          id: string;
          metadata: Record<string, unknown>;
          providerKey: string;
          requestedByUserId: string;
          status: string;
        };
        submitted: boolean;
      };
      success: boolean;
    };
    const calls = fakeClient.calls;

    expect(response.status).toBe(202);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body).toEqual({
      result: {
        job: expect.objectContaining({
          id: "job_worker_ai_generation_001",
          metadata: expect.objectContaining({
            aiModelConfigId: "model_config_worker_ai_job_001",
            aiProviderAuthRecordId: "credential_worker_ai_job_001",
            modality: "text",
            providerMode: "queue",
            queuedBy: "cloudflare-worker"
          }),
          providerKey: "google",
          requestedByUserId: "user_admin",
          status: "queued"
        }),
        submitted: false
      },
      success: true
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(JSON.stringify(body)).not.toContain("credential_worker_ai_job_secret");
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "resource.generate"
    ]);
    expect(calls[4]?.text).toContain("INSERT INTO enterprise_api_idempotency_keys");
    expect(calls[4]?.values?.slice(0, 4)).toEqual([
      expectedTenantUuid,
      expectedUserUuid,
      "enterprise.ai.jobs.submit",
      "ai-job-unit-0003"
    ]);
    expect(calls[5]?.text).toContain("FROM enterprise_ai_model_configs configs");
    expect(calls[5]?.values).toEqual([
      expectedTenantUuid,
      "google",
      "gemini-3.5-flash",
      "text"
    ]);
    expect(calls[6]?.text).toContain("FROM enterprise_ai_provider_credentials credentials");
    expect(calls[6]?.values).toEqual([expectedTenantUuid, "google", "text"]);
    expect(calls[7]?.text).toContain("FROM enterprise_ai_budget_ledger");
    expect(calls[8]?.text).toContain("INSERT INTO enterprise_ai_generation_jobs");
    expect(calls[8]?.values?.slice(0, 4)).toEqual([
      expectedTenantUuid,
      expectedUserUuid,
      "google",
      "gemini-3.5-flash"
    ]);
    expect(calls[9]?.text).toContain("INSERT INTO enterprise_ai_budget_ledger");
    expect(calls[10]?.text).toContain("UPDATE enterprise_ai_provider_credentials");
    expect(calls[11]?.text).toContain("INSERT INTO enterprise_outbox_events");
    expect(calls[11]?.text).toContain("ai.generation.queued");
    expect(calls[12]?.text).toContain("FROM enterprise_ai_generation_jobs jobs");
    expect(calls[12]?.values).toEqual([expectedTenantUuid, "job_worker_ai_generation_001"]);
    expect(calls[13]?.text).toContain("UPDATE enterprise_api_idempotency_keys");
    expect(calls[14]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("replays completed Worker AI job idempotency keys without creating another job", async () => {
    const sessionProof = createWorkerSessionProof();
    const body = {
      input: {
        topic: "Fractions"
      },
      modality: "text",
      modelId: "gemini-3.5-flash"
    };
    const requestHash = operationalRecordPayloadDigest({
      body,
      operationKey: "enterprise.ai.jobs.submit",
      requestMethod: "POST",
      requestPath: "/api/enterprise/ai/jobs"
    });
    const fakeClient = fakePostgresClient({
      aiJobSubmissionIdempotencyInsertRows: [],
      aiJobSubmissionIdempotencySelectRows: [
        {
          id: "idem_worker_ai_job_replay",
          locked_until: new Date("2026-06-25T09:15:00.000Z"),
          request_hash: requestHash,
          response_body: {
            result: {
              job: {
                createdAt: "2026-06-25T09:00:00.000Z",
                id: "job_worker_ai_generation_replay",
                input: body.input,
                metadata: {
                  modality: "text",
                  providerMode: "queue"
                },
                modality: "text",
                modelId: "gemini-3.5-flash",
                providerKey: "google",
                status: "queued",
                tenantId: "tenant_northview",
                updatedAt: "2026-06-25T09:00:00.000Z"
              },
              submitted: false
            },
            success: true
          },
          response_status: 202,
          status: "completed"
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs", {
        body: JSON.stringify(body),
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "ai-job-unit-0004",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiJobSubmissionPreviewEnv(),
      context()
    );
    const responseBody = await response.json();
    const sql = fakeClient.calls.map((call) => call.text).join("\n");

    expect(response.status).toBe(202);
    expect(response.headers.get("X-Digentra-Idempotency-Replayed")).toBe("true");
    expect(responseBody).toEqual({
      result: {
        job: expect.objectContaining({
          id: "job_worker_ai_generation_replay",
          status: "queued"
        }),
        submitted: false
      },
      success: true
    });
    expect(sql).toContain("FROM enterprise_api_idempotency_keys");
    expect(sql).not.toContain("INSERT INTO enterprise_ai_generation_jobs");
    expect(sql).not.toContain("INSERT INTO enterprise_outbox_events");
    expect(fakeClient.calls.at(-1)).toEqual({ text: "COMMIT", values: undefined });
  });

  it("rolls back Worker AI job submission failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiJobSubmissionReadbackRows: [
        aiGenerationJobRow({
          completedAt: null,
          id: "job_worker_ai_generation_rollback",
          output: null,
          status: "queued"
        })
      ],
      failAiJobSubmissionOutboxInsert: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs", {
        body: JSON.stringify({
          input: {
            topic: "Fractions"
          },
          modality: "text",
          modelId: "gemini-3.5-flash"
        }),
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "ai-job-unit-0005",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiJobSubmissionPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_job_submission_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads AI jobs through Hyperdrive with tenant RLS context and generation permission", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiJobRows: [
        aiGenerationJobRow({
          id: "job_ai_generation_001",
          output: {
            resourceId: "resource_fraction_intervention",
            title: "Fractions intervention worksheet"
          }
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs?limit=1", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiJobsPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      jobs: {
        costCents?: number;
        id: string;
        input: Record<string, unknown>;
        latencyMs?: number;
        metadata: Record<string, unknown>;
        modality: string;
        modelId: string;
        output?: unknown;
        providerKey: string;
        requestedByUserId?: string;
        status: string;
        tenantId: string;
      }[];
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body).toEqual({
      jobs: [
        expect.objectContaining({
          completedAt: "2026-06-25T09:04:00.000Z",
          costCents: 12.5,
          createdAt: "2026-06-25T09:00:00.000Z",
          externalRequestId: "fal_req_001",
          id: "job_ai_generation_001",
          input: {
            gradeLevel: "Grade 5",
            resourceType: "worksheet",
            subject: "Mathematics"
          },
          latencyMs: 2400,
          metadata: {
            modality: "text",
            requestClass: "interactive"
          },
          modality: "text",
          modelId: "gemini-3.5-flash",
          output: {
            resourceId: "resource_fraction_intervention",
            title: "Fractions intervention worksheet"
          },
          promptHash: "prompt_hash_001",
          providerKey: "google",
          requestedByUserId: "user_teacher",
          status: "succeeded",
          tenantId: "tenant_northview",
          updatedAt: "2026-06-25T09:05:00.000Z"
        })
      ],
      success: true
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(JSON.stringify(body)).not.toContain("credential");
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "resource.generate"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_ai_generation_jobs jobs");
    expect(fakeClient.calls[4]?.text).toContain("ORDER BY jobs.created_at DESC, jobs.id DESC");
    expect(fakeClient.calls[4]?.text).not.toContain("jobs.created_at >= now()");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid, 1]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads AI job detail through Hyperdrive with tenant RLS context and generation permission", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiJobDetailRows: [
        aiGenerationJobRow({
          id: "job_ai_generation_001",
          output: {
            resourceId: "resource_fraction_intervention",
            title: "Fractions intervention worksheet"
          }
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs/job_ai_generation_001", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiJobsPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      job: {
        id: string;
        metadata: Record<string, unknown>;
        modelId: string;
        providerKey: string;
        status: string;
        tenantId: string;
      };
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body).toEqual({
      job: expect.objectContaining({
        completedAt: "2026-06-25T09:04:00.000Z",
        costCents: 12.5,
        createdAt: "2026-06-25T09:00:00.000Z",
        id: "job_ai_generation_001",
        metadata: {
          modality: "text",
          requestClass: "interactive"
        },
        modelId: "gemini-3.5-flash",
        output: {
          resourceId: "resource_fraction_intervention",
          title: "Fractions intervention worksheet"
        },
        providerKey: "google",
        requestedByUserId: "user_teacher",
        status: "succeeded",
        tenantId: "tenant_northview",
        updatedAt: "2026-06-25T09:05:00.000Z"
      }),
      success: true
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(JSON.stringify(body)).not.toContain("credential");
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "resource.generate"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_ai_generation_jobs jobs");
    expect(fakeClient.calls[4]?.text).toContain("AND jobs.id::text = $2");
    expect(fakeClient.calls[4]?.text).not.toContain("ORDER BY jobs.created_at DESC");
    expect(fakeClient.calls[4]?.values).toEqual([
      expectedTenantUuid,
      "job_ai_generation_001"
    ]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads AI media assets through Hyperdrive with tenant RLS context and generation permission", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiMediaAssetRows: [
        aiMediaAssetRow({
          id: "media_asset_001",
          metadata: {
            modality: "image",
            providerKey: "fal",
            source: "provider_result"
          }
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets?limit=1", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      mediaAssets: {
        contentType: string;
        id: string;
        metadata: Record<string, unknown>;
        status: string;
        storageKey: string;
        storageProvider: string;
        tenantId: string;
      }[];
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body).toEqual({
      mediaAssets: [
        expect.objectContaining({
          byteSize: 2048,
          checksum: "a".repeat(64),
          contentType: "image/png",
          createdAt: "2026-06-25T09:06:00.000Z",
          createdByUserId: "user_teacher",
          generationJobId: "job_ai_generation_001",
          id: "media_asset_001",
          metadata: {
            modality: "image",
            providerKey: "fal",
            source: "provider_result"
          },
          status: "available",
          storageKey: "tenant_northview/ai/job_ai_generation_001/image.png",
          storageProvider: "r2",
          tenantId: "tenant_northview"
        })
      ],
      success: true
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(JSON.stringify(body)).not.toContain("credential");
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "resource.generate"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_media_assets assets");
    expect(fakeClient.calls[4]?.text).toContain("ORDER BY assets.created_at DESC, assets.id DESC");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid, 1]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("issues AI media asset signed access through Hyperdrive with tenant RLS context and generation permission", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiMediaAssetRows: [
        aiMediaAssetRow({
          id: "media_asset_001",
          storageProvider: "r2"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({
      createPostgresClient,
      now: () => new Date("2026-06-25T09:10:00.000Z")
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_001/access?expiresInSeconds=120", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiMediaAssetsPreviewEnv({
        ENTERPRISE_MEDIA_STORAGE_ACCESS_KEY_ID: "R2_ACCESS_KEY",
        ENTERPRISE_MEDIA_STORAGE_BUCKET: "digentra-media",
        ENTERPRISE_MEDIA_STORAGE_ENDPOINT: "https://media-storage.example",
        ENTERPRISE_MEDIA_STORAGE_REGION: "us-east-1",
        ENTERPRISE_MEDIA_STORAGE_SECRET_ACCESS_KEY: "super-secret-r2-key"
      }),
      context()
    );
    const body = await response.json() as {
      access: {
        expiresAt: string;
        method: string;
        storageKey: string;
        storageProvider: string;
        url: string;
      };
      success: boolean;
    };
    const accessUrl = new URL(body.access.url);

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.access).toMatchObject({
      expiresAt: "2026-06-25T09:12:00.000Z",
      method: "GET",
      storageKey: "tenant_northview/ai/job_ai_generation_001/image.png",
      storageProvider: "r2"
    });
    expect(accessUrl.origin).toBe("https://media-storage.example");
    expect(accessUrl.pathname).toBe(
      "/digentra-media/tenant_northview/ai/job_ai_generation_001/image.png"
    );
    expect(accessUrl.searchParams.get("X-Amz-Algorithm")).toBe("AWS4-HMAC-SHA256");
    expect(accessUrl.searchParams.get("X-Amz-Expires")).toBe("120");
    expect(accessUrl.searchParams.get("X-Amz-Credential")).toBe(
      "R2_ACCESS_KEY/20260625/us-east-1/s3/aws4_request"
    );
    expect(accessUrl.searchParams.get("X-Amz-Signature")).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(body)).not.toContain("super-secret-r2-key");
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "resource.generate"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_media_assets assets");
    expect(fakeClient.calls[4]?.text).toContain("AND assets.id::text = $2");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid, "media_asset_001"]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("quarantines AI media assets through Hyperdrive with tenant RLS, security permission, and transactional outbox", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiMediaAssetLifecycleMutationRows: [
        aiMediaAssetRow({
          id: "media_asset_001",
          metadata: {
            lifecycle: {
              action: "quarantine",
              actorExternalKey: "user_admin",
              reason: "Safety review hold.",
              updatedAt: "2026-06-25T09:20:00.000Z"
            },
            modality: "image",
            providerKey: "fal",
            source: "provider_result"
          },
          status: "quarantined"
        })
      ],
      aiMediaAssetRows: [
        aiMediaAssetRow({
          id: "media_asset_001"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({
      createPostgresClient,
      now: () => new Date("2026-06-25T09:20:00.000Z")
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_001/quarantine", {
        body: JSON.stringify({ reason: "Safety review hold." }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      mediaAsset: {
        id: string;
        metadata: Record<string, unknown>;
        status: string;
        tenantId: string;
      };
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body).toEqual({
      mediaAsset: expect.objectContaining({
        id: "media_asset_001",
        metadata: expect.objectContaining({
          lifecycle: {
            action: "quarantine",
            actorExternalKey: "user_admin",
            reason: "Safety review hold.",
            updatedAt: "2026-06-25T09:20:00.000Z"
          }
        }),
        status: "quarantined",
        tenantId: "tenant_northview"
      }),
      success: true
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "security.manage"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_media_assets assets");
    expect(fakeClient.calls[4]?.text).toContain("AND assets.id::text = $2");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid, "media_asset_001"]);
    expect(fakeClient.calls[5]?.text).toContain("UPDATE enterprise_media_assets assets");
    expect(fakeClient.calls[5]?.text).toContain("SET status = 'quarantined'");
    expect(fakeClient.calls[5]?.values).toEqual([
      expectedTenantUuid,
      "media_asset_001",
      {
        lifecycle: {
          action: "quarantine",
          actorExternalKey: "user_admin",
          reason: "Safety review hold.",
          updatedAt: "2026-06-25T09:20:00.000Z"
        }
      }
    ]);
    expect(fakeClient.calls[6]?.text).toContain("INSERT INTO enterprise_outbox_events");
    expect(fakeClient.calls[6]?.values).toEqual([
      expectedTenantUuid,
      "media_asset_001",
      "ai.media_asset.quarantined",
      {
        assetId: "media_asset_001",
        reason: "Safety review hold.",
        storageKey: "tenant_northview/ai/job_ai_generation_001/image.png",
        updatedAt: "2026-06-25T09:20:00.000Z"
      }
    ]);
    expect(fakeClient.calls[7]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("deletes AI media assets through Hyperdrive with tenant RLS, security permission, and transactional outbox", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiMediaAssetLifecycleMutationRows: [
        aiMediaAssetRow({
          deletedAt: "2026-06-25T09:21:00.000Z",
          id: "media_asset_001",
          metadata: {
            lifecycle: {
              action: "delete",
              actorExternalKey: "user_admin",
              reason: "Retention deletion.",
              updatedAt: "2026-06-25T09:21:00.000Z"
            },
            modality: "image",
            providerKey: "fal",
            source: "provider_result"
          },
          status: "deleted"
        })
      ],
      aiMediaAssetRows: [
        aiMediaAssetRow({
          id: "media_asset_001"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client),
      now: () => new Date("2026-06-25T09:21:00.000Z")
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_001", {
        body: JSON.stringify({ reason: "Retention deletion." }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "DELETE"
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      mediaAsset: {
        deletedAt: string;
        id: string;
        status: string;
      };
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(body.mediaAsset).toEqual(expect.objectContaining({
      deletedAt: "2026-06-25T09:21:00.000Z",
      id: "media_asset_001",
      status: "deleted"
    }));
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "security.manage"
    ]);
    expect(fakeClient.calls[5]?.text).toContain("UPDATE enterprise_media_assets assets");
    expect(fakeClient.calls[5]?.text).toContain("SET status = 'deleted'");
    expect(fakeClient.calls[6]?.text).toContain("INSERT INTO enterprise_outbox_events");
    expect(fakeClient.calls[6]?.values).toEqual([
      expectedTenantUuid,
      "media_asset_001",
      "ai.media_asset.deleted",
      {
        assetId: "media_asset_001",
        reason: "Retention deletion.",
        storageKey: "tenant_northview/ai/job_ai_generation_001/image.png",
        updatedAt: "2026-06-25T09:21:00.000Z"
      }
    ]);
    expect(fakeClient.calls[7]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads AI safety evaluations through Hyperdrive with tenant RLS context and approval review permission", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiSafetyEvaluationRows: [
        {
          completed_at: new Date("2026-06-25T11:00:00.000Z"),
          created_at: new Date("2026-06-25T10:59:00.000Z"),
          external_key: "eval_blocked",
          id: "job_blocked",
          input: {
            sourceTopic: "Fractions"
          },
          output: {
            flags: [
              {
                code: "ai_safety.high_risk",
                message: "The generated resource requires human review before release.",
                severity: "critical"
              }
            ],
            gradeLevel: "Grade 5",
            promptPolicyVersion: "digentra-resource-policy-2026-06",
            resourceId: "resource_blocked",
            resourceTitle: "Fractions intervention",
            resourceType: "worksheet",
            riskLevel: "high",
            status: "blocked",
            subject: "Mathematics",
            teacherReviewRequired: true
          },
          prompt_hash: "fingerprint_blocked",
          provider_key: "openai",
          requester_external_key: "user_reviewer",
          requester_name: "Curriculum Reviewer",
          requested_by_user_id: "uuid_user_reviewer"
        },
        {
          completed_at: new Date("2026-06-25T10:30:00.000Z"),
          created_at: new Date("2026-06-25T10:29:00.000Z"),
          external_key: "eval_review",
          id: "job_review",
          input: {
            sourceTopic: "Textbook excerpt"
          },
          output: {
            flags: [
              {
                code: "copyright.permission_review",
                message: "Confirm permission before classroom distribution.",
                severity: "warning"
              }
            ],
            gradeLevel: "Grade 6",
            inputFingerprint: "fingerprint_review",
            promptPolicyVersion: "digentra-resource-policy-2026-06",
            resourceId: "resource_review",
            resourceTitle: "Source text practice",
            resourceType: "quiz",
            riskLevel: "medium",
            status: "needs_review",
            subject: "English / Language Arts",
            teacherReviewRequired: true
          },
          prompt_hash: "unused_review_hash",
          provider_key: "google",
          requester_external_key: "user_teacher",
          requester_name: "Teacher Lead",
          requested_by_user_id: "uuid_user_teacher"
        },
        {
          completed_at: new Date("2026-06-25T10:00:00.000Z"),
          created_at: new Date("2026-06-25T09:59:00.000Z"),
          external_key: "eval_cleared",
          id: "job_cleared",
          input: {
            sourceTopic: "The water cycle"
          },
          output: {
            flags: [],
            gradeLevel: "Grade 4",
            inputFingerprint: "fingerprint_cleared",
            promptPolicyVersion: "digentra-resource-policy-2026-06",
            resourceId: "resource_cleared",
            resourceTitle: "The Water Cycle",
            resourceType: "worksheet",
            riskLevel: "low",
            sourceTopic: "The water cycle",
            status: "cleared",
            subject: "Science",
            teacherReviewRequired: false
          },
          prompt_hash: "unused_cleared_hash",
          provider_key: "fal",
          requester_external_key: null,
          requester_name: null,
          requested_by_user_id: null
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai-safety/evaluations", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiSafetyEvaluationsPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      success: boolean;
      summary: {
        blocked: number;
        cleared: number;
        evaluations: {
          flags: { code: string; message: string; severity: string }[];
          generatedById?: string;
          id: string;
          inputFingerprint: string;
          modelProvider: string;
          sourceTopic: string;
          status: string;
          tenantId: string;
        }[];
        highRisk: number;
        needsReview: number;
        tenantId: string;
        total: number;
      };
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.summary).toMatchObject({
      blocked: 1,
      cleared: 1,
      highRisk: 1,
      needsReview: 1,
      tenantId: "tenant_northview",
      total: 3
    });
    expect(body.summary.evaluations.map((evaluation) => evaluation.id)).toEqual([
      "eval_blocked",
      "eval_review",
      "eval_cleared"
    ]);
    expect(body.summary.evaluations.every((evaluation) => evaluation.tenantId === "tenant_northview"))
      .toBe(true);
    expect(body.summary.evaluations[0]).toMatchObject({
      flags: [
        {
          code: "ai_safety.high_risk",
          message: "The generated resource requires human review before release.",
          severity: "critical"
        }
      ],
      generatedById: "user_reviewer",
      inputFingerprint: "fingerprint_blocked",
      modelProvider: "openai",
      sourceTopic: "Fractions",
      status: "blocked"
    });
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "approval.review"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_ai_generation_jobs");
    expect(fakeClient.calls[4]?.text).toContain("metadata ? 'aiSafetyEvaluationId'");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads legal privacy through Hyperdrive with tenant RLS context and PostgreSQL session authority", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      legalPrivacyRows: [
        {
          external_key: "legal_dpa",
          payload: {
            acceptedAt: "2026-06-01T10:00:00.000Z",
            category: "dpa",
            evidence: ["DPA acceptance evidence archived."],
            expiresAt: "2000-01-01T00:00:00.000Z",
            id: "legal_dpa",
            ownerRole: "legal_ops",
            status: "accepted",
            title: "District DPA",
            version: "2026.1"
          },
          status: "accepted",
          title: "District DPA",
          updated_at: new Date("2026-06-24T00:00:00.000Z")
        },
        {
          external_key: "legal_privacy_notice",
          payload: {
            acceptedAt: "2036-06-25T08:00:00.000Z",
            category: "privacy_notice",
            evidence: ["Privacy notice acceptance archived."],
            id: "legal_privacy_notice",
            ownerRole: "legal_ops",
            status: "accepted",
            title: "Privacy Notice",
            version: "2026.1"
          },
          status: "accepted",
          title: "Privacy Notice",
          updated_at: new Date("2026-06-25T08:00:00.000Z")
        },
        {
          external_key: "legal_subprocessor",
          payload: {
            category: "subprocessor_list",
            evidence: ["Subprocessor review is in progress."],
            id: "legal_subprocessor",
            ownerRole: "privacy_ops",
            status: "pending",
            title: "Subprocessor List",
            version: "2026.1"
          },
          status: "pending",
          title: "Subprocessor List",
          updated_at: new Date("2026-06-25T07:00:00.000Z")
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/legal-privacy", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      legalPrivacyPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      success: boolean;
      summary: {
        accepted: number;
        documents: { action?: string; id: string; status: string; tenantId: string }[];
        documentsTotal: number;
        expired: number;
        latestAcceptedAt?: string;
        needsReview: number;
        pending: number;
        recommendedActions: string[];
        status: string;
        tenantId: string;
      };
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.summary).toMatchObject({
      accepted: 1,
      documentsTotal: 3,
      expired: 1,
      latestAcceptedAt: "2036-06-25T08:00:00.000Z",
      needsReview: 0,
      pending: 1,
      status: "blocked",
      tenantId: "tenant_northview"
    });
    expect(body.summary.documents.map((document) => document.id)).toEqual([
      "legal_dpa",
      "legal_subprocessor",
      "legal_privacy_notice"
    ]);
    expect(body.summary.documents.every((document) => document.tenantId === "tenant_northview"))
      .toBe(true);
    expect(body.summary.documents[0]?.action).toBe(
      "Renew or re-accept this legal document before expansion."
    );
    expect(body.summary.recommendedActions).toEqual([
      "Renew expired legal/privacy documents.",
      "Accept required legal document(s): dpa, subprocessor_list, data_processing_terms, security_addendum.",
      "Complete pending legal/privacy reviews."
    ]);
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "enterprise.read"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("record_type = 'legal_document'");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads procurement readiness through Hyperdrive with tenant RLS context and PostgreSQL session authority", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const legalRows = [
      "dpa",
      "privacy_notice",
      "subprocessor_list",
      "data_processing_terms",
      "security_addendum"
    ].map((category) =>
      operationalRow({
        externalKey: `legal_${category}`,
        payload: {
          acceptedAt: "2026-06-01T10:00:00.000Z",
          category,
          evidence: [`${category} accepted.`],
          id: `legal_${category}`,
          ownerRole: "owner",
          status: "accepted",
          title: category,
          version: "2026.1"
        },
        recordType: "legal_document",
        status: "accepted",
        title: category
      })
    );
    const accessibilityRows = [
      "wcag_ui",
      "keyboard_navigation",
      "screen_reader",
      "pdf_accessibility",
      "print_accessibility"
    ].map((category) =>
      operationalRow({
        externalKey: `accessibility_${category}`,
        payload: {
          category,
          evidence: [`${category} evidence ready.`],
          id: `accessibility_${category}`,
          ownerRole: "school_admin",
          reviewedAt: "2026-06-20T10:00:00.000Z",
          standard: "WCAG 2.2 AA",
          status: "ready",
          title: category
        },
        recordType: "accessibility_artifact",
        status: "ready",
        title: category
      })
    );
    const fakeClient = fakePostgresClient({
      launchOperationsPolicyRows: [
        {
          settings: {
            launchOperationsPolicy: {
              autoEscalateOverdueHours: 24,
              dueSoonHours: 48,
              requireOwnerForUrgent: true
            }
          }
        }
      ],
      launchWorkOrderOrganizationUnitRows: [],
      launchWorkOrderRows: [],
      procurementAuditRows: [],
      procurementIdentityCountRows: [
        {
          active_sessions: 3,
          active_students: 120,
          active_teachers: 12,
          completed_access_reviews: 1,
          deprovisioned_teachers: 0,
          revoked_sessions: 2
        }
      ],
      procurementOperationalRows: [
        operationalRow({
          externalKey: "svc_api",
          payload: {
            category: "core_api",
            checkedAt: "2026-06-25T09:00:00.000Z",
            evidence: ["API uptime verified."],
            id: "svc_api",
            latencyMs: 95,
            name: "Classroom API",
            ownerRole: "owner",
            status: "operational",
            uptimePercent: 99.99
          },
          recordType: "service_health_check",
          status: "operational",
          title: "Classroom API"
        }),
        operationalRow({
          externalKey: "backup_001",
          payload: {
            checksum: "sha256:backup",
            completedAt: "2026-06-24T08:00:00.000Z",
            encrypted: true,
            evidence: ["Backup completed."],
            id: "backup_001",
            recordCount: 100,
            retentionUntil: "2036-06-24T08:00:00.000Z",
            rpoMinutes: 60,
            scope: "tenant_state",
            startedAt: "2026-06-24T07:55:00.000Z",
            status: "completed",
            storageRegion: "nyc3"
          },
          recordType: "continuity_backup",
          status: "completed"
        }),
        operationalRow({
          externalKey: "restore_001",
          payload: {
            backupRunId: "backup_001",
            evidence: ["Restore drill passed."],
            id: "restore_001",
            recoveredRecords: 100,
            rtoMinutes: 30,
            status: "passed",
            testedAt: "2026-06-24T09:00:00.000Z",
            validationSummary: "Restore validation passed."
          },
          recordType: "restore_drill",
          status: "passed"
        }),
        operationalRow({
          externalKey: "support_001",
          payload: {
            category: "technical",
            channel: "admin_portal",
            createdAt: "2026-06-20T09:00:00.000Z",
            description: "Resolved onboarding question.",
            evidence: ["Support case resolved."],
            firstRespondedAt: "2026-06-20T09:10:00.000Z",
            firstResponseDueAt: "2026-06-20T10:00:00.000Z",
            id: "support_001",
            priority: "p3",
            requesterName: "Aylin Demir",
            requesterRole: "school_admin",
            resolutionDueAt: "2026-06-21T09:00:00.000Z",
            resolvedAt: "2026-06-20T11:00:00.000Z",
            status: "resolved",
            title: "Onboarding question"
          },
          recordType: "support_case",
          status: "resolved",
          title: "Onboarding question"
        }),
        operationalRow({
          externalKey: "claim_mapping_staff",
          payload: {
            id: "claim_mapping_staff",
            status: "enabled"
          },
          recordType: "sso_claim_mapping",
          status: "enabled"
        }),
        operationalRow({
          externalKey: "policy_ai",
          payload: {
            status: "enabled"
          },
          recordType: "compliance_policy",
          status: "enabled"
        }),
        operationalRow({
          externalKey: "report_procurement",
          payload: {
            completedAt: "2026-06-24T12:00:00.000Z",
            createdAt: "2026-06-24T12:00:00.000Z",
            reportType: "procurement_readiness",
            status: "completed"
          },
          recordType: "report_export",
          status: "completed"
        }),
        ...legalRows,
        ...accessibilityRows
      ],
      procurementTenantProfileRows: [procurementTenantProfileRow()],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["owner"] })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/procurement-readiness", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      procurementReadinessPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      packet: {
        auditIntegrity: { valid: boolean };
        evidenceItems: { id: string; status: string }[];
        legalPrivacy: { status: string };
        score: number;
        serviceHealth: { status: string };
        status: string;
        tenantId: string;
        tenantName: string;
        trustEvidenceScore: number;
      };
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.packet).toMatchObject({
      auditIntegrity: { valid: true },
      legalPrivacy: { status: "ready" },
      score: 100,
      serviceHealth: { status: "operational" },
      status: "ready",
      tenantId: "tenant_northview",
      tenantName: "Northview Learning Group",
      trustEvidenceScore: 100
    });
    expect(body.packet.evidenceItems.map((item) => item.id)).toEqual([
      "procurement_trust_evidence",
      "procurement_legal_privacy",
      "procurement_accessibility",
      "procurement_support_sla",
      "procurement_service_health",
      "procurement_continuity",
      "procurement_identity",
      "procurement_data_controls",
      "procurement_audit_integrity"
    ]);
    expect(body.packet.evidenceItems.every((item) => item.status === "ready")).toBe(true);
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([expectedTenantUuid, ["owner"], "enterprise.read"]);
    expect(fakeClient.calls[4]?.text).toContain("SELECT external_key, name, settings");
    expect(fakeClient.calls[5]?.text).toContain("FROM enterprise_users users");
    expect(fakeClient.calls[6]?.text).toContain("record_type = ANY($2::text[])");
    expect(fakeClient.calls[6]?.values).toEqual([
      expectedTenantUuid,
      expect.arrayContaining(["service_health_check", "legal_document", "accessibility_artifact"])
    ]);
    expect(fakeClient.calls[7]?.text).toContain("FROM enterprise_organization_units unit");
    expect(fakeClient.calls[8]?.text).toContain("SELECT settings");
    expect(fakeClient.calls[9]?.text).toContain("record_type = 'launch_work_order'");
    expect(fakeClient.calls[10]?.text).toContain("FROM enterprise_audit_log audit");
    expect(fakeClient.calls[11]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads LMS sync queue through Hyperdrive with tenant RLS context and PostgreSQL session authority", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      lmsSyncRows: [
        {
          external_key: "lms_run_failed",
          payload: {
            assignmentId: "assignment_002",
            assignmentTitle: "Fractions practice",
            attempt: 2,
            classroomId: "classroom_5a",
            classroomName: "Grade 5A",
            errorMessage: "Provider throttled the roster sync.",
            id: "lms_run_failed",
            integrationId: "lms_google",
            integrationName: "Google Classroom",
            maxAttempts: 3,
            nextRetryAt: "2036-06-25T09:30:00.000Z",
            queuedAt: "2036-06-25T09:00:00.000Z",
            status: "failed",
            triggeredById: "user_admin",
            triggeredByName: "Northview Admin"
          },
          status: "failed",
          title: "Fractions practice",
          updated_at: new Date("2036-06-25T09:00:00.000Z")
        },
        {
          external_key: "lms_run_synced",
          payload: {
            assignmentId: "assignment_001",
            assignmentTitle: "Reading reflection",
            attempt: 1,
            classroomId: "classroom_5a",
            classroomName: "Grade 5A",
            completedAt: "2036-06-25T10:00:00.000Z",
            externalUrl: "https://classroom.google.example/coursework/123",
            id: "lms_run_synced",
            integrationId: "lms_google",
            integrationName: "Google Classroom",
            maxAttempts: 3,
            queuedAt: "2036-06-25T08:30:00.000Z",
            startedAt: "2036-06-25T09:45:00.000Z",
            status: "synced"
          },
          status: "synced",
          title: "Reading reflection",
          updated_at: new Date("2036-06-25T10:00:00.000Z")
        },
        {
          external_key: "lms_run_queued",
          payload: {
            assignmentId: "assignment_003",
            assignmentTitle: "Science exit ticket",
            attempt: 1,
            classroomId: "classroom_6b",
            classroomName: "Grade 6B",
            id: "lms_run_queued",
            integrationId: "lms_google",
            integrationName: "Google Classroom",
            maxAttempts: 3,
            queuedAt: "2036-06-25T11:00:00.000Z",
            status: "queued"
          },
          status: "queued",
          title: "Science exit ticket",
          updated_at: new Date("2036-06-25T11:00:00.000Z")
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/lms-sync-queue", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      lmsSyncQueuePreviewEnv(),
      context()
    );
    const body = await response.json() as {
      queue: {
        failed: number;
        queued: number;
        retryable: number;
        retrying: number;
        runs: { id: string; status: string; tenantId: string }[];
        synced: number;
        tenantId: string;
      };
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.queue).toMatchObject({
      failed: 1,
      queued: 1,
      retryable: 1,
      retrying: 0,
      synced: 1,
      tenantId: "tenant_northview"
    });
    expect(body.queue.runs.map((run) => run.id)).toEqual([
      "lms_run_queued",
      "lms_run_synced",
      "lms_run_failed"
    ]);
    expect(body.queue.runs.every((run) => run.tenantId === "tenant_northview")).toBe(true);
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "assignment.lms_sync"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("record_type = 'lms_sync_run'");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads launch work-order queue through Hyperdrive with org-scope visibility", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const now = Date.now();
    const isoFromNow = (hours: number) =>
      new Date(now + hours * 60 * 60 * 1000).toISOString();
    const basePayload = {
      category: "unit_activation",
      createdAt: isoFromNow(-4),
      description: "Coordinate district launch readiness.",
      priority: "normal",
      status: "open",
      tenantId: "tenant_northview",
      title: "Launch work order"
    };
    const fakeClient = fakePostgresClient({
      launchOperationsPolicyRows: [
        {
          settings: {
            launchOperationsPolicy: {
              dueSoonHours: 24,
              escalateOverdueHours: 48
            }
          }
        }
      ],
      launchWorkOrderOrganizationUnitRows: [
        {
          external_key: "district_northview",
          name: "Northview District",
          parent_external_key: null,
          status: "active",
          type: "district"
        },
        {
          external_key: "school_a",
          name: "Northview Elementary",
          parent_external_key: "district_northview",
          status: "active",
          type: "school"
        },
        {
          external_key: "school_archived",
          name: "Archived Campus",
          parent_external_key: "district_northview",
          status: "archived",
          type: "school"
        },
        {
          external_key: "school_other",
          name: "Other Campus",
          parent_external_key: null,
          status: "active",
          type: "school"
        }
      ],
      launchWorkOrderRows: [
        {
          external_key: "wo_blocked_breached",
          organization_unit_external_key: "district_northview",
          organization_unit_name: "Northview District",
          payload: {
            ...basePayload,
            category: "policy_remediation",
            dueAt: isoFromNow(-72),
            escalationLevel: 3,
            id: "wo_blocked_breached",
            organizationUnitId: "district_northview",
            organizationUnitName: "Northview District",
            priority: "high",
            status: "blocked",
            title: "Resolve launch blocker"
          },
          status: "blocked",
          title: "Resolve launch blocker",
          updated_at: new Date(isoFromNow(-2))
        },
        {
          external_key: "wo_open_due_soon",
          organization_unit_external_key: "school_a",
          organization_unit_name: "Northview Elementary",
          payload: {
            ...basePayload,
            dueAt: isoFromNow(2),
            id: "wo_open_due_soon",
            organizationUnitId: "school_a",
            organizationUnitName: "Northview Elementary",
            ownerName: "Northview Admin",
            ownerUserId: "user_admin",
            priority: "urgent",
            title: "Activate school launch"
          },
          status: "open",
          title: "Activate school launch",
          updated_at: new Date(isoFromNow(-1))
        },
        {
          external_key: "wo_assigned_outside_scope",
          organization_unit_external_key: "school_other",
          organization_unit_name: "Other Campus",
          payload: {
            ...basePayload,
            category: "capacity_plan",
            dueAt: isoFromNow(48),
            id: "wo_assigned_outside_scope",
            organizationUnitId: "school_other",
            organizationUnitName: "Other Campus",
            ownerName: "Northview Admin",
            ownerUserId: "user_admin",
            priority: "high",
            status: "in_progress",
            title: "Review outside scope capacity"
          },
          status: "in_progress",
          title: "Review outside scope capacity",
          updated_at: new Date(isoFromNow(-1))
        },
        {
          external_key: "wo_completed",
          organization_unit_external_key: "district_northview",
          organization_unit_name: "Northview District",
          payload: {
            ...basePayload,
            completedAt: isoFromNow(-1),
            dueAt: isoFromNow(-24),
            id: "wo_completed",
            organizationUnitId: "district_northview",
            organizationUnitName: "Northview District",
            status: "completed",
            title: "Complete launch evidence handoff"
          },
          status: "completed",
          title: "Complete launch evidence handoff",
          updated_at: new Date(isoFromNow(-1))
        },
        {
          external_key: "wo_hidden_archived_child",
          organization_unit_external_key: "school_archived",
          organization_unit_name: "Archived Campus",
          payload: {
            ...basePayload,
            dueAt: isoFromNow(2),
            id: "wo_hidden_archived_child",
            organizationUnitId: "school_archived",
            organizationUnitName: "Archived Campus",
            ownerUserId: "user_other",
            title: "Archived campus launch"
          },
          status: "open",
          title: "Archived campus launch",
          updated_at: new Date(isoFromNow(-1))
        },
        {
          external_key: "wo_hidden_other_school",
          organization_unit_external_key: "school_other",
          organization_unit_name: "Other Campus",
          payload: {
            ...basePayload,
            dueAt: isoFromNow(2),
            id: "wo_hidden_other_school",
            organizationUnitId: "school_other",
            organizationUnitName: "Other Campus",
            ownerUserId: "user_other",
            title: "Other campus launch"
          },
          status: "open",
          title: "Other campus launch",
          updated_at: new Date(isoFromNow(-1))
        }
      ],
      sessionRows: [
        sessionAuthorityRow({
          organizationUnitId: "district_northview",
          organizationUnitName: "Northview District",
          proof: sessionProof,
          roles: ["school_admin"]
        })
      ]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/launch-work-orders", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      launchWorkOrderQueuePreviewEnv(),
      context()
    );
    const body = await response.json() as {
      queue: {
        assignedToMe: number;
        blocked: number;
        breached: number;
        canManageAll: boolean;
        completed: number;
        dueSoon: number;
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
        visibleScope: string;
        workOrders: { id: string; slaStatus?: string; tenantId: string }[];
      };
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.queue).toMatchObject({
      assignedToMe: 2,
      blocked: 1,
      breached: 1,
      canManageAll: false,
      completed: 1,
      dueSoon: 1,
      inProgress: 1,
      maxEscalationLevel: 3,
      open: 1,
      overdue: 1,
      slaReviewRecommended: true,
      tenantId: "tenant_northview",
      total: 4,
      unassigned: 1,
      urgent: 1,
      visibleOrganizationUnitId: "district_northview",
      visibleOrganizationUnitName: "Northview District",
      visibleScope: "organization_unit"
    });
    expect(body.queue.workOrders.map((workOrder) => workOrder.id)).toEqual([
      "wo_blocked_breached",
      "wo_open_due_soon",
      "wo_assigned_outside_scope",
      "wo_completed"
    ]);
    expect(body.queue.workOrders.every((workOrder) => workOrder.tenantId === "tenant_northview"))
      .toBe(true);
    expect(body.queue.workOrders.map((workOrder) => workOrder.slaStatus)).toEqual([
      "breached",
      "due_soon",
      "on_track",
      "on_track"
    ]);
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.text).toContain("user_organization_unit_external_key");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "implementation.manage"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_organization_units unit");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[5]?.text).toContain("FROM enterprise_tenants");
    expect(fakeClient.calls[5]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[6]?.text).toContain("record_type = 'launch_work_order'");
    expect(fakeClient.calls[6]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[7]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads incident queue through Hyperdrive with tenant RLS context and implementation permission", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const incidentBase = {
      description: "Incident responders are tracking a production-impacting classroom workflow.",
      impact: "Teachers may experience delayed classroom publication.",
      ownerName: "Incident Commander",
      ownerRole: "platform_ops",
      runbookSteps: [
        {
          dueAt: "2036-06-25T12:00:00.000Z",
          evidence: "PagerDuty incident and status page update linked.",
          id: "step_notify",
          ownerRole: "platform_ops",
          status: "completed",
          title: "Notify stakeholders"
        }
      ],
      tenantId: "tenant_northview",
      timeline: [
        {
          actorId: "user_admin",
          actorName: "Northview Admin",
          createdAt: "2026-06-25T09:00:00.000Z",
          id: "event_created",
          message: "Incident opened from service-health degradation.",
          type: "created"
        }
      ]
    };
    const fakeClient = fakePostgresClient({
      incidentRows: [
        {
          external_key: "incident_breached",
          payload: {
            ...incidentBase,
            category: "availability",
            createdAt: "2026-06-25T10:00:00.000Z",
            dueAt: "2026-06-25T10:30:00.000Z",
            id: "incident_breached",
            severity: "sev2",
            slaStatus: "breached",
            status: "triaging",
            title: "API degradation",
            updatedAt: "2026-06-25T10:05:00.000Z"
          },
          status: "triaging",
          title: "API degradation",
          updated_at: new Date("2026-06-25T10:05:00.000Z")
        },
        {
          external_key: "incident_due_soon",
          payload: {
            ...incidentBase,
            category: "security",
            createdAt: "2026-06-25T11:00:00.000Z",
            dueAt: "2036-06-25T12:00:00.000Z",
            id: "incident_due_soon",
            severity: "sev1",
            slaStatus: "due_soon",
            status: "open",
            title: "Suspicious sign-in escalation",
            updatedAt: "2026-06-25T11:05:00.000Z"
          },
          status: "open",
          title: "Suspicious sign-in escalation",
          updated_at: new Date("2026-06-25T11:05:00.000Z")
        },
        {
          external_key: "incident_resolved",
          payload: {
            ...incidentBase,
            category: "lms_sync",
            createdAt: "2026-06-25T09:00:00.000Z",
            dueAt: "2026-06-25T13:00:00.000Z",
            id: "incident_resolved",
            resolvedAt: "2026-06-25T09:45:00.000Z",
            severity: "sev1",
            slaStatus: "resolved",
            status: "resolved",
            title: "LMS sync delay",
            updatedAt: "2026-06-25T09:45:00.000Z"
          },
          status: "resolved",
          title: "LMS sync delay",
          updated_at: new Date("2026-06-25T09:45:00.000Z")
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/incidents", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      incidentQueuePreviewEnv(),
      context()
    );
    const body = await response.json() as {
      queue: {
        active: number;
        breached: number;
        dueSoon: number;
        incidents: { id: string; slaStatus?: string; tenantId: string }[];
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
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.queue).toMatchObject({
      active: 2,
      breached: 1,
      dueSoon: 1,
      mitigating: 0,
      open: 1,
      postmortemRequired: 0,
      resolved: 1,
      sev1: 1,
      sev2: 1,
      tenantId: "tenant_northview",
      total: 3,
      triaging: 1
    });
    expect(body.queue.incidents.map((incident) => incident.id)).toEqual([
      "incident_due_soon",
      "incident_breached",
      "incident_resolved"
    ]);
    expect(body.queue.incidents.every((incident) => incident.tenantId === "tenant_northview"))
      .toBe(true);
    expect(body.queue.incidents.map((incident) => incident.slaStatus)).toEqual([
      "due_soon",
      "breached",
      "resolved"
    ]);
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "implementation.manage"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("record_type = 'enterprise_incident'");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads review task queue through Hyperdrive with tenant RLS context and approval review permission", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      reviewTaskRows: [
        {
          external_key: "task_overdue",
          payload: {
            approvalId: "approval_overdue",
            approvalRequestType: "resource",
            assignedRole: "curriculum_lead",
            createdAt: "2026-06-25T08:00:00.000Z",
            dueAt: "2026-06-25T09:00:00.000Z",
            escalationNote: "SLA is under pressure; assign a curriculum reviewer.",
            id: "task_overdue",
            notificationId: "notification_overdue",
            organizationUnitId: "org_school_northview",
            organizationUnitName: "Northview Elementary",
            priority: "urgent",
            slaHours: 48,
            status: "open",
            taskType: "resource_approval",
            tenantId: "tenant_northview",
            title: "Review overdue worksheet"
          },
          status: "open",
          title: "Review overdue worksheet",
          updated_at: new Date("2026-06-25T09:00:00.000Z")
        },
        {
          external_key: "task_in_progress",
          payload: {
            approvalId: "approval_progress",
            approvalRequestType: "template_version",
            assignedRole: "reviewer",
            assignedToName: "Curriculum Reviewer",
            assignedToUserId: "user_reviewer",
            createdAt: "2036-06-25T08:00:00.000Z",
            dueAt: "2036-06-26T08:00:00.000Z",
            id: "task_in_progress",
            priority: "high",
            slaHours: 24,
            sourceTemplateId: "template_math",
            sourceTemplateVersion: 3,
            sourceTemplateVersionId: "template_math_v3",
            status: "in_progress",
            taskType: "template_version_approval",
            tenantId: "tenant_northview",
            title: "Review template version"
          },
          status: "in_progress",
          title: "Review template version",
          updated_at: new Date("2036-06-25T08:10:00.000Z")
        },
        {
          external_key: "task_completed",
          payload: {
            approvalId: "approval_completed",
            approvalRequestType: "session_policy_exception",
            assignedRole: "owner",
            completedAt: "2026-06-25T08:30:00.000Z",
            completedById: "user_owner",
            completedByName: "Owner",
            createdAt: "2026-06-25T07:00:00.000Z",
            dueAt: "2026-06-25T11:00:00.000Z",
            id: "task_completed",
            priority: "urgent",
            slaHours: 4,
            status: "completed",
            taskType: "session_policy_exception_approval",
            tenantId: "tenant_northview",
            title: "Review session policy exception"
          },
          status: "completed",
          title: "Review session policy exception",
          updated_at: new Date("2026-06-25T08:30:00.000Z")
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/review-tasks", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      reviewTaskQueuePreviewEnv(),
      context()
    );
    const body = await response.json() as {
      queue: {
        completed: number;
        inProgress: number;
        open: number;
        overdue: number;
        tasks: { id: string; status: string; tenantId: string }[];
        tenantId: string;
        urgent: number;
      };
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.queue).toMatchObject({
      completed: 1,
      inProgress: 1,
      open: 0,
      overdue: 1,
      tenantId: "tenant_northview",
      urgent: 1
    });
    expect(body.queue.tasks.map((task) => task.id)).toEqual([
      "task_overdue",
      "task_in_progress",
      "task_completed"
    ]);
    expect(body.queue.tasks.map((task) => task.status)).toEqual([
      "overdue",
      "in_progress",
      "completed"
    ]);
    expect(body.queue.tasks.every((task) => task.tenantId === "tenant_northview")).toBe(true);
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "approval.review"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("record_type = 'review_task'");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads AI operations evidence through Hyperdrive with digest verification and PostgreSQL session authority", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const passedPayload = {
      category: "ai_provider_failover",
      checks: {
        failed: [],
        passed: 4,
        total: 4
      },
      completedAt: "2026-06-25T10:00:00.000Z",
      evidence: ["AI provider failover evidence archived."],
      generatedAt: "2026-06-25T10:00:00.000Z",
      id: "ai_provider_failover_001",
      incidentUse: "Incident responders can verify bounded failover.",
      recommendations: ["Attach this PostgreSQL operational record."],
      releaseGate: "verify:enterprise-ai-eval-failover",
      severity: "info",
      sourceAction: "ai_operations_evidence_archive",
      sourceEntityId: "verify:enterprise-ai-eval-failover",
      sourceEntityType: "enterprise_readiness_report",
      sourceReport: {
        path: "work/enterprise-ai-eval-failover-report.json",
        sha256: "sha256:abc"
      },
      status: "passed",
      tenantId: "tenant_northview",
      title: "AI provider failover evidence"
    };
    const fakeClient = fakePostgresClient({
      aiOperationsEvidenceRows: [
        sealedAiOperationsEvidenceRow({
          externalKey: "ai_provider_failover_001",
          payload: passedPayload,
          recordType: "ai_provider_failover_evidence"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request(
        "https://api.digentra.example/api/enterprise/ai/operations-evidence?category=ai_provider_failover&status=passed&releaseGate=verify:enterprise-ai-eval-failover&limit=1&exportProfile=procurement",
        {
          headers: {
            "X-Digentra-Session-Token": sessionProof.token,
            "X-Digentra-Tenant-Id": "tenant_northview"
          }
        }
      ),
      aiOperationsEvidencePreviewEnv(),
      context()
    );
    const body = await response.json() as {
      result: {
        evidence: { id: string; status: string; tenantId: string }[];
        exportBundle: {
          checklist: string[];
          filters: {
            category: string;
            exportProfile: string;
            limit: number;
            releaseGate: string;
            status: string;
          };
          includedRecordIds: string[];
          profile: string;
          summary: {
            byCategory: Record<string, number>;
            critical: number;
            failed: number;
            passed: number;
            total: number;
          };
        };
      };
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.result.evidence.map((record) => ({
      id: record.id,
      status: record.status,
      tenantId: record.tenantId
    }))).toEqual([
      {
        id: "ai_provider_failover_001",
        status: "passed",
        tenantId: "tenant_northview"
      }
    ]);
    expect(body.result.exportBundle).toMatchObject({
      filters: {
        category: "ai_provider_failover",
        exportProfile: "procurement",
        limit: 1,
        releaseGate: "verify:enterprise-ai-eval-failover",
        status: "passed"
      },
      includedRecordIds: ["ai_provider_failover_001"],
      profile: "procurement",
      summary: {
        byCategory: {
          ai_evaluation_regression: 0,
          ai_provider_failover: 1,
          ai_provider_observability: 0
        },
        critical: 0,
        failed: 0,
        passed: 1,
        total: 1
      }
    });
    expect(body.result.exportBundle.checklist).toContain(
      "Procurement packet can cite the included passed evidence records."
    );
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "security.manage"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("record_type = ANY($2::text[])");
    expect(fakeClient.calls[4]?.text).toContain("payload_sha256");
    expect(fakeClient.calls[4]?.values).toEqual([
      expectedTenantUuid,
      ["ai_provider_failover_evidence"],
      "passed",
      "verify:enterprise-ai-eval-failover",
      1
    ]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rejects service-health when the session lacks enterprise.read permission", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      permissionAllowed: false,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["student"] })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/service-health", {
        headers: {
          Authorization: `Bearer ${sessionProof.token}`,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      serviceHealthPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_permission_denied",
      success: false
    });
    expect(response.status).toBe(403);
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.some((call) => call.text.includes("service_health_check"))).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rejects service-health when the token hash is not authoritative in PostgreSQL", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient();
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/service-health", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      serviceHealthPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_invalid",
      success: false
    });
    expect(response.status).toBe(401);
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.some((call) => call.text.includes("service_health_check"))).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rejects service-health when the session proof has no issued token id", async () => {
    const sessionProof = createWorkerSessionProof();
    const { tokenId: _tokenId, ...payloadWithoutTokenId } = sessionProof.payload;
    const token = `dst1.${base64UrlJson(payloadWithoutTokenId)}.${"a".repeat(43)}`;
    const staleProof = {
      ...sessionProof,
      hash: `sha256:${createHash("sha256").update(token.trim(), "utf8").digest("hex")}`,
      payload: payloadWithoutTokenId as WorkerSessionProofFixture["payload"],
      token
    };
    const fakeClient = fakePostgresClient({
      sessionRows: [sessionAuthorityRow({ proof: staleProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/service-health", {
        headers: {
          "X-Digentra-Session-Token": staleProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      serviceHealthPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_invalid",
      success: false
    });
    expect(response.status).toBe(401);
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.some((call) => call.text.includes("service_health_check"))).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back service-health transactions without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failServiceHealthSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/service-health", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      serviceHealthPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "service_health_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back support SLA transactions without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failSupportSlaSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/support-sla", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      supportSlaPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "support_sla_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back accessibility transactions without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAccessibilitySelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/accessibility", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      accessibilityPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "accessibility_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back analytics reads when the payload digest is not authoritative", async () => {
    const sessionProof = createWorkerSessionProof();
    const analyticsPayload = {
      activeStudents: 360,
      activeTeachers: 18,
      approvalQueueCount: 7,
      averageGenerationSeconds: 11.5,
      byResourceType: [
        { count: 90, resourceType: "worksheet" }
      ],
      pdfExportsThisMonth: 42,
      resourcesGeneratedThisMonth: 144
    };
    const fakeClient = fakePostgresClient({
      analyticsRows: [
        sealedAnalyticsRow({
          payload: analyticsPayload,
          tamperDigest: true
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/analytics", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      analyticsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "analytics_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back analytics SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAnalyticsSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/analytics", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      analyticsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "analytics_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rejects invalid generated resource limits before opening PostgreSQL", async () => {
    const sessionProof = createWorkerSessionProof();
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/resources/generated?limit=1000", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      generatedResourcesPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "invalid_query_parameter",
      success: false
    });
    expect(response.status).toBe(400);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rolls back generated resource cross-tenant rows without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      resourceRows: [
        generatedResourceRow({
          tenantExternalKey: "tenant_other"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/resources/generated", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      generatedResourcesPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "generated_resources_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back generated resource SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failGeneratedResourcesSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/resources/generated", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      generatedResourcesPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "generated_resources_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back usage report digest failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      analyticsRows: [
        sealedAnalyticsRow({
          payload: {
            activeStudents: 360,
            activeTeachers: 18,
            approvalQueueCount: 7,
            averageGenerationSeconds: 11.5,
            byResourceType: [{ count: 90, resourceType: "worksheet" }],
            pdfExportsThisMonth: 42,
            resourcesGeneratedThisMonth: 144
          }
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })],
      usageReportPlanUsageRows: [
        sealedUsageOperationalRow({
          externalKey: "plan_usage_snapshot",
          payload: {
            activeTeacherSeats: 18,
            billingStatus: "active",
            invitedTeacherSeats: 2,
            organizationUsage: [],
            plan: "district",
            studentLimit: 2500,
            studentsUsed: 360,
            teacherSeatLimit: 120,
            teacherSeatsUsed: 20,
            tenantId: "tenant_northview",
            updatedAt: "2026-06-25T09:00:00.000Z"
          },
          recordType: "plan_usage_snapshot",
          tamperDigest: true
        })
      ]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/reports/usage", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      usageReportPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "usage_report_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back usage report SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      analyticsRows: [
        sealedAnalyticsRow({
          payload: {
            activeStudents: 360,
            activeTeachers: 18,
            approvalQueueCount: 7,
            averageGenerationSeconds: 11.5,
            byResourceType: [{ count: 90, resourceType: "worksheet" }],
            pdfExportsThisMonth: 42,
            resourcesGeneratedThisMonth: 144
          }
        })
      ],
      failUsageReportPlanLimitSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })],
      usageReportPlanUsageRows: [
        sealedUsageOperationalRow({
          externalKey: "plan_usage_snapshot",
          payload: {
            activeTeacherSeats: 18,
            billingStatus: "active",
            invitedTeacherSeats: 2,
            organizationUsage: [],
            plan: "district",
            studentLimit: 2500,
            studentsUsed: 360,
            teacherSeatLimit: 120,
            teacherSeatsUsed: 20,
            tenantId: "tenant_northview",
            updatedAt: "2026-06-25T09:00:00.000Z"
          },
          recordType: "plan_usage_snapshot"
        })
      ]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/reports/usage", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      usageReportPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "usage_report_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI budget reads when approved model cost policy is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiBudgetCostPolicyRows: [
        {
          cost_policy: {
            tenantMonthlyBudgetCents: "not-a-number"
          }
        }
      ],
      aiBudgetUsageRows: [
        {
          reserved_cents: "100",
          used_cents: "200"
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/budget", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiBudgetPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_budget_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI budget SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAiBudgetUsageSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/budget", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiBudgetPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_budget_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI model configs when PostgreSQL row authority is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiModelConfigRows: [
        {
          capabilities: {},
          cost_policy: {},
          created_at: "2026-06-25T08:00:00.000Z",
          display_name: "Malformed tenant model",
          id: "model_config_malformed",
          modality: "text",
          model_id: "gemini-3.5-flash",
          provider_key: "google",
          safety_policy: {},
          status: "approved",
          tenant_external_key: "tenant_other",
          updated_at: "2026-06-25T09:00:00.000Z"
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/model-configs", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiModelConfigsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_model_configs_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI model config SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAiModelConfigsSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/model-configs", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiModelConfigsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_model_configs_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI provider observability when PostgreSQL row authority is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiModelConfigRows: [],
      aiProviderObservabilityJobRows: [
        {
          completed_at: new Date("2026-06-25T11:00:00.000Z"),
          cost_cents: 1,
          created_at: new Date("2026-06-25T10:59:00.000Z"),
          error_message: null,
          external_gateway_request_id: null,
          external_request_id: null,
          id: "job_malformed",
          input: {},
          latency_ms: 100,
          metadata: {
            modality: "spaceship"
          },
          model_id: "gemini-3.5-flash",
          output: {},
          prompt_hash: null,
          provider_key: "google",
          requested_by_external_key: null,
          status: "succeeded",
          tenant_external_key: "tenant_northview",
          updated_at: new Date("2026-06-25T11:00:01.000Z")
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/provider-observability", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiProviderObservabilityPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_provider_observability_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI provider observability SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAiProviderObservabilityJobsSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/provider-observability", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiProviderObservabilityPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_provider_observability_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI evaluation regression SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAiSafetyEvaluationsSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/evaluation-regressions", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiEvaluationRegressionsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_evaluation_regressions_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI policy decision SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAiPolicyDecisionsSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/policy-decisions", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiPolicyDecisionsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_policy_decisions_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI policy decisions when PostgreSQL row authority is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiPolicyDecisionRows: [
        {
          actor_external_key: "user_admin",
          actor_name: "Admin Lead",
          actor_user_id: "uuid_user_admin",
          action: "resource.generate",
          context: {
            allowed: false,
            entityType: "resource",
            requiresApproval: false,
            ruleIds: []
          },
          created_at: new Date("2026-06-25T12:00:00.000Z"),
          effect: "allow",
          external_key: "policy_decision_conflict",
          id: "uuid_policy_decision_conflict",
          reasons: ["Conflicting policy state should fail closed."]
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/policy-decisions", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiPolicyDecisionsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_policy_decisions_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI safety evaluations when PostgreSQL payload authority is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiSafetyEvaluationRows: [
        {
          completed_at: new Date("2026-06-25T11:00:00.000Z"),
          created_at: new Date("2026-06-25T10:59:00.000Z"),
          external_key: "eval_malformed",
          id: "job_malformed",
          input: {
            sourceTopic: "Fractions"
          },
          output: {
            flags: [],
            gradeLevel: "Grade 5",
            promptPolicyVersion: "digentra-resource-policy-2026-06",
            resourceTitle: "Malformed resource",
            resourceType: "worksheet",
            riskLevel: "high",
            status: "blocked",
            subject: "Mathematics",
            teacherReviewRequired: true
          },
          prompt_hash: "fingerprint_malformed",
          provider_key: "openai",
          requester_external_key: "user_reviewer",
          requester_name: "Curriculum Reviewer",
          requested_by_user_id: "uuid_user_reviewer"
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai-safety/evaluations", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiSafetyEvaluationsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_safety_evaluations_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI safety evaluations SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAiSafetyEvaluationsSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai-safety/evaluations", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiSafetyEvaluationsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_safety_evaluations_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back legal privacy transactions without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failLegalPrivacySelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/legal-privacy", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      legalPrivacyPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "legal_privacy_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back procurement readiness transactions without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failProcurementOperationalSelect: true,
      procurementIdentityCountRows: [
        {
          active_sessions: 1,
          active_students: 10,
          active_teachers: 2,
          completed_access_reviews: 1,
          deprovisioned_teachers: 0,
          revoked_sessions: 0
        }
      ],
      procurementTenantProfileRows: [procurementTenantProfileRow()],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/procurement-readiness", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      procurementReadinessPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "procurement_readiness_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back LMS sync queue transactions without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failLmsSyncQueueSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/lms-sync-queue", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      lmsSyncQueuePreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "lms_sync_queue_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back incident queue reads when PostgreSQL payload tenant is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      incidentRows: [
        {
          external_key: "incident_malformed",
          payload: {
            category: "security",
            createdAt: "2026-06-25T10:00:00.000Z",
            description: "Malformed incident should not cross the Worker boundary.",
            dueAt: "2026-06-25T12:00:00.000Z",
            id: "incident_malformed",
            impact: "Tenant mismatch would leak incident context.",
            ownerRole: "platform_ops",
            runbookSteps: [],
            severity: "sev1",
            status: "open",
            tenantId: "tenant_other",
            timeline: [],
            title: "Malformed incident"
          },
          status: "open",
          title: "Malformed incident",
          updated_at: new Date("2026-06-25T10:00:00.000Z")
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/incidents", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      incidentQueuePreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "incident_queue_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back incident queue SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failIncidentQueueSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/incidents", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      incidentQueuePreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "incident_queue_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back launch work-order reads when PostgreSQL payload tenant is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      launchOperationsPolicyRows: [
        {
          settings: {
            launchOperationsPolicy: {
              dueSoonHours: 24,
              escalateOverdueHours: 48
            }
          }
        }
      ],
      launchWorkOrderOrganizationUnitRows: [
        {
          external_key: "district_northview",
          name: "Northview District",
          parent_external_key: null,
          status: "active",
          type: "district"
        }
      ],
      launchWorkOrderRows: [
        {
          external_key: "wo_malformed",
          organization_unit_external_key: "district_northview",
          organization_unit_name: "Northview District",
          payload: {
            category: "unit_activation",
            createdAt: "2026-06-25T08:00:00.000Z",
            description: "Malformed work order should not cross the Worker boundary.",
            dueAt: "2036-06-25T10:00:00.000Z",
            id: "wo_malformed",
            organizationUnitId: "district_northview",
            organizationUnitName: "Northview District",
            priority: "urgent",
            status: "open",
            tenantId: "tenant_other",
            title: "Malformed launch work order"
          },
          status: "open",
          title: "Malformed launch work order",
          updated_at: new Date("2026-06-25T08:00:00.000Z")
        }
      ],
      sessionRows: [
        sessionAuthorityRow({
          organizationUnitId: "district_northview",
          organizationUnitName: "Northview District",
          proof: sessionProof
        })
      ]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/launch-work-orders", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      launchWorkOrderQueuePreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "launch_work_order_queue_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back launch work-order SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failLaunchWorkOrderQueueSelect: true,
      launchOperationsPolicyRows: [
        {
          settings: {
            launchOperationsPolicy: {
              dueSoonHours: 24,
              escalateOverdueHours: 48
            }
          }
        }
      ],
      launchWorkOrderOrganizationUnitRows: [
        {
          external_key: "district_northview",
          name: "Northview District",
          parent_external_key: null,
          status: "active",
          type: "district"
        }
      ],
      sessionRows: [
        sessionAuthorityRow({
          organizationUnitId: "district_northview",
          organizationUnitName: "Northview District",
          proof: sessionProof
        })
      ]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/launch-work-orders", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      launchWorkOrderQueuePreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "launch_work_order_queue_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back review task queue reads when PostgreSQL payload tenant is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      reviewTaskRows: [
        {
          external_key: "task_malformed",
          payload: {
            approvalId: "approval_malformed",
            approvalRequestType: "resource",
            assignedRole: "curriculum_lead",
            createdAt: "2026-06-25T08:00:00.000Z",
            dueAt: "2026-06-25T10:00:00.000Z",
            id: "task_malformed",
            priority: "urgent",
            slaHours: 48,
            status: "open",
            taskType: "resource_approval",
            tenantId: "tenant_other",
            title: "Malformed review task"
          },
          status: "open",
          title: "Malformed review task",
          updated_at: new Date("2026-06-25T08:00:00.000Z")
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/review-tasks", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      reviewTaskQueuePreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "review_task_queue_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back review task queue SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failReviewTaskQueueSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/review-tasks", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      reviewTaskQueuePreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "review_task_queue_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI operations evidence reads when the payload digest is not authoritative", async () => {
    const sessionProof = createWorkerSessionProof();
    const payload = {
      category: "ai_provider_failover",
      checks: {
        failed: [],
        passed: 4,
        total: 4
      },
      completedAt: "2026-06-25T10:00:00.000Z",
      evidence: ["AI provider failover evidence archived."],
      generatedAt: "2026-06-25T10:00:00.000Z",
      id: "ai_provider_failover_001",
      incidentUse: "Incident responders can verify bounded failover.",
      recommendations: ["Attach this PostgreSQL operational record."],
      releaseGate: "verify:enterprise-ai-eval-failover",
      severity: "info",
      sourceAction: "ai_operations_evidence_archive",
      sourceEntityId: "verify:enterprise-ai-eval-failover",
      sourceEntityType: "enterprise_readiness_report",
      sourceReport: {
        path: "work/enterprise-ai-eval-failover-report.json",
        sha256: "sha256:abc"
      },
      status: "passed",
      tenantId: "tenant_northview",
      title: "AI provider failover evidence"
    };
    const fakeClient = fakePostgresClient({
      aiOperationsEvidenceRows: [
        sealedAiOperationsEvidenceRow({
          externalKey: "ai_provider_failover_001",
          payload,
          recordType: "ai_provider_failover_evidence",
          tamperDigest: true
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/operations-evidence", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiOperationsEvidencePreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_operations_evidence_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI operations evidence SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAiOperationsEvidenceSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request(
        "https://api.digentra.example/api/enterprise/ai/operations-evidence?category=ai_provider_failover",
        {
          headers: {
            "X-Digentra-Session-Token": sessionProof.token,
            "X-Digentra-Tenant-Id": "tenant_northview"
          }
        }
      ),
      aiOperationsEvidencePreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_operations_evidence_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI outbox event SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAiOutboxEventsSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiOutboxEventsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_outbox_events_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI outbox event reads when payload carries secret-shaped fields", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiOutboxEventRows: [
        aiOutboxEventRow({
          id: "outbox_secret_payload",
          payload: {
            apiKey: "sk-should-never-leave-postgres",
            jobId: "job_ai_generation_secret",
            status: "succeeded"
          }
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiOutboxEventsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_outbox_events_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("sk-should-never-leave-postgres");
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI jobs SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAiJobsSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiJobsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_jobs_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("returns not_found for missing AI job detail without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiJobDetailRows: [],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs/job_missing", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiJobsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(404);
    expect(body).toEqual({
      error: "not_found",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI job detail SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAiJobDetailSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs/job_ai_generation_001", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiJobsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_job_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI job detail when PostgreSQL returns a cross-tenant row", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiJobDetailRows: [
        aiGenerationJobRow({
          id: "job_cross_tenant",
          tenantId: "tenant_other"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs/job_cross_tenant", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiJobsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_job_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("tenant_other");
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI media asset SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAiMediaAssetsSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_media_assets_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI media asset signed access when PostgreSQL cannot find the asset", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiMediaAssetRows: [],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_missing/access", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "ai_media_asset_not_found",
      success: false
    });
    expect(response.status).toBe(404);
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI media asset signed access SQL failures without leaking storage or database secrets", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAiMediaAssetsSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_001/access", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiMediaAssetsPreviewEnv({
        ENTERPRISE_MEDIA_STORAGE_ACCESS_KEY_ID: "R2_ACCESS_KEY",
        ENTERPRISE_MEDIA_STORAGE_BUCKET: "digentra-media",
        ENTERPRISE_MEDIA_STORAGE_ENDPOINT: "https://media-storage.example",
        ENTERPRISE_MEDIA_STORAGE_REGION: "us-east-1",
        ENTERPRISE_MEDIA_STORAGE_SECRET_ACCESS_KEY: "super-secret-r2-key"
      }),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_media_asset_access_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("super-secret-r2-key");
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI media asset signed access when the asset is not available", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiMediaAssetRows: [
        aiMediaAssetRow({
          id: "media_asset_quarantined",
          status: "quarantined"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_quarantined/access", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body).toEqual({
      error: "ai_media_asset_not_available",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("tenant_northview/ai");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("commits the AI media asset access read and fails closed when storage signing is not configured", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiMediaAssetRows: [
        aiMediaAssetRow({
          id: "media_asset_storage_missing",
          storageProvider: "r2"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_storage_missing/access", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body).toEqual({
      error: "ai_media_asset_storage_not_configured",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("COMMIT");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI media asset lifecycle writes when a deleted asset is quarantined", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiMediaAssetRows: [
        aiMediaAssetRow({
          createdAt: "2026-06-25T08:59:00.000Z",
          deletedAt: "2026-06-25T09:00:00.000Z",
          id: "media_asset_deleted",
          status: "deleted"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_deleted/quarantine", {
        body: JSON.stringify({ reason: "Safety review hold." }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body).toEqual({
      error: "ai_media_asset_already_deleted",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("tenant_northview/ai");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.some((call) =>
      call.text.includes("UPDATE enterprise_media_assets assets")
    )).toBe(false);
    expect(fakeClient.calls.some((call) =>
      call.text.includes("INSERT INTO enterprise_outbox_events")
    )).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("keeps AI media asset delete idempotent without creating duplicate outbox events", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiMediaAssetRows: [
        aiMediaAssetRow({
          createdAt: "2026-06-25T08:59:00.000Z",
          deletedAt: "2026-06-25T09:00:00.000Z",
          id: "media_asset_deleted",
          status: "deleted"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_deleted", {
        body: JSON.stringify({ reason: "Retry after timeout." }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "DELETE"
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      mediaAsset: {
        deletedAt: string;
        id: string;
        status: string;
      };
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(body.mediaAsset).toEqual(expect.objectContaining({
      deletedAt: "2026-06-25T09:00:00.000Z",
      id: "media_asset_deleted",
      status: "deleted"
    }));
    expect(fakeClient.calls.map((call) => call.text)).toContain("COMMIT");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("ROLLBACK");
    expect(fakeClient.calls.some((call) =>
      call.text.includes("UPDATE enterprise_media_assets assets")
    )).toBe(false);
    expect(fakeClient.calls.some((call) =>
      call.text.includes("INSERT INTO enterprise_outbox_events")
    )).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI media asset lifecycle writes when transactional outbox insert fails", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiMediaAssetLifecycleMutationRows: [
        aiMediaAssetRow({
          id: "media_asset_001",
          metadata: {
            lifecycle: {
              action: "quarantine",
              actorExternalKey: "user_admin",
              reason: "Safety review hold.",
              updatedAt: "2026-06-25T09:22:00.000Z"
            },
            modality: "image",
            providerKey: "fal",
            source: "provider_result"
          },
          status: "quarantined"
        })
      ],
      aiMediaAssetRows: [
        aiMediaAssetRow({
          id: "media_asset_001"
        })
      ],
      failAiMediaAssetLifecycleOutboxInsert: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client),
      now: () => new Date("2026-06-25T09:22:00.000Z")
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_001/quarantine", {
        body: JSON.stringify({ reason: "Safety review hold." }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_media_asset_lifecycle_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(JSON.stringify(body)).not.toContain("Safety review hold.");
    expect(fakeClient.calls.some((call) =>
      call.text.includes("UPDATE enterprise_media_assets assets")
    )).toBe(true);
    expect(fakeClient.calls.some((call) =>
      call.text.includes("INSERT INTO enterprise_outbox_events")
    )).toBe(true);
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI media assets when PostgreSQL metadata carries secret-shaped fields", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiMediaAssetRows: [
        aiMediaAssetRow({
          id: "media_asset_secret_metadata",
          metadata: {
            apiKey: "sk-should-never-leave-media-assets",
            modality: "image",
            source: "provider_result"
          }
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_media_assets_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("sk-should-never-leave-media-assets");
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI media assets when PostgreSQL returns a cross-tenant row", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiMediaAssetRows: [
        aiMediaAssetRow({
          id: "media_asset_cross_tenant",
          tenantId: "tenant_other"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_media_assets_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("tenant_other");
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI jobs when PostgreSQL payload carries secret-shaped fields", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiJobRows: [
        aiGenerationJobRow({
          id: "job_secret_input",
          input: {
            apiKey: "sk-should-never-leave-worker",
            subject: "Mathematics"
          }
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiJobsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_jobs_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("sk-should-never-leave-worker");
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back audit-log integrity SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAuditLogIntegritySelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["owner"] })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/audit-log/integrity", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      auditLogIntegrityPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "audit_log_integrity_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back audit-log SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAuditLogSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["owner"] })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/audit-log", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      auditLogPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "audit_log_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back audit-log rows whose tenant does not match the requested tenant", async () => {
    const sessionProof = createWorkerSessionProof();
    const crossTenantAudit = sealedAuditRow({
      action: "policy.updated",
      createdAt: "2026-06-25T09:00:00.000Z",
      entityId: "policy_ai",
      entityType: "enterprise_policy",
      externalKey: "audit_cross_tenant",
      previousHash: "GENESIS",
      tenantExternalKey: "tenant_southview"
    });
    const fakeClient = fakePostgresClient({
      auditLogRows: [crossTenantAudit],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["owner"] })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/audit-log", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      auditLogPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "audit_log_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("tenant_southview");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reports invalid audit-log integrity when the PostgreSQL hash chain is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const validFirstAudit = sealedAuditRow({
      action: "tenant.created",
      createdAt: "2026-06-25T08:00:00.000Z",
      entityId: "tenant_northview",
      entityType: "enterprise_tenant",
      externalKey: "audit_001",
      previousHash: "GENESIS"
    });
    const malformedSecondAudit = sealedAuditRow({
      action: "policy.updated",
      createdAt: "2026-06-25T09:00:00.000Z",
      entityId: "policy_ai",
      entityType: "enterprise_policy",
      externalKey: "audit_002",
      hash: "tampered_hash",
      previousHash: String(validFirstAudit.hash)
    });
    const fakeClient = fakePostgresClient({
      auditLogIntegrityRows: [malformedSecondAudit, validFirstAudit],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["owner"] })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/audit-log/integrity", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      auditLogIntegrityPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      integrity: {
        firstInvalidEntryId: "audit_002",
        firstInvalidReason: "Audit entry hash does not match its payload.",
        latestHash: String(validFirstAudit.hash),
        sealedEntries: 1,
        totalEntries: 2,
        valid: false
      },
      success: true
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI provider credential SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAiProviderCredentialsSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/provider-credentials", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiProviderCredentialsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_provider_credentials_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI provider credentials when PostgreSQL row authority is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiProviderCredentialRows: [
        {
          allowed_modalities: ["text", "unsafe_inline_secret"],
          created_at: new Date("2026-06-25T09:00:00.000Z"),
          credential_type: "external_vault",
          disabled_at: null,
          display_name: "Malformed Credential",
          external_key: "openai-malformed",
          id: "uuid_credential_malformed",
          last_used_at: null,
          metadata: {},
          provider_key: "openai",
          rotated_at: null,
          rotated_from_credential_id: null,
          rotation_due_at: null,
          rotation_reason: null,
          secret_ref: "vault://openai/malformed",
          status: "active",
          tenant_external_key: "tenant_northview",
          updated_at: new Date("2026-06-25T10:15:00.000Z")
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/provider-credentials", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiProviderCredentialsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_provider_credentials_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });
});
