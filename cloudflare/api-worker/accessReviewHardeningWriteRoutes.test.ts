import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerAccessReviewHardeningWriteRoutes,
  type WorkerAccessReviewHardeningWriteAuthorizationError,
  type WorkerAccessReviewHardeningWriteRoutesConfig,
  type WorkerAccessReviewHardeningWriteRoutesContext
} from "./accessReviewHardeningWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestAccessReviewHardeningInput = {
  completionNote?: string;
  periodEnd?: string;
  periodStart?: string;
};

type TestAccessReviewHardeningResult = {
  completedReview: boolean;
  createdReview: boolean;
  procurementReadiness: {
    status: "ready" | "needs_attention";
  };
  review: {
    id: string;
    status: "completed";
  };
  trustEvidence: {
    status: "ready" | "needs_attention";
  };
};

type TestEnterpriseSnapshot = {
  accessReviews: {
    id: string;
  }[];
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerAccessReviewHardeningWriteAuthorizationError["status"];

  constructor(status: WorkerAccessReviewHardeningWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const routePath = "/api/enterprise/security/access-review-hardening";
const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-06T15:10:00.000Z");

function hardeningConfig(
  overrides: Partial<WorkerAccessReviewHardeningWriteRoutesConfig> = {}
): WorkerAccessReviewHardeningWriteRoutesConfig {
  return {
    accessReviewHardeningWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function hardeningInput(): TestAccessReviewHardeningInput {
  return {
    completionNote: "Readiness review completed.",
    periodEnd: "2026-07-01T00:00:00.000Z",
    periodStart: "2026-06-01T00:00:00.000Z"
  };
}

function hardeningResult(): TestAccessReviewHardeningResult {
  return {
    completedReview: true,
    createdReview: true,
    procurementReadiness: {
      status: "ready"
    },
    review: {
      id: "access_review_q3",
      status: "completed"
    },
    trustEvidence: {
      status: "ready"
    }
  };
}

function enterpriseSnapshot(): TestEnterpriseSnapshot {
  return {
    accessReviews: [
      {
        id: "access_review_q3"
      }
    ]
  };
}

function hardeningRequest(headers: Record<string, string> = {}) {
  return new Request("https://api.digentra.example/api/enterprise/security/access-review-hardening", {
    body: JSON.stringify(hardeningInput()),
    headers: {
      "Content-Type": "application/json",
      "X-Digentra-Tenant-Id": "tenant_northview",
      ...headers
    },
    method: "POST"
  });
}

function createRouteHarness(input: {
  config?: WorkerAccessReviewHardeningWriteRoutesConfig;
  env?: WorkerAccessReviewHardeningWriteRoutesContext<
    WorkerAccessReviewHardeningWriteRoutesConfig
  >["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerAccessReviewHardeningWriteRoutesContext<
        WorkerAccessReviewHardeningWriteRoutesConfig
      >
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? hardeningConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request = input.request ?? hardeningRequest();

  function getContextValue(key: "config"): WorkerAccessReviewHardeningWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerAccessReviewHardeningWriteRoutesConfig | string {
    return key === "config" ? config : "req_access_review_hardening_routes";
  }

  const context: WorkerAccessReviewHardeningWriteRoutesContext<
    WorkerAccessReviewHardeningWriteRoutesConfig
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
          c: WorkerAccessReviewHardeningWriteRoutesContext<
            WorkerAccessReviewHardeningWriteRoutesConfig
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
  overrides: Partial<Parameters<typeof registerWorkerAccessReviewHardeningWriteRoutes<
    WorkerAccessReviewHardeningWriteRoutesConfig,
    TestDependencies,
    TestAccessReviewHardeningInput,
    TestAccessReviewHardeningResult,
    TestEnterpriseSnapshot
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerAccessReviewHardeningWriteRoutes<
    WorkerAccessReviewHardeningWriteRoutesConfig,
    TestDependencies,
    TestAccessReviewHardeningInput,
    TestAccessReviewHardeningResult,
    TestEnterpriseSnapshot
  >>[1] = {
    dependencies,
    hardenAccessReviewReadiness: vi.fn(async () => hardeningResult()),
    inputFromRequest: vi.fn(async () => hardeningInput()),
    isAuthorizationError: (error) =>
      error instanceof TestRouteError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined,
    now: () => fixedNow,
    readEnterpriseSnapshot: vi.fn(async () => enterpriseSnapshot()),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerAccessReviewHardeningWriteRoutes<
    WorkerAccessReviewHardeningWriteRoutesConfig,
    TestDependencies,
    TestAccessReviewHardeningInput,
    TestAccessReviewHardeningResult,
    TestEnterpriseSnapshot
  >(harness.app, options);

  return options;
}

describe("Worker access review hardening write route", () => {
  it("fails closed when access review hardening writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const hardenAccessReviewReadiness = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      config: hardeningConfig({
        accessReviewHardeningWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      hardenAccessReviewReadiness,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_access_review_hardening_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(hardenAccessReviewReadiness).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing hardening bodies", async () => {
    const inputFromRequest = vi.fn();
    const hardenAccessReviewReadiness = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      config: hardeningConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      hardenAccessReviewReadiness,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(hardenAccessReviewReadiness).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing hardening bodies", async () => {
    const inputFromRequest = vi.fn();
    const hardenAccessReviewReadiness = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      hardenAccessReviewReadiness,
      inputFromRequest,
      readEnterpriseSnapshot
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
    expect(hardenAccessReviewReadiness).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing hardening bodies", async () => {
    const inputFromRequest = vi.fn();
    const hardenAccessReviewReadiness = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      request: hardeningRequest({
        "X-Digentra-Tenant-Id": ""
      })
    });
    registerHarnessRoutes(harness, {
      hardenAccessReviewReadiness,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(hardenAccessReviewReadiness).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("hardens access review readiness and hydrates the enterprise snapshot", async () => {
    const parsedBody = hardeningInput();
    const inputFromRequest = vi.fn(async () => parsedBody);
    const result = hardeningResult();
    const hardenAccessReviewReadiness = vi.fn(async () => result);
    const readEnterpriseSnapshot = vi.fn(async () => enterpriseSnapshot());
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      hardenAccessReviewReadiness,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      ...result,
      snapshot: enterpriseSnapshot(),
      success: true
    });
    expect(inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(hardenAccessReviewReadiness).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: hardeningConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: parsedBody,
      requestId: "req_access_review_hardening_routes",
      tenantExternalKey: "tenant_northview"
    });
    expect(readEnterpriseSnapshot).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: hardeningConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      dependencies: options.dependencies,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
  });

  it("preserves delegated authorization errors", async () => {
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      hardenAccessReviewReadiness: vi.fn(async () => {
        throw new TestRouteError(403, "enterprise_permission_denied");
      }),
      readEnterpriseSnapshot
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "enterprise_permission_denied",
      success: false
    });
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("redacts unexpected hardening failures from responses", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      hardenAccessReviewReadiness: vi.fn(async () => {
        throw new Error("postgres://fixture-user:fixture-password@db.invalid");
      }),
      readEnterpriseSnapshot
    });

    try {
      const response = await harness.routes.get(routePath)?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "access_review_hardening_unavailable",
        requestId: "req_access_review_hardening_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
      expect(consoleError).toHaveBeenCalledWith(
        expect.stringContaining('"error":"access_review_hardening_write_model_failed"')
      );
      expect(consoleError.mock.calls.flat().join(" ")).not.toContain("postgres://");
    } finally {
      consoleError.mockRestore();
    }
  });
});
