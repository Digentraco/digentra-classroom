import { afterEach, describe, expect, it, vi } from "vitest";

async function loadAppConfig(env: Record<string, string>) {
  vi.resetModules();

  for (const [key, value] of Object.entries(env)) {
    vi.stubEnv(key, value);
  }

  return import("./appConfig");
}

describe("app config", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("keeps local enterprise demo identifiers for development builds", async () => {
    const config = await loadAppConfig({
      EXPO_PUBLIC_API_BASE_URL: "",
      EXPO_PUBLIC_ENTERPRISE_ACTOR_ID: "",
      EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "",
      NODE_ENV: "development"
    });

    expect(config.API_BASE_URL).toBe("http://127.0.0.1:8787");
    expect(config.ENTERPRISE_TENANT_ID).toBe("tenant_northview");
    expect(config.ENTERPRISE_ACTOR_ID).toBe("user_001");
  });

  it("does not bake demo tenant or actor identifiers into production builds", async () => {
    const config = await loadAppConfig({
      EXPO_PUBLIC_API_BASE_URL: "",
      EXPO_PUBLIC_ENTERPRISE_ACTOR_ID: "",
      EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "",
      NODE_ENV: "production"
    });

    expect(config.API_BASE_URL).toBe("");
    expect(config.ENTERPRISE_TENANT_ID).toBe("");
    expect(config.ENTERPRISE_ACTOR_ID).toBe("");
  });

  it("uses explicit production API and enterprise identifiers when provided", async () => {
    const config = await loadAppConfig({
      EXPO_PUBLIC_API_BASE_URL: "https://api.school.example/",
      EXPO_PUBLIC_ENTERPRISE_ACTOR_ID: "user_prod_admin",
      EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "tenant_prod",
      NODE_ENV: "production"
    });

    expect(config.API_BASE_URL).toBe("https://api.school.example");
    expect(config.ENTERPRISE_TENANT_ID).toBe("tenant_prod");
    expect(config.ENTERPRISE_ACTOR_ID).toBe("user_prod_admin");
  });

  it("fails closed instead of using non-HTTPS production API origins", async () => {
    const config = await loadAppConfig({
      EXPO_PUBLIC_API_BASE_URL: "http://api.school.example",
      EXPO_PUBLIC_ENTERPRISE_ACTOR_ID: "user_prod_admin",
      EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "tenant_prod",
      NODE_ENV: "production"
    });

    expect(config.API_BASE_URL).toBe("");
  });

  it("fails closed instead of using local production API origins outside local preview", async () => {
    const config = await loadAppConfig({
      EXPO_PUBLIC_API_BASE_URL: "https://localhost:8787",
      EXPO_PUBLIC_ENTERPRISE_ACTOR_ID: "user_prod_admin",
      EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "tenant_prod",
      NODE_ENV: "production"
    });

    expect(config.API_BASE_URL).toBe("");
  });

  it("uses a localhost runtime API override for local web preview E2E", async () => {
    vi.stubGlobal("window", {
      location: {
        hostname: "127.0.0.1",
        search: "?apiBaseUrl=http%3A%2F%2F127.0.0.1%3A55432"
      }
    });

    const config = await loadAppConfig({
      EXPO_PUBLIC_API_BASE_URL: "",
      EXPO_PUBLIC_ENTERPRISE_ACTOR_ID: "",
      EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "",
      NODE_ENV: "development"
    });

    expect(config.API_BASE_URL).toBe("http://127.0.0.1:55432");
  });

  it("does not allow runtime API overrides to replace the production local-preview fallback", async () => {
    vi.stubGlobal("window", {
      location: {
        hostname: "127.0.0.1",
        search: "?apiBaseUrl=http%3A%2F%2F127.0.0.1%3A55432"
      }
    });

    const config = await loadAppConfig({
      EXPO_PUBLIC_API_BASE_URL: "",
      EXPO_PUBLIC_ENTERPRISE_ACTOR_ID: "",
      EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "",
      NODE_ENV: "production"
    });

    expect(config.API_BASE_URL).toBe("http://127.0.0.1:8787");
  });
});
