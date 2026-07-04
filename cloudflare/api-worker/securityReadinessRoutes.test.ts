import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerSecurityReadinessRoutes,
  type WorkerSecurityReadinessAuthorizationError,
  type WorkerSecurityReadinessRoutesConfig,
  type WorkerSecurityReadinessRoutesContext
} from "./securityReadinessRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-04T13:30:00.000Z");

function securityReadinessConfig(
  overrides: Partial<WorkerSecurityReadinessRoutesConfig> = {}
): WorkerSecurityReadinessRoutesConfig {
  return {
    idpDirectoryReadinessReadModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    ssoReadinessReadModelEnabled: true,
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerSecurityReadinessRoutesConfig;
  env?: WorkerSecurityReadinessRoutesContext<WorkerSecurityReadinessRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerSecurityReadinessRoutesContext<WorkerSecurityReadinessRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? securityReadinessConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/security/idp-directory-readiness", {
      headers: {
        "X-Digentra-Tenant-Id": "tenant_northview"
      }
    });

  function getContextValue(key: "config"): WorkerSecurityReadinessRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerSecurityReadinessRoutesConfig | string {
    if (key === "config") {
      return config;
    }

    return "req_security_readiness_routes";
  }

  const context: WorkerSecurityReadinessRoutesContext<WorkerSecurityReadinessRoutesConfig> = {
    env,
    req: {
      raw: request
    },
    get: getContextValue,
    json(body, status = 200) {
      return new Response(JSON.stringify(body), {
        status
      });
    }
  };

  return {
    app: {
      get(
        path: string,
        handler: (
          c: WorkerSecurityReadinessRoutesContext<WorkerSecurityReadinessRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerSecurityReadinessRoutes<
    WorkerSecurityReadinessRoutesConfig,
    TestDependencies
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerSecurityReadinessRoutes<
    WorkerSecurityReadinessRoutesConfig,
    TestDependencies
  >>[1] = {
    dependencies,
    isAuthorizationError: () => undefined,
    now: () => fixedNow,
    readIdpDirectoryReadiness: vi.fn(async () => ({ idp: true })),
    readSsoReadiness: vi.fn(async () => ({ sso: true })),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerSecurityReadinessRoutes<
    WorkerSecurityReadinessRoutesConfig,
    TestDependencies
  >(harness.app, options);

  return options;
}

describe("Worker security readiness routes", () => {
  it("fails closed when IdP directory readiness is disabled", async () => {
    const readIdpDirectoryReadiness = vi.fn();
    const harness = createRouteHarness({
      config: securityReadinessConfig({
        idpDirectoryReadinessReadModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      readIdpDirectoryReadiness
    });

    const response = await harness.routes
      .get("/api/enterprise/security/idp-directory-readiness")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_idp_directory_readiness_read_model_route_disabled",
      success: false
    });
    expect(readIdpDirectoryReadiness).not.toHaveBeenCalled();
  });

  it("returns IdP directory readiness from the delegated reader", async () => {
    const readIdpDirectoryReadiness = vi.fn(async () => ({ idp: true }));
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      readIdpDirectoryReadiness
    });

    const response = await harness.routes
      .get("/api/enterprise/security/idp-directory-readiness")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      success: true,
      summary: {
        idp: true
      }
    });
    expect(readIdpDirectoryReadiness).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: securityReadinessConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("returns SSO readiness from the delegated reader", async () => {
    const readSsoReadiness = vi.fn(async () => ({ sso: true }));
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/security/sso-readiness", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      })
    });
    const options = registerHarnessRoutes(harness, {
      readSsoReadiness
    });

    const response = await harness.routes
      .get("/api/enterprise/security/sso-readiness")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      success: true,
      summary: {
        sso: true
      }
    });
    expect(readSsoReadiness).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: securityReadinessConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors", async () => {
    const authorizationError: WorkerSecurityReadinessAuthorizationError = {
      code: "enterprise_session_required",
      status: 401
    };
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      isAuthorizationError: () => authorizationError,
      readIdpDirectoryReadiness: vi.fn(async () => {
        throw new Error("simulated security readiness failure");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/security/idp-directory-readiness")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(401);
    expect(body).toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("simulated security readiness failure");
  });
});
