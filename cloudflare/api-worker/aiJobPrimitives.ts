import { decimalCents } from "./aiBudgetPrimitives";
import {
  aiModelConfigModality,
  aiModelConfigPolicyObject,
  aiModelConfigProviderKey,
  type WorkerAiJobModality,
  type WorkerAiProviderKey
} from "./aiModelConfigPrimitives";
import {
  assertNoOutboxSecretFields,
  isOutboxSecretFieldName
} from "./aiOutboxEventPrimitives";
import {
  isRecord,
  isoTimestamp,
  nonEmptyString
} from "./requestPrimitives";

export type WorkerAiJobStatus = "queued" | "running" | "succeeded" | "failed" | "cancelled";

export type WorkerAiJob = {
  completedAt?: string;
  costCents?: number;
  createdAt: string;
  errorMessage?: string;
  externalGatewayRequestId?: string;
  externalRequestId?: string;
  id: string;
  input: Record<string, unknown>;
  latencyMs?: number;
  metadata: Record<string, unknown>;
  modality: WorkerAiJobModality;
  modelId: string;
  output?: unknown;
  promptHash?: string;
  providerKey: WorkerAiProviderKey;
  requestedByUserId?: string;
  status: WorkerAiJobStatus;
  tenantId: string;
  updatedAt: string;
};

export type WorkerSubmitAiJobInput = {
  input: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  modality: WorkerAiJobModality;
  modelId: string;
  priority?: "low" | "normal";
  providerKey?: WorkerAiProviderKey;
  startTimeoutSeconds?: number;
  webhookUrl?: string;
};

export type WorkerAiJobRow = {
  completed_at: unknown;
  cost_cents: unknown;
  created_at: unknown;
  error_message: unknown;
  external_gateway_request_id: unknown;
  external_request_id: unknown;
  id: unknown;
  input: unknown;
  latency_ms: unknown;
  metadata: unknown;
  model_id: unknown;
  output: unknown;
  prompt_hash: unknown;
  provider_key: unknown;
  requested_by_external_key: unknown;
  status: unknown;
  tenant_external_key: unknown;
  updated_at: unknown;
};

export const workerAiJobStatuses = new Set<WorkerAiJobStatus>([
  "queued",
  "running",
  "succeeded",
  "failed",
  "cancelled"
]);

export const workerAiJobSubmissionAllowedKeys = new Set([
  "input",
  "metadata",
  "modality",
  "modelId",
  "priority",
  "providerKey",
  "startTimeoutSeconds",
  "webhookUrl"
]);

const aiJobPayloadBinaryFieldPattern =
  /(^|[_-])(b64[_-]?json|b64|base64|base64[_-]?content|image[_-]?base64|audio[_-]?base64|video[_-]?base64|model3d[_-]?base64|binary|bytes|byte[_-]?array|raw[_-]?data)([_-]|$)/i;
const aiJobPayloadInlineDataUrlPattern = /^data:[^;,\s]+;base64,/i;
const aiJobPayloadMaxDepth = 6;
const aiJobPayloadMaxEntries = 200;

export function aiJobPayloadError(): Error {
  return new Error("invalid_ai_job_payload");
}

function timestampMs(value: unknown): number | undefined {
  const parsed = typeof value === "string" || value instanceof Date
    ? Date.parse(String(value))
    : NaN;

  return Number.isFinite(parsed) ? parsed : undefined;
}

function createDefaultSubmissionError(): Error {
  return new Error("invalid_request_body");
}

export function aiJobStatus(value: unknown): WorkerAiJobStatus {
  const candidate = nonEmptyString(value);

  if (!candidate || !workerAiJobStatuses.has(candidate as WorkerAiJobStatus)) {
    throw aiJobPayloadError();
  }

  return candidate as WorkerAiJobStatus;
}

export function aiJobOptionalPositiveNumber(value: unknown): number | undefined {
  const parsed = decimalCents(value);

  if (parsed === undefined) {
    return undefined;
  }

  if (parsed < 0) {
    throw aiJobPayloadError();
  }

  return parsed;
}

export function aiJobOptionalNonNegativeInteger(value: unknown): number | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }

  const parsed = Number(value);

  if (!Number.isFinite(parsed) || parsed < 0) {
    throw aiJobPayloadError();
  }

  return Math.round(parsed);
}

export function normalizedAiJobFieldName(value: string): string {
  return value.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
}

export function assertAiJobSubmissionPayloadValue(
  value: unknown,
  createInvalidRequestError: () => Error = createDefaultSubmissionError,
  state: { entries: number; seen: WeakSet<object> } = {
    entries: 0,
    seen: new WeakSet<object>()
  },
  path: (string | number)[] = []
): void {
  if (path.length > aiJobPayloadMaxDepth) {
    throw createInvalidRequestError();
  }

  if (typeof value === "string") {
    if (aiJobPayloadInlineDataUrlPattern.test(value.trim())) {
      throw createInvalidRequestError();
    }

    return;
  }

  if (value === null || typeof value !== "object") {
    return;
  }

  if (state.seen.has(value)) {
    throw createInvalidRequestError();
  }

  state.seen.add(value);

  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) {
      state.entries += 1;

      if (state.entries > aiJobPayloadMaxEntries) {
        throw createInvalidRequestError();
      }

      assertAiJobSubmissionPayloadValue(
        item,
        createInvalidRequestError,
        state,
        [...path, index]
      );
    }

    return;
  }

  for (const [key, nestedValue] of Object.entries(value)) {
    state.entries += 1;

    if (state.entries > aiJobPayloadMaxEntries) {
      throw createInvalidRequestError();
    }

    const normalized = normalizedAiJobFieldName(key);

    if (
      isOutboxSecretFieldName(normalized) ||
      aiJobPayloadBinaryFieldPattern.test(normalized)
    ) {
      throw createInvalidRequestError();
    }

    assertAiJobSubmissionPayloadValue(
      nestedValue,
      createInvalidRequestError,
      state,
      [...path, key]
    );
  }
}

export function aiJobSubmissionPayloadObject(
  value: unknown,
  createInvalidRequestError: () => Error = createDefaultSubmissionError
): Record<string, unknown> {
  if (!isRecord(value)) {
    throw createInvalidRequestError();
  }

  assertAiJobSubmissionPayloadValue(value, createInvalidRequestError);

  return value;
}

export function aiJobSubmissionProviderKey(
  value: unknown,
  createInvalidRequestError: () => Error = createDefaultSubmissionError
): WorkerAiProviderKey | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  try {
    return aiModelConfigProviderKey(value);
  } catch {
    throw createInvalidRequestError();
  }
}

export function aiJobSubmissionModality(
  value: unknown,
  createInvalidRequestError: () => Error = createDefaultSubmissionError
): WorkerAiJobModality {
  try {
    return aiModelConfigModality(value);
  } catch {
    throw createInvalidRequestError();
  }
}

export function workerDefaultProviderForModality(
  modality: WorkerAiJobModality
): WorkerAiProviderKey {
  if (modality === "image" || modality === "embedding") {
    return "openai";
  }

  if (modality === "video" || modality === "audio" || modality === "model3d") {
    return "fal";
  }

  return "google";
}

export function optionalAiJobPriority(
  value: unknown,
  createInvalidRequestError: () => Error = createDefaultSubmissionError
): "low" | "normal" | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (value === "low" || value === "normal") {
    return value;
  }

  throw createInvalidRequestError();
}

export function optionalAiJobStartTimeoutSeconds(
  value: unknown,
  createInvalidRequestError: () => Error = createDefaultSubmissionError
): number | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > 600
  ) {
    throw createInvalidRequestError();
  }

  return value;
}

export function optionalHttpsWebhookUrl(
  value: unknown,
  createInvalidRequestError: () => Error = createDefaultSubmissionError
): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  const candidate = nonEmptyString(value);

  if (!candidate || candidate.length > 2000) {
    throw createInvalidRequestError();
  }

  try {
    const parsed = new URL(candidate);

    if (parsed.protocol !== "https:") {
      throw createInvalidRequestError();
    }

    return parsed.toString();
  } catch (error) {
    throw error instanceof Error && error.message === "invalid_request_body"
      ? error
      : createInvalidRequestError();
  }
}

export async function submitAiJobInputFromRequest(
  request: Request,
  createInvalidRequestError: () => Error = createDefaultSubmissionError
): Promise<WorkerSubmitAiJobInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 32_768) {
    throw createInvalidRequestError();
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (!contentType.includes("application/json")) {
    throw createInvalidRequestError();
  }

  const rawBody = await request.text();

  if (!rawBody.trim() || rawBody.length > 32_768) {
    throw createInvalidRequestError();
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(rawBody) as unknown;
  } catch {
    throw createInvalidRequestError();
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) => !workerAiJobSubmissionAllowedKeys.has(key))
  ) {
    throw createInvalidRequestError();
  }

  const modality = aiJobSubmissionModality(parsed.modality, createInvalidRequestError);
  const providerKey = aiJobSubmissionProviderKey(parsed.providerKey, createInvalidRequestError);
  const modelId = nonEmptyString(parsed.modelId);
  const priority = optionalAiJobPriority(parsed.priority, createInvalidRequestError);
  const startTimeoutSeconds = optionalAiJobStartTimeoutSeconds(
    parsed.startTimeoutSeconds,
    createInvalidRequestError
  );
  const webhookUrl = optionalHttpsWebhookUrl(parsed.webhookUrl, createInvalidRequestError);

  if (!modelId || modelId.length > 240) {
    throw createInvalidRequestError();
  }

  return {
    input: aiJobSubmissionPayloadObject(parsed.input, createInvalidRequestError),
    ...(parsed.metadata !== undefined
      ? { metadata: aiJobSubmissionPayloadObject(parsed.metadata, createInvalidRequestError) }
      : {}),
    modality,
    modelId,
    ...(priority ? { priority } : {}),
    ...(providerKey ? { providerKey } : {}),
    ...(startTimeoutSeconds ? { startTimeoutSeconds } : {}),
    ...(webhookUrl ? { webhookUrl } : {})
  };
}

export function aiJobFromRow(
  row: WorkerAiJobRow,
  tenantExternalKey: string,
  now: Date = new Date()
): WorkerAiJob {
  const id = nonEmptyString(row.id);
  const tenantId = nonEmptyString(row.tenant_external_key);
  const providerKey = aiModelConfigProviderKey(row.provider_key);
  const modelId = nonEmptyString(row.model_id);
  const metadata = aiModelConfigPolicyObject(row.metadata);
  const modality = aiModelConfigModality(metadata.modality ?? "multimodal");
  const input = aiModelConfigPolicyObject(row.input);
  const createdAt = isoTimestamp(row.created_at);
  const updatedAt = isoTimestamp(row.updated_at);
  const completedAt = isoTimestamp(row.completed_at);
  const createdAtMs = createdAt ? timestampMs(createdAt) : undefined;
  const updatedAtMs = updatedAt ? timestampMs(updatedAt) : undefined;
  const completedAtMs = completedAt ? timestampMs(completedAt) : undefined;
  const costCents = aiJobOptionalPositiveNumber(row.cost_cents);
  const errorMessage = nonEmptyString(row.error_message);
  const externalGatewayRequestId = nonEmptyString(row.external_gateway_request_id);
  const externalRequestId = nonEmptyString(row.external_request_id);
  const latencyMs = aiJobOptionalNonNegativeInteger(row.latency_ms);
  const promptHash = nonEmptyString(row.prompt_hash);
  const requestedByUserId = nonEmptyString(row.requested_by_external_key);
  const status = aiJobStatus(row.status);

  assertNoOutboxSecretFields(input, aiJobPayloadError);
  assertNoOutboxSecretFields(metadata, aiJobPayloadError);

  if (row.output !== null && row.output !== undefined) {
    assertNoOutboxSecretFields(row.output, aiJobPayloadError);
  }

  if (
    !id ||
    tenantId !== tenantExternalKey ||
    !modelId ||
    !createdAt ||
    !updatedAt ||
    createdAtMs === undefined ||
    updatedAtMs === undefined ||
    createdAtMs > now.getTime() + 300_000 ||
    updatedAtMs < createdAtMs ||
    (completedAtMs !== undefined && completedAtMs < createdAtMs) ||
    (["succeeded", "failed", "cancelled"].includes(status) && !completedAt)
  ) {
    throw aiJobPayloadError();
  }

  return {
    ...(completedAt ? { completedAt } : {}),
    ...(costCents !== undefined ? { costCents } : {}),
    createdAt,
    ...(errorMessage ? { errorMessage } : {}),
    ...(externalGatewayRequestId ? { externalGatewayRequestId } : {}),
    ...(externalRequestId ? { externalRequestId } : {}),
    id,
    input,
    ...(latencyMs !== undefined ? { latencyMs } : {}),
    metadata,
    modality,
    modelId,
    ...(row.output !== null && row.output !== undefined ? { output: row.output } : {}),
    ...(promptHash ? { promptHash } : {}),
    providerKey,
    ...(requestedByUserId ? { requestedByUserId } : {}),
    status,
    tenantId,
    updatedAt
  };
}
