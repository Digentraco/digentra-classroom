import type { PostgresClientLike } from "./postgresTransaction";
import { withWorkerPostgresTransaction } from "./postgresTransaction";
import { assertNoOutboxSecretFields } from "./aiOutboxEventPrimitives";
import {
  mediaAssetFromRow,
  mediaAssetPayloadError,
  type WorkerMediaAsset as EnterpriseMediaAsset,
  type WorkerMediaAssetRow as MediaAssetRow
} from "./mediaAssetPrimitives";

export type EnterpriseMediaAssetLifecycleAction = "delete" | "quarantine";

/**
 * `EnterpriseMediaAssetLifecycleInput` is shared with the route-level
 * request parser and stays in the entrypoint; this module defines its own
 * structurally-compatible local type instead of importing the monolith's,
 * per the plan's "shared types stay, new module gets a compatible local
 * copy" rule (established in Slice S2).
 */
export type EnterpriseMediaAssetLifecycleInput = {
  reason?: string;
};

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

/**
 * `aiMediaAssetReadModelSql` is shared with the AI media asset read routes
 * and stays in the entrypoint, injected here rather than duplicated.
 * `authorizeWorkerSessionForRoute`, `requiredSessionProof`,
 * `tenantExternalKeyToUuid`, and `serviceName` follow the same
 * shared-dependency-injection pattern used by every prior write-model
 * slice.
 */
export type AiMediaLifecycleWriteModelDependencies<Config> = {
  aiMediaAssetReadModelSql: string;
  authorizeWorkerSessionForRoute(input: {
    audience: string;
    client: PostgresClientLike;
    config: Config;
    now: Date;
    permission: "security.manage";
    request: Request;
    sessionProof: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<{ userExternalKey: string }>;
  createAuthorizationError(status: 404 | 409, code: string): Error;
  requiredSessionProof(request: Request): string;
  serviceName: string;
  tenantExternalKeyToUuid(
    scope: string,
    externalKey: string | undefined
  ): Promise<string>;
};

export function createAiMediaLifecycleWriteModel<Config>(
  dependencies: AiMediaLifecycleWriteModelDependencies<Config>
): {
  mutateAiMediaAssetLifecycleInPostgres(input: {
    action: EnterpriseMediaAssetLifecycleAction;
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    lifecycle: EnterpriseMediaAssetLifecycleInput;
    mediaAssetId: string;
    now: Date;
    request: Request;
    tenantExternalKey: string;
  }): Promise<EnterpriseMediaAsset>;
} {
  async function mutateAiMediaAssetLifecycleInPostgres(input: {
    action: EnterpriseMediaAssetLifecycleAction;
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    lifecycle: EnterpriseMediaAssetLifecycleInput;
    mediaAssetId: string;
    now: Date;
    request: Request;
    tenantExternalKey: string;
  }): Promise<EnterpriseMediaAsset> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "ai_media_asset_lifecycle_write_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "ai_media_asset_lifecycle_write_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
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

        const existingResult = await client.query(dependencies.aiMediaAssetReadModelSql, [
          tenantUuid,
          input.mediaAssetId
        ]);
        const existing = existingResult.rows[0]
          ? mediaAssetFromRow(existingResult.rows[0] as MediaAssetRow, input.tenantExternalKey)
          : undefined;

        if (!existing) {
          throw dependencies.createAuthorizationError(404, "ai_media_asset_not_found");
        }

        if (input.action === "quarantine" && existing.status === "deleted") {
          throw dependencies.createAuthorizationError(409, "ai_media_asset_already_deleted");
        }

        if (input.action === "delete" && existing.status === "deleted") {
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
          throw dependencies.createAuthorizationError(404, "ai_media_asset_not_found");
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

        return mediaAsset;
      }
    });
  }

  return { mutateAiMediaAssetLifecycleInPostgres };
}
