import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerClassroomCreateWriteRoutes,
  type WorkerClassroomCreateAuthorizationError,
  type WorkerClassroomCreateWriteRoutesConfig,
  type WorkerClassroomCreateWriteRoutesContext
} from "./classroomCreateWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestClassroomCreateRequestBody = {
  gradeLevel: string;
  name: string;
  organizationUnitId?: string;
  studentCount: number;
  subjectFocus: string[];
  teacherId: string;
};

type TestClassroomGroup = {
  gradeLevel: string;
  id: string;
  name: string;
  organizationUnitId?: string;
  studentCount: number;
  subjectFocus: string[];
  teacherId: string;
  tenantId: string;
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerClassroomCreateAuthorizationError["status"];

  constructor(status: WorkerClassroomCreateAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T18:35:00.000Z");

function classroomCreateWriteConfig(
  overrides: Partial<WorkerClassroomCreateWriteRoutesConfig> = {}
): WorkerClassroomCreateWriteRoutesConfig {
  return {
    classroomCreateWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function requestBody(): TestClassroomCreateRequestBody {
  return {
    gradeLevel: "Grade 8",
    name: "Northview Algebra",
    organizationUnitId: "ou_northview_math",
    studentCount: 24,
    subjectFocus: ["math", "science"],
    teacherId: "teacher_invited_002"
  };
}

function classroom(): TestClassroomGroup {
  return {
    gradeLevel: "Grade 8",
    id: "classroom_algebra_002",
    name: "Northview Algebra",
    organizationUnitId: "ou_northview_math",
    studentCount: 24,
    subjectFocus: ["math", "science"],
    teacherId: "teacher_invited_002",
    tenantId: "tenant_northview"
  };
}

function createRouteHarness(input: {
  config?: WorkerClassroomCreateWriteRoutesConfig;
  env?: WorkerClassroomCreateWriteRoutesContext<WorkerClassroomCreateWriteRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerClassroomCreateWriteRoutesContext<WorkerClassroomCreateWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? classroomCreateWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/classrooms", {
      body: JSON.stringify(requestBody()),
      headers: {
        "Content-Type": "application/json",
        "X-Digentra-Tenant-Id": "tenant_northview"
      },
      method: "POST"
    });

  function getContextValue(key: "config"): WorkerClassroomCreateWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerClassroomCreateWriteRoutesConfig | string {
    return key === "config" ? config : "req_classroom_create_routes";
  }

  const context: WorkerClassroomCreateWriteRoutesContext<WorkerClassroomCreateWriteRoutesConfig> = {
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
          c: WorkerClassroomCreateWriteRoutesContext<WorkerClassroomCreateWriteRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerClassroomCreateWriteRoutes<
    WorkerClassroomCreateWriteRoutesConfig,
    TestDependencies,
    TestClassroomCreateRequestBody,
    TestClassroomGroup
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerClassroomCreateWriteRoutes<
    WorkerClassroomCreateWriteRoutesConfig,
    TestDependencies,
    TestClassroomCreateRequestBody,
    TestClassroomGroup
  >>[1] = {
    createClassroom: vi.fn(async () => classroom()),
    dependencies,
    inputFromRequest: vi.fn(async () => requestBody()),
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

  registerWorkerClassroomCreateWriteRoutes<
    WorkerClassroomCreateWriteRoutesConfig,
    TestDependencies,
    TestClassroomCreateRequestBody,
    TestClassroomGroup
  >(harness.app, options);

  return options;
}

describe("Worker classroom create write route", () => {
  it("fails closed when classroom creation writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const createClassroom = vi.fn();
    const harness = createRouteHarness({
      config: classroomCreateWriteConfig({
        classroomCreateWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createClassroom,
      inputFromRequest
    });

    const response = await harness.routes.get("/api/enterprise/classrooms")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_classroom_create_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createClassroom).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing classroom bodies", async () => {
    const inputFromRequest = vi.fn();
    const createClassroom = vi.fn();
    const harness = createRouteHarness({
      config: classroomCreateWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createClassroom,
      inputFromRequest
    });

    const response = await harness.routes.get("/api/enterprise/classrooms")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createClassroom).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing classroom bodies", async () => {
    const inputFromRequest = vi.fn();
    const createClassroom = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      createClassroom,
      inputFromRequest
    });

    const response = await harness.routes.get("/api/enterprise/classrooms")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createClassroom).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing classroom bodies", async () => {
    const inputFromRequest = vi.fn();
    const createClassroom = vi.fn();
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/classrooms", {
        body: JSON.stringify(requestBody()),
        headers: {
          "Content-Type": "application/json"
        },
        method: "POST"
      })
    });
    registerHarnessRoutes(harness, {
      createClassroom,
      inputFromRequest
    });

    const response = await harness.routes.get("/api/enterprise/classrooms")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createClassroom).not.toHaveBeenCalled();
  });

  it("creates the classroom through the PostgreSQL write model boundary", async () => {
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness);

    const response = await harness.routes.get("/api/enterprise/classrooms")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(201);
    expect(body).toEqual({
      result: {
        classroom: classroom()
      },
      success: true
    });
    expect(options.inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(options.createClassroom).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: harness.context.get("config"),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: requestBody(),
      requestId: "req_classroom_create_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves authorization errors from parsing and classroom creation", async () => {
    const parserHarness = createRouteHarness();
    registerHarnessRoutes(parserHarness, {
      inputFromRequest: vi.fn(async () => {
        throw new TestRouteError(400, "invalid_request_body");
      })
    });

    const parserResponse = await parserHarness.routes
      .get("/api/enterprise/classrooms")
      ?.(parserHarness.context);
    const parserBody = await parserResponse?.json();

    expect(parserResponse?.status).toBe(400);
    expect(parserBody).toEqual({
      error: "invalid_request_body",
      success: false
    });

    const writerHarness = createRouteHarness();
    registerHarnessRoutes(writerHarness, {
      createClassroom: vi.fn(async () => {
        throw new TestRouteError(409, "classroom_teacher_not_assignable");
      })
    });

    const writerResponse = await writerHarness.routes
      .get("/api/enterprise/classrooms")
      ?.(writerHarness.context);
    const writerBody = await writerResponse?.json();

    expect(writerResponse?.status).toBe(409);
    expect(writerBody).toEqual({
      error: "classroom_teacher_not_assignable",
      success: false
    });
  });

  it("redacts unexpected classroom creation failures", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      createClassroom: vi.fn(async () => {
        throw new Error("postgres://must-not-leak");
      })
    });

    try {
      const response = await harness.routes.get("/api/enterprise/classrooms")?.(harness.context);
      const body = await response?.json();
      const logged = consoleError.mock.calls.map((call) => String(call[0])).join("\n");

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "classroom_create_unavailable",
        requestId: "req_classroom_create_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(logged).toContain("classroom_create_write_model_failed");
      expect(logged).toContain("req_classroom_create_routes");
      expect(logged).not.toContain("postgres://must-not-leak");
    } finally {
      consoleError.mockRestore();
    }
  });
});
