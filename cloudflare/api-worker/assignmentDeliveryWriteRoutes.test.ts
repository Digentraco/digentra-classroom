import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerAssignmentDeliveryWriteRoutes,
  type WorkerAssignmentDeliveryWriteAuthorizationError,
  type WorkerAssignmentDeliveryWriteRoutesConfig,
  type WorkerAssignmentDeliveryWriteRoutesContext
} from "./assignmentDeliveryWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestAssignmentDeliveryRequestBody = {
  action: "publish" | "close" | "remind";
  note?: string;
};

type TestAssignmentDeliveryResult = {
  deliveryStatus: "published" | "closed" | "reminder_sent";
  studentVisible: boolean;
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerAssignmentDeliveryWriteAuthorizationError["status"];

  constructor(status: WorkerAssignmentDeliveryWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T20:10:00.000Z");

function assignmentDeliveryWriteConfig(
  overrides: Partial<WorkerAssignmentDeliveryWriteRoutesConfig> = {}
): WorkerAssignmentDeliveryWriteRoutesConfig {
  return {
    assignmentDeliveryWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function requestBody(): TestAssignmentDeliveryRequestBody {
  return {
    action: "publish",
    note: "Ready for students"
  };
}

function assignmentDeliveryResult(): TestAssignmentDeliveryResult {
  return {
    deliveryStatus: "published",
    studentVisible: true
  };
}

function createRouteHarness(input: {
  config?: WorkerAssignmentDeliveryWriteRoutesConfig;
  env?: WorkerAssignmentDeliveryWriteRoutesContext<WorkerAssignmentDeliveryWriteRoutesConfig>["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerAssignmentDeliveryWriteRoutesContext<WorkerAssignmentDeliveryWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? assignmentDeliveryWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const params = input.params ?? {
    id: "assignment_delivery_001"
  };
  const request =
    input.request ??
    new Request(
      "https://api.digentra.example/api/enterprise/assignments/assignment_delivery_001/delivery",
      {
        body: JSON.stringify(requestBody()),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }
    );

  function getContextValue(key: "config"): WorkerAssignmentDeliveryWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerAssignmentDeliveryWriteRoutesConfig | string {
    return key === "config" ? config : "req_assignment_delivery_routes";
  }

  const context: WorkerAssignmentDeliveryWriteRoutesContext<
    WorkerAssignmentDeliveryWriteRoutesConfig
  > = {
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
      post(
        path: string,
        handler: (
          c: WorkerAssignmentDeliveryWriteRoutesContext<WorkerAssignmentDeliveryWriteRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerAssignmentDeliveryWriteRoutes<
    WorkerAssignmentDeliveryWriteRoutesConfig,
    TestDependencies,
    TestAssignmentDeliveryRequestBody,
    TestAssignmentDeliveryResult
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerAssignmentDeliveryWriteRoutes<
    WorkerAssignmentDeliveryWriteRoutesConfig,
    TestDependencies,
    TestAssignmentDeliveryRequestBody,
    TestAssignmentDeliveryResult
  >>[1] = {
    dependencies,
    inputFromRequest: vi.fn(async () => requestBody()),
    isAuthorizationError: (error) =>
      error instanceof TestRouteError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined,
    now: () => fixedNow,
    pathParam: vi.fn((value) => value?.trim() ?? ""),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName,
    updateAssignmentDelivery: vi.fn(async () => assignmentDeliveryResult())
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerAssignmentDeliveryWriteRoutes<
    WorkerAssignmentDeliveryWriteRoutesConfig,
    TestDependencies,
    TestAssignmentDeliveryRequestBody,
    TestAssignmentDeliveryResult
  >(harness.app, options);

  return options;
}

describe("Worker assignment delivery write route", () => {
  it("fails closed when assignment delivery writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const updateAssignmentDelivery = vi.fn();
    const harness = createRouteHarness({
      config: assignmentDeliveryWriteConfig({
        assignmentDeliveryWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateAssignmentDelivery
    });

    const response = await harness.routes
      .get("/api/enterprise/assignments/:id/delivery")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_assignment_delivery_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateAssignmentDelivery).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing assignment delivery bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateAssignmentDelivery = vi.fn();
    const harness = createRouteHarness({
      config: assignmentDeliveryWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateAssignmentDelivery
    });

    const response = await harness.routes
      .get("/api/enterprise/assignments/:id/delivery")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateAssignmentDelivery).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing assignment delivery bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateAssignmentDelivery = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateAssignmentDelivery
    });

    const response = await harness.routes
      .get("/api/enterprise/assignments/:id/delivery")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateAssignmentDelivery).not.toHaveBeenCalled();
  });

  it("requires tenant headers before parsing assignment delivery bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateAssignmentDelivery = vi.fn();
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/assignments/assignment_delivery_001/delivery",
        {
          body: JSON.stringify(requestBody()),
          headers: {
            "Content-Type": "application/json"
          },
          method: "POST"
        }
      )
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateAssignmentDelivery
    });

    const response = await harness.routes
      .get("/api/enterprise/assignments/:id/delivery")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateAssignmentDelivery).not.toHaveBeenCalled();
  });

  it("passes sanitized assignment ids and parsed delivery bodies to the delegated writer", async () => {
    const parsedBody = requestBody();
    const pathParam = vi.fn(() => "assignment_delivery_clean");
    const inputFromRequest = vi.fn(async () => parsedBody);
    const updateAssignmentDelivery = vi.fn(async () => assignmentDeliveryResult());
    const harness = createRouteHarness({
      params: {
        id: " assignment_delivery_clean "
      }
    });
    const options = registerHarnessRoutes(harness, {
      inputFromRequest,
      pathParam,
      updateAssignmentDelivery
    });

    const response = await harness.routes
      .get("/api/enterprise/assignments/:id/delivery")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: assignmentDeliveryResult(),
      success: true
    });
    expect(pathParam).toHaveBeenCalledWith(" assignment_delivery_clean ");
    expect(inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(updateAssignmentDelivery).toHaveBeenCalledWith({
      assignmentId: "assignment_delivery_clean",
      audience: "digentra-classroom-api",
      config: assignmentDeliveryWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: parsedBody,
      requestId: "req_assignment_delivery_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      updateAssignmentDelivery: vi.fn(async () => {
        throw new TestRouteError(409, "assignment_delivery_requires_approval");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/assignments/:id/delivery")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(409);
    expect(body).toEqual({
      error: "assignment_delivery_requires_approval",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("TestRouteError");
  });

  it("redacts unexpected assignment delivery failures", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      updateAssignmentDelivery: vi.fn(async () => {
        throw new Error("postgres://secret-internal-host");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/assignments/:id/delivery")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "assignment_delivery_unavailable",
      requestId: "req_assignment_delivery_routes",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://secret-internal-host");
    expect(consoleError).toHaveBeenCalledWith(
      JSON.stringify({
        error: "assignment_delivery_write_model_failed",
        errorType: "Error",
        requestId: "req_assignment_delivery_routes",
        service: serviceName
      })
    );

    consoleError.mockRestore();
  });
});
