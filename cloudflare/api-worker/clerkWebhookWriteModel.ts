import type { PostgresClientLike } from "./postgresTransaction";
import type { WorkerAppRateLimitConfig } from "./appRateLimit";
import { withWorkerPostgresTransaction } from "./postgresTransaction";
import { nonEmptyString } from "./requestPrimitives";
import {
  webhookEventFromRow,
  type WorkerWebhookEvent,
  type WorkerWebhookEventRow,
  type WorkerWebhookEventStatus
} from "./webhookEventPrimitives";
import {
  clerkWebhookDataId,
  clerkWebhookOutboxPayload,
  sanitizeClerkWebhookHeadersForPersistence,
  sanitizeClerkWebhookPayloadForPersistence,
  type WorkerClerkWebhookEvent
} from "./clerkWebhookPrimitives";

export type ClerkWebhookRegistration = {
  event: WorkerWebhookEvent;
  replayed: boolean;
};

export type ClerkWebhookProcessResult<OutboxEvent> = {
  mediaAssets: never[];
  outboxEvents: OutboxEvent[];
  webhookEvent: WorkerWebhookEvent;
};

export type ClerkWebhookWriteModelAuthorizationStatus = 403 | 404 | 409 | 429 | 503;

export type ClerkWebhookPostgresWriteModelDependencies<OutboxEvent> = {
  createAuthorizationError(
    status: ClerkWebhookWriteModelAuthorizationStatus,
    code: string
  ): Error;
  enqueueOutboxEvent(input: {
    aggregateId?: string;
    aggregateType: string;
    client: PostgresClientLike;
    eventType: string;
    payload: Record<string, unknown>;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<OutboxEvent>;
  enforceRateLimit(input: {
    client: PostgresClientLike;
    config: WorkerAppRateLimitConfig;
    now: Date;
    operation: "clerk-webhook";
    request: Request;
    tenantExternalKey: string;
  }): Promise<void>;
  serviceName: string;
  tenantExternalKeyToUuid(
    scope: "enterprise_tenant",
    externalKey: string | undefined
  ): Promise<string>;
};

export type ClerkWebhookPostgresWriteModelInput = {
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  event: WorkerClerkWebhookEvent;
  headers: Headers;
  rawBody: string;
  rateLimitConfig: WorkerAppRateLimitConfig;
  request: Request;
  svixId: string;
  tenantExternalKey: string;
};

const clerkWebhookEventInsertSql = `
INSERT INTO enterprise_webhook_events (
  tenant_id, provider_key, event_type, external_event_id, status,
  headers, payload, error_message, received_at, processed_at
)
VALUES ($1, 'clerk', $2, $3, 'received', $4::jsonb, $5::jsonb, NULL, now(), NULL)
ON CONFLICT DO NOTHING
RETURNING id::text AS id, $6::text AS tenant_external_key, provider_key,
  event_type, external_event_id, status, headers, payload, error_message,
  received_at, processed_at
`;
const clerkWebhookEventReplaySelectSql = `
SELECT events.id::text AS id, tenants.external_key AS tenant_external_key,
  events.provider_key, events.event_type, events.external_event_id,
  events.status, events.headers, events.payload, events.error_message,
  events.received_at, events.processed_at
FROM enterprise_webhook_events events
JOIN enterprise_tenants tenants
  ON tenants.id = events.tenant_id
  AND tenants.deleted_at IS NULL
WHERE events.provider_key = 'clerk'
  AND events.external_event_id = $1
FOR UPDATE
`;
const clerkWebhookEventReplayResetSql = `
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
const clerkWebhookEventStatusUpdateSql = `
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

export function createClerkWebhookPostgresWriteModel<OutboxEvent>(
  dependencies: ClerkWebhookPostgresWriteModelDependencies<OutboxEvent>
): (
  input: ClerkWebhookPostgresWriteModelInput
) => Promise<ClerkWebhookProcessResult<OutboxEvent>> {
  async function insertClerkWebhookEvent(input: {
    client: PostgresClientLike;
    eventType: string;
    externalEventId: string;
    headers: Record<string, unknown>;
    payload: Record<string, unknown>;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<ClerkWebhookRegistration> {
    const inserted = await input.client.query(clerkWebhookEventInsertSql, [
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
        event: webhookEventFromRow(
          insertedRow as WorkerWebhookEventRow,
          input.tenantExternalKey,
          new Date(),
          "clerk"
        ),
        replayed: false
      };
    }

    const existing = await input.client.query(clerkWebhookEventReplaySelectSql, [
      input.externalEventId
    ]);
    const existingEvent = existing.rows[0]
      ? webhookEventFromRow(
          existing.rows[0] as WorkerWebhookEventRow,
          nonEmptyString(existing.rows[0].tenant_external_key) ?? "",
          new Date(),
          "clerk"
        )
      : undefined;

    if (!existingEvent) {
      throw dependencies.createAuthorizationError(409, "clerk_webhook_replay_unavailable");
    }

    if (existingEvent.tenantId && existingEvent.tenantId !== input.tenantExternalKey) {
      throw dependencies.createAuthorizationError(403, "clerk_webhook_replay_cross_tenant");
    }

    if (existingEvent.status === "processed" || existingEvent.status === "ignored") {
      return {
        event: existingEvent,
        replayed: true
      };
    }

    const reset = await input.client.query(clerkWebhookEventReplayResetSql, [
      existingEvent.id,
      input.tenantUuid,
      input.eventType,
      input.headers,
      input.payload,
      input.tenantExternalKey
    ]);
    const resetRow = reset.rows[0];

    if (!resetRow) {
      throw dependencies.createAuthorizationError(409, "clerk_webhook_replay_reset_failed");
    }

    return {
      event: webhookEventFromRow(
        resetRow as WorkerWebhookEventRow,
        input.tenantExternalKey,
        new Date(),
        "clerk"
      ),
      replayed: false
    };
  }

  async function updateClerkWebhookEventStatus(input: {
    client: PostgresClientLike;
    errorMessage?: string;
    status: WorkerWebhookEventStatus;
    tenantExternalKey: string;
    tenantUuid: string;
    webhookEventId: string;
  }): Promise<WorkerWebhookEvent> {
    const updated = await input.client.query(clerkWebhookEventStatusUpdateSql, [
      input.webhookEventId,
      input.status,
      input.errorMessage ?? null,
      input.tenantUuid,
      input.tenantExternalKey
    ]);
    const row = updated.rows[0];

    if (!row) {
      throw dependencies.createAuthorizationError(404, "clerk_webhook_event_not_found");
    }

    return webhookEventFromRow(row as WorkerWebhookEventRow, input.tenantExternalKey, new Date(), "clerk");
  }

  return async function processClerkWebhookInPostgres(input) {
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "clerk_webhook_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "clerk_webhook_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        await dependencies.enforceRateLimit({
          client,
          config: input.rateLimitConfig,
          now: new Date(),
          operation: "clerk-webhook",
          request: input.request,
          tenantExternalKey: input.tenantExternalKey
        });

        const safeHeaders = sanitizeClerkWebhookHeadersForPersistence(input.headers);
        const safeWebhookPayload = await sanitizeClerkWebhookPayloadForPersistence({
          event: input.event,
          rawBody: input.rawBody,
          svixId: input.svixId,
          tenantExternalKey: input.tenantExternalKey
        });
        const webhookRegistration = await insertClerkWebhookEvent({
          client,
          eventType: input.event.type,
          externalEventId: input.svixId,
          headers: safeHeaders,
          payload: safeWebhookPayload,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        if (webhookRegistration.replayed) {
          return {
            mediaAssets: [],
            outboxEvents: [],
            webhookEvent: webhookRegistration.event
          };
        }

        const outboxEvents: OutboxEvent[] = [
          await dependencies.enqueueOutboxEvent({
            aggregateId: webhookRegistration.event.id,
            aggregateType: "clerk_webhook_event",
            client,
            eventType: `clerk.webhook.${input.event.type}`,
            payload: clerkWebhookOutboxPayload({
              dataId: clerkWebhookDataId(input.event),
              eventType: input.event.type,
              svixId: input.svixId,
              tenantExternalKey: input.tenantExternalKey,
              webhookEventId: webhookRegistration.event.id
            }),
            tenantExternalKey: input.tenantExternalKey,
            tenantUuid
          })
        ];
        const webhookEvent = await updateClerkWebhookEventStatus({
          client,
          status: "processed",
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid,
          webhookEventId: webhookRegistration.event.id
        });

        return {
          mediaAssets: [],
          outboxEvents,
          webhookEvent
        };
      }
    });
  };
}
