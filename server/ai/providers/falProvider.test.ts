import { describe, expect, it, vi } from "vitest";
import { createFalProviderAdapter } from "./falProvider";
import { createAiProviderRegistry } from "./providerRegistry";
import type {
  AiProviderAdapter,
  AiProviderRequest
} from "./types";

describe("AI provider registry", () => {
  it("registers Gemini for text, OpenAI for images, and fal for video/audio/3D/multimodal media by default", () => {
    const registry = createAiProviderRegistry();

    expect(registry.getDefaultProvider("text").providerKey).toBe("google");
    expect(registry.getDefaultProvider("embedding").providerKey).toBe("openai");
    expect(registry.getDefaultProvider("image").providerKey).toBe("openai");
    expect(registry.getDefaultProvider("video").providerKey).toBe("fal");
    expect(registry.getDefaultProvider("audio").providerKey).toBe("fal");
    expect(registry.getDefaultProvider("model3d").providerKey).toBe("fal");
    expect(registry.getDefaultProvider("multimodal").providerKey).toBe("fal");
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

  it("allow-lists fal result data before it can be persisted as job output", async () => {
    const inlineImageBytes = Buffer.from("raw fal image bytes").toString("base64");
    const client = {
      queue: {
        cancel: vi.fn(),
        result: vi.fn(async () => ({
          data: {
            api_key: "fal-raw-api-key",
            images: [
              {
                b64_json: inlineImageBytes,
                content_type: "image/png",
                height: 768,
                prompt: "student private image prompt",
                url: "https://assets.example/generated.png",
                width: 1024
              }
            ],
            input: {
              prompt: "student private input prompt"
            },
            logs: [{ message: "prompt: student private log" }],
            mediaAssets: [
              {
                contentType: "model/gltf-binary",
                prompt: "student private 3D prompt",
                url: "https://assets.example/generated.glb"
              }
            ],
            prompt: "student private top-level prompt",
            secret: "fal-raw-secret",
            seed: 42,
            video: {
              content_type: "video/mp4",
              prompt: "student private video prompt",
              url: "https://assets.example/generated.mp4"
            }
          },
          requestId: "fal_req_789"
        })),
        status: vi.fn(),
        submit: vi.fn()
      }
    };
    const adapter = createFalProviderAdapter({ client: client as never });

    const result = await adapter.result("fal-ai/example-media", "fal_req_789");
    const serialized = JSON.stringify(result);

    expect(result.data).toEqual({
      images: [
        {
          contentType: "image/png",
          height: 768,
          url: "https://assets.example/generated.png",
          width: 1024
        }
      ],
      mediaAssets: [
        {
          contentType: "model/gltf-binary",
          url: "https://assets.example/generated.glb"
        }
      ],
      seed: 42,
      video: {
        contentType: "video/mp4",
        url: "https://assets.example/generated.mp4"
      }
    });
    for (const unsafe of [
      inlineImageBytes,
      "fal-raw-api-key",
      "fal-raw-secret",
      "student private image prompt",
      "student private input prompt",
      "student private log",
      "student private top-level prompt",
      "student private video prompt",
      "student private 3D prompt",
      "b64_json",
      "api_key",
      "logs",
      "secret"
    ]) {
      expect(serialized).not.toContain(unsafe);
    }
  });
});
