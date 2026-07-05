import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerTemplateRollbackWriteRoutes,
  type WorkerTemplateRollbackWriteAuthorizationError,
  type WorkerTemplateRollbackWriteRoutesConfig,
  type WorkerTemplateRollbackWriteRoutesContext
} from "./templateRollbackWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestTemplateRollbackInput = {
  rollbackReason: string;
  rollbackTicket?: string;
};

type TestTemplate = {
  currentVersionId: string;
  id: string;
  organizationUnitId: string;
  organizationUnitParentId?: string;
  rollbackOfVersionId?: string;
  tenantId: string;
  title: string;
  version: number;
  visibility: "district" | "school";
};

type TestPublicTemplate = Omit<TestTemplate, "organizationUnitParentId">;

type TestTemplateRollbackResult = {
  lineage: {
    previousVersion: number;
    rollback: {
      rollbackAt: string;
      rollbackReason: string;
      rollbackTicket?: string;
    };
    template: TestTemplate;
    version: number;
  };
  template: TestTemplate;
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerTemplateRollbackWriteAuthorizationError["status"];

  constructor(status: WorkerTemplateRollbackWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const routePath = "/api/enterprise/templates/:id/rollback";
const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-06T17:45:00.000Z");

function templateRollbackWriteConfig(
  overrides: Partial<WorkerTemplateRollbackWriteRoutesConfig> = {}
): WorkerTemplateRollbackWriteRoutesConfig {
  return {
    sessionTokenAudience: "digentra-classroom-api",
    templateRollbackWriteModelEnabled: true,
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function templateRollbackInput(): TestTemplateRollbackInput {
  return {
    rollbackReason: "Published version included an outdated district rubric.",
    rollbackTicket: "CHANGE-rollback-template-001"
  };
}

function template(): TestTemplate {
  return {
    currentVersionId: "template_001_v1",
    id: "template_001",
    organizationUnitId: "org_school_northview_elementary",
    organizationUnitParentId: "district_parent_internal",
    rollbackOfVersionId: "template_001_v2",
    tenantId: "tenant_northview",
    title: "Ecosystem Investigation Template",
    version: 1,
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

function templateRollbackResult(): TestTemplateRollbackResult {
  const rolledBackTemplate = template();

  return {
    lineage: {
      previousVersion: 2,
      rollback: {
        rollbackAt: fixedNow.toISOString(),
        rollbackReason: "Published version included an outdated district rubric.",
        rollbackTicket: "CHANGE-rollback-template-001"
      },
      template: rolledBackTemplate,
      version: 1
    },
    template: rolledBackTemplate
  };
}

function templateRollbackRequest(headers: Record<string, string> = {}) {
  return new Request("https://api.digentra.example/api/enterprise/templates/template_001/rollback", {
    body: JSON.stringify(templateRollbackInput()),
    headers: {
      "Content-Type": "application/json",
      "X-Digentra-Tenant-Id": "tenant_northview",
      ...headers
    },
    method: "POST"
  });
}

function createRouteHarness(input: {
  config?: WorkerTemplateRollbackWriteRoutesConfig;
  env?: WorkerTemplateRollbackWriteRoutesContext<
    WorkerTemplateRollbackWriteRoutesConfig
  >["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerTemplateRollbackWriteRoutesContext<WorkerTemplateRollbackWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? templateRollbackWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const params = input.params ?? {
    id: "template_001"
  };
  const request = input.request ?? templateRollbackRequest();

  function getContextValue(key: "config"): WorkerTemplateRollbackWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerTemplateRollbackWriteRoutesConfig | string {
    return key === "config" ? config : "req_template_rollback_routes";
  }

  const context: WorkerTemplateRollbackWriteRoutesContext<
    WorkerTemplateRollbackWriteRoutesConfig
  > = {
    env,
    req: {
      param(name) {
        return params[name];
      },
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
          c: WorkerTemplateRollbackWriteRoutesContext<WorkerTemplateRollbackWriteRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerTemplateRollbackWriteRoutes<
    WorkerTemplateRollbackWriteRoutesConfig,
    TestDependencies,
    TestTemplateRollbackInput,
    TestTemplateRollbackResult,
    TestTemplate,
    TestPublicTemplate
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerTemplateRollbackWriteRoutes<
    WorkerTemplateRollbackWriteRoutesConfig,
    TestDependencies,
    TestTemplateRollbackInput,
    TestTemplateRollbackResult,
    TestTemplate,
    TestPublicTemplate
  >>[1] = {
    dependencies,
    inputFromRequest: vi.fn(async () => templateRollbackInput()),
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
    rollbackTemplate: vi.fn(async () => templateRollbackResult()),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerTemplateRollbackWriteRoutes<
    WorkerTemplateRollbackWriteRoutesConfig,
    TestDependencies,
    TestTemplateRollbackInput,
    TestTemplateRollbackResult,
    TestTemplate,
    TestPublicTemplate
  >(harness.app, options);

  return options;
}

describe("Worker template rollback write route", () => {
  it("fails closed when template rollback writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const rollbackTemplate = vi.fn();
    const harness = createRouteHarness({
      config: templateRollbackWriteConfig({
        templateRollbackWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      rollbackTemplate
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_template_rollback_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(rollbackTemplate).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing rollback bodies", async () => {
    const inputFromRequest = vi.fn();
    const rollbackTemplate = vi.fn();
    const harness = createRouteHarness({
      config: templateRollbackWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      rollbackTemplate
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(rollbackTemplate).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing rollback bodies", async () => {
    const inputFromRequest = vi.fn();
    const rollbackTemplate = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      rollbackTemplate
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
    expect(rollbackTemplate).not.toHaveBeenCalled();
  });

  it("requires a tenant header before parsing rollback bodies", async () => {
    const inputFromRequest = vi.fn();
    const rollbackTemplate = vi.fn();
    const harness = createRouteHarness({
      request: templateRollbackRequest({
        "X-Digentra-Tenant-Id": ""
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      rollbackTemplate
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(rollbackTemplate).not.toHaveBeenCalled();
  });

  it("delegates parsed rollback requests to the PostgreSQL write model", async () => {
    const parsedBody = templateRollbackInput();
    const result = templateRollbackResult();
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      inputFromRequest: vi.fn(async () => parsedBody),
      rollbackTemplate: vi.fn(async () => result)
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();
    const expectedTemplate = publicTemplate(template());

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: {
        lineage: {
          ...result.lineage,
          template: expectedTemplate
        },
        template: expectedTemplate
      },
      success: true
    });
    expect(JSON.stringify(body)).not.toContain("organizationUnitParentId");
    expect(options.inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(options.pathParam).toHaveBeenCalledWith("template_001");
    expect(options.publicTemplate).toHaveBeenCalledWith(result.template);
    expect(options.rollbackTemplate).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: templateRollbackWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: parsedBody,
      requestId: "req_template_rollback_routes",
      templateId: "template_001",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      rollbackTemplate: vi.fn(async () => {
        throw new TestRouteError(409, "template_rollback_policy_gate_blocked");
      })
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(409);
    expect(body).toEqual({
      error: "template_rollback_policy_gate_blocked",
      success: false
    });
  });

  it("redacts unexpected write-model errors", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      rollbackTemplate: vi.fn(async () => {
        throw new Error("postgres://should-not-leak");
      })
    });

    try {
      const response = await harness.routes.get(routePath)?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "template_rollback_unavailable",
        requestId: "req_template_rollback_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(consoleError).toHaveBeenCalledWith(
        JSON.stringify({
          error: "template_rollback_write_model_failed",
          errorType: "Error",
          requestId: "req_template_rollback_routes",
          service: serviceName
        })
      );
    } finally {
      consoleError.mockRestore();
    }
  });
});
