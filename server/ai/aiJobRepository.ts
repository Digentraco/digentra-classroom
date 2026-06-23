import type { PoolClient } from "pg";
import { createHash } from "crypto";
import { legacyIdToUuid } from "../db/legacyIds";
import { getPostgresPool, withPostgresTransaction } from "../db/pool";
import { EnterpriseRepositoryError } from "../enterprise/enterpriseErrors";
import { enterpriseJsonStringForPostgres } from "../enterprise/enterprisePersistenceJson";
import type {
  AiJobStatus,
  AiModality,
  AiProviderKey,
  AiProviderResult,
  AiProviderSubmission
} from "./providers/types";
import {
  redactAiProviderErrorMessage,
  redactAiProviderPayload
} from "./providers/providerResilience";
import {
  sanitizeFalMediaAssetForPersistence,
  sanitizeFalMediaAssetListForPersistence,
  sanitizeFalResultDataForPersistence,
  sanitizeFalWebhookHeadersForPersistence,
  sanitizeFalWebhookPayloadForPersistence
} from "./providers/falResultSanitizer";
import type {
  EnterpriseAiBudgetSummary,
  EnterpriseAiJob,
  EnterpriseAiModelConfig,
  EnterpriseAiModelPolicyRollbackResult,
  EnterpriseAiProviderObservabilityReport,
  EnterpriseAiProviderCredential,
  EnterpriseAiProviderCredentialResponse,
  EnterpriseMediaAsset,
  EnterpriseOutboxEvent,
  EnterpriseWebhookEvent,
  RollbackEnterpriseAiModelPolicyInput,
  ProcessEnterpriseAiWebhookResult,
  UpsertEnterpriseAiModelConfigInput,
  UpsertEnterpriseAiProviderCredentialInput,
  SubmitEnterpriseAiJobInput
} from "../../src/features/enterprise/enterpriseAiJobs";
import { buildEnterpriseAiProviderObservabilityReport } from "./aiProviderObservability";

type JsonMap = Record<string, unknown>;

const MAX_AI_PROVIDER_COST_CENTS = 99_999_999.9999;
const AI_PROVIDER_COST_CENTS_SCALE = 4;
const AI_COST_POLICY_DECIMAL_STORAGE_PATTERN = /^[0-9]+([.][0-9]{1,4})?$/;
const MAX_AI_PROVIDER_LATENCY_MS = 2_147_483_647;

interface TenantIdentity {
  externalKey: string;
  id: string;
}

interface UserIdentity {
  externalKey?: string;
  id: string;
}

interface WebhookEventRegistration {
  event: EnterpriseWebhookEvent;
  replayed: boolean;
}

interface AiJobRow {
  id: string;
  tenant_external_key: string;
  requested_by_external_key: string | null;
  provider_key: AiProviderKey;
  model_id: string;
  status: AiJobStatus;
  external_request_id: string | null;
  external_gateway_request_id: string | null;
  prompt_hash: string | null;
  input: unknown;
  output: unknown;
  error_message: string | null;
  cost_cents: string | number | null;
  latency_ms: number | null;
  metadata: unknown;
  created_at: Date | string;
  updated_at: Date | string;
  completed_at: Date | string | null;
}

interface AiModelConfigRow {
  id: string;
  tenant_external_key: string | null;
  provider_key: AiProviderKey;
  model_id: string;
  display_name: string;
  modality: AiModality;
  status: EnterpriseAiModelConfig["status"];
  capabilities: unknown;
  safety_policy: unknown;
  cost_policy: unknown;
  created_at: Date | string;
  updated_at: Date | string;
}

interface AiProviderCredentialRow {
  id: string;
  tenant_external_key: string;
  provider_key: AiProviderKey;
  external_key: string | null;
  display_name: string;
  status: EnterpriseAiProviderCredential["status"];
  credential_type: EnterpriseAiProviderCredential["credentialType"];
  secret_ref: string;
  secret_hash: string | null;
  allowed_modalities: unknown;
  metadata: unknown;
  rotated_from_credential_id: string | null;
  rotation_reason: string | null;
  rotation_due_at: Date | string | null;
  rotated_at: Date | string | null;
  last_used_at: Date | string | null;
  disabled_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface MediaAssetRow {
  id: string;
  tenant_external_key: string;
  created_by_external_key: string | null;
  generation_job_id: string | null;
  storage_provider: EnterpriseMediaAsset["storageProvider"];
  storage_key: string;
  content_type: string;
  byte_size: string | number | null;
  checksum: string | null;
  status: EnterpriseMediaAsset["status"];
  metadata: unknown;
  created_at: Date | string;
  deleted_at: Date | string | null;
}

interface WebhookEventRow {
  id: string;
  tenant_external_key: string | null;
  provider_key: AiProviderKey;
  event_type: string;
  external_event_id: string | null;
  status: EnterpriseWebhookEvent["status"];
  headers: unknown;
  payload: unknown;
  error_message: string | null;
  received_at: Date | string;
  processed_at: Date | string | null;
}

interface OutboxEventRow {
  id: string;
  tenant_external_key: string | null;
  aggregate_type: string;
  aggregate_id: string | null;
  event_type: string;
  payload: unknown;
  status: EnterpriseOutboxEvent["status"];
  attempts: number;
  available_at: Date | string;
  created_at: Date | string;
  last_attempted_at: Date | string | null;
  last_error: string | null;
  processed_at: Date | string | null;
}

export interface CreateQueuedAiJobInput extends SubmitEnterpriseAiJobInput {
  promptHash?: string;
  requestedByExternalKey?: string;
  tenantExternalKey: string;
}

export interface ListAiGenerationJobsInput {
  limit?: number;
  tenantExternalKey: string;
}

export interface ClaimAiGenerationJobsForProviderPollingInput {
  limit?: number;
  pollStaleSeconds?: number;
  tenantExternalKey: string;
}

export interface ListAiModelConfigsInput {
  modality?: AiModality;
  providerKey?: AiProviderKey;
  tenantExternalKey: string;
}

export interface UpsertAiModelConfigRepositoryInput extends UpsertEnterpriseAiModelConfigInput {
  tenantExternalKey: string;
}

export interface ListAiProviderCredentialsInput {
  tenantExternalKey: string;
}

export interface UpsertAiProviderCredentialRepositoryInput extends UpsertEnterpriseAiProviderCredentialInput {
  tenantExternalKey: string;
}

export interface GetAiBudgetSummaryInput {
  tenantExternalKey: string;
}

export interface ListAiMediaAssetsInput {
  limit?: number;
  tenantExternalKey: string;
}

export interface GetAiMediaAssetInput {
  mediaAssetId: string;
  tenantExternalKey: string;
}

export interface QuarantineAiMediaAssetInput {
  actorExternalKey?: string;
  mediaAssetId: string;
  reason?: string;
  tenantExternalKey: string;
}

export interface DeleteAiMediaAssetInput {
  actorExternalKey?: string;
  mediaAssetId: string;
  reason?: string;
  tenantExternalKey: string;
}

export interface ListAiOutboxEventsInput {
  limit?: number;
  status?: EnterpriseOutboxEvent["status"];
  tenantExternalKey: string;
}

export interface ClaimAiOutboxEventsInput {
  limit?: number;
  staleProcessingSeconds?: number;
  tenantExternalKey: string;
}

export interface RecordAiOutboxDispatchSuccessInput {
  outboxEventId: string;
  tenantExternalKey: string;
}

export interface RecordAiOutboxDispatchFailureInput {
  errorMessage: string;
  exhausted: boolean;
  outboxEventId: string;
  retryAfterSeconds?: number;
  tenantExternalKey: string;
}

export interface RetryAiOutboxEventInput {
  outboxEventId: string;
  tenantExternalKey: string;
}

export interface GetAiProviderObservabilityReportInput {
  tenantExternalKey: string;
  windowHours?: number;
}

export interface RollbackAiModelPolicyRepositoryInput extends RollbackEnterpriseAiModelPolicyInput {
  actorExternalKey: string;
  modelConfigId: string;
  tenantExternalKey: string;
}

export interface ProcessFalAiWebhookInput {
  headers: Record<string, unknown>;
  payload: Record<string, unknown>;
  tenantExternalKey: string;
}

interface AiBudgetPeriod {
  end: string;
  start: string;
}

interface AiGenerationGovernanceDecision {
  budgetLimitCents: number;
  budgetPeriod: AiBudgetPeriod;
  credentialId: string;
  estimatedCostCents: number;
  modelConfigId: string;
}

export interface EnterpriseAiProviderRuntimeCredential {
  credentialExternalKey?: string;
  credentialId: string;
  credentialSecretRefPreview: string;
  credentialType: EnterpriseAiProviderCredential["credentialType"];
  credentials: () => string | undefined;
  providerKey: AiProviderKey;
}

export type AiProviderCredentialSecretResolver = (
  credential: EnterpriseAiProviderCredential
) => Promise<string | undefined> | string | undefined;

function asRecord(value: unknown): JsonMap {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as JsonMap;
  }

  return {};
}

export function aiModelPolicyJsonForPersistence(policy: unknown): string {
  return enterpriseJsonStringForPostgres(policy ?? {});
}

function isoFrom(value: Date | string | null | undefined): string | undefined {
  if (!value) {
    return undefined;
  }

  return value instanceof Date ? value.toISOString() : value;
}

function mapAiJobRow(row: AiJobRow): EnterpriseAiJob {
  const metadata = asRecord(row.metadata);

  return {
    id: row.id,
    tenantId: row.tenant_external_key,
    requestedByUserId: row.requested_by_external_key ?? undefined,
    providerKey: row.provider_key,
    modelId: row.model_id,
    modality: (metadata.modality as AiModality | undefined) ?? "multimodal",
    status: row.status,
    externalRequestId: row.external_request_id ?? undefined,
    externalGatewayRequestId: row.external_gateway_request_id ?? undefined,
    promptHash: row.prompt_hash ?? undefined,
    input: asRecord(row.input),
    output: row.output ?? undefined,
    errorMessage: row.error_message ?? undefined,
    costCents: row.cost_cents === null ? undefined : Number(row.cost_cents),
    latencyMs: row.latency_ms ?? undefined,
    metadata,
    createdAt: isoFrom(row.created_at) ?? new Date().toISOString(),
    updatedAt: isoFrom(row.updated_at) ?? new Date().toISOString(),
    completedAt: isoFrom(row.completed_at)
  };
}

function mapAiModelConfigRow(row: AiModelConfigRow): EnterpriseAiModelConfig {
  return {
    id: row.id,
    tenantId: row.tenant_external_key ?? undefined,
    providerKey: row.provider_key,
    modelId: row.model_id,
    displayName: row.display_name,
    modality: row.modality,
    status: row.status,
    capabilities: asRecord(row.capabilities),
    safetyPolicy: asRecord(row.safety_policy),
    costPolicy: asRecord(row.cost_policy),
    createdAt: isoFrom(row.created_at) ?? new Date().toISOString(),
    updatedAt: isoFrom(row.updated_at) ?? new Date().toISOString()
  };
}

function mapAiProviderCredentialRow(row: AiProviderCredentialRow): EnterpriseAiProviderCredential {
  const allowedModalities = Array.isArray(row.allowed_modalities)
    ? row.allowed_modalities.filter((item): item is AiModality =>
        typeof item === "string" &&
        ["text", "image", "video", "audio", "model3d", "multimodal", "embedding"].includes(item)
      )
    : [];

  return {
    id: row.id,
    tenantId: row.tenant_external_key,
    providerKey: row.provider_key,
    externalKey: row.external_key ?? undefined,
    displayName: row.display_name,
    status: row.status,
    credentialType: row.credential_type,
    secretRef: row.secret_ref,
    secretHash: row.secret_hash ?? undefined,
    allowedModalities,
    metadata: asRecord(row.metadata),
    rotatedFromCredentialId: row.rotated_from_credential_id ?? undefined,
    rotationReason: row.rotation_reason ?? undefined,
    rotationDueAt: isoFrom(row.rotation_due_at),
    rotatedAt: isoFrom(row.rotated_at),
    lastUsedAt: isoFrom(row.last_used_at),
    disabledAt: isoFrom(row.disabled_at),
    createdAt: isoFrom(row.created_at) ?? new Date().toISOString(),
    updatedAt: isoFrom(row.updated_at) ?? new Date().toISOString()
  };
}

function aiProviderCredentialSecretPreview(secretRef: string): string {
  const scheme = secretRef.includes("://")
    ? secretRef.split("://")[0]?.toLowerCase() || "secret"
    : "env";
  const digest = createHash("sha256").update(secretRef).digest("hex").slice(0, 12);

  return `${scheme}:configured:${digest}`;
}

function sanitizeAiProviderCredentialMetadata(metadata: JsonMap): JsonMap {
  const credentialRotation = asRecord(metadata.credentialRotation);

  if (!Object.keys(credentialRotation).length) {
    return {};
  }

  return {
    credentialRotation: {
      rotatedAt: optionalString(credentialRotation.rotatedAt),
      rotatedFromCredentialId: optionalString(credentialRotation.rotatedFromCredentialId),
      rotatedToCredentialId: optionalString(credentialRotation.rotatedToCredentialId),
      rotationDueAt: optionalString(credentialRotation.rotationDueAt),
      rotationReason: optionalString(credentialRotation.rotationReason)
    }
  };
}

export function sanitizeAiProviderCredentialForResponse(
  credential: EnterpriseAiProviderCredential | EnterpriseAiProviderCredentialResponse
): EnterpriseAiProviderCredentialResponse {
  const { secretHash: _secretHash, ...safeCredential } =
    credential as EnterpriseAiProviderCredential;

  return {
    ...safeCredential,
    secretRef: aiProviderCredentialSecretPreview(credential.secretRef),
    metadata: sanitizeAiProviderCredentialMetadata(credential.metadata)
  };
}

export function sanitizeAiProviderRawForPersistence(value: unknown): unknown {
  return redactAiProviderPayload(value);
}

export function sanitizeAiProviderMetadataForPersistence(metadata: JsonMap): JsonMap {
  return asRecord(redactAiProviderPayload(metadata));
}

export function sanitizeAiProviderCostCentsForPersistence(value: unknown): number | undefined {
  return typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= MAX_AI_PROVIDER_COST_CENTS &&
    Number(value.toFixed(AI_PROVIDER_COST_CENTS_SCALE)) === value
    ? value
    : undefined;
}

export function sanitizeAiProviderLatencyMsForPersistence(value: unknown): number | undefined {
  return typeof value === "number" &&
    Number.isFinite(value) &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= MAX_AI_PROVIDER_LATENCY_MS
    ? value
    : undefined;
}

function mapMediaAssetRow(row: MediaAssetRow): EnterpriseMediaAsset {
  return {
    id: row.id,
    tenantId: row.tenant_external_key,
    createdByUserId: row.created_by_external_key ?? undefined,
    generationJobId: row.generation_job_id ?? undefined,
    storageProvider: row.storage_provider,
    storageKey: row.storage_key,
    contentType: row.content_type,
    byteSize: row.byte_size === null ? undefined : Number(row.byte_size),
    checksum: row.checksum ?? undefined,
    status: row.status,
    metadata: asRecord(row.metadata),
    createdAt: isoFrom(row.created_at) ?? new Date().toISOString(),
    deletedAt: isoFrom(row.deleted_at)
  };
}

function mapWebhookEventRow(row: WebhookEventRow): EnterpriseWebhookEvent {
  return {
    id: row.id,
    tenantId: row.tenant_external_key ?? undefined,
    providerKey: row.provider_key,
    eventType: row.event_type,
    externalEventId: row.external_event_id ?? undefined,
    status: row.status,
    headers: asRecord(row.headers),
    payload: asRecord(row.payload),
    errorMessage: row.error_message ?? undefined,
    receivedAt: isoFrom(row.received_at) ?? new Date().toISOString(),
    processedAt: isoFrom(row.processed_at)
  };
}

function mapOutboxEventRow(row: OutboxEventRow): EnterpriseOutboxEvent {
  return {
    id: row.id,
    tenantId: row.tenant_external_key ?? undefined,
    aggregateType: row.aggregate_type,
    aggregateId: row.aggregate_id ?? undefined,
    eventType: row.event_type,
    payload: asRecord(row.payload),
    status: row.status,
    attempts: row.attempts,
    availableAt: isoFrom(row.available_at) ?? new Date().toISOString(),
    createdAt: isoFrom(row.created_at) ?? new Date().toISOString(),
    lastAttemptedAt: isoFrom(row.last_attempted_at),
    lastError: row.last_error ?? undefined,
    processedAt: isoFrom(row.processed_at)
  };
}

function normalizeLimit(value: number | undefined): number {
  if (!Number.isFinite(value)) {
    return 25;
  }

  return Math.min(Math.max(Math.trunc(value as number), 1), 100);
}

function normalizeSeconds(value: number | undefined, fallback: number, max: number): number {
  if (!Number.isFinite(value)) {
    return fallback;
  }

  return Math.min(Math.max(Math.trunc(value as number), 1), max);
}

function optionalString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function optionalNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function optionalNumeric(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);

    return Number.isFinite(parsed) ? parsed : undefined;
  }

  return undefined;
}

function sha256(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value ?? null)).digest("hex");
}

function canonicalSha256Checksum(value: unknown, fallback: unknown): string {
  const explicit = optionalString(value)?.toLowerCase();

  return explicit?.match(/^[a-f0-9]{64}$/) ? explicit : sha256(fallback);
}

async function resolveTenant(
  client: PoolClient,
  tenantExternalKey: string
): Promise<TenantIdentity> {
  const expectedTenantId = legacyIdToUuid("enterprise_tenant", tenantExternalKey);

  await client.query("SELECT set_config('app.tenant_id', $1, true)", [expectedTenantId]);

  const result = await client.query<{ id: string; external_key: string }>(
    `
      SELECT id, external_key
      FROM enterprise_tenants
      WHERE id = $1
        AND external_key = $2
        AND deleted_at IS NULL
      LIMIT 1
    `,
    [expectedTenantId, tenantExternalKey]
  );
  const tenant = result.rows[0];

  if (!tenant) {
    throw new EnterpriseRepositoryError(404, "Enterprise tenant is not provisioned in PostgreSQL.");
  }

  return {
    externalKey: tenant.external_key,
    id: tenant.id
  };
}

async function resolveUser(
  client: PoolClient,
  tenantId: string,
  userExternalKey: string | undefined
): Promise<UserIdentity | undefined> {
  if (!userExternalKey) {
    return undefined;
  }

  const result = await client.query<{ id: string; external_key: string | null }>(
    `
      SELECT id, external_key
      FROM enterprise_users
      WHERE tenant_id = $1 AND external_key = $2 AND deleted_at IS NULL
      LIMIT 1
    `,
    [tenantId, userExternalKey]
  );
  const user = result.rows[0];

  if (!user) {
    throw new EnterpriseRepositoryError(404, "Enterprise AI job requester is not provisioned in PostgreSQL.");
  }

  return {
    externalKey: user.external_key ?? undefined,
    id: user.id
  };
}

async function ensureProvider(client: PoolClient, providerKey: AiProviderKey): Promise<void> {
  await client.query(
    `
      INSERT INTO enterprise_ai_providers (provider_key, display_name, status, base_url, config)
      VALUES ($1, $2, 'sandbox', $3, $4)
      ON CONFLICT (provider_key) DO NOTHING
    `,
    [
      providerKey,
      providerKey === "fal" ? "fal.ai" : "OpenAI",
      providerKey === "fal" ? "https://fal.ai" : "https://api.openai.com",
      providerKey === "fal"
        ? { secretEnv: "FAL_KEY", recommendedMode: "queue" }
        : { secretEnv: "OPENAI_API_KEY" }
    ]
  );
}

async function upsertAiModelConfig(
  client: PoolClient,
  input: UpsertEnterpriseAiModelConfigInput & { tenantId?: string | null }
): Promise<void> {
  await ensureProvider(client, input.providerKey);
  await client.query(
    `
      INSERT INTO enterprise_ai_model_configs (
        tenant_id, provider_key, model_id, display_name, modality, status,
        capabilities, safety_policy, cost_policy
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      ON CONFLICT (tenant_id, provider_key, model_id, modality)
      WHERE tenant_id IS NOT NULL
      DO UPDATE SET
        display_name = EXCLUDED.display_name,
        status = EXCLUDED.status,
        capabilities = EXCLUDED.capabilities,
        safety_policy = EXCLUDED.safety_policy,
        cost_policy = EXCLUDED.cost_policy,
        updated_at = now()
    `,
    [
      input.tenantId ?? null,
      input.providerKey,
      input.modelId,
      input.displayName,
      input.modality,
      input.status ?? "sandbox",
      aiModelPolicyJsonForPersistence(input.capabilities),
      aiModelPolicyJsonForPersistence(input.safetyPolicy),
      aiModelPolicyJsonForPersistence(input.costPolicy)
    ]
  );
}

async function readAiJob(client: PoolClient, jobId: string): Promise<EnterpriseAiJob> {
  const result = await client.query<AiJobRow>(
    `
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
      WHERE jobs.id = $1
      LIMIT 1
    `,
    [jobId]
  );
  const row = result.rows[0];

  if (!row) {
    throw new EnterpriseRepositoryError(404, "Enterprise AI job was not found.");
  }

  return mapAiJobRow(row);
}

async function readAiModelConfig(
  client: PoolClient,
  tenantId: string,
  input: UpsertEnterpriseAiModelConfigInput
): Promise<EnterpriseAiModelConfig> {
  const result = await client.query<AiModelConfigRow>(
    `
      SELECT configs.id, tenants.external_key AS tenant_external_key,
        configs.provider_key, configs.model_id, configs.display_name,
        configs.modality, configs.status, configs.capabilities,
        configs.safety_policy, configs.cost_policy,
        configs.created_at, configs.updated_at
      FROM enterprise_ai_model_configs configs
      LEFT JOIN enterprise_tenants tenants ON tenants.id = configs.tenant_id
      WHERE configs.tenant_id = $1
        AND configs.provider_key = $2
        AND configs.model_id = $3
        AND configs.modality = $4
      LIMIT 1
    `,
    [tenantId, input.providerKey, input.modelId, input.modality]
  );
  const row = result.rows[0];

  if (!row) {
    throw new EnterpriseRepositoryError(404, "Enterprise AI model config was not found.");
  }

  return mapAiModelConfigRow(row);
}

async function readTenantAiModelConfigById(input: {
  client: PoolClient;
  forUpdate?: boolean;
  modelConfigId: string;
  tenantExternalKey: string;
  tenantId: string;
}): Promise<EnterpriseAiModelConfig> {
  const result = await input.client.query<AiModelConfigRow>(
    `
      SELECT configs.id, $2::text AS tenant_external_key,
        configs.provider_key, configs.model_id, configs.display_name,
        configs.modality, configs.status, configs.capabilities,
        configs.safety_policy, configs.cost_policy,
        configs.created_at, configs.updated_at
      FROM enterprise_ai_model_configs configs
      WHERE configs.tenant_id = $1
        AND configs.id = $3
      LIMIT 1
      ${input.forUpdate ? "FOR UPDATE" : ""}
    `,
    [input.tenantId, input.tenantExternalKey, input.modelConfigId]
  );
  const row = result.rows[0];

  if (!row) {
    throw new EnterpriseRepositoryError(404, "Enterprise AI model config was not found.");
  }

  return mapAiModelConfigRow(row);
}

async function readApprovedAiModelConfig(input: {
  client: PoolClient;
  tenantId: string;
  providerKey: AiProviderKey;
  modelId: string;
  modality: AiModality;
}): Promise<EnterpriseAiModelConfig> {
  const result = await input.client.query<AiModelConfigRow>(
    `
      SELECT configs.id, tenants.external_key AS tenant_external_key,
        configs.provider_key, configs.model_id, configs.display_name,
        configs.modality, configs.status, configs.capabilities,
        configs.safety_policy, configs.cost_policy,
        configs.created_at, configs.updated_at
      FROM enterprise_ai_model_configs configs
      LEFT JOIN enterprise_tenants tenants ON tenants.id = configs.tenant_id
      WHERE (configs.tenant_id = $1 OR configs.tenant_id IS NULL)
        AND configs.provider_key = $2
        AND configs.model_id = $3
        AND configs.modality = $4
      ORDER BY configs.tenant_id NULLS LAST
      LIMIT 1
    `,
    [input.tenantId, input.providerKey, input.modelId, input.modality]
  );
  const row = result.rows[0];

  if (!row) {
    throw new EnterpriseRepositoryError(
      409,
      "Enterprise AI model must be configured and approved before generation."
    );
  }

  const modelConfig = mapAiModelConfigRow(row);

  if (modelConfig.status !== "approved") {
    throw new EnterpriseRepositoryError(
      409,
      "Enterprise AI model must be approved before generation."
    );
  }

  return modelConfig;
}

function currentAiBudgetPeriod(now = new Date()): AiBudgetPeriod {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));

  return {
    end: end.toISOString().slice(0, 10),
    start: start.toISOString().slice(0, 10)
  };
}

export function costPolicyNumber(
  policy: Record<string, unknown>,
  key: string
): number | undefined {
  if (!Object.prototype.hasOwnProperty.call(policy, key)) {
    return undefined;
  }

  const value = optionalNumeric(policy[key]);

  if (value === undefined) {
    throw new EnterpriseRepositoryError(
      409,
      `Enterprise AI cost policy ${key} must be a finite number.`
    );
  }

  if (value < 0) {
    throw new EnterpriseRepositoryError(409, `Enterprise AI cost policy ${key} cannot be negative.`);
  }

  if (
    typeof policy[key] === "string" &&
    !AI_COST_POLICY_DECIMAL_STORAGE_PATTERN.test(policy[key])
  ) {
    throw new EnterpriseRepositoryError(
      409,
      `Enterprise AI cost policy ${key} must fit NUMERIC(12,4) cents storage.`
    );
  }

  if (sanitizeAiProviderCostCentsForPersistence(value) === undefined) {
    throw new EnterpriseRepositoryError(
      409,
      `Enterprise AI cost policy ${key} must fit NUMERIC(12,4) cents storage.`
    );
  }

  return value;
}

function requiredAiCostPolicyNumber(
  policy: Record<string, unknown>,
  keys: readonly string[],
  missingMessage: string,
  zeroOrNegativeMessage: string
): number {
  for (const key of keys) {
    const value = costPolicyNumber(policy, key);

    if (value === undefined) {
      continue;
    }

    if (value <= 0) {
      throw new EnterpriseRepositoryError(409, zeroOrNegativeMessage);
    }

    return value;
  }

  throw new EnterpriseRepositoryError(409, missingMessage);
}

export function requiredAiEstimatedCostCents(policy: Record<string, unknown>): number {
  return requiredAiCostPolicyNumber(
    policy,
    ["estimatedCostCents", "costCentsPerRun"],
    "Enterprise AI approved model cost policy must define estimatedCostCents or costCentsPerRun.",
    "Enterprise AI approved model cost estimate must be greater than zero."
  );
}

export function requiredAiTenantBudgetLimitCents(policy: Record<string, unknown>): number {
  return requiredAiCostPolicyNumber(
    policy,
    ["monthlyBudgetCents", "tenantMonthlyBudgetCents"],
    "Enterprise AI approved model cost policy must define monthlyBudgetCents or tenantMonthlyBudgetCents.",
    "Enterprise AI approved model tenant budget must be greater than zero."
  );
}

function envSecretAvailable(secretRef: string): boolean {
  return Boolean(process.env[secretRef]?.trim());
}

function envSecretRefMatchesProvider(
  providerKey: AiProviderKey,
  secretRef: string
): boolean {
  const normalized = secretRef.trim();

  if (!/^[A-Z][A-Z0-9_]{2,127}$/.test(normalized)) {
    return false;
  }

  const standardEnvByProvider: Record<AiProviderKey, readonly string[]> = {
    fal: ["FAL_KEY"],
    google: ["GEMINI_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY"],
    openai: ["OPENAI_API_KEY"]
  };

  if (standardEnvByProvider[providerKey].includes(normalized)) {
    return true;
  }

  if (providerKey === "openai") {
    return /OPENAI/.test(normalized) && /(?:API_)?KEY$/.test(normalized);
  }

  if (providerKey === "google") {
    return /(GEMINI|GOOGLE_GENERATIVE_AI)/.test(normalized) && /(?:API_)?KEY$/.test(normalized);
  }

  return /FAL/.test(normalized) && /(?:API_)?KEY$/.test(normalized);
}

function defaultAiProviderCredentialSecretResolver(
  credential: EnterpriseAiProviderCredential
): string | undefined {
  if (credential.credentialType !== "env") {
    return undefined;
  }

  return process.env[credential.secretRef]?.trim() || undefined;
}

function credentialResolutionError(credential: EnterpriseAiProviderCredential): string | undefined {
  if (
    credential.credentialType === "env" &&
    !envSecretRefMatchesProvider(credential.providerKey, credential.secretRef)
  ) {
    return "Enterprise AI provider credential environment reference does not match the provider adapter.";
  }

  if (credential.credentialType === "env" && !envSecretAvailable(credential.secretRef)) {
    return "Enterprise AI provider credential environment reference is not configured.";
  }

  if (credential.credentialType === "encrypted_secret" && !credential.secretHash) {
    return "Enterprise AI provider encrypted credential metadata is incomplete.";
  }

  return undefined;
}

function assertCredentialCanBeResolved(credential: EnterpriseAiProviderCredential): void {
  const resolutionError = credentialResolutionError(credential);

  if (resolutionError) {
    throw new EnterpriseRepositoryError(409, resolutionError);
  }
}

async function readActiveAiProviderCredential(input: {
  client: PoolClient;
  modality: AiModality;
  providerKey: AiProviderKey;
  tenantExternalKey: string;
  tenantId: string;
}): Promise<EnterpriseAiProviderCredential> {
  const result = await input.client.query<AiProviderCredentialRow>(
    `
      SELECT credentials.id, $2::text AS tenant_external_key,
        credentials.provider_key, credentials.external_key,
        credentials.display_name, credentials.status, credentials.credential_type,
        credentials.secret_ref, credentials.secret_hash, credentials.allowed_modalities,
        credentials.metadata, credentials.rotated_from_credential_id,
        credentials.rotation_reason, credentials.rotation_due_at, credentials.rotated_at,
        credentials.last_used_at, credentials.disabled_at,
        credentials.created_at, credentials.updated_at
      FROM enterprise_ai_provider_credentials credentials
      WHERE credentials.tenant_id = $1
        AND credentials.provider_key = $3
        AND credentials.status = 'active'
        AND (
          jsonb_array_length(credentials.allowed_modalities) = 0
          OR credentials.allowed_modalities ? $4
        )
      ORDER BY credentials.updated_at DESC, credentials.id DESC
      LIMIT 20
    `,
    [input.tenantId, input.tenantExternalKey, input.providerKey, input.modality]
  );
  const credentials = result.rows.map(mapAiProviderCredentialRow);
  const credential = credentials.find((candidate) => !credentialResolutionError(candidate));

  if (!credentials.length) {
    throw new EnterpriseRepositoryError(
      409,
      "Enterprise AI provider credential is not configured for this tenant and modality."
    );
  }

  if (!credential) {
    assertCredentialCanBeResolved(credentials[0]);
    throw new EnterpriseRepositoryError(409, "Enterprise AI provider credential is not resolvable.");
  }

  return credential;
}

export async function resolveEnterpriseAiProviderRuntimeCredential(input: {
  modelId: string;
  modality: AiModality;
  providerKey: AiProviderKey;
  secretResolver?: AiProviderCredentialSecretResolver;
  tenantExternalKey: string;
}): Promise<EnterpriseAiProviderRuntimeCredential> {
  return withPostgresTransaction(async (client) => {
    const tenant = await resolveTenant(client, input.tenantExternalKey);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant.id]);
    await readApprovedAiModelConfig({
      client,
      modality: input.modality,
      modelId: input.modelId,
      providerKey: input.providerKey,
      tenantId: tenant.id
    });
    const credential = await readActiveAiProviderCredential({
      client,
      modality: input.modality,
      providerKey: input.providerKey,
      tenantExternalKey: tenant.externalKey,
      tenantId: tenant.id
    });
    const secret = await (
      input.secretResolver ?? defaultAiProviderCredentialSecretResolver
    )(credential);
    const trimmedSecret = typeof secret === "string" ? secret.trim() : "";

    if (!trimmedSecret) {
      throw new EnterpriseRepositoryError(
        409,
        "Enterprise AI provider credential secret resolver is not configured for this credential."
      );
    }

    await markProviderCredentialUsed({
      client,
      credentialId: credential.id,
      tenantId: tenant.id
    });

    return {
      credentialExternalKey: credential.externalKey,
      credentialId: credential.id,
      credentialSecretRefPreview: aiProviderCredentialSecretPreview(credential.secretRef),
      credentialType: credential.credentialType,
      credentials: () => trimmedSecret,
      providerKey: credential.providerKey
    };
  }, getPostgresPool());
}

async function readAiBudgetUsage(input: {
  client: PoolClient;
  period: AiBudgetPeriod;
  tenantId: string;
}): Promise<{ reserved: number; used: number }> {
  const result = await input.client.query<{
    reserved_cents: string | number | null;
    used_cents: string | number | null;
  }>(
    `
      SELECT
        COALESCE(SUM(amount_cents) FILTER (WHERE status = 'committed'), 0) AS used_cents,
        COALESCE(SUM(amount_cents) FILTER (WHERE status = 'reserved'), 0) AS reserved_cents
      FROM enterprise_ai_budget_ledger
      WHERE tenant_id = $1
        AND period_start = $2::date
        AND period_end = $3::date
    `,
    [input.tenantId, input.period.start, input.period.end]
  );
  const row = result.rows[0];

  return {
    reserved: row?.reserved_cents === null ? 0 : Number(row?.reserved_cents ?? 0),
    used: row?.used_cents === null ? 0 : Number(row?.used_cents ?? 0)
  };
}

async function evaluateAiGenerationGovernance(input: {
  client: PoolClient;
  providerKey: AiProviderKey;
  request: SubmitEnterpriseAiJobInput;
  tenant: TenantIdentity;
}): Promise<AiGenerationGovernanceDecision> {
  const modelConfig = await readApprovedAiModelConfig({
    client: input.client,
    modality: input.request.modality,
    modelId: input.request.modelId,
    providerKey: input.providerKey,
    tenantId: input.tenant.id
  });
  const credential = await readActiveAiProviderCredential({
    client: input.client,
    modality: input.request.modality,
    providerKey: input.providerKey,
    tenantExternalKey: input.tenant.externalKey,
    tenantId: input.tenant.id
  });
  const policy = modelConfig.costPolicy;
  const estimatedCostCents = requiredAiEstimatedCostCents(policy);
  const budgetLimitCents = requiredAiTenantBudgetLimitCents(policy);
  const budgetPeriod = currentAiBudgetPeriod();
  const usage = await readAiBudgetUsage({
    client: input.client,
    period: budgetPeriod,
    tenantId: input.tenant.id
  });

  if (usage.used + usage.reserved + estimatedCostCents > budgetLimitCents) {
    throw new EnterpriseRepositoryError(
      409,
      "Enterprise AI tenant budget would be exceeded by this generation request."
    );
  }

  return {
    budgetLimitCents,
    budgetPeriod,
    credentialId: credential.id,
    estimatedCostCents,
    modelConfigId: modelConfig.id
  };
}

async function readAiJobByExternalRequestId(
  client: PoolClient,
  tenantId: string,
  providerKey: AiProviderKey,
  externalRequestId: string
): Promise<EnterpriseAiJob> {
  const result = await client.query<AiJobRow>(
    `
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
        AND jobs.provider_key = $2
        AND jobs.external_request_id = $3
      LIMIT 1
    `,
    [tenantId, providerKey, externalRequestId]
  );
  const row = result.rows[0];

  if (!row) {
    throw new EnterpriseRepositoryError(404, "Enterprise AI job was not found for this provider request.");
  }

  return mapAiJobRow(row);
}

async function insertWebhookEvent(input: {
  client: PoolClient;
  eventType: string;
  externalEventId?: string;
  headers: Record<string, unknown>;
  payload: Record<string, unknown>;
  providerKey: AiProviderKey;
  tenantExternalKey: string;
  tenantId: string;
}): Promise<WebhookEventRegistration> {
  const result = await input.client.query<WebhookEventRow>(
    `
      INSERT INTO enterprise_webhook_events (
        tenant_id, provider_key, event_type, external_event_id, status,
        headers, payload, error_message, received_at, processed_at
      )
      VALUES ($1, $2, $3, $4, 'received', $5, $6, NULL, now(), NULL)
      ON CONFLICT DO NOTHING
      RETURNING id, $7::text AS tenant_external_key, provider_key, event_type,
        external_event_id, status, headers, payload, error_message,
        received_at, processed_at
    `,
    [
      input.tenantId,
      input.providerKey,
      input.eventType,
      input.externalEventId ?? null,
      enterpriseJsonStringForPostgres(input.headers),
      enterpriseJsonStringForPostgres(input.payload),
      input.tenantExternalKey
    ]
  );

  if (result.rows[0]) {
    return {
      event: mapWebhookEventRow(result.rows[0]),
      replayed: false
    };
  }

  if (!input.externalEventId) {
    throw new EnterpriseRepositoryError(409, "Enterprise webhook event could not be recorded.");
  }

  const existingResult = await input.client.query<WebhookEventRow>(
    `
      SELECT events.id, tenants.external_key AS tenant_external_key,
        events.provider_key, events.event_type, events.external_event_id,
        events.status, events.headers, events.payload, events.error_message,
        events.received_at, events.processed_at
      FROM enterprise_webhook_events events
      JOIN enterprise_tenants tenants ON tenants.id = events.tenant_id
      WHERE events.provider_key = $1 AND events.external_event_id = $2
      FOR UPDATE
    `,
    [input.providerKey, input.externalEventId]
  );
  const existingEvent = existingResult.rows[0]
    ? mapWebhookEventRow(existingResult.rows[0])
    : undefined;

  if (!existingEvent) {
    throw new EnterpriseRepositoryError(409, "Enterprise webhook replay could not be resolved.");
  }

  if (existingEvent.tenantId && existingEvent.tenantId !== input.tenantExternalKey) {
    throw new EnterpriseRepositoryError(403, "Enterprise webhook replay does not belong to this tenant.");
  }

  if (existingEvent.status === "processed" || existingEvent.status === "ignored") {
    return {
      event: existingEvent,
      replayed: true
    };
  }

  const resetResult = await input.client.query<WebhookEventRow>(
    `
      UPDATE enterprise_webhook_events events
      SET tenant_id = $3,
        event_type = $4,
        status = 'received',
        headers = $5,
        payload = $6,
        error_message = NULL,
        received_at = now(),
        processed_at = NULL
      FROM enterprise_tenants tenants
      WHERE events.provider_key = $1
        AND events.external_event_id = $2
        AND tenants.id = events.tenant_id
      RETURNING events.id, tenants.external_key AS tenant_external_key,
        events.provider_key, events.event_type, events.external_event_id,
        events.status, events.headers, events.payload, events.error_message,
        events.received_at, events.processed_at
    `,
    [
      input.providerKey,
      input.externalEventId,
      input.tenantId,
      input.eventType,
      enterpriseJsonStringForPostgres(input.headers),
      enterpriseJsonStringForPostgres(input.payload)
    ]
  );
  const resetEvent = resetResult.rows[0];

  if (!resetEvent) {
    throw new EnterpriseRepositoryError(409, "Enterprise webhook replay could not be reset.");
  }

  return {
    event: mapWebhookEventRow(resetEvent),
    replayed: false
  };
}

async function updateWebhookEventStatus(input: {
  client: PoolClient;
  errorMessage?: string;
  status: EnterpriseWebhookEvent["status"];
  webhookEventId: string;
}): Promise<EnterpriseWebhookEvent> {
  const result = await input.client.query<WebhookEventRow>(
    `
      UPDATE enterprise_webhook_events events
      SET status = $2,
        error_message = $3,
        processed_at = CASE WHEN $2 IN ('processed', 'failed', 'ignored') THEN now() ELSE processed_at END
      FROM enterprise_tenants tenants
      WHERE events.id = $1 AND tenants.id = events.tenant_id
      RETURNING events.id, tenants.external_key AS tenant_external_key,
        events.provider_key, events.event_type, events.external_event_id,
        events.status, events.headers, events.payload, events.error_message,
        events.received_at, events.processed_at
    `,
    [input.webhookEventId, input.status, input.errorMessage ?? null]
  );
  const row = result.rows[0];

  if (!row) {
    throw new EnterpriseRepositoryError(404, "Enterprise webhook event was not found.");
  }

  return mapWebhookEventRow(row);
}

function mediaAssetInputRows(input: {
  data: Record<string, unknown>;
  externalRequestId: string;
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

  for (const key of ["image", "video", "audio", "model3d"]) {
    const asset = sanitizeFalMediaAssetForPersistence(input.data[key]);

    if (asset) {
      assets.push(asset);
    }
  }

  return assets;
}

function contentTypeForAsset(asset: Record<string, unknown>): string {
  const explicit = optionalString(asset.contentType) ?? optionalString(asset.content_type);

  if (explicit) {
    return explicit;
  }

  const url = optionalString(asset.url) ?? optionalString(asset.sourceUrl);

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

function extensionForContentType(contentType: string): string {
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

function storageKeyForAsset(input: {
  asset: Record<string, unknown>;
  contentType: string;
  externalRequestId: string;
  index: number;
}): string {
  const explicitKey = optionalString(input.asset.storageKey) ?? optionalString(input.asset.storage_key);

  if (explicitKey) {
    return explicitKey;
  }

  return [
    "ai",
    "fal",
    input.externalRequestId,
    `${input.index + 1}-${sha256(input.asset).slice(0, 16)}.${extensionForContentType(input.contentType)}`
  ].join("/");
}

async function upsertMediaAssets(input: {
  client: PoolClient;
  data: Record<string, unknown>;
  externalRequestId: string;
  jobId: string;
  payload: Record<string, unknown>;
  tenantExternalKey: string;
  tenantId: string;
}): Promise<EnterpriseMediaAsset[]> {
  const assetInputs = mediaAssetInputRows({
    data: input.data,
    externalRequestId: input.externalRequestId,
    payload: input.payload
  });
  const assets: EnterpriseMediaAsset[] = [];

  for (const [index, asset] of assetInputs.entries()) {
    const contentType = contentTypeForAsset(asset);
    const sourceUrl = optionalString(asset.url) ??
      optionalString(asset.sourceUrl) ??
      optionalString(asset.file_url);
    const storageKey = storageKeyForAsset({
      asset,
      contentType,
      externalRequestId: input.externalRequestId,
      index
    });
    const result = await input.client.query<MediaAssetRow>(
      `
        INSERT INTO enterprise_media_assets (
          tenant_id, created_by_user_id, generation_job_id, storage_provider,
          storage_key, content_type, byte_size, checksum, status, metadata
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'available', $9)
        ON CONFLICT (tenant_id, storage_provider, storage_key)
        DO UPDATE SET
          generation_job_id = EXCLUDED.generation_job_id,
          content_type = EXCLUDED.content_type,
          byte_size = EXCLUDED.byte_size,
          checksum = EXCLUDED.checksum,
          status = 'available',
          metadata = EXCLUDED.metadata,
          deleted_at = NULL
        RETURNING id, $10::text AS tenant_external_key,
          $11::text AS created_by_external_key, generation_job_id,
          storage_provider, storage_key, content_type, byte_size, checksum,
          status, metadata, created_at, deleted_at
      `,
      [
        input.tenantId,
        null,
        input.jobId,
        optionalString(asset.storageProvider) ?? optionalString(asset.storage_provider) ?? "r2",
        storageKey,
        contentType,
        optionalNumber(asset.byteSize) ?? optionalNumber(asset.byte_size) ?? null,
        canonicalSha256Checksum(asset.checksum, sourceUrl ?? asset),
        {
          ...asset,
          externalRequestId: input.externalRequestId,
          sourceUrl
        },
        input.tenantExternalKey,
        null
      ]
    );

    assets.push(mapMediaAssetRow(result.rows[0]));
  }

  return assets;
}

export async function enqueueEnterpriseAiOutboxEvent(input: {
  aggregateId?: string;
  aggregateType: string;
  client: PoolClient;
  eventType: string;
  payload: Record<string, unknown>;
  tenantExternalKey: string;
  tenantId: string;
}): Promise<EnterpriseOutboxEvent> {
  const result = await input.client.query<OutboxEventRow>(
    `
      INSERT INTO enterprise_outbox_events (
        tenant_id, aggregate_type, aggregate_id, event_type, payload, status
      )
      VALUES ($1, $2, $3, $4, $5, 'pending')
      RETURNING id, $6::text AS tenant_external_key, aggregate_type,
        aggregate_id, event_type, payload, status, attempts,
        available_at, created_at, last_attempted_at, last_error, processed_at
    `,
    [
      input.tenantId,
      input.aggregateType,
      input.aggregateId ?? null,
      input.eventType,
      enterpriseJsonStringForPostgres(input.payload),
      input.tenantExternalKey
    ]
  );

  return mapOutboxEventRow(result.rows[0]);
}

async function readMediaAsset(input: {
  client: PoolClient;
  mediaAssetId: string;
  tenantExternalKey: string;
  tenantId: string;
}): Promise<EnterpriseMediaAsset> {
  const result = await input.client.query<MediaAssetRow>(
    `
      SELECT assets.id, $2::text AS tenant_external_key,
        creators.external_key AS created_by_external_key,
        assets.generation_job_id, assets.storage_provider, assets.storage_key,
        assets.content_type, assets.byte_size, assets.checksum, assets.status,
        assets.metadata, assets.created_at, assets.deleted_at
      FROM enterprise_media_assets assets
      LEFT JOIN enterprise_users creators ON creators.id = assets.created_by_user_id
      WHERE assets.tenant_id = $1 AND assets.id = $3
      LIMIT 1
    `,
    [input.tenantId, input.tenantExternalKey, input.mediaAssetId]
  );
  const row = result.rows[0];

  if (!row) {
    throw new EnterpriseRepositoryError(404, "Enterprise media asset was not found.");
  }

  return mapMediaAssetRow(row);
}

async function reserveAiBudget(input: {
  client: PoolClient;
  decision: AiGenerationGovernanceDecision;
  jobId: string;
  modality: AiModality;
  modelId: string;
  providerKey: AiProviderKey;
  tenantId: string;
}): Promise<void> {
  await input.client.query(
    `
      INSERT INTO enterprise_ai_budget_ledger (
        tenant_id, generation_job_id, provider_key, model_id, modality,
        amount_cents, status, period_start, period_end, metadata
      )
      VALUES ($1, $2, $3, $4, $5, $6, 'reserved', $7::date, $8::date, $9)
      ON CONFLICT (generation_job_id)
      WHERE generation_job_id IS NOT NULL
      DO UPDATE SET
        amount_cents = EXCLUDED.amount_cents,
        status = 'reserved',
        period_start = EXCLUDED.period_start,
        period_end = EXCLUDED.period_end,
        metadata = EXCLUDED.metadata,
        updated_at = now()
    `,
    [
      input.tenantId,
      input.jobId,
      input.providerKey,
      input.modelId,
      input.modality,
      input.decision.estimatedCostCents,
      input.decision.budgetPeriod.start,
      input.decision.budgetPeriod.end,
      {
        budgetLimitCents: input.decision.budgetLimitCents,
        credentialId: input.decision.credentialId,
        modelConfigId: input.decision.modelConfigId
      }
    ]
  );
}

async function commitAiBudget(input: {
  client: PoolClient;
  jobId: string;
  actualCostCents?: number;
}): Promise<void> {
  const actualCostCents = sanitizeAiProviderCostCentsForPersistence(input.actualCostCents);

  await input.client.query(
    `
      UPDATE enterprise_ai_budget_ledger
      SET status = 'committed',
        amount_cents = COALESCE($2, amount_cents),
        metadata = metadata || $3::jsonb,
        updated_at = now()
      WHERE generation_job_id = $1
    `,
    [
      input.jobId,
      actualCostCents ?? null,
      {
        committedAt: new Date().toISOString()
      }
    ]
  );
}

async function releaseAiBudget(input: {
  client: PoolClient;
  jobId: string;
  reason: string;
}): Promise<void> {
  await input.client.query(
    `
      UPDATE enterprise_ai_budget_ledger
      SET status = 'released',
        amount_cents = 0,
        metadata = metadata || $2::jsonb,
        updated_at = now()
      WHERE generation_job_id = $1
        AND status <> 'committed'
    `,
    [
      input.jobId,
      {
        releaseReason: input.reason,
        releasedAt: new Date().toISOString()
      }
    ]
  );
}

async function markProviderCredentialUsed(input: {
  client: PoolClient;
  credentialId: string;
  tenantId: string;
}): Promise<void> {
  await input.client.query(
    `
      UPDATE enterprise_ai_provider_credentials
      SET last_used_at = now()
      WHERE tenant_id = $1 AND id = $2
    `,
    [input.tenantId, input.credentialId]
  );
}

export async function createQueuedAiGenerationJob(
  input: CreateQueuedAiJobInput
): Promise<EnterpriseAiJob> {
  return withPostgresTransaction(async (client) => {
    const tenant = await resolveTenant(client, input.tenantExternalKey);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant.id]);
    const requester = await resolveUser(client, tenant.id, input.requestedByExternalKey);
    const providerKey = input.providerKey ?? "fal";
    await ensureProvider(client, providerKey);
    const governance = await evaluateAiGenerationGovernance({
      client,
      providerKey,
      request: input,
      tenant
    });

    const result = await client.query<{ id: string }>(
      `
        INSERT INTO enterprise_ai_generation_jobs (
          tenant_id, requested_by_user_id, provider_key, model_id, status,
          prompt_hash, input, metadata
        )
        VALUES ($1, $2, $3, $4, 'queued', $5, $6, $7)
        RETURNING id
      `,
      [
        tenant.id,
        requester?.id ?? null,
        providerKey,
        input.modelId,
        input.promptHash ?? null,
        input.input,
        {
          ...(input.metadata ?? {}),
          aiBudget: {
            estimatedCostCents: governance.estimatedCostCents,
            limitCents: governance.budgetLimitCents,
            periodEnd: governance.budgetPeriod.end,
            periodStart: governance.budgetPeriod.start
          },
          aiCredentialId: governance.credentialId,
          aiModelConfigId: governance.modelConfigId,
          modality: input.modality,
          providerMode: "queue"
        }
      ]
    );
    const jobId = result.rows[0].id;
    await reserveAiBudget({
      client,
      decision: governance,
      jobId,
      modality: input.modality,
      modelId: input.modelId,
      providerKey,
      tenantId: tenant.id
    });
    await markProviderCredentialUsed({
      client,
      credentialId: governance.credentialId,
      tenantId: tenant.id
    });

    return readAiJob(client, jobId);
  }, getPostgresPool());
}

export async function listAiGenerationJobs(
  input: ListAiGenerationJobsInput
): Promise<EnterpriseAiJob[]> {
  return withPostgresTransaction(async (client) => {
    const tenant = await resolveTenant(client, input.tenantExternalKey);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant.id]);
    const result = await client.query<AiJobRow>(
      `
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
        ORDER BY jobs.created_at DESC, jobs.id DESC
        LIMIT $2
      `,
      [tenant.id, normalizeLimit(input.limit)]
    );

    return result.rows.map(mapAiJobRow);
  }, getPostgresPool());
}

export async function getAiGenerationJob(
  tenantExternalKey: string,
  jobId: string
): Promise<EnterpriseAiJob> {
  return withPostgresTransaction(async (client) => {
    const tenant = await resolveTenant(client, tenantExternalKey);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant.id]);
    const job = await readAiJob(client, jobId);

    if (job.tenantId !== tenant.externalKey) {
      throw new EnterpriseRepositoryError(404, "Enterprise AI job was not found.");
    }

    return job;
  }, getPostgresPool());
}

export async function claimAiGenerationJobsForProviderPolling(
  input: ClaimAiGenerationJobsForProviderPollingInput
): Promise<EnterpriseAiJob[]> {
  return withPostgresTransaction(async (client) => {
    const tenant = await resolveTenant(client, input.tenantExternalKey);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant.id]);
    const claimedAt = new Date().toISOString();
    const result = await client.query<AiJobRow>(
      `
        WITH claimable AS (
          SELECT id
          FROM enterprise_ai_generation_jobs
          WHERE tenant_id = $1
            AND status IN ('queued', 'running')
            AND external_request_id IS NOT NULL
            AND updated_at <= now() - ($3::int * interval '1 second')
          ORDER BY updated_at ASC, created_at ASC, id ASC
          LIMIT $2
          FOR UPDATE SKIP LOCKED
        )
        UPDATE enterprise_ai_generation_jobs jobs
        SET metadata = jobs.metadata || $4::jsonb,
          updated_at = now()
        FROM claimable
        WHERE jobs.id = claimable.id
        RETURNING jobs.id, $5::text AS tenant_external_key,
          NULL::text AS requested_by_external_key,
          jobs.provider_key, jobs.model_id, jobs.status,
          jobs.external_request_id, jobs.external_gateway_request_id,
          jobs.prompt_hash, jobs.input, jobs.output, jobs.error_message,
          jobs.cost_cents, jobs.latency_ms, jobs.metadata,
          jobs.created_at, jobs.updated_at, jobs.completed_at
      `,
      [
        tenant.id,
        normalizeLimit(input.limit),
        normalizeSeconds(input.pollStaleSeconds, 60, 86_400),
        enterpriseJsonStringForPostgres({
          workerLastClaimedAt: claimedAt
        }),
        tenant.externalKey
      ]
    );

    return result.rows.map(mapAiJobRow);
  }, getPostgresPool());
}

export async function listAiModelConfigs(
  input: ListAiModelConfigsInput
): Promise<EnterpriseAiModelConfig[]> {
  return withPostgresTransaction(async (client) => {
    const tenant = await resolveTenant(client, input.tenantExternalKey);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant.id]);
    const result = await client.query<AiModelConfigRow>(
      `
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
      `,
      [tenant.id, input.providerKey ?? null, input.modality ?? null]
    );

    return result.rows.map(mapAiModelConfigRow);
  }, getPostgresPool());
}

export async function upsertEnterpriseAiModelConfig(
  input: UpsertAiModelConfigRepositoryInput
): Promise<EnterpriseAiModelConfig> {
  return withPostgresTransaction(async (client) => {
    const tenant = await resolveTenant(client, input.tenantExternalKey);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant.id]);
    await upsertAiModelConfig(client, {
      ...input,
      tenantId: tenant.id
    });

    return readAiModelConfig(client, tenant.id, input);
  }, getPostgresPool());
}

export async function getAiProviderObservabilityReport(
  input: GetAiProviderObservabilityReportInput
): Promise<EnterpriseAiProviderObservabilityReport> {
  return withPostgresTransaction(async (client) => {
    const tenant = await resolveTenant(client, input.tenantExternalKey);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant.id]);
    const windowHours = Math.min(Math.max(Math.trunc(input.windowHours ?? 24), 1), 720);
    const jobsResult = await client.query<AiJobRow>(
      `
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
      `,
      [tenant.id, windowHours]
    );
    const configsResult = await client.query<AiModelConfigRow>(
      `
        SELECT configs.id, tenants.external_key AS tenant_external_key,
          configs.provider_key, configs.model_id, configs.display_name,
          configs.modality, configs.status, configs.capabilities,
          configs.safety_policy, configs.cost_policy,
          configs.created_at, configs.updated_at
        FROM enterprise_ai_model_configs configs
        LEFT JOIN enterprise_tenants tenants ON tenants.id = configs.tenant_id
        WHERE configs.tenant_id = $1 OR configs.tenant_id IS NULL
      `,
      [tenant.id]
    );
    const now = new Date();
    const periodEnd = now.toISOString();
    const periodStart = new Date(now.getTime() - windowHours * 60 * 60 * 1000).toISOString();

    return buildEnterpriseAiProviderObservabilityReport({
      jobs: jobsResult.rows.map(mapAiJobRow),
      modelConfigs: configsResult.rows.map(mapAiModelConfigRow),
      periodEnd,
      periodStart,
      windowHours
    });
  }, getPostgresPool());
}

export async function rollbackEnterpriseAiModelConfigPolicy(
  input: RollbackAiModelPolicyRepositoryInput
): Promise<EnterpriseAiModelPolicyRollbackResult> {
  const rollbackReason = input.rollbackReason.trim();

  if (!rollbackReason) {
    throw new EnterpriseRepositoryError(400, "Enterprise AI model policy rollback reason is required.");
  }

  return withPostgresTransaction(async (client) => {
    const tenant = await resolveTenant(client, input.tenantExternalKey);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant.id]);
    const current = await readTenantAiModelConfigById({
      client,
      forUpdate: true,
      modelConfigId: input.modelConfigId,
      tenantExternalKey: tenant.externalKey,
      tenantId: tenant.id
    });
    const rollbackAt = new Date().toISOString();
    const targetStatus = input.status ?? current.status;
    const rollbackMetadata = {
      modelConfigId: current.id,
      previousStatus: current.status,
      rollbackAt,
      rollbackReason,
      rollbackTicket: input.rollbackTicket?.trim() || undefined,
      rolledBackByExternalKey: input.actorExternalKey,
      targetStatus
    };
    const capabilities = {
      ...(input.capabilities ?? current.capabilities),
      modelPolicyRollback: {
        ...rollbackMetadata,
        previousCapabilities: current.capabilities
      }
    };
    const safetyPolicy = {
      ...(input.safetyPolicy ?? current.safetyPolicy),
      modelPolicyRollback: {
        ...rollbackMetadata,
        previousSafetyPolicy: current.safetyPolicy
      }
    };
    const costPolicy = {
      ...(input.costPolicy ?? current.costPolicy),
      modelPolicyRollback: {
        ...rollbackMetadata,
        previousCostPolicy: current.costPolicy
      }
    };

    await client.query(
      `
        UPDATE enterprise_ai_model_configs
        SET status = $3,
          capabilities = $4::jsonb,
          safety_policy = $5::jsonb,
          cost_policy = $6::jsonb,
          updated_at = now()
        WHERE tenant_id = $1
          AND id = $2
      `,
      [
        tenant.id,
        current.id,
        targetStatus,
        aiModelPolicyJsonForPersistence(capabilities),
        aiModelPolicyJsonForPersistence(safetyPolicy),
        aiModelPolicyJsonForPersistence(costPolicy)
      ]
    );

    return {
      modelConfig: await readTenantAiModelConfigById({
        client,
        modelConfigId: current.id,
        tenantExternalKey: tenant.externalKey,
        tenantId: tenant.id
      }),
      rollback: rollbackMetadata
    };
  }, getPostgresPool());
}

export async function listAiProviderCredentials(
  input: ListAiProviderCredentialsInput
): Promise<EnterpriseAiProviderCredentialResponse[]> {
  return withPostgresTransaction(async (client) => {
    const tenant = await resolveTenant(client, input.tenantExternalKey);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant.id]);
    const result = await client.query<AiProviderCredentialRow>(
      `
        SELECT credentials.id, $2::text AS tenant_external_key,
          credentials.provider_key, credentials.external_key,
          credentials.display_name, credentials.status, credentials.credential_type,
          credentials.secret_ref, credentials.secret_hash, credentials.allowed_modalities,
          credentials.metadata, credentials.rotated_from_credential_id,
          credentials.rotation_reason, credentials.rotation_due_at, credentials.rotated_at,
          credentials.last_used_at, credentials.disabled_at,
          credentials.created_at, credentials.updated_at
        FROM enterprise_ai_provider_credentials credentials
        WHERE credentials.tenant_id = $1
        ORDER BY credentials.provider_key ASC, credentials.display_name ASC
      `,
      [tenant.id, tenant.externalKey]
    );

    return result.rows
      .map(mapAiProviderCredentialRow)
      .map(sanitizeAiProviderCredentialForResponse);
  }, getPostgresPool());
}

export async function upsertEnterpriseAiProviderCredential(
  input: UpsertAiProviderCredentialRepositoryInput
): Promise<EnterpriseAiProviderCredentialResponse> {
  return withPostgresTransaction(async (client) => {
    const tenant = await resolveTenant(client, input.tenantExternalKey);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant.id]);
    await ensureProvider(client, input.providerKey);
    const effectiveStatus = input.status ?? "active";
    let previousCredential: EnterpriseAiProviderCredential | undefined;
    const rotatedAt = input.rotateFromCredentialId ? new Date().toISOString() : undefined;
    const rotationReason = input.rotationReason?.trim() || (input.rotateFromCredentialId ? "credential_rotation" : undefined);

    if (input.rotationDueAt && !Number.isFinite(Date.parse(input.rotationDueAt))) {
      throw new EnterpriseRepositoryError(400, "Provider credential rotation due timestamp is invalid.");
    }

    if (input.rotateFromCredentialId) {
      if (effectiveStatus !== "active") {
        throw new EnterpriseRepositoryError(400, "Rotated provider credential must be activated.");
      }

      if (!input.externalKey?.trim()) {
        throw new EnterpriseRepositoryError(400, "Rotated provider credential requires a new external key.");
      }

      const previousResult = await client.query<AiProviderCredentialRow>(
        `
          SELECT credentials.id, $3::text AS tenant_external_key,
            credentials.provider_key, credentials.external_key,
            credentials.display_name, credentials.status, credentials.credential_type,
            credentials.secret_ref, credentials.secret_hash, credentials.allowed_modalities,
            credentials.metadata, credentials.rotated_from_credential_id,
            credentials.rotation_reason, credentials.rotation_due_at, credentials.rotated_at,
            credentials.last_used_at, credentials.disabled_at,
            credentials.created_at, credentials.updated_at
          FROM enterprise_ai_provider_credentials credentials
          WHERE credentials.tenant_id = $1
            AND credentials.id = $2
            AND credentials.provider_key = $4
          FOR UPDATE
        `,
        [tenant.id, input.rotateFromCredentialId, tenant.externalKey, input.providerKey]
      );
      previousCredential = previousResult.rows[0]
        ? mapAiProviderCredentialRow(previousResult.rows[0])
        : undefined;

      if (!previousCredential) {
        throw new EnterpriseRepositoryError(404, "Provider credential to rotate was not found.");
      }

      if (previousCredential.status === "disabled") {
        throw new EnterpriseRepositoryError(409, "Disabled provider credentials cannot be rotated.");
      }

      if (previousCredential.externalKey === input.externalKey) {
        throw new EnterpriseRepositoryError(409, "Rotated provider credential must use a new external key.");
      }
    }

    const metadata = {
      ...(input.metadata ?? {}),
      ...(previousCredential
        ? {
            credentialRotation: {
              rotatedAt,
              rotatedFromCredentialId: previousCredential.id,
              rotatedFromExternalKey: previousCredential.externalKey ?? null,
              rotationDueAt: input.rotationDueAt ?? null,
              rotationReason: rotationReason ?? null
            }
          }
        : {})
    };
    const result = await client.query<AiProviderCredentialRow>(
      `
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
        RETURNING id, $15::text AS tenant_external_key, provider_key,
          external_key, display_name, status, credential_type, secret_ref,
          secret_hash, allowed_modalities, metadata, rotated_from_credential_id,
          rotation_reason, rotation_due_at, rotated_at, last_used_at,
          disabled_at, created_at, updated_at
      `,
      [
        tenant.id,
        input.providerKey,
        input.externalKey ?? `default_${input.providerKey}`,
        input.displayName,
        effectiveStatus,
        input.credentialType ?? "env",
        input.secretRef,
        input.secretHash ?? null,
        JSON.stringify(input.allowedModalities ?? []),
        enterpriseJsonStringForPostgres(metadata),
        previousCredential?.id ?? null,
        rotationReason ?? null,
        input.rotationDueAt ?? null,
        rotatedAt ?? null,
        tenant.externalKey
      ]
    );

    const credential = mapAiProviderCredentialRow(result.rows[0]);

    if (previousCredential) {
      await client.query(
        `
          UPDATE enterprise_ai_provider_credentials
          SET status = 'disabled',
            disabled_at = COALESCE(disabled_at, now()),
            metadata = metadata || $3::jsonb,
            updated_at = now()
          WHERE tenant_id = $1
            AND id = $2
            AND id <> $4
        `,
        [
          tenant.id,
          previousCredential.id,
          enterpriseJsonStringForPostgres({
            credentialRotation: {
              rotatedAt,
              rotatedToCredentialId: credential.id,
              rotatedToExternalKey: credential.externalKey ?? null,
              rotationDueAt: input.rotationDueAt ?? null,
              rotationReason: rotationReason ?? null
            }
          }),
          credential.id
        ]
      );
    }

    return sanitizeAiProviderCredentialForResponse(credential);
  }, getPostgresPool());
}

export async function getAiBudgetSummary(
  input: GetAiBudgetSummaryInput
): Promise<EnterpriseAiBudgetSummary> {
  return withPostgresTransaction(async (client) => {
    const tenant = await resolveTenant(client, input.tenantExternalKey);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant.id]);
    const period = currentAiBudgetPeriod();
    const usage = await readAiBudgetUsage({
      client,
      period,
      tenantId: tenant.id
    });
    const modelConfigResult = await client.query<{ cost_policy: unknown }>(
      `
        SELECT cost_policy
        FROM enterprise_ai_model_configs
        WHERE (tenant_id = $1 OR tenant_id IS NULL)
          AND status = 'approved'
          AND (
            cost_policy ? 'monthlyBudgetCents'
            OR cost_policy ? 'tenantMonthlyBudgetCents'
          )
      `,
      [tenant.id]
    );
    const budgetLimits = modelConfigResult.rows
      .flatMap((row) => {
        const policy = asRecord(row.cost_policy);

        return [
          costPolicyNumber(policy, "monthlyBudgetCents"),
          costPolicyNumber(policy, "tenantMonthlyBudgetCents")
        ];
      })
      .filter((value): value is number => value !== undefined);
    const budgetLimitCents = budgetLimits.length ? Math.max(...budgetLimits) : undefined;
    const budgetAvailableCents = budgetLimitCents === undefined
      ? undefined
      : Math.max(budgetLimitCents - usage.used - usage.reserved, 0);

    return {
      budgetAvailableCents,
      budgetLimitCents,
      budgetReservedCents: usage.reserved,
      budgetUsedCents: usage.used,
      periodEnd: period.end,
      periodStart: period.start
    };
  }, getPostgresPool());
}

export async function markAiGenerationJobSubmitted(
  jobId: string,
  submission: AiProviderSubmission,
  tenantExternalKey?: string
): Promise<EnterpriseAiJob> {
  return withPostgresTransaction(async (client) => {
    if (tenantExternalKey) {
      await resolveTenant(client, tenantExternalKey);
    }

    await ensureProvider(client, submission.providerKey);
    await client.query(
      `
        UPDATE enterprise_ai_generation_jobs
        SET status = $2,
          external_request_id = $3,
          external_gateway_request_id = $4,
          provider_key = $5,
          metadata = metadata || $6::jsonb,
          updated_at = now()
        WHERE id = $1
      `,
      [
        jobId,
        submission.status,
        submission.externalRequestId,
        submission.externalGatewayRequestId ?? null,
        submission.providerKey,
        {
          aiRuntimeCredential: submission.credentialId
            ? {
                credentialExternalKey: submission.credentialExternalKey,
                credentialId: submission.credentialId,
                credentialSecretRefPreview: submission.credentialSecretRefPreview,
                credentialType: submission.credentialType
              }
            : undefined,
          providerRawSubmission: sanitizeAiProviderRawForPersistence(submission.raw),
          submittedAt: new Date().toISOString()
        }
      ]
    );
    await client.query(
      `
        UPDATE enterprise_ai_budget_ledger
        SET provider_key = $2,
          metadata = metadata || $3::jsonb,
          updated_at = now()
        WHERE generation_job_id = $1
      `,
      [
        jobId,
        submission.providerKey,
        {
          providerFailoverBudgetReassignedAt: new Date().toISOString(),
          submittedProviderKey: submission.providerKey
        }
      ]
    );
    return readAiJob(client, jobId);
  }, getPostgresPool());
}

export async function markAiGenerationJobFailed(
  jobId: string,
  error: unknown,
  metadata: JsonMap = {},
  tenantExternalKey?: string
): Promise<EnterpriseAiJob> {
  const message = redactAiProviderErrorMessage(
    error instanceof Error ? error.message : "AI provider request failed."
  );

  return withPostgresTransaction(async (client) => {
    if (tenantExternalKey) {
      await resolveTenant(client, tenantExternalKey);
    }

    await client.query(
      `
        UPDATE enterprise_ai_generation_jobs
        SET status = 'failed',
          error_message = $2,
          metadata = metadata || $3::jsonb,
          updated_at = now(),
          completed_at = now()
        WHERE id = $1
      `,
      [
        jobId,
        message,
        {
          ...sanitizeAiProviderMetadataForPersistence(metadata),
          failedAt: new Date().toISOString()
        }
      ]
    );

    await releaseAiBudget({
      client,
      jobId,
      reason: "provider_job_failed"
    });

    return readAiJob(client, jobId);
  }, getPostgresPool());
}

export async function completeAiGenerationJob(
  jobId: string,
  result: AiProviderResult,
  tenantExternalKey?: string
): Promise<EnterpriseAiJob> {
  return withPostgresTransaction(async (client) => {
    if (tenantExternalKey) {
      await resolveTenant(client, tenantExternalKey);
    }

    await ensureProvider(client, result.providerKey);
    const costCents = sanitizeAiProviderCostCentsForPersistence(result.costCents);
    const latencyMs = sanitizeAiProviderLatencyMsForPersistence(result.latencyMs);
    await client.query(
      `
        UPDATE enterprise_ai_generation_jobs
        SET status = $2,
          output = $3,
          cost_cents = COALESCE($5, cost_cents),
          latency_ms = COALESCE($6, latency_ms),
          provider_key = $7,
          metadata = metadata || $4::jsonb,
          updated_at = now(),
          completed_at = now()
        WHERE id = $1
      `,
      [
        jobId,
        result.status,
        result.data,
        {
          aiRuntimeCredential: result.credentialId
            ? {
                credentialExternalKey: result.credentialExternalKey,
                credentialId: result.credentialId,
                credentialSecretRefPreview: result.credentialSecretRefPreview,
                credentialType: result.credentialType
              }
            : undefined,
          providerRawResult: sanitizeAiProviderRawForPersistence(result.raw),
          resultReceivedAt: new Date().toISOString()
        },
        costCents ?? null,
        latencyMs ?? null,
        result.providerKey
      ]
    );
    await client.query(
      `
        UPDATE enterprise_ai_budget_ledger
        SET provider_key = $2,
          metadata = metadata || $3::jsonb,
          updated_at = now()
        WHERE generation_job_id = $1
      `,
      [
        jobId,
        result.providerKey,
        {
          completedProviderKey: result.providerKey,
          providerFailoverBudgetCompletedAt: new Date().toISOString()
        }
      ]
    );
    await commitAiBudget({
      actualCostCents: costCents,
      client,
      jobId
    });

    return readAiJob(client, jobId);
  }, getPostgresPool());
}

export async function listAiMediaAssets(
  input: ListAiMediaAssetsInput
): Promise<EnterpriseMediaAsset[]> {
  return withPostgresTransaction(async (client) => {
    const tenant = await resolveTenant(client, input.tenantExternalKey);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant.id]);
    const result = await client.query<MediaAssetRow>(
      `
        SELECT assets.id, tenants.external_key AS tenant_external_key,
          creators.external_key AS created_by_external_key,
          assets.generation_job_id, assets.storage_provider, assets.storage_key,
          assets.content_type, assets.byte_size, assets.checksum, assets.status,
          assets.metadata, assets.created_at, assets.deleted_at
        FROM enterprise_media_assets assets
        JOIN enterprise_tenants tenants ON tenants.id = assets.tenant_id
        LEFT JOIN enterprise_users creators ON creators.id = assets.created_by_user_id
        WHERE assets.tenant_id = $1
        ORDER BY assets.created_at DESC, assets.id DESC
        LIMIT $2
      `,
      [tenant.id, normalizeLimit(input.limit)]
    );

    return result.rows.map(mapMediaAssetRow);
  }, getPostgresPool());
}

export async function getAiMediaAsset(
  input: GetAiMediaAssetInput
): Promise<EnterpriseMediaAsset> {
  return withPostgresTransaction(async (client) => {
    const tenant = await resolveTenant(client, input.tenantExternalKey);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant.id]);

    return readMediaAsset({
      client,
      mediaAssetId: input.mediaAssetId,
      tenantExternalKey: tenant.externalKey,
      tenantId: tenant.id
    });
  }, getPostgresPool());
}

export async function quarantineAiMediaAsset(
  input: QuarantineAiMediaAssetInput
): Promise<EnterpriseMediaAsset> {
  return withPostgresTransaction(async (client) => {
    const tenant = await resolveTenant(client, input.tenantExternalKey);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant.id]);
    const existing = await readMediaAsset({
      client,
      mediaAssetId: input.mediaAssetId,
      tenantExternalKey: tenant.externalKey,
      tenantId: tenant.id
    });

    if (existing.status === "deleted") {
      throw new EnterpriseRepositoryError(409, "Deleted enterprise media assets cannot be quarantined.");
    }

    const changedAt = new Date().toISOString();
    const metadataPatch = {
      lifecycle: {
        action: "quarantine",
        actorExternalKey: input.actorExternalKey,
        reason: input.reason,
        updatedAt: changedAt
      }
    };
    await client.query(
      `
        UPDATE enterprise_media_assets assets
        SET status = 'quarantined',
          metadata = assets.metadata || $3::jsonb,
          deleted_at = NULL
        WHERE assets.tenant_id = $1
          AND assets.id = $2
      `,
      [tenant.id, input.mediaAssetId, metadataPatch]
    );
    const asset = await readMediaAsset({
      client,
      mediaAssetId: input.mediaAssetId,
      tenantExternalKey: tenant.externalKey,
      tenantId: tenant.id
    });

    await enqueueEnterpriseAiOutboxEvent({
      aggregateId: asset.id,
      aggregateType: "media_asset",
      client,
      eventType: "ai.media_asset.quarantined",
      payload: {
        assetId: asset.id,
        reason: input.reason,
        storageKey: asset.storageKey,
        updatedAt: changedAt
      },
      tenantExternalKey: tenant.externalKey,
      tenantId: tenant.id
    });

    return asset;
  }, getPostgresPool());
}

export async function deleteAiMediaAsset(
  input: DeleteAiMediaAssetInput
): Promise<EnterpriseMediaAsset> {
  return withPostgresTransaction(async (client) => {
    const tenant = await resolveTenant(client, input.tenantExternalKey);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant.id]);
    const existing = await readMediaAsset({
      client,
      mediaAssetId: input.mediaAssetId,
      tenantExternalKey: tenant.externalKey,
      tenantId: tenant.id
    });

    if (existing.status === "deleted") {
      return existing;
    }

    const changedAt = new Date().toISOString();
    const metadataPatch = {
      lifecycle: {
        action: "delete",
        actorExternalKey: input.actorExternalKey,
        reason: input.reason,
        updatedAt: changedAt
      }
    };
    await client.query(
      `
        UPDATE enterprise_media_assets assets
        SET status = 'deleted',
          metadata = assets.metadata || $3::jsonb,
          deleted_at = now()
        WHERE assets.tenant_id = $1
          AND assets.id = $2
      `,
      [tenant.id, input.mediaAssetId, metadataPatch]
    );
    const asset = await readMediaAsset({
      client,
      mediaAssetId: input.mediaAssetId,
      tenantExternalKey: tenant.externalKey,
      tenantId: tenant.id
    });

    await enqueueEnterpriseAiOutboxEvent({
      aggregateId: asset.id,
      aggregateType: "media_asset",
      client,
      eventType: "ai.media_asset.deleted",
      payload: {
        assetId: asset.id,
        reason: input.reason,
        storageKey: asset.storageKey,
        updatedAt: changedAt
      },
      tenantExternalKey: tenant.externalKey,
      tenantId: tenant.id
    });

    return asset;
  }, getPostgresPool());
}

export async function listAiOutboxEvents(
  input: ListAiOutboxEventsInput
): Promise<EnterpriseOutboxEvent[]> {
  return withPostgresTransaction(async (client) => {
    const tenant = await resolveTenant(client, input.tenantExternalKey);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant.id]);
    const result = await client.query<OutboxEventRow>(
      `
        SELECT events.id, tenants.external_key AS tenant_external_key,
          events.aggregate_type, events.aggregate_id, events.event_type,
          events.payload, events.status, events.attempts,
          events.available_at, events.created_at, events.last_attempted_at,
          events.last_error, events.processed_at
        FROM enterprise_outbox_events events
        LEFT JOIN enterprise_tenants tenants ON tenants.id = events.tenant_id
        WHERE events.tenant_id = $1
          AND ($2::text IS NULL OR events.status = $2)
        ORDER BY events.created_at DESC, events.id DESC
        LIMIT $3
      `,
      [tenant.id, input.status ?? null, normalizeLimit(input.limit)]
    );

    return result.rows.map(mapOutboxEventRow);
  }, getPostgresPool());
}

export async function claimAiOutboxEvents(
  input: ClaimAiOutboxEventsInput
): Promise<EnterpriseOutboxEvent[]> {
  return withPostgresTransaction(async (client) => {
    const tenant = await resolveTenant(client, input.tenantExternalKey);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant.id]);
    const result = await client.query<OutboxEventRow>(
      `
        WITH claimable AS (
          SELECT id
          FROM enterprise_outbox_events
          WHERE tenant_id = $1
            AND (
              (status = 'pending' AND available_at <= now())
              OR (
                status = 'processing'
                AND (
                  last_attempted_at IS NULL
                  OR last_attempted_at <= now() - ($3::int * interval '1 second')
                )
              )
            )
          ORDER BY available_at ASC, created_at ASC, id ASC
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
        RETURNING events.id, $4::text AS tenant_external_key,
          events.aggregate_type, events.aggregate_id, events.event_type,
          events.payload, events.status, events.attempts,
          events.available_at, events.created_at, events.last_attempted_at,
          events.last_error, events.processed_at
      `,
      [
        tenant.id,
        normalizeLimit(input.limit),
        normalizeSeconds(input.staleProcessingSeconds, 300, 86_400),
        tenant.externalKey
      ]
    );

    return result.rows.map(mapOutboxEventRow);
  }, getPostgresPool());
}

export async function recordAiOutboxDispatchSuccess(
  input: RecordAiOutboxDispatchSuccessInput
): Promise<EnterpriseOutboxEvent> {
  return withPostgresTransaction(async (client) => {
    const tenant = await resolveTenant(client, input.tenantExternalKey);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant.id]);
    const result = await client.query<OutboxEventRow>(
      `
        UPDATE enterprise_outbox_events events
        SET status = 'sent',
          last_error = NULL,
          processed_at = now()
        WHERE events.id = $1
          AND events.tenant_id = $2
          AND events.status = 'processing'
        RETURNING events.id, $3::text AS tenant_external_key,
          events.aggregate_type, events.aggregate_id, events.event_type,
          events.payload, events.status, events.attempts,
          events.available_at, events.created_at, events.last_attempted_at,
          events.last_error, events.processed_at
      `,
      [input.outboxEventId, tenant.id, tenant.externalKey]
    );
    const row = result.rows[0];

    if (!row) {
      throw new EnterpriseRepositoryError(404, "Enterprise outbox event was not claimable for success.");
    }

    return mapOutboxEventRow(row);
  }, getPostgresPool());
}

export async function recordAiOutboxDispatchFailure(
  input: RecordAiOutboxDispatchFailureInput
): Promise<EnterpriseOutboxEvent> {
  return withPostgresTransaction(async (client) => {
    const tenant = await resolveTenant(client, input.tenantExternalKey);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant.id]);
    const result = await client.query<OutboxEventRow>(
      `
        UPDATE enterprise_outbox_events events
        SET status = CASE WHEN $3::boolean THEN 'failed' ELSE 'pending' END,
          available_at = CASE
            WHEN $3::boolean THEN events.available_at
            ELSE now() + ($4::int * interval '1 second')
          END,
          last_error = $5,
          processed_at = CASE WHEN $3::boolean THEN now() ELSE NULL END
        WHERE events.id = $1
          AND events.tenant_id = $2
          AND events.status = 'processing'
        RETURNING events.id, $6::text AS tenant_external_key,
          events.aggregate_type, events.aggregate_id, events.event_type,
          events.payload, events.status, events.attempts,
          events.available_at, events.created_at, events.last_attempted_at,
          events.last_error, events.processed_at
      `,
      [
        input.outboxEventId,
        tenant.id,
        input.exhausted,
        normalizeSeconds(input.retryAfterSeconds, 60, 86_400),
        input.errorMessage.slice(0, 2_000),
        tenant.externalKey
      ]
    );
    const row = result.rows[0];

    if (!row) {
      throw new EnterpriseRepositoryError(404, "Enterprise outbox event was not claimable for failure.");
    }

    return mapOutboxEventRow(row);
  }, getPostgresPool());
}

export async function retryAiOutboxEvent(
  input: RetryAiOutboxEventInput
): Promise<EnterpriseOutboxEvent> {
  return withPostgresTransaction(async (client) => {
    const tenant = await resolveTenant(client, input.tenantExternalKey);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant.id]);
    const result = await client.query<OutboxEventRow>(
      `
        UPDATE enterprise_outbox_events events
        SET status = 'pending',
          attempts = 0,
          available_at = now(),
          processed_at = NULL
        WHERE events.id = $1
          AND events.tenant_id = $2
          AND events.status IN ('failed', 'processing')
        RETURNING events.id, $3::text AS tenant_external_key,
          events.aggregate_type, events.aggregate_id, events.event_type,
          events.payload, events.status, events.attempts,
          events.available_at, events.created_at, events.last_attempted_at,
          events.last_error, events.processed_at
      `,
      [input.outboxEventId, tenant.id, tenant.externalKey]
    );
    const row = result.rows[0];

    if (!row) {
      throw new EnterpriseRepositoryError(404, "Enterprise outbox event was not retryable.");
    }

    return mapOutboxEventRow(row);
  }, getPostgresPool());
}

function falWebhookExternalRequestId(payload: Record<string, unknown>): string {
  const requestId = optionalString(payload.request_id) ??
    optionalString(payload.requestId) ??
    optionalString(payload.external_request_id) ??
    optionalString(payload.externalRequestId);

  if (!requestId) {
    throw new EnterpriseRepositoryError(400, "fal.ai webhook payload is missing request id.");
  }

  return requestId;
}

function falWebhookStatus(payload: Record<string, unknown>): AiJobStatus {
  const status = (optionalString(payload.status) ?? "succeeded").toLowerCase();

  if (["completed", "success", "succeeded"].includes(status)) {
    return "succeeded";
  }

  if (["failed", "error"].includes(status)) {
    return "failed";
  }

  if (["cancelled", "canceled"].includes(status)) {
    return "cancelled";
  }

  if (["running", "in_progress"].includes(status)) {
    return "running";
  }

  return "queued";
}

function falWebhookData(payload: Record<string, unknown>): Record<string, unknown> {
  const data = payload.data ?? payload.output ?? payload.result;

  return sanitizeFalResultDataForPersistence(data);
}

export async function processFalAiWebhook(
  input: ProcessFalAiWebhookInput
): Promise<ProcessEnterpriseAiWebhookResult> {
  return withPostgresTransaction(async (client) => {
    const tenant = await resolveTenant(client, input.tenantExternalKey);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant.id]);
    const safeHeaders = sanitizeFalWebhookHeadersForPersistence(input.headers);
    const safeWebhookPayload = sanitizeFalWebhookPayloadForPersistence(input.payload);
    const externalRequestId = falWebhookExternalRequestId(input.payload);
    const externalEventId = optionalString(input.payload.eventId) ??
      optionalString(input.payload.event_id) ??
      optionalString(input.payload.id) ??
      `fal_${externalRequestId}_${sha256(safeWebhookPayload).slice(0, 16)}`;
    const eventType = optionalString(input.payload.eventType) ??
      optionalString(input.payload.event_type) ??
      optionalString(input.payload.type) ??
      "fal.queue.result";
    const webhookRegistration = await insertWebhookEvent({
      client,
      eventType,
      externalEventId,
      headers: safeHeaders,
      payload: safeWebhookPayload,
      providerKey: "fal",
      tenantExternalKey: tenant.externalKey,
      tenantId: tenant.id
    });
    const job = await readAiJobByExternalRequestId(
      client,
      tenant.id,
      "fal",
      externalRequestId
    );

    if (webhookRegistration.replayed) {
      return {
        job,
        mediaAssets: [],
        outboxEvents: [],
        webhookEvent: webhookRegistration.event
      };
    }

    const webhookEvent = webhookRegistration.event;
    const status = falWebhookStatus(input.payload);
    const data = falWebhookData(input.payload);
    const costCents = sanitizeAiProviderCostCentsForPersistence(
      optionalNumber(input.payload.costCents) ?? optionalNumber(input.payload.cost_cents)
    );
    const latencyMs = sanitizeAiProviderLatencyMsForPersistence(
      optionalNumber(input.payload.latencyMs) ?? optionalNumber(input.payload.latency_ms)
    );
    const rawErrorMessage = optionalString(input.payload.error) ??
      optionalString(input.payload.errorMessage) ??
      optionalString(asRecord(input.payload.error).message);
    const errorMessage = rawErrorMessage
      ? redactAiProviderErrorMessage(rawErrorMessage)
      : undefined;

    await client.query(
      `
        UPDATE enterprise_ai_generation_jobs
        SET status = $2,
          output = CASE WHEN $2 = 'succeeded' THEN $3 ELSE output END,
          error_message = CASE WHEN $2 = 'failed' THEN $4 ELSE NULL END,
          cost_cents = COALESCE($5, cost_cents),
          latency_ms = COALESCE($6, latency_ms),
          metadata = metadata || $7::jsonb,
          updated_at = now(),
          completed_at = CASE WHEN $2 IN ('succeeded', 'failed', 'cancelled') THEN now() ELSE completed_at END
        WHERE id = $1
      `,
      [
        job.id,
        status,
        data,
        errorMessage ?? null,
        costCents ?? null,
        latencyMs ?? null,
        enterpriseJsonStringForPostgres({
          providerWebhook: safeWebhookPayload,
          webhookEventId: webhookEvent.id,
          webhookProcessedAt: new Date().toISOString()
        })
      ]
    );
    if (status === "succeeded") {
      await commitAiBudget({
        actualCostCents: costCents,
        client,
        jobId: job.id
      });
    } else if (status === "failed" || status === "cancelled") {
      await releaseAiBudget({
        client,
        jobId: job.id,
        reason: `provider_${status}`
      });
    }

    const completedJob = await readAiJob(client, job.id);
    const mediaAssets = status === "succeeded"
      ? await upsertMediaAssets({
          client,
          data,
          externalRequestId,
          jobId: job.id,
          payload: safeWebhookPayload,
          tenantExternalKey: tenant.externalKey,
          tenantId: tenant.id
        })
      : [];
    const outboxEvents: EnterpriseOutboxEvent[] = [
      await enqueueEnterpriseAiOutboxEvent({
        aggregateId: job.id,
        aggregateType: "ai_generation_job",
        client,
        eventType: status === "succeeded" ? "ai.generation.succeeded" : "ai.generation.updated",
        payload: {
          externalRequestId,
          jobId: job.id,
          providerKey: "fal",
          status,
          webhookEventId: webhookEvent.id
        },
        tenantExternalKey: tenant.externalKey,
        tenantId: tenant.id
      })
    ];

    for (const asset of mediaAssets) {
      outboxEvents.push(await enqueueEnterpriseAiOutboxEvent({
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
        tenantExternalKey: tenant.externalKey,
        tenantId: tenant.id
      }));
    }

    return {
      job: completedJob,
      mediaAssets,
      outboxEvents,
      webhookEvent: await updateWebhookEventStatus({
        client,
        status: "processed",
        webhookEventId: webhookEvent.id
      })
    };
  }, getPostgresPool());
}
