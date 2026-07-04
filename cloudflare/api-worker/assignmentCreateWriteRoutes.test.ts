import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerAssignmentCreateWriteRoutes,
  type WorkerAssignmentCreateAuthorizationError,
  type WorkerAssignmentCreateWriteRoutesConfig,
  type WorkerAssignmentCreateWriteRoutesContext
} from "./assignmentCreateWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestAssignmentCreateRequestBody = {
  approvalId?: string;
  classroomId: string;
  dueAt: string;
  resource: {
    createdAt: string;
    gradeLevel: string;
    id: string;
    title: string;
    type: string;
  };
  resourceType: string;
  title: string;
};

type TestAssignmentCreationResult = {
  assignment: {
    classroomId: string;
    dueAt: string;
    id: string;
    title: string;
  };
  blockers: string[];
  status: "created" | "needs_review";
  warnings: string[];
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerAssignmentCreateAuthorizationError["status"];

  constructor(status: WorkerAssignmentCreateAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T19:35:00.000Z");

function assignmentCreateWriteConfig(
  overrides: Partial<WorkerAssignmentCreateWriteRoutesConfig> = {}
): WorkerAssignmentCreateWriteRoutesConfig {
  return {
    assignmentCreateWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function requestBody(): TestAssignmentCreateRequestBody {
  return {
    approvalId: "approval_assignment_001",
    classroomId: "classroom_algebra_002",
    dueAt: "2026-07-12T19:35:00.000Z",
    resource: {
      createdAt: "2026-07-05T19:30:00.000Z",
      gradeLevel: "Grade 8",
      id: "resource_algebra_quiz_001",
      title: "Algebra quiz",
      type: "quiz"
    },
    resourceType: "quiz",
    title: "Algebra quiz assignment"
  };
}

function assignmentCreationResult(): TestAssignmentCreationResult {
  return {
    assignment: {
      classroomId: "classroom_algebra_002",
      dueAt: "2026-07-12T19:35:00.000Z",
      id: "assign_001",
      title: "Algebra quiz assignment"
    },
    blockers: [],
    status: "created",
    warnings: []
  };
}

function createRouteHarness(input: {
  config?: WorkerAssignmentCreateWriteRoutesConfig;
  env?: WorkerAssignmentCreateWriteRoutesContext<WorkerAssignmentCreateWriteRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerAssignmentCreateWriteRoutesContext<WorkerAssignmentCreateWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? assignmentCreateWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/assignments", {
      body: JSON.stringify(requestBody()),
      headers: {
        "Content-Type": "application/json",
        "X-Digentra-Tenant-Id": "tenant_northview"
      },
      method: "POST"
    });

  function getContextValue(key: "config"): WorkerAssignmentCreateWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerAssignmentCreateWriteRoutesConfig | string {
    return key === "config" ? config : "req_assignment_create_routes";
  }

  const context: WorkerAssignmentCreateWriteRoutesContext<WorkerAssignmentCreateWriteRoutesConfig> = {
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
          c: WorkerAssignmentCreateWriteRoutesContext<WorkerAssignmentCreateWriteRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerAssignmentCreateWriteRoutes<
    WorkerAssignmentCreateWriteRoutesConfig,
    TestDependencies,
    TestAssignmentCreateRequestBody,
    TestAssignmentCreationResult
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerAssignmentCreateWriteRoutes<
    WorkerAssignmentCreateWriteRoutesConfig,
    TestDependencies,
    TestAssignmentCreateRequestBody,
    TestAssignmentCreationResult
  >>[1] = {
    createAssignment: vi.fn(async () => assignmentCreationResult()),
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

  registerWorkerAssignmentCreateWriteRoutes<
    WorkerAssignmentCreateWriteRoutesConfig,
    TestDependencies,
    TestAssignmentCreateRequestBody,
    TestAssignmentCreationResult
  >(harness.app, options);

  return options;
}

describe("Worker assignment create write route", () => {
  it("fails closed when assignment creation writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const createAssignment = vi.fn();
    const harness = createRouteHarness({
      config: assignmentCreateWriteConfig({
        assignmentCreateWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createAssignment,
      inputFromRequest
    });

    const response = await harness.routes.get("/api/enterprise/assignments")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_assignment_create_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createAssignment).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing assignment bodies", async () => {
    const inputFromRequest = vi.fn();
    const createAssignment = vi.fn();
    const harness = createRouteHarness({
      config: assignmentCreateWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createAssignment,
      inputFromRequest
    });

    const response = await harness.routes.get("/api/enterprise/assignments")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createAssignment).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing assignment bodies", async () => {
    const inputFromRequest = vi.fn();
    const createAssignment = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      createAssignment,
      inputFromRequest
    });

    const response = await harness.routes.get("/api/enterprise/assignments")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createAssignment).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing assignment bodies", async () => {
    const inputFromRequest = vi.fn();
    const createAssignment = vi.fn();
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/assignments", {
        body: JSON.stringify(requestBody()),
        headers: {
          "Content-Type": "application/json"
        },
        method: "POST"
      })
    });
    registerHarnessRoutes(harness, {
      createAssignment,
      inputFromRequest
    });

    const response = await harness.routes.get("/api/enterprise/assignments")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createAssignment).not.toHaveBeenCalled();
  });

  it("creates the assignment through the PostgreSQL write model boundary", async () => {
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness);

    const response = await harness.routes.get("/api/enterprise/assignments")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(201);
    expect(body).toEqual({
      result: assignmentCreationResult(),
      success: true
    });
    expect(options.inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(options.createAssignment).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: harness.context.get("config"),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: requestBody(),
      requestId: "req_assignment_create_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves authorization errors from parsing and assignment creation", async () => {
    const parserHarness = createRouteHarness();
    registerHarnessRoutes(parserHarness, {
      inputFromRequest: vi.fn(async () => {
        throw new TestRouteError(400, "invalid_request_body");
      })
    });

    const parserResponse = await parserHarness.routes
      .get("/api/enterprise/assignments")
      ?.(parserHarness.context);
    const parserBody = await parserResponse?.json();

    expect(parserResponse?.status).toBe(400);
    expect(parserBody).toEqual({
      error: "invalid_request_body",
      success: false
    });

    const writerHarness = createRouteHarness();
    registerHarnessRoutes(writerHarness, {
      createAssignment: vi.fn(async () => {
        throw new TestRouteError(409, "assignment_creation_requires_approval");
      })
    });

    const writerResponse = await writerHarness.routes
      .get("/api/enterprise/assignments")
      ?.(writerHarness.context);
    const writerBody = await writerResponse?.json();

    expect(writerResponse?.status).toBe(409);
    expect(writerBody).toEqual({
      error: "assignment_creation_requires_approval",
      success: false
    });
  });

  it("redacts unexpected assignment creation failures", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      createAssignment: vi.fn(async () => {
        throw new Error("postgres://must-not-leak");
      })
    });

    try {
      const response = await harness.routes.get("/api/enterprise/assignments")?.(harness.context);
      const body = await response?.json();
      const logged = consoleError.mock.calls.map((call) => String(call[0])).join("\n");

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "assignment_create_unavailable",
        requestId: "req_assignment_create_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(logged).toContain("assignment_create_write_model_failed");
      expect(logged).toContain("req_assignment_create_routes");
      expect(logged).not.toContain("postgres://must-not-leak");
    } finally {
      consoleError.mockRestore();
    }
  });
});
