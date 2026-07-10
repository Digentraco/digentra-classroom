import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerDistrictLaunchUnitActionWriteRoutes,
  type WorkerDistrictLaunchUnitActionWriteAuthorizationError,
  type WorkerDistrictLaunchUnitActionWriteRoutesConfig,
  type WorkerDistrictLaunchUnitActionWriteRoutesContext
} from "./districtLaunchUnitActionWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestDistrictLaunchUnitActionRequestBody = {
  action: "activate_unit" | "pause_unit" | "create_capacity_plan" | "open_review_triage";
  note?: string;
  organizationUnitId: string;
};

type TestWorkOrder = {
  id: string;
  status: "open" | "in_progress";
};

type TestDistrictLaunchResult = {
  workOrder: TestWorkOrder;
};

type TestSnapshot = {
  districtLaunch: {
    activeUnits: number;
  };
};

type TestDistrictConsole = {
  units: {
    id: string;
    status: "active" | "implementation";
  }[];
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerDistrictLaunchUnitActionWriteAuthorizationError["status"];

  constructor(
    status: WorkerDistrictLaunchUnitActionWriteAuthorizationError["status"],
    code: string
  ) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const writeNow = new Date("2026-07-05T14:00:00.000Z");
const consoleGeneratedAt = new Date("2026-07-05T14:00:01.000Z");
const consoleNow = new Date("2026-07-05T14:00:02.000Z");

function districtLaunchUnitActionWriteConfig(
  overrides: Partial<WorkerDistrictLaunchUnitActionWriteRoutesConfig> = {}
): WorkerDistrictLaunchUnitActionWriteRoutesConfig {
  return {
    districtLaunchUnitActionWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function requestBody(): TestDistrictLaunchUnitActionRequestBody {
  return {
    action: "activate_unit",
    note: "Move the pilot school into active launch status.",
    organizationUnitId: "ou_pilot_school"
  };
}

function workOrder(): TestWorkOrder {
  return {
    id: "launch_work_order_ou_pilot_school",
    status: "open"
  };
}

function snapshot(): TestSnapshot {
  return {
    districtLaunch: {
      activeUnits: 1
    }
  };
}

function districtConsole(): TestDistrictConsole {
  return {
    units: [
      {
        id: "ou_pilot_school",
        status: "active"
      }
    ]
  };
}

function createRouteHarness(input: {
  config?: WorkerDistrictLaunchUnitActionWriteRoutesConfig;
  env?: WorkerDistrictLaunchUnitActionWriteRoutesContext<
    WorkerDistrictLaunchUnitActionWriteRoutesConfig
  >["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerDistrictLaunchUnitActionWriteRoutesContext<
        WorkerDistrictLaunchUnitActionWriteRoutesConfig
      >
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? districtLaunchUnitActionWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/district-launch-console/actions", {
      body: JSON.stringify(requestBody()),
      headers: {
        "Content-Type": "application/json",
        "X-Digentra-Tenant-Id": "tenant_northview"
      },
      method: "POST"
    });

  function getContextValue(key: "config"): WorkerDistrictLaunchUnitActionWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerDistrictLaunchUnitActionWriteRoutesConfig | string {
    return key === "config" ? config : "req_district_launch_action_routes";
  }

  const context: WorkerDistrictLaunchUnitActionWriteRoutesContext<
    WorkerDistrictLaunchUnitActionWriteRoutesConfig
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
          c: WorkerDistrictLaunchUnitActionWriteRoutesContext<
            WorkerDistrictLaunchUnitActionWriteRoutesConfig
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
  overrides: Partial<Parameters<typeof registerWorkerDistrictLaunchUnitActionWriteRoutes<
    WorkerDistrictLaunchUnitActionWriteRoutesConfig,
    TestDependencies,
    TestDistrictLaunchUnitActionRequestBody,
    TestDistrictLaunchResult,
    TestSnapshot,
    TestDistrictConsole
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const now = vi
    .fn()
    .mockReturnValueOnce(writeNow)
    .mockReturnValueOnce(consoleGeneratedAt)
    .mockReturnValueOnce(consoleNow);
  const defaults: Parameters<typeof registerWorkerDistrictLaunchUnitActionWriteRoutes<
    WorkerDistrictLaunchUnitActionWriteRoutesConfig,
    TestDependencies,
    TestDistrictLaunchUnitActionRequestBody,
    TestDistrictLaunchResult,
    TestSnapshot,
    TestDistrictConsole
  >>[1] = {
    applyDistrictLaunchUnitAction: vi.fn(async () => ({ workOrder: workOrder() })),
    dependencies,
    inputFromRequest: vi.fn(async () => requestBody()),
    isAuthorizationError: (error) =>
      error instanceof TestRouteError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined,
    now,
    readDistrictLaunchConsole: vi.fn(async () => districtConsole()),
    readEnterpriseSnapshot: vi.fn(async () => snapshot()),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerDistrictLaunchUnitActionWriteRoutes<
    WorkerDistrictLaunchUnitActionWriteRoutesConfig,
    TestDependencies,
    TestDistrictLaunchUnitActionRequestBody,
    TestDistrictLaunchResult,
    TestSnapshot,
    TestDistrictConsole
  >(harness.app, options);

  return options;
}

describe("Worker district launch unit action write route", () => {
  it("fails closed when district launch unit actions are disabled", async () => {
    const inputFromRequest = vi.fn();
    const applyDistrictLaunchUnitAction = vi.fn();
    const readDistrictLaunchConsole = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      config: districtLaunchUnitActionWriteConfig({
        districtLaunchUnitActionWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      applyDistrictLaunchUnitAction,
      inputFromRequest,
      readDistrictLaunchConsole,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/district-launch-console/actions")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_district_launch_unit_action_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(applyDistrictLaunchUnitAction).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
    expect(readDistrictLaunchConsole).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing action bodies", async () => {
    const inputFromRequest = vi.fn();
    const applyDistrictLaunchUnitAction = vi.fn();
    const readDistrictLaunchConsole = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      config: districtLaunchUnitActionWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      applyDistrictLaunchUnitAction,
      inputFromRequest,
      readDistrictLaunchConsole,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/district-launch-console/actions")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(applyDistrictLaunchUnitAction).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
    expect(readDistrictLaunchConsole).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing action bodies", async () => {
    const inputFromRequest = vi.fn();
    const applyDistrictLaunchUnitAction = vi.fn();
    const readDistrictLaunchConsole = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      applyDistrictLaunchUnitAction,
      inputFromRequest,
      readDistrictLaunchConsole,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/district-launch-console/actions")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(applyDistrictLaunchUnitAction).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
    expect(readDistrictLaunchConsole).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing action bodies", async () => {
    const inputFromRequest = vi.fn();
    const applyDistrictLaunchUnitAction = vi.fn();
    const readDistrictLaunchConsole = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/district-launch-console/actions",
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
      applyDistrictLaunchUnitAction,
      inputFromRequest,
      readDistrictLaunchConsole,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/district-launch-console/actions")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(applyDistrictLaunchUnitAction).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
    expect(readDistrictLaunchConsole).not.toHaveBeenCalled();
  });

  it("applies district launch actions and returns console, snapshot, and work order", async () => {
    const parsedBody = requestBody();
    const actionResult = {
      workOrder: workOrder()
    };
    const enterpriseSnapshot = snapshot();
    const consoleResult = districtConsole();
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      applyDistrictLaunchUnitAction: vi.fn(async () => actionResult),
      inputFromRequest: vi.fn(async () => parsedBody),
      readDistrictLaunchConsole: vi.fn(async () => consoleResult),
      readEnterpriseSnapshot: vi.fn(async () => enterpriseSnapshot)
    });

    const response = await harness.routes
      .get("/api/enterprise/district-launch-console/actions")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: {
        console: consoleResult,
        snapshot: enterpriseSnapshot,
        workOrder: actionResult.workOrder
      },
      success: true
    });
    expect(options.inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(options.applyDistrictLaunchUnitAction).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: districtLaunchUnitActionWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: writeNow,
      request: harness.context.req.raw,
      requestBody: parsedBody,
      requestId: "req_district_launch_action_routes",
      tenantExternalKey: "tenant_northview"
    });
    expect(options.readEnterpriseSnapshot).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: districtLaunchUnitActionWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      dependencies: options.dependencies,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
    expect(options.readDistrictLaunchConsole).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: districtLaunchUnitActionWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      generatedAt: consoleGeneratedAt,
      now: consoleNow,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      applyDistrictLaunchUnitAction: vi.fn(async () => {
        throw new TestRouteError(403, "district_launch_unit_scope_denied");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/district-launch-console/actions")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "district_launch_unit_scope_denied",
      success: false
    });
  });

  it("redacts unexpected failures from responses", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      applyDistrictLaunchUnitAction: vi.fn(async () => {
        throw new Error("postgres://fixture-user:fixture-password@db.invalid");
      })
    });

    try {
      const response = await harness.routes
        .get("/api/enterprise/district-launch-console/actions")
        ?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "district_launch_unit_action_unavailable",
        requestId: "req_district_launch_action_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("password");
      expect(consoleError).toHaveBeenCalledWith(
        JSON.stringify({
          error: "district_launch_unit_action_write_model_failed",
          errorType: "Error",
          requestId: "req_district_launch_action_routes",
          service: serviceName
        })
      );
    } finally {
      consoleError.mockRestore();
    }
  });
});
