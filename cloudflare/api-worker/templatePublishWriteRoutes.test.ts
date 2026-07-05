import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerTemplatePublishWriteRoutes,
  type WorkerTemplatePublishWriteAuthorizationError,
  type WorkerTemplatePublishWriteRoutesConfig,
  type WorkerTemplatePublishWriteRoutesContext
} from "./templatePublishWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestTemplatePublishInput = {
  approvalId: string;
  gradeBand: string;
  organizationUnitId: string;
  title: string;
  visibility: "district" | "school";
};

type TestTemplate = {
  approved: boolean;
  id: string;
  organizationUnitParentId?: string;
  sourceApprovalId: string;
  tenantId: string;
  title: string;
  visibility: "district" | "school";
};

type TestPublicTemplate = Omit<TestTemplate, "organizationUnitParentId">;

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerTemplatePublishWriteAuthorizationError["status"];

  constructor(status: WorkerTemplatePublishWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-06T13:30:00.000Z");

function templatePublishWriteConfig(
  overrides: Partial<WorkerTemplatePublishWriteRoutesConfig> = {}
): WorkerTemplatePublishWriteRoutesConfig {
  return {
    sessionTokenAudience: "digentra-classroom-api",
    templatePublishWriteModelEnabled: true,
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function templatePublishInput(): TestTemplatePublishInput {
  return {
    approvalId: "approval_template_publish_001",
    gradeBand: "Grade 5",
    organizationUnitId: "org_school_northview_elementary",
    title: "Ecosystem Investigation Template",
    visibility: "school"
  };
}

function template(): TestTemplate {
  return {
    approved: true,
    id: "template_001",
    organizationUnitParentId: "district_parent_internal",
    sourceApprovalId: "approval_template_publish_001",
    tenantId: "tenant_northview",
    title: "Ecosystem Investigation Template",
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

function templatePublishRequest(headers: Record<string, string> = {}) {
  return new Request("https://api.digentra.example/api/enterprise/templates", {
    body: JSON.stringify({
      approvalId: "approval_template_publish_001",
      gradeBand: "Grade 5",
      organizationUnitId: "org_school_northview_elementary",
      title: "Ecosystem Investigation Template",
      visibility: "school"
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
  config?: WorkerTemplatePublishWriteRoutesConfig;
  env?: WorkerTemplatePublishWriteRoutesContext<
    WorkerTemplatePublishWriteRoutesConfig
  >["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerTemplatePublishWriteRoutesContext<WorkerTemplatePublishWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? templatePublishWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request = input.request ?? templatePublishRequest();

  function getContextValue(key: "config"): WorkerTemplatePublishWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerTemplatePublishWriteRoutesConfig | string {
    return key === "config" ? config : "req_template_publish_routes";
  }

  const context: WorkerTemplatePublishWriteRoutesContext<
    WorkerTemplatePublishWriteRoutesConfig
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
          c: WorkerTemplatePublishWriteRoutesContext<WorkerTemplatePublishWriteRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerTemplatePublishWriteRoutes<
    WorkerTemplatePublishWriteRoutesConfig,
    TestDependencies,
    TestTemplatePublishInput,
    TestTemplate,
    TestPublicTemplate
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerTemplatePublishWriteRoutes<
    WorkerTemplatePublishWriteRoutesConfig,
    TestDependencies,
    TestTemplatePublishInput,
    TestTemplate,
    TestPublicTemplate
  >>[1] = {
    dependencies,
    inputFromRequest: vi.fn(async () => templatePublishInput()),
    isAuthorizationError: (error) =>
      error instanceof TestRouteError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined,
    now: () => fixedNow,
    publicTemplate: vi.fn(publicTemplate),
    publishTemplate: vi.fn(async () => template()),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerTemplatePublishWriteRoutes<
    WorkerTemplatePublishWriteRoutesConfig,
    TestDependencies,
    TestTemplatePublishInput,
    TestTemplate,
    TestPublicTemplate
  >(harness.app, options);

  return options;
}

describe("Worker template publish write route", () => {
  it("fails closed when template publish writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const publishTemplate = vi.fn();
    const harness = createRouteHarness({
      config: templatePublishWriteConfig({
        templatePublishWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      publishTemplate
    });

    const response = await harness.routes
      .get("/api/enterprise/templates")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_template_publish_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(publishTemplate).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing publish bodies", async () => {
    const inputFromRequest = vi.fn();
    const publishTemplate = vi.fn();
    const harness = createRouteHarness({
      config: templatePublishWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      publishTemplate
    });

    const response = await harness.routes
      .get("/api/enterprise/templates")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(publishTemplate).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing publish bodies", async () => {
    const inputFromRequest = vi.fn();
    const publishTemplate = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      publishTemplate
    });

    const response = await harness.routes
      .get("/api/enterprise/templates")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(publishTemplate).not.toHaveBeenCalled();
  });

  it("requires a tenant header before parsing publish bodies", async () => {
    const inputFromRequest = vi.fn();
    const publishTemplate = vi.fn();
    const harness = createRouteHarness({
      request: templatePublishRequest({
        "X-Digentra-Tenant-Id": ""
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      publishTemplate
    });

    const response = await harness.routes
      .get("/api/enterprise/templates")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(publishTemplate).not.toHaveBeenCalled();
  });

  it("delegates parsed publish requests to the PostgreSQL write model", async () => {
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness);

    const response = await harness.routes
      .get("/api/enterprise/templates")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(201);
    expect(body).toEqual({
      result: {
        template: {
          approved: true,
          id: "template_001",
          sourceApprovalId: "approval_template_publish_001",
          tenantId: "tenant_northview",
          title: "Ecosystem Investigation Template",
          visibility: "school"
        }
      },
      success: true
    });
    expect(JSON.stringify(body)).not.toContain("organizationUnitParentId");
    expect(options.inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(options.publicTemplate).toHaveBeenCalledWith(template());
    expect(options.publishTemplate).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: harness.context.get("config"),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: templatePublishInput(),
      requestId: "req_template_publish_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves authorization error responses from the write model", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      publishTemplate: vi.fn(async () => {
        throw new TestRouteError(409, "template_publish_policy_gate_blocked");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/templates")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(409);
    expect(body).toEqual({
      error: "template_publish_policy_gate_blocked",
      success: false
    });
  });

  it("redacts unexpected write-model errors", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      publishTemplate: vi.fn(async () => {
        throw new Error("postgres://should-not-leak");
      })
    });

    try {
      const response = await harness.routes
        .get("/api/enterprise/templates")
        ?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "template_publish_unavailable",
        requestId: "req_template_publish_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(consoleError).toHaveBeenCalledWith(
        JSON.stringify({
          error: "template_publish_write_model_failed",
          errorType: "Error",
          requestId: "req_template_publish_routes",
          service: serviceName
        })
      );
    } finally {
      consoleError.mockRestore();
    }
  });
});
