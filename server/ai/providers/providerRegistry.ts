import { createFalProviderAdapter } from "./falProvider";
import { createGoogleProviderAdapter } from "./googleProvider";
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
  const providers = (value || "google,openai,fal")
    .split(",")
    .map((provider) => provider.trim())
    .filter(Boolean);

  return providers.filter((provider): provider is AiProviderKey =>
    ["openai", "fal", "google"].includes(provider)
  );
}

function providerKeyFromEnv(value: string | undefined, fallback: AiProviderKey): AiProviderKey {
  const providerKey = value?.trim();

  return providerKey && ["openai", "fal", "google"].includes(providerKey)
    ? providerKey as AiProviderKey
    : fallback;
}

function defaultProviderKeyForModality(modality: AiModality): AiProviderKey {
  if (modality === "text") {
    return providerKeyFromEnv(process.env.AI_DEFAULT_TEXT_PROVIDER, "google");
  }

  if (modality === "image") {
    return providerKeyFromEnv(
      process.env.AI_DEFAULT_IMAGE_PROVIDER ?? process.env.AI_DEFAULT_MEDIA_PROVIDER,
      "openai"
    );
  }

  if (modality === "video") {
    return providerKeyFromEnv(
      process.env.AI_DEFAULT_VIDEO_PROVIDER ?? process.env.AI_DEFAULT_MEDIA_PROVIDER,
      "fal"
    );
  }

  if (modality === "model3d") {
    return providerKeyFromEnv(
      process.env.AI_DEFAULT_MODEL3D_PROVIDER ?? process.env.AI_DEFAULT_MEDIA_PROVIDER,
      "fal"
    );
  }

  if (modality === "audio") {
    return providerKeyFromEnv(
      process.env.AI_DEFAULT_AUDIO_PROVIDER ?? process.env.AI_DEFAULT_MEDIA_PROVIDER,
      "fal"
    );
  }

  if (modality === "embedding") {
    return providerKeyFromEnv(process.env.AI_DEFAULT_EMBEDDING_PROVIDER, "openai");
  }

  return providerKeyFromEnv(
    process.env.AI_DEFAULT_MULTIMODAL_PROVIDER ?? process.env.AI_DEFAULT_TEXT_PROVIDER,
    "google"
  );
}

export function createAiProviderRegistry(
  adapters: AiProviderAdapter[] = [
    createGoogleProviderAdapter(),
    createOpenAiProviderAdapter(),
    createFalProviderAdapter()
  ]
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
