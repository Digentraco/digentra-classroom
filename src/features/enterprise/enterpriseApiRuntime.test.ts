import { afterEach, describe, expect, it, vi } from "vitest";

const originalFetch = globalThis.fetch;
const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, "window");
const originalNodeEnv = process.env.NODE_ENV;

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
}

function restoreWindow() {
  if (originalWindowDescriptor) {
    Object.defineProperty(globalThis, "window", originalWindowDescriptor);
    return;
  }

  Reflect.deleteProperty(globalThis, "window");
}

describe("enterprise API runtime", () => {
  afterEach(() => {
    globalThis.fetch = originalFetch;
    process.env.NODE_ENV = originalNodeEnv;
    restoreWindow();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("bootstraps a demo session and retries session-required enterprise requests", async () => {
    installWindowStorage();
    vi.resetModules();
    const runtime = await import("./enterpriseApiRuntime");
    const requests: { headers: Headers; url: string }[] = [];

    globalThis.fetch = vi.fn(async (url, init) => {
      requests.push({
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
      return "session_bootstrap";
    });

    const response = await runtime.enterpriseFetch("http://127.0.0.1:8787/api/enterprise/snapshot", {
      headers: runtime.enterpriseHeaders(true)
    });

    expect(response.status).toBe(200);
    expect(requests).toHaveLength(2);
    expect(requests[0].headers.get("x-digentra-session-id")).toBeNull();
    expect(requests[1].headers.get("x-digentra-session-id")).toBe("session_bootstrap");
    expect(window.localStorage.getItem("digentra.enterprise.sessionId")).toBe("session_bootstrap");
  });

  it("coalesces parallel session-required retries onto one bootstrapped session", async () => {
    installWindowStorage();
    vi.resetModules();
    const runtime = await import("./enterpriseApiRuntime");
    const requests: { headers: Headers; url: string }[] = [];
    const bootstrap = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      runtime.persistRuntimeEnterpriseSessionId("session_parallel_bootstrap");
      return "session_parallel_bootstrap";
    });

    globalThis.fetch = vi.fn(async (url, init) => {
      const headers = new Headers(init?.headers);
      requests.push({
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
    process.env.NODE_ENV = "production";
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

    const response = await runtime.enterpriseFetch("https://api.digentra.example/api/enterprise/snapshot", {
      headers: runtime.enterpriseHeaders(true)
    });

    expect(response.status).toBe(401);
    expect(bootstrap).not.toHaveBeenCalled();
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it("clears stale runtime sessions when production rejects an expired enterprise session", async () => {
    process.env.NODE_ENV = "production";
    installWindowStorage();
    window.localStorage.setItem("digentra.enterprise.sessionId", "session_expired");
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

    const response = await runtime.enterpriseFetch("https://api.digentra.example/api/enterprise/snapshot", {
      headers: runtime.enterpriseHeaders(true)
    });

    expect(response.status).toBe(401);
    expect(bootstrap).not.toHaveBeenCalled();
    expect(window.localStorage.getItem("digentra.enterprise.sessionId")).toBeNull();
    expect(new Headers(runtime.enterpriseHeaders()).get("x-digentra-session-id")).toBeNull();
  });

  it("clears stale mobile sessions when production requires high-risk recovery", async () => {
    process.env.NODE_ENV = "production";
    installWindowStorage();
    window.localStorage.setItem("digentra.enterprise.sessionId", "session_policy_exception_expired");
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

    const response = await runtime.enterpriseFetch("https://api.digentra.example/api/enterprise/snapshot", {
      headers: runtime.enterpriseHeaders(true)
    });

    expect(response.status).toBe(401);
    expect(bootstrap).not.toHaveBeenCalled();
    expect(window.localStorage.getItem("digentra.enterprise.sessionId")).toBeNull();
    expect(window.localStorage.getItem("digentra.enterprise.actorId")).toBeNull();
    expect(new Headers(runtime.enterpriseHeaders()).get("x-digentra-session-id")).toBeNull();
  });

  it("keeps runtime sessions in memory when native storage is unavailable", async () => {
    restoreWindow();
    vi.resetModules();
    const runtime = await import("./enterpriseApiRuntime");

    expect(() => runtime.persistRuntimeEnterpriseSessionId("session_native_memory")).not.toThrow();
    expect(new Headers(runtime.enterpriseHeaders()).get("x-digentra-session-id")).toBe(
      "session_native_memory"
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
