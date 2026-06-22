import { afterEach, describe, expect, it } from "vitest";
import { createAiProviderRegistry } from "./providerRegistry";
import type { AiProviderAdapter } from "./types";

function adapter(providerKey: AiProviderAdapter["providerKey"]): AiProviderAdapter {
  return {
    providerKey,
    result: async () => ({
      data: {},
      externalRequestId: `${providerKey}_result`,
      providerKey,
      raw: {},
      status: "succeeded"
    }),
    status: async () => ({
      externalRequestId: `${providerKey}_status`,
      providerKey,
      raw: {},
      status: "queued"
    }),
    submit: async () => ({
      externalRequestId: `${providerKey}_submit`,
      providerKey,
      raw: {},
      status: "queued"
    })
  };
}

describe("AI provider registry", () => {
  const originalProviderOrder = process.env.AI_PROVIDER_ORDER;
  const originalDefaultImageProvider = process.env.AI_DEFAULT_IMAGE_PROVIDER;
  const originalDefaultMediaProvider = process.env.AI_DEFAULT_MEDIA_PROVIDER;
  const originalDefaultModel3dProvider = process.env.AI_DEFAULT_MODEL3D_PROVIDER;
  const originalDefaultMultimodalProvider = process.env.AI_DEFAULT_MULTIMODAL_PROVIDER;
  const originalDefaultTextProvider = process.env.AI_DEFAULT_TEXT_PROVIDER;
  const originalDefaultAudioProvider = process.env.AI_DEFAULT_AUDIO_PROVIDER;
  const originalDefaultVideoProvider = process.env.AI_DEFAULT_VIDEO_PROVIDER;

  afterEach(() => {
    if (originalProviderOrder === undefined) {
      delete process.env.AI_PROVIDER_ORDER;
    } else {
      process.env.AI_PROVIDER_ORDER = originalProviderOrder;
    }
    if (originalDefaultImageProvider === undefined) {
      delete process.env.AI_DEFAULT_IMAGE_PROVIDER;
    } else {
      process.env.AI_DEFAULT_IMAGE_PROVIDER = originalDefaultImageProvider;
    }
    if (originalDefaultMediaProvider === undefined) {
      delete process.env.AI_DEFAULT_MEDIA_PROVIDER;
    } else {
      process.env.AI_DEFAULT_MEDIA_PROVIDER = originalDefaultMediaProvider;
    }
    if (originalDefaultModel3dProvider === undefined) {
      delete process.env.AI_DEFAULT_MODEL3D_PROVIDER;
    } else {
      process.env.AI_DEFAULT_MODEL3D_PROVIDER = originalDefaultModel3dProvider;
    }
    if (originalDefaultMultimodalProvider === undefined) {
      delete process.env.AI_DEFAULT_MULTIMODAL_PROVIDER;
    } else {
      process.env.AI_DEFAULT_MULTIMODAL_PROVIDER = originalDefaultMultimodalProvider;
    }
    if (originalDefaultTextProvider === undefined) {
      delete process.env.AI_DEFAULT_TEXT_PROVIDER;
    } else {
      process.env.AI_DEFAULT_TEXT_PROVIDER = originalDefaultTextProvider;
    }
    if (originalDefaultAudioProvider === undefined) {
      delete process.env.AI_DEFAULT_AUDIO_PROVIDER;
    } else {
      process.env.AI_DEFAULT_AUDIO_PROVIDER = originalDefaultAudioProvider;
    }
    if (originalDefaultVideoProvider === undefined) {
      delete process.env.AI_DEFAULT_VIDEO_PROVIDER;
    } else {
      process.env.AI_DEFAULT_VIDEO_PROVIDER = originalDefaultVideoProvider;
    }
  });

  it("lists providers in configured failover order and ignores unknown providers", () => {
    process.env.AI_PROVIDER_ORDER = "fal,unknown,google,openai";

    const registry = createAiProviderRegistry([adapter("openai"), adapter("fal"), adapter("google")]);

    expect(registry.list()).toEqual(["fal", "google", "openai"]);
  });

  it("routes enterprise defaults to Gemini text, OpenAI images, and fal.ai video/audio/3D/multimodal media", () => {
    delete process.env.AI_PROVIDER_ORDER;
    delete process.env.AI_DEFAULT_IMAGE_PROVIDER;
    delete process.env.AI_DEFAULT_MEDIA_PROVIDER;
    delete process.env.AI_DEFAULT_MODEL3D_PROVIDER;
    delete process.env.AI_DEFAULT_MULTIMODAL_PROVIDER;
    delete process.env.AI_DEFAULT_TEXT_PROVIDER;
    delete process.env.AI_DEFAULT_AUDIO_PROVIDER;
    delete process.env.AI_DEFAULT_VIDEO_PROVIDER;

    const registry = createAiProviderRegistry([adapter("openai"), adapter("fal"), adapter("google")]);

    expect(registry.list()).toEqual(["google", "openai", "fal"]);
    expect(registry.getDefaultProvider("text").providerKey).toBe("google");
    expect(registry.getDefaultProvider("image").providerKey).toBe("openai");
    expect(registry.getDefaultProvider("video").providerKey).toBe("fal");
    expect(registry.getDefaultProvider("audio").providerKey).toBe("fal");
    expect(registry.getDefaultProvider("model3d").providerKey).toBe("fal");
    expect(registry.getDefaultProvider("multimodal").providerKey).toBe("fal");
  });
});
