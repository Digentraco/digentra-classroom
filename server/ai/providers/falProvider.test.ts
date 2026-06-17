import { describe, expect, it } from "vitest";
import { createAiProviderRegistry } from "./providerRegistry";
import type {
  AiProviderAdapter,
  AiProviderRequest
} from "./types";

describe("AI provider registry", () => {
  it("registers OpenAI for text and fal for media by default", () => {
    const registry = createAiProviderRegistry();

    expect(registry.getDefaultProvider("text").providerKey).toBe("openai");
    expect(registry.getDefaultProvider("embedding").providerKey).toBe("openai");
    expect(registry.getDefaultProvider("image").providerKey).toBe("fal");
    expect(registry.list()).toEqual(["openai", "fal"]);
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
