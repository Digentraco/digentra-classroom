import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerAnalyticsRoutes,
  type WorkerAnalyticsAuthorizationError,
  type WorkerAnalyticsRoutesConfig,
  type WorkerAnalyticsRoutesContext
} from "./analyticsRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-04T12:00:00.000Z");

function analyticsConfig(
  overrides: Partial<WorkerAnalyticsRoutesConfig> = {}
): WorkerAnalyticsRoutesConfig {
  return {
    analyticsReadModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerAnalyticsRoutesConfig;
  env?: WorkerAnalyticsRoutesContext<WorkerAnalyticsRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerAnalyticsRoutesContext<WorkerAnalyticsRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? analyticsConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/analytics", {
      headers: {
        "X-Digentra-Tenant-Id": "tenant_northview"
      }
    });

  function getContextValue(key: "config"): WorkerAnalyticsRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(key: "config" | "requestId"): WorkerAnalyticsRoutesConfig | string {
    if (key === "config") {
      return config;
    }

    return "req_analytics_routes";
  }

  const context: WorkerAnalyticsRoutesContext<WorkerAnalyticsRoutesConfig> = {
    env,
    req: {
      raw: request
    },
    get: getContextValue,
    json(body, status = 200) {
      return new Response(JSON.stringify(body), {
        status
      });
    }
  };

  return {
    context,
    routes,
    app: {
      get(
        path: string,
        handler: (
          c: WorkerAnalyticsRoutesContext<WorkerAnalyticsRoutesConfig>
        ) => Response | Promise<Response>
      ) {
        routes.set(path, handler);
      }
    }
  };
}

describe("Worker analytics route", () => {
  it("fails closed when the analytics read model is disabled", async () => {
    const harness = createRouteHarness({
      config: analyticsConfig({
        analyticsReadModelEnabled: false
      })
    });
    const readAnalytics = vi.fn();
    registerWorkerAnalyticsRoutes<WorkerAnalyticsRoutesConfig, TestDependencies>(harness.app, {
      dependencies: {
        createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
      },
      isAuthorizationError: () => undefined,
      now: () => fixedNow,
      readAnalytics,
      safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
      serviceName
    });

    const response = await harness.routes.get("/api/enterprise/analytics")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_analytics_read_model_route_disabled",
      success: false
    });
    expect(readAnalytics).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before reading analytics", async () => {
    const harness = createRouteHarness({
      env: {}
    });
    const readAnalytics = vi.fn();
    registerWorkerAnalyticsRoutes<WorkerAnalyticsRoutesConfig, TestDependencies>(harness.app, {
      dependencies: {
        createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
      },
      isAuthorizationError: () => undefined,
      now: () => fixedNow,
      readAnalytics,
      safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
      serviceName
    });

    const response = await harness.routes.get("/api/enterprise/analytics")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(readAnalytics).not.toHaveBeenCalled();
  });

  it("returns analytics from the delegated read-model reader", async () => {
    const dependencies = {
      createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
    };
    const readAnalytics = vi.fn(async () => ({
      activeUsers: 12
    }));
    const harness = createRouteHarness();
    registerWorkerAnalyticsRoutes<WorkerAnalyticsRoutesConfig, TestDependencies>(harness.app, {
      dependencies,
      isAuthorizationError: () => undefined,
      now: () => fixedNow,
      readAnalytics,
      safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
      serviceName
    });

    const response = await harness.routes.get("/api/enterprise/analytics")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      analytics: {
        activeUsers: 12
      },
      success: true
    });
    expect(readAnalytics).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: analyticsConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors", async () => {
    const authorizationError: WorkerAnalyticsAuthorizationError = {
      code: "enterprise_session_required",
      status: 401
    };
    const harness = createRouteHarness();
    registerWorkerAnalyticsRoutes<WorkerAnalyticsRoutesConfig, TestDependencies>(harness.app, {
      dependencies: {
        createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
      },
      isAuthorizationError: () => authorizationError,
      now: () => fixedNow,
      readAnalytics: vi.fn(async () => {
        throw new Error("simulated analytics failure");
      }),
      safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
      serviceName
    });

    const response = await harness.routes.get("/api/enterprise/analytics")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(401);
    expect(body).toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("simulated analytics failure");
  });
});
