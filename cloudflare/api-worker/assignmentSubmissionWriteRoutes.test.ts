import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerAssignmentSubmissionWriteRoutes,
  type WorkerAssignmentSubmissionWriteAuthorizationError,
  type WorkerAssignmentSubmissionWriteRoutesConfig,
  type WorkerAssignmentSubmissionWriteRoutesContext
} from "./assignmentSubmissionWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestAssignmentSubmissionRequestBody = {
  responseText: string;
  studentId: string;
};

type TestAssignmentSubmissionResult = {
  assignmentSummary: {
    submittedCount: number;
  };
  submission: {
    id: string;
    studentId: string;
  };
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerAssignmentSubmissionWriteAuthorizationError["status"];

  constructor(status: WorkerAssignmentSubmissionWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T20:45:00.000Z");

function assignmentSubmissionWriteConfig(
  overrides: Partial<WorkerAssignmentSubmissionWriteRoutesConfig> = {}
): WorkerAssignmentSubmissionWriteRoutesConfig {
  return {
    assignmentSubmissionWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function requestBody(): TestAssignmentSubmissionRequestBody {
  return {
    responseText: "I solved the prompt with two examples.",
    studentId: "student_ada_001"
  };
}

function assignmentSubmissionResult(): TestAssignmentSubmissionResult {
  return {
    assignmentSummary: {
      submittedCount: 1
    },
    submission: {
      id: "submission_assignment_001_student_ada_001",
      studentId: "student_ada_001"
    }
  };
}

function createRouteHarness(input: {
  config?: WorkerAssignmentSubmissionWriteRoutesConfig;
  env?: WorkerAssignmentSubmissionWriteRoutesContext<WorkerAssignmentSubmissionWriteRoutesConfig>["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerAssignmentSubmissionWriteRoutesContext<WorkerAssignmentSubmissionWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? assignmentSubmissionWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const params = input.params ?? {
    id: "assignment_submission_001"
  };
  const request =
    input.request ??
    new Request(
      "https://api.digentra.example/api/enterprise/assignments/assignment_submission_001/submissions",
      {
        body: JSON.stringify(requestBody()),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }
    );

  function getContextValue(key: "config"): WorkerAssignmentSubmissionWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerAssignmentSubmissionWriteRoutesConfig | string {
    return key === "config" ? config : "req_assignment_submission_routes";
  }

  const context: WorkerAssignmentSubmissionWriteRoutesContext<
    WorkerAssignmentSubmissionWriteRoutesConfig
  > = {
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
          c: WorkerAssignmentSubmissionWriteRoutesContext<WorkerAssignmentSubmissionWriteRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerAssignmentSubmissionWriteRoutes<
    WorkerAssignmentSubmissionWriteRoutesConfig,
    TestDependencies,
    TestAssignmentSubmissionRequestBody,
    TestAssignmentSubmissionResult
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerAssignmentSubmissionWriteRoutes<
    WorkerAssignmentSubmissionWriteRoutesConfig,
    TestDependencies,
    TestAssignmentSubmissionRequestBody,
    TestAssignmentSubmissionResult
  >>[1] = {
    createAssignmentSubmission: vi.fn(async () => assignmentSubmissionResult()),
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
    pathParam: vi.fn((value) => value?.trim() ?? ""),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerAssignmentSubmissionWriteRoutes<
    WorkerAssignmentSubmissionWriteRoutesConfig,
    TestDependencies,
    TestAssignmentSubmissionRequestBody,
    TestAssignmentSubmissionResult
  >(harness.app, options);

  return options;
}

describe("Worker assignment submission write route", () => {
  it("fails closed when assignment submission writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const createAssignmentSubmission = vi.fn();
    const harness = createRouteHarness({
      config: assignmentSubmissionWriteConfig({
        assignmentSubmissionWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createAssignmentSubmission,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/assignments/:id/submissions")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_assignment_submission_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createAssignmentSubmission).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing assignment submission bodies", async () => {
    const inputFromRequest = vi.fn();
    const createAssignmentSubmission = vi.fn();
    const harness = createRouteHarness({
      config: assignmentSubmissionWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createAssignmentSubmission,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/assignments/:id/submissions")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createAssignmentSubmission).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing assignment submission bodies", async () => {
    const inputFromRequest = vi.fn();
    const createAssignmentSubmission = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      createAssignmentSubmission,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/assignments/:id/submissions")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createAssignmentSubmission).not.toHaveBeenCalled();
  });

  it("requires tenant headers before parsing assignment submission bodies", async () => {
    const inputFromRequest = vi.fn();
    const createAssignmentSubmission = vi.fn();
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/assignments/assignment_submission_001/submissions",
        {
          body: JSON.stringify(requestBody()),
          headers: {
            "Content-Type": "application/json"
          },
          method: "POST"
        }
      )
    });
    registerHarnessRoutes(harness, {
      createAssignmentSubmission,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/assignments/:id/submissions")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createAssignmentSubmission).not.toHaveBeenCalled();
  });

  it("passes sanitized assignment ids and parsed submission bodies to the delegated writer", async () => {
    const parsedBody = requestBody();
    const pathParam = vi.fn(() => "assignment_submission_clean");
    const inputFromRequest = vi.fn(async () => parsedBody);
    const createAssignmentSubmission = vi.fn(async () => assignmentSubmissionResult());
    const harness = createRouteHarness({
      params: {
        id: " assignment_submission_clean "
      }
    });
    const options = registerHarnessRoutes(harness, {
      createAssignmentSubmission,
      inputFromRequest,
      pathParam
    });

    const response = await harness.routes
      .get("/api/enterprise/assignments/:id/submissions")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(201);
    expect(body).toEqual({
      result: assignmentSubmissionResult(),
      success: true
    });
    expect(pathParam).toHaveBeenCalledWith(" assignment_submission_clean ");
    expect(inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(createAssignmentSubmission).toHaveBeenCalledWith({
      assignmentId: "assignment_submission_clean",
      audience: "digentra-classroom-api",
      config: assignmentSubmissionWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: parsedBody,
      requestId: "req_assignment_submission_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      createAssignmentSubmission: vi.fn(async () => {
        throw new TestRouteError(404, "student_not_found");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/assignments/:id/submissions")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(404);
    expect(body).toEqual({
      error: "student_not_found",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("TestRouteError");
  });

  it("redacts unexpected assignment submission failures", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      createAssignmentSubmission: vi.fn(async () => {
        throw new Error("postgres://secret-internal-host");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/assignments/:id/submissions")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "assignment_submission_unavailable",
      requestId: "req_assignment_submission_routes",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://secret-internal-host");
    expect(consoleError).toHaveBeenCalledWith(
      JSON.stringify({
        error: "assignment_submission_write_model_failed",
        errorType: "Error",
        requestId: "req_assignment_submission_routes",
        service: serviceName
      })
    );

    consoleError.mockRestore();
  });
});
