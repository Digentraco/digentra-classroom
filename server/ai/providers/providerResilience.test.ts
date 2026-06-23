import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  AiProviderBulkheadRejectedError,
  AiProviderCircuitOpenError,
  AiProviderTimeoutError,
  type AiProviderResiliencePolicy,
  aiProviderResiliencePolicy,
  redactAiProviderErrorMessage,
  redactAiProviderPayload,
  resetAiProviderCircuitBreakers,
  withAiProviderResilience
} from "./providerResilience";

function policy(overrides: Partial<AiProviderResiliencePolicy> = {}): AiProviderResiliencePolicy {
  return {
    bulkheadMaxConcurrent: 20,
    circuitFailureThreshold: 5,
    circuitOpenMs: 30_000,
    circuitWindowMs: 60_000,
    retryBackoffMs: 1,
    retryMaxAttempts: 1,
    timeoutMs: 1_000,
    ...overrides
  };
}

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
          AI_PROVIDER_BULKHEAD_MAX_CONCURRENT: "9",
          AI_PROVIDER_RETRY_BACKOFF_MS: "250",
          AI_PROVIDER_RETRY_MAX_ATTEMPTS: "4",
          AI_PROVIDER_TIMEOUT_MS: "15000"
      })
    ).toEqual({
      bulkheadMaxConcurrent: 9,
      circuitFailureThreshold: 3,
      circuitOpenMs: 45_000,
      circuitWindowMs: 120_000,
      retryBackoffMs: 250,
      retryMaxAttempts: 4,
      timeoutMs: 15_000
    });
  });

  it("times out provider operations with a safe operational error and aborts the attempt", async () => {
    let capturedSignal: AbortSignal | undefined;

    await expect(
      withAiProviderResilience({
        execute: (signal) => {
          capturedSignal = signal;
          return new Promise(() => {});
        },
        operation: "submit",
        policy: policy({
          timeoutMs: 1
        }),
        providerKey: "openai"
      })
    ).rejects.toBeInstanceOf(AiProviderTimeoutError);
    expect(capturedSignal?.aborted).toBe(true);
  });

  it("retries safe provider operations before recording a failure", async () => {
    let attempts = 0;
    const execute = vi.fn(async () => {
      attempts += 1;

      if (attempts === 1) {
        throw new Error("temporary provider failure");
      }

      return "ok";
    });

    await expect(
      withAiProviderResilience({
        execute,
        operation: "status",
        policy: policy({
          retryMaxAttempts: 2
        }),
        providerKey: "google"
      })
    ).resolves.toBe("ok");
    expect(execute).toHaveBeenCalledTimes(2);
  });

  it("does not retry non-idempotent submit operations", async () => {
    const execute = vi.fn(async () => {
      throw new Error("provider submit failed");
    });

    await expect(
      withAiProviderResilience({
        execute,
        operation: "submit",
        policy: policy({
          retryMaxAttempts: 3
        }),
        providerKey: "fal"
      })
    ).rejects.toThrow("provider submit failed");
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it("rejects excess concurrent provider operations at the bulkhead", async () => {
    let releaseFirst: ((value: string) => void) | undefined;
    const constrainedPolicy = policy({
      bulkheadMaxConcurrent: 1,
      timeoutMs: 10_000
    });
    const first = withAiProviderResilience({
      execute: () =>
        new Promise<string>((resolve) => {
          releaseFirst = resolve;
        }),
      operation: "result",
      policy: constrainedPolicy,
      providerKey: "openai"
    });

    expect(releaseFirst).toBeDefined();
    await expect(
      withAiProviderResilience({
        execute: async () => "second",
        operation: "result",
        policy: constrainedPolicy,
        providerKey: "openai"
      })
    ).rejects.toBeInstanceOf(AiProviderBulkheadRejectedError);
    releaseFirst?.("first");
    await expect(first).resolves.toBe("first");
  });

  it("opens the provider circuit after repeated failures in the policy window", async () => {
    const execute = vi.fn(async () => {
      throw new Error("provider unavailable");
    });
    const circuitPolicy = policy({
      circuitFailureThreshold: 2,
      circuitOpenMs: 30_000,
      circuitWindowMs: 60_000,
      timeoutMs: 1_000
    });

    await expect(
      withAiProviderResilience({
        execute,
        operation: "status",
        policy: circuitPolicy,
        providerKey: "fal"
      })
    ).rejects.toThrow("provider unavailable");
    await expect(
      withAiProviderResilience({
        execute,
        operation: "status",
        policy: circuitPolicy,
        providerKey: "fal"
      })
    ).rejects.toThrow("provider unavailable");
    await expect(
      withAiProviderResilience({
        execute,
        operation: "status",
        policy: circuitPolicy,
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
