import { afterEach, describe, expect, it, vi } from "vitest";
import type { QueryResultRow } from "pg";
import apiWorker, { createApiWorkerApp, type ApiWorkerBindings, type PostgresClientLike } from "./api-worker";
import { legacyIdToUuid } from "../server/db/legacyIds";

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
  ENABLE_WORKER_SERVICE_HEALTH_READ_MODEL: "false",
  HYPERDRIVE: {
    connectionString: "postgres://hyperdrive.internal/digentra_classroom"
  },
  REQUIRE_HYPERDRIVE: "true"
} satisfies ApiWorkerBindings;

type RecordedQuery = {
  text: string;
  values?: readonly unknown[];
};

function serviceHealthPreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_SERVICE_HEALTH_READ_MODEL: "true",
    ...overrides
  };
}

function fakePostgresClient(input: {
  failServiceHealthSelect?: boolean;
  rows?: QueryResultRow[];
} = {}) {
  const calls: RecordedQuery[] = [];
  const connect = vi.fn(async () => {});
  const end = vi.fn(async () => {});
  const query = vi.fn(
    async (text: string, values?: readonly unknown[]) => {
      calls.push({ text, values });

      if (
        input.failServiceHealthSelect &&
        text.includes("FROM enterprise_operational_records")
      ) {
        throw new Error("simulated service-health read-model failure");
      }

      return {
        rows: text.includes("FROM enterprise_operational_records")
          ? input.rows ?? []
          : []
      };
    }
  );
  const client: PostgresClientLike = {
    connect,
    end,
    query
  };

  return {
    calls,
    client,
    connect,
    end,
    query
  };
}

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

  it("keeps the service-health read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/service-health", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("still blocks production service-health reads when the feature flag is accidentally enabled before Worker auth migration", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/service-health", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      {
        ...env,
        ENABLE_WORKER_SERVICE_HEALTH_READ_MODEL: "true"
      },
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_read_model_auth_not_migrated",
      success: false
    });
    expect(response.status).toBe(503);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires an explicit tenant header before issuing service-health SQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/service-health"),
      serviceHealthPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(response.status).toBe(400);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("reads service-health through Hyperdrive with tenant RLS context and no tenant cache headers", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const fakeClient = fakePostgresClient({
      rows: [
        {
          external_key: "svc_resources",
          payload: {
            category: "learning",
            checkedAt: "2026-06-25T09:00:00.000Z",
            evidence: ["Resource read model is within latency budget."],
            id: "svc_resources",
            latencyMs: 40,
            name: "Resource Read Model",
            ownerRole: "platform_ops",
            status: "operational",
            uptimePercent: 100
          },
          status: "operational",
          title: "Resource Read Model",
          updated_at: new Date("2026-06-25T09:00:00.000Z")
        },
        {
          external_key: "svc_ai_gateway",
          payload: {
            action: "Review provider failover queue before promotion.",
            category: "ai",
            checkedAt: "2026-06-25T09:05:00.000Z",
            evidence: ["Gemini latency is elevated in the last probe."],
            id: "svc_ai_gateway",
            latencyMs: 220,
            name: "AI Provider Gateway",
            ownerRole: "ai_ops",
            status: "degraded",
            uptimePercent: 98
          },
          status: "operational",
          title: "AI Provider Gateway",
          updated_at: new Date("2026-06-25T09:05:00.000Z")
        }
      ]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/service-health", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      serviceHealthPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      success: boolean;
      summary: {
        averageUptimePercent: number;
        checks: { id: string; status: string; tenantId: string }[];
        degraded: number;
        operational: number;
        p95LatencyMs: number;
        recommendedActions: string[];
        servicesTotal: number;
        status: string;
        tenantId: string;
      };
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.summary).toMatchObject({
      averageUptimePercent: 99,
      degraded: 1,
      operational: 1,
      p95LatencyMs: 220,
      servicesTotal: 2,
      status: "degraded",
      tenantId: "tenant_northview"
    });
    expect(body.summary.checks.map((check) => check.id)).toEqual([
      "svc_ai_gateway",
      "svc_resources"
    ]);
    expect(body.summary.checks.every((check) => check.tenantId === "tenant_northview")).toBe(true);
    expect(body.summary.recommendedActions).toEqual([
      "Review provider failover queue before promotion."
    ]);
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_operational_records");
    expect(fakeClient.calls[2]?.text).toContain("record_type = 'service_health_check'");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[3]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back service-health transactions without leaking the Hyperdrive connection string", async () => {
    const fakeClient = fakePostgresClient({
      failServiceHealthSelect: true
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/service-health", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      serviceHealthPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "service_health_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });
});
