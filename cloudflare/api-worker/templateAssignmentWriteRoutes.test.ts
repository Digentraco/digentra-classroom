import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerTemplateAssignmentWriteRoutes,
  type WorkerTemplateAssignmentWriteAuthorizationError,
  type WorkerTemplateAssignmentWriteRoutesConfig,
  type WorkerTemplateAssignmentWriteRoutesContext
} from "./templateAssignmentWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestTemplateAssignmentInput = {
  attachRubric: boolean;
  classroomId: string;
  dueAt: string;
  publishImmediately?: boolean;
  syncToLms?: boolean;
  title?: string;
};

type TestTemplate = {
  currentVersionId: string;
  id: string;
  lastAssignedAt?: string;
  organizationUnitId: string;
  organizationUnitParentId?: string;
  tenantId: string;
  title: string;
  usageCount: number;
  version: number;
  visibility: "district" | "school";
};

type TestPublicTemplate = Omit<TestTemplate, "organizationUnitParentId">;

type TestTemplateAssignmentResult = {
  assignment: {
    id: string;
    sourceTemplateId: string;
    status: "assigned" | "draft";
    tenantId: string;
    title: string;
  };
  blockers: string[];
  status: "created" | "blocked";
  template: TestTemplate;
  warnings: string[];
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerTemplateAssignmentWriteAuthorizationError["status"];

  constructor(status: WorkerTemplateAssignmentWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const routePath = "/api/enterprise/templates/:id/assign";
const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-06T18:20:00.000Z");

function templateAssignmentWriteConfig(
  overrides: Partial<WorkerTemplateAssignmentWriteRoutesConfig> = {}
): WorkerTemplateAssignmentWriteRoutesConfig {
  return {
    sessionTokenAudience: "digentra-classroom-api",
    templateAssignmentWriteModelEnabled: true,
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function templateAssignmentInput(): TestTemplateAssignmentInput {
  return {
    attachRubric: true,
    classroomId: "classroom_5a",
    dueAt: "2026-07-20T09:00:00.000Z",
    publishImmediately: true,
    syncToLms: true,
    title: "Ecosystem Field Assignment"
  };
}

function template(): TestTemplate {
  return {
    currentVersionId: "template_001_v2",
    id: "template_001",
    lastAssignedAt: fixedNow.toISOString(),
    organizationUnitId: "org_school_northview_elementary",
    organizationUnitParentId: "district_parent_internal",
    tenantId: "tenant_northview",
    title: "Ecosystem Investigation Template",
    usageCount: 3,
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

function templateAssignmentResult(): TestTemplateAssignmentResult {
  return {
    assignment: {
      id: "assign_template_001",
      sourceTemplateId: "template_001",
      status: "assigned",
      tenantId: "tenant_northview",
      title: "Ecosystem Field Assignment"
    },
    blockers: [],
    status: "created",
    template: template(),
    warnings: ["lms_sync_queued"]
  };
}

function templateAssignmentRequest(headers: Record<string, string> = {}) {
  return new Request("https://api.digentra.example/api/enterprise/templates/template_001/assign", {
    body: JSON.stringify(templateAssignmentInput()),
    headers: {
      "Content-Type": "application/json",
      "X-Digentra-Tenant-Id": "tenant_northview",
      ...headers
    },
    method: "POST"
  });
}

function createRouteHarness(input: {
  config?: WorkerTemplateAssignmentWriteRoutesConfig;
  env?: WorkerTemplateAssignmentWriteRoutesContext<
    WorkerTemplateAssignmentWriteRoutesConfig
  >["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerTemplateAssignmentWriteRoutesContext<WorkerTemplateAssignmentWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? templateAssignmentWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const params = input.params ?? {
    id: "template_001"
  };
  const request = input.request ?? templateAssignmentRequest();

  function getContextValue(key: "config"): WorkerTemplateAssignmentWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerTemplateAssignmentWriteRoutesConfig | string {
    return key === "config" ? config : "req_template_assignment_routes";
  }

  const context: WorkerTemplateAssignmentWriteRoutesContext<
    WorkerTemplateAssignmentWriteRoutesConfig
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
          c: WorkerTemplateAssignmentWriteRoutesContext<WorkerTemplateAssignmentWriteRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerTemplateAssignmentWriteRoutes<
    WorkerTemplateAssignmentWriteRoutesConfig,
    TestDependencies,
    TestTemplateAssignmentInput,
    TestTemplateAssignmentResult,
    TestTemplate,
    TestPublicTemplate
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerTemplateAssignmentWriteRoutes<
    WorkerTemplateAssignmentWriteRoutesConfig,
    TestDependencies,
    TestTemplateAssignmentInput,
    TestTemplateAssignmentResult,
    TestTemplate,
    TestPublicTemplate
  >>[1] = {
    assignTemplate: vi.fn(async () => templateAssignmentResult()),
    dependencies,
    inputFromRequest: vi.fn(async () => templateAssignmentInput()),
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

  registerWorkerTemplateAssignmentWriteRoutes<
    WorkerTemplateAssignmentWriteRoutesConfig,
    TestDependencies,
    TestTemplateAssignmentInput,
    TestTemplateAssignmentResult,
    TestTemplate,
    TestPublicTemplate
  >(harness.app, options);

  return options;
}

describe("Worker template assignment write route", () => {
  it("fails closed when template assignment writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const assignTemplate = vi.fn();
    const harness = createRouteHarness({
      config: templateAssignmentWriteConfig({
        templateAssignmentWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      assignTemplate,
      inputFromRequest
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_template_assignment_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(assignTemplate).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing assignment bodies", async () => {
    const inputFromRequest = vi.fn();
    const assignTemplate = vi.fn();
    const harness = createRouteHarness({
      config: templateAssignmentWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      assignTemplate,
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
    expect(assignTemplate).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing assignment bodies", async () => {
    const inputFromRequest = vi.fn();
    const assignTemplate = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      assignTemplate,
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
    expect(assignTemplate).not.toHaveBeenCalled();
  });

  it("requires a tenant header before parsing assignment bodies", async () => {
    const inputFromRequest = vi.fn();
    const assignTemplate = vi.fn();
    const harness = createRouteHarness({
      request: templateAssignmentRequest({
        "X-Digentra-Tenant-Id": ""
      })
    });
    registerHarnessRoutes(harness, {
      assignTemplate,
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
    expect(assignTemplate).not.toHaveBeenCalled();
  });

  it("delegates parsed assignment requests to the PostgreSQL write model", async () => {
    const parsedBody = templateAssignmentInput();
    const result = templateAssignmentResult();
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      assignTemplate: vi.fn(async () => result),
      inputFromRequest: vi.fn(async () => parsedBody)
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();
    const expectedTemplate = publicTemplate(template());

    expect(response?.status).toBe(201);
    expect(body).toEqual({
      result: {
        assignment: result.assignment,
        blockers: result.blockers,
        status: result.status,
        template: expectedTemplate,
        warnings: result.warnings
      },
      success: true
    });
    expect(JSON.stringify(body)).not.toContain("organizationUnitParentId");
    expect(options.inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(options.pathParam).toHaveBeenCalledWith("template_001");
    expect(options.publicTemplate).toHaveBeenCalledWith(result.template);
    expect(options.assignTemplate).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: templateAssignmentWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: parsedBody,
      requestId: "req_template_assignment_routes",
      templateId: "template_001",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      assignTemplate: vi.fn(async () => {
        throw new TestRouteError(409, "template_assignment_policy_gate_blocked");
      })
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(409);
    expect(body).toEqual({
      error: "template_assignment_policy_gate_blocked",
      success: false
    });
  });

  it("redacts unexpected write-model errors", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      assignTemplate: vi.fn(async () => {
        throw new Error("postgres://should-not-leak");
      })
    });

    try {
      const response = await harness.routes.get(routePath)?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "template_assignment_unavailable",
        requestId: "req_template_assignment_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(consoleError).toHaveBeenCalledWith(
        JSON.stringify({
          error: "template_assignment_write_model_failed",
          errorType: "Error",
          requestId: "req_template_assignment_routes",
          service: serviceName
        })
      );
    } finally {
      consoleError.mockRestore();
    }
  });
});
