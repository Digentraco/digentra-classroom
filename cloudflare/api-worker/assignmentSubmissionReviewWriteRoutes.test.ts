import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerAssignmentSubmissionReviewWriteRoutes,
  type WorkerAssignmentSubmissionReviewWriteAuthorizationError,
  type WorkerAssignmentSubmissionReviewWriteRoutesConfig,
  type WorkerAssignmentSubmissionReviewWriteRoutesContext
} from "./assignmentSubmissionReviewWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestAssignmentSubmissionReviewRequestBody = {
  feedback: string;
  maxScore: number;
  returnToStudent?: boolean;
  score: number;
};

type TestAssignmentSubmissionReviewResult = {
  assignmentSummary: {
    reviewedCount: number;
  };
  submission: {
    id: string;
    status: "reviewed" | "returned";
  };
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerAssignmentSubmissionReviewWriteAuthorizationError["status"];

  constructor(
    status: WorkerAssignmentSubmissionReviewWriteAuthorizationError["status"],
    code: string
  ) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T21:15:00.000Z");

function assignmentSubmissionReviewWriteConfig(
  overrides: Partial<WorkerAssignmentSubmissionReviewWriteRoutesConfig> = {}
): WorkerAssignmentSubmissionReviewWriteRoutesConfig {
  return {
    assignmentSubmissionReviewWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function requestBody(): TestAssignmentSubmissionReviewRequestBody {
  return {
    feedback: "Clear answer with sufficient evidence.",
    maxScore: 10,
    returnToStudent: true,
    score: 9
  };
}

function assignmentSubmissionReviewResult(): TestAssignmentSubmissionReviewResult {
  return {
    assignmentSummary: {
      reviewedCount: 1
    },
    submission: {
      id: "submission_review_001",
      status: "returned"
    }
  };
}

function createRouteHarness(input: {
  config?: WorkerAssignmentSubmissionReviewWriteRoutesConfig;
  env?: WorkerAssignmentSubmissionReviewWriteRoutesContext<
    WorkerAssignmentSubmissionReviewWriteRoutesConfig
  >["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerAssignmentSubmissionReviewWriteRoutesContext<
        WorkerAssignmentSubmissionReviewWriteRoutesConfig
      >
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? assignmentSubmissionReviewWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const params = input.params ?? {
    id: "submission_review_001"
  };
  const request =
    input.request ??
    new Request(
      "https://api.digentra.example/api/enterprise/submissions/submission_review_001/review",
      {
        body: JSON.stringify(requestBody()),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }
    );

  function getContextValue(key: "config"): WorkerAssignmentSubmissionReviewWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerAssignmentSubmissionReviewWriteRoutesConfig | string {
    return key === "config" ? config : "req_assignment_submission_review_routes";
  }

  const context: WorkerAssignmentSubmissionReviewWriteRoutesContext<
    WorkerAssignmentSubmissionReviewWriteRoutesConfig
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
          c: WorkerAssignmentSubmissionReviewWriteRoutesContext<
            WorkerAssignmentSubmissionReviewWriteRoutesConfig
          >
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
  overrides: Partial<Parameters<typeof registerWorkerAssignmentSubmissionReviewWriteRoutes<
    WorkerAssignmentSubmissionReviewWriteRoutesConfig,
    TestDependencies,
    TestAssignmentSubmissionReviewRequestBody,
    TestAssignmentSubmissionReviewResult
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerAssignmentSubmissionReviewWriteRoutes<
    WorkerAssignmentSubmissionReviewWriteRoutesConfig,
    TestDependencies,
    TestAssignmentSubmissionReviewRequestBody,
    TestAssignmentSubmissionReviewResult
  >>[1] = {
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
    reviewAssignmentSubmission: vi.fn(async () => assignmentSubmissionReviewResult()),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerAssignmentSubmissionReviewWriteRoutes<
    WorkerAssignmentSubmissionReviewWriteRoutesConfig,
    TestDependencies,
    TestAssignmentSubmissionReviewRequestBody,
    TestAssignmentSubmissionReviewResult
  >(harness.app, options);

  return options;
}

describe("Worker assignment submission review write route", () => {
  it("fails closed when assignment submission review writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const reviewAssignmentSubmission = vi.fn();
    const harness = createRouteHarness({
      config: assignmentSubmissionReviewWriteConfig({
        assignmentSubmissionReviewWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      reviewAssignmentSubmission
    });

    const response = await harness.routes
      .get("/api/enterprise/submissions/:id/review")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_assignment_submission_review_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(reviewAssignmentSubmission).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing review bodies", async () => {
    const inputFromRequest = vi.fn();
    const reviewAssignmentSubmission = vi.fn();
    const harness = createRouteHarness({
      config: assignmentSubmissionReviewWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      reviewAssignmentSubmission
    });

    const response = await harness.routes
      .get("/api/enterprise/submissions/:id/review")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(reviewAssignmentSubmission).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing review bodies", async () => {
    const inputFromRequest = vi.fn();
    const reviewAssignmentSubmission = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      reviewAssignmentSubmission
    });

    const response = await harness.routes
      .get("/api/enterprise/submissions/:id/review")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(reviewAssignmentSubmission).not.toHaveBeenCalled();
  });

  it("requires tenant headers before parsing review bodies", async () => {
    const inputFromRequest = vi.fn();
    const reviewAssignmentSubmission = vi.fn();
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/submissions/submission_review_001/review",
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
      inputFromRequest,
      reviewAssignmentSubmission
    });

    const response = await harness.routes
      .get("/api/enterprise/submissions/:id/review")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(reviewAssignmentSubmission).not.toHaveBeenCalled();
  });

  it("passes sanitized submission ids and parsed review bodies to the delegated writer", async () => {
    const parsedBody = requestBody();
    const pathParam = vi.fn(() => "submission_review_clean");
    const inputFromRequest = vi.fn(async () => parsedBody);
    const reviewAssignmentSubmission = vi.fn(async () => assignmentSubmissionReviewResult());
    const harness = createRouteHarness({
      params: {
        id: " submission_review_clean "
      }
    });
    const options = registerHarnessRoutes(harness, {
      inputFromRequest,
      pathParam,
      reviewAssignmentSubmission
    });

    const response = await harness.routes
      .get("/api/enterprise/submissions/:id/review")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: assignmentSubmissionReviewResult(),
      success: true
    });
    expect(pathParam).toHaveBeenCalledWith(" submission_review_clean ");
    expect(inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(reviewAssignmentSubmission).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: assignmentSubmissionReviewWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: parsedBody,
      requestId: "req_assignment_submission_review_routes",
      submissionId: "submission_review_clean",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      reviewAssignmentSubmission: vi.fn(async () => {
        throw new TestRouteError(404, "student_submission_not_found");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/submissions/:id/review")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(404);
    expect(body).toEqual({
      error: "student_submission_not_found",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("TestRouteError");
  });

  it("redacts unexpected assignment submission review failures", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      reviewAssignmentSubmission: vi.fn(async () => {
        throw new Error("postgres://secret-internal-host");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/submissions/:id/review")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "assignment_submission_review_unavailable",
      requestId: "req_assignment_submission_review_routes",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://secret-internal-host");
    expect(consoleError).toHaveBeenCalledWith(
      JSON.stringify({
        error: "assignment_submission_review_write_model_failed",
        errorType: "Error",
        requestId: "req_assignment_submission_review_routes",
        service: serviceName
      })
    );

    consoleError.mockRestore();
  });
});
