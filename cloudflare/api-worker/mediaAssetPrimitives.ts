import { aiModelConfigPolicyObject } from "./aiModelConfigPrimitives";
import { assertNoOutboxSecretFields } from "./aiOutboxEventPrimitives";
import {
  isoTimestamp,
  nonEmptyString
} from "./requestPrimitives";

export type WorkerMediaAssetStorageProvider = "r2" | "s3" | "local";
export type WorkerMediaAssetStatus = "available" | "quarantined" | "deleted";

export type WorkerMediaAsset = {
  byteSize?: number;
  checksum?: string;
  contentType: string;
  createdAt: string;
  createdByUserId?: string;
  deletedAt?: string;
  generationJobId?: string;
  id: string;
  metadata: Record<string, unknown>;
  status: WorkerMediaAssetStatus;
  storageKey: string;
  storageProvider: WorkerMediaAssetStorageProvider;
  tenantId: string;
};

export type WorkerMediaAssetRow = {
  byte_size: unknown;
  checksum: unknown;
  content_type: unknown;
  created_at: unknown;
  created_by_external_key: unknown;
  deleted_at: unknown;
  generation_job_id: unknown;
  id: unknown;
  metadata: unknown;
  status: unknown;
  storage_key: unknown;
  storage_provider: unknown;
  tenant_external_key: unknown;
};

export function mediaAssetPayloadError(): Error {
  return new Error("invalid_ai_media_asset_payload");
}

function timestampMs(value: unknown): number | undefined {
  const parsed = typeof value === "string" || value instanceof Date
    ? Date.parse(String(value))
    : NaN;

  return Number.isFinite(parsed) ? parsed : undefined;
}

export function mediaAssetStorageProvider(value: unknown): WorkerMediaAssetStorageProvider {
  const candidate = nonEmptyString(value);

  if (candidate === "r2" || candidate === "s3" || candidate === "local") {
    return candidate;
  }

  throw mediaAssetPayloadError();
}

export function mediaAssetStatus(value: unknown): WorkerMediaAssetStatus {
  const candidate = nonEmptyString(value);

  if (candidate === "available" || candidate === "quarantined" || candidate === "deleted") {
    return candidate;
  }

  throw mediaAssetPayloadError();
}

export function mediaAssetOptionalByteSize(value: unknown): number | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }

  const parsed = typeof value === "number"
    ? value
    : typeof value === "string" && value.trim()
      ? Number(value)
      : Number.NaN;

  if (!Number.isFinite(parsed) || parsed < 0) {
    throw mediaAssetPayloadError();
  }

  const rounded = Math.round(parsed);

  if (!Number.isSafeInteger(rounded)) {
    throw mediaAssetPayloadError();
  }

  return rounded;
}

export function mediaAssetFromRow(
  row: WorkerMediaAssetRow,
  tenantExternalKey: string,
  now: Date = new Date()
): WorkerMediaAsset {
  const id = nonEmptyString(row.id);
  const tenantId = nonEmptyString(row.tenant_external_key);
  const createdByUserId = nonEmptyString(row.created_by_external_key);
  const generationJobId = nonEmptyString(row.generation_job_id);
  const storageProvider = mediaAssetStorageProvider(row.storage_provider);
  const storageKey = nonEmptyString(row.storage_key);
  const contentType = nonEmptyString(row.content_type);
  const byteSize = mediaAssetOptionalByteSize(row.byte_size);
  const checksum = nonEmptyString(row.checksum);
  const status = mediaAssetStatus(row.status);
  const metadata = aiModelConfigPolicyObject(row.metadata);
  const createdAt = isoTimestamp(row.created_at);
  const deletedAt = isoTimestamp(row.deleted_at);
  const createdAtMs = createdAt ? timestampMs(createdAt) : undefined;
  const deletedAtMs = deletedAt ? timestampMs(deletedAt) : undefined;

  assertNoOutboxSecretFields(metadata, mediaAssetPayloadError);

  if (
    !id ||
    tenantId !== tenantExternalKey ||
    !storageKey ||
    !contentType ||
    !createdAt ||
    createdAtMs === undefined ||
    createdAtMs > now.getTime() + 300_000 ||
    (checksum !== undefined && !/^[a-f0-9]{64}$/i.test(checksum)) ||
    (deletedAtMs !== undefined && deletedAtMs < createdAtMs) ||
    (status === "deleted" && !deletedAt) ||
    (status !== "deleted" && deletedAt)
  ) {
    throw mediaAssetPayloadError();
  }

  return {
    ...(byteSize !== undefined ? { byteSize } : {}),
    ...(checksum ? { checksum } : {}),
    contentType,
    createdAt,
    ...(createdByUserId ? { createdByUserId } : {}),
    ...(deletedAt ? { deletedAt } : {}),
    ...(generationJobId ? { generationJobId } : {}),
    id,
    metadata,
    status,
    storageKey,
    storageProvider,
    tenantId
  };
}
