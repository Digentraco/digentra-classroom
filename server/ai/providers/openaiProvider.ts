import { createHash } from "crypto";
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

interface OpenAiImageResponse {
  data?: {
    b64_json?: string;
    revised_prompt?: string;
    url?: string;
    [key: string]: unknown;
  }[];
  id?: string;
  [key: string]: unknown;
}

interface OpenAiResponsesClient {
  images?: {
    generate(
      body: Record<string, unknown>,
      options?: { signal?: AbortSignal }
    ): Promise<OpenAiImageResponse>;
  };
  responses: {
    cancel(responseId: string, options?: { signal?: AbortSignal }): Promise<OpenAiResponse>;
    create(
      body: Record<string, unknown>,
      options?: { signal?: AbortSignal }
    ): Promise<OpenAiResponse>;
    retrieve(responseId: string, options?: { signal?: AbortSignal }): Promise<OpenAiResponse>;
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

function imageResponseId(response: OpenAiImageResponse): string {
  if (typeof response.id === "string" && response.id.trim()) {
    return response.id;
  }

  return `img_${createHash("sha256")
    .update(JSON.stringify(response))
    .digest("hex")
    .slice(0, 24)}`;
}

function inlineImageMetadata(base64Image: string): Record<string, unknown> {
  return {
    redacted: true,
    sha256: `sha256:${createHash("sha256")
      .update(Buffer.from(base64Image, "base64"))
      .digest("hex")}`,
    storageRequired: true
  };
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

function toImageResult(response: OpenAiImageResponse): AiProviderResult {
  const responseId = imageResponseId(response);

  return {
    data: {
      assets: (response.data ?? []).map((asset) => {
        const outputAsset: Record<string, unknown> = {};

        if (typeof asset.b64_json === "string" && asset.b64_json.trim()) {
          outputAsset.inlineImage = inlineImageMetadata(asset.b64_json.trim());
        }

        if (typeof asset.revised_prompt === "string" && asset.revised_prompt.trim()) {
          outputAsset.revisedPrompt = asset.revised_prompt;
        }

        if (typeof asset.url === "string" && asset.url.trim()) {
          outputAsset.url = asset.url;
        }

        return outputAsset;
      }),
      responseId
    },
    externalRequestId: responseId,
    providerKey: "openai",
    raw: redactAiProviderPayload(response),
    status: "succeeded"
  };
}

function createDefaultClient(credentials?: string | (() => string | undefined)): OpenAiResponsesClient {
  const rawApiKey =
    typeof credentials === "function" ? credentials() : credentials ?? process.env.OPENAI_API_KEY?.trim();
  const apiKey = rawApiKey?.trim();

  if (!apiKey) {
    throw new OpenAiProviderError("OPENAI_API_KEY is not configured.", "failed");
  }

  return new OpenAI({ apiKey }) as unknown as OpenAiResponsesClient;
}

function imageGenerationBody(request: AiProviderRequest): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model: request.modelId,
    n: 1,
    prompt: buildPrompt(request)
  };

  for (const key of ["background", "moderation", "output_format", "quality", "size", "style"]) {
    const value = request.input[key];

    if (typeof value === "string" && value.trim()) {
      body[key] = value.trim();
    }
  }

  return body;
}

export function createOpenAiProviderAdapter(options: {
  client?: OpenAiResponsesClient;
  credentials?: string | (() => string | undefined);
} = {}): AiProviderAdapter {
  const getClient = (credentials?: string | (() => string | undefined)) =>
    options.client ?? createDefaultClient(credentials ?? options.credentials);

  return {
    providerKey: "openai",
    supportedModalities: ["text", "image", "embedding", "multimodal"],
    async submit(request: AiProviderRequest): Promise<AiProviderSubmission> {
      if (request.modality === "image") {
        const client = getClient(request.credentials);

        if (!client.images?.generate) {
          throw new OpenAiProviderError("OpenAI image generation client is not available.", "failed");
        }

        const response = await withAiProviderResilience({
          execute: (signal) => client.images!.generate(imageGenerationBody(request), { signal }),
          operation: "submit",
          providerKey: "openai"
        });
        const result = toImageResult(response);

        return {
          externalRequestId: result.externalRequestId,
          providerKey: "openai",
          raw: redactAiProviderPayload(response),
          result,
          status: result.status
        };
      }

      const response = await withAiProviderResilience({
        execute: (signal) =>
          getClient(request.credentials).responses.create({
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
          }, { signal }),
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
        execute: (signal) => getClient().responses.retrieve(externalRequestId, { signal }),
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
        execute: (signal) => getClient().responses.retrieve(externalRequestId, { signal }),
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
        execute: (signal) => getClient().responses.cancel(externalRequestId, { signal }),
        operation: "cancel",
        providerKey: "openai"
      });
    }
  };
}
