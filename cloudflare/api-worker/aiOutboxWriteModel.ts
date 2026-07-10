import type { PostgresClientLike } from "./postgresTransaction";
import { withWorkerPostgresTransaction } from "./postgresTransaction";
import {
  aiOutboxEventFromRow,
  type WorkerAiOutboxEventRow,
  type WorkerEnterpriseOutboxEvent
} from "./aiOutboxEventPrimitives";
import type { AiOutboxClaimInput } from "./aiOutboxClaimPrimitives";

export type { AiOutboxClaimInput } from "./aiOutboxClaimPrimitives";

export type AiOutboxDispatchResultOutcome = "sent" | "retrying" | "failed";

export type AiOutboxDispatchResultInput = {
  errorMessage?: string;
  outcome: AiOutboxDispatchResultOutcome;
  retryAfterSeconds: number;
};

export type AiOutboxWriteModelAuthorizationStatus = 404;

export type AiOutboxWriteModelDependencies<Config> = {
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
  }): Promise<unknown>;
  createAuthorizationError(status: AiOutboxWriteModelAuthorizationStatus, code: string): Error;
  requiredSessionProof(request: Request): string;
  serviceName: string;
  tenantExternalKeyToUuid(
    scope: "enterprise_tenant",
    externalKey: string | undefined
  ): Promise<string>;
};

export type AiOutboxSessionRouteInput<Config> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  now: Date;
  request: Request;
  tenantExternalKey: string;
};

export type AiOutboxClaimEventsInput<Config> = AiOutboxSessionRouteInput<Config> & {
  claim: AiOutboxClaimInput;
};

export type AiOutboxDispatchResultRouteInput<Config> = AiOutboxSessionRouteInput<Config> & {
  eventId: string;
  result: AiOutboxDispatchResultInput;
};

export type AiOutboxRetryEventInput<Config> = AiOutboxSessionRouteInput<Config> & {
  eventId: string;
};

export type AiOutboxDispatchResultFromQueueInput = {
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  eventId: string;
  result: AiOutboxDispatchResultInput;
  tenantExternalKey: string;
};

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
const aiOutboxRetrySql = `
UPDATE enterprise_outbox_events events
SET status = 'pending',
  attempts = 0,
  available_at = now(),
  processed_at = NULL
WHERE events.tenant_id = $1
  AND events.id::text = $2
  AND events.status IN ('failed', 'processing')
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

async function recordAiOutboxDispatchResult(input: {
  client: PostgresClientLike;
  createAuthorizationError: AiOutboxWriteModelDependencies<unknown>["createAuthorizationError"];
  eventId: string;
  result: AiOutboxDispatchResultInput;
  tenantExternalKey: string;
  tenantUuid: string;
}): Promise<WorkerEnterpriseOutboxEvent> {
  const queryResult = input.result.outcome === "sent"
    ? await input.client.query(aiOutboxDispatchSuccessSql, [
        input.tenantUuid,
        input.eventId,
        input.tenantExternalKey
      ])
    : await input.client.query(aiOutboxDispatchFailureSql, [
        input.tenantUuid,
        input.eventId,
        input.result.outcome,
        input.result.retryAfterSeconds,
        input.result.errorMessage,
        input.tenantExternalKey
      ]);
  const row = queryResult.rows[0];

  if (!row) {
    throw input.createAuthorizationError(404, "ai_outbox_event_not_claimable");
  }

  return aiOutboxEventFromRow(row as WorkerAiOutboxEventRow, input.tenantExternalKey);
}

export function createAiOutboxPostgresWriteModel<Config>(
  dependencies: AiOutboxWriteModelDependencies<Config>
): {
  claimAiOutboxEventsInPostgres(
    input: AiOutboxClaimEventsInput<Config>
  ): Promise<WorkerEnterpriseOutboxEvent[]>;
  recordAiOutboxDispatchResultFromQueueInPostgres(
    input: AiOutboxDispatchResultFromQueueInput
  ): Promise<WorkerEnterpriseOutboxEvent>;
  recordAiOutboxDispatchResultInPostgres(
    input: AiOutboxDispatchResultRouteInput<Config>
  ): Promise<WorkerEnterpriseOutboxEvent>;
  retryAiOutboxEventInPostgres(
    input: AiOutboxRetryEventInput<Config>
  ): Promise<WorkerEnterpriseOutboxEvent>;
} {
  async function claimAiOutboxEventsInPostgres(
    input: AiOutboxClaimEventsInput<Config>
  ): Promise<WorkerEnterpriseOutboxEvent[]> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "ai_outbox_claim_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "ai_outbox_claim_write_model_rollback_failed",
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

        const result = await client.query(aiOutboxEventsClaimSql, [
          tenantUuid,
          input.claim.limit,
          input.claim.staleProcessingSeconds,
          input.tenantExternalKey
        ]);
        return result.rows.map((row) =>
          aiOutboxEventFromRow(row as WorkerAiOutboxEventRow, input.tenantExternalKey)
        );
      }
    });
  }

  async function recordAiOutboxDispatchResultInPostgres(
    input: AiOutboxDispatchResultRouteInput<Config>
  ): Promise<WorkerEnterpriseOutboxEvent> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "ai_outbox_dispatch_result_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "ai_outbox_dispatch_result_write_model_rollback_failed",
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

        return recordAiOutboxDispatchResult({
          client,
          createAuthorizationError: dependencies.createAuthorizationError,
          eventId: input.eventId,
          result: input.result,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });
      }
    });
  }

  async function retryAiOutboxEventInPostgres(
    input: AiOutboxRetryEventInput<Config>
  ): Promise<WorkerEnterpriseOutboxEvent> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "ai_outbox_retry_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "ai_outbox_retry_write_model_rollback_failed",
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

        const result = await client.query(aiOutboxRetrySql, [
          tenantUuid,
          input.eventId,
          input.tenantExternalKey
        ]);
        const row = result.rows[0];

        if (!row) {
          throw dependencies.createAuthorizationError(404, "ai_outbox_event_not_retryable");
        }

        return aiOutboxEventFromRow(row as WorkerAiOutboxEventRow, input.tenantExternalKey);
      }
    });
  }

  async function recordAiOutboxDispatchResultFromQueueInPostgres(
    input: AiOutboxDispatchResultFromQueueInput
  ): Promise<WorkerEnterpriseOutboxEvent> {
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "ai_outbox_dispatch_queue_consumer_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "ai_outbox_dispatch_queue_consumer_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);

        return recordAiOutboxDispatchResult({
          client,
          createAuthorizationError: dependencies.createAuthorizationError,
          eventId: input.eventId,
          result: input.result,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });
      }
    });
  }

  return {
    claimAiOutboxEventsInPostgres,
    recordAiOutboxDispatchResultFromQueueInPostgres,
    recordAiOutboxDispatchResultInPostgres,
    retryAiOutboxEventInPostgres
  };
}
