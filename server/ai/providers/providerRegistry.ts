import { createFalProviderAdapter } from "./falProvider";
import { createOpenAiProviderAdapter } from "./openaiProvider";
import type {
  AiModality,
  AiProviderAdapter,
  AiProviderKey
} from "./types";

export interface AiProviderRegistry {
  get(providerKey: AiProviderKey): AiProviderAdapter;
  getDefaultProvider(modality: AiModality): AiProviderAdapter;
  list(): AiProviderKey[];
}

function parseProviderOrder(value = process.env.AI_PROVIDER_ORDER): AiProviderKey[] {
  const providers = (value || "openai,fal")
    .split(",")
    .map((provider) => provider.trim())
    .filter(Boolean);

  return providers.filter((provider): provider is AiProviderKey =>
    ["openai", "fal"].includes(provider)
  );
}

function defaultProviderKeyForModality(modality: AiModality): AiProviderKey {
  if (["image", "video", "audio", "multimodal"].includes(modality)) {
    return (process.env.AI_DEFAULT_MEDIA_PROVIDER?.trim() as AiProviderKey) || "fal";
  }

  return (process.env.AI_DEFAULT_TEXT_PROVIDER?.trim() as AiProviderKey) || "openai";
}

export function createAiProviderRegistry(
  adapters: AiProviderAdapter[] = [createOpenAiProviderAdapter(), createFalProviderAdapter()]
): AiProviderRegistry {
  const adapterMap = new Map(adapters.map((adapter) => [adapter.providerKey, adapter]));
  const orderedProviders = () => [
    ...parseProviderOrder().filter((provider) => adapterMap.has(provider)),
    ...Array.from(adapterMap.keys()).filter((provider) => !parseProviderOrder().includes(provider))
  ];
  const getAdapter = (providerKey: AiProviderKey) => {
    const adapter = adapterMap.get(providerKey);

    if (!adapter) {
      throw new Error(`${providerKey} provider adapter is not registered.`);
    }

    return adapter;
  };

  return {
    get(providerKey) {
      return getAdapter(providerKey);
    },
    getDefaultProvider(modality) {
      const preferred = defaultProviderKeyForModality(modality);

      if (adapterMap.has(preferred)) {
        return getAdapter(preferred);
      }

      const fallback = parseProviderOrder().find((provider) => adapterMap.has(provider));

      if (!fallback) {
        throw new Error(`No AI provider adapter is registered for ${modality}.`);
      }

      return getAdapter(fallback);
    },
    list() {
      return orderedProviders();
    }
  };
}
