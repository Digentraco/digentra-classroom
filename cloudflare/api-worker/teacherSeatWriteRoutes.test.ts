import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerTeacherSeatWriteRoutes,
  type WorkerTeacherSeatAuthorizationError,
  type WorkerTeacherSeatWriteRoutesConfig,
  type WorkerTeacherSeatWriteRoutesContext
} from "./teacherSeatWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestTeacherSeatRequestBody = {
  email: string;
  name: string;
  organizationUnitId?: string;
  roles: string[];
};

type TestTeacherSeat = {
  email: string;
  id: string;
  lastActiveAt: string;
  name: string;
  organizationUnitId?: string;
  resourcesCreated: number;
  roles: string[];
  status: "invited";
  tenantId: string;
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerTeacherSeatAuthorizationError["status"];

  constructor(status: WorkerTeacherSeatAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T18:10:00.000Z");

function teacherSeatWriteConfig(
  overrides: Partial<WorkerTeacherSeatWriteRoutesConfig> = {}
): WorkerTeacherSeatWriteRoutesConfig {
  return {
    sessionTokenAudience: "digentra-classroom-api",
    teacherSeatCreateWriteModelEnabled: true,
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function requestBody(): TestTeacherSeatRequestBody {
  return {
    email: "new.teacher@northview.edu",
    name: "New Teacher",
    organizationUnitId: "ou_northview_math",
    roles: ["teacher", "reviewer"]
  };
}

function teacherSeat(): TestTeacherSeat {
  return {
    email: "new.teacher@northview.edu",
    id: "teacher_invited_002",
    lastActiveAt: "2026-07-05T18:10:00.000Z",
    name: "New Teacher",
    organizationUnitId: "ou_northview_math",
    resourcesCreated: 0,
    roles: ["teacher", "reviewer"],
    status: "invited",
    tenantId: "tenant_northview"
  };
}

function createRouteHarness(input: {
  config?: WorkerTeacherSeatWriteRoutesConfig;
  env?: WorkerTeacherSeatWriteRoutesContext<WorkerTeacherSeatWriteRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerTeacherSeatWriteRoutesContext<WorkerTeacherSeatWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? teacherSeatWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/teacher-seats", {
      body: JSON.stringify(requestBody()),
      headers: {
        "Content-Type": "application/json",
        "X-Digentra-Tenant-Id": "tenant_northview"
      },
      method: "POST"
    });

  function getContextValue(key: "config"): WorkerTeacherSeatWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerTeacherSeatWriteRoutesConfig | string {
    return key === "config" ? config : "req_teacher_seat_routes";
  }

  const context: WorkerTeacherSeatWriteRoutesContext<WorkerTeacherSeatWriteRoutesConfig> = {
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
          c: WorkerTeacherSeatWriteRoutesContext<WorkerTeacherSeatWriteRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerTeacherSeatWriteRoutes<
    WorkerTeacherSeatWriteRoutesConfig,
    TestDependencies,
    TestTeacherSeatRequestBody,
    TestTeacherSeat
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerTeacherSeatWriteRoutes<
    WorkerTeacherSeatWriteRoutesConfig,
    TestDependencies,
    TestTeacherSeatRequestBody,
    TestTeacherSeat
  >>[1] = {
    createTeacherSeat: vi.fn(async () => teacherSeat()),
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

  registerWorkerTeacherSeatWriteRoutes<
    WorkerTeacherSeatWriteRoutesConfig,
    TestDependencies,
    TestTeacherSeatRequestBody,
    TestTeacherSeat
  >(harness.app, options);

  return options;
}

describe("Worker teacher seat write route", () => {
  it("fails closed when teacher seat writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const createTeacherSeat = vi.fn();
    const harness = createRouteHarness({
      config: teacherSeatWriteConfig({
        teacherSeatCreateWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createTeacherSeat,
      inputFromRequest
    });

    const response = await harness.routes.get("/api/enterprise/teacher-seats")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_teacher_seat_create_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createTeacherSeat).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing teacher seat bodies", async () => {
    const inputFromRequest = vi.fn();
    const createTeacherSeat = vi.fn();
    const harness = createRouteHarness({
      config: teacherSeatWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createTeacherSeat,
      inputFromRequest
    });

    const response = await harness.routes.get("/api/enterprise/teacher-seats")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createTeacherSeat).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing teacher seat bodies", async () => {
    const inputFromRequest = vi.fn();
    const createTeacherSeat = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      createTeacherSeat,
      inputFromRequest
    });

    const response = await harness.routes.get("/api/enterprise/teacher-seats")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createTeacherSeat).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing teacher seat bodies", async () => {
    const inputFromRequest = vi.fn();
    const createTeacherSeat = vi.fn();
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/teacher-seats", {
        body: JSON.stringify(requestBody()),
        headers: {
          "Content-Type": "application/json"
        },
        method: "POST"
      })
    });
    registerHarnessRoutes(harness, {
      createTeacherSeat,
      inputFromRequest
    });

    const response = await harness.routes.get("/api/enterprise/teacher-seats")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createTeacherSeat).not.toHaveBeenCalled();
  });

  it("creates the teacher seat through the PostgreSQL write model boundary", async () => {
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness);

    const response = await harness.routes.get("/api/enterprise/teacher-seats")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(201);
    expect(body).toEqual({
      result: {
        teacher: teacherSeat()
      },
      success: true
    });
    expect(options.inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(options.createTeacherSeat).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: harness.context.get("config"),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: requestBody(),
      requestId: "req_teacher_seat_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves authorization errors from parsing and teacher seat creation", async () => {
    const parserHarness = createRouteHarness();
    registerHarnessRoutes(parserHarness, {
      inputFromRequest: vi.fn(async () => {
        throw new TestRouteError(400, "invalid_request_body");
      })
    });

    const parserResponse = await parserHarness.routes
      .get("/api/enterprise/teacher-seats")
      ?.(parserHarness.context);
    const parserBody = await parserResponse?.json();

    expect(parserResponse?.status).toBe(400);
    expect(parserBody).toEqual({
      error: "invalid_request_body",
      success: false
    });

    const writerHarness = createRouteHarness();
    registerHarnessRoutes(writerHarness, {
      createTeacherSeat: vi.fn(async () => {
        throw new TestRouteError(409, "teacher_seat_email_exists");
      })
    });

    const writerResponse = await writerHarness.routes
      .get("/api/enterprise/teacher-seats")
      ?.(writerHarness.context);
    const writerBody = await writerResponse?.json();

    expect(writerResponse?.status).toBe(409);
    expect(writerBody).toEqual({
      error: "teacher_seat_email_exists",
      success: false
    });
  });

  it("redacts unexpected teacher seat creation failures", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      createTeacherSeat: vi.fn(async () => {
        throw new Error("postgres://must-not-leak");
      })
    });

    try {
      const response = await harness.routes.get("/api/enterprise/teacher-seats")?.(harness.context);
      const body = await response?.json();
      const logged = consoleError.mock.calls.map((call) => String(call[0])).join("\n");

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "teacher_seat_create_unavailable",
        requestId: "req_teacher_seat_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(logged).toContain("teacher_seat_create_write_model_failed");
      expect(logged).toContain("req_teacher_seat_routes");
      expect(logged).not.toContain("postgres://must-not-leak");
    } finally {
      consoleError.mockRestore();
    }
  });
});
