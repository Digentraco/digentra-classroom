import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerDistrictLaunchReadRoutes,
  type WorkerDistrictLaunchReadAuthorizationError,
  type WorkerDistrictLaunchReadRoutesConfig,
  type WorkerDistrictLaunchReadRoutesContext
} from "./districtLaunchReadRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-04T16:00:00.000Z");

function districtLaunchReadConfig(
  overrides: Partial<WorkerDistrictLaunchReadRoutesConfig> = {}
): WorkerDistrictLaunchReadRoutesConfig {
  return {
    districtLaunchConsoleReadModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerDistrictLaunchReadRoutesConfig;
  env?: WorkerDistrictLaunchReadRoutesContext<WorkerDistrictLaunchReadRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerDistrictLaunchReadRoutesContext<WorkerDistrictLaunchReadRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? districtLaunchReadConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/district-launch-console", {
      headers: {
        "X-Digentra-Tenant-Id": "tenant_northview"
      }
    });

  function getContextValue(key: "config"): WorkerDistrictLaunchReadRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerDistrictLaunchReadRoutesConfig | string {
    return key === "config" ? config : "req_district_launch_read_routes";
  }

  const context: WorkerDistrictLaunchReadRoutesContext<WorkerDistrictLaunchReadRoutesConfig> = {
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
        handler: (
          c: WorkerDistrictLaunchReadRoutesContext<WorkerDistrictLaunchReadRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerDistrictLaunchReadRoutes<
    WorkerDistrictLaunchReadRoutesConfig,
    TestDependencies
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerDistrictLaunchReadRoutes<
    WorkerDistrictLaunchReadRoutesConfig,
    TestDependencies
  >>[1] = {
    dependencies,
    isAuthorizationError: () => undefined,
    now: () => fixedNow,
    readDistrictLaunchConsole: vi.fn(async () => ({ units: [] })),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerDistrictLaunchReadRoutes<
    WorkerDistrictLaunchReadRoutesConfig,
    TestDependencies
  >(harness.app, options);

  return options;
}

describe("Worker district launch read route", () => {
  it("fails closed when the district launch console read model is disabled", async () => {
    const readDistrictLaunchConsole = vi.fn();
    const harness = createRouteHarness({
      config: districtLaunchReadConfig({
        districtLaunchConsoleReadModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, { readDistrictLaunchConsole });

    const response = await harness.routes
      .get("/api/enterprise/district-launch-console")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_district_launch_console_read_model_route_disabled",
      success: false
    });
    expect(readDistrictLaunchConsole).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before district launch reads", async () => {
    const readDistrictLaunchConsole = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, { readDistrictLaunchConsole });

    const response = await harness.routes
      .get("/api/enterprise/district-launch-console")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(readDistrictLaunchConsole).not.toHaveBeenCalled();
  });

  it("returns the district launch console from the delegated reader", async () => {
    const readDistrictLaunchConsole = vi.fn(async () => ({ units: [{ id: "unit_001" }] }));
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, { readDistrictLaunchConsole });

    const response = await harness.routes
      .get("/api/enterprise/district-launch-console")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      console: {
        units: [{ id: "unit_001" }]
      },
      success: true
    });
    expect(readDistrictLaunchConsole).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: districtLaunchReadConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      generatedAt: fixedNow,
      now: fixedNow,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const authorizationError: WorkerDistrictLaunchReadAuthorizationError = {
      code: "enterprise_session_required",
      status: 401
    };
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      isAuthorizationError: () => authorizationError,
      readDistrictLaunchConsole: vi.fn(async () => {
        throw new Error("simulated district launch failure");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/district-launch-console")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(401);
    expect(body).toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("simulated district launch failure");
  });
});
