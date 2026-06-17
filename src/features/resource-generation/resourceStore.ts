import { create } from "zustand";
import { createDemoResource } from "./demoGenerator";
import {
  GeneratedResource,
  ResourceInput
} from "./types";
import { defaultResourceInput } from "./options";
import { generateResource } from "./resourceApi";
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
    const history = await loadResourceHistory();
    set({ history });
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

