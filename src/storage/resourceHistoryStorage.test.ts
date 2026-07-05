import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultResourceInput } from "@/features/resource-generation/options";
import type { GeneratedResource } from "@/features/resource-generation/types";

const asyncStorageMock = vi.hoisted(() => ({
  getItem: vi.fn(),
  removeItem: vi.fn(),
  setItem: vi.fn()
}));

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: asyncStorageMock
}));

const productionApiBaseUrl = "https://api.classroom.digentra.co";
const productionClerkPublishableKey = "pk_live_digentra_classroom_1234567890";
const productionSsoHandoffUrl = "https://sso.classroom.digentra.co/start";

function resource(id = "resource_history_test"): GeneratedResource {
  return {
    id,
    title: "History hardening",
    gradeLevel: "Grade 5",
    subject: "Science",
    resourceType: "Worksheet",
    sections: [],
    createdAt: "2026-06-29T12:00:00.000Z",
    input: defaultResourceInput
  };
}

async function loadStorage(env: Record<string, string>) {
  vi.resetModules();

  for (const [key, value] of Object.entries(env)) {
    vi.stubEnv(key, value);
  }

  return import("./resourceHistoryStorage");
}

describe("resource history storage", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    vi.clearAllMocks();
  });

  it("keeps plaintext resource history available for local development", async () => {
    const storage = await loadStorage({
      NODE_ENV: "development"
    });
    const generated = resource();

    asyncStorageMock.getItem.mockResolvedValueOnce(JSON.stringify([generated]));

    await expect(storage.loadResourceHistory()).resolves.toEqual([generated]);
    await storage.saveResourceHistory([generated]);

    expect(storage.plaintextResourceHistoryStorageEnabled()).toBe(true);
    expect(asyncStorageMock.getItem).toHaveBeenCalledWith(storage.RESOURCE_HISTORY_STORAGE_KEY);
    expect(asyncStorageMock.setItem).toHaveBeenCalledWith(
      storage.RESOURCE_HISTORY_STORAGE_KEY,
      JSON.stringify([generated])
    );
    expect(asyncStorageMock.removeItem).not.toHaveBeenCalled();
  });

  it("purges plaintext resource history instead of using AsyncStorage setItem in production builds", async () => {
    const storage = await loadStorage({
      EXPO_PUBLIC_API_BASE_URL: productionApiBaseUrl,
      EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: productionClerkPublishableKey,
      EXPO_PUBLIC_MOBILE_APP_VARIANT: "production",
      EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL: productionSsoHandoffUrl,
      NODE_ENV: "production"
    });
    const generated = resource("resource_prod_history");

    await expect(storage.loadResourceHistory()).resolves.toEqual([]);
    await expect(storage.saveResourceHistory([generated])).resolves.toBeUndefined();
    await expect(storage.upsertResource(generated)).resolves.toEqual([generated]);

    expect(storage.plaintextResourceHistoryStorageEnabled()).toBe(false);
    expect(asyncStorageMock.getItem).not.toHaveBeenCalled();
    expect(asyncStorageMock.setItem).not.toHaveBeenCalled();
    expect(asyncStorageMock.removeItem).toHaveBeenCalledWith(storage.RESOURCE_HISTORY_STORAGE_KEY);
    expect(asyncStorageMock.removeItem).toHaveBeenCalledTimes(3);
  });
});
