import { afterEach, describe, expect, it, vi } from "vitest";
import { callModel, repairJsonWithModel } from "./callModel";
import {
  AiProviderTimeoutError,
  resetAiProviderCircuitBreakers
} from "./providers/providerResilience";

function geminiResponse(text: string): Response {
  return new Response(
    JSON.stringify({
      candidates: [
        {
          content: {
            parts: [{ text }]
          }
        }
      ],
      responseId: "gemini_resource_123"
    }),
    {
      headers: {
        "content-type": "application/json"
      },
      status: 200
    }
  );
}

describe("classroom resource model calls", () => {
  const originalAiDefaultTextProvider = process.env.AI_DEFAULT_TEXT_PROVIDER;
  const originalAiProviderRetryBackoffMs = process.env.AI_PROVIDER_RETRY_BACKOFF_MS;
  const originalAiProviderRetryMaxAttempts = process.env.AI_PROVIDER_RETRY_MAX_ATTEMPTS;
  const originalAiProviderTimeoutMs = process.env.AI_PROVIDER_TIMEOUT_MS;
  const originalGeminiApiKey = process.env.GEMINI_API_KEY;
  const originalGeminiTextModel = process.env.GEMINI_TEXT_MODEL;
  const originalGoogleApiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;

  afterEach(() => {
    if (originalAiDefaultTextProvider === undefined) {
      delete process.env.AI_DEFAULT_TEXT_PROVIDER;
    } else {
      process.env.AI_DEFAULT_TEXT_PROVIDER = originalAiDefaultTextProvider;
    }
    if (originalAiProviderRetryBackoffMs === undefined) {
      delete process.env.AI_PROVIDER_RETRY_BACKOFF_MS;
    } else {
      process.env.AI_PROVIDER_RETRY_BACKOFF_MS = originalAiProviderRetryBackoffMs;
    }
    if (originalAiProviderRetryMaxAttempts === undefined) {
      delete process.env.AI_PROVIDER_RETRY_MAX_ATTEMPTS;
    } else {
      process.env.AI_PROVIDER_RETRY_MAX_ATTEMPTS = originalAiProviderRetryMaxAttempts;
    }
    if (originalAiProviderTimeoutMs === undefined) {
      delete process.env.AI_PROVIDER_TIMEOUT_MS;
    } else {
      process.env.AI_PROVIDER_TIMEOUT_MS = originalAiProviderTimeoutMs;
    }
    if (originalGeminiApiKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalGeminiApiKey;
    }
    if (originalGeminiTextModel === undefined) {
      delete process.env.GEMINI_TEXT_MODEL;
    } else {
      process.env.GEMINI_TEXT_MODEL = originalGeminiTextModel;
    }
    if (originalGoogleApiKey === undefined) {
      delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    } else {
      process.env.GOOGLE_GENERATIVE_AI_API_KEY = originalGoogleApiKey;
    }
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    resetAiProviderCircuitBreakers();
  });

  it("uses Gemini 3.5 Flash as the default text generation provider", async () => {
    process.env.AI_DEFAULT_TEXT_PROVIDER = "google";
    process.env.GEMINI_API_KEY = "gemini-secret-key";
    process.env.GEMINI_TEXT_MODEL = "gemini-3.5-flash";
    const fetch = vi.fn(async (_url: string, _init: RequestInit) =>
      geminiResponse("{\"title\":\"Fractions exit ticket\"}")
    );
    vi.stubGlobal("fetch", fetch);

    await expect(callModel("Create a JSON classroom resource.")).resolves.toBe(
      "{\"title\":\"Fractions exit ticket\"}"
    );
    expect(fetch).toHaveBeenCalledWith(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=gemini-secret-key",
      expect.objectContaining({
        method: "POST"
      })
    );
    expect(JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))).toMatchObject({
      generationConfig: {
        responseMimeType: "application/json"
      },
      systemInstruction: {
        parts: [
          {
            text: expect.stringContaining("Return only valid JSON")
          }
        ]
      }
    });
  });

  it("repairs invalid JSON through the configured Gemini text model", async () => {
    process.env.AI_DEFAULT_TEXT_PROVIDER = "google";
    delete process.env.GEMINI_API_KEY;
    process.env.GOOGLE_GENERATIVE_AI_API_KEY = "google-secret-key";
    process.env.GEMINI_TEXT_MODEL = "gemini-3.5-flash";
    const fetch = vi.fn(async (_url: string, _init: RequestInit) =>
      geminiResponse("{\"title\":\"Repaired\"}")
    );
    vi.stubGlobal("fetch", fetch);

    await expect(repairJsonWithModel("{broken")).resolves.toBe("{\"title\":\"Repaired\"}");
    expect(fetch).toHaveBeenCalledWith(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=google-secret-key",
      expect.objectContaining({
        method: "POST"
      })
    );
  });

  it("prefers tenant runtime credentials over global Gemini environment keys", async () => {
    process.env.AI_DEFAULT_TEXT_PROVIDER = "google";
    process.env.GEMINI_API_KEY = "global-gemini-key";
    process.env.GEMINI_TEXT_MODEL = "gemini-3.5-flash";
    const fetch = vi.fn(async (_url: string, _init: RequestInit) =>
      geminiResponse("{\"title\":\"Tenant credential resource\"}")
    );
    vi.stubGlobal("fetch", fetch);

    await expect(
      callModel("Create a JSON classroom resource.", {
        credentials: () => "tenant-gemini-key",
        providerKey: "google"
      })
    ).resolves.toBe("{\"title\":\"Tenant credential resource\"}");
    expect(fetch).toHaveBeenCalledWith(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=tenant-gemini-key",
      expect.objectContaining({
        method: "POST"
      })
    );
  });

  it("retries direct Gemini generation through the shared provider resilience policy", async () => {
    process.env.AI_DEFAULT_TEXT_PROVIDER = "google";
    process.env.AI_PROVIDER_RETRY_BACKOFF_MS = "1";
    process.env.AI_PROVIDER_RETRY_MAX_ATTEMPTS = "2";
    process.env.AI_PROVIDER_TIMEOUT_MS = "1000";
    process.env.GEMINI_API_KEY = "gemini-secret-key";
    process.env.GEMINI_TEXT_MODEL = "gemini-3.5-flash";
    let attempts = 0;
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => {
      attempts += 1;

      if (attempts === 1) {
        throw new Error("temporary Gemini network failure");
      }

      return geminiResponse("{\"title\":\"Retried\"}");
    });
    vi.stubGlobal("fetch", fetch);

    await expect(callModel("Create a JSON classroom resource.")).resolves.toBe(
      "{\"title\":\"Retried\"}"
    );
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("aborts direct Gemini generation when the provider timeout is exceeded", async () => {
    process.env.AI_DEFAULT_TEXT_PROVIDER = "google";
    process.env.AI_PROVIDER_RETRY_MAX_ATTEMPTS = "1";
    process.env.AI_PROVIDER_TIMEOUT_MS = "1";
    process.env.GEMINI_API_KEY = "gemini-secret-key";
    process.env.GEMINI_TEXT_MODEL = "gemini-3.5-flash";
    let capturedSignal: AbortSignal | undefined;
    const fetch = vi.fn((_url: string, init: RequestInit) => {
      capturedSignal = init.signal ?? undefined;
      return new Promise<Response>(() => {});
    });
    vi.stubGlobal("fetch", fetch);

    await expect(callModel("Create a JSON classroom resource.")).rejects.toBeInstanceOf(
      AiProviderTimeoutError
    );
    expect(capturedSignal?.aborted).toBe(true);
  });
});
