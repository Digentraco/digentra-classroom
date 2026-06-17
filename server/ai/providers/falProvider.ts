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

function asProviderError(error: unknown): AiProviderError {
  if (error instanceof ApiError) {
    return new AiProviderError(error.message, "fal", error.status, error.requestId);
  }

  return new AiProviderError(
    error instanceof Error ? error.message : "fal.ai request failed.",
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
    async submit(request: AiProviderRequest): Promise<AiProviderSubmission> {
      try {
        const response = await client.queue.submit(request.modelId, {
          input: request.input,
          priority: request.priority,
          startTimeout: request.startTimeoutSeconds,
          webhookUrl: request.webhookUrl
        });

        return {
          externalRequestId: response.request_id,
          providerKey: "fal",
          raw: response,
          status: mapFalStatus(response.status)
        };
      } catch (error) {
        throw asProviderError(error);
      }
    },
    async status(modelId: string, externalRequestId: string): Promise<AiProviderStatus> {
      try {
        const response = await client.queue.status(modelId, {
          logs: true,
          requestId: externalRequestId
        });

        return {
          externalRequestId: response.request_id,
          logs: "logs" in response ? response.logs : undefined,
          providerKey: "fal",
          raw: response,
          status: mapFalStatus(response.status)
        };
      } catch (error) {
        throw asProviderError(error);
      }
    },
    async result(modelId: string, externalRequestId: string): Promise<AiProviderResult> {
      try {
        const response = await client.queue.result(modelId, {
          requestId: externalRequestId
        });

        return {
          data: response.data,
          externalRequestId: response.requestId,
          providerKey: "fal",
          raw: response,
          status: "succeeded"
        };
      } catch (error) {
        throw asProviderError(error);
      }
    },
    async cancel(modelId: string, externalRequestId: string): Promise<void> {
      try {
        await client.queue.cancel(modelId, {
          requestId: externalRequestId
        });
      } catch (error) {
        throw asProviderError(error);
      }
    }
  };
}
