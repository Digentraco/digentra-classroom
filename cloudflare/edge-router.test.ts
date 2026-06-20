import { describe, expect, it, vi, afterEach } from "vitest";
import edgeRouter from "./edge-router";

const env = {
  ALLOWED_ORIGINS: "https://app.digentra.example,https://admin.digentra.example",
  API_ORIGIN: "https://api-origin.digentra.example",
  APP_ENV: "production",
  EDGE_ALLOWED_HOSTS: "app.digentra.example,admin.digentra.example",
  EDGE_DEPLOYMENT_ID: "git_sha_preview",
  EDGE_FRAME_ANCESTORS: "'none'",
  EDGE_HSTS_MAX_AGE: "63072000",
  EDGE_RELEASE_CHANNEL: "production",
  EDGE_SECURITY_POLICY_ID: "digentra-cloudflare-enterprise-security-2026-06-19",
  REQUIRE_TENANT_HEADER: "true",
  WEB_ORIGIN: "https://web-origin.digentra.example"
};

const context = {
  waitUntil: vi.fn()
};

describe("Cloudflare edge router", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("serves an edge health response without calling the origin", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const response = await edgeRouter.fetch(
      new Request("https://app.digentra.example/healthz"),
      env,
      context
    );

    await expect(response.json()).resolves.toEqual({
      edge: "cloudflare",
      ok: true,
      service: "digentra-classroom"
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Strict-Transport-Security")).toContain("includeSubDomains");
    expect(response.headers.get("X-Digentra-Edge-Security-Policy")).toBe(
      "digentra-cloudflare-enterprise-security-2026-06-19"
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects requests for hosts outside the Cloudflare route allowlist", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const response = await edgeRouter.fetch(
      new Request("https://unknown.digentra.example/healthz"),
      env,
      context
    );

    await expect(response.json()).resolves.toEqual({
      error: "host_not_allowed",
      success: false
    });
    expect(response.status).toBe(421);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("handles CORS preflight at the edge for approved origins", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const response = await edgeRouter.fetch(
      new Request("https://app.digentra.example/api/enterprise/snapshot", {
        headers: {
          "Access-Control-Request-Headers": "authorization,x-digentra-tenant-id",
          Origin: "https://app.digentra.example"
        },
        method: "OPTIONS"
      }),
      env,
      context
    );

    expect(response.status).toBe(204);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe(
      "https://app.digentra.example"
    );
    expect(response.headers.get("Access-Control-Allow-Headers")).toBe(
      "authorization,x-digentra-tenant-id"
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("requires a tenant header before proxying enterprise API traffic", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const response = await edgeRouter.fetch(
      new Request("https://app.digentra.example/api/enterprise/snapshot", {
        headers: {
          Origin: "https://app.digentra.example"
        }
      }),
      env,
      context
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("proxies enterprise API requests with edge and request tracing headers", async () => {
    const fetchMock = vi.fn(async (_request: Request) => new Response("ok", { status: 202 }));
    vi.stubGlobal("fetch", fetchMock);

    const response = await edgeRouter.fetch(
      new Request("https://app.digentra.example/api/enterprise/snapshot?view=full", {
        headers: {
          Origin: "https://app.digentra.example",
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context
    );
    const upstreamRequest = fetchMock.mock.calls[0][0];

    expect(response.status).toBe(202);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe(
      "https://app.digentra.example"
    );
    expect(response.headers.get("X-Digentra-Edge")).toBe("cloudflare");
    expect(response.headers.get("X-Digentra-Edge-Deployment")).toBe("git_sha_preview");
    expect(response.headers.get("X-Digentra-Edge-Release-Channel")).toBe("production");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Content-Security-Policy")).toBe("frame-ancestors 'none'");
    expect(response.headers.get("Origin-Agent-Cluster")).toBe("?1");
    expect(response.headers.get("X-Permitted-Cross-Domain-Policies")).toBe("none");
    expect(response.headers.get("X-Digentra-Request-Id")).toBe(
      upstreamRequest.headers.get("X-Digentra-Request-Id")
    );
    expect(upstreamRequest.url).toBe(
      "https://api-origin.digentra.example/api/enterprise/snapshot?view=full"
    );
    expect(upstreamRequest.headers.get("X-Digentra-Edge")).toBe("cloudflare");
    expect(upstreamRequest.headers.get("X-Digentra-Edge-Deployment")).toBe("git_sha_preview");
    expect(upstreamRequest.headers.get("X-Digentra-Edge-Release-Channel")).toBe("production");
    expect(upstreamRequest.headers.get("X-Digentra-Edge-Security-Policy")).toBe(
      "digentra-cloudflare-enterprise-security-2026-06-19"
    );
    expect(upstreamRequest.headers.get("X-Forwarded-Host")).toBe("app.digentra.example");
    expect(upstreamRequest.headers.get("X-Digentra-Tenant-Id")).toBe("tenant_northview");
  });

  it("requires a security policy id for production edge routing", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const missingPolicyEnv = Object.fromEntries(
      Object.entries(env).filter(([key]) => key !== "EDGE_SECURITY_POLICY_ID")
    ) as Omit<typeof env, "EDGE_SECURITY_POLICY_ID">;

    await expect(
      edgeRouter.fetch(
        new Request("https://app.digentra.example/healthz"),
        missingPolicyEnv,
        context
      )
    ).rejects.toThrow("EDGE_SECURITY_POLICY_ID is required for production edge routing.");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
