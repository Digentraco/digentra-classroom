import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerStudentCreateWriteRoutes,
  type WorkerStudentCreateAuthorizationError,
  type WorkerStudentCreateWriteRoutesConfig,
  type WorkerStudentCreateWriteRoutesContext
} from "./studentCreateWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestStudentCreateRequestBody = {
  classroomId: string;
  gradeLevel: string;
  name: string;
  organizationUnitId?: string;
};

type TestStudentAccount = {
  activeAssignments: number;
  classroomId: string;
  gradeLevel: string;
  id: string;
  lastActiveAt: string;
  name: string;
  organizationUnitId?: string;
  status: "active";
  tenantId: string;
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerStudentCreateAuthorizationError["status"];

  constructor(status: WorkerStudentCreateAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T19:05:00.000Z");

function studentCreateWriteConfig(
  overrides: Partial<WorkerStudentCreateWriteRoutesConfig> = {}
): WorkerStudentCreateWriteRoutesConfig {
  return {
    sessionTokenAudience: "digentra-classroom-api",
    studentCreateWriteModelEnabled: true,
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function requestBody(): TestStudentCreateRequestBody {
  return {
    classroomId: "classroom_algebra_002",
    gradeLevel: "Grade 8",
    name: "New Student",
    organizationUnitId: "ou_northview_math"
  };
}

function student(): TestStudentAccount {
  return {
    activeAssignments: 3,
    classroomId: "classroom_algebra_002",
    gradeLevel: "Grade 8",
    id: "student_002",
    lastActiveAt: "2026-07-05T19:05:00.000Z",
    name: "New Student",
    organizationUnitId: "ou_northview_math",
    status: "active",
    tenantId: "tenant_northview"
  };
}

function createRouteHarness(input: {
  config?: WorkerStudentCreateWriteRoutesConfig;
  env?: WorkerStudentCreateWriteRoutesContext<WorkerStudentCreateWriteRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerStudentCreateWriteRoutesContext<WorkerStudentCreateWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? studentCreateWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/students", {
      body: JSON.stringify(requestBody()),
      headers: {
        "Content-Type": "application/json",
        "X-Digentra-Tenant-Id": "tenant_northview"
      },
      method: "POST"
    });

  function getContextValue(key: "config"): WorkerStudentCreateWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerStudentCreateWriteRoutesConfig | string {
    return key === "config" ? config : "req_student_create_routes";
  }

  const context: WorkerStudentCreateWriteRoutesContext<WorkerStudentCreateWriteRoutesConfig> = {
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
          c: WorkerStudentCreateWriteRoutesContext<WorkerStudentCreateWriteRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerStudentCreateWriteRoutes<
    WorkerStudentCreateWriteRoutesConfig,
    TestDependencies,
    TestStudentCreateRequestBody,
    TestStudentAccount
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerStudentCreateWriteRoutes<
    WorkerStudentCreateWriteRoutesConfig,
    TestDependencies,
    TestStudentCreateRequestBody,
    TestStudentAccount
  >>[1] = {
    createStudent: vi.fn(async () => student()),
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

  registerWorkerStudentCreateWriteRoutes<
    WorkerStudentCreateWriteRoutesConfig,
    TestDependencies,
    TestStudentCreateRequestBody,
    TestStudentAccount
  >(harness.app, options);

  return options;
}

describe("Worker student create write route", () => {
  it("fails closed when student creation writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const createStudent = vi.fn();
    const harness = createRouteHarness({
      config: studentCreateWriteConfig({
        studentCreateWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createStudent,
      inputFromRequest
    });

    const response = await harness.routes.get("/api/enterprise/students")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_student_create_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createStudent).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing student bodies", async () => {
    const inputFromRequest = vi.fn();
    const createStudent = vi.fn();
    const harness = createRouteHarness({
      config: studentCreateWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createStudent,
      inputFromRequest
    });

    const response = await harness.routes.get("/api/enterprise/students")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createStudent).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing student bodies", async () => {
    const inputFromRequest = vi.fn();
    const createStudent = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      createStudent,
      inputFromRequest
    });

    const response = await harness.routes.get("/api/enterprise/students")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createStudent).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing student bodies", async () => {
    const inputFromRequest = vi.fn();
    const createStudent = vi.fn();
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/students", {
        body: JSON.stringify(requestBody()),
        headers: {
          "Content-Type": "application/json"
        },
        method: "POST"
      })
    });
    registerHarnessRoutes(harness, {
      createStudent,
      inputFromRequest
    });

    const response = await harness.routes.get("/api/enterprise/students")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createStudent).not.toHaveBeenCalled();
  });

  it("creates the student through the PostgreSQL write model boundary", async () => {
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness);

    const response = await harness.routes.get("/api/enterprise/students")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(201);
    expect(body).toEqual({
      result: {
        student: student()
      },
      success: true
    });
    expect(options.inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(options.createStudent).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: harness.context.get("config"),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: requestBody(),
      requestId: "req_student_create_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves authorization errors from parsing and student creation", async () => {
    const parserHarness = createRouteHarness();
    registerHarnessRoutes(parserHarness, {
      inputFromRequest: vi.fn(async () => {
        throw new TestRouteError(400, "invalid_request_body");
      })
    });

    const parserResponse = await parserHarness.routes
      .get("/api/enterprise/students")
      ?.(parserHarness.context);
    const parserBody = await parserResponse?.json();

    expect(parserResponse?.status).toBe(400);
    expect(parserBody).toEqual({
      error: "invalid_request_body",
      success: false
    });

    const writerHarness = createRouteHarness();
    registerHarnessRoutes(writerHarness, {
      createStudent: vi.fn(async () => {
        throw new TestRouteError(409, "student_capacity_exceeded");
      })
    });

    const writerResponse = await writerHarness.routes
      .get("/api/enterprise/students")
      ?.(writerHarness.context);
    const writerBody = await writerResponse?.json();

    expect(writerResponse?.status).toBe(409);
    expect(writerBody).toEqual({
      error: "student_capacity_exceeded",
      success: false
    });
  });

  it("redacts unexpected student creation failures", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      createStudent: vi.fn(async () => {
        throw new Error("postgres://must-not-leak");
      })
    });

    try {
      const response = await harness.routes.get("/api/enterprise/students")?.(harness.context);
      const body = await response?.json();
      const logged = consoleError.mock.calls.map((call) => String(call[0])).join("\n");

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "student_create_unavailable",
        requestId: "req_student_create_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(logged).toContain("student_create_write_model_failed");
      expect(logged).toContain("req_student_create_routes");
      expect(logged).not.toContain("postgres://must-not-leak");
    } finally {
      consoleError.mockRestore();
    }
  });
});
