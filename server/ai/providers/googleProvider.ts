import { createHash } from "crypto";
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

const googleGenerateContentBaseUrl = "https://generativelanguage.googleapis.com";
const defaultSystemPrompt =
  "You are an enterprise AI provider for Digentra Classroom. Return concise, policy-safe output for the requested workflow.";

type GoogleFetch = (
  input: string,
  init: {
    body: string;
    headers: Record<string, string>;
    method: "POST";
    signal?: AbortSignal;
  }
) => Promise<{
  json(): Promise<unknown>;
  ok: boolean;
  status: number;
  text(): Promise<string>;
}>;

interface GoogleGenerateContentCandidate {
  content?: {
    parts?: {
      text?: string;
      [key: string]: unknown;
    }[];
    role?: string;
  };
  finishReason?: string;
  [key: string]: unknown;
}

export interface GoogleGenerateContentResponse {
  candidates?: GoogleGenerateContentCandidate[];
  name?: string;
  promptFeedback?: unknown;
  responseId?: string;
  usageMetadata?: unknown;
  [key: string]: unknown;
}

export interface GoogleGenerateContentOptions {
  credentials?: string | (() => string | undefined);
  fetch?: GoogleFetch;
  modelId: string;
  prompt: string;
  responseMimeType?: "application/json" | "text/plain";
  signal?: AbortSignal;
  systemPrompt?: string;
}

export class GoogleProviderError extends Error {
  constructor(
    message: string,
    public readonly status?: AiJobStatus,
    public readonly requestId?: string
  ) {
    super(message);
    this.name = "GoogleProviderError";
  }
}

function resolveGoogleCredentials(credentials?: string | (() => string | undefined)): string {
  const rawValue = typeof credentials === "function"
    ? credentials()
    : (
        credentials ??
        process.env.GEMINI_API_KEY?.trim() ??
        process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim()
      );
  const value = rawValue?.trim();

  if (!value) {
    throw new GoogleProviderError(
      "GEMINI_API_KEY or GOOGLE_GENERATIVE_AI_API_KEY is not configured.",
      "failed"
    );
  }

  return value;
}

function assertSafeGeminiModelId(modelId: string): string {
  const trimmed = modelId.trim();

  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/.test(trimmed)) {
    throw new GoogleProviderError("Unsafe Gemini model id.", "failed");
  }

  return trimmed;
}

function defaultFetch(): GoogleFetch {
  if (typeof globalThis.fetch !== "function") {
    throw new GoogleProviderError("Global fetch is not available for Google Gemini calls.", "failed");
  }

  return globalThis.fetch as unknown as GoogleFetch;
}

function generateContentUrl(modelId: string, apiKey: string): string {
  const safeModelId = assertSafeGeminiModelId(modelId);
  const url = new URL(
    `/v1beta/models/${safeModelId}:generateContent`,
    googleGenerateContentBaseUrl
  );
  url.searchParams.set("key", apiKey);
  return url.toString();
}

function buildGenerateContentBody(options: GoogleGenerateContentOptions): Record<string, unknown> {
  const body: Record<string, unknown> = {
    contents: [
      {
        parts: [
          {
            text: options.prompt
          }
        ],
        role: "user"
      }
    ],
    systemInstruction: {
      parts: [
        {
          text: options.systemPrompt ?? defaultSystemPrompt
        }
      ]
    }
  };

  if (options.responseMimeType) {
    body.generationConfig = {
      responseMimeType: options.responseMimeType
    };
  }

  return body;
}

async function readGoogleResponse(response: Awaited<ReturnType<GoogleFetch>>): Promise<GoogleGenerateContentResponse> {
  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    throw new GoogleProviderError(
      redactAiProviderErrorMessage(
        `Google Gemini request failed with HTTP ${response.status}. ${errorText}`
      ),
      "failed"
    );
  }

  const value = await response.json();

  if (!value || typeof value !== "object") {
    throw new GoogleProviderError("Google Gemini returned an invalid response.", "failed");
  }

  return value as GoogleGenerateContentResponse;
}

export async function callGoogleGenerateContent(
  options: GoogleGenerateContentOptions
): Promise<GoogleGenerateContentResponse> {
  const apiKey = resolveGoogleCredentials(options.credentials);
  const fetchClient = options.fetch ?? defaultFetch();
  const response = await fetchClient(generateContentUrl(options.modelId, apiKey), {
    body: JSON.stringify(buildGenerateContentBody(options)),
    headers: {
      "Content-Type": "application/json"
    },
    method: "POST",
    signal: options.signal
  });

  return readGoogleResponse(response);
}

export function extractGoogleOutputText(response: GoogleGenerateContentResponse): string {
  const text = response.candidates
    ?.flatMap((candidate) => candidate.content?.parts ?? [])
    .map((part) => part.text)
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    .join("");

  if (!text) {
    throw new GoogleProviderError("Google Gemini returned an empty response.", "failed");
  }

  return text;
}

function responseRequestId(response: GoogleGenerateContentResponse): string {
  if (typeof response.responseId === "string" && response.responseId.trim()) {
    return response.responseId;
  }

  if (typeof response.name === "string" && response.name.trim()) {
    return response.name;
  }

  return `gemini_${createHash("sha256")
    .update(JSON.stringify(response))
    .digest("hex")
    .slice(0, 24)}`;
}

function responseMimeTypeFromMetadata(
  metadata: AiProviderRequest["metadata"]
): GoogleGenerateContentOptions["responseMimeType"] {
  const value = metadata?.responseMimeType;

  return value === "application/json" || value === "text/plain" ? value : undefined;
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

function toResult(response: GoogleGenerateContentResponse): AiProviderResult {
  const externalRequestId = responseRequestId(response);

  return {
    data: {
      outputText: extractGoogleOutputText(response),
      responseId: externalRequestId
    },
    externalRequestId,
    providerKey: "google",
    raw: redactAiProviderPayload(response),
    status: "succeeded"
  };
}

export function createGoogleProviderAdapter(options: {
  credentials?: string | (() => string | undefined);
  fetch?: GoogleFetch;
} = {}): AiProviderAdapter {
  return {
    providerKey: "google",
    supportedModalities: ["text", "multimodal"],
    async submit(request: AiProviderRequest): Promise<AiProviderSubmission> {
      const response = await withAiProviderResilience({
        execute: (signal) =>
          callGoogleGenerateContent({
            credentials: request.credentials ?? options.credentials,
            fetch: options.fetch,
            modelId: request.modelId,
            prompt: buildPrompt(request),
            responseMimeType: responseMimeTypeFromMetadata(request.metadata),
            signal
          }),
        operation: "submit",
        providerKey: "google"
      });
      const result = toResult(response);

      return {
        externalRequestId: result.externalRequestId,
        providerKey: "google",
        raw: redactAiProviderPayload(response),
        result,
        status: result.status
      };
    },
    async status(_modelId: string, externalRequestId: string): Promise<AiProviderStatus> {
      throw new GoogleProviderError(
        "Google Gemini generateContent results are synchronous; read status from the persisted Digentra AI job.",
        "failed",
        externalRequestId
      );
    },
    async result(_modelId: string, externalRequestId: string): Promise<AiProviderResult> {
      throw new GoogleProviderError(
        "Google Gemini generateContent results are synchronous; read result from the persisted Digentra AI job.",
        "failed",
        externalRequestId
      );
    }
  };
}
