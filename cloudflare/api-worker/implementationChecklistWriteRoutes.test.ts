import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerImplementationChecklistWriteRoutes,
  type WorkerImplementationChecklistWriteAuthorizationError,
  type WorkerImplementationChecklistWriteRoutesConfig,
  type WorkerImplementationChecklistWriteRoutesContext
} from "./implementationChecklistWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestImplementationChecklistStatusInput = {
  status: string;
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-04T23:00:00.000Z");

function implementationChecklistWriteConfig(
  overrides: Partial<WorkerImplementationChecklistWriteRoutesConfig> = {}
): WorkerImplementationChecklistWriteRoutesConfig {
  return {
    implementationChecklistWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerImplementationChecklistWriteRoutesConfig;
  env?: WorkerImplementationChecklistWriteRoutesContext<WorkerImplementationChecklistWriteRoutesConfig>["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerImplementationChecklistWriteRoutesContext<WorkerImplementationChecklistWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? implementationChecklistWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const params = input.params ?? {
    id: "checklist_001"
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/implementation-checklist/checklist_001", {
      headers: {
        "X-Digentra-Tenant-Id": "tenant_northview"
      }
    });

  function getContextValue(key: "config"): WorkerImplementationChecklistWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerImplementationChecklistWriteRoutesConfig | string {
    return key === "config" ? config : "req_implementation_checklist_routes";
  }

  const context: WorkerImplementationChecklistWriteRoutesContext<WorkerImplementationChecklistWriteRoutesConfig> = {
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
          c: WorkerImplementationChecklistWriteRoutesContext<WorkerImplementationChecklistWriteRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerImplementationChecklistWriteRoutes<
    WorkerImplementationChecklistWriteRoutesConfig,
    TestDependencies,
    TestImplementationChecklistStatusInput
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerImplementationChecklistWriteRoutes<
    WorkerImplementationChecklistWriteRoutesConfig,
    TestDependencies,
    TestImplementationChecklistStatusInput
  >>[1] = {
    dependencies,
    isAuthorizationError: () => undefined,
    now: () => fixedNow,
    pathParam: vi.fn((value) => value ?? ""),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName,
    statusInputFromRequest: vi.fn(async () => ({ status: "completed" })),
    updateImplementationChecklistItem: vi.fn(async () => ({ id: "checklist_001" }))
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerImplementationChecklistWriteRoutes<
    WorkerImplementationChecklistWriteRoutesConfig,
    TestDependencies,
    TestImplementationChecklistStatusInput
  >(harness.app, options);

  return options;
}

describe("Worker implementation checklist write route", () => {
  it("fails closed when implementation checklist writes are disabled", async () => {
    const statusInputFromRequest = vi.fn();
    const updateImplementationChecklistItem = vi.fn();
    const harness = createRouteHarness({
      config: implementationChecklistWriteConfig({
        implementationChecklistWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      statusInputFromRequest,
      updateImplementationChecklistItem
    });

    const response = await harness.routes
      .get("/api/enterprise/implementation-checklist/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_implementation_checklist_write_model_route_disabled",
      success: false
    });
    expect(statusInputFromRequest).not.toHaveBeenCalled();
    expect(updateImplementationChecklistItem).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing implementation checklist bodies", async () => {
    const statusInputFromRequest = vi.fn();
    const updateImplementationChecklistItem = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      statusInputFromRequest,
      updateImplementationChecklistItem
    });

    const response = await harness.routes
      .get("/api/enterprise/implementation-checklist/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(statusInputFromRequest).not.toHaveBeenCalled();
    expect(updateImplementationChecklistItem).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing implementation checklist bodies", async () => {
    const statusInputFromRequest = vi.fn();
    const updateImplementationChecklistItem = vi.fn();
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/implementation-checklist/checklist_001"
      )
    });
    registerHarnessRoutes(harness, {
      statusInputFromRequest,
      updateImplementationChecklistItem
    });

    const response = await harness.routes
      .get("/api/enterprise/implementation-checklist/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(statusInputFromRequest).not.toHaveBeenCalled();
    expect(updateImplementationChecklistItem).not.toHaveBeenCalled();
  });

  it("updates implementation checklist items with sanitized ids", async () => {
    const requestBody = { status: "completed" };
    const statusInputFromRequest = vi.fn(async () => requestBody);
    const updateImplementationChecklistItem = vi.fn(async () => ({ id: "checklist_clean" }));
    const pathParam = vi.fn(() => "checklist_clean");
    const harness = createRouteHarness({
      params: {
        id: " checklist_clean "
      }
    });
    const options = registerHarnessRoutes(harness, {
      pathParam,
      statusInputFromRequest,
      updateImplementationChecklistItem
    });

    const response = await harness.routes
      .get("/api/enterprise/implementation-checklist/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: {
        item: {
          id: "checklist_clean"
        }
      },
      success: true
    });
    expect(pathParam).toHaveBeenCalledWith(" checklist_clean ");
    expect(statusInputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(updateImplementationChecklistItem).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: implementationChecklistWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      itemId: "checklist_clean",
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody,
      requestId: "req_implementation_checklist_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const authorizationError: WorkerImplementationChecklistWriteAuthorizationError = {
      code: "enterprise_permission_denied",
      status: 403
    };
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      isAuthorizationError: () => authorizationError,
      updateImplementationChecklistItem: vi.fn(async () => {
        throw new Error("simulated implementation checklist failure");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/implementation-checklist/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "enterprise_permission_denied",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("simulated implementation checklist failure");
  });
});
