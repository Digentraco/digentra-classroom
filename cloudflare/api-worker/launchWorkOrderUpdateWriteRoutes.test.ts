import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerLaunchWorkOrderUpdateWriteRoutes,
  type WorkerLaunchWorkOrderUpdateWriteAuthorizationError,
  type WorkerLaunchWorkOrderUpdateWriteRoutesConfig,
  type WorkerLaunchWorkOrderUpdateWriteRoutesContext
} from "./launchWorkOrderUpdateWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestLaunchWorkOrderUpdateInput = {
  note?: string;
  ownerUserId?: string;
  priority?: "low" | "normal" | "high" | "urgent";
  status?: "open" | "in_progress" | "blocked" | "completed" | "cancelled";
};

type TestLaunchWorkOrder = {
  id: string;
  status: string;
  tenantId: string;
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T06:35:00.000Z");

function launchWorkOrderUpdateWriteConfig(
  overrides: Partial<WorkerLaunchWorkOrderUpdateWriteRoutesConfig> = {}
): WorkerLaunchWorkOrderUpdateWriteRoutesConfig {
  return {
    launchWorkOrderUpdateWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerLaunchWorkOrderUpdateWriteRoutesConfig;
  env?: WorkerLaunchWorkOrderUpdateWriteRoutesContext<WorkerLaunchWorkOrderUpdateWriteRoutesConfig>["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerLaunchWorkOrderUpdateWriteRoutesContext<WorkerLaunchWorkOrderUpdateWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? launchWorkOrderUpdateWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const params = input.params ?? {
    id: "work_order_001"
  };
  const request =
    input.request ??
    new Request(
      "https://api.digentra.example/api/enterprise/launch-work-orders/work_order_001",
      {
        body: JSON.stringify({ note: "Waiting on SIS owner.", status: "blocked" }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PATCH"
      }
    );

  function getContextValue(key: "config"): WorkerLaunchWorkOrderUpdateWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerLaunchWorkOrderUpdateWriteRoutesConfig | string {
    return key === "config" ? config : "req_launch_work_order_update_routes";
  }

  const context: WorkerLaunchWorkOrderUpdateWriteRoutesContext<WorkerLaunchWorkOrderUpdateWriteRoutesConfig> = {
    env,
    req: {
      raw: request,
      param(name) {
        return params[name];
      }
    },
    get: getContextValue,
    json(body, status = 200) {
      return new Response(JSON.stringify(body), { status });
    }
  };

  return {
    app: {
      patch(
        path: string,
        handler: (
          c: WorkerLaunchWorkOrderUpdateWriteRoutesContext<WorkerLaunchWorkOrderUpdateWriteRoutesConfig>
        ) => Response | Promise<Response>
      ) {
        routes.set(path, handler);
      }
    },
    context,
    routes
  };
}

function launchWorkOrderInput(): TestLaunchWorkOrderUpdateInput {
  return {
    note: "Waiting on SIS owner.",
    priority: "urgent",
    status: "blocked"
  };
}

function launchWorkOrder(): TestLaunchWorkOrder {
  return {
    id: "work_order_001",
    status: "blocked",
    tenantId: "tenant_northview"
  };
}

function registerHarnessRoutes(
  harness: ReturnType<typeof createRouteHarness>,
  overrides: Partial<Parameters<typeof registerWorkerLaunchWorkOrderUpdateWriteRoutes<
    WorkerLaunchWorkOrderUpdateWriteRoutesConfig,
    TestDependencies,
    TestLaunchWorkOrderUpdateInput,
    TestLaunchWorkOrder
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerLaunchWorkOrderUpdateWriteRoutes<
    WorkerLaunchWorkOrderUpdateWriteRoutesConfig,
    TestDependencies,
    TestLaunchWorkOrderUpdateInput,
    TestLaunchWorkOrder
  >>[1] = {
    dependencies,
    inputFromRequest: vi.fn(async () => launchWorkOrderInput()),
    isAuthorizationError: () => undefined,
    now: () => fixedNow,
    pathParam: vi.fn((value) => value?.trim() ?? ""),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName,
    updateLaunchWorkOrder: vi.fn(async () => launchWorkOrder())
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerLaunchWorkOrderUpdateWriteRoutes<
    WorkerLaunchWorkOrderUpdateWriteRoutesConfig,
    TestDependencies,
    TestLaunchWorkOrderUpdateInput,
    TestLaunchWorkOrder
  >(harness.app, options);

  return options;
}

describe("Worker launch work-order update write route", () => {
  it("fails closed when launch work-order updates are disabled", async () => {
    const inputFromRequest = vi.fn();
    const updateLaunchWorkOrder = vi.fn();
    const harness = createRouteHarness({
      config: launchWorkOrderUpdateWriteConfig({
        launchWorkOrderUpdateWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateLaunchWorkOrder
    });

    const response = await harness.routes
      .get("/api/enterprise/launch-work-orders/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_launch_work_order_update_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateLaunchWorkOrder).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing launch work-order update bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateLaunchWorkOrder = vi.fn();
    const harness = createRouteHarness({
      config: launchWorkOrderUpdateWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateLaunchWorkOrder
    });

    const response = await harness.routes
      .get("/api/enterprise/launch-work-orders/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateLaunchWorkOrder).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing launch work-order update bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateLaunchWorkOrder = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateLaunchWorkOrder
    });

    const response = await harness.routes
      .get("/api/enterprise/launch-work-orders/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateLaunchWorkOrder).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing launch work-order update bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateLaunchWorkOrder = vi.fn();
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/launch-work-orders/work_order_001",
        {
          body: JSON.stringify({ status: "blocked" }),
          headers: {
            "Content-Type": "application/json"
          },
          method: "PATCH"
        }
      )
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateLaunchWorkOrder
    });

    const response = await harness.routes
      .get("/api/enterprise/launch-work-orders/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateLaunchWorkOrder).not.toHaveBeenCalled();
  });

  it("preserves delegated path parameter authorization errors", async () => {
    const inputFromRequest = vi.fn();
    const updateLaunchWorkOrder = vi.fn();
    const authorizationError: WorkerLaunchWorkOrderUpdateWriteAuthorizationError = {
      code: "invalid_path_parameter",
      status: 400
    };
    const pathParam = vi.fn(() => {
      throw new Error("raw invalid work-order id");
    });
    const harness = createRouteHarness({
      params: {
        id: "../work_order"
      }
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      isAuthorizationError: () => authorizationError,
      pathParam,
      updateLaunchWorkOrder
    });

    const response = await harness.routes
      .get("/api/enterprise/launch-work-orders/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_path_parameter",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("raw invalid work-order id");
    expect(pathParam).toHaveBeenCalledWith("../work_order");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateLaunchWorkOrder).not.toHaveBeenCalled();
  });

  it("updates launch work orders through the delegated write model", async () => {
    const requestBody = launchWorkOrderInput();
    const inputFromRequest = vi.fn(async () => requestBody);
    const pathParam = vi.fn(() => "work_order_001");
    const updateLaunchWorkOrder = vi.fn(async () => launchWorkOrder());
    const harness = createRouteHarness({
      params: {
        id: " work_order_001 "
      }
    });
    const options = registerHarnessRoutes(harness, {
      inputFromRequest,
      pathParam,
      updateLaunchWorkOrder
    });

    const response = await harness.routes
      .get("/api/enterprise/launch-work-orders/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: {
        workOrder: {
          id: "work_order_001",
          status: "blocked",
          tenantId: "tenant_northview"
        }
      },
      success: true
    });
    expect(pathParam).toHaveBeenCalledWith(" work_order_001 ");
    expect(inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(updateLaunchWorkOrder).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: launchWorkOrderUpdateWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody,
      requestId: "req_launch_work_order_update_routes",
      tenantExternalKey: "tenant_northview",
      workOrderId: "work_order_001"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const authorizationError: WorkerLaunchWorkOrderUpdateWriteAuthorizationError = {
      code: "launch_work_order_scope_denied",
      status: 403
    };
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      isAuthorizationError: () => authorizationError,
      updateLaunchWorkOrder: vi.fn(async () => {
        throw new Error("simulated launch work-order authorization failure");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/launch-work-orders/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "launch_work_order_scope_denied",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain(
      "simulated launch work-order authorization failure"
    );
  });

  it("redacts unexpected write failures and emits structured diagnostics", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      updateLaunchWorkOrder: vi.fn(async () => {
        throw new TypeError("postgres://tenant-password leaked in stack");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/launch-work-orders/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "launch_work_order_update_unavailable",
      requestId: "req_launch_work_order_update_routes",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("tenant-password");
    expect(consoleError).toHaveBeenCalledWith(
      JSON.stringify({
        error: "launch_work_order_update_write_model_failed",
        errorType: "TypeError",
        requestId: "req_launch_work_order_update_routes",
        service: serviceName
      })
    );

    consoleError.mockRestore();
  });
});
