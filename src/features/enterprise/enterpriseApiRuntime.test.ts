import { afterEach, describe, expect, it, vi } from "vitest";

const originalFetch = globalThis.fetch;
const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, "window");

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
});
