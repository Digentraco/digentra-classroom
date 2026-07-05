import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerOrganizationUnitCreateWriteRoutes,
  type WorkerOrganizationUnitCreateWriteAuthorizationError,
  type WorkerOrganizationUnitCreateWriteRoutesConfig,
  type WorkerOrganizationUnitCreateWriteRoutesContext
} from "./organizationUnitCreateWriteRoutes";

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

type TestOrganizationUnit = {
  id: string;
  name: string;
  status: string;
  tenantId: string;
  type: string;
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerOrganizationUnitCreateWriteAuthorizationError["status"];

  constructor(status: WorkerOrganizationUnitCreateWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const routePath = "/api/enterprise/organization-units";
const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-06T18:15:00.000Z");

function organizationUnitCreateWriteConfig(
  overrides: Partial<WorkerOrganizationUnitCreateWriteRoutesConfig> = {}
): WorkerOrganizationUnitCreateWriteRoutesConfig {
  return {
    organizationUnitCreateWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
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

function organizationUnit(): TestOrganizationUnit {
  return {
    id: "org_northview_high",
    name: "Northview High",
    status: "active",
    tenantId: "tenant_northview",
    type: "school"
  };
}

function organizationUnitCreateRequest(headers: Record<string, string> = {}) {
  return new Request("https://api.digentra.example/api/enterprise/organization-units", {
    body: JSON.stringify(organizationUnitInput()),
    headers: {
      "Content-Type": "application/json",
      "X-Digentra-Tenant-Id": "tenant_northview",
      ...headers
    },
    method: "POST"
  });
}

function createRouteHarness(input: {
  config?: WorkerOrganizationUnitCreateWriteRoutesConfig;
  env?: WorkerOrganizationUnitCreateWriteRoutesContext<WorkerOrganizationUnitCreateWriteRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerOrganizationUnitCreateWriteRoutesContext<WorkerOrganizationUnitCreateWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? organizationUnitCreateWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request = input.request ?? organizationUnitCreateRequest();

  function getContextValue(key: "config"): WorkerOrganizationUnitCreateWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerOrganizationUnitCreateWriteRoutesConfig | string {
    return key === "config" ? config : "req_organization_unit_create_routes";
  }

  const context: WorkerOrganizationUnitCreateWriteRoutesContext<WorkerOrganizationUnitCreateWriteRoutesConfig> = {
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
          c: WorkerOrganizationUnitCreateWriteRoutesContext<WorkerOrganizationUnitCreateWriteRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerOrganizationUnitCreateWriteRoutes<
    WorkerOrganizationUnitCreateWriteRoutesConfig,
    TestDependencies,
    TestOrganizationUnitInput,
    TestOrganizationUnit
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerOrganizationUnitCreateWriteRoutes<
    WorkerOrganizationUnitCreateWriteRoutesConfig,
    TestDependencies,
    TestOrganizationUnitInput,
    TestOrganizationUnit
  >>[1] = {
    createOrganizationUnit: vi.fn(async () => organizationUnit()),
    dependencies,
    inputFromRequest: vi.fn(async () => organizationUnitInput()),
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

  registerWorkerOrganizationUnitCreateWriteRoutes<
    WorkerOrganizationUnitCreateWriteRoutesConfig,
    TestDependencies,
    TestOrganizationUnitInput,
    TestOrganizationUnit
  >(harness.app, options);

  return options;
}

describe("Worker organization unit create write route", () => {
  it("fails closed when organization unit creation is disabled", async () => {
    const inputFromRequest = vi.fn();
    const createOrganizationUnit = vi.fn();
    const harness = createRouteHarness({
      config: organizationUnitCreateWriteConfig({
        organizationUnitCreateWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createOrganizationUnit,
      inputFromRequest
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_organization_unit_create_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createOrganizationUnit).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing organization unit bodies", async () => {
    const inputFromRequest = vi.fn();
    const createOrganizationUnit = vi.fn();
    const harness = createRouteHarness({
      config: organizationUnitCreateWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createOrganizationUnit,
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
    expect(createOrganizationUnit).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing organization unit bodies", async () => {
    const inputFromRequest = vi.fn();
    const createOrganizationUnit = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      createOrganizationUnit,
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
    expect(createOrganizationUnit).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing organization unit bodies", async () => {
    const inputFromRequest = vi.fn();
    const createOrganizationUnit = vi.fn();
    const harness = createRouteHarness({
      request: organizationUnitCreateRequest({
        "X-Digentra-Tenant-Id": ""
      })
    });
    registerHarnessRoutes(harness, {
      createOrganizationUnit,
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
    expect(createOrganizationUnit).not.toHaveBeenCalled();
  });

  it("creates organization units through the delegated PostgreSQL write model", async () => {
    const requestBody = organizationUnitInput();
    const inputFromRequest = vi.fn(async () => requestBody);
    const createOrganizationUnit = vi.fn(async () => organizationUnit());
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      createOrganizationUnit,
      inputFromRequest
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(201);
    expect(body).toEqual({
      result: {
        organizationUnit: organizationUnit()
      },
      success: true
    });
    expect(inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(createOrganizationUnit).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: organizationUnitCreateWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody,
      requestId: "req_organization_unit_create_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      createOrganizationUnit: vi.fn(async () => {
        throw new TestRouteError(409, "organization_unit_policy_gate_blocked");
      })
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(409);
    expect(body).toEqual({
      error: "organization_unit_policy_gate_blocked",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("TestRouteError");
  });

  it("redacts unexpected organization unit create failures", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      createOrganizationUnit: vi.fn(async () => {
        throw new TypeError("postgres://hyperdrive.internal/leaked");
      })
    });

    try {
      const response = await harness.routes.get(routePath)?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "organization_unit_create_unavailable",
        requestId: "req_organization_unit_create_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(consoleError).toHaveBeenCalledTimes(1);
      const logEntry = JSON.parse(String(consoleError.mock.calls[0]?.[0]));
      expect(logEntry).toEqual({
        error: "organization_unit_create_write_model_failed",
        errorType: "TypeError",
        requestId: "req_organization_unit_create_routes",
        service: serviceName
      });
      expect(JSON.stringify(logEntry)).not.toContain("postgres://");
    } finally {
      consoleError.mockRestore();
    }
  });
});
