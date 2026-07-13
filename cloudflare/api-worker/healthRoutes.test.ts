import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerHealthRoutes,
  type WorkerHealthRoutesConfig,
  type WorkerHealthRoutesContext
} from "./healthRoutes";
import type { PostgresClientLike } from "./postgresTransaction";

const serviceName = "digentra-classroom-api";

function productionHealthConfig(
  overrides: Partial<WorkerHealthRoutesConfig> = {}
): WorkerHealthRoutesConfig {
  return {
    isProduction: true,
    metricsAccessToken: "metrics_token_12345678901234567890",
    releaseChannel: "production",
    requireHyperdrive: true,
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function fakePostgresClient(input: { ok?: unknown } = {}): PostgresClientLike & {
  calls: string[];
  connect: ReturnType<typeof vi.fn>;
  end: ReturnType<typeof vi.fn>;
} {
  const calls: string[] = [];

  return {
    calls,
    connect: vi.fn(async () => {
      calls.push("connect");
    }),
    end: vi.fn(async () => {
      calls.push("end");
    }),
    query: vi.fn(async (text: string) => {
      calls.push(text);

      return {
        rows: [{ ok: input.ok ?? 1 }]
      };
    })
  };
}

function createRouteHarness(input: {
  config?: WorkerHealthRoutesConfig;
  env?: WorkerHealthRoutesContext["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (c: WorkerHealthRoutesContext) => Response | Promise<Response>
  >();
  const responseHeaders = new Headers();
  const config = input.config ?? productionHealthConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ?? new Request("https://api.digentra.example/health");

  function getContextValue(key: "config"): WorkerHealthRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(key: "config" | "requestId"): WorkerHealthRoutesConfig | string {
    if (key === "config") {
      return config;
    }

    return "req_health_routes";
  }

  const context: WorkerHealthRoutesContext = {
    env,
    req: {
      raw: request
    },
    get: getContextValue,
    header(name, value) {
      responseHeaders.set(name, value);
    },
    json(body, status = 200) {
      return new Response(JSON.stringify(body), {
        headers: responseHeaders,
        status
      });
    }
  };

  return {
    context,
    routes,
    app: {
      get(path: string, handler: (c: WorkerHealthRoutesContext) => Response | Promise<Response>) {
        routes.set(path, handler);
      }
    }
  };
}

describe("Worker health routes", () => {
  it("keeps public health aliases outside the authenticated enterprise namespace", async () => {
    const harness = createRouteHarness();
    registerWorkerHealthRoutes(harness.app, {
      dependencies: {
        createPostgresClient: vi.fn()
      },
      serviceName
    });

    const response = await harness.routes.get("/healthz")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      edge: "cloudflare-workers",
      hyperdriveConfigured: true,
      ok: true,
      releaseChannel: "production",
      runtime: "cloudflare-workers",
      service: serviceName,
      tenantDataQueryCache: "disabled"
    });
    expect(harness.routes.has("/health")).toBe(true);
    expect(harness.routes.has("/healthz")).toBe(true);
    expect(harness.routes.has("/api/healthz")).toBe(true);
    expect(harness.routes.has("/api/enterprise/health")).toBe(false);
  });

  it("fails readiness closed before PostgreSQL when required Hyperdrive is missing", async () => {
    const createPostgresClient = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerWorkerHealthRoutes(harness.app, {
      dependencies: {
        createPostgresClient
      },
      serviceName
    });

    const response = await harness.routes.get("/readyz")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toMatchObject({
      error: "hyperdrive_binding_required",
      ok: false,
      service: serviceName
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires metrics token before opening a database client in production", async () => {
    const createPostgresClient = vi.fn();
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/metrics")
    });
    registerWorkerHealthRoutes(harness.app, {
      dependencies: {
        createPostgresClient
      },
      serviceName
    });

    const response = await harness.routes.get("/metrics")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(401);
    expect(response?.headers.get("WWW-Authenticate")).toBe('Bearer realm="digentra-metrics"');
    expect(body).toEqual({
      error: "Metrics access token is required.",
      ok: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("serves metrics with token auth and database readiness evidence", async () => {
    const fakeClient = fakePostgresClient();
    const createPostgresClient = vi.fn(() => fakeClient);
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/metrics", {
        headers: {
          "X-Digentra-Metrics-Token": "metrics_token_12345678901234567890"
        }
      })
    });
    registerWorkerHealthRoutes(harness.app, {
      dependencies: {
        createPostgresClient
      },
      serviceName
    });

    const response = await harness.routes.get("/metrics")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toMatchObject({
      database: {
        configured: true,
        required: true,
        status: "pass"
      },
      edge: "cloudflare-workers",
      ok: true,
      requestId: "req_health_routes",
      service: serviceName
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls).toEqual(["connect", "SELECT 1::int AS ok", "end"]);
  });
});
