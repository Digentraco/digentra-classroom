import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerOrganizationUnitUpdateWriteRoutes,
  type WorkerOrganizationUnitUpdateWriteAuthorizationError,
  type WorkerOrganizationUnitUpdateWriteRoutesConfig,
  type WorkerOrganizationUnitUpdateWriteRoutesContext
} from "./organizationUnitUpdateWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestOrganizationUnitInput = {
  adminUserIds: string[];
  domain?: string;
  gradeBands: string[];
  name: string;
  parentId?: string;
  status: "implementation" | "active" | "archived";
  studentLimit: number;
  teacherSeatLimit: number;
  type: "district" | "school" | "department";
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T02:15:00.000Z");

function organizationUnitUpdateWriteConfig(
  overrides: Partial<WorkerOrganizationUnitUpdateWriteRoutesConfig> = {}
): WorkerOrganizationUnitUpdateWriteRoutesConfig {
  return {
    organizationUnitUpdateWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerOrganizationUnitUpdateWriteRoutesConfig;
  env?: WorkerOrganizationUnitUpdateWriteRoutesContext<WorkerOrganizationUnitUpdateWriteRoutesConfig>["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerOrganizationUnitUpdateWriteRoutesContext<WorkerOrganizationUnitUpdateWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? organizationUnitUpdateWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const params = input.params ?? {
    id: "org_northview_high"
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/organization-units/org_northview_high", {
      headers: {
        "X-Digentra-Tenant-Id": "tenant_northview"
      }
    });

  function getContextValue(key: "config"): WorkerOrganizationUnitUpdateWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerOrganizationUnitUpdateWriteRoutesConfig | string {
    return key === "config" ? config : "req_organization_unit_update_routes";
  }

  const context: WorkerOrganizationUnitUpdateWriteRoutesContext<WorkerOrganizationUnitUpdateWriteRoutesConfig> = {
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
      patch(
        path: string,
        handler: (
          c: WorkerOrganizationUnitUpdateWriteRoutesContext<WorkerOrganizationUnitUpdateWriteRoutesConfig>
        ) => Response | Promise<Response>
      ) {
        routes.set(path, handler);
      }
    },
    context,
    routes
  };
}

function organizationUnitInput(): TestOrganizationUnitInput {
  return {
    adminUserIds: ["user_admin"],
    domain: "northview.edu",
    gradeBands: ["9-12"],
    name: "Northview High",
    parentId: "org_district",
    status: "active",
    studentLimit: 2500,
    teacherSeatLimit: 220,
    type: "school"
  };
}

function registerHarnessRoutes(
  harness: ReturnType<typeof createRouteHarness>,
  overrides: Partial<Parameters<typeof registerWorkerOrganizationUnitUpdateWriteRoutes<
    WorkerOrganizationUnitUpdateWriteRoutesConfig,
    TestDependencies,
    TestOrganizationUnitInput
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerOrganizationUnitUpdateWriteRoutes<
    WorkerOrganizationUnitUpdateWriteRoutesConfig,
    TestDependencies,
    TestOrganizationUnitInput
  >>[1] = {
    dependencies,
    inputFromRequest: vi.fn(async () => organizationUnitInput()),
    isAuthorizationError: () => undefined,
    now: () => fixedNow,
    pathParam: vi.fn((value) => value?.trim() ?? ""),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName,
    updateOrganizationUnit: vi.fn(async () => ({ id: "org_northview_high", name: "Northview High" }))
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerOrganizationUnitUpdateWriteRoutes<
    WorkerOrganizationUnitUpdateWriteRoutesConfig,
    TestDependencies,
    TestOrganizationUnitInput
  >(harness.app, options);

  return options;
}

describe("Worker organization unit update write route", () => {
  it("fails closed when organization unit updates are disabled", async () => {
    const inputFromRequest = vi.fn();
    const updateOrganizationUnit = vi.fn();
    const harness = createRouteHarness({
      config: organizationUnitUpdateWriteConfig({
        organizationUnitUpdateWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateOrganizationUnit
    });

    const response = await harness.routes
      .get("/api/enterprise/organization-units/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_organization_unit_update_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateOrganizationUnit).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing organization unit bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateOrganizationUnit = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateOrganizationUnit
    });

    const response = await harness.routes
      .get("/api/enterprise/organization-units/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateOrganizationUnit).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing organization unit bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateOrganizationUnit = vi.fn();
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/organization-units/org_northview_high")
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateOrganizationUnit
    });

    const response = await harness.routes
      .get("/api/enterprise/organization-units/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateOrganizationUnit).not.toHaveBeenCalled();
  });

  it("validates the path parameter before parsing organization unit bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateOrganizationUnit = vi.fn();
    const authorizationError: WorkerOrganizationUnitUpdateWriteAuthorizationError = {
      code: "invalid_path_parameter",
      status: 400
    };
    const harness = createRouteHarness({
      params: {
        id: ""
      }
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      isAuthorizationError: () => authorizationError,
      pathParam: vi.fn(() => {
        throw new Error("invalid organization unit id");
      }),
      updateOrganizationUnit
    });

    const response = await harness.routes
      .get("/api/enterprise/organization-units/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_path_parameter",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("invalid organization unit id");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateOrganizationUnit).not.toHaveBeenCalled();
  });

  it("updates organization units through the delegated write model", async () => {
    const requestBody = organizationUnitInput();
    const inputFromRequest = vi.fn(async () => requestBody);
    const pathParam = vi.fn(() => "org_northview_high");
    const updateOrganizationUnit = vi.fn(async () => ({
      id: "org_northview_high",
      name: "Northview High"
    }));
    const harness = createRouteHarness({
      params: {
        id: " org_northview_high "
      }
    });
    const options = registerHarnessRoutes(harness, {
      inputFromRequest,
      pathParam,
      updateOrganizationUnit
    });

    const response = await harness.routes
      .get("/api/enterprise/organization-units/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: {
        organizationUnit: {
          id: "org_northview_high",
          name: "Northview High"
        }
      },
      success: true
    });
    expect(pathParam).toHaveBeenCalledWith(" org_northview_high ");
    expect(inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(updateOrganizationUnit).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: organizationUnitUpdateWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody,
      requestId: "req_organization_unit_update_routes",
      tenantExternalKey: "tenant_northview",
      unitExternalKey: "org_northview_high"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const authorizationError: WorkerOrganizationUnitUpdateWriteAuthorizationError = {
      code: "enterprise_permission_denied",
      status: 403
    };
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      isAuthorizationError: () => authorizationError,
      updateOrganizationUnit: vi.fn(async () => {
        throw new Error("simulated organization unit update failure");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/organization-units/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "enterprise_permission_denied",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("simulated organization unit update failure");
  });
});
