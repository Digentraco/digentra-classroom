import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerInstructionalReadRoutes,
  type WorkerInstructionalReadAuthorizationError,
  type WorkerInstructionalReadRoutesConfig,
  type WorkerInstructionalReadRoutesContext
} from "./instructionalReadRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-04T16:30:00.000Z");

function instructionalReadConfig(
  overrides: Partial<WorkerInstructionalReadRoutesConfig> = {}
): WorkerInstructionalReadRoutesConfig {
  return {
    curriculumCoverageReadModelEnabled: true,
    generatedResourcesReadModelEnabled: true,
    progressAnalyticsReadModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    studentAssignmentsReadModelEnabled: true,
    templateLineageReadModelEnabled: true,
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerInstructionalReadRoutesConfig;
  env?: WorkerInstructionalReadRoutesContext<WorkerInstructionalReadRoutesConfig>["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerInstructionalReadRoutesContext<WorkerInstructionalReadRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? instructionalReadConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const params = input.params ?? {};
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/progress-analytics", {
      headers: {
        "X-Digentra-Tenant-Id": "tenant_northview"
      }
    });

  function getContextValue(key: "config"): WorkerInstructionalReadRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerInstructionalReadRoutesConfig | string {
    return key === "config" ? config : "req_instructional_read_routes";
  }

  const context: WorkerInstructionalReadRoutesContext<WorkerInstructionalReadRoutesConfig> = {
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
      get(
        path: string,
        handler: (
          c: WorkerInstructionalReadRoutesContext<WorkerInstructionalReadRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerInstructionalReadRoutes<
    WorkerInstructionalReadRoutesConfig,
    TestDependencies
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerInstructionalReadRoutes<
    WorkerInstructionalReadRoutesConfig,
    TestDependencies
  >>[1] = {
    dependencies,
    historyLimitFromRequest: vi.fn(() => 50),
    isAuthorizationError: () => undefined,
    now: () => fixedNow,
    pathParam: vi.fn((value) => value ?? ""),
    readCurriculumCoverage: vi.fn(async () => ({ coverage: true })),
    readGeneratedResources: vi.fn(async () => [{ id: "resource_001" }]),
    readProgressAnalytics: vi.fn(async () => ({ progress: true })),
    readStudentAssignments: vi.fn(async () => [{ id: "assignment_001" }]),
    readTemplateLineage: vi.fn(async () => ({ template: "template_001" })),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerInstructionalReadRoutes<
    WorkerInstructionalReadRoutesConfig,
    TestDependencies
  >(harness.app, options);

  return options;
}

describe("Worker instructional read routes", () => {
  it("fails closed when progress analytics reads are disabled", async () => {
    const readProgressAnalytics = vi.fn();
    const harness = createRouteHarness({
      config: instructionalReadConfig({
        progressAnalyticsReadModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, { readProgressAnalytics });

    const response = await harness.routes
      .get("/api/enterprise/progress-analytics")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_progress_analytics_read_model_route_disabled",
      success: false
    });
    expect(readProgressAnalytics).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before curriculum coverage reads", async () => {
    const readCurriculumCoverage = vi.fn();
    const harness = createRouteHarness({
      env: {},
      request: new Request("https://api.digentra.example/api/enterprise/curriculum/coverage", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      })
    });
    registerHarnessRoutes(harness, { readCurriculumCoverage });

    const response = await harness.routes
      .get("/api/enterprise/curriculum/coverage")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(readCurriculumCoverage).not.toHaveBeenCalled();
  });

  it("requires explicit tenant headers before generated resource reads", async () => {
    const readGeneratedResources = vi.fn();
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/resources/generated")
    });
    registerHarnessRoutes(harness, { readGeneratedResources });

    const response = await harness.routes
      .get("/api/enterprise/resources/generated")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(readGeneratedResources).not.toHaveBeenCalled();
  });

  it("passes generated resource history limits into the delegated reader", async () => {
    const historyLimitFromRequest = vi.fn(() => 12);
    const readGeneratedResources = vi.fn(async () => [{ id: "resource_012" }]);
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/resources/generated?limit=12", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      })
    });
    const options = registerHarnessRoutes(harness, {
      historyLimitFromRequest,
      readGeneratedResources
    });

    const response = await harness.routes
      .get("/api/enterprise/resources/generated")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      resources: [{ id: "resource_012" }],
      success: true
    });
    expect(historyLimitFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(readGeneratedResources).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: instructionalReadConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      limit: 12,
      now: fixedNow,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("passes template ids through the path-param sanitizer before lineage reads", async () => {
    const pathParam = vi.fn(() => "template_001");
    const readTemplateLineage = vi.fn(async () => ({ versions: [] }));
    const harness = createRouteHarness({
      params: {
        id: "template_001"
      },
      request: new Request("https://api.digentra.example/api/enterprise/templates/template_001/lineage", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      })
    });
    const options = registerHarnessRoutes(harness, {
      pathParam,
      readTemplateLineage
    });

    const response = await harness.routes
      .get("/api/enterprise/templates/:id/lineage")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      lineage: {
        versions: []
      },
      success: true
    });
    expect(pathParam).toHaveBeenCalledWith("template_001");
    expect(readTemplateLineage).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: instructionalReadConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      generatedAt: fixedNow.toISOString(),
      now: fixedNow,
      request: harness.context.req.raw,
      templateId: "template_001",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("passes student ids and request ids into assignment reads", async () => {
    const pathParam = vi.fn(() => "student_001");
    const readStudentAssignments = vi.fn(async () => [{ id: "assignment_001" }]);
    const harness = createRouteHarness({
      params: {
        studentId: "student_001"
      },
      request: new Request("https://api.digentra.example/api/enterprise/students/student_001/assignments", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      })
    });
    const options = registerHarnessRoutes(harness, {
      pathParam,
      readStudentAssignments
    });

    const response = await harness.routes
      .get("/api/enterprise/students/:studentId/assignments")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      assignments: [{ id: "assignment_001" }],
      success: true
    });
    expect(pathParam).toHaveBeenCalledWith("student_001");
    expect(readStudentAssignments).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: instructionalReadConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestId: "req_instructional_read_routes",
      studentId: "student_001",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const authorizationError: WorkerInstructionalReadAuthorizationError = {
      code: "enterprise_permission_denied",
      status: 403
    };
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      isAuthorizationError: () => authorizationError,
      readProgressAnalytics: vi.fn(async () => {
        throw new Error("simulated progress failure");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/progress-analytics")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "enterprise_permission_denied",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("simulated progress failure");
  });
});
