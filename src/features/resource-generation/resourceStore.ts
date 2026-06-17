import { create } from "zustand";
import { createDemoResource } from "./demoGenerator";
import {
  GeneratedResource,
  ResourceInput
} from "./types";
import { defaultResourceInput } from "./options";
import {
  fetchGeneratedResourceHistory,
  generateResource
} from "./resourceApi";
import {
  loadResourceHistory,
  saveResourceHistory,
  upsertResource
} from "@/storage/resourceHistoryStorage";

interface ResourceState {
  draftInput: ResourceInput;
  currentResource?: GeneratedResource;
  history: GeneratedResource[];
  isGenerating: boolean;
  error?: string;
  setDraftInput: (input: ResourceInput) => void;
  setCurrentResource: (resource: GeneratedResource) => void;
  generateFromDraft: () => Promise<GeneratedResource>;
  regenerateWith: (patch: Partial<ResourceInput>) => Promise<GeneratedResource>;
  saveCurrentResource: () => Promise<void>;
  loadHistory: () => Promise<void>;
  selectFromHistory: (id: string) => void;
  clearError: () => void;
}

function resourceCreatedAtTime(resource: GeneratedResource): number {
  const value = new Date(resource.createdAt).getTime();
  return Number.isFinite(value) ? value : 0;
}

export function mergeResourceHistory(
  remoteHistory: GeneratedResource[],
  localHistory: GeneratedResource[]
): GeneratedResource[] {
  const resources = new Map<string, GeneratedResource>();

  for (const resource of remoteHistory) {
    resources.set(resource.id, resource);
  }

  for (const resource of localHistory) {
    if (!resources.has(resource.id)) {
      resources.set(resource.id, resource);
    }
  }

  return Array.from(resources.values())
    .sort((left, right) => resourceCreatedAtTime(right) - resourceCreatedAtTime(left))
    .slice(0, 50);
}

export const useResourceStore = create<ResourceState>((set, get) => ({
  draftInput: defaultResourceInput,
  history: [],
  isGenerating: false,
  setDraftInput: (input) => set({ draftInput: input }),
  setCurrentResource: (resource) => set({ currentResource: resource }),
  clearError: () => set({ error: undefined }),
  generateFromDraft: async () => {
    const input = get().draftInput;
    set({ isGenerating: true, error: undefined });

    try {
      const resource = await generateResource(input);
      set({ currentResource: resource, isGenerating: false });
      return resource;
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "The generator could not create a resource.";
      const fallback = createDemoResource(input);
      set({
        currentResource: fallback,
        isGenerating: false,
        error: `${message} Showing a local demo resource instead.`
      });
      return fallback;
    }
  },
  regenerateWith: async (patch) => {
    const input = { ...get().draftInput, ...patch };
    set({ draftInput: input, isGenerating: true, error: undefined });

    try {
      const resource = await generateResource(input);
      set({ currentResource: resource, isGenerating: false });
      return resource;
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "The generator could not update this resource.";
      const fallback = createDemoResource(input);
      set({
        currentResource: fallback,
        isGenerating: false,
        error: `${message} Showing a local demo resource instead.`
      });
      return fallback;
    }
  },
  saveCurrentResource: async () => {
    const resource = get().currentResource;
    if (!resource) {
      return;
    }
    const history = await upsertResource(resource);
    set({ history });
  },
  loadHistory: async () => {
    const localHistory = await loadResourceHistory();

    try {
      const remoteHistory = await fetchGeneratedResourceHistory();
      const history = mergeResourceHistory(remoteHistory, localHistory);
      await saveResourceHistory(history);
      set({ history });
    } catch {
      set({ history: localHistory });
    }
  },
  selectFromHistory: (id) => {
    const resource = get().history.find((item) => item.id === id);
    if (resource) {
      set({ currentResource: resource, draftInput: resource.input });
    }
  }
}));

export async function persistHistory(resources: GeneratedResource[]) {
  await saveResourceHistory(resources);
}
