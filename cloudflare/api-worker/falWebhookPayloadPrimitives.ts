import { sha256Hex } from "./cryptoPrimitives";
import {
  isRecord,
  nonEmptyString
} from "./requestPrimitives";

export type WorkerFalWebhookAiJobStatus = "queued" | "running" | "succeeded" | "failed" | "cancelled";

type FalWebhookPayloadErrorFactory = () => Error;
type FalWebhookRequestIdErrorFactory = () => Error;

export const workerFalWebhookPayloadMaxBytes = 1_048_576;
export const workerFalWebhookPayloadMaxDepth = 8;
export const workerFalWebhookPayloadMaxEntries = 1_000;
export const workerSignedWebhookTimestampPattern =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/;
export const workerSignedWebhookSignaturePattern = /^(?:sha256=)?[A-Fa-f0-9]{64}$/;

function defaultFalWebhookPayloadError(): Error {
  return new Error("invalid_ai_webhook_payload");
}

function defaultFalWebhookRequestIdError(): Error {
  return new Error("fal_webhook_request_id_required");
}

export function optionalWorkerNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function assertWorkerFalWebhookPayloadValue(
  value: unknown,
  errorFactory: FalWebhookPayloadErrorFactory,
  state: { entries: number; seen: WeakSet<object> },
  depth = 0
): void {
  if (depth > workerFalWebhookPayloadMaxDepth) {
    throw errorFactory();
  }

  if (value === null || value === undefined) {
    return;
  }

  if (typeof value === "string") {
    if (value.length > 64_000) {
      throw errorFactory();
    }

    return;
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw errorFactory();
    }

    return;
  }

  if (typeof value === "boolean") {
    return;
  }

  if (typeof value !== "object") {
    throw errorFactory();
  }

  if (state.seen.has(value)) {
    throw errorFactory();
  }

  state.seen.add(value);

  if (Array.isArray(value)) {
    for (const item of value) {
      state.entries += 1;

      if (state.entries > workerFalWebhookPayloadMaxEntries) {
        throw errorFactory();
      }

      assertWorkerFalWebhookPayloadValue(item, errorFactory, state, depth + 1);
    }

    return;
  }

  for (const [key, nestedValue] of Object.entries(value)) {
    if (!key.trim() || key.length > 120) {
      throw errorFactory();
    }

    state.entries += 1;

    if (state.entries > workerFalWebhookPayloadMaxEntries) {
      throw errorFactory();
    }

    assertWorkerFalWebhookPayloadValue(nestedValue, errorFactory, state, depth + 1);
  }
}

export async function falWebhookPayloadFromRequest(
  request: Request,
  errorFactory: FalWebhookPayloadErrorFactory = defaultFalWebhookPayloadError
): Promise<Record<string, unknown>> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > workerFalWebhookPayloadMaxBytes) {
    throw errorFactory();
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (!contentType.includes("application/json")) {
    throw errorFactory();
  }

  const rawBody = await request.text();

  if (!rawBody.trim() || rawBody.length > workerFalWebhookPayloadMaxBytes) {
    throw errorFactory();
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(rawBody) as unknown;
  } catch {
    throw errorFactory();
  }

  if (!isRecord(parsed)) {
    throw errorFactory();
  }

  assertWorkerFalWebhookPayloadValue(
    parsed,
    errorFactory,
    {
      entries: 0,
      seen: new WeakSet<object>()
    }
  );

  return parsed;
}

export function safeFalResultUrl(value: unknown): string | undefined {
  const raw = nonEmptyString(value);

  if (!raw) {
    return undefined;
  }

  try {
    const url = new URL(raw);

    if (url.protocol !== "https:" && url.protocol !== "http:") {
      return undefined;
    }

    url.username = "";
    url.password = "";
    url.search = "";
    url.hash = "";

    return url.toString();
  } catch {
    return undefined;
  }
}

export function sanitizeFalMediaAssetForPersistence(value: unknown): Record<string, unknown> | undefined {
  const asset = typeof value === "string" ? { url: value } : isRecord(value) ? value : {};
  const output: Record<string, unknown> = {};
  const url = safeFalResultUrl(asset.url ?? asset.sourceUrl ?? asset.file_url ?? asset.fileUrl);
  const storageKey = nonEmptyString(asset.storageKey) ?? nonEmptyString(asset.storage_key);
  const storageProvider = nonEmptyString(asset.storageProvider) ?? nonEmptyString(asset.storage_provider);
  const contentType = nonEmptyString(asset.contentType) ?? nonEmptyString(asset.content_type);
  const fileName = nonEmptyString(asset.fileName) ?? nonEmptyString(asset.file_name);
  const width = optionalWorkerNumber(asset.width);
  const height = optionalWorkerNumber(asset.height);
  const durationSeconds =
    optionalWorkerNumber(asset.durationSeconds) ?? optionalWorkerNumber(asset.duration_seconds);
  const byteSize =
    optionalWorkerNumber(asset.byteSize) ??
    optionalWorkerNumber(asset.byte_size) ??
    optionalWorkerNumber(asset.file_size);
  const checksum = nonEmptyString(asset.checksum) ?? nonEmptyString(asset.sha256);

  if (url) {
    output.url = url;
  }

  if (storageKey) {
    output.storageKey = storageKey;
  }

  if (storageProvider) {
    output.storageProvider = storageProvider;
  }

  if (contentType) {
    output.contentType = contentType;
  }

  if (fileName) {
    output.fileName = fileName;
  }

  if (width !== undefined) {
    output.width = width;
  }

  if (height !== undefined) {
    output.height = height;
  }

  if (durationSeconds !== undefined) {
    output.durationSeconds = durationSeconds;
  }

  if (byteSize !== undefined) {
    output.byteSize = byteSize;
  }

  if (checksum) {
    output.checksum = checksum;
  }

  return Object.keys(output).length ? output : undefined;
}

export function sanitizeFalMediaAssetListForPersistence(value: unknown): Record<string, unknown>[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }

  const assets = value
    .map((item) => sanitizeFalMediaAssetForPersistence(item))
    .filter((item): item is Record<string, unknown> => Boolean(item));

  return assets.length ? assets : undefined;
}

export function sanitizeFalResultDataForPersistence(value: unknown): Record<string, unknown> {
  const data = isRecord(value) ? value : {};
  const output: Record<string, unknown> = {};
  const images = sanitizeFalMediaAssetListForPersistence(data.images);
  const mediaAssets = sanitizeFalMediaAssetListForPersistence(data.mediaAssets ?? data.media_assets);
  const seed = optionalWorkerNumber(data.seed);

  if (images) {
    output.images = images;
  }

  for (const key of ["image", "video", "audio", "model3d"] as const) {
    const asset = sanitizeFalMediaAssetForPersistence(data[key]);

    if (asset) {
      output[key] = asset;
    }
  }

  if (mediaAssets) {
    output.mediaAssets = mediaAssets;
  }

  if (seed !== undefined) {
    output.seed = seed;
  }

  return output;
}

export function sanitizeFalWebhookPayloadForPersistence(payload: Record<string, unknown>): Record<string, unknown> {
  const error = isRecord(payload.error) ? payload.error : {};
  const output: Record<string, unknown> = {};
  const requestId =
    nonEmptyString(payload.requestId) ?? nonEmptyString(payload.request_id) ?? nonEmptyString(payload.id);
  const eventId = nonEmptyString(payload.eventId) ?? nonEmptyString(payload.event_id);
  const eventType =
    nonEmptyString(payload.eventType) ?? nonEmptyString(payload.event_type) ?? nonEmptyString(payload.type);
  const status = nonEmptyString(payload.status);
  const costCents = optionalWorkerNumber(payload.costCents) ?? optionalWorkerNumber(payload.cost_cents);
  const latencyMs = optionalWorkerNumber(payload.latencyMs) ?? optionalWorkerNumber(payload.latency_ms);
  const errorCode =
    nonEmptyString(payload.errorCode) ?? nonEmptyString(payload.error_code) ?? nonEmptyString(error.code);
  const data = sanitizeFalResultDataForPersistence(payload.data ?? payload.output ?? payload.result);
  const mediaAssets = sanitizeFalMediaAssetListForPersistence(payload.mediaAssets ?? payload.media_assets);

  if (requestId) {
    output.requestId = requestId;
  }

  if (eventId) {
    output.eventId = eventId;
  }

  if (eventType) {
    output.eventType = eventType;
  }

  if (status) {
    output.status = status;
  }

  if (costCents !== undefined) {
    output.costCents = costCents;
  }

  if (latencyMs !== undefined) {
    output.latencyMs = latencyMs;
  }

  if (Object.keys(data).length) {
    output.data = data;
  }

  if (mediaAssets) {
    output.mediaAssets = mediaAssets;
  }

  if (errorCode) {
    output.errorCode = errorCode;
  }

  output.redacted = true;

  return output;
}

export function sanitizeFalWebhookHeadersForPersistence(headers: Record<string, unknown>): Record<string, unknown> {
  const output: Record<string, unknown> = {};
  const allowedHeaders = new Set([
    "content-type",
    "user-agent",
    "x-digentra-ai-timestamp",
    "x-fal-event-id",
    "x-fal-request-id",
    "x-request-id"
  ]);

  for (const [key, value] of Object.entries(headers)) {
    const normalizedKey = key.toLowerCase();

    if (!allowedHeaders.has(normalizedKey)) {
      continue;
    }

    const stringValue = nonEmptyString(value);

    if (stringValue) {
      output[normalizedKey] = stringValue.slice(0, 512);
    }
  }

  output.redacted = true;

  return output;
}

export function falWebhookExternalRequestId(
  payload: Record<string, unknown>,
  errorFactory: FalWebhookRequestIdErrorFactory = defaultFalWebhookRequestIdError
): string {
  const requestId =
    nonEmptyString(payload.request_id) ??
    nonEmptyString(payload.requestId) ??
    nonEmptyString(payload.external_request_id) ??
    nonEmptyString(payload.externalRequestId);

  if (!requestId) {
    throw errorFactory();
  }

  return requestId;
}

export function falWebhookStatus(payload: Record<string, unknown>): WorkerFalWebhookAiJobStatus {
  const status = (nonEmptyString(payload.status) ?? "succeeded").toLowerCase();

  if (status === "completed" || status === "success" || status === "succeeded") {
    return "succeeded";
  }

  if (status === "failed" || status === "error") {
    return "failed";
  }

  if (status === "cancelled" || status === "canceled") {
    return "cancelled";
  }

  if (status === "running" || status === "in_progress") {
    return "running";
  }

  return "queued";
}

export function falWebhookData(payload: Record<string, unknown>): Record<string, unknown> {
  return sanitizeFalResultDataForPersistence(payload.data ?? payload.output ?? payload.result);
}

export function sanitizeAiProviderCostCentsForWebhook(value: unknown): number | undefined {
  return typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 99_999_999.9999 &&
    Number(value.toFixed(4)) === value
    ? value
    : undefined;
}

export function sanitizeAiProviderLatencyMsForWebhook(value: unknown): number | undefined {
  return typeof value === "number" &&
    Number.isFinite(value) &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= 2_147_483_647
    ? value
    : undefined;
}

export function redactWorkerAiProviderErrorMessage(message: string): string {
  const redacted = message
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, "Bearer [redacted]")
    .replace(/\bBasic\s+[A-Za-z0-9._~+/-]+=*/gi, "Basic [redacted]")
    .replace(/\bsk-(?:proj-)?[A-Za-z0-9_-]{8,}\b/g, "[redacted]")
    .replace(/\bvault:\/\/[^\s,;]+/gi, "vault://[redacted]")
    .replace(/\b([a-z][a-z0-9+.-]*):\/\/([^/\s:@]+):([^/\s@]+)@/gi, "$1://[redacted]@")
    .replace(
      /\b(api[_-]?key|authorization|client[_-]?secret|password|secret|signature|token)=['"]?[^'"\s,;]+/gi,
      "$1=[redacted]"
    )
    .trim();

  return redacted.slice(0, 2_000) || "AI provider request failed.";
}

export function falWebhookMediaAssetInputRows(input: {
  data: Record<string, unknown>;
  payload: Record<string, unknown>;
}): Record<string, unknown>[] {
  const explicitAssets =
    input.payload.mediaAssets ??
    input.payload.media_assets ??
    input.data.mediaAssets ??
    input.data.media_assets;
  const sanitizedExplicitAssets = sanitizeFalMediaAssetListForPersistence(explicitAssets);

  if (sanitizedExplicitAssets) {
    return sanitizedExplicitAssets;
  }

  const assets: Record<string, unknown>[] = [];
  const images = sanitizeFalMediaAssetListForPersistence(input.data.images);

  if (images) {
    for (const image of images) {
      assets.push({
        contentType: "image/png",
        ...image
      });
    }
  }

  for (const key of ["image", "video", "audio", "model3d"] as const) {
    const asset = sanitizeFalMediaAssetForPersistence(input.data[key]);

    if (asset) {
      assets.push(asset);
    }
  }

  return assets;
}

export function falWebhookContentTypeForAsset(asset: Record<string, unknown>): string {
  const explicit = nonEmptyString(asset.contentType) ?? nonEmptyString(asset.content_type);

  if (explicit) {
    return explicit;
  }

  const url = nonEmptyString(asset.url) ?? nonEmptyString(asset.sourceUrl);

  if (url?.match(/\.(mp4|mov|webm)(?:$|\?)/i)) {
    return "video/mp4";
  }

  if (url?.match(/\.(mp3|wav|m4a)(?:$|\?)/i)) {
    return "audio/mpeg";
  }

  if (url?.match(/\.(glb|gltf)(?:$|\?)/i)) {
    return "model/gltf-binary";
  }

  if (url?.match(/\.obj(?:$|\?)/i)) {
    return "model/obj";
  }

  if (url?.match(/\.usdz(?:$|\?)/i)) {
    return "model/vnd.usdz+zip";
  }

  return "image/png";
}

export function falWebhookExtensionForContentType(contentType: string): string {
  if (contentType.includes("video")) {
    return "mp4";
  }

  if (contentType.includes("audio")) {
    return "mp3";
  }

  if (contentType.includes("usdz")) {
    return "usdz";
  }

  if (contentType.includes("obj")) {
    return "obj";
  }

  if (contentType.includes("gltf")) {
    return "glb";
  }

  return "png";
}

export async function falWebhookStorageKeyForAsset(input: {
  asset: Record<string, unknown>;
  contentType: string;
  externalRequestId: string;
  index: number;
}): Promise<string> {
  const explicitKey = nonEmptyString(input.asset.storageKey) ?? nonEmptyString(input.asset.storage_key);

  if (explicitKey) {
    return explicitKey;
  }

  return [
    "ai",
    "fal",
    input.externalRequestId,
    `${input.index + 1}-${(await sha256Hex(JSON.stringify(input.asset ?? null))).slice(0, 16)}.${falWebhookExtensionForContentType(input.contentType)}`
  ].join("/");
}

export async function falCanonicalSha256Checksum(value: unknown, fallback: unknown): Promise<string> {
  const explicit = nonEmptyString(value)?.toLowerCase();

  return explicit?.match(/^[a-f0-9]{64}$/)
    ? explicit
    : sha256Hex(JSON.stringify(fallback ?? null));
}
