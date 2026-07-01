import { afterEach, describe, expect, it, vi } from "vitest";

async function loadAppConfig(env: Record<string, string>) {
  vi.resetModules();

  const hasProductionSignal = [
    env.APP_ENV,
    env.EXPO_PUBLIC_APP_ENV,
    env.EAS_BUILD_PROFILE,
    env.MOBILE_RELEASE_CHANNEL,
    env.NODE_ENV
  ]
    .map((value) => value?.trim().toLowerCase())
    .includes("production");
  const isolatedEnv = {
    ...(hasProductionSignal
      ? {
          EXPO_PUBLIC_ENTERPRISE_SESSION_KEYCHAIN_SERVICE:
            productionSessionKeychainService,
          EXPO_PUBLIC_MOBILE_APP_VARIANT: "production"
        }
      : {}),
    ...env
  };

  for (const [key, value] of Object.entries(isolatedEnv)) {
    vi.stubEnv(key, value);
  }

  return import("./appConfig");
}

const productionApiBaseUrl = "https://api.classroom.digentra.co";
const productionClerkPublishableKey = "pk_live_digentra_classroom_1234567890";
const productionSsoHandoffUrl = "https://sso.classroom.digentra.co/start";
const developmentSessionKeychainService = "digentra.enterprise.session.development.v1";
const previewSessionKeychainService = "digentra.enterprise.session.preview.v1";
const productionSessionKeychainService = "digentra.enterprise.session.production.v1";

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
    expect(config.ENTERPRISE_MOBILE_APP_VARIANT).toBe("development");
    expect(config.ENTERPRISE_SESSION_KEYCHAIN_SERVICE).toBe(
      developmentSessionKeychainService
    );
    expect(config.ENTERPRISE_TENANT_ID).toBe("tenant_northview");
    expect(config.ENTERPRISE_ACTOR_ID).toBe("user_001");
  });

  it("requires production API config and does not bake demo tenant or actor identifiers into production builds", async () => {
    const config = await loadAppConfig({
      EXPO_PUBLIC_API_BASE_URL: productionApiBaseUrl,
      EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: productionClerkPublishableKey,
      EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL: productionSsoHandoffUrl,
      EXPO_PUBLIC_ENTERPRISE_ACTOR_ID: "",
      EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "",
      NODE_ENV: "production"
    });

    expect(config.API_BASE_URL).toBe(productionApiBaseUrl);
    expect(config.CLERK_PUBLISHABLE_KEY).toBe(productionClerkPublishableKey);
    expect(config.ENTERPRISE_SSO_HANDOFF_URL).toBe(productionSsoHandoffUrl);
    expect(config.ENTERPRISE_MOBILE_APP_VARIANT).toBe("production");
    expect(config.ENTERPRISE_SESSION_KEYCHAIN_SERVICE).toBe(
      productionSessionKeychainService
    );
    expect(config.ENTERPRISE_TENANT_ID).toBe("");
    expect(config.ENTERPRISE_ACTOR_ID).toBe("");
  });

  it("keeps preview mobile builds on a separate app variant and keychain service", async () => {
    const config = await loadAppConfig({
      APP_ENV: "staging",
      EXPO_PUBLIC_ENTERPRISE_SESSION_KEYCHAIN_SERVICE: previewSessionKeychainService,
      EXPO_PUBLIC_MOBILE_APP_VARIANT: "preview",
      NODE_ENV: "test"
    });

    expect(config.ENTERPRISE_MOBILE_APP_VARIANT).toBe("preview");
    expect(config.ENTERPRISE_SESSION_KEYCHAIN_SERVICE).toBe(
      previewSessionKeychainService
    );
  });

  it("fails closed when production mobile builds use preview identity", async () => {
    await expect(
      loadAppConfig({
        APP_ENV: "production",
        EXPO_PUBLIC_API_BASE_URL: productionApiBaseUrl,
        EXPO_PUBLIC_ENTERPRISE_SESSION_KEYCHAIN_SERVICE: previewSessionKeychainService,
        EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL: productionSsoHandoffUrl,
        EXPO_PUBLIC_MOBILE_APP_VARIANT: "preview",
        NODE_ENV: "test"
      })
    ).rejects.toThrow("production mobile app variant");
  });

  it("fails closed when the keychain service does not match the active mobile app variant", async () => {
    await expect(
      loadAppConfig({
        APP_ENV: "staging",
        EXPO_PUBLIC_ENTERPRISE_SESSION_KEYCHAIN_SERVICE: productionSessionKeychainService,
        EXPO_PUBLIC_MOBILE_APP_VARIANT: "preview",
        NODE_ENV: "test"
      })
    ).rejects.toThrow("keychain service must match");
  });

  it("uses explicit production API and enterprise identifiers when provided", async () => {
    const config = await loadAppConfig({
      EXPO_PUBLIC_API_BASE_URL: `${productionApiBaseUrl}/`,
      EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: productionClerkPublishableKey,
      EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL: `${productionSsoHandoffUrl}/`,
      EXPO_PUBLIC_ENTERPRISE_ACTOR_ID: "user_prod_admin",
      EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "tenant_prod",
      NODE_ENV: "production"
    });

    expect(config.API_BASE_URL).toBe(productionApiBaseUrl);
    expect(config.ENTERPRISE_SSO_HANDOFF_URL).toBe(productionSsoHandoffUrl);
    expect(config.ENTERPRISE_TENANT_ID).toBe("tenant_prod");
    expect(config.ENTERPRISE_ACTOR_ID).toBe("user_prod_admin");
  });

  it("fails closed before import when production SSO handoff URL is missing", async () => {
    await expect(
      loadAppConfig({
        EXPO_PUBLIC_API_BASE_URL: productionApiBaseUrl,
        EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: productionClerkPublishableKey,
        EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL: "",
        EXPO_PUBLIC_ENTERPRISE_ACTOR_ID: "user_prod_admin",
        EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "tenant_prod",
        NODE_ENV: "production"
      })
    ).rejects.toThrow("Enterprise production SSO handoff URL is required");
  });

  it("fails closed before import instead of using non-production SSO handoff origins", async () => {
    await expect(
      loadAppConfig({
        EXPO_PUBLIC_API_BASE_URL: productionApiBaseUrl,
        EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: productionClerkPublishableKey,
        EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL: "https://staging-sso.classroom.digentra.co/start",
        EXPO_PUBLIC_ENTERPRISE_ACTOR_ID: "user_prod_admin",
        EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "tenant_prod",
        NODE_ENV: "production"
      })
    ).rejects.toThrow("production_sso_handoff_url_must_not_use_local_or_demo_origin");

    await expect(
      loadAppConfig({
        EXPO_PUBLIC_API_BASE_URL: productionApiBaseUrl,
        EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: productionClerkPublishableKey,
        EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL: "http://sso.classroom.digentra.co/start",
        EXPO_PUBLIC_ENTERPRISE_ACTOR_ID: "user_prod_admin",
        EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "tenant_prod",
        NODE_ENV: "production"
      })
    ).rejects.toThrow("Enterprise production SSO handoff URL must use HTTPS");
  });

  it("fails closed before import when production API config is missing", async () => {
    await expect(
      loadAppConfig({
        EXPO_PUBLIC_API_BASE_URL: "",
        EXPO_PUBLIC_ENTERPRISE_ACTOR_ID: "user_prod_admin",
        EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "tenant_prod",
        NODE_ENV: "production"
      })
    ).rejects.toThrow("Enterprise production API base URL is required");
  });

  it("fails closed before import instead of using non-HTTPS production API origins", async () => {
    await expect(
      loadAppConfig({
        EXPO_PUBLIC_API_BASE_URL: "http://api.classroom.digentra.co",
        EXPO_PUBLIC_ENTERPRISE_ACTOR_ID: "user_prod_admin",
        EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "tenant_prod",
        NODE_ENV: "production"
      })
    ).rejects.toThrow("Enterprise production API base URL must use HTTPS");
  });

  it("fails closed before import instead of using local production API origins", async () => {
    await expect(
      loadAppConfig({
        EXPO_PUBLIC_API_BASE_URL: "https://localhost:8787",
        EXPO_PUBLIC_ENTERPRISE_ACTOR_ID: "user_prod_admin",
        EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "tenant_prod",
        NODE_ENV: "production"
      })
    ).rejects.toThrow("production_api_base_url_must_not_use_local_or_demo_origin");
  });

  it("fails closed before import instead of using example or staging production API origins", async () => {
    await expect(
      loadAppConfig({
        EXPO_PUBLIC_API_BASE_URL: "https://api.digentra.example",
        EXPO_PUBLIC_ENTERPRISE_ACTOR_ID: "user_prod_admin",
        EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "tenant_prod",
        NODE_ENV: "production"
      })
    ).rejects.toThrow("production_api_base_url_must_not_use_local_or_demo_origin");

    await expect(
      loadAppConfig({
        EXPO_PUBLIC_API_BASE_URL: "https://staging-api.classroom.digentra.co",
        EXPO_PUBLIC_ENTERPRISE_ACTOR_ID: "user_prod_admin",
        EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "tenant_prod",
        NODE_ENV: "production"
      })
    ).rejects.toThrow("production_api_base_url_must_not_use_local_or_demo_origin");
  });

  it("treats APP_ENV production as strict production API config", async () => {
    await expect(
      loadAppConfig({
        APP_ENV: "production",
        EXPO_PUBLIC_API_BASE_URL: "",
        EXPO_PUBLIC_ENTERPRISE_ACTOR_ID: "",
        EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "",
        NODE_ENV: "test"
      })
    ).rejects.toThrow("Enterprise production API base URL is required");
  });

  it("allows production API config when APP_ENV is production and NODE_ENV is test", async () => {
    const config = await loadAppConfig({
      APP_ENV: "production",
      EXPO_PUBLIC_API_BASE_URL: productionApiBaseUrl,
      EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: productionClerkPublishableKey,
      EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL: productionSsoHandoffUrl,
      EXPO_PUBLIC_ENTERPRISE_ACTOR_ID: "user_prod_admin",
      EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "tenant_prod",
      NODE_ENV: "test"
    });

    expect(config.API_BASE_URL).toBe(productionApiBaseUrl);
    expect(config.CLERK_PUBLISHABLE_KEY).toBe(productionClerkPublishableKey);
    expect(config.ENTERPRISE_SSO_HANDOFF_URL).toBe(productionSsoHandoffUrl);
  });

  it("fails closed before import when the production Clerk publishable key is missing or not live", async () => {
    await expect(
      loadAppConfig({
        EXPO_PUBLIC_API_BASE_URL: productionApiBaseUrl,
        EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: "",
        EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL: productionSsoHandoffUrl,
        EXPO_PUBLIC_ENTERPRISE_ACTOR_ID: "user_prod_admin",
        EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "tenant_prod",
        NODE_ENV: "production"
      })
    ).rejects.toThrow("Enterprise production Clerk publishable key is required");

    await expect(
      loadAppConfig({
        EXPO_PUBLIC_API_BASE_URL: productionApiBaseUrl,
        EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_test_digentra_classroom_1234567890",
        EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL: productionSsoHandoffUrl,
        EXPO_PUBLIC_ENTERPRISE_ACTOR_ID: "user_prod_admin",
        EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "tenant_prod",
        NODE_ENV: "production"
      })
    ).rejects.toThrow("Enterprise production Clerk publishable key is required");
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

  it("prefers the injected runtime API override for local web preview E2E", async () => {
    vi.stubGlobal("window", {
      __DIGENTRA_RUNTIME_API_BASE_URL: "http://127.0.0.1:61777",
      location: {
        hostname: "127.0.0.1",
        search: "?apiBaseUrl=http%3A%2F%2F127.0.0.1%3A55432"
      }
    });

    const config = await loadAppConfig({
      EXPO_PUBLIC_API_BASE_URL: "http://localhost:8787",
      EXPO_PUBLIC_ENTERPRISE_ACTOR_ID: "",
      EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "",
      NODE_ENV: "development"
    });

    expect(config.API_BASE_URL).toBe("http://127.0.0.1:61777");
  });

  it("does not allow runtime API overrides to replace strict production API config", async () => {
    vi.stubGlobal("window", {
      __DIGENTRA_RUNTIME_API_BASE_URL: "http://127.0.0.1:55432",
      location: {
        hostname: "127.0.0.1",
        search: "?apiBaseUrl=http%3A%2F%2F127.0.0.1%3A55432"
      }
    });

    await expect(
      loadAppConfig({
        EXPO_PUBLIC_API_BASE_URL: "",
        EXPO_PUBLIC_ENTERPRISE_ACTOR_ID: "",
        EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "",
        NODE_ENV: "production"
      })
    ).rejects.toThrow("Enterprise production API base URL is required");
  });
});
