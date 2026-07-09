import {
  aiOutboxEventFromRow,
  assertNoOutboxSecretFields,
  type WorkerAiOutboxEventRow,
  type WorkerEnterpriseOutboxEvent
} from "./aiOutboxEventPrimitives";
import type { PostgresClientLike } from "./postgresTransaction";

export const outboxEventInsertSql = `
INSERT INTO enterprise_outbox_events (
  tenant_id, aggregate_type, aggregate_id, event_type, payload, status
)
VALUES ($1, $2, $3, $4, $5::jsonb, 'pending')
RETURNING id::text AS id, $6::text AS tenant_external_key,
  aggregate_type, aggregate_id, event_type, payload, status, attempts,
  available_at, created_at, last_attempted_at, last_error, processed_at
`;

export type OutboxEnqueueDependencies = {
  createAuthorizationError(status: 409, code: string): Error;
};

export type OutboxEnqueueInput = {
  aggregateId?: string;
  aggregateType: string;
  client: PostgresClientLike;
  eventType: string;
  payload: Record<string, unknown>;
  tenantExternalKey: string;
  tenantUuid: string;
};

export function createOutboxEnqueue(dependencies: OutboxEnqueueDependencies) {
  async function enqueueFalAiOutboxEvent(
    input: OutboxEnqueueInput
  ): Promise<WorkerEnterpriseOutboxEvent> {
    assertNoOutboxSecretFields(input.payload);
    const result = await input.client.query(outboxEventInsertSql, [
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

    return aiOutboxEventFromRow(
      row as WorkerAiOutboxEventRow,
      input.tenantExternalKey
    );
  }

  return { enqueueFalAiOutboxEvent };
}
