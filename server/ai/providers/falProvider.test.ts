import { describe, expect, it, vi } from "vitest";
import { createFalProviderAdapter } from "./falProvider";
import { createAiProviderRegistry } from "./providerRegistry";
import type {
  AiProviderAdapter,
  AiProviderRequest
} from "./types";

describe("AI provider registry", () => {
  it("registers Gemini for text, OpenAI for images, and fal for video/3D media by default", () => {
    const registry = createAiProviderRegistry();

    expect(registry.getDefaultProvider("text").providerKey).toBe("google");
    expect(registry.getDefaultProvider("embedding").providerKey).toBe("openai");
    expect(registry.getDefaultProvider("image").providerKey).toBe("openai");
    expect(registry.getDefaultProvider("video").providerKey).toBe("fal");
    expect(registry.getDefaultProvider("model3d").providerKey).toBe("fal");
    expect(registry.list()).toEqual(["google", "openai", "fal"]);
  });

  it("routes media workloads to fal when registered", () => {
    const falAdapter: AiProviderAdapter = {
      providerKey: "fal",
      result: async () => ({
        data: {},
        externalRequestId: "req_1",
        providerKey: "fal",
        raw: {},
        status: "succeeded"
      }),
      status: async () => ({
        externalRequestId: "req_1",
        providerKey: "fal",
        raw: {},
        status: "queued"
      }),
      submit: async (_request: AiProviderRequest) => ({
        externalRequestId: "req_1",
        providerKey: "fal",
        raw: {},
        status: "queued"
      })
    };
    const registry = createAiProviderRegistry([falAdapter]);

    expect(registry.getDefaultProvider("image").providerKey).toBe("fal");
    expect(registry.list()).toEqual(["fal"]);
  });
});

describe("fal.ai provider adapter", () => {
  it("advertises fal.ai media modalities including 3D model generation", () => {
    const adapter = createFalProviderAdapter({ client: { queue: {} } as never });

    expect(adapter.supportedModalities).toEqual(
      expect.arrayContaining(["image", "video", "audio", "multimodal", "model3d"])
    );
  });

  it("redacts raw queue response payload before returning provider metadata", async () => {
    const client = {
      queue: {
        cancel: vi.fn(),
        result: vi.fn(),
        status: vi.fn(),
        submit: vi.fn(async () => ({
          data: {
            imageUrl: "https://asset.example/generated.png"
          },
          input: {
            prompt: "student private note"
          },
          logs: [{ message: "prompt: student private note" }],
          request_id: "fal_req_123",
          secret: "fal-secret",
          status: "IN_QUEUE",
          webhookUrl: "https://webhooks.example/fal"
        }))
      }
    };
    const adapter = createFalProviderAdapter({ client: client as never });

    const submission = await adapter.submit({
      input: {
        prompt: "student private note"
      },
      modelId: "fal-ai/fast-sdxl",
      webhookUrl: "https://webhooks.example/fal"
    });

    expect(submission).toMatchObject({
      externalRequestId: "fal_req_123",
      providerKey: "fal",
      status: "queued"
    });
    expect(submission.raw).toMatchObject({
      data: "[redacted]",
      input: "[redacted]",
      logs: "[redacted]",
      request_id: "fal_req_123",
      secret: "[redacted]",
      webhookUrl: "[redacted]"
    });
  });

  it("redacts fal status logs before returning provider status", async () => {
    const client = {
      queue: {
        cancel: vi.fn(),
        result: vi.fn(),
        status: vi.fn(async () => ({
          logs: [{ message: "prompt: student private note" }],
          request_id: "fal_req_456",
          status: "IN_PROGRESS"
        })),
        submit: vi.fn()
      }
    };
    const adapter = createFalProviderAdapter({ client: client as never });

    await expect(adapter.status("fal-ai/fast-sdxl", "fal_req_456")).resolves.toMatchObject({
      externalRequestId: "fal_req_456",
      logs: [{ message: "[redacted]", redacted: true }],
      providerKey: "fal",
      status: "running"
    });
  });
});
