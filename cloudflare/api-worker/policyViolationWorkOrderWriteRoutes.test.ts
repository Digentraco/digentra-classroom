import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerPolicyViolationWorkOrderWriteRoutes,
  type WorkerPolicyViolationWorkOrderWriteAuthorizationError,
  type WorkerPolicyViolationWorkOrderWriteRoutesConfig,
  type WorkerPolicyViolationWorkOrderWriteRoutesContext
} from "./policyViolationWorkOrderWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestPolicyViolationWorkOrderRequestBody = {
  note?: string;
  violationIds: string[];
};

type TestPolicyViolationWorkOrderResult = {
  queue: {
    total: number;
    visibleScope: "tenant" | "organization_unit";
  };
  skippedViolationIds: string[];
  workOrders: Array<{
    id: string;
    status: "open" | "in_progress";
  }>;
};

type TestSnapshot = {
  tenant: {
    id: string;
  };
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerPolicyViolationWorkOrderWriteAuthorizationError["status"];

  constructor(
    status: WorkerPolicyViolationWorkOrderWriteAuthorizationError["status"],
    code: string
  ) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-06T09:15:00.000Z");

function policyViolationWorkOrderWriteConfig(
  overrides: Partial<WorkerPolicyViolationWorkOrderWriteRoutesConfig> = {}
): WorkerPolicyViolationWorkOrderWriteRoutesConfig {
  return {
    policyViolationWorkOrderWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function requestBody(): TestPolicyViolationWorkOrderRequestBody {
  return {
    note: "Create remediation work orders.",
    violationIds: ["policy_violation_resource_ela"]
  };
}

function workOrderResult(): TestPolicyViolationWorkOrderResult {
  return {
    queue: {
      total: 1,
      visibleScope: "tenant"
    },
    skippedViolationIds: [],
    workOrders: [
      {
        id: "launch_work_order_policy_violation_resource_ela",
        status: "open"
      }
    ]
  };
}

function snapshot(): TestSnapshot {
  return {
    tenant: {
      id: "tenant_northview"
    }
  };
}

function createRouteHarness(input: {
  config?: WorkerPolicyViolationWorkOrderWriteRoutesConfig;
  env?: WorkerPolicyViolationWorkOrderWriteRoutesContext<
    WorkerPolicyViolationWorkOrderWriteRoutesConfig
  >["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerPolicyViolationWorkOrderWriteRoutesContext<
        WorkerPolicyViolationWorkOrderWriteRoutesConfig
      >
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? policyViolationWorkOrderWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request(
      "https://api.digentra.example/api/enterprise/compliance/violations/work-orders",
      {
        body: JSON.stringify(requestBody()),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }
    );

  function getContextValue(key: "config"): WorkerPolicyViolationWorkOrderWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerPolicyViolationWorkOrderWriteRoutesConfig | string {
    return key === "config" ? config : "req_policy_violation_work_order_routes";
  }

  const context: WorkerPolicyViolationWorkOrderWriteRoutesContext<
    WorkerPolicyViolationWorkOrderWriteRoutesConfig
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
          c: WorkerPolicyViolationWorkOrderWriteRoutesContext<
            WorkerPolicyViolationWorkOrderWriteRoutesConfig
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
  overrides: Partial<Parameters<typeof registerWorkerPolicyViolationWorkOrderWriteRoutes<
    WorkerPolicyViolationWorkOrderWriteRoutesConfig,
    TestDependencies,
    TestPolicyViolationWorkOrderRequestBody,
    TestPolicyViolationWorkOrderResult,
    TestSnapshot
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerPolicyViolationWorkOrderWriteRoutes<
    WorkerPolicyViolationWorkOrderWriteRoutesConfig,
    TestDependencies,
    TestPolicyViolationWorkOrderRequestBody,
    TestPolicyViolationWorkOrderResult,
    TestSnapshot
  >>[1] = {
    createPolicyViolationWorkOrders: vi.fn(async () => workOrderResult()),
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

  registerWorkerPolicyViolationWorkOrderWriteRoutes<
    WorkerPolicyViolationWorkOrderWriteRoutesConfig,
    TestDependencies,
    TestPolicyViolationWorkOrderRequestBody,
    TestPolicyViolationWorkOrderResult,
    TestSnapshot
  >(harness.app, options);

  return options;
}

describe("Worker policy violation work-order write route", () => {
  it("fails closed when policy violation work-order writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const createPolicyViolationWorkOrders = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      config: policyViolationWorkOrderWriteConfig({
        policyViolationWorkOrderWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createPolicyViolationWorkOrders,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/compliance/violations/work-orders")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_policy_violation_work_order_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createPolicyViolationWorkOrders).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing work-order bodies", async () => {
    const inputFromRequest = vi.fn();
    const createPolicyViolationWorkOrders = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      config: policyViolationWorkOrderWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createPolicyViolationWorkOrders,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/compliance/violations/work-orders")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createPolicyViolationWorkOrders).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing work-order bodies", async () => {
    const inputFromRequest = vi.fn();
    const createPolicyViolationWorkOrders = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      createPolicyViolationWorkOrders,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/compliance/violations/work-orders")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createPolicyViolationWorkOrders).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires a tenant header before parsing work-order bodies", async () => {
    const inputFromRequest = vi.fn();
    const createPolicyViolationWorkOrders = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/compliance/violations/work-orders",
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
      createPolicyViolationWorkOrders,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/compliance/violations/work-orders")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createPolicyViolationWorkOrders).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("delegates work-order creation and appends the enterprise snapshot", async () => {
    const request = new Request(
      "https://api.digentra.example/api/enterprise/compliance/violations/work-orders",
      {
        body: JSON.stringify(requestBody()),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }
    );
    const harness = createRouteHarness({ request });
    const parsedBody = requestBody();
    const result = workOrderResult();
    const enterpriseSnapshot = snapshot();
    const options = registerHarnessRoutes(harness, {
      createPolicyViolationWorkOrders: vi.fn(async () => result),
      inputFromRequest: vi.fn(async () => parsedBody),
      readEnterpriseSnapshot: vi.fn(async () => enterpriseSnapshot)
    });

    const response = await harness.routes
      .get("/api/enterprise/compliance/violations/work-orders")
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
    expect(options.inputFromRequest).toHaveBeenCalledWith(request);
    expect(options.createPolicyViolationWorkOrders).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: harness.context.get("config"),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request,
      requestBody: parsedBody,
      requestId: "req_policy_violation_work_order_routes",
      tenantExternalKey: "tenant_northview"
    });
    expect(options.readEnterpriseSnapshot).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: harness.context.get("config"),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      dependencies: options.dependencies,
      request,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("maps authorization errors without reading snapshots", async () => {
    const inputFromRequest = vi.fn(async () => requestBody());
    const createPolicyViolationWorkOrders = vi.fn(async () => {
      throw new TestRouteError(403, "security_manage_required");
    });
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      createPolicyViolationWorkOrders,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/compliance/violations/work-orders")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "security_manage_required",
      success: false
    });
    expect(inputFromRequest).toHaveBeenCalledTimes(1);
    expect(createPolicyViolationWorkOrders).toHaveBeenCalledTimes(1);
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("redacts unexpected errors and returns a stable unavailable response", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      createPolicyViolationWorkOrders: vi.fn(async () => {
        throw new TypeError("postgres://secret.internal leaked");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/compliance/violations/work-orders")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "policy_violation_work_order_unavailable",
      requestId: "req_policy_violation_work_order_routes",
      success: false
    });
    expect(consoleError).toHaveBeenCalledWith(
      JSON.stringify({
        error: "policy_violation_work_order_write_model_failed",
        errorType: "TypeError",
        requestId: "req_policy_violation_work_order_routes",
        service: serviceName
      })
    );
    expect(consoleError.mock.calls.join("\n")).not.toContain("postgres://secret");

    consoleError.mockRestore();
  });
});
