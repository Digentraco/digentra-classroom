import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerSsoHardeningWriteRoutes,
  type WorkerSsoHardeningWriteAuthorizationError,
  type WorkerSsoHardeningWriteRoutesConfig,
  type WorkerSsoHardeningWriteRoutesContext
} from "./ssoHardeningWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestSsoHardeningRequestBody = {
  adminGroup?: string;
  organizationUnitId?: string;
  provider?: string;
  staffEmailDomain?: string;
};

type TestSsoHardeningResult = {
  mappings: {
    id: string;
    matchType: string;
  }[];
  sso: {
    provider: string;
    status: "connected" | "not_connected";
  };
  ssoReadiness: {
    status: "ready" | "watch" | "blocked";
  };
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerSsoHardeningWriteAuthorizationError["status"];

  constructor(status: WorkerSsoHardeningWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const routePath = "/api/enterprise/security/sso-hardening";
const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T11:40:00.000Z");

function ssoHardeningWriteConfig(
  overrides: Partial<WorkerSsoHardeningWriteRoutesConfig> = {}
): WorkerSsoHardeningWriteRoutesConfig {
  return {
    sessionTokenAudience: "digentra-classroom-api",
    ssoHardeningWriteModelEnabled: true,
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function requestBody(): TestSsoHardeningRequestBody {
  return {
    adminGroup: "District Admins",
    organizationUnitId: "org_district_northview",
    provider: "Microsoft Entra ID",
    staffEmailDomain: "staff.northview.edu"
  };
}

function hardeningResult(): TestSsoHardeningResult {
  return {
    mappings: [
      {
        id: "sso_map_staff_domain_staff_northview_edu",
        matchType: "email_domain"
      },
      {
        id: "sso_map_admin_group_District_Admins",
        matchType: "group"
      }
    ],
    sso: {
      provider: "Microsoft Entra ID",
      status: "connected"
    },
    ssoReadiness: {
      status: "ready"
    }
  };
}

function createRouteHarness(input: {
  config?: WorkerSsoHardeningWriteRoutesConfig;
  env?: WorkerSsoHardeningWriteRoutesContext<WorkerSsoHardeningWriteRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerSsoHardeningWriteRoutesContext<WorkerSsoHardeningWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? ssoHardeningWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/security/sso-hardening", {
      body: JSON.stringify(requestBody()),
      headers: {
        "Content-Type": "application/json",
        "X-Digentra-Tenant-Id": "tenant_northview"
      },
      method: "POST"
    });

  function getContextValue(key: "config"): WorkerSsoHardeningWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerSsoHardeningWriteRoutesConfig | string {
    return key === "config" ? config : "req_sso_hardening_routes";
  }

  const context: WorkerSsoHardeningWriteRoutesContext<
    WorkerSsoHardeningWriteRoutesConfig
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
          c: WorkerSsoHardeningWriteRoutesContext<WorkerSsoHardeningWriteRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerSsoHardeningWriteRoutes<
    WorkerSsoHardeningWriteRoutesConfig,
    TestDependencies,
    TestSsoHardeningRequestBody,
    TestSsoHardeningResult
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerSsoHardeningWriteRoutes<
    WorkerSsoHardeningWriteRoutesConfig,
    TestDependencies,
    TestSsoHardeningRequestBody,
    TestSsoHardeningResult
  >>[1] = {
    dependencies,
    hardenSsoReadiness: vi.fn(async () => hardeningResult()),
    inputFromRequest: vi.fn(async () => requestBody()),
    isAuthorizationError: (error) =>
      error instanceof TestRouteError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined,
    now: () => fixedNow,
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerSsoHardeningWriteRoutes<
    WorkerSsoHardeningWriteRoutesConfig,
    TestDependencies,
    TestSsoHardeningRequestBody,
    TestSsoHardeningResult
  >(harness.app, options);

  return options;
}

describe("Worker SSO hardening write route", () => {
  it("fails closed when SSO hardening writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const hardenSsoReadiness = vi.fn();
    const harness = createRouteHarness({
      config: ssoHardeningWriteConfig({
        ssoHardeningWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      hardenSsoReadiness,
      inputFromRequest
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_sso_hardening_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(hardenSsoReadiness).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing hardening bodies", async () => {
    const inputFromRequest = vi.fn();
    const hardenSsoReadiness = vi.fn();
    const harness = createRouteHarness({
      config: ssoHardeningWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      hardenSsoReadiness,
      inputFromRequest
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(hardenSsoReadiness).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing hardening bodies", async () => {
    const inputFromRequest = vi.fn();
    const hardenSsoReadiness = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      hardenSsoReadiness,
      inputFromRequest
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
    expect(hardenSsoReadiness).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing hardening bodies", async () => {
    const inputFromRequest = vi.fn();
    const hardenSsoReadiness = vi.fn();
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/security/sso-hardening",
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
      hardenSsoReadiness,
      inputFromRequest
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(hardenSsoReadiness).not.toHaveBeenCalled();
  });

  it("hardens SSO readiness through the delegated write model", async () => {
    const parsedBody = requestBody();
    const inputFromRequest = vi.fn(async () => parsedBody);
    const hardenSsoReadiness = vi.fn(async () => hardeningResult());
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      hardenSsoReadiness,
      inputFromRequest
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: hardeningResult(),
      success: true
    });
    expect(inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(hardenSsoReadiness).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: ssoHardeningWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: parsedBody,
      requestId: "req_sso_hardening_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      hardenSsoReadiness: vi.fn(async () => {
        throw new TestRouteError(403, "enterprise_permission_required");
      })
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "enterprise_permission_required",
      success: false
    });
  });

  it("redacts unexpected hardening failures from responses", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      hardenSsoReadiness: vi.fn(async () => {
        throw new Error("postgres://fixture-user:fixture-password@db.invalid");
      })
    });

    try {
      const response = await harness.routes.get(routePath)?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "sso_hardening_unavailable",
        requestId: "req_sso_hardening_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(consoleError).toHaveBeenCalledWith(
        expect.stringContaining('"error":"sso_hardening_write_model_failed"')
      );
      expect(consoleError.mock.calls.flat().join(" ")).not.toContain("postgres://");
    } finally {
      consoleError.mockRestore();
    }
  });
});
