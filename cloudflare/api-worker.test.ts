import { afterEach, describe, expect, it, vi } from "vitest";
import apiWorker from "./api-worker";

const env = {
  ALLOWED_ORIGINS: "https://app.digentra.example,https://admin.digentra.example",
  API_WORKER_ALLOWED_HOSTS: "api.digentra.example",
  API_WORKER_DEPLOYMENT_ID: "api-worker-preview-sha",
  API_WORKER_FRAME_ANCESTORS: "'none'",
  API_WORKER_HSTS_MAX_AGE: "63072000",
  API_WORKER_RELEASE_CHANNEL: "production",
  API_WORKER_SECURITY_POLICY_ID: "digentra-cloudflare-enterprise-security-2026-06-19",
  APP_ENV: "production",
  DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "true",
  HYPERDRIVE: {
    connectionString: "postgres://hyperdrive.internal/digentra_classroom"
  },
  REQUIRE_HYPERDRIVE: "true"
};

function context() {
  return {
    passThroughOnException: vi.fn(),
    props: {},
    waitUntil: vi.fn()
  };
}

describe("Cloudflare API Worker", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("serves the first migrated read-only health endpoint with enterprise headers", async () => {
    const executionContext = context();
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/health", {
        headers: {
          Origin: "https://app.digentra.example"
        }
      }),
      env,
      executionContext
    );

    await expect(response.json()).resolves.toEqual({
      edge: "cloudflare-workers",
      hyperdriveConfigured: true,
      ok: true,
      releaseChannel: "production",
      runtime: "cloudflare-workers",
      service: "digentra-classroom-api",
      tenantDataQueryCache: "disabled"
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe(
      "https://app.digentra.example"
    );
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
    expect(response.headers.get("Content-Security-Policy")).toContain("object-src 'none'");
    expect(response.headers.get("Strict-Transport-Security")).toContain("includeSubDomains");
    expect(response.headers.get("X-Digentra-Edge")).toBe("cloudflare-workers");
    expect(response.headers.get("X-Digentra-Edge-Deployment")).toBe("api-worker-preview-sha");
    expect(response.headers.get("X-Digentra-Request-Id")).toBeTruthy();
    expect(executionContext.waitUntil).toHaveBeenCalledOnce();
  });

  it("rejects hosts outside the API Worker allowlist", async () => {
    const response = await apiWorker.fetch(
      new Request("https://evil.digentra.example/api/enterprise/health"),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "host_not_allowed",
      success: false
    });
    expect(response.status).toBe(421);
  });

  it("fails closed when a raw database URL is accidentally bound to the Worker", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/health"),
      {
        ...env,
        DATABASE_URL: "postgres://must-not-be-in-worker-env"
      },
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "forbidden_worker_secret_binding",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("requires Hyperdrive for production readiness without exposing the connection string", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/readyz"),
      {
        ...env,
        HYPERDRIVE: undefined
      },
      context()
    );
    const body = await response.json();

    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      ok: false,
      service: "digentra-classroom-api"
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(response.status).toBe(503);
  });

  it("keeps tenant-scoped Hyperdrive query caching fail-closed", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/readyz"),
      {
        ...env,
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      },
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      ok: false,
      service: "digentra-classroom-api"
    });
    expect(response.status).toBe(503);
  });
});
