import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerLaunchApprovalWorkOrderWriteRoutes,
  type WorkerLaunchApprovalWorkOrderWriteAuthorizationError,
  type WorkerLaunchApprovalWorkOrderWriteRoutesConfig,
  type WorkerLaunchApprovalWorkOrderWriteRoutesContext
} from "./launchApprovalWorkOrderWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestLaunchApprovalWorkOrderRequestBody = {
  approvalRequirementIds?: string[];
  note?: string;
};

type TestLaunchApprovalWorkOrderResult = {
  approvalGate: {
    status: "approved" | "blocked" | "pending";
  };
  workOrders: {
    id: string;
    status: "open" | "in_progress";
  }[];
};

type TestSnapshot = {
  implementation: {
    approvalStatus: "approved" | "blocked" | "pending";
  };
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerLaunchApprovalWorkOrderWriteAuthorizationError["status"];

  constructor(
    status: WorkerLaunchApprovalWorkOrderWriteAuthorizationError["status"],
    code: string
  ) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T10:45:00.000Z");

function launchApprovalWorkOrderWriteConfig(
  overrides: Partial<WorkerLaunchApprovalWorkOrderWriteRoutesConfig> = {}
): WorkerLaunchApprovalWorkOrderWriteRoutesConfig {
  return {
    launchApprovalWorkOrderWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function requestBody(): TestLaunchApprovalWorkOrderRequestBody {
  return {
    approvalRequirementIds: ["approval_procurement", "approval_security"],
    note: "Create launch approval work orders before signed go-live."
  };
}

function workOrderResult(): TestLaunchApprovalWorkOrderResult {
  return {
    approvalGate: {
      status: "pending"
    },
    workOrders: [
      {
        id: "launch_work_order_approval_procurement",
        status: "open"
      }
    ]
  };
}

function snapshot(): TestSnapshot {
  return {
    implementation: {
      approvalStatus: "pending"
    }
  };
}

function createRouteHarness(input: {
  config?: WorkerLaunchApprovalWorkOrderWriteRoutesConfig;
  env?: WorkerLaunchApprovalWorkOrderWriteRoutesContext<
    WorkerLaunchApprovalWorkOrderWriteRoutesConfig
  >["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerLaunchApprovalWorkOrderWriteRoutesContext<
        WorkerLaunchApprovalWorkOrderWriteRoutesConfig
      >
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? launchApprovalWorkOrderWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request(
      "https://api.digentra.example/api/enterprise/implementation/launch-approval/work-orders",
      {
        body: JSON.stringify(requestBody()),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }
    );

  function getContextValue(key: "config"): WorkerLaunchApprovalWorkOrderWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerLaunchApprovalWorkOrderWriteRoutesConfig | string {
    return key === "config" ? config : "req_launch_approval_work_order_routes";
  }

  const context: WorkerLaunchApprovalWorkOrderWriteRoutesContext<
    WorkerLaunchApprovalWorkOrderWriteRoutesConfig
  > = {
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
          c: WorkerLaunchApprovalWorkOrderWriteRoutesContext<
            WorkerLaunchApprovalWorkOrderWriteRoutesConfig
          >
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
  overrides: Partial<Parameters<typeof registerWorkerLaunchApprovalWorkOrderWriteRoutes<
    WorkerLaunchApprovalWorkOrderWriteRoutesConfig,
    TestDependencies,
    TestLaunchApprovalWorkOrderRequestBody,
    TestLaunchApprovalWorkOrderResult,
    TestSnapshot
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerLaunchApprovalWorkOrderWriteRoutes<
    WorkerLaunchApprovalWorkOrderWriteRoutesConfig,
    TestDependencies,
    TestLaunchApprovalWorkOrderRequestBody,
    TestLaunchApprovalWorkOrderResult,
    TestSnapshot
  >>[1] = {
    createLaunchApprovalWorkOrders: vi.fn(async () => workOrderResult()),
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
    readEnterpriseSnapshot: vi.fn(async () => snapshot()),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerLaunchApprovalWorkOrderWriteRoutes<
    WorkerLaunchApprovalWorkOrderWriteRoutesConfig,
    TestDependencies,
    TestLaunchApprovalWorkOrderRequestBody,
    TestLaunchApprovalWorkOrderResult,
    TestSnapshot
  >(harness.app, options);

  return options;
}

describe("Worker launch approval work-order write route", () => {
  it("fails closed when launch approval work-order writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const createLaunchApprovalWorkOrders = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      config: launchApprovalWorkOrderWriteConfig({
        launchApprovalWorkOrderWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createLaunchApprovalWorkOrders,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/implementation/launch-approval/work-orders")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_launch_approval_work_order_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createLaunchApprovalWorkOrders).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing work-order bodies", async () => {
    const inputFromRequest = vi.fn();
    const createLaunchApprovalWorkOrders = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      config: launchApprovalWorkOrderWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createLaunchApprovalWorkOrders,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/implementation/launch-approval/work-orders")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createLaunchApprovalWorkOrders).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing work-order bodies", async () => {
    const inputFromRequest = vi.fn();
    const createLaunchApprovalWorkOrders = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      createLaunchApprovalWorkOrders,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/implementation/launch-approval/work-orders")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createLaunchApprovalWorkOrders).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing work-order bodies", async () => {
    const inputFromRequest = vi.fn();
    const createLaunchApprovalWorkOrders = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/implementation/launch-approval/work-orders",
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
      createLaunchApprovalWorkOrders,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/implementation/launch-approval/work-orders")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createLaunchApprovalWorkOrders).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("delegates launch approval work-order creation and appends the enterprise snapshot", async () => {
    const parsedBody = requestBody();
    const result = workOrderResult();
    const enterpriseSnapshot = snapshot();
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      createLaunchApprovalWorkOrders: vi.fn(async () => result),
      inputFromRequest: vi.fn(async () => parsedBody),
      readEnterpriseSnapshot: vi.fn(async () => enterpriseSnapshot)
    });

    const response = await harness.routes
      .get("/api/enterprise/implementation/launch-approval/work-orders")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(201);
    expect(body).toEqual({
      result: {
        ...result,
        snapshot: enterpriseSnapshot
      },
      success: true
    });
    expect(options.inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(options.createLaunchApprovalWorkOrders).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: launchApprovalWorkOrderWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: parsedBody,
      requestId: "req_launch_approval_work_order_routes",
      tenantExternalKey: "tenant_northview"
    });
    expect(options.readEnterpriseSnapshot).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: launchApprovalWorkOrderWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      dependencies: options.dependencies,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      createLaunchApprovalWorkOrders: vi.fn(async () => {
        throw new TestRouteError(403, "enterprise_permission_required");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/implementation/launch-approval/work-orders")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "enterprise_permission_required",
      success: false
    });
  });

  it("redacts unexpected failures from responses", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      createLaunchApprovalWorkOrders: vi.fn(async () => {
        throw new Error("postgres://fixture-user:fixture-password@db.invalid");
      })
    });

    try {
      const response = await harness.routes
        .get("/api/enterprise/implementation/launch-approval/work-orders")
        ?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "launch_approval_work_order_unavailable",
        requestId: "req_launch_approval_work_order_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("password");
      expect(consoleError).toHaveBeenCalledWith(
        JSON.stringify({
          error: "launch_approval_work_order_write_model_failed",
          errorType: "Error",
          requestId: "req_launch_approval_work_order_routes",
          service: serviceName
        })
      );
    } finally {
      consoleError.mockRestore();
    }
  });
});
