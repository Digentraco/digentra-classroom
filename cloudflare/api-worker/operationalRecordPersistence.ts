import type { QueryResultRow } from "pg";
import { assertNoOutboxSecretFields } from "./aiOutboxEventPrimitives";
import { operationalRecordPayloadDigest } from "./cryptoPrimitives";
import type { PostgresClientLike } from "./postgresTransaction";
import { workerLegacyIdToUuid } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type OperationalRecordDigestRow = QueryResultRow & {
  external_key: string;
  payload: unknown;
  payload_integrity_version: string | null;
  payload_sha256: string | null;
  record_type: string | null;
};

export type WorkerOperationalRecordWrite = {
  completedAt?: string | null;
  dueAt?: string | null;
  externalKey: string;
  occurredAt?: string | null;
  orderIndex: number;
  payload: Record<string, unknown>;
  recordType: string;
  relatedEntityId?: string | null;
  relatedEntityType?: string | null;
  severity?: string | null;
  startedAt?: string | null;
  status?: string | null;
  title?: string | null;
};

export const operationalRecordPayloadIntegrityVersion = "canonical-json-sha256-v1";

export const workerOperationalRecordUpsertSql = `
INSERT INTO enterprise_operational_records (
  id, tenant_id, external_key, record_type, status, title, severity,
  organization_unit_id, related_entity_type, related_entity_id, order_index,
  due_at, started_at, completed_at, occurred_at, payload, payload_sha256,
  payload_integrity_version, created_at, updated_at, deleted_at
)
VALUES (
  $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
  $11, $12::timestamptz, $13::timestamptz, $14::timestamptz,
  $15::timestamptz, $16::jsonb, $17, $18, now(), now(), NULL
)
ON CONFLICT (id) DO UPDATE SET
  external_key = EXCLUDED.external_key,
  record_type = EXCLUDED.record_type,
  status = EXCLUDED.status,
  title = EXCLUDED.title,
  severity = EXCLUDED.severity,
  organization_unit_id = EXCLUDED.organization_unit_id,
  related_entity_type = EXCLUDED.related_entity_type,
  related_entity_id = EXCLUDED.related_entity_id,
  order_index = EXCLUDED.order_index,
  due_at = EXCLUDED.due_at,
  started_at = EXCLUDED.started_at,
  completed_at = EXCLUDED.completed_at,
  occurred_at = EXCLUDED.occurred_at,
  payload = EXCLUDED.payload,
  payload_sha256 = EXCLUDED.payload_sha256,
  payload_integrity_version = EXCLUDED.payload_integrity_version,
  updated_at = now(),
  deleted_at = NULL
`;

function operationalRecordPayloadError(): WorkerAuthorizationError {
  return new WorkerAuthorizationError(400, "invalid_operational_record_payload");
}

async function workerOperationalRecordDatabaseId(
  recordType: string,
  externalKey: string
): Promise<string> {
  return workerLegacyIdToUuid("enterprise_operational_record", `${recordType}:${externalKey}`);
}

function assertNoOperationalRecordSecretFields(record: WorkerOperationalRecordWrite): void {
  if (record.recordType === "idp_directory_sync_job") {
    const { webhookSecretConfigured, ...payloadWithoutAllowedSecretFlag } = record.payload;

    if (
      webhookSecretConfigured !== undefined &&
      typeof webhookSecretConfigured !== "boolean"
    ) {
      throw operationalRecordPayloadError();
    }

    assertNoOutboxSecretFields(payloadWithoutAllowedSecretFlag, operationalRecordPayloadError);
    return;
  }

  assertNoOutboxSecretFields(record.payload, operationalRecordPayloadError);
}

export async function assertOperationalRecordPayloadDigest(
  row: OperationalRecordDigestRow
): Promise<void> {
  if (row.payload_integrity_version !== operationalRecordPayloadIntegrityVersion) {
    throw new Error("unsupported_operational_record_payload_integrity_version");
  }

  if (!row.payload_sha256) {
    throw new Error("missing_operational_record_payload_digest");
  }

  const actualDigest = await operationalRecordPayloadDigest(row.payload);

  if (row.payload_sha256 !== actualDigest) {
    throw new Error("operational_record_payload_digest_mismatch");
  }
}

export async function upsertWorkerOperationalRecord(input: {
  client: PostgresClientLike;
  organizationUnitUuid?: string | null;
  record: WorkerOperationalRecordWrite;
  tenantUuid: string;
}): Promise<void> {
  assertNoOperationalRecordSecretFields(input.record);

  await input.client.query(workerOperationalRecordUpsertSql, [
    await workerOperationalRecordDatabaseId(input.record.recordType, input.record.externalKey),
    input.tenantUuid,
    input.record.externalKey,
    input.record.recordType,
    input.record.status ?? null,
    input.record.title ?? input.record.externalKey,
    input.record.severity ?? null,
    input.organizationUnitUuid ?? null,
    input.record.relatedEntityType ?? null,
    input.record.relatedEntityId ?? null,
    input.record.orderIndex,
    input.record.dueAt ?? null,
    input.record.startedAt ?? null,
    input.record.completedAt ?? null,
    input.record.occurredAt ?? null,
    input.record.payload,
    await operationalRecordPayloadDigest(input.record.payload),
    operationalRecordPayloadIntegrityVersion
  ]);
}
