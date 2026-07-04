import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerSsoConfigurationWriteRoutes,
  type WorkerSsoConfigurationWriteAuthorizationError,
  type WorkerSsoConfigurationWriteRoutesConfig,
  type WorkerSsoConfigurationWriteRoutesContext
} from "./ssoConfigurationWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestSsoConfigurationInput = {
  enforcedForStaff: boolean;
  enforcedForStudents: boolean;
  provider: string;
  status: string;
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T01:00:00.000Z");

function ssoConfigurationWriteConfig(
  overrides: Partial<WorkerSsoConfigurationWriteRoutesConfig> = {}
): WorkerSsoConfigurationWriteRoutesConfig {
  return {
    sessionTokenAudience: "digentra-classroom-api",
    ssoWriteModelEnabled: true,
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerSsoConfigurationWriteRoutesConfig;
  env?: WorkerSsoConfigurationWriteRoutesContext<WorkerSsoConfigurationWriteRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerSsoConfigurationWriteRoutesContext<WorkerSsoConfigurationWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? ssoConfigurationWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/sso", {
      headers: {
        "X-Digentra-Tenant-Id": "tenant_northview"
      }
    });

  function getContextValue(key: "config"): WorkerSsoConfigurationWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerSsoConfigurationWriteRoutesConfig | string {
    return key === "config" ? config : "req_sso_configuration_routes";
  }

  const context: WorkerSsoConfigurationWriteRoutesContext<WorkerSsoConfigurationWriteRoutesConfig> = {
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
      patch(
        path: string,
        handler: (
          c: WorkerSsoConfigurationWriteRoutesContext<WorkerSsoConfigurationWriteRoutesConfig>
        ) => Response | Promise<Response>
      ) {
        routes.set(path, handler);
      }
    },
    context,
    routes
  };
}

function ssoConfigurationInput(): TestSsoConfigurationInput {
  return {
    enforcedForStaff: true,
    enforcedForStudents: false,
    provider: "oidc",
    status: "configured"
  };
}

function registerHarnessRoutes(
  harness: ReturnType<typeof createRouteHarness>,
  overrides: Partial<Parameters<typeof registerWorkerSsoConfigurationWriteRoutes<
    WorkerSsoConfigurationWriteRoutesConfig,
    TestDependencies,
    TestSsoConfigurationInput
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerSsoConfigurationWriteRoutes<
    WorkerSsoConfigurationWriteRoutesConfig,
    TestDependencies,
    TestSsoConfigurationInput
  >>[1] = {
    dependencies,
    inputFromRequest: vi.fn(async () => ssoConfigurationInput()),
    isAuthorizationError: () => undefined,
    now: () => fixedNow,
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName,
    updateSsoConfiguration: vi.fn(async () => ({ provider: "oidc" }))
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerSsoConfigurationWriteRoutes<
    WorkerSsoConfigurationWriteRoutesConfig,
    TestDependencies,
    TestSsoConfigurationInput
  >(harness.app, options);

  return options;
}

describe("Worker SSO configuration write route", () => {
  it("fails closed when SSO writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const updateSsoConfiguration = vi.fn();
    const harness = createRouteHarness({
      config: ssoConfigurationWriteConfig({
        ssoWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateSsoConfiguration
    });

    const response = await harness.routes.get("/api/enterprise/sso")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_sso_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateSsoConfiguration).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing SSO configuration bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateSsoConfiguration = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateSsoConfiguration
    });

    const response = await harness.routes.get("/api/enterprise/sso")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateSsoConfiguration).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing SSO configuration bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateSsoConfiguration = vi.fn();
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/sso")
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateSsoConfiguration
    });

    const response = await harness.routes.get("/api/enterprise/sso")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateSsoConfiguration).not.toHaveBeenCalled();
  });

  it("updates SSO configuration through the delegated write model", async () => {
    const requestBody = ssoConfigurationInput();
    const inputFromRequest = vi.fn(async () => requestBody);
    const updateSsoConfiguration = vi.fn(async () => ({ provider: "oidc" }));
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      inputFromRequest,
      updateSsoConfiguration
    });

    const response = await harness.routes.get("/api/enterprise/sso")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: {
        sso: {
          provider: "oidc"
        }
      },
      success: true
    });
    expect(inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(updateSsoConfiguration).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: ssoConfigurationWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody,
      requestId: "req_sso_configuration_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const authorizationError: WorkerSsoConfigurationWriteAuthorizationError = {
      code: "enterprise_permission_denied",
      status: 403
    };
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      isAuthorizationError: () => authorizationError,
      updateSsoConfiguration: vi.fn(async () => {
        throw new Error("simulated sso configuration failure");
      })
    });

    const response = await harness.routes.get("/api/enterprise/sso")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "enterprise_permission_denied",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("simulated sso configuration failure");
  });
});
