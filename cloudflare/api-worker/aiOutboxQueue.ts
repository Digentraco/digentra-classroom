export type QueueBindingLike<T> = {
  send(message: T, options?: { delaySeconds?: number }): Promise<unknown>;
  sendBatch(
    messages: Iterable<{ body: T; delaySeconds?: number }>,
    options?: { delaySeconds?: number }
  ): Promise<unknown>;
};

export type AiOutboxDispatchQueueMessage = {
  attempt?: number;
  claimedAt?: string;
  eventId: string;
  eventType: string;
  tenantId: string;
};

export type AiOutboxDispatchQueueEvent = {
  attempts: number;
  eventType: string;
  id: string;
  lastAttemptedAt?: string;
  tenantId: string;
};

export type QueueMessageLike<T> = {
  attempts?: number;
  body: T;
  ack(): void;
  retry(options?: { delaySeconds?: number }): void;
};

export type QueueBatchLike<T> = {
  messages: Iterable<QueueMessageLike<T>>;
  queue: string;
};

export const aiOutboxDispatchQueueName = "digentra-classroom-ai-outbox-dispatch";
export const aiOutboxDispatchDeadLetterQueueName =
  "digentra-classroom-ai-outbox-dispatch-dlq";
export const aiOutboxDispatchQueueProviderNotConfigured =
  "worker_ai_provider_dispatch_executor_not_configured";

const tenantExternalKeyPattern = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,159}$/;
const workerPathParamPattern = /^[A-Za-z0-9_.:-]{1,160}$/;
const aiOutboxDispatchQueueEventTypePattern = /^ai\.[A-Za-z0-9_.:-]{1,120}$/;
const outboxSecretFieldPattern =
  /(^|[_-])(api[_-]?key|authorization|bearer|access[_-]?token|refresh[_-]?token|id[_-]?token|client[_-]?secret|private[_-]?key|secret|password|credential|signature|webhook[_-]?secret)([_-]|$)/i;
const outboxPayloadMaxDepth = 8;
const outboxPayloadMaxEntries = 500;

export class AiOutboxDispatchQueueValidationError extends Error {
  readonly code = "invalid_ai_outbox_dispatch_queue_message";

  constructor() {
    super("invalid_ai_outbox_dispatch_queue_message");
    this.name = "AiOutboxDispatchQueueValidationError";
  }
}

function queueValidationError(): AiOutboxDispatchQueueValidationError {
  return new AiOutboxDispatchQueueValidationError();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function isoTimestamp(value: unknown): string | undefined {
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    return value.toISOString();
  }

  if (typeof value !== "string" || !value.trim()) {
    return undefined;
  }

  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : undefined;
}

function timestampMs(value: unknown): number | undefined {
  const parsed = typeof value === "string" || value instanceof Date ? Date.parse(String(value)) : NaN;
  return Number.isFinite(parsed) ? parsed : undefined;
}

function assertNoQueueSecretFields(
  value: unknown,
  state: { entries: number; seen: WeakSet<object> } = {
    entries: 0,
    seen: new WeakSet<object>()
  },
  path: (string | number)[] = []
): void {
  if (path.length > outboxPayloadMaxDepth) {
    throw queueValidationError();
  }

  if (value === null || typeof value !== "object") {
    return;
  }

  if (state.seen.has(value)) {
    throw queueValidationError();
  }

  state.seen.add(value);

  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) {
      state.entries += 1;

      if (state.entries > outboxPayloadMaxEntries) {
        throw queueValidationError();
      }

      assertNoQueueSecretFields(item, state, [...path, index]);
    }

    return;
  }

  for (const [key, nestedValue] of Object.entries(value)) {
    state.entries += 1;

    if (state.entries > outboxPayloadMaxEntries) {
      throw queueValidationError();
    }

    if (outboxSecretFieldPattern.test(key.replace(/([a-z0-9])([A-Z])/g, "$1_$2"))) {
      throw queueValidationError();
    }

    assertNoQueueSecretFields(nestedValue, state, [...path, key]);
  }
}

export function aiOutboxDispatchQueueMessageFromBody(
  body: unknown
): AiOutboxDispatchQueueMessage {
  if (!isRecord(body)) {
    throw queueValidationError();
  }

  assertNoQueueSecretFields(body);

  const keys = Object.keys(body);

  if (
    keys.some((key) =>
      key !== "attempt" &&
      key !== "claimedAt" &&
      key !== "eventId" &&
      key !== "eventType" &&
      key !== "tenantId"
    )
  ) {
    throw queueValidationError();
  }

  const tenantId = nonEmptyString(body.tenantId);
  const eventId = nonEmptyString(body.eventId);
  const eventType = nonEmptyString(body.eventType);

  if (
    !tenantId ||
    !tenantExternalKeyPattern.test(tenantId) ||
    !eventId ||
    !workerPathParamPattern.test(eventId) ||
    !eventType ||
    !aiOutboxDispatchQueueEventTypePattern.test(eventType)
  ) {
    throw queueValidationError();
  }

  if (body.claimedAt !== undefined) {
    const claimedAt = isoTimestamp(body.claimedAt);
    const claimedAtMs = timestampMs(claimedAt);

    if (
      !claimedAt ||
      claimedAtMs === undefined ||
      claimedAtMs > Date.now() + 300_000
    ) {
      throw queueValidationError();
    }
  }

  if (body.attempt !== undefined) {
    const attempt = typeof body.attempt === "number" && Number.isInteger(body.attempt)
      ? body.attempt
      : Number.NaN;

    if (!Number.isInteger(attempt) || attempt < 0 || attempt > 100) {
      throw queueValidationError();
    }
  }

  return {
    ...(typeof body.attempt === "number" ? { attempt: body.attempt } : {}),
    ...(typeof body.claimedAt === "string" ? { claimedAt: body.claimedAt } : {}),
    eventId,
    eventType,
    tenantId
  };
}

export function aiOutboxDispatchQueueMessageFromEvent(
  event: AiOutboxDispatchQueueEvent
): AiOutboxDispatchQueueMessage {
  return aiOutboxDispatchQueueMessageFromBody({
    attempt: event.attempts,
    ...(event.lastAttemptedAt ? { claimedAt: event.lastAttemptedAt } : {}),
    eventId: event.id,
    eventType: event.eventType,
    tenantId: event.tenantId
  });
}

export async function enqueueAiOutboxDispatchQueueMessages(input: {
  outboxEvents: AiOutboxDispatchQueueEvent[];
  queue: QueueBindingLike<AiOutboxDispatchQueueMessage>;
}): Promise<number> {
  if (!input.outboxEvents.length) {
    return 0;
  }

  const messages = input.outboxEvents.map((event) => ({
    body: aiOutboxDispatchQueueMessageFromEvent(event)
  }));

  await input.queue.sendBatch(messages);
  return messages.length;
}
