import { afterEach, describe, expect, it, vi } from "vitest";

const originalFetch = globalThis.fetch;
const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, "window");
const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, "document");
const originalNodeEnv = process.env.NODE_ENV;
const originalExpoPublicApiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
const originalExpoPublicClerkPublishableKey = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY;
const originalExpoPublicMobileAppVariant = process.env.EXPO_PUBLIC_MOBILE_APP_VARIANT;
const originalExpoPublicSessionKeychainService =
  process.env.EXPO_PUBLIC_ENTERPRISE_SESSION_KEYCHAIN_SERVICE;
const originalExpoPublicSsoHandoffUrl = process.env.EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL;
const developmentSessionKeychainService = "digentra.enterprise.session.development.v1";
const productionSessionKeychainService = "digentra.enterprise.session.production.v1";

function createSecureStoreMock(initial: Record<string, string> = {}) {
  const storage = new Map(Object.entries(initial));
  const options = new Map<string, unknown>();

  return {
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: "WHEN_UNLOCKED_THIS_DEVICE_ONLY",
    deleteItemAsync: vi.fn(async (key: string, option?: unknown) => {
      options.set(key, option);
      storage.delete(key);
    }),
    getItemAsync: vi.fn(async (key: string, option?: unknown) => {
      options.set(key, option);
      return storage.get(key) ?? null;
    }),
    isAvailableAsync: vi.fn(async () => true),
    options,
    setItemAsync: vi.fn(async (key: string, value: string, option?: unknown) => {
      options.set(key, option);
      storage.set(key, value);
    }),
    storage
  };
}

function installWindowStorage() {
  const storage = new Map<string, string>();

  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        removeItem: (key: string) => {
          storage.delete(key);
        },
        setItem: (key: string, value: string) => {
          storage.set(key, value);
        }
      },
      location: {
        hostname: "localhost"
      }
    },
    writable: true
  });
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: {},
    writable: true
  });
}

function restoreWindow() {
  if (originalWindowDescriptor) {
    Object.defineProperty(globalThis, "window", originalWindowDescriptor);
    return;
  }

  Reflect.deleteProperty(globalThis, "window");
}

function restoreDocument() {
  if (originalDocumentDescriptor) {
    Object.defineProperty(globalThis, "document", originalDocumentDescriptor);
    return;
  }

  Reflect.deleteProperty(globalThis, "document");
}

function enableProductionRuntimeConfig() {
  process.env.NODE_ENV = "production";
  process.env.EXPO_PUBLIC_API_BASE_URL = "https://api.classroom.digentra.co";
  process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY = "pk_live_digentra_classroom_1234567890";
  process.env.EXPO_PUBLIC_ENTERPRISE_SESSION_KEYCHAIN_SERVICE =
    productionSessionKeychainService;
  process.env.EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL = "https://sso.classroom.digentra.co/start";
  process.env.EXPO_PUBLIC_MOBILE_APP_VARIANT = "production";
}

describe("enterprise API runtime", () => {
  afterEach(() => {
    globalThis.fetch = originalFetch;
    process.env.NODE_ENV = originalNodeEnv;
    if (originalExpoPublicApiBaseUrl === undefined) {
      delete process.env.EXPO_PUBLIC_API_BASE_URL;
    } else {
      process.env.EXPO_PUBLIC_API_BASE_URL = originalExpoPublicApiBaseUrl;
    }
    if (originalExpoPublicSsoHandoffUrl === undefined) {
      delete process.env.EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL;
    } else {
      process.env.EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL = originalExpoPublicSsoHandoffUrl;
    }
    if (originalExpoPublicClerkPublishableKey === undefined) {
      delete process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY;
    } else {
      process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY = originalExpoPublicClerkPublishableKey;
    }
    if (originalExpoPublicMobileAppVariant === undefined) {
      delete process.env.EXPO_PUBLIC_MOBILE_APP_VARIANT;
    } else {
      process.env.EXPO_PUBLIC_MOBILE_APP_VARIANT = originalExpoPublicMobileAppVariant;
    }
    if (originalExpoPublicSessionKeychainService === undefined) {
      delete process.env.EXPO_PUBLIC_ENTERPRISE_SESSION_KEYCHAIN_SERVICE;
    } else {
      process.env.EXPO_PUBLIC_ENTERPRISE_SESSION_KEYCHAIN_SERVICE =
        originalExpoPublicSessionKeychainService;
    }
    restoreWindow();
    restoreDocument();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("bootstraps a demo session and retries session-required enterprise requests", async () => {
    installWindowStorage();
    vi.resetModules();
    const runtime = await import("./enterpriseApiRuntime");
    const requests: { credentials?: RequestCredentials; headers: Headers; url: string }[] = [];

    globalThis.fetch = vi.fn(async (url, init) => {
      requests.push({
        credentials: init?.credentials,
        headers: new Headers(init?.headers),
        url: String(url)
      });

      if (requests.length === 1) {
        return Response.json(
          {
            error: "Enterprise session is required.",
            success: false
          },
          { status: 401 }
        );
      }

      return Response.json({ success: true }, { status: 200 });
    }) as typeof globalThis.fetch;

    runtime.configureEnterpriseSessionBootstrap(async () => {
      runtime.persistRuntimeEnterpriseSessionId("session_bootstrap");
      runtime.persistRuntimeEnterpriseSessionToken("token_bootstrap");
      return "session_bootstrap";
    });

    const response = await runtime.enterpriseFetch("http://127.0.0.1:8787/api/enterprise/snapshot", {
      headers: runtime.enterpriseHeaders(true)
    });

    expect(response.status).toBe(200);
    expect(requests).toHaveLength(2);
    expect(requests[0].headers.get("x-digentra-session-id")).toBeNull();
    expect(requests[1].headers.get("x-digentra-session-id")).toBe("session_bootstrap");
    expect(requests[1].headers.get("x-digentra-session-token")).toBeNull();
    expect(requests.every((request) => request.credentials === "include")).toBe(true);
    expect(window.localStorage.getItem("digentra.enterprise.sessionId")).toBe("session_bootstrap");
    expect(window.localStorage.getItem("digentra.enterprise.sessionToken")).toBeNull();
  });

  it("coalesces parallel session-required retries onto one bootstrapped session", async () => {
    installWindowStorage();
    vi.resetModules();
    const runtime = await import("./enterpriseApiRuntime");
    const requests: { credentials?: RequestCredentials; headers: Headers; url: string }[] = [];
    const bootstrap = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      runtime.persistRuntimeEnterpriseSessionId("session_parallel_bootstrap");
      runtime.persistRuntimeEnterpriseSessionToken("token_parallel_bootstrap");
      return "session_parallel_bootstrap";
    });

    globalThis.fetch = vi.fn(async (url, init) => {
      const headers = new Headers(init?.headers);
      requests.push({
        credentials: init?.credentials,
        headers,
        url: String(url)
      });

      if (!headers.get("x-digentra-session-id")) {
        return Response.json(
          {
            error: "Enterprise session is required.",
            success: false
          },
          { status: 401 }
        );
      }

      return Response.json({ success: true }, { status: 200 });
    }) as typeof globalThis.fetch;
    runtime.configureEnterpriseSessionBootstrap(bootstrap);

    const responses = await Promise.all([
      runtime.enterpriseFetch("http://127.0.0.1:8787/api/enterprise/snapshot", {
        headers: runtime.enterpriseHeaders(true)
      }),
      runtime.enterpriseFetch("http://127.0.0.1:8787/api/enterprise/analytics", {
        headers: runtime.enterpriseHeaders(true)
      })
    ]);

    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    expect(bootstrap).toHaveBeenCalledTimes(1);
    expect(requests).toHaveLength(4);
    expect(requests.slice(0, 2).every((request) => !request.headers.get("x-digentra-session-id"))).toBe(
      true
    );
    expect(
      requests
        .slice(2)
        .every((request) => request.headers.get("x-digentra-session-id") === "session_parallel_bootstrap")
    ).toBe(true);
    expect(
      requests
        .slice(2)
        .every((request) => request.headers.get("x-digentra-session-token") === null)
    ).toBe(true);
    expect(requests.every((request) => request.credentials === "include")).toBe(true);
  });

  it("bootstraps from structured session-required API errors", async () => {
    installWindowStorage();
    vi.resetModules();
    const runtime = await import("./enterpriseApiRuntime");

    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json(
          {
            success: false,
            errorInfo: {
              code: "unauthorized",
              message: "Enterprise session is required.",
              requestId: "req_session",
              status: 401
            }
          },
          { status: 401 }
        )
      )
      .mockResolvedValueOnce(Response.json({ success: true }, { status: 200 })) as typeof globalThis.fetch;

    runtime.configureEnterpriseSessionBootstrap(async () => {
      runtime.persistRuntimeEnterpriseSessionId("session_structured");
      runtime.persistRuntimeEnterpriseSessionToken("token_structured");
      return "session_structured";
    });

    const response = await runtime.enterpriseFetch("http://127.0.0.1:8787/api/enterprise/snapshot", {
      headers: runtime.enterpriseHeaders(true)
    });

    expect(response.status).toBe(200);
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
  });

  it("does not bootstrap for unrelated unauthorized responses", async () => {
    installWindowStorage();
    vi.resetModules();
    const runtime = await import("./enterpriseApiRuntime");
    const bootstrap = vi.fn(async () => {
      runtime.persistRuntimeEnterpriseSessionId("session_should_not_be_used");
      return "session_should_not_be_used";
    });

    globalThis.fetch = vi.fn(async () =>
      Response.json(
        {
          error: "Forbidden.",
          success: false
        },
        { status: 401 }
      )
    ) as typeof globalThis.fetch;
    runtime.configureEnterpriseSessionBootstrap(bootstrap);

    const response = await runtime.enterpriseFetch("http://127.0.0.1:8787/api/enterprise/snapshot", {
      headers: runtime.enterpriseHeaders(true)
    });

    expect(response.status).toBe(401);
    expect(bootstrap).not.toHaveBeenCalled();
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it("does not bootstrap demo sessions in production mobile releases", async () => {
    enableProductionRuntimeConfig();
    installWindowStorage();
    vi.resetModules();
    const runtime = await import("./enterpriseApiRuntime");
    const bootstrap = vi.fn(async () => {
      runtime.persistRuntimeEnterpriseSessionId("session_forbidden");
      return "session_forbidden";
    });

    globalThis.fetch = vi.fn(async () =>
      Response.json(
        {
          errorInfo: {
            message: "Enterprise session is required.",
            status: 401
          },
          success: false
        },
        { status: 401 }
      )
    ) as typeof globalThis.fetch;
    runtime.configureEnterpriseSessionBootstrap(bootstrap);

    const response = await runtime.enterpriseFetch("https://api.classroom.digentra.co/api/enterprise/snapshot", {
      headers: runtime.enterpriseHeaders(true)
    });

    expect(response.status).toBe(401);
    expect(bootstrap).not.toHaveBeenCalled();
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it("fails closed before sending non-HTTPS production enterprise requests", async () => {
    enableProductionRuntimeConfig();
    restoreWindow();
    restoreDocument();
    vi.resetModules();
    const runtime = await import("./enterpriseApiRuntime");
    globalThis.fetch = vi.fn(async () =>
      Response.json({ success: true }, { status: 200 })
    ) as typeof globalThis.fetch;

    await expect(
      runtime.enterpriseFetch("http://api.classroom.digentra.co/api/enterprise/snapshot", {
        headers: runtime.enterpriseHeaders(true)
      })
    ).rejects.toThrow("production enterprise requests must use HTTPS");

    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("allows non-HTTPS enterprise requests only for local production web previews", async () => {
    enableProductionRuntimeConfig();
    installWindowStorage();
    vi.resetModules();
    const runtime = await import("./enterpriseApiRuntime");
    globalThis.fetch = vi.fn(async () =>
      Response.json({ success: true }, { status: 200 })
    ) as typeof globalThis.fetch;

    const response = await runtime.enterpriseFetch("http://127.0.0.1:8787/api/enterprise/snapshot", {
      headers: runtime.enterpriseHeaders(true)
    });

    expect(response.status).toBe(200);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it("clears stale runtime sessions when production rejects an expired enterprise session", async () => {
    enableProductionRuntimeConfig();
    installWindowStorage();
    window.localStorage.setItem("digentra.enterprise.sessionId", "session_expired");
    window.localStorage.setItem("digentra.enterprise.sessionToken", "token_expired");
    vi.resetModules();
    const runtime = await import("./enterpriseApiRuntime");
    const bootstrap = vi.fn(async () => {
      runtime.persistRuntimeEnterpriseSessionId("session_forbidden");
      return "session_forbidden";
    });

    globalThis.fetch = vi.fn(async () =>
      Response.json(
        {
          errorInfo: {
            message: "Enterprise session is not active.",
            status: 401
          },
          success: false
        },
        { status: 401 }
      )
    ) as typeof globalThis.fetch;
    runtime.configureEnterpriseSessionBootstrap(bootstrap);

    const response = await runtime.enterpriseFetch("https://api.classroom.digentra.co/api/enterprise/snapshot", {
      headers: runtime.enterpriseHeaders(true)
    });

    expect(response.status).toBe(401);
    expect(bootstrap).not.toHaveBeenCalled();
    expect(window.localStorage.getItem("digentra.enterprise.sessionId")).toBeNull();
    expect(window.localStorage.getItem("digentra.enterprise.sessionToken")).toBeNull();
    expect(new Headers(runtime.enterpriseHeaders()).get("x-digentra-session-id")).toBeNull();
    expect(new Headers(runtime.enterpriseHeaders()).get("x-digentra-session-token")).toBeNull();
  });

  it("clears stale mobile sessions when production requires high-risk recovery", async () => {
    enableProductionRuntimeConfig();
    installWindowStorage();
    window.localStorage.setItem("digentra.enterprise.sessionId", "session_policy_exception_expired");
    window.localStorage.setItem("digentra.enterprise.sessionToken", "token_policy_exception_expired");
    window.localStorage.setItem("digentra.enterprise.actorId", "teacher_expired");
    vi.resetModules();
    const runtime = await import("./enterpriseApiRuntime");
    const bootstrap = vi.fn(async () => {
      runtime.persistRuntimeEnterpriseSessionId("session_forbidden");
      return "session_forbidden";
    });

    globalThis.fetch = vi.fn(async () =>
      Response.json(
        {
          errorInfo: {
            message: "High-risk enterprise session recovery required; policy exception expired.",
            status: 401
          },
          success: false
        },
        { status: 401 }
      )
    ) as typeof globalThis.fetch;
    runtime.configureEnterpriseSessionBootstrap(bootstrap);

    const response = await runtime.enterpriseFetch("https://api.classroom.digentra.co/api/enterprise/snapshot", {
      headers: runtime.enterpriseHeaders(true)
    });

    expect(response.status).toBe(401);
    expect(bootstrap).not.toHaveBeenCalled();
    expect(window.localStorage.getItem("digentra.enterprise.sessionId")).toBeNull();
    expect(window.localStorage.getItem("digentra.enterprise.sessionToken")).toBeNull();
    expect(window.localStorage.getItem("digentra.enterprise.actorId")).toBeNull();
    expect(new Headers(runtime.enterpriseHeaders()).get("x-digentra-session-id")).toBeNull();
    expect(new Headers(runtime.enterpriseHeaders()).get("x-digentra-session-token")).toBeNull();
  });

  it("keeps runtime sessions in memory when native storage is unavailable", async () => {
    restoreWindow();
    restoreDocument();
    vi.resetModules();
    const runtime = await import("./enterpriseApiRuntime");

    expect(() => runtime.persistRuntimeEnterpriseSessionId("session_native_memory")).not.toThrow();
    expect(() => runtime.persistRuntimeEnterpriseSessionToken("token_native_memory")).not.toThrow();
    expect(new Headers(runtime.enterpriseHeaders()).get("x-digentra-session-id")).toBe(
      "session_native_memory"
    );
    expect(new Headers(runtime.enterpriseHeaders()).get("x-digentra-session-token")).toBe(
      "token_native_memory"
    );
  });

  it("rejects malformed native runtime session header values before persistence", async () => {
    restoreWindow();
    restoreDocument();
    vi.resetModules();
    const runtime = await import("./enterpriseApiRuntime");
    const secureStore = createSecureStoreMock();
    runtime.configureRuntimeEnterpriseSecureSessionStorageForTests(secureStore);

    runtime.persistRuntimeEnterpriseSessionId("session native whitespace");
    runtime.persistRuntimeEnterpriseSessionToken("token\nnative");
    await runtime.flushRuntimeEnterpriseSecureSessionStorageWrites();

    const headers = new Headers(runtime.enterpriseHeaders(true));

    expect(headers.get("x-digentra-session-id")).toBeNull();
    expect(headers.get("x-digentra-session-token")).toBeNull();
    expect(secureStore.storage.has("digentra.enterprise.sessionId")).toBe(false);
    expect(secureStore.storage.has("digentra.enterprise.sessionToken")).toBe(false);
    expect(secureStore.setItemAsync).not.toHaveBeenCalled();
    expect(secureStore.deleteItemAsync).toHaveBeenCalledWith(
      "digentra.enterprise.sessionId",
      expect.objectContaining({
        keychainService: developmentSessionKeychainService
      })
    );
    expect(secureStore.deleteItemAsync).toHaveBeenCalledWith(
      "digentra.enterprise.sessionToken",
      expect.objectContaining({
        keychainService: developmentSessionKeychainService
      })
    );
  });

  it("does not persist bearer session tokens in browser localStorage", async () => {
    installWindowStorage();
    vi.resetModules();
    const runtime = await import("./enterpriseApiRuntime");

    runtime.persistRuntimeEnterpriseSessionId("session_browser");
    runtime.persistRuntimeEnterpriseSessionToken("token_browser_sensitive");

    expect(window.localStorage.getItem("digentra.enterprise.sessionId")).toBe("session_browser");
    expect(window.localStorage.getItem("digentra.enterprise.sessionToken")).toBeNull();
    const headers = new Headers(runtime.enterpriseHeaders());
    expect(headers.get("x-digentra-client-platform")).toBeNull();
    expect(headers.get("x-digentra-session-token")).toBeNull();
  });

  it("drops malformed browser stored session ids before enterprise headers", async () => {
    installWindowStorage();
    window.localStorage.setItem("digentra.enterprise.sessionId", "session browser whitespace");
    vi.resetModules();
    const runtime = await import("./enterpriseApiRuntime");

    const headers = new Headers(runtime.enterpriseHeaders(true));

    expect(headers.get("x-digentra-session-id")).toBeNull();
    expect(headers.get("x-digentra-session-token")).toBeNull();
    expect(window.localStorage.getItem("digentra.enterprise.sessionId")).toBeNull();
  });

  it("persists native runtime session secrets in Expo SecureStore", async () => {
    restoreWindow();
    restoreDocument();
    vi.resetModules();
    const runtime = await import("./enterpriseApiRuntime");
    const secureStore = createSecureStoreMock();
    runtime.configureRuntimeEnterpriseSecureSessionStorageForTests(secureStore);

    runtime.persistRuntimeEnterpriseSessionId("session_secure_store");
    runtime.persistRuntimeEnterpriseSessionToken("token_secure_store");
    await runtime.flushRuntimeEnterpriseSecureSessionStorageWrites();

    expect(secureStore.isAvailableAsync).toHaveBeenCalled();
    expect(secureStore.storage.get("digentra.enterprise.sessionId")).toBe("session_secure_store");
    expect(secureStore.storage.get("digentra.enterprise.sessionToken")).toBe("token_secure_store");
    expect(secureStore.setItemAsync).toHaveBeenCalledWith(
      "digentra.enterprise.sessionToken",
      "token_secure_store",
      expect.objectContaining({
        keychainAccessible: "WHEN_UNLOCKED_THIS_DEVICE_ONLY",
        keychainService: developmentSessionKeychainService
      })
    );
  });

  it("sends the native client selector before any session exists", async () => {
    restoreWindow();
    restoreDocument();
    vi.resetModules();
    const runtime = await import("./enterpriseApiRuntime");

    const headers = new Headers(
      runtime.enterpriseHeaders(true, { includeSession: false })
    );

    expect(headers.get("x-digentra-client-platform")).toBe("native");
    expect(headers.get("x-digentra-session-id")).toBeNull();
    expect(headers.get("x-digentra-session-token")).toBeNull();
  });

  it("restores runtime sessions from native SecureStore before enterprise requests", async () => {
    restoreWindow();
    restoreDocument();
    vi.resetModules();
    const runtime = await import("./enterpriseApiRuntime");
    const secureStore = createSecureStoreMock({
      "digentra.enterprise.sessionId": "session_restored_native",
      "digentra.enterprise.sessionToken": "token_restored_native"
    });
    runtime.configureRuntimeEnterpriseSecureSessionStorageForTests(secureStore);

    const result = await runtime.restoreRuntimeEnterpriseSecureSessionStorage();
    const headers = new Headers(runtime.enterpriseHeaders(true));

    expect(result).toMatchObject({
      restoredSessionId: true,
      restoredSessionToken: true,
      storage: "expo-secure-store"
    });
    expect(headers.get("x-digentra-session-id")).toBe("session_restored_native");
    expect(headers.get("x-digentra-session-token")).toBe("token_restored_native");
    expect(headers.get("x-digentra-client-platform")).toBe("native");
    expect(secureStore.getItemAsync).toHaveBeenCalledWith(
      "digentra.enterprise.sessionToken",
      expect.objectContaining({
        keychainService: developmentSessionKeychainService
      })
    );
  });

  it("deletes malformed native SecureStore session secrets before headers", async () => {
    restoreWindow();
    restoreDocument();
    vi.resetModules();
    const runtime = await import("./enterpriseApiRuntime");
    const secureStore = createSecureStoreMock({
      "digentra.enterprise.sessionId": "session restored whitespace",
      "digentra.enterprise.sessionToken": "token\trestored"
    });
    runtime.configureRuntimeEnterpriseSecureSessionStorageForTests(secureStore);

    const result = await runtime.restoreRuntimeEnterpriseSecureSessionStorage();
    await runtime.flushRuntimeEnterpriseSecureSessionStorageWrites();
    const headers = new Headers(runtime.enterpriseHeaders(true));

    expect(result).toMatchObject({
      restoredSessionId: false,
      restoredSessionToken: false,
      storage: "expo-secure-store"
    });
    expect(headers.get("x-digentra-session-id")).toBeNull();
    expect(headers.get("x-digentra-session-token")).toBeNull();
    expect(secureStore.storage.has("digentra.enterprise.sessionId")).toBe(false);
    expect(secureStore.storage.has("digentra.enterprise.sessionToken")).toBe(false);
    expect(secureStore.deleteItemAsync).toHaveBeenCalledWith(
      "digentra.enterprise.sessionId",
      expect.objectContaining({
        keychainService: developmentSessionKeychainService
      })
    );
    expect(secureStore.deleteItemAsync).toHaveBeenCalledWith(
      "digentra.enterprise.sessionToken",
      expect.objectContaining({
        keychainService: developmentSessionKeychainService
      })
    );
  });

  it("deletes rejected native SecureStore session tokens during high-risk recovery", async () => {
    enableProductionRuntimeConfig();
    restoreWindow();
    restoreDocument();
    vi.resetModules();
    const runtime = await import("./enterpriseApiRuntime");
    const secureStore = createSecureStoreMock({
      "digentra.enterprise.sessionId": "session_rejected_native",
      "digentra.enterprise.sessionToken": "token_rejected_native"
    });
    runtime.configureRuntimeEnterpriseSecureSessionStorageForTests(secureStore);
    await runtime.restoreRuntimeEnterpriseSecureSessionStorage();

    globalThis.fetch = vi.fn(async () =>
      Response.json(
        {
          errorInfo: {
            message: "High-risk enterprise session recovery required; policy exception expired.",
            status: 401
          },
          success: false
        },
        { status: 401 }
      )
    ) as typeof globalThis.fetch;

    const response = await runtime.enterpriseFetch("https://api.classroom.digentra.co/api/enterprise/snapshot", {
      headers: runtime.enterpriseHeaders(true)
    });
    await runtime.flushRuntimeEnterpriseSecureSessionStorageWrites();

    expect(response.status).toBe(401);
    expect(secureStore.storage.has("digentra.enterprise.sessionId")).toBe(false);
    expect(secureStore.storage.has("digentra.enterprise.sessionToken")).toBe(false);
    expect(secureStore.deleteItemAsync).toHaveBeenCalledWith(
      "digentra.enterprise.sessionToken",
      expect.objectContaining({
        keychainService: productionSessionKeychainService
      })
    );
  });

  it("persists the selected tenant account and sends it on enterprise headers", async () => {
    installWindowStorage();
    vi.resetModules();
    const runtime = await import("./enterpriseApiRuntime");

    await runtime.persistRuntimeEnterpriseTenantAccountSelection({
      tenantId: "tenant_enterprise_west",
      tenantName: "Enterprise West",
      primaryDomain: "west.example.edu",
      selectedAt: "2026-06-18T09:00:00.000Z",
      source: "operator"
    });

    const headers = new Headers(runtime.enterpriseHeaders(true));

    expect(headers.get("x-digentra-tenant-id")).toBe("tenant_enterprise_west");
    expect(window.localStorage.getItem("digentra.enterprise.tenantAccount.v1")).toContain(
      "tenant_enterprise_west"
    );
  });

  it("persists the selected SSO actor and sends it on enterprise headers", async () => {
    installWindowStorage();
    vi.resetModules();
    const runtime = await import("./enterpriseApiRuntime");

    runtime.persistRuntimeEnterpriseActorId("teacher_sso_001");

    const headers = new Headers(runtime.enterpriseHeaders(true));

    expect(headers.get("x-digentra-user-id")).toBe("teacher_sso_001");
    expect(window.localStorage.getItem("digentra.enterprise.actorId")).toBe("teacher_sso_001");
  });

  it("ignores malformed persisted tenant accounts and keeps the configured tenant header", async () => {
    installWindowStorage();
    window.localStorage.setItem(
      "digentra.enterprise.tenantAccount.v1",
      JSON.stringify({
        tenantId: "../../tenant",
        tenantName: "Bad Tenant",
        primaryDomain: "bad.example"
      })
    );
    vi.resetModules();
    const runtime = await import("./enterpriseApiRuntime");

    const headers = new Headers(runtime.enterpriseHeaders(true));

    expect(headers.get("x-digentra-tenant-id")).toBe("tenant_northview");
  });
});
