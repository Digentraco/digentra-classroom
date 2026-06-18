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

  afterEach(() => {
    if (originalProviderOrder === undefined) {
      delete process.env.AI_PROVIDER_ORDER;
    } else {
      process.env.AI_PROVIDER_ORDER = originalProviderOrder;
    }
  });

  it("lists providers in configured failover order and ignores unknown providers", () => {
    process.env.AI_PROVIDER_ORDER = "fal,unknown,openai";

    const registry = createAiProviderRegistry([adapter("openai"), adapter("fal")]);

    expect(registry.list()).toEqual(["fal", "openai"]);
  });
});
