import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerTemplateVersionWriteRoutes,
  type WorkerTemplateVersionWriteAuthorizationError,
  type WorkerTemplateVersionWriteRoutesConfig,
  type WorkerTemplateVersionWriteRoutesContext
} from "./templateVersionWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestTemplateVersionInput = {
  approvalId: string;
  changeSummary: string;
  releaseNotes?: string;
};

type TestTemplate = {
  currentVersionId: string;
  id: string;
  organizationUnitId: string;
  organizationUnitParentId?: string;
  tenantId: string;
  title: string;
  version: number;
  visibility: "district" | "school";
};

type TestPublicTemplate = Omit<TestTemplate, "organizationUnitParentId">;

type TestTemplateVersionResult = {
  adminNotification: {
    id: string;
  };
  approval: {
    id: string;
  };
  lineage: {
    previousVersion: number;
    template: TestTemplate;
    version: number;
  };
  reviewTask: {
    id: string;
  };
  template: TestTemplate;
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerTemplateVersionWriteAuthorizationError["status"];

  constructor(status: WorkerTemplateVersionWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const routePath = "/api/enterprise/templates/:id/versions";
const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-06T16:15:00.000Z");

function templateVersionWriteConfig(
  overrides: Partial<WorkerTemplateVersionWriteRoutesConfig> = {}
): WorkerTemplateVersionWriteRoutesConfig {
  return {
    sessionTokenAudience: "digentra-classroom-api",
    templateVersionWriteModelEnabled: true,
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function templateVersionInput(): TestTemplateVersionInput {
  return {
    approvalId: "approval_template_version_001",
    changeSummary: "Aligns rubric language with district science standards.",
    releaseNotes: "Adds accessibility notes for grade-level scaffolding."
  };
}

function template(): TestTemplate {
  return {
    currentVersionId: "template_001_v2",
    id: "template_001",
    organizationUnitId: "org_school_northview_elementary",
    organizationUnitParentId: "district_parent_internal",
    tenantId: "tenant_northview",
    title: "Ecosystem Investigation Template",
    version: 2,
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

function templateVersionResult(): TestTemplateVersionResult {
  const versionedTemplate = template();

  return {
    adminNotification: {
      id: "notification_template_version_001"
    },
    approval: {
      id: "approval_template_version_001"
    },
    lineage: {
      previousVersion: 1,
      template: versionedTemplate,
      version: 2
    },
    reviewTask: {
      id: "review_task_template_version_001"
    },
    template: versionedTemplate
  };
}

function templateVersionRequest(headers: Record<string, string> = {}) {
  return new Request("https://api.digentra.example/api/enterprise/templates/template_001/versions", {
    body: JSON.stringify(templateVersionInput()),
    headers: {
      "Content-Type": "application/json",
      "X-Digentra-Tenant-Id": "tenant_northview",
      ...headers
    },
    method: "POST"
  });
}

function createRouteHarness(input: {
  config?: WorkerTemplateVersionWriteRoutesConfig;
  env?: WorkerTemplateVersionWriteRoutesContext<
    WorkerTemplateVersionWriteRoutesConfig
  >["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerTemplateVersionWriteRoutesContext<WorkerTemplateVersionWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? templateVersionWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const params = input.params ?? {
    id: "template_001"
  };
  const request = input.request ?? templateVersionRequest();

  function getContextValue(key: "config"): WorkerTemplateVersionWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerTemplateVersionWriteRoutesConfig | string {
    return key === "config" ? config : "req_template_version_routes";
  }

  const context: WorkerTemplateVersionWriteRoutesContext<
    WorkerTemplateVersionWriteRoutesConfig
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
          c: WorkerTemplateVersionWriteRoutesContext<WorkerTemplateVersionWriteRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerTemplateVersionWriteRoutes<
    WorkerTemplateVersionWriteRoutesConfig,
    TestDependencies,
    TestTemplateVersionInput,
    TestTemplateVersionResult,
    TestTemplate,
    TestPublicTemplate
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerTemplateVersionWriteRoutes<
    WorkerTemplateVersionWriteRoutesConfig,
    TestDependencies,
    TestTemplateVersionInput,
    TestTemplateVersionResult,
    TestTemplate,
    TestPublicTemplate
  >>[1] = {
    createTemplateVersion: vi.fn(async () => templateVersionResult()),
    dependencies,
    inputFromRequest: vi.fn(async () => templateVersionInput()),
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
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerTemplateVersionWriteRoutes<
    WorkerTemplateVersionWriteRoutesConfig,
    TestDependencies,
    TestTemplateVersionInput,
    TestTemplateVersionResult,
    TestTemplate,
    TestPublicTemplate
  >(harness.app, options);

  return options;
}

describe("Worker template version write route", () => {
  it("fails closed when template version writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const createTemplateVersion = vi.fn();
    const harness = createRouteHarness({
      config: templateVersionWriteConfig({
        templateVersionWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createTemplateVersion,
      inputFromRequest
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_template_version_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createTemplateVersion).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing version bodies", async () => {
    const inputFromRequest = vi.fn();
    const createTemplateVersion = vi.fn();
    const harness = createRouteHarness({
      config: templateVersionWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createTemplateVersion,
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
    expect(createTemplateVersion).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing version bodies", async () => {
    const inputFromRequest = vi.fn();
    const createTemplateVersion = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      createTemplateVersion,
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
    expect(createTemplateVersion).not.toHaveBeenCalled();
  });

  it("requires a tenant header before parsing version bodies", async () => {
    const inputFromRequest = vi.fn();
    const createTemplateVersion = vi.fn();
    const harness = createRouteHarness({
      request: templateVersionRequest({
        "X-Digentra-Tenant-Id": ""
      })
    });
    registerHarnessRoutes(harness, {
      createTemplateVersion,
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
    expect(createTemplateVersion).not.toHaveBeenCalled();
  });

  it("delegates parsed version requests to the PostgreSQL write model", async () => {
    const parsedBody = templateVersionInput();
    const result = templateVersionResult();
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      createTemplateVersion: vi.fn(async () => result),
      inputFromRequest: vi.fn(async () => parsedBody)
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();
    const expectedTemplate = publicTemplate(template());

    expect(response?.status).toBe(201);
    expect(body).toEqual({
      result: {
        adminNotification: result.adminNotification,
        approval: result.approval,
        lineage: {
          ...result.lineage,
          template: expectedTemplate
        },
        reviewTask: result.reviewTask,
        template: expectedTemplate
      },
      success: true
    });
    expect(JSON.stringify(body)).not.toContain("organizationUnitParentId");
    expect(options.inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(options.pathParam).toHaveBeenCalledWith("template_001");
    expect(options.publicTemplate).toHaveBeenCalledWith(result.template);
    expect(options.createTemplateVersion).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: templateVersionWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: parsedBody,
      requestId: "req_template_version_routes",
      templateId: "template_001",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      createTemplateVersion: vi.fn(async () => {
        throw new TestRouteError(409, "template_version_policy_gate_blocked");
      })
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(409);
    expect(body).toEqual({
      error: "template_version_policy_gate_blocked",
      success: false
    });
  });

  it("redacts unexpected write-model errors", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      createTemplateVersion: vi.fn(async () => {
        throw new Error("postgres://should-not-leak");
      })
    });

    try {
      const response = await harness.routes.get(routePath)?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "template_version_unavailable",
        requestId: "req_template_version_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(consoleError).toHaveBeenCalledWith(
        JSON.stringify({
          error: "template_version_write_model_failed",
          errorType: "Error",
          requestId: "req_template_version_routes",
          service: serviceName
        })
      );
    } finally {
      consoleError.mockRestore();
    }
  });
});
