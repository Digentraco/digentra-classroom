import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerTemplateGovernanceWriteRoutes,
  type WorkerTemplateGovernanceWriteAuthorizationError,
  type WorkerTemplateGovernanceWriteRoutesConfig,
  type WorkerTemplateGovernanceWriteRoutesContext
} from "./templateGovernanceWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestTemplateGovernanceInput = {
  governanceStatus: string;
  visibility: string;
};

type TestTemplate = {
  governanceStatus: string;
  id: string;
  organizationUnitParentId?: string;
  tenantId: string;
  title: string;
  visibility: string;
};

type TestPublicTemplate = Omit<TestTemplate, "organizationUnitParentId">;

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T09:10:00.000Z");

function templateGovernanceWriteConfig(
  overrides: Partial<WorkerTemplateGovernanceWriteRoutesConfig> = {}
): WorkerTemplateGovernanceWriteRoutesConfig {
  return {
    sessionTokenAudience: "digentra-classroom-api",
    templateGovernanceWriteModelEnabled: true,
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerTemplateGovernanceWriteRoutesConfig;
  env?: WorkerTemplateGovernanceWriteRoutesContext<
    WorkerTemplateGovernanceWriteRoutesConfig
  >["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerTemplateGovernanceWriteRoutesContext<WorkerTemplateGovernanceWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? templateGovernanceWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const params = input.params ?? {
    id: "template_001"
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/templates/template_001/governance", {
      body: JSON.stringify({
        governanceStatus: "school_safe",
        visibility: "school"
      }),
      headers: {
        "Content-Type": "application/json",
        "X-Digentra-Tenant-Id": "tenant_northview"
      },
      method: "PATCH"
    });

  function getContextValue(key: "config"): WorkerTemplateGovernanceWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerTemplateGovernanceWriteRoutesConfig | string {
    return key === "config" ? config : "req_template_governance_routes";
  }

  const context: WorkerTemplateGovernanceWriteRoutesContext<
    WorkerTemplateGovernanceWriteRoutesConfig
  > = {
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
          c: WorkerTemplateGovernanceWriteRoutesContext<WorkerTemplateGovernanceWriteRoutesConfig>
        ) => Response | Promise<Response>
      ) {
        routes.set(path, handler);
      }
    },
    context,
    routes
  };
}

function governanceInput(): TestTemplateGovernanceInput {
  return {
    governanceStatus: "school_safe",
    visibility: "school"
  };
}

function template(): TestTemplate {
  return {
    governanceStatus: "school_safe",
    id: "template_001",
    organizationUnitParentId: "district_parent_internal",
    tenantId: "tenant_northview",
    title: "Ecosystem Investigation",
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

function registerHarnessRoutes(
  harness: ReturnType<typeof createRouteHarness>,
  overrides: Partial<Parameters<typeof registerWorkerTemplateGovernanceWriteRoutes<
    WorkerTemplateGovernanceWriteRoutesConfig,
    TestDependencies,
    TestTemplateGovernanceInput,
    TestTemplate,
    TestPublicTemplate
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerTemplateGovernanceWriteRoutes<
    WorkerTemplateGovernanceWriteRoutesConfig,
    TestDependencies,
    TestTemplateGovernanceInput,
    TestTemplate,
    TestPublicTemplate
  >>[1] = {
    dependencies,
    inputFromRequest: vi.fn(async () => governanceInput()),
    isAuthorizationError: () => undefined,
    now: () => fixedNow,
    pathParam: vi.fn((value) => value?.trim() ?? ""),
    publicTemplate,
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName,
    updateTemplateGovernance: vi.fn(async () => template())
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerTemplateGovernanceWriteRoutes<
    WorkerTemplateGovernanceWriteRoutesConfig,
    TestDependencies,
    TestTemplateGovernanceInput,
    TestTemplate,
    TestPublicTemplate
  >(harness.app, options);

  return options;
}

describe("Worker template governance write route", () => {
  it("fails closed when template governance writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const updateTemplateGovernance = vi.fn();
    const harness = createRouteHarness({
      config: templateGovernanceWriteConfig({
        templateGovernanceWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateTemplateGovernance
    });

    const response = await harness.routes
      .get("/api/enterprise/templates/:id/governance")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_template_governance_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateTemplateGovernance).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing governance bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateTemplateGovernance = vi.fn();
    const harness = createRouteHarness({
      config: templateGovernanceWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateTemplateGovernance
    });

    const response = await harness.routes
      .get("/api/enterprise/templates/:id/governance")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateTemplateGovernance).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing governance bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateTemplateGovernance = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateTemplateGovernance
    });

    const response = await harness.routes
      .get("/api/enterprise/templates/:id/governance")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateTemplateGovernance).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing governance bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateTemplateGovernance = vi.fn();
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/templates/template_001/governance", {
        body: JSON.stringify({
          governanceStatus: "school_safe",
          visibility: "school"
        }),
        headers: {
          "Content-Type": "application/json"
        },
        method: "PATCH"
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateTemplateGovernance
    });

    const response = await harness.routes
      .get("/api/enterprise/templates/:id/governance")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateTemplateGovernance).not.toHaveBeenCalled();
  });

  it("preserves delegated path authorization errors", async () => {
    const authorizationError: WorkerTemplateGovernanceWriteAuthorizationError = {
      code: "invalid_path_parameter",
      status: 400
    };
    const inputFromRequest = vi.fn();
    const updateTemplateGovernance = vi.fn();
    const harness = createRouteHarness({
      params: {
        id: "bad,secret"
      }
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      isAuthorizationError: (error) => error === authorizationError ? authorizationError : undefined,
      pathParam: vi.fn(() => {
        throw authorizationError;
      }),
      updateTemplateGovernance
    });

    const response = await harness.routes
      .get("/api/enterprise/templates/:id/governance")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_path_parameter",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateTemplateGovernance).not.toHaveBeenCalled();
  });

  it("updates template governance through the delegated write model", async () => {
    const requestBody = governanceInput();
    const inputFromRequest = vi.fn(async () => requestBody);
    const updateTemplateGovernance = vi.fn(async () => template());
    const sanitizePublicTemplate = vi.fn(publicTemplate);
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      inputFromRequest,
      publicTemplate: sanitizePublicTemplate,
      updateTemplateGovernance
    });

    const response = await harness.routes
      .get("/api/enterprise/templates/:id/governance")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: {
        template: {
          governanceStatus: "school_safe",
          id: "template_001",
          tenantId: "tenant_northview",
          title: "Ecosystem Investigation",
          visibility: "school"
        }
      },
      success: true
    });
    expect(JSON.stringify(body)).not.toContain("organizationUnitParentId");
    expect(inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(sanitizePublicTemplate).toHaveBeenCalledWith(template());
    expect(updateTemplateGovernance).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: templateGovernanceWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody,
      requestId: "req_template_governance_routes",
      templateId: "template_001",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const authorizationError: WorkerTemplateGovernanceWriteAuthorizationError = {
      code: "template_governance_scope_denied",
      status: 403
    };
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      isAuthorizationError: (error) => error === authorizationError ? authorizationError : undefined,
      updateTemplateGovernance: vi.fn(async () => {
        throw authorizationError;
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/templates/:id/governance")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "template_governance_scope_denied",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
  });

  it("redacts unexpected template governance failures", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      updateTemplateGovernance: vi.fn(async () => {
        throw new Error("postgres://should-not-leak");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/templates/:id/governance")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "template_governance_unavailable",
      requestId: "req_template_governance_routes",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(consoleError).toHaveBeenCalledWith(
      JSON.stringify({
        error: "template_governance_write_model_failed",
        errorType: "Error",
        requestId: "req_template_governance_routes",
        service: serviceName
      })
    );
    consoleError.mockRestore();
  });
});
