import { assertNoOutboxSecretFields } from "./aiOutboxEventPrimitives";
import {
  isRecord,
  isoTimestamp,
  nonEmptyString
} from "./requestPrimitives";

export type WorkerWebhookProviderKey = "clerk" | "fal";
export type WorkerWebhookEventStatus = "received" | "processed" | "failed" | "ignored";

export type WorkerWebhookEvent = {
  errorMessage?: string;
  eventType: string;
  externalEventId?: string;
  headers: Record<string, unknown>;
  id: string;
  payload: Record<string, unknown>;
  processedAt?: string;
  providerKey: WorkerWebhookProviderKey;
  receivedAt: string;
  status: WorkerWebhookEventStatus;
  tenantId?: string;
};

export type WorkerWebhookEventRow = {
  error_message: unknown;
  event_type: unknown;
  external_event_id: unknown;
  headers: unknown;
  id: unknown;
  payload: unknown;
  processed_at: unknown;
  provider_key: unknown;
  received_at: unknown;
  status: unknown;
  tenant_external_key: unknown;
};

function webhookEventPayloadError(): Error {
  return new Error("invalid_ai_webhook_event_payload");
}

function timestampMs(value: unknown): number | undefined {
  const parsed = typeof value === "string" || value instanceof Date
    ? Date.parse(String(value))
    : NaN;

  return Number.isFinite(parsed) ? parsed : undefined;
}

export function webhookEventStatus(value: unknown): WorkerWebhookEventStatus {
  const candidate = nonEmptyString(value);

  if (
    candidate === "received" ||
    candidate === "processed" ||
    candidate === "failed" ||
    candidate === "ignored"
  ) {
    return candidate;
  }

  throw webhookEventPayloadError();
}

export function webhookJsonObject(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) {
    throw webhookEventPayloadError();
  }

  assertNoOutboxSecretFields(value, webhookEventPayloadError);
  return value;
}

function webhookEventProviderKey(value: unknown): WorkerWebhookProviderKey {
  const candidate = nonEmptyString(value);

  if (candidate === "fal" || candidate === "clerk") {
    return candidate;
  }

  throw webhookEventPayloadError();
}

export function webhookEventFromRow(
  row: WorkerWebhookEventRow,
  tenantExternalKey: string,
  now: Date = new Date(),
  allowedProviderKey: WorkerWebhookProviderKey = "fal"
): WorkerWebhookEvent {
  const id = nonEmptyString(row.id);
  const tenantId = nonEmptyString(row.tenant_external_key);
  const providerKey = webhookEventProviderKey(row.provider_key);
  const eventType = nonEmptyString(row.event_type);
  const externalEventId = nonEmptyString(row.external_event_id);
  const status = webhookEventStatus(row.status);
  const receivedAt = isoTimestamp(row.received_at);
  const processedAt = isoTimestamp(row.processed_at);
  const receivedAtMs = receivedAt ? timestampMs(receivedAt) : undefined;
  const processedAtMs = processedAt ? timestampMs(processedAt) : undefined;
  const headers = webhookJsonObject(row.headers);
  const payload = webhookJsonObject(row.payload);
  const errorMessage = nonEmptyString(row.error_message);

  if (
    !id ||
    tenantId !== tenantExternalKey ||
    providerKey !== allowedProviderKey ||
    !eventType ||
    !receivedAt ||
    receivedAtMs === undefined ||
    receivedAtMs > now.getTime() + 300_000 ||
    (processedAtMs !== undefined && processedAtMs < receivedAtMs) ||
    (status === "received" && processedAt !== undefined) ||
    (status !== "received" && processedAt === undefined) ||
    (status === "failed" && !errorMessage)
  ) {
    throw webhookEventPayloadError();
  }

  return {
    ...(errorMessage ? { errorMessage } : {}),
    eventType,
    ...(externalEventId ? { externalEventId } : {}),
    headers,
    id,
    payload,
    ...(processedAt ? { processedAt } : {}),
    providerKey,
    receivedAt,
    status,
    ...(tenantId ? { tenantId } : {})
  };
}
