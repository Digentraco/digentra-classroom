import type { PostgresClientLike } from "./postgresTransaction";
import { withWorkerPostgresTransaction } from "./postgresTransaction";
import { isRecord, nonEmptyString } from "./requestPrimitives";
import { sha256Hex } from "./cryptoPrimitives";
import { assertAiBudgetCommitRecorded } from "./aiBudgetPrimitives";
import {
  falCanonicalSha256Checksum,
  falWebhookContentTypeForAsset,
  falWebhookData,
  falWebhookExternalRequestId,
  falWebhookMediaAssetInputRows,
  falWebhookStatus,
  falWebhookStorageKeyForAsset,
  optionalWorkerNumber,
  redactWorkerAiProviderErrorMessage,
  sanitizeAiProviderCostCentsForWebhook,
  sanitizeAiProviderLatencyMsForWebhook,
  sanitizeFalWebhookHeadersForPersistence,
  sanitizeFalWebhookPayloadForPersistence
} from "./falWebhookPayloadPrimitives";
import {
  aiJobFromRow,
  aiJobPayloadError,
  type WorkerAiJob as EnterpriseAiJob,
  type WorkerAiJobRow as AiJobRow
} from "./aiJobPrimitives";
import {
  mediaAssetFromRow,
  mediaAssetPayloadError,
  type WorkerMediaAsset as EnterpriseMediaAsset,
  type WorkerMediaAssetRow as MediaAssetRow
} from "./mediaAssetPrimitives";
import {
  aiOutboxEventFromRow,
  assertNoOutboxSecretFields,
  type WorkerAiOutboxEventRow as AiOutboxEventRow,
  type WorkerEnterpriseOutboxEvent as EnterpriseOutboxEvent
} from "./aiOutboxEventPrimitives";
import {
  webhookEventFromRow,
  type WorkerWebhookEvent as EnterpriseWebhookEvent,
  type WorkerWebhookEventRow as WebhookEventRow,
  type WorkerWebhookEventStatus as EnterpriseWebhookEventStatus
} from "./webhookEventPrimitives";

type WorkerFalWebhookRegistration = {
  event: EnterpriseWebhookEvent;
  replayed: boolean;
};

export type ProcessEnterpriseAiWebhookResult = {
  job?: EnterpriseAiJob;
  mediaAssets: EnterpriseMediaAsset[];
  outboxEvents: EnterpriseOutboxEvent[];
  webhookEvent: EnterpriseWebhookEvent;
};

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
  AND ($2 IS NULL OR $2 <= amount_cents)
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

/**
 * `aiGenerationJobReadModelSql` is shared with the synchronous
 * `/api/generate-resource` path, the AI job submission write model, and
 * several AI job read routes, so it stays in the monolith and is injected
 * here rather than duplicated. `createAuthorizationError` and
 * `tenantExternalKeyToUuid` follow the same shared-dependency-injection
 * pattern used by every prior write-model slice.
 */
export type FalWebhookWriteModelDependencies = {
  createAuthorizationError(status: 400 | 403 | 404 | 409, code: string): Error;
  jobReadModelSql: string;
  serviceName: string;
  tenantExternalKeyToUuid(
    scope: "enterprise_tenant",
    externalKey: string
  ): Promise<string>;
};

export type ProcessFalWebhookInput = {
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  headers: Record<string, unknown>;
  payload: Record<string, unknown>;
  tenantExternalKey: string;
};

export function createFalWebhookPostgresWriteModel(
  dependencies: FalWebhookWriteModelDependencies
): {
  enqueueFalAiOutboxEvent(input: {
    aggregateId?: string;
    aggregateType: string;
    client: PostgresClientLike;
    eventType: string;
    payload: Record<string, unknown>;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<EnterpriseOutboxEvent>;
  processFalAiWebhookInPostgres(
    input: ProcessFalWebhookInput
  ): Promise<ProcessEnterpriseAiWebhookResult>;
} {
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
      ? webhookEventFromRow(
          existing.rows[0] as WebhookEventRow,
          nonEmptyString(existing.rows[0].tenant_external_key) ?? ""
        )
      : undefined;

    if (!existingEvent) {
      throw dependencies.createAuthorizationError(409, "fal_webhook_replay_unavailable");
    }

    if (existingEvent.tenantId && existingEvent.tenantId !== input.tenantExternalKey) {
      throw dependencies.createAuthorizationError(403, "fal_webhook_replay_cross_tenant");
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
      throw dependencies.createAuthorizationError(409, "fal_webhook_replay_reset_failed");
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
      throw dependencies.createAuthorizationError(404, "fal_webhook_event_not_found");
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
      throw dependencies.createAuthorizationError(404, "fal_webhook_job_not_found");
    }

    return aiJobFromRow(row as AiJobRow, input.tenantExternalKey);
  }

  async function readFalAiJobById(input: {
    client: PostgresClientLike;
    jobId: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<EnterpriseAiJob> {
    const result = await input.client.query(dependencies.jobReadModelSql, [
      input.tenantUuid,
      input.jobId
    ]);
    const row = result.rows[0];

    if (!row) {
      throw dependencies.createAuthorizationError(404, "fal_webhook_job_not_found");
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
    assertNoOutboxSecretFields(input.payload);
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
      throw dependencies.createAuthorizationError(409, "fal_webhook_outbox_insert_failed");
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
        throw dependencies.createAuthorizationError(409, "fal_webhook_media_asset_upsert_failed");
      }

      assets.push(mediaAssetFromRow(row as MediaAssetRow, input.tenantExternalKey));
    }

    return assets;
  }

  async function processFalAiWebhookInPostgres(
    input: ProcessFalWebhookInput
  ): Promise<ProcessEnterpriseAiWebhookResult> {
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "ai_fal_webhook_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "ai_fal_webhook_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);

        const safeHeaders = sanitizeFalWebhookHeadersForPersistence(input.headers);
        const safeWebhookPayload = sanitizeFalWebhookPayloadForPersistence(input.payload);
        const externalRequestId = falWebhookExternalRequestId(
          input.payload,
          () => dependencies.createAuthorizationError(400, "fal_webhook_request_id_required")
        );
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
          throw dependencies.createAuthorizationError(404, "fal_webhook_job_not_found");
        }

        if (status === "succeeded") {
          const budgetCommit = await client.query(falAiBudgetCommitSql, [
            job.id,
            costCents ?? null,
            {
              committedAt: new Date().toISOString()
            },
            tenantUuid
          ]);

          assertAiBudgetCommitRecorded(budgetCommit, (status, code) =>
            dependencies.createAuthorizationError(status, code)
          );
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

        return {
          job: completedJob,
          mediaAssets,
          outboxEvents,
          webhookEvent
        };
      }
    });
  }

  return { enqueueFalAiOutboxEvent, processFalAiWebhookInPostgres };
}
