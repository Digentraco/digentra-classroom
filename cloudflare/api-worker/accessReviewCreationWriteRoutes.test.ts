import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerAccessReviewCreationWriteRoutes,
  type WorkerAccessReviewCreationWriteAuthorizationError,
  type WorkerAccessReviewCreationWriteRoutesConfig,
  type WorkerAccessReviewCreationWriteRoutesContext
} from "./accessReviewCreationWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestAccessReviewCreationInput = {
  periodEnd?: string;
  periodStart?: string;
};

type TestAccessReview = {
  createdAt: string;
  id: string;
  periodEnd: string;
  periodStart: string;
  reviewerName: string;
  status: "open";
  tenantId: string;
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerAccessReviewCreationWriteAuthorizationError["status"];

  constructor(status: WorkerAccessReviewCreationWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const routePath = "/api/enterprise/access-control/reviews";
const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-06T14:20:00.000Z");

function accessReviewCreationWriteConfig(
  overrides: Partial<WorkerAccessReviewCreationWriteRoutesConfig> = {}
): WorkerAccessReviewCreationWriteRoutesConfig {
  return {
    accessReviewCreationWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function accessReviewCreationInput(): TestAccessReviewCreationInput {
  return {
    periodEnd: "2026-07-01T00:00:00.000Z",
    periodStart: "2026-06-01T00:00:00.000Z"
  };
}

function accessReview(): TestAccessReview {
  return {
    createdAt: "2026-07-06T14:20:00.000Z",
    id: "access_review_q3",
    periodEnd: "2026-07-01T00:00:00.000Z",
    periodStart: "2026-06-01T00:00:00.000Z",
    reviewerName: "Security Owner",
    status: "open",
    tenantId: "tenant_northview"
  };
}

function accessReviewCreationRequest(headers: Record<string, string> = {}) {
  return new Request("https://api.digentra.example/api/enterprise/access-control/reviews", {
    body: JSON.stringify(accessReviewCreationInput()),
    headers: {
      "Content-Type": "application/json",
      "X-Digentra-Tenant-Id": "tenant_northview",
      ...headers
    },
    method: "POST"
  });
}

function createRouteHarness(input: {
  config?: WorkerAccessReviewCreationWriteRoutesConfig;
  env?: WorkerAccessReviewCreationWriteRoutesContext<
    WorkerAccessReviewCreationWriteRoutesConfig
  >["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerAccessReviewCreationWriteRoutesContext<
        WorkerAccessReviewCreationWriteRoutesConfig
      >
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? accessReviewCreationWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request = input.request ?? accessReviewCreationRequest();

  function getContextValue(key: "config"): WorkerAccessReviewCreationWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerAccessReviewCreationWriteRoutesConfig | string {
    return key === "config" ? config : "req_access_review_creation_routes";
  }

  const context: WorkerAccessReviewCreationWriteRoutesContext<
    WorkerAccessReviewCreationWriteRoutesConfig
  > = {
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
          c: WorkerAccessReviewCreationWriteRoutesContext<
            WorkerAccessReviewCreationWriteRoutesConfig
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
  overrides: Partial<Parameters<typeof registerWorkerAccessReviewCreationWriteRoutes<
    WorkerAccessReviewCreationWriteRoutesConfig,
    TestDependencies,
    TestAccessReviewCreationInput,
    TestAccessReview
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerAccessReviewCreationWriteRoutes<
    WorkerAccessReviewCreationWriteRoutesConfig,
    TestDependencies,
    TestAccessReviewCreationInput,
    TestAccessReview
  >>[1] = {
    createAccessReview: vi.fn(async () => accessReview()),
    dependencies,
    inputFromRequest: vi.fn(async () => accessReviewCreationInput()),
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

  registerWorkerAccessReviewCreationWriteRoutes<
    WorkerAccessReviewCreationWriteRoutesConfig,
    TestDependencies,
    TestAccessReviewCreationInput,
    TestAccessReview
  >(harness.app, options);

  return options;
}

describe("Worker access review creation write route", () => {
  it("fails closed when access review creation writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const createAccessReview = vi.fn();
    const harness = createRouteHarness({
      config: accessReviewCreationWriteConfig({
        accessReviewCreationWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createAccessReview,
      inputFromRequest
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_access_review_creation_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createAccessReview).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing access review bodies", async () => {
    const inputFromRequest = vi.fn();
    const createAccessReview = vi.fn();
    const harness = createRouteHarness({
      config: accessReviewCreationWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createAccessReview,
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
    expect(createAccessReview).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing access review bodies", async () => {
    const inputFromRequest = vi.fn();
    const createAccessReview = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      createAccessReview,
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
    expect(createAccessReview).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing access review bodies", async () => {
    const inputFromRequest = vi.fn();
    const createAccessReview = vi.fn();
    const harness = createRouteHarness({
      request: accessReviewCreationRequest({
        "X-Digentra-Tenant-Id": ""
      })
    });
    registerHarnessRoutes(harness, {
      createAccessReview,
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
    expect(createAccessReview).not.toHaveBeenCalled();
  });

  it("delegates access review creation to the PostgreSQL write model", async () => {
    const requestBody = accessReviewCreationInput();
    const inputFromRequest = vi.fn(async () => requestBody);
    const createAccessReview = vi.fn(async () => accessReview());
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      createAccessReview,
      inputFromRequest
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(201);
    expect(body).toEqual({
      result: {
        review: accessReview()
      },
      success: true
    });
    expect(inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(createAccessReview).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: harness.context.get("config"),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody,
      requestId: "req_access_review_creation_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves parser authorization errors", async () => {
    const createAccessReview = vi.fn();
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      createAccessReview,
      inputFromRequest: vi.fn(async () => {
        throw new TestRouteError(400, "invalid_request_body");
      })
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_request_body",
      success: false
    });
    expect(createAccessReview).not.toHaveBeenCalled();
  });

  it("preserves delegated access review creation authorization errors", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      createAccessReview: vi.fn(async () => {
        throw new TestRouteError(403, "enterprise_permission_denied");
      })
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "enterprise_permission_denied",
      success: false
    });
  });

  it("redacts unexpected access review creation failures", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      createAccessReview: vi.fn(async () => {
        throw new Error("postgres://hyperdrive.internal/leaked");
      })
    });

    try {
      const response = await harness.routes.get(routePath)?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "access_review_creation_unavailable",
        requestId: "req_access_review_creation_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(consoleError).toHaveBeenCalledTimes(1);
      const logEntry = JSON.parse(String(consoleError.mock.calls[0]?.[0]));
      expect(logEntry).toEqual({
        error: "access_review_creation_write_model_failed",
        errorType: "Error",
        requestId: "req_access_review_creation_routes",
        service: serviceName
      });
      expect(JSON.stringify(logEntry)).not.toContain("postgres://");
    } finally {
      consoleError.mockRestore();
    }
  });
});
