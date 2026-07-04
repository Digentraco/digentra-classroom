import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerCurriculumStandardWriteRoutes,
  type WorkerCurriculumStandardWriteAuthorizationError,
  type WorkerCurriculumStandardWriteRoutesConfig,
  type WorkerCurriculumStandardWriteRoutesContext
} from "./curriculumStandardWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestCurriculumStandardInput = {
  code: string;
  description: string;
  gradeBand: string;
  strand?: string;
  subject: string;
};

type TestCurriculumStandard = TestCurriculumStandardInput & {
  id: string;
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-04T22:30:00.000Z");

function curriculumStandardWriteConfig(
  overrides: Partial<WorkerCurriculumStandardWriteRoutesConfig> = {}
): WorkerCurriculumStandardWriteRoutesConfig {
  return {
    curriculumStandardWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerCurriculumStandardWriteRoutesConfig;
  env?: WorkerCurriculumStandardWriteRoutesContext<WorkerCurriculumStandardWriteRoutesConfig>["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerCurriculumStandardWriteRoutesContext<WorkerCurriculumStandardWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? curriculumStandardWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const params = input.params ?? {
    id: "standard_001"
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/curriculum/standards/standard_001", {
      headers: {
        "X-Digentra-Tenant-Id": "tenant_northview"
      }
    });

  function getContextValue(key: "config"): WorkerCurriculumStandardWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerCurriculumStandardWriteRoutesConfig | string {
    return key === "config" ? config : "req_curriculum_standard_routes";
  }

  const context: WorkerCurriculumStandardWriteRoutesContext<WorkerCurriculumStandardWriteRoutesConfig> = {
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
          c: WorkerCurriculumStandardWriteRoutesContext<WorkerCurriculumStandardWriteRoutesConfig>
        ) => Response | Promise<Response>
      ) {
        routes.set(path, handler);
      },
      patch(
        path: string,
        handler: (
          c: WorkerCurriculumStandardWriteRoutesContext<WorkerCurriculumStandardWriteRoutesConfig>
        ) => Response | Promise<Response>
      ) {
        routes.set(path, handler);
      }
    },
    context,
    routes
  };
}

function standardInput(): TestCurriculumStandardInput {
  return {
    code: "ELA-5-RI-1",
    description: "Use evidence from informational texts to explain key ideas.",
    gradeBand: "5",
    strand: "reading",
    subject: "ela"
  };
}

function registerHarnessRoutes(
  harness: ReturnType<typeof createRouteHarness>,
  overrides: Partial<Parameters<typeof registerWorkerCurriculumStandardWriteRoutes<
    WorkerCurriculumStandardWriteRoutesConfig,
    TestDependencies,
    TestCurriculumStandardInput
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerCurriculumStandardWriteRoutes<
    WorkerCurriculumStandardWriteRoutesConfig,
    TestDependencies,
    TestCurriculumStandardInput
  >>[1] = {
    createCurriculumStandard: vi.fn(async () => ({ id: "standard_created" })),
    dependencies,
    inputFromRequest: vi.fn(async () => standardInput()),
    isAuthorizationError: () => undefined,
    now: () => fixedNow,
    pathParam: vi.fn((value) => value ?? ""),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName,
    updateCurriculumStandard: vi.fn(async () => ({ id: "standard_001" }))
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerCurriculumStandardWriteRoutes<
    WorkerCurriculumStandardWriteRoutesConfig,
    TestDependencies,
    TestCurriculumStandardInput
  >(harness.app, options);

  return options;
}

describe("Worker curriculum standard write route", () => {
  it("fails closed when curriculum standard creation is disabled", async () => {
    const inputFromRequest = vi.fn();
    const createCurriculumStandard = vi.fn();
    const harness = createRouteHarness({
      config: curriculumStandardWriteConfig({
        curriculumStandardWriteModelEnabled: false
      }),
      request: new Request("https://api.digentra.example/api/enterprise/curriculum/standards", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      })
    });
    registerHarnessRoutes(harness, {
      createCurriculumStandard,
      inputFromRequest
    } as Partial<Parameters<typeof registerWorkerCurriculumStandardWriteRoutes<
      WorkerCurriculumStandardWriteRoutesConfig,
      TestDependencies,
      TestCurriculumStandardInput,
      TestCurriculumStandard
    >>[1]>);

    const response = await harness.routes
      .get("/api/enterprise/curriculum/standards")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_curriculum_standard_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createCurriculumStandard).not.toHaveBeenCalled();
  });

  it("fails closed when curriculum standard writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const updateCurriculumStandard = vi.fn();
    const harness = createRouteHarness({
      config: curriculumStandardWriteConfig({
        curriculumStandardWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateCurriculumStandard
    });

    const response = await harness.routes
      .get("/api/enterprise/curriculum/standards/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_curriculum_standard_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateCurriculumStandard).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing curriculum standard bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateCurriculumStandard = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateCurriculumStandard
    });

    const response = await harness.routes
      .get("/api/enterprise/curriculum/standards/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateCurriculumStandard).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing curriculum standard bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateCurriculumStandard = vi.fn();
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/curriculum/standards/standard_001"
      )
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateCurriculumStandard
    });

    const response = await harness.routes
      .get("/api/enterprise/curriculum/standards/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateCurriculumStandard).not.toHaveBeenCalled();
  });

  it("updates curriculum standards with sanitized ids", async () => {
    const requestBody = standardInput();
    const inputFromRequest = vi.fn(async () => requestBody);
    const updateCurriculumStandard = vi.fn(async () => ({ id: "standard_clean" }));
    const pathParam = vi.fn(() => "standard_clean");
    const harness = createRouteHarness({
      params: {
        id: " standard_clean "
      }
    });
    const options = registerHarnessRoutes(harness, {
      inputFromRequest,
      pathParam,
      updateCurriculumStandard
    });

    const response = await harness.routes
      .get("/api/enterprise/curriculum/standards/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: {
        standard: {
          id: "standard_clean"
        }
      },
      success: true
    });
    expect(pathParam).toHaveBeenCalledWith(" standard_clean ");
    expect(inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(updateCurriculumStandard).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: curriculumStandardWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody,
      requestId: "req_curriculum_standard_routes",
      standardId: "standard_clean",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("creates curriculum standards with a 201 success envelope", async () => {
    const requestBody = standardInput();
    const inputFromRequest = vi.fn(async () => requestBody);
    const createCurriculumStandard = vi.fn(async () => ({
      ...requestBody,
      id: "standard_created"
    }));
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/curriculum/standards", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      })
    });
    const options = registerHarnessRoutes(harness, {
      createCurriculumStandard,
      inputFromRequest
    } as Partial<Parameters<typeof registerWorkerCurriculumStandardWriteRoutes<
      WorkerCurriculumStandardWriteRoutesConfig,
      TestDependencies,
      TestCurriculumStandardInput,
      TestCurriculumStandard
    >>[1]>);

    const response = await harness.routes
      .get("/api/enterprise/curriculum/standards")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(201);
    expect(body).toEqual({
      result: {
        standard: {
          ...requestBody,
          id: "standard_created"
        }
      },
      success: true
    });
    expect(inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(createCurriculumStandard).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: curriculumStandardWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody,
      requestId: "req_curriculum_standard_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const authorizationError: WorkerCurriculumStandardWriteAuthorizationError = {
      code: "enterprise_permission_denied",
      status: 403
    };
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      isAuthorizationError: () => authorizationError,
      updateCurriculumStandard: vi.fn(async () => {
        throw new Error("simulated curriculum standard failure");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/curriculum/standards/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "enterprise_permission_denied",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("simulated curriculum standard failure");
  });
});
