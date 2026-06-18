import OpenAI from "openai";
import type {
  AiJobStatus,
  AiProviderAdapter,
  AiProviderRequest,
  AiProviderResult,
  AiProviderStatus,
  AiProviderSubmission
} from "./types";
import {
  redactAiProviderErrorMessage,
  redactAiProviderPayload,
  withAiProviderResilience
} from "./providerResilience";

interface OpenAiResponse {
  error?: { message?: string } | null;
  id: string;
  output_text?: string;
  status?: "completed" | "failed" | "in_progress" | "cancelled" | "queued" | "incomplete";
  [key: string]: unknown;
}

interface OpenAiResponsesClient {
  responses: {
    cancel(responseId: string): Promise<OpenAiResponse>;
    create(body: Record<string, unknown>): Promise<OpenAiResponse>;
    retrieve(responseId: string): Promise<OpenAiResponse>;
  };
}

export class OpenAiProviderError extends Error {
  constructor(
    message: string,
    public readonly status?: AiJobStatus,
    public readonly requestId?: string
  ) {
    super(message);
    this.name = "OpenAiProviderError";
  }
}

function mapOpenAiStatus(status: OpenAiResponse["status"]): AiJobStatus {
  switch (status) {
    case undefined:
    case "completed":
      return "succeeded";
    case "queued":
      return "queued";
    case "in_progress":
      return "running";
    case "cancelled":
      return "cancelled";
    case "failed":
    case "incomplete":
    default:
      return "failed";
  }
}

function responseError(response: OpenAiResponse): OpenAiProviderError | undefined {
  if (response.error?.message) {
    return new OpenAiProviderError(
      redactAiProviderErrorMessage(response.error.message),
      mapOpenAiStatus(response.status),
      response.id
    );
  }

  if (response.status === "failed" || response.status === "incomplete") {
    return new OpenAiProviderError(
      `OpenAI response ${response.status}.`,
      mapOpenAiStatus(response.status),
      response.id
    );
  }

  return undefined;
}

function normalizeMetadata(metadata: AiProviderRequest["metadata"]): Record<string, string> {
  const normalized: Record<string, string> = {};

  for (const [key, value] of Object.entries(metadata ?? {}).slice(0, 16)) {
    const safeKey = key.slice(0, 64);
    const stringValue =
      typeof value === "string" ? value : JSON.stringify(value) ?? String(value);
    normalized[safeKey] = stringValue.slice(0, 512);
  }

  return normalized;
}

function buildPrompt(request: AiProviderRequest): string {
  if (typeof request.input.prompt === "string" && request.input.prompt.trim()) {
    return request.input.prompt;
  }

  return JSON.stringify(
    {
      input: request.input,
      metadata: request.metadata
    },
    null,
    2
  );
}

function toResult(response: OpenAiResponse): AiProviderResult {
  return {
    data: {
      outputText: response.output_text ?? "",
      responseId: response.id
    },
    externalRequestId: response.id,
    providerKey: "openai",
    raw: redactAiProviderPayload(response),
    status: mapOpenAiStatus(response.status)
  };
}

function createDefaultClient(credentials?: string | (() => string | undefined)): OpenAiResponsesClient {
  const apiKey =
    typeof credentials === "function" ? credentials() : credentials ?? process.env.OPENAI_API_KEY?.trim();

  if (!apiKey) {
    throw new OpenAiProviderError("OPENAI_API_KEY is not configured.", "failed");
  }

  return new OpenAI({ apiKey }) as unknown as OpenAiResponsesClient;
}

export function createOpenAiProviderAdapter(options: {
  client?: OpenAiResponsesClient;
  credentials?: string | (() => string | undefined);
} = {}): AiProviderAdapter {
  const getClient = () => options.client ?? createDefaultClient(options.credentials);

  return {
    providerKey: "openai",
    supportedModalities: ["text", "embedding", "multimodal"],
    async submit(request: AiProviderRequest): Promise<AiProviderSubmission> {
      const response = await withAiProviderResilience({
        execute: () =>
          getClient().responses.create({
            input: [
              {
                role: "system",
                content:
                  "You are an enterprise AI provider for Digentra Classroom. Return concise, policy-safe output for the requested workflow."
              },
              {
                role: "user",
                content: buildPrompt(request)
              }
            ],
            metadata: normalizeMetadata(request.metadata),
            model: request.modelId
          }),
        operation: "submit",
        providerKey: "openai"
      });
      const error = responseError(response);

      if (error) {
        throw error;
      }

      const result = toResult(response);

      return {
        externalRequestId: response.id,
        providerKey: "openai",
        raw: redactAiProviderPayload(response),
        result: result.status === "succeeded" ? result : undefined,
        status: result.status
      };
    },
    async status(_modelId: string, externalRequestId: string): Promise<AiProviderStatus> {
      const response = await withAiProviderResilience({
        execute: () => getClient().responses.retrieve(externalRequestId),
        operation: "status",
        providerKey: "openai"
      });
      const status = mapOpenAiStatus(response.status);

      return {
        externalRequestId: response.id,
        providerKey: "openai",
        raw: redactAiProviderPayload(response),
        status
      };
    },
    async result(_modelId: string, externalRequestId: string): Promise<AiProviderResult> {
      const response = await withAiProviderResilience({
        execute: () => getClient().responses.retrieve(externalRequestId),
        operation: "result",
        providerKey: "openai"
      });
      const error = responseError(response);

      if (error) {
        throw error;
      }

      return toResult(response);
    },
    async cancel(_modelId: string, externalRequestId: string): Promise<void> {
      await withAiProviderResilience({
        execute: () => getClient().responses.cancel(externalRequestId),
        operation: "cancel",
        providerKey: "openai"
      });
    }
  };
}
