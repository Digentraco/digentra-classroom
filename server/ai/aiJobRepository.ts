import type { PoolClient } from "pg";
import { getPostgresPool, withPostgresTransaction } from "../db/pool";
import { EnterpriseRepositoryError } from "../enterprise/enterpriseErrors";
import type {
  AiJobStatus,
  AiModality,
  AiProviderKey,
  AiProviderResult,
  AiProviderSubmission
} from "./providers/types";
import type {
  EnterpriseAiJob,
  EnterpriseAiModelConfig,
  UpsertEnterpriseAiModelConfigInput,
  SubmitEnterpriseAiJobInput
} from "../../src/features/enterprise/enterpriseAiJobs";

type JsonMap = Record<string, unknown>;

interface TenantIdentity {
  externalKey: string;
  id: string;
}

interface UserIdentity {
  externalKey?: string;
  id: string;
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

export interface CreateQueuedAiJobInput extends SubmitEnterpriseAiJobInput {
  promptHash?: string;
  requestedByExternalKey?: string;
  tenantExternalKey: string;
}

export interface ListAiGenerationJobsInput {
  limit?: number;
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

function asRecord(value: unknown): JsonMap {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as JsonMap;
  }

  return {};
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

function normalizeLimit(value: number | undefined): number {
  if (!Number.isFinite(value)) {
    return 25;
  }

  return Math.min(Math.max(Math.trunc(value as number), 1), 100);
}

async function resolveTenant(
  client: PoolClient,
  tenantExternalKey: string
): Promise<TenantIdentity> {
  const result = await client.query<{ id: string; external_key: string }>(
    `
      SELECT id, external_key
      FROM enterprise_tenants
      WHERE external_key = $1 AND deleted_at IS NULL
      LIMIT 1
    `,
    [tenantExternalKey]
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
      input.capabilities ?? {},
      input.safetyPolicy ?? {},
      input.costPolicy ?? {}
    ]
  );
}

async function ensureTenantAiModelConfig(
  client: PoolClient,
  tenantId: string,
  input: SubmitEnterpriseAiJobInput & { providerKey: AiProviderKey }
): Promise<void> {
  await ensureProvider(client, input.providerKey);
  await client.query(
    `
      INSERT INTO enterprise_ai_model_configs (
        tenant_id, provider_key, model_id, display_name, modality, status,
        capabilities, safety_policy, cost_policy
      )
      VALUES ($1, $2, $3, $4, $5, 'sandbox', $6, $7, $8)
      ON CONFLICT (tenant_id, provider_key, model_id, modality)
      WHERE tenant_id IS NOT NULL
      DO NOTHING
    `,
    [
      tenantId,
      input.providerKey,
      input.modelId,
      input.modelId,
      input.modality,
      {
        asyncJob: true,
        inputSchema: "provider-defined"
      },
      {
        tenantApprovalRequired: true
      },
      {
        billingSource: "provider_usage",
        requiresReview: true
      }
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

export async function createQueuedAiGenerationJob(
  input: CreateQueuedAiJobInput
): Promise<EnterpriseAiJob> {
  return withPostgresTransaction(async (client) => {
    const tenant = await resolveTenant(client, input.tenantExternalKey);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant.id]);
    const requester = await resolveUser(client, tenant.id, input.requestedByExternalKey);
    const providerKey = input.providerKey ?? "fal";
    await ensureProvider(client, providerKey);
    await ensureTenantAiModelConfig(client, tenant.id, {
      ...input,
      providerKey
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
          modality: input.modality,
          providerMode: "queue"
        }
      ]
    );

    return readAiJob(client, result.rows[0].id);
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

export async function markAiGenerationJobSubmitted(
  jobId: string,
  submission: AiProviderSubmission
): Promise<EnterpriseAiJob> {
  return withPostgresTransaction(async (client) => {
    await client.query(
      `
        UPDATE enterprise_ai_generation_jobs
        SET status = $2,
          external_request_id = $3,
          external_gateway_request_id = $4,
          metadata = metadata || $5::jsonb,
          updated_at = now()
        WHERE id = $1
      `,
      [
        jobId,
        submission.status,
        submission.externalRequestId,
        submission.externalGatewayRequestId ?? null,
        {
          providerRawSubmission: submission.raw,
          submittedAt: new Date().toISOString()
        }
      ]
    );

    return readAiJob(client, jobId);
  }, getPostgresPool());
}

export async function markAiGenerationJobFailed(
  jobId: string,
  error: unknown
): Promise<EnterpriseAiJob> {
  const message = error instanceof Error ? error.message : "AI provider request failed.";

  return withPostgresTransaction(async (client) => {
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
          failedAt: new Date().toISOString()
        }
      ]
    );

    return readAiJob(client, jobId);
  }, getPostgresPool());
}

export async function completeAiGenerationJob(
  jobId: string,
  result: AiProviderResult
): Promise<EnterpriseAiJob> {
  return withPostgresTransaction(async (client) => {
    await client.query(
      `
        UPDATE enterprise_ai_generation_jobs
        SET status = $2,
          output = $3,
          cost_cents = COALESCE($5, cost_cents),
          latency_ms = COALESCE($6, latency_ms),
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
          providerRawResult: result.raw,
          resultReceivedAt: new Date().toISOString()
        },
        result.costCents ?? null,
        result.latencyMs ?? null
      ]
    );

    return readAiJob(client, jobId);
  }, getPostgresPool());
}
