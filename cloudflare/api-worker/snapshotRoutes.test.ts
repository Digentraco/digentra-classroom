import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerSnapshotRoutes,
  type WorkerSnapshotAuthorizationError,
  type WorkerSnapshotRoutesConfig,
  type WorkerSnapshotRoutesContext
} from "./snapshotRoutes";

type TestDependencies = {
  createPostgresClient: ReturnType<typeof vi.fn>;
};

const serviceName = "digentra-classroom-api";

function snapshotConfig(
  overrides: Partial<WorkerSnapshotRoutesConfig> = {}
): WorkerSnapshotRoutesConfig {
  return {
    sessionTokenAudience: "digentra-classroom-api",
    snapshotReadModelEnabled: true,
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerSnapshotRoutesConfig;
  env?: WorkerSnapshotRoutesContext<WorkerSnapshotRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerSnapshotRoutesContext<WorkerSnapshotRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? snapshotConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/snapshot", {
      headers: {
        "X-Digentra-Tenant-Id": "tenant_northview"
      }
    });

  function getContextValue(key: "config"): WorkerSnapshotRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(key: "config" | "requestId"): WorkerSnapshotRoutesConfig | string {
    if (key === "config") {
      return config;
    }

    return "req_snapshot_routes";
  }

  const context: WorkerSnapshotRoutesContext<WorkerSnapshotRoutesConfig> = {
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
          c: WorkerSnapshotRoutesContext<WorkerSnapshotRoutesConfig>
        ) => Response | Promise<Response>
      ) {
        routes.set(path, handler);
      }
    }
  };
}

describe("Worker snapshot route", () => {
  it("fails closed when the snapshot read model is disabled", async () => {
    const harness = createRouteHarness({
      config: snapshotConfig({
        snapshotReadModelEnabled: false
      })
    });
    const readSnapshot = vi.fn();
    registerWorkerSnapshotRoutes<WorkerSnapshotRoutesConfig, TestDependencies>(harness.app, {
      dependencies: {
        createPostgresClient: vi.fn()
      },
      isAuthorizationError: () => undefined,
      readSnapshot,
      safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
      serviceName
    });

    const response = await harness.routes.get("/api/enterprise/snapshot")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_snapshot_read_model_route_disabled",
      success: false
    });
    expect(readSnapshot).not.toHaveBeenCalled();
  });

  it("requires a tenant header before reading the snapshot", async () => {
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/snapshot")
    });
    const readSnapshot = vi.fn();
    registerWorkerSnapshotRoutes<WorkerSnapshotRoutesConfig, TestDependencies>(harness.app, {
      dependencies: {
        createPostgresClient: vi.fn()
      },
      isAuthorizationError: () => undefined,
      readSnapshot,
      safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
      serviceName
    });

    const response = await harness.routes.get("/api/enterprise/snapshot")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(readSnapshot).not.toHaveBeenCalled();
  });

  it("returns the enterprise snapshot from the delegated authority reader", async () => {
    const dependencies = {
      createPostgresClient: vi.fn()
    };
    const readSnapshot = vi.fn(async () => ({
      tenant: {
        id: "tenant_northview"
      }
    }));
    const harness = createRouteHarness();
    registerWorkerSnapshotRoutes<WorkerSnapshotRoutesConfig, TestDependencies>(harness.app, {
      dependencies,
      isAuthorizationError: () => undefined,
      readSnapshot,
      safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
      serviceName
    });

    const response = await harness.routes.get("/api/enterprise/snapshot")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      snapshot: {
        tenant: {
          id: "tenant_northview"
        }
      },
      success: true
    });
    expect(readSnapshot).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: snapshotConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      dependencies,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const authorizationError: WorkerSnapshotAuthorizationError = {
      code: "enterprise_session_required",
      status: 401
    };
    const harness = createRouteHarness();
    registerWorkerSnapshotRoutes<WorkerSnapshotRoutesConfig, TestDependencies>(harness.app, {
      dependencies: {
        createPostgresClient: vi.fn()
      },
      isAuthorizationError: () => authorizationError,
      readSnapshot: vi.fn(async () => {
        throw new Error("simulated authority failure");
      }),
      safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
      serviceName
    });

    const response = await harness.routes.get("/api/enterprise/snapshot")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(401);
    expect(body).toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("simulated authority failure");
  });
});
