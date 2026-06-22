import {
  ApiError,
  createFalClient,
  type FalClient,
  type QueueStatus
} from "@fal-ai/client";
import type {
  AiJobStatus,
  AiProviderAdapter,
  AiProviderRequest,
  AiProviderResult,
  AiProviderStatus,
  AiProviderSubmission
} from "./types";
import {
  AiProviderCircuitOpenError,
  AiProviderTimeoutError,
  redactAiProviderErrorMessage,
  redactAiProviderPayload,
  withAiProviderResilience
} from "./providerResilience";

export class AiProviderError extends Error {
  constructor(
    message: string,
    public readonly providerKey: string,
    public readonly status?: number,
    public readonly requestId?: string
  ) {
    super(message);
    this.name = "AiProviderError";
  }
}

function mapFalStatus(status: QueueStatus["status"]): AiJobStatus {
  switch (status) {
    case "IN_QUEUE":
      return "queued";
    case "IN_PROGRESS":
      return "running";
    case "COMPLETED":
      return "succeeded";
    default:
      return "failed";
  }
}

function asProviderError(error: unknown): Error {
  if (error instanceof AiProviderTimeoutError || error instanceof AiProviderCircuitOpenError) {
    return error;
  }

  if (error instanceof ApiError) {
    return new AiProviderError(
      redactAiProviderErrorMessage(error.message),
      "fal",
      error.status,
      error.requestId
    );
  }

  return new AiProviderError(
    error instanceof Error
      ? redactAiProviderErrorMessage(error.message)
      : "fal.ai request failed.",
    "fal"
  );
}

function resolveFalCredentials(credentials?: string | (() => string | undefined)) {
  if (typeof credentials === "function") {
    return credentials;
  }

  if (credentials) {
    return credentials;
  }

  return () => process.env.FAL_KEY?.trim() || undefined;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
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

function safeFalAsset(value: unknown): Record<string, unknown> | undefined {
  const asset = typeof value === "string" ? { url: value } : asRecord(value);
  const output: Record<string, unknown> = {};
  const url = safeFalResultUrl(asset.url ?? asset.sourceUrl ?? asset.file_url ?? asset.fileUrl);
  const storageKey = optionalString(asset.storageKey) ?? optionalString(asset.storage_key);
  const contentType = optionalString(asset.contentType) ?? optionalString(asset.content_type);
  const fileName = optionalString(asset.fileName) ?? optionalString(asset.file_name);
  const width = optionalNumber(asset.width);
  const height = optionalNumber(asset.height);
  const durationSeconds = optionalNumber(asset.durationSeconds) ?? optionalNumber(asset.duration_seconds);
  const byteSize = optionalNumber(asset.byteSize) ?? optionalNumber(asset.byte_size) ?? optionalNumber(asset.file_size);
  const checksum = optionalString(asset.checksum) ?? optionalString(asset.sha256);

  if (url) {
    output.url = url;
  }

  if (storageKey) {
    output.storageKey = storageKey;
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

function safeFalAssetList(value: unknown): Record<string, unknown>[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }

  const assets = value
    .map((item) => safeFalAsset(item))
    .filter((item): item is Record<string, unknown> => Boolean(item));

  return assets.length ? assets : undefined;
}

function sanitizeFalResultData(value: unknown): Record<string, unknown> {
  const data = asRecord(value);
  const output: Record<string, unknown> = {};
  const images = safeFalAssetList(data.images);
  const mediaAssets = safeFalAssetList(data.mediaAssets ?? data.media_assets);
  const seed = optionalNumber(data.seed);

  if (images) {
    output.images = images;
  }

  for (const key of ["image", "video", "audio", "model3d"] as const) {
    const asset = safeFalAsset(data[key]);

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

export function createFalProviderAdapter(options: {
  client?: FalClient;
  credentials?: string | (() => string | undefined);
} = {}): AiProviderAdapter {
  const client =
    options.client ??
    createFalClient({
      credentials: resolveFalCredentials(options.credentials)
    });

  return {
    providerKey: "fal",
    supportedModalities: ["image", "video", "audio", "model3d", "multimodal"],
    async submit(request: AiProviderRequest): Promise<AiProviderSubmission> {
      try {
        const response = await withAiProviderResilience({
          execute: () =>
            client.queue.submit(request.modelId, {
              input: request.input,
              priority: request.priority,
              startTimeout: request.startTimeoutSeconds,
              webhookUrl: request.webhookUrl
            }),
          operation: "submit",
          providerKey: "fal"
        });

        return {
          externalRequestId: response.request_id,
          providerKey: "fal",
          raw: redactAiProviderPayload(response),
          status: mapFalStatus(response.status)
        };
      } catch (error) {
        throw asProviderError(error);
      }
    },
    async status(modelId: string, externalRequestId: string): Promise<AiProviderStatus> {
      try {
        const response = await withAiProviderResilience({
          execute: () =>
            client.queue.status(modelId, {
              logs: true,
              requestId: externalRequestId
            }),
          operation: "status",
          providerKey: "fal"
        });
        const logs = "logs" in response
          ? [{ message: "[redacted]", redacted: true }]
          : undefined;

        return {
          externalRequestId: response.request_id,
          logs: Array.isArray(logs) ? logs : undefined,
          providerKey: "fal",
          raw: redactAiProviderPayload(response),
          status: mapFalStatus(response.status)
        };
      } catch (error) {
        throw asProviderError(error);
      }
    },
    async result(modelId: string, externalRequestId: string): Promise<AiProviderResult> {
      try {
        const response = await withAiProviderResilience({
          execute: () =>
            client.queue.result(modelId, {
              requestId: externalRequestId
            }),
          operation: "result",
          providerKey: "fal"
        });

        return {
          data: sanitizeFalResultData(response.data),
          externalRequestId: response.requestId,
          providerKey: "fal",
          raw: redactAiProviderPayload(response),
          status: "succeeded"
        };
      } catch (error) {
        throw asProviderError(error);
      }
    },
    async cancel(modelId: string, externalRequestId: string): Promise<void> {
      try {
        await withAiProviderResilience({
          execute: () =>
            client.queue.cancel(modelId, {
              requestId: externalRequestId
            }),
          operation: "cancel",
          providerKey: "fal"
        });
      } catch (error) {
        throw asProviderError(error);
      }
    }
  };
}
