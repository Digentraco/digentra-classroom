import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerAccessReviewCompletionWriteRoutes,
  type WorkerAccessReviewCompletionWriteAuthorizationError,
  type WorkerAccessReviewCompletionWriteRoutesConfig,
  type WorkerAccessReviewCompletionWriteRoutesContext
} from "./accessReviewCompletionWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestAccessReviewCompletionInput = {
  completionNote: string;
  resolvedFindingIds: string[];
};

type TestAccessReview = {
  completedAt: string;
  id: string;
  resolvedFindingCount: number;
  status: "completed";
  tenantId: string;
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerAccessReviewCompletionWriteAuthorizationError["status"];

  constructor(status: WorkerAccessReviewCompletionWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-06T08:45:00.000Z");

function accessReviewCompletionWriteConfig(
  overrides: Partial<WorkerAccessReviewCompletionWriteRoutesConfig> = {}
): WorkerAccessReviewCompletionWriteRoutesConfig {
  return {
    accessReviewCompletionWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function accessReviewCompletionInput(): TestAccessReviewCompletionInput {
  return {
    completionNote: "All privileged access findings remediated.",
    resolvedFindingIds: ["finding_privileged_role", "finding_stale_session"]
  };
}

function accessReview(): TestAccessReview {
  return {
    completedAt: "2026-07-06T08:45:00.000Z",
    id: "access_review_q3",
    resolvedFindingCount: 2,
    status: "completed",
    tenantId: "tenant_northview"
  };
}

function createRouteHarness(input: {
  config?: WorkerAccessReviewCompletionWriteRoutesConfig;
  env?: WorkerAccessReviewCompletionWriteRoutesContext<WorkerAccessReviewCompletionWriteRoutesConfig>["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerAccessReviewCompletionWriteRoutesContext<WorkerAccessReviewCompletionWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? accessReviewCompletionWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const params = input.params ?? {
    id: "access_review_q3"
  };
  const request =
    input.request ??
    new Request(
      "https://api.digentra.example/api/enterprise/access-control/reviews/access_review_q3/complete",
      {
        body: JSON.stringify(accessReviewCompletionInput()),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }
    );

  function getContextValue(key: "config"): WorkerAccessReviewCompletionWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerAccessReviewCompletionWriteRoutesConfig | string {
    return key === "config" ? config : "req_access_review_completion_routes";
  }

  const context: WorkerAccessReviewCompletionWriteRoutesContext<WorkerAccessReviewCompletionWriteRoutesConfig> = {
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
          c: WorkerAccessReviewCompletionWriteRoutesContext<WorkerAccessReviewCompletionWriteRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerAccessReviewCompletionWriteRoutes<
    WorkerAccessReviewCompletionWriteRoutesConfig,
    TestDependencies,
    TestAccessReviewCompletionInput,
    TestAccessReview
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerAccessReviewCompletionWriteRoutes<
    WorkerAccessReviewCompletionWriteRoutesConfig,
    TestDependencies,
    TestAccessReviewCompletionInput,
    TestAccessReview
  >>[1] = {
    completeAccessReview: vi.fn(async () => accessReview()),
    dependencies,
    inputFromRequest: vi.fn(async () => accessReviewCompletionInput()),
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

  registerWorkerAccessReviewCompletionWriteRoutes<
    WorkerAccessReviewCompletionWriteRoutesConfig,
    TestDependencies,
    TestAccessReviewCompletionInput,
    TestAccessReview
  >(harness.app, options);

  return options;
}

describe("Worker access review completion write route", () => {
  it("fails closed when access review completion writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const completeAccessReview = vi.fn();
    const harness = createRouteHarness({
      config: accessReviewCompletionWriteConfig({
        accessReviewCompletionWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      completeAccessReview,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/access-control/reviews/:id/complete")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_access_review_completion_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(completeAccessReview).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing access review completion bodies", async () => {
    const inputFromRequest = vi.fn();
    const completeAccessReview = vi.fn();
    const harness = createRouteHarness({
      config: accessReviewCompletionWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      completeAccessReview,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/access-control/reviews/:id/complete")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(completeAccessReview).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing access review completion bodies", async () => {
    const inputFromRequest = vi.fn();
    const completeAccessReview = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      completeAccessReview,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/access-control/reviews/:id/complete")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(completeAccessReview).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing access review completion bodies", async () => {
    const inputFromRequest = vi.fn();
    const completeAccessReview = vi.fn();
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/access-control/reviews/access_review_q3/complete",
        {
          body: JSON.stringify(accessReviewCompletionInput()),
          headers: {
            "Content-Type": "application/json"
          },
          method: "POST"
        }
      )
    });
    registerHarnessRoutes(harness, {
      completeAccessReview,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/access-control/reviews/:id/complete")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(completeAccessReview).not.toHaveBeenCalled();
  });

  it("delegates authorized access review completions to the PostgreSQL write model", async () => {
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness);

    const response = await harness.routes
      .get("/api/enterprise/access-control/reviews/:id/complete")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: {
        review: accessReview()
      },
      success: true
    });
    expect(options.pathParam).toHaveBeenCalledWith("access_review_q3");
    expect(options.inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(options.completeAccessReview).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: harness.context.get("config"),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: accessReviewCompletionInput(),
      requestId: "req_access_review_completion_routes",
      reviewId: "access_review_q3",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated access review completion authorization errors", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      completeAccessReview: vi.fn(async () => {
        throw new TestRouteError(403, "permission_denied");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/access-control/reviews/:id/complete")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "permission_denied",
      success: false
    });
  });

  it("redacts unexpected access review completion failures", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      completeAccessReview: vi.fn(async () => {
        throw new Error("postgres://hyperdrive.internal/leaked");
      })
    });

    try {
      const response = await harness.routes
        .get("/api/enterprise/access-control/reviews/:id/complete")
        ?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "access_review_completion_unavailable",
        requestId: "req_access_review_completion_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(consoleError).toHaveBeenCalledTimes(1);
      const logEntry = JSON.parse(String(consoleError.mock.calls[0]?.[0]));
      expect(logEntry).toEqual({
        error: "access_review_completion_write_model_failed",
        errorType: "Error",
        requestId: "req_access_review_completion_routes",
        service: serviceName
      });
      expect(JSON.stringify(logEntry)).not.toContain("postgres://");
    } finally {
      consoleError.mockRestore();
    }
  });
});
