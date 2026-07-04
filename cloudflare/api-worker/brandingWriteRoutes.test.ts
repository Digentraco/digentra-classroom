import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerBrandingWriteRoutes,
  type WorkerBrandingWriteAuthorizationError,
  type WorkerBrandingWriteRoutesConfig,
  type WorkerBrandingWriteRoutesContext
} from "./brandingWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestBrandingInput = {
  displayName: string;
  footerNote: string;
  primaryColor: string;
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T00:00:00.000Z");

function brandingWriteConfig(
  overrides: Partial<WorkerBrandingWriteRoutesConfig> = {}
): WorkerBrandingWriteRoutesConfig {
  return {
    brandingWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerBrandingWriteRoutesConfig;
  env?: WorkerBrandingWriteRoutesContext<WorkerBrandingWriteRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerBrandingWriteRoutesContext<WorkerBrandingWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? brandingWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/branding", {
      headers: {
        "X-Digentra-Tenant-Id": "tenant_northview"
      }
    });

  function getContextValue(key: "config"): WorkerBrandingWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(key: "config" | "requestId"): WorkerBrandingWriteRoutesConfig | string {
    return key === "config" ? config : "req_branding_routes";
  }

  const context: WorkerBrandingWriteRoutesContext<WorkerBrandingWriteRoutesConfig> = {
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
          c: WorkerBrandingWriteRoutesContext<WorkerBrandingWriteRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerBrandingWriteRoutes<
    WorkerBrandingWriteRoutesConfig,
    TestDependencies,
    TestBrandingInput
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerBrandingWriteRoutes<
    WorkerBrandingWriteRoutesConfig,
    TestDependencies,
    TestBrandingInput
  >>[1] = {
    dependencies,
    inputFromRequest: vi.fn(async () => ({
      displayName: "Northview School",
      footerNote: "Reviewed by Northview faculty.",
      primaryColor: "#14532d"
    })),
    isAuthorizationError: () => undefined,
    now: () => fixedNow,
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName,
    updateSchoolBranding: vi.fn(async () => ({ displayName: "Northview School" }))
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerBrandingWriteRoutes<
    WorkerBrandingWriteRoutesConfig,
    TestDependencies,
    TestBrandingInput
  >(harness.app, options);

  return options;
}

describe("Worker branding write route", () => {
  it("fails closed when branding writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const updateSchoolBranding = vi.fn();
    const harness = createRouteHarness({
      config: brandingWriteConfig({
        brandingWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateSchoolBranding
    });

    const response = await harness.routes.get("/api/enterprise/branding")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_branding_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateSchoolBranding).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing branding bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateSchoolBranding = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateSchoolBranding
    });

    const response = await harness.routes.get("/api/enterprise/branding")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateSchoolBranding).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing branding bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateSchoolBranding = vi.fn();
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/branding")
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateSchoolBranding
    });

    const response = await harness.routes.get("/api/enterprise/branding")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateSchoolBranding).not.toHaveBeenCalled();
  });

  it("updates branding through the delegated write model", async () => {
    const requestBody = {
      displayName: "Northview School",
      footerNote: "Reviewed by Northview faculty.",
      primaryColor: "#14532d"
    };
    const inputFromRequest = vi.fn(async () => requestBody);
    const updateSchoolBranding = vi.fn(async () => ({ displayName: "Northview School" }));
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      inputFromRequest,
      updateSchoolBranding
    });

    const response = await harness.routes.get("/api/enterprise/branding")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: {
        branding: {
          displayName: "Northview School"
        }
      },
      success: true
    });
    expect(inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(updateSchoolBranding).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: brandingWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody,
      requestId: "req_branding_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const authorizationError: WorkerBrandingWriteAuthorizationError = {
      code: "enterprise_permission_denied",
      status: 403
    };
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      isAuthorizationError: () => authorizationError,
      updateSchoolBranding: vi.fn(async () => {
        throw new Error("simulated branding failure");
      })
    });

    const response = await harness.routes.get("/api/enterprise/branding")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "enterprise_permission_denied",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("simulated branding failure");
  });
});
