import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerTenantLaunchActivationWriteRoutes,
  type WorkerTenantLaunchActivationWriteAuthorizationError,
  type WorkerTenantLaunchActivationWriteRoutesConfig,
  type WorkerTenantLaunchActivationWriteRoutesContext
} from "./tenantLaunchActivationWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestTenantLaunchActivationRequestBody = {
  acknowledgeWarnings?: boolean;
};

type TestSnapshot = {
  implementation: {
    activationStatus: "active" | "implementation";
  };
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerTenantLaunchActivationWriteAuthorizationError["status"];

  constructor(
    status: WorkerTenantLaunchActivationWriteAuthorizationError["status"],
    code: string
  ) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T12:15:00.000Z");

function tenantLaunchActivationWriteConfig(
  overrides: Partial<WorkerTenantLaunchActivationWriteRoutesConfig> = {}
): WorkerTenantLaunchActivationWriteRoutesConfig {
  return {
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    tenantLaunchActivationWriteModelEnabled: true,
    ...overrides
  };
}

function requestBody(): TestTenantLaunchActivationRequestBody {
  return {
    acknowledgeWarnings: true
  };
}

function snapshot(): TestSnapshot {
  return {
    implementation: {
      activationStatus: "active"
    }
  };
}

function createRouteHarness(input: {
  config?: WorkerTenantLaunchActivationWriteRoutesConfig;
  env?: WorkerTenantLaunchActivationWriteRoutesContext<
    WorkerTenantLaunchActivationWriteRoutesConfig
  >["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerTenantLaunchActivationWriteRoutesContext<
        WorkerTenantLaunchActivationWriteRoutesConfig
      >
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? tenantLaunchActivationWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/implementation/activate", {
      body: JSON.stringify(requestBody()),
      headers: {
        "Content-Type": "application/json",
        "X-Digentra-Tenant-Id": "tenant_northview"
      },
      method: "POST"
    });

  function getContextValue(key: "config"): WorkerTenantLaunchActivationWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerTenantLaunchActivationWriteRoutesConfig | string {
    return key === "config" ? config : "req_tenant_launch_activation_routes";
  }

  const context: WorkerTenantLaunchActivationWriteRoutesContext<
    WorkerTenantLaunchActivationWriteRoutesConfig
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
          c: WorkerTenantLaunchActivationWriteRoutesContext<
            WorkerTenantLaunchActivationWriteRoutesConfig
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
  overrides: Partial<Parameters<typeof registerWorkerTenantLaunchActivationWriteRoutes<
    WorkerTenantLaunchActivationWriteRoutesConfig,
    TestDependencies,
    TestTenantLaunchActivationRequestBody,
    TestSnapshot
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerTenantLaunchActivationWriteRoutes<
    WorkerTenantLaunchActivationWriteRoutesConfig,
    TestDependencies,
    TestTenantLaunchActivationRequestBody,
    TestSnapshot
  >>[1] = {
    activateTenantLaunch: vi.fn(async () => undefined),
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

  registerWorkerTenantLaunchActivationWriteRoutes<
    WorkerTenantLaunchActivationWriteRoutesConfig,
    TestDependencies,
    TestTenantLaunchActivationRequestBody,
    TestSnapshot
  >(harness.app, options);

  return options;
}

describe("Worker tenant launch activation write route", () => {
  it("fails closed when tenant launch activation writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const activateTenantLaunch = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      config: tenantLaunchActivationWriteConfig({
        tenantLaunchActivationWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      activateTenantLaunch,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/implementation/activate")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_tenant_launch_activation_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(activateTenantLaunch).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing activation bodies", async () => {
    const inputFromRequest = vi.fn();
    const activateTenantLaunch = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      config: tenantLaunchActivationWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      activateTenantLaunch,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/implementation/activate")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(activateTenantLaunch).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing activation bodies", async () => {
    const inputFromRequest = vi.fn();
    const activateTenantLaunch = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      activateTenantLaunch,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/implementation/activate")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(activateTenantLaunch).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing activation bodies", async () => {
    const inputFromRequest = vi.fn();
    const activateTenantLaunch = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/implementation/activate", {
        body: JSON.stringify(requestBody()),
        headers: {
          "Content-Type": "application/json"
        },
        method: "POST"
      })
    });
    registerHarnessRoutes(harness, {
      activateTenantLaunch,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/implementation/activate")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(activateTenantLaunch).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("activates tenant launch and hydrates the enterprise snapshot", async () => {
    const parsedBody = requestBody();
    const enterpriseSnapshot = snapshot();
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      activateTenantLaunch: vi.fn(async () => undefined),
      inputFromRequest: vi.fn(async () => parsedBody),
      readEnterpriseSnapshot: vi.fn(async () => enterpriseSnapshot)
    });

    const response = await harness.routes
      .get("/api/enterprise/implementation/activate")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      snapshot: enterpriseSnapshot,
      success: true
    });
    expect(options.inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(options.activateTenantLaunch).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: tenantLaunchActivationWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: parsedBody,
      requestId: "req_tenant_launch_activation_routes",
      tenantExternalKey: "tenant_northview"
    });
    expect(options.readEnterpriseSnapshot).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: tenantLaunchActivationWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      dependencies: options.dependencies,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      activateTenantLaunch: vi.fn(async () => {
        throw new TestRouteError(409, "tenant_launch_activation_status_blocked");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/implementation/activate")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(409);
    expect(body).toEqual({
      error: "tenant_launch_activation_status_blocked",
      success: false
    });
  });

  it("redacts unexpected failures from responses", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      activateTenantLaunch: vi.fn(async () => {
        throw new Error("postgres://fixture-user:fixture-password@db.invalid");
      })
    });

    try {
      const response = await harness.routes
        .get("/api/enterprise/implementation/activate")
        ?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "tenant_launch_activation_unavailable",
        requestId: "req_tenant_launch_activation_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("password");
      expect(consoleError).toHaveBeenCalledWith(
        JSON.stringify({
          error: "tenant_launch_activation_write_model_failed",
          errorType: "Error",
          requestId: "req_tenant_launch_activation_routes",
          service: serviceName
        })
      );
    } finally {
      consoleError.mockRestore();
    }
  });
});
