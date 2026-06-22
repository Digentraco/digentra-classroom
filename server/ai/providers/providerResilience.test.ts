import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  AiProviderCircuitOpenError,
  AiProviderTimeoutError,
  aiProviderResiliencePolicy,
  redactAiProviderErrorMessage,
  redactAiProviderPayload,
  resetAiProviderCircuitBreakers,
  withAiProviderResilience
} from "./providerResilience";

describe("AI provider resilience", () => {
  beforeEach(() => {
    resetAiProviderCircuitBreakers();
  });

  it("loads timeout and circuit-breaker policy from environment values", () => {
    expect(
      aiProviderResiliencePolicy({
        AI_PROVIDER_CIRCUIT_FAILURE_THRESHOLD: "3",
        AI_PROVIDER_CIRCUIT_OPEN_MS: "45000",
        AI_PROVIDER_CIRCUIT_WINDOW_MS: "120000",
        AI_PROVIDER_TIMEOUT_MS: "15000"
      })
    ).toEqual({
      circuitFailureThreshold: 3,
      circuitOpenMs: 45_000,
      circuitWindowMs: 120_000,
      timeoutMs: 15_000
    });
  });

  it("times out provider operations with a safe operational error", async () => {
    await expect(
      withAiProviderResilience({
        execute: () => new Promise(() => {}),
        operation: "submit",
        policy: {
          circuitFailureThreshold: 5,
          circuitOpenMs: 30_000,
          circuitWindowMs: 60_000,
          timeoutMs: 1
        },
        providerKey: "openai"
      })
    ).rejects.toBeInstanceOf(AiProviderTimeoutError);
  });

  it("opens the provider circuit after repeated failures in the policy window", async () => {
    const execute = vi.fn(async () => {
      throw new Error("provider unavailable");
    });
    const policy = {
      circuitFailureThreshold: 2,
      circuitOpenMs: 30_000,
      circuitWindowMs: 60_000,
      timeoutMs: 1_000
    };

    await expect(
      withAiProviderResilience({
        execute,
        operation: "status",
        policy,
        providerKey: "fal"
      })
    ).rejects.toThrow("provider unavailable");
    await expect(
      withAiProviderResilience({
        execute,
        operation: "status",
        policy,
        providerKey: "fal"
      })
    ).rejects.toThrow("provider unavailable");
    await expect(
      withAiProviderResilience({
        execute,
        operation: "status",
        policy,
        providerKey: "fal"
      })
    ).rejects.toBeInstanceOf(AiProviderCircuitOpenError);
    expect(execute).toHaveBeenCalledTimes(2);
  });

  it("redacts prompts, content, tokens, secrets, and raw provider data recursively", () => {
    const inlineImageBytes = Buffer.from("raw inline provider image bytes").toString("base64");
    const googleApiKey = "AIzaSyDProviderGoogleProviderKey12345678901234";
    const githubToken = "ghp_1234567890abcdefABCDEF1234567890lmno";
    const githubPat =
      "github_pat_1234567890abcdefghij_LMNO1234567890abcdEFGH1234567890pqrs";
    const awsAccessKey = "AKIA1234567890LMNOPQ";

    expect(
      redactAiProviderPayload({
        authorization: "Bearer sk-proj-secret-value",
        data: {
          url: "https://asset.example/generated.png"
        },
        id: "resp_123",
        images: [
          {
            b64_json: inlineImageBytes,
            url: "https://asset.example/generated.png"
          }
        ],
        input: {
          prompt: "student medical note"
        },
        nested: {
          base64Content: inlineImageBytes,
          diagnostic:
            `GEMINI_API_KEY=${googleApiKey} FAL_KEY=fal-provider-secret githubToken=${githubToken} pat=${githubPat} awsAccessKeyId=${awsAccessKey}`,
          output_text: "Generated private content",
          safeStatus: "completed"
        }
      })
    ).toEqual({
      authorization: "[redacted]",
      data: "[redacted]",
      id: "resp_123",
      images: [
        {
          b64_json: "[redacted]",
          url: "https://asset.example/generated.png"
        }
      ],
      input: "[redacted]",
      nested: {
        base64Content: "[redacted]",
        diagnostic:
          "GEMINI_API_KEY=[redacted] FAL_KEY=[redacted] githubToken=[redacted] pat=[redacted] awsAccessKeyId=[redacted]",
        output_text: "[redacted]",
        safeStatus: "completed"
      }
    });
    expect(
      redactAiProviderErrorMessage(
        `OpenAI rejected api_key=sk-proj-supersecret token=abc123 google=${googleApiKey} github=${githubToken} pat=${githubPat} aws=${awsAccessKey}`
      )
    ).toBe(
      "OpenAI rejected api_key=[redacted] token=[redacted] google=[redacted] github=[redacted] pat=[redacted] aws=[redacted]"
    );
  });
});
