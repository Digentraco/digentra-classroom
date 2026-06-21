import { afterEach, describe, expect, it, vi } from "vitest";
import { createGoogleProviderAdapter, GoogleProviderError } from "./googleProvider";

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    headers: {
      "content-type": "application/json"
    },
    status
  });
}

describe("Google Gemini provider adapter", () => {
  const originalGeminiApiKey = process.env.GEMINI_API_KEY;
  const originalGoogleApiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;

  afterEach(() => {
    if (originalGeminiApiKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalGeminiApiKey;
    }
    if (originalGoogleApiKey === undefined) {
      delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    } else {
      process.env.GOOGLE_GENERATIVE_AI_API_KEY = originalGoogleApiKey;
    }
    vi.restoreAllMocks();
  });

  it("submits Gemini 3.5 Flash text generation with JSON response mode and redacted raw payloads", async () => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) =>
      jsonResponse({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: "{\"title\":\"Fractions exit ticket\"}"
                }
              ],
              role: "model"
            }
          }
        ],
        responseId: "gemini_resp_123",
        usageMetadata: {
          totalTokenCount: 42
        }
      })
    );
    const adapter = createGoogleProviderAdapter({
      credentials: "gemini-secret-key",
      fetch
    });

    const submission = await adapter.submit({
      input: {
        prompt: "Create a JSON classroom resource about fractions."
      },
      metadata: {
        responseMimeType: "application/json",
        workflow: "resource.generate"
      },
      modality: "text",
      modelId: "gemini-3.5-flash"
    });

    expect(fetch).toHaveBeenCalledWith(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=gemini-secret-key",
      expect.objectContaining({
        headers: {
          "Content-Type": "application/json"
        },
        method: "POST"
      })
    );
    expect(JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))).toMatchObject({
      contents: [
        {
          parts: [
            {
              text: "Create a JSON classroom resource about fractions."
            }
          ],
          role: "user"
        }
      ],
      generationConfig: {
        responseMimeType: "application/json"
      },
      systemInstruction: {
        parts: [
          {
            text: expect.stringContaining("enterprise AI provider")
          }
        ]
      }
    });
    expect(submission).toEqual(
      expect.objectContaining({
        externalRequestId: "gemini_resp_123",
        providerKey: "google",
        status: "succeeded"
      })
    );
    expect(submission.result).toEqual(
      expect.objectContaining({
        data: {
          outputText: "{\"title\":\"Fractions exit ticket\"}",
          responseId: "gemini_resp_123"
        },
        providerKey: "google",
        status: "succeeded"
      })
    );
    expect(submission.raw).toMatchObject({
      candidates: [
        {
          content: "[redacted]"
        }
      ],
      responseId: "gemini_resp_123"
    });
  });

  it("fails closed when Gemini credentials are missing", async () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;

    const adapter = createGoogleProviderAdapter({
      fetch: vi.fn()
    });

    await expect(
      adapter.submit({
        input: {
          prompt: "Create a JSON classroom resource."
        },
        modality: "text",
        modelId: "gemini-3.5-flash"
      })
    ).rejects.toMatchObject({
      message: "GEMINI_API_KEY or GOOGLE_GENERATIVE_AI_API_KEY is not configured.",
      name: "GoogleProviderError"
    } satisfies Partial<GoogleProviderError>);
  });
});
