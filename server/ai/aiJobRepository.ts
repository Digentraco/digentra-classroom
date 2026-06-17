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

export interface CreateQueuedAiJobInput extends SubmitEnterpriseAiJobInput {
  promptHash?: string;
  requestedByExternalKey?: string;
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

export async function createQueuedAiGenerationJob(
  input: CreateQueuedAiJobInput
): Promise<EnterpriseAiJob> {
  return withPostgresTransaction(async (client) => {
    const tenant = await resolveTenant(client, input.tenantExternalKey);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant.id]);
    const requester = await resolveUser(client, tenant.id, input.requestedByExternalKey);
    const providerKey = input.providerKey ?? "fal";
    await ensureProvider(client, providerKey);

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
        }
      ]
    );

    return readAiJob(client, jobId);
  }, getPostgresPool());
}
