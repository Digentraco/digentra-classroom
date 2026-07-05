import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerTemplateUseWriteRoutes,
  type WorkerTemplateUseWriteAuthorizationError,
  type WorkerTemplateUseWriteRoutesConfig,
  type WorkerTemplateUseWriteRoutesContext
} from "./templateUseWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestTemplateUseInput = {
  useContext: "assignment" | "preview";
};

type TestTemplate = {
  id: string;
  lastUsedAt: string;
  organizationUnitId: string;
  organizationUnitParentId?: string;
  tenantId: string;
  title: string;
  usageCount: number;
  visibility: "district" | "school";
};

type TestPublicTemplate = Omit<TestTemplate, "organizationUnitParentId">;

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerTemplateUseWriteAuthorizationError["status"];

  constructor(status: WorkerTemplateUseWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-06T14:05:00.000Z");

function templateUseWriteConfig(
  overrides: Partial<WorkerTemplateUseWriteRoutesConfig> = {}
): WorkerTemplateUseWriteRoutesConfig {
  return {
    sessionTokenAudience: "digentra-classroom-api",
    templateUseWriteModelEnabled: true,
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function templateUseInput(): TestTemplateUseInput {
  return {
    useContext: "assignment"
  };
}

function template(): TestTemplate {
  return {
    id: "template_001",
    lastUsedAt: "2026-07-06T14:05:00.000Z",
    organizationUnitId: "org_school_northview_elementary",
    organizationUnitParentId: "district_parent_internal",
    tenantId: "tenant_northview",
    title: "Ecosystem Investigation",
    usageCount: 3,
    visibility: "school"
  };
}

function publicTemplate(input: TestTemplate): TestPublicTemplate {
  const {
    organizationUnitParentId: _organizationUnitParentId,
    ...safeTemplate
  } = input;

  return safeTemplate;
}

function templateUseRequest(headers: Record<string, string> = {}) {
  return new Request("https://api.digentra.example/api/enterprise/templates/template_001/use", {
    body: JSON.stringify({
      useContext: "assignment"
    }),
    headers: {
      "Content-Type": "application/json",
      "X-Digentra-Tenant-Id": "tenant_northview",
      ...headers
    },
    method: "POST"
  });
}

function createRouteHarness(input: {
  config?: WorkerTemplateUseWriteRoutesConfig;
  env?: WorkerTemplateUseWriteRoutesContext<WorkerTemplateUseWriteRoutesConfig>["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerTemplateUseWriteRoutesContext<WorkerTemplateUseWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? templateUseWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const params = input.params ?? {
    id: "template_001"
  };
  const request = input.request ?? templateUseRequest();

  function getContextValue(key: "config"): WorkerTemplateUseWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerTemplateUseWriteRoutesConfig | string {
    return key === "config" ? config : "req_template_use_routes";
  }

  const context: WorkerTemplateUseWriteRoutesContext<WorkerTemplateUseWriteRoutesConfig> = {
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
      post(
        path: string,
        handler: (
          c: WorkerTemplateUseWriteRoutesContext<WorkerTemplateUseWriteRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerTemplateUseWriteRoutes<
    WorkerTemplateUseWriteRoutesConfig,
    TestDependencies,
    TestTemplateUseInput,
    TestTemplate,
    TestPublicTemplate
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerTemplateUseWriteRoutes<
    WorkerTemplateUseWriteRoutesConfig,
    TestDependencies,
    TestTemplateUseInput,
    TestTemplate,
    TestPublicTemplate
  >>[1] = {
    dependencies,
    inputFromRequest: vi.fn(async () => templateUseInput()),
    isAuthorizationError: (error) =>
      error instanceof TestRouteError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined,
    now: () => fixedNow,
    pathParam: vi.fn((value) => value?.trim() ?? ""),
    publicTemplate: vi.fn(publicTemplate),
    recordTemplateUse: vi.fn(async () => template()),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerTemplateUseWriteRoutes<
    WorkerTemplateUseWriteRoutesConfig,
    TestDependencies,
    TestTemplateUseInput,
    TestTemplate,
    TestPublicTemplate
  >(harness.app, options);

  return options;
}

describe("Worker template use write route", () => {
  it("fails closed when template use writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const recordTemplateUse = vi.fn();
    const harness = createRouteHarness({
      config: templateUseWriteConfig({
        templateUseWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      recordTemplateUse
    });

    const response = await harness.routes
      .get("/api/enterprise/templates/:id/use")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_template_use_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(recordTemplateUse).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing use bodies", async () => {
    const inputFromRequest = vi.fn();
    const recordTemplateUse = vi.fn();
    const harness = createRouteHarness({
      config: templateUseWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      recordTemplateUse
    });

    const response = await harness.routes
      .get("/api/enterprise/templates/:id/use")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(recordTemplateUse).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing use bodies", async () => {
    const inputFromRequest = vi.fn();
    const recordTemplateUse = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      recordTemplateUse
    });

    const response = await harness.routes
      .get("/api/enterprise/templates/:id/use")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(recordTemplateUse).not.toHaveBeenCalled();
  });

  it("requires a tenant header before parsing use bodies", async () => {
    const inputFromRequest = vi.fn();
    const recordTemplateUse = vi.fn();
    const harness = createRouteHarness({
      request: templateUseRequest({
        "X-Digentra-Tenant-Id": ""
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      recordTemplateUse
    });

    const response = await harness.routes
      .get("/api/enterprise/templates/:id/use")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(recordTemplateUse).not.toHaveBeenCalled();
  });

  it("preserves delegated path authorization errors", async () => {
    const routeError = new TestRouteError(400, "invalid_path_parameter");
    const inputFromRequest = vi.fn();
    const recordTemplateUse = vi.fn();
    const harness = createRouteHarness({
      params: {
        id: "bad,secret"
      }
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      pathParam: vi.fn(() => {
        throw routeError;
      }),
      recordTemplateUse
    });

    const response = await harness.routes
      .get("/api/enterprise/templates/:id/use")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_path_parameter",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(recordTemplateUse).not.toHaveBeenCalled();
  });

  it("delegates parsed use requests to the PostgreSQL write model", async () => {
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness);

    const response = await harness.routes
      .get("/api/enterprise/templates/:id/use")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: {
        template: {
          id: "template_001",
          lastUsedAt: "2026-07-06T14:05:00.000Z",
          organizationUnitId: "org_school_northview_elementary",
          tenantId: "tenant_northview",
          title: "Ecosystem Investigation",
          usageCount: 3,
          visibility: "school"
        }
      },
      success: true
    });
    expect(JSON.stringify(body)).not.toContain("organizationUnitParentId");
    expect(options.pathParam).toHaveBeenCalledWith("template_001");
    expect(options.inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(options.publicTemplate).toHaveBeenCalledWith(template());
    expect(options.recordTemplateUse).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: harness.context.get("config"),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: templateUseInput(),
      requestId: "req_template_use_routes",
      templateId: "template_001",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves authorization error responses from the write model", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      recordTemplateUse: vi.fn(async () => {
        throw new TestRouteError(409, "template_unavailable");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/templates/:id/use")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(409);
    expect(body).toEqual({
      error: "template_unavailable",
      success: false
    });
  });

  it("redacts unexpected write-model errors", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      recordTemplateUse: vi.fn(async () => {
        throw new Error("postgres://should-not-leak");
      })
    });

    try {
      const response = await harness.routes
        .get("/api/enterprise/templates/:id/use")
        ?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "template_use_unavailable",
        requestId: "req_template_use_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(consoleError).toHaveBeenCalledWith(
        JSON.stringify({
          error: "template_use_write_model_failed",
          errorType: "Error",
          requestId: "req_template_use_routes",
          service: serviceName
        })
      );
    } finally {
      consoleError.mockRestore();
    }
  });
});
