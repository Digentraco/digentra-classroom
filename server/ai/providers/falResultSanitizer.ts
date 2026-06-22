type JsonMap = Record<string, unknown>;

function asRecord(value: unknown): JsonMap {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as JsonMap
    : {};
}

function optionalString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function optionalNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function safeFalResultUrl(value: unknown): string | undefined {
  const raw = optionalString(value);

  if (!raw) {
    return undefined;
  }

  try {
    const url = new URL(raw);

    if (!["https:", "http:"].includes(url.protocol)) {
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

export function sanitizeFalMediaAssetForPersistence(value: unknown): JsonMap | undefined {
  const asset = typeof value === "string" ? { url: value } : asRecord(value);
  const output: JsonMap = {};
  const url = safeFalResultUrl(asset.url ?? asset.sourceUrl ?? asset.file_url ?? asset.fileUrl);
  const storageKey = optionalString(asset.storageKey) ?? optionalString(asset.storage_key);
  const storageProvider = optionalString(asset.storageProvider) ?? optionalString(asset.storage_provider);
  const contentType = optionalString(asset.contentType) ?? optionalString(asset.content_type);
  const fileName = optionalString(asset.fileName) ?? optionalString(asset.file_name);
  const width = optionalNumber(asset.width);
  const height = optionalNumber(asset.height);
  const durationSeconds = optionalNumber(asset.durationSeconds) ?? optionalNumber(asset.duration_seconds);
  const byteSize =
    optionalNumber(asset.byteSize) ?? optionalNumber(asset.byte_size) ?? optionalNumber(asset.file_size);
  const checksum = optionalString(asset.checksum) ?? optionalString(asset.sha256);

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

export function sanitizeFalMediaAssetListForPersistence(value: unknown): JsonMap[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }

  const assets = value
    .map((item) => sanitizeFalMediaAssetForPersistence(item))
    .filter((item): item is JsonMap => Boolean(item));

  return assets.length ? assets : undefined;
}

export function sanitizeFalResultDataForPersistence(value: unknown): JsonMap {
  const data = asRecord(value);
  const output: JsonMap = {};
  const images = sanitizeFalMediaAssetListForPersistence(data.images);
  const mediaAssets = sanitizeFalMediaAssetListForPersistence(data.mediaAssets ?? data.media_assets);
  const seed = optionalNumber(data.seed);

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

export function sanitizeFalWebhookPayloadForPersistence(payload: JsonMap): JsonMap {
  const error = asRecord(payload.error);
  const output: JsonMap = {};
  const requestId =
    optionalString(payload.requestId) ?? optionalString(payload.request_id) ?? optionalString(payload.id);
  const eventId = optionalString(payload.eventId) ?? optionalString(payload.event_id);
  const eventType =
    optionalString(payload.eventType) ?? optionalString(payload.event_type) ?? optionalString(payload.type);
  const status = optionalString(payload.status);
  const costCents = optionalNumber(payload.costCents) ?? optionalNumber(payload.cost_cents);
  const latencyMs = optionalNumber(payload.latencyMs) ?? optionalNumber(payload.latency_ms);
  const errorCode =
    optionalString(payload.errorCode) ?? optionalString(payload.error_code) ?? optionalString(error.code);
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

export function sanitizeFalWebhookHeadersForPersistence(headers: JsonMap): JsonMap {
  const output: JsonMap = {};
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

    const stringValue = optionalString(value);

    if (stringValue) {
      output[normalizedKey] = stringValue.slice(0, 512);
    }
  }

  output.redacted = true;

  return output;
}
