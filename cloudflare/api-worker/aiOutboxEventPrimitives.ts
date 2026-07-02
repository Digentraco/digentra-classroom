import {
  isRecord,
  isoTimestamp,
  nonEmptyString
} from "./requestPrimitives";

export type WorkerOutboxEventStatus = "pending" | "processing" | "sent" | "failed";

export type WorkerEnterpriseOutboxEvent = {
  aggregateId?: string;
  aggregateType: string;
  attempts: number;
  availableAt: string;
  createdAt: string;
  eventType: string;
  id: string;
  lastAttemptedAt?: string;
  lastError?: string;
  payload: Record<string, unknown>;
  processedAt?: string;
  status: WorkerOutboxEventStatus;
  tenantId: string;
};

export type WorkerAiOutboxEventRow = {
  aggregate_id: unknown;
  aggregate_type: unknown;
  attempts: unknown;
  available_at: unknown;
  created_at: unknown;
  event_type: unknown;
  id: unknown;
  last_attempted_at: unknown;
  last_error: unknown;
  payload: unknown;
  processed_at: unknown;
  status: unknown;
  tenant_external_key: unknown;
};

const workerOutboxEventStatuses = new Set<WorkerOutboxEventStatus>([
  "pending",
  "processing",
  "sent",
  "failed"
]);
const outboxSecretFieldPattern =
  /(^|[_-])(api[_-]?key|authorization|bearer|access[_-]?token|refresh[_-]?token|id[_-]?token|client[_-]?secret|private[_-]?key|secret|password|credential|signature|webhook[_-]?secret)([_-]|$)/i;
const outboxPayloadMaxDepth = 8;
const outboxPayloadMaxEntries = 500;

function aiOutboxEventPayloadError(): Error {
  return new Error("invalid_ai_outbox_event_payload");
}

export function isOutboxSecretFieldName(key: string): boolean {
  return outboxSecretFieldPattern.test(key.replace(/([a-z0-9])([A-Z])/g, "$1_$2"));
}

function timestampMs(value: unknown): number | undefined {
  const parsed = typeof value === "string" || value instanceof Date ? Date.parse(String(value)) : NaN;

  return Number.isFinite(parsed) ? parsed : undefined;
}

function aiOutboxEventStatus(value: unknown): WorkerOutboxEventStatus {
  const candidate = nonEmptyString(value);

  if (!candidate || !workerOutboxEventStatuses.has(candidate as WorkerOutboxEventStatus)) {
    throw aiOutboxEventPayloadError();
  }

  return candidate as WorkerOutboxEventStatus;
}

function requiredOutboxAttempts(value: unknown): number {
  const parsed = typeof value === "number"
    ? value
    : typeof value === "string" && value.trim()
      ? Number(value)
      : Number.NaN;

  if (!Number.isFinite(parsed) || parsed < 0) {
    throw aiOutboxEventPayloadError();
  }

  return Math.round(parsed);
}

function aiOutboxPayloadObject(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) {
    throw aiOutboxEventPayloadError();
  }

  return value;
}

export function assertNoOutboxSecretFields(
  value: unknown,
  errorFactory: () => Error = aiOutboxEventPayloadError,
  state: { entries: number; seen: WeakSet<object> } = {
    entries: 0,
    seen: new WeakSet<object>()
  },
  path: (string | number)[] = []
): void {
  if (path.length > outboxPayloadMaxDepth) {
    throw errorFactory();
  }

  if (value === null || typeof value !== "object") {
    return;
  }

  if (state.seen.has(value)) {
    throw errorFactory();
  }

  state.seen.add(value);

  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) {
      state.entries += 1;

      if (state.entries > outboxPayloadMaxEntries) {
        throw errorFactory();
      }

      assertNoOutboxSecretFields(item, errorFactory, state, [...path, index]);
    }

    return;
  }

  for (const [key, nestedValue] of Object.entries(value)) {
    state.entries += 1;

    if (state.entries > outboxPayloadMaxEntries) {
      throw errorFactory();
    }

    if (isOutboxSecretFieldName(key)) {
      throw errorFactory();
    }

    assertNoOutboxSecretFields(nestedValue, errorFactory, state, [...path, key]);
  }
}

export function aiOutboxEventFromRow(
  row: WorkerAiOutboxEventRow,
  tenantExternalKey: string,
  now: Date = new Date()
): WorkerEnterpriseOutboxEvent {
  const id = nonEmptyString(row.id);
  const tenantId = nonEmptyString(row.tenant_external_key);
  const aggregateType = nonEmptyString(row.aggregate_type);
  const aggregateId = nonEmptyString(row.aggregate_id);
  const eventType = nonEmptyString(row.event_type);
  const payload = aiOutboxPayloadObject(row.payload);
  const availableAt = isoTimestamp(row.available_at);
  const createdAt = isoTimestamp(row.created_at);
  const lastAttemptedAt = isoTimestamp(row.last_attempted_at);
  const lastError = nonEmptyString(row.last_error);
  const processedAt = isoTimestamp(row.processed_at);
  const status = aiOutboxEventStatus(row.status);
  const attempts = requiredOutboxAttempts(row.attempts);
  const createdAtMs = createdAt ? timestampMs(createdAt) : undefined;
  const availableAtMs = availableAt ? timestampMs(availableAt) : undefined;
  const lastAttemptedAtMs = lastAttemptedAt ? timestampMs(lastAttemptedAt) : undefined;
  const processedAtMs = processedAt ? timestampMs(processedAt) : undefined;

  assertNoOutboxSecretFields(payload);

  if (
    !id ||
    tenantId !== tenantExternalKey ||
    !aggregateType ||
    !eventType ||
    !availableAt ||
    !createdAt ||
    createdAtMs === undefined ||
    createdAtMs > now.getTime() + 300_000 ||
    availableAtMs === undefined ||
    (lastAttemptedAtMs !== undefined && lastAttemptedAtMs < createdAtMs) ||
    (processedAtMs !== undefined && processedAtMs < createdAtMs) ||
    (status === "sent" && !processedAt)
  ) {
    throw aiOutboxEventPayloadError();
  }

  return {
    ...(aggregateId ? { aggregateId } : {}),
    aggregateType,
    attempts,
    availableAt,
    createdAt,
    eventType,
    id,
    ...(lastAttemptedAt ? { lastAttemptedAt } : {}),
    ...(lastError ? { lastError } : {}),
    payload,
    ...(processedAt ? { processedAt } : {}),
    status,
    tenantId
  };
}
