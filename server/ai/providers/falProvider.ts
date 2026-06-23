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
import { sanitizeFalResultDataForPersistence } from "./falResultSanitizer";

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
    return () => credentials()?.trim() || undefined;
  }

  if (credentials) {
    const trimmedCredentials = credentials.trim();

    if (trimmedCredentials) {
      return trimmedCredentials;
    }
  }

  return () => process.env.FAL_KEY?.trim() || undefined;
}

export function createFalProviderAdapter(options: {
  client?: FalClient;
  credentials?: string | (() => string | undefined);
} = {}): AiProviderAdapter {
  const getClient = (credentials?: string | (() => string | undefined)) =>
    options.client ??
    createFalClient({
      credentials: resolveFalCredentials(credentials ?? options.credentials)
    });

  return {
    providerKey: "fal",
    supportedModalities: ["image", "video", "audio", "model3d", "multimodal"],
    async submit(request: AiProviderRequest): Promise<AiProviderSubmission> {
      try {
        const response = await withAiProviderResilience({
          execute: () =>
            getClient(request.credentials).queue.submit(request.modelId, {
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
            getClient().queue.status(modelId, {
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
            getClient().queue.result(modelId, {
              requestId: externalRequestId
            }),
          operation: "result",
          providerKey: "fal"
        });

        return {
          data: sanitizeFalResultDataForPersistence(response.data),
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
            getClient().queue.cancel(modelId, {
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
