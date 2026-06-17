import { describe, expect, it } from "vitest";
import { createAiProviderRegistry } from "./providerRegistry";
import type {
  AiProviderAdapter,
  AiProviderRequest
} from "./types";

describe("AI provider registry", () => {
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
