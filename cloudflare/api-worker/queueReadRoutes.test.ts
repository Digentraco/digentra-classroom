import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerQueueReadRoutes,
  type WorkerQueueReadAuthorizationError,
  type WorkerQueueReadRoutesConfig,
  type WorkerQueueReadRoutesContext
} from "./queueReadRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-04T18:00:00.000Z");

function queueReadConfig(overrides: Partial<WorkerQueueReadRoutesConfig> = {}): WorkerQueueReadRoutesConfig {
  return {
    launchWorkOrderQueueReadModelEnabled: true,
    lmsSyncQueueReadModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerQueueReadRoutesConfig;
  env?: WorkerQueueReadRoutesContext<WorkerQueueReadRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (c: WorkerQueueReadRoutesContext<WorkerQueueReadRoutesConfig>) => Response | Promise<Response>
  >();
  const config = input.config ?? queueReadConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/lms-sync-queue", {
      headers: {
        "X-Digentra-Tenant-Id": "tenant_northview"
      }
    });

  function getContextValue(key: "config"): WorkerQueueReadRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(key: "config" | "requestId"): WorkerQueueReadRoutesConfig | string {
    return key === "config" ? config : "req_queue_read_routes";
  }

  const context: WorkerQueueReadRoutesContext<WorkerQueueReadRoutesConfig> = {
    env,
    req: {
      raw: request
    },
    get: getContextValue,
    json(body, status = 200) {
      return new Response(JSON.stringify(body), { status });
    }
  };

  return {
    app: {
      get(
        path: string,
        handler: (c: WorkerQueueReadRoutesContext<WorkerQueueReadRoutesConfig>) => Response | Promise<Response>
      ) {
        routes.set(path, handler);
      }
    },
    context,
    routes
  };
}

function registerHarnessRoutes(
  harness: ReturnType<typeof createRouteHarness>,
  overrides: Partial<Parameters<typeof registerWorkerQueueReadRoutes<
    WorkerQueueReadRoutesConfig,
    TestDependencies
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerQueueReadRoutes<
    WorkerQueueReadRoutesConfig,
    TestDependencies
  >>[1] = {
    dependencies,
    isAuthorizationError: () => undefined,
    now: () => fixedNow,
    readLaunchWorkOrderQueue: vi.fn(async () => [{ id: "launch_work_order_001" }]),
    readLmsSyncQueue: vi.fn(async () => [{ id: "lms_sync_001" }]),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerQueueReadRoutes<WorkerQueueReadRoutesConfig, TestDependencies>(
    harness.app,
    options
  );

  return options;
}

describe("Worker queue read routes", () => {
  it("fails closed when LMS sync queue reads are disabled", async () => {
    const readLmsSyncQueue = vi.fn();
    const harness = createRouteHarness({
      config: queueReadConfig({
        lmsSyncQueueReadModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, { readLmsSyncQueue });

    const response = await harness.routes.get("/api/enterprise/lms-sync-queue")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_lms_sync_queue_read_model_route_disabled",
      success: false
    });
    expect(readLmsSyncQueue).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before launch work-order queue reads", async () => {
    const readLaunchWorkOrderQueue = vi.fn();
    const harness = createRouteHarness({
      env: {},
      request: new Request("https://api.digentra.example/api/enterprise/launch-work-orders", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      })
    });
    registerHarnessRoutes(harness, { readLaunchWorkOrderQueue });

    const response = await harness.routes
      .get("/api/enterprise/launch-work-orders")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(readLaunchWorkOrderQueue).not.toHaveBeenCalled();
  });

  it("returns launch work-order queues from the delegated reader", async () => {
    const readLaunchWorkOrderQueue = vi.fn(async () => [{ id: "launch_work_order_001" }]);
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/launch-work-orders", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      })
    });
    const options = registerHarnessRoutes(harness, { readLaunchWorkOrderQueue });

    const response = await harness.routes
      .get("/api/enterprise/launch-work-orders")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      queue: [{ id: "launch_work_order_001" }],
      success: true
    });
    expect(readLaunchWorkOrderQueue).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: queueReadConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const authorizationError: WorkerQueueReadAuthorizationError = {
      code: "enterprise_session_required",
      status: 401
    };
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      isAuthorizationError: () => authorizationError,
      readLmsSyncQueue: vi.fn(async () => {
        throw new Error("simulated queue failure");
      })
    });

    const response = await harness.routes.get("/api/enterprise/lms-sync-queue")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(401);
    expect(body).toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("simulated queue failure");
  });
});
