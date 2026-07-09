import type { QueryResultRow } from "pg";
import type { PostgresClientLike } from "./postgresTransaction";
import { withWorkerPostgresTransaction } from "./postgresTransaction";

/**
 * Slice S36 extracts AI jobs/media/outbox/budget/model-config read orchestration.
 * Route parsing and shared primitive projections stay injected to preserve the
 * existing Worker auth, tenant, and fail-closed semantics.
 */

export type AiJobsMediaReadInput<Config> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  now: Date;
  request: Request;
  tenantExternalKey: string;
};

export type AiGenerationJobsReadInput<Config> = AiJobsMediaReadInput<Config> & {
  limit: number;
};

export type AiGenerationJobReadInput<Config> = AiJobsMediaReadInput<Config> & {
  jobId: string;
};

export type AiMediaAssetsReadInput<Config> = AiJobsMediaReadInput<Config> & {
  limit: number;
};

export type AiMediaAssetAccessReadInput<Config> = AiJobsMediaReadInput<Config> & {
  mediaAssetId: string;
};

export type AiOutboxEventsFilter<Status extends string = string> = {
  limit?: number;
  status?: Status;
};

export type AiOutboxEventsReadInput<Config, Filter> = AiJobsMediaReadInput<Config> & {
  filters: Filter;
};

export type AiModelConfigsReadInput<
  Config,
  ProviderKey extends string = string,
  Modality extends string = string
> = AiJobsMediaReadInput<Config> & {
  modality?: Modality;
  providerKey?: ProviderKey;
};

type AiJobsMediaReadPermission =
  | "enterprise.read"
  | "resource.generate"
  | "security.manage";

type AiJobsMediaAuthorizationStatus = 400 | 401 | 403 | 404 | 409 | 429 | 503;

type AiBudgetPeriod = {
  end: string;
  start: string;
};

type AiBudgetSummaryInput = {
  costPolicyRows: QueryResultRow[];
  period: AiBudgetPeriod;
  usageRows: QueryResultRow[];
};

export type AiJobsMediaReadModelDependencies<
  Config,
  Authority = unknown,
  AiJobRow extends QueryResultRow = QueryResultRow,
  AiJob = unknown,
  MediaAssetRow extends QueryResultRow = QueryResultRow,
  MediaAsset extends { status?: string } = { status?: string },
  OutboxEventRow extends QueryResultRow = QueryResultRow,
  OutboxEvent = unknown,
  OutboxStatus extends string = string,
  ModelConfigRow extends QueryResultRow = QueryResultRow,
  ModelConfig = unknown,
  ProviderKey extends string = string,
  Modality extends string = string,
  BudgetSummary = unknown,
  AuthorizationError extends Error = Error
> = {
  aiJobFromRow(row: AiJobRow, tenantExternalKey: string): AiJob;
  aiModelConfigFromRow(row: ModelConfigRow, tenantExternalKey: string): ModelConfig;
  aiOutboxEventFromRow(row: OutboxEventRow, tenantExternalKey: string): OutboxEvent;
  authorizeWorkerSessionForRoute(input: {
    audience: string;
    client: PostgresClientLike;
    config: Config;
    now: Date;
    permission: AiJobsMediaReadPermission;
    request: Request;
    sessionProof: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<Authority>;
  buildAiBudgetSummary(input: AiBudgetSummaryInput): BudgetSummary;
  createAuthorizationError(
    status: AiJobsMediaAuthorizationStatus,
    code: string
  ): AuthorizationError;
  currentAiBudgetPeriod(): AiBudgetPeriod;
  mediaAssetFromRow(row: MediaAssetRow, tenantExternalKey: string): MediaAsset;
  requiredSessionProof(request: Request): string;
  serviceName: string;
  tenantExternalKeyToUuid(scope: "enterprise_tenant", tenantExternalKey: string): Promise<string>;
};

export const aiGenerationJobsReadModelSql = `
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

export const aiGenerationJobReadModelSql = `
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

export const aiMediaAssetsReadModelSql = `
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

export const aiMediaAssetReadModelSql = `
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

export const aiBudgetUsageSql = `
SELECT
  COALESCE(SUM(amount_cents) FILTER (WHERE status = 'committed'), 0) AS used_cents,
  COALESCE(SUM(amount_cents) FILTER (WHERE status = 'reserved'), 0) AS reserved_cents
FROM enterprise_ai_budget_ledger
WHERE tenant_id = $1
  AND period_start = $2::date
  AND period_end = $3::date
`;

export const aiBudgetLimitSql = `
SELECT cost_policy
FROM enterprise_ai_model_configs
WHERE (tenant_id = $1 OR tenant_id IS NULL)
  AND status = 'approved'
  AND (
    cost_policy ? 'monthlyBudgetCents'
    OR cost_policy ? 'tenantMonthlyBudgetCents'
  )
`;

export const aiModelConfigsReadModelSql = `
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

export const aiOutboxEventsReadModelSql = `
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

function aiOutboxEventLimit(limit: number | undefined): number {
  return Number.isFinite(limit)
    ? Math.min(Math.max(Math.trunc(limit as number), 1), 100)
    : 25;
}

export function createAiJobsMediaReadModel<
  Config,
  Authority,
  AiJobRow extends QueryResultRow,
  AiJob,
  MediaAssetRow extends QueryResultRow,
  MediaAsset extends { status?: string },
  OutboxEventRow extends QueryResultRow,
  OutboxEvent,
  OutboxStatus extends string,
  ModelConfigRow extends QueryResultRow,
  ModelConfig,
  ProviderKey extends string,
  Modality extends string,
  BudgetSummary,
  AuthorizationError extends Error
>(
  dependencies: AiJobsMediaReadModelDependencies<
    Config,
    Authority,
    AiJobRow,
    AiJob,
    MediaAssetRow,
    MediaAsset,
    OutboxEventRow,
    OutboxEvent,
    OutboxStatus,
    ModelConfigRow,
    ModelConfig,
    ProviderKey,
    Modality,
    BudgetSummary,
    AuthorizationError
  >
) {
  async function readAiGenerationJobsFromPostgres(
    input: AiGenerationJobsReadInput<Config>
  ): Promise<AiJob[]> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "ai_jobs_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "ai_jobs_read_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "resource.generate",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const result = await client.query(aiGenerationJobsReadModelSql, [
          tenantUuid,
          input.limit
        ]);
        return result.rows.map((row) =>
          dependencies.aiJobFromRow(row as AiJobRow, input.tenantExternalKey)
        );
      }
    });
  }

  async function readAiGenerationJobFromPostgres(
    input: AiGenerationJobReadInput<Config>
  ): Promise<AiJob> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "ai_job_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "ai_job_read_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "resource.generate",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const result = await client.query(aiGenerationJobReadModelSql, [
          tenantUuid,
          input.jobId
        ]);
        const row = result.rows[0];

        if (!row) {
          throw dependencies.createAuthorizationError(404, "not_found");
        }

        return dependencies.aiJobFromRow(row as AiJobRow, input.tenantExternalKey);
      }
    });
  }

  async function readAiMediaAssetsFromPostgres(
    input: AiMediaAssetsReadInput<Config>
  ): Promise<MediaAsset[]> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "ai_media_assets_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "ai_media_assets_read_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "resource.generate",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const result = await client.query(aiMediaAssetsReadModelSql, [
          tenantUuid,
          input.limit
        ]);
        return result.rows.map((row) =>
          dependencies.mediaAssetFromRow(row as MediaAssetRow, input.tenantExternalKey)
        );
      }
    });
  }

  async function readAiMediaAssetForAccessFromPostgres(
    input: AiMediaAssetAccessReadInput<Config>
  ): Promise<MediaAsset> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "ai_media_asset_access_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "ai_media_asset_access_read_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "resource.generate",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const result = await client.query(aiMediaAssetReadModelSql, [
          tenantUuid,
          input.mediaAssetId
        ]);
        const mediaAsset = result.rows[0]
          ? dependencies.mediaAssetFromRow(
              result.rows[0] as MediaAssetRow,
              input.tenantExternalKey
            )
          : undefined;

        if (!mediaAsset) {
          throw dependencies.createAuthorizationError(404, "ai_media_asset_not_found");
        }

        if (mediaAsset.status !== "available") {
          throw dependencies.createAuthorizationError(409, "ai_media_asset_not_available");
        }

        return mediaAsset;
      }
    });
  }

  async function readAiOutboxEventsFromPostgres(
    input: AiOutboxEventsReadInput<Config, AiOutboxEventsFilter<OutboxStatus>>
  ): Promise<OutboxEvent[]> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "ai_outbox_events_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "ai_outbox_events_read_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "security.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const result = await client.query(aiOutboxEventsReadModelSql, [
          tenantUuid,
          input.filters.status ?? null,
          aiOutboxEventLimit(input.filters.limit)
        ]);
        return result.rows.map((row) =>
          dependencies.aiOutboxEventFromRow(
            row as OutboxEventRow,
            input.tenantExternalKey
          )
        );
      }
    });
  }

  async function readAiBudgetFromPostgres(
    input: AiJobsMediaReadInput<Config>
  ): Promise<BudgetSummary> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );
    const period = dependencies.currentAiBudgetPeriod();

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "ai_budget_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "ai_budget_read_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "security.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const usageResult = await client.query(aiBudgetUsageSql, [
          tenantUuid,
          period.start,
          period.end
        ]);
        const costPolicyResult = await client.query(aiBudgetLimitSql, [tenantUuid]);
        return dependencies.buildAiBudgetSummary({
          costPolicyRows: costPolicyResult.rows,
          period,
          usageRows: usageResult.rows
        });
      }
    });
  }

  async function readAiModelConfigsFromPostgres(
    input: AiModelConfigsReadInput<Config, ProviderKey, Modality>
  ): Promise<ModelConfig[]> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "ai_model_configs_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "ai_model_configs_read_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "enterprise.read",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const result = await client.query(aiModelConfigsReadModelSql, [
          tenantUuid,
          input.providerKey ?? null,
          input.modality ?? null
        ]);
        return result.rows.map((row) =>
          dependencies.aiModelConfigFromRow(
            row as ModelConfigRow,
            input.tenantExternalKey
          )
        );
      }
    });
  }

  return {
    readAiBudgetFromPostgres,
    readAiGenerationJobFromPostgres,
    readAiGenerationJobsFromPostgres,
    readAiMediaAssetForAccessFromPostgres,
    readAiMediaAssetsFromPostgres,
    readAiModelConfigsFromPostgres,
    readAiOutboxEventsFromPostgres
  };
}
