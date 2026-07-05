import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerLaunchWorkOrderSlaMonitorWriteRoutes,
  type WorkerLaunchWorkOrderSlaMonitorWriteAuthorizationError,
  type WorkerLaunchWorkOrderSlaMonitorWriteRoutesConfig,
  type WorkerLaunchWorkOrderSlaMonitorWriteRoutesContext
} from "./launchWorkOrderSlaMonitorWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestLaunchSlaMonitorInput = {
  dryRun?: boolean;
  reviewWindowHours?: number;
  trigger?: "manual" | "scheduled";
};

type TestLaunchSlaMonitorResult = {
  digest: {
    id: string;
    status: "completed";
  };
  reviewedCount: number;
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerLaunchWorkOrderSlaMonitorWriteAuthorizationError["status"];

  constructor(
    status: WorkerLaunchWorkOrderSlaMonitorWriteAuthorizationError["status"],
    code: string
  ) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const routePath = "/api/enterprise/launch-work-orders/sla-monitor";
const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-06T17:05:00.000Z");

function launchSlaMonitorWriteConfig(
  overrides: Partial<WorkerLaunchWorkOrderSlaMonitorWriteRoutesConfig> = {}
): WorkerLaunchWorkOrderSlaMonitorWriteRoutesConfig {
  return {
    launchWorkOrderSlaMonitorWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function launchSlaMonitorInput(): TestLaunchSlaMonitorInput {
  return {
    dryRun: false,
    reviewWindowHours: 24,
    trigger: "manual"
  };
}

function launchSlaMonitorResult(): TestLaunchSlaMonitorResult {
  return {
    digest: {
      id: "launch_sla_monitor_001",
      status: "completed"
    },
    reviewedCount: 4
  };
}

function launchSlaMonitorRequest(headers: Record<string, string> = {}) {
  return new Request("https://api.digentra.example/api/enterprise/launch-work-orders/sla-monitor", {
    body: JSON.stringify(launchSlaMonitorInput()),
    headers: {
      "Content-Type": "application/json",
      "X-Digentra-Tenant-Id": "tenant_northview",
      ...headers
    },
    method: "POST"
  });
}

function createRouteHarness(input: {
  config?: WorkerLaunchWorkOrderSlaMonitorWriteRoutesConfig;
  env?: WorkerLaunchWorkOrderSlaMonitorWriteRoutesContext<WorkerLaunchWorkOrderSlaMonitorWriteRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerLaunchWorkOrderSlaMonitorWriteRoutesContext<WorkerLaunchWorkOrderSlaMonitorWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? launchSlaMonitorWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request = input.request ?? launchSlaMonitorRequest();

  function getContextValue(key: "config"): WorkerLaunchWorkOrderSlaMonitorWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerLaunchWorkOrderSlaMonitorWriteRoutesConfig | string {
    return key === "config" ? config : "req_launch_sla_monitor_routes";
  }

  const context: WorkerLaunchWorkOrderSlaMonitorWriteRoutesContext<WorkerLaunchWorkOrderSlaMonitorWriteRoutesConfig> = {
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
      post(
        path: string,
        handler: (
          c: WorkerLaunchWorkOrderSlaMonitorWriteRoutesContext<WorkerLaunchWorkOrderSlaMonitorWriteRoutesConfig>
        ) => Response | Promise<Response>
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
  overrides: Partial<Parameters<typeof registerWorkerLaunchWorkOrderSlaMonitorWriteRoutes<
    WorkerLaunchWorkOrderSlaMonitorWriteRoutesConfig,
    TestDependencies,
    TestLaunchSlaMonitorInput,
    TestLaunchSlaMonitorResult
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerLaunchWorkOrderSlaMonitorWriteRoutes<
    WorkerLaunchWorkOrderSlaMonitorWriteRoutesConfig,
    TestDependencies,
    TestLaunchSlaMonitorInput,
    TestLaunchSlaMonitorResult
  >>[1] = {
    dependencies,
    inputFromRequest: vi.fn(async () => launchSlaMonitorInput()),
    isAuthorizationError: (error) =>
      error instanceof TestRouteError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined,
    now: () => fixedNow,
    runLaunchSlaMonitor: vi.fn(async () => launchSlaMonitorResult()),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerLaunchWorkOrderSlaMonitorWriteRoutes<
    WorkerLaunchWorkOrderSlaMonitorWriteRoutesConfig,
    TestDependencies,
    TestLaunchSlaMonitorInput,
    TestLaunchSlaMonitorResult
  >(harness.app, options);

  return options;
}

describe("Worker launch SLA monitor write route", () => {
  it("fails closed when launch SLA monitor writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const runLaunchSlaMonitor = vi.fn();
    const harness = createRouteHarness({
      config: launchSlaMonitorWriteConfig({
        launchWorkOrderSlaMonitorWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      runLaunchSlaMonitor
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_launch_work_order_sla_monitor_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(runLaunchSlaMonitor).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing launch SLA monitor bodies", async () => {
    const inputFromRequest = vi.fn();
    const runLaunchSlaMonitor = vi.fn();
    const harness = createRouteHarness({
      config: launchSlaMonitorWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      runLaunchSlaMonitor
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(runLaunchSlaMonitor).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing launch SLA monitor bodies", async () => {
    const inputFromRequest = vi.fn();
    const runLaunchSlaMonitor = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      runLaunchSlaMonitor
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(runLaunchSlaMonitor).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing launch SLA monitor bodies", async () => {
    const inputFromRequest = vi.fn();
    const runLaunchSlaMonitor = vi.fn();
    const harness = createRouteHarness({
      request: launchSlaMonitorRequest({
        "X-Digentra-Tenant-Id": ""
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      runLaunchSlaMonitor
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(runLaunchSlaMonitor).not.toHaveBeenCalled();
  });

  it("delegates authorized launch SLA monitor writes to the PostgreSQL write model", async () => {
    const requestBody = launchSlaMonitorInput();
    const inputFromRequest = vi.fn(async () => requestBody);
    const runLaunchSlaMonitor = vi.fn(async () => launchSlaMonitorResult());
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      inputFromRequest,
      runLaunchSlaMonitor
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: launchSlaMonitorResult(),
      success: true
    });
    expect(inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(runLaunchSlaMonitor).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: launchSlaMonitorWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody,
      requestId: "req_launch_sla_monitor_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated launch SLA monitor authorization errors", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      runLaunchSlaMonitor: vi.fn(async () => {
        throw new TestRouteError(403, "permission_denied");
      })
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "permission_denied",
      success: false
    });
  });

  it("redacts unexpected launch SLA monitor failures", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      runLaunchSlaMonitor: vi.fn(async () => {
        throw new TypeError("postgres://hyperdrive.internal/leaked");
      })
    });

    try {
      const response = await harness.routes.get(routePath)?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "launch_sla_monitor_unavailable",
        requestId: "req_launch_sla_monitor_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(consoleError).toHaveBeenCalledTimes(1);
      const logEntry = JSON.parse(String(consoleError.mock.calls[0]?.[0]));
      expect(logEntry).toEqual({
        error: "launch_sla_monitor_write_model_failed",
        errorType: "TypeError",
        requestId: "req_launch_sla_monitor_routes",
        service: serviceName
      });
      expect(JSON.stringify(logEntry)).not.toContain("postgres://");
    } finally {
      consoleError.mockRestore();
    }
  });
});
