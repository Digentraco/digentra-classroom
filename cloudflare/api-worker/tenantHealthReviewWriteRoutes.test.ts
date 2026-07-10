import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerTenantHealthReviewWriteRoutes,
  type WorkerTenantHealthReviewWriteAuthorizationError,
  type WorkerTenantHealthReviewWriteRoutesConfig,
  type WorkerTenantHealthReviewWriteRoutesContext
} from "./tenantHealthReviewWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestTenantHealthReviewResult = {
  adminNotification?: {
    id: string;
    title: string;
  };
  tenantHealth: {
    status: "healthy" | "watch" | "at_risk";
  };
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerTenantHealthReviewWriteAuthorizationError["status"];

  constructor(
    status: WorkerTenantHealthReviewWriteAuthorizationError["status"],
    code: string
  ) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const routePath = "/api/enterprise/customer-success/health-review";
const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T11:05:00.000Z");

function tenantHealthReviewWriteConfig(
  overrides: Partial<WorkerTenantHealthReviewWriteRoutesConfig> = {}
): WorkerTenantHealthReviewWriteRoutesConfig {
  return {
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    tenantHealthReviewWriteModelEnabled: true,
    ...overrides
  };
}

function reviewResult(): TestTenantHealthReviewResult {
  return {
    adminNotification: {
      id: "admin_notification_tenant_health_review",
      title: "Tenant health review queued"
    },
    tenantHealth: {
      status: "watch"
    }
  };
}

function createRouteHarness(input: {
  config?: WorkerTenantHealthReviewWriteRoutesConfig;
  env?: WorkerTenantHealthReviewWriteRoutesContext<
    WorkerTenantHealthReviewWriteRoutesConfig
  >["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerTenantHealthReviewWriteRoutesContext<
        WorkerTenantHealthReviewWriteRoutesConfig
      >
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? tenantHealthReviewWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/customer-success/health-review", {
      headers: {
        "Content-Type": "application/json",
        "X-Digentra-Tenant-Id": "tenant_northview"
      },
      method: "POST"
    });

  function getContextValue(key: "config"): WorkerTenantHealthReviewWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerTenantHealthReviewWriteRoutesConfig | string {
    return key === "config" ? config : "req_tenant_health_review_routes";
  }

  const context: WorkerTenantHealthReviewWriteRoutesContext<
    WorkerTenantHealthReviewWriteRoutesConfig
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
          c: WorkerTenantHealthReviewWriteRoutesContext<
            WorkerTenantHealthReviewWriteRoutesConfig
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
  overrides: Partial<Parameters<typeof registerWorkerTenantHealthReviewWriteRoutes<
    WorkerTenantHealthReviewWriteRoutesConfig,
    TestDependencies,
    TestTenantHealthReviewResult
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerTenantHealthReviewWriteRoutes<
    WorkerTenantHealthReviewWriteRoutesConfig,
    TestDependencies,
    TestTenantHealthReviewResult
  >>[1] = {
    dependencies,
    emptyInputFromRequest: vi.fn(async () => ({})),
    isAuthorizationError: (error) =>
      error instanceof TestRouteError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined,
    now: () => fixedNow,
    reviewTenantHealth: vi.fn(async () => reviewResult()),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerTenantHealthReviewWriteRoutes<
    WorkerTenantHealthReviewWriteRoutesConfig,
    TestDependencies,
    TestTenantHealthReviewResult
  >(harness.app, options);

  return options;
}

describe("Worker tenant health review write route", () => {
  it("fails closed when tenant health review writes are disabled", async () => {
    const emptyInputFromRequest = vi.fn();
    const reviewTenantHealth = vi.fn();
    const harness = createRouteHarness({
      config: tenantHealthReviewWriteConfig({
        tenantHealthReviewWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      emptyInputFromRequest,
      reviewTenantHealth
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_tenant_health_review_write_model_route_disabled",
      success: false
    });
    expect(emptyInputFromRequest).not.toHaveBeenCalled();
    expect(reviewTenantHealth).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing review bodies", async () => {
    const emptyInputFromRequest = vi.fn();
    const reviewTenantHealth = vi.fn();
    const harness = createRouteHarness({
      config: tenantHealthReviewWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      emptyInputFromRequest,
      reviewTenantHealth
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(emptyInputFromRequest).not.toHaveBeenCalled();
    expect(reviewTenantHealth).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing review bodies", async () => {
    const emptyInputFromRequest = vi.fn();
    const reviewTenantHealth = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      emptyInputFromRequest,
      reviewTenantHealth
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(emptyInputFromRequest).not.toHaveBeenCalled();
    expect(reviewTenantHealth).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing review bodies", async () => {
    const emptyInputFromRequest = vi.fn();
    const reviewTenantHealth = vi.fn();
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/customer-success/health-review",
        {
          headers: {
            "Content-Type": "application/json"
          },
          method: "POST"
        }
      )
    });
    registerHarnessRoutes(harness, {
      emptyInputFromRequest,
      reviewTenantHealth
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(emptyInputFromRequest).not.toHaveBeenCalled();
    expect(reviewTenantHealth).not.toHaveBeenCalled();
  });

  it("parses empty review bodies before delegating tenant health review", async () => {
    const emptyInputFromRequest = vi.fn(async () => ({}));
    const reviewTenantHealth = vi.fn(async () => reviewResult());
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      emptyInputFromRequest,
      reviewTenantHealth
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: reviewResult(),
      success: true
    });
    expect(emptyInputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(reviewTenantHealth).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: tenantHealthReviewWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestId: "req_tenant_health_review_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      reviewTenantHealth: vi.fn(async () => {
        throw new TestRouteError(403, "enterprise_permission_required");
      })
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "enterprise_permission_required",
      success: false
    });
  });

  it("redacts unexpected review failures from responses", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      reviewTenantHealth: vi.fn(async () => {
        throw new Error("postgres://fixture-user:fixture-password@db.invalid");
      })
    });

    try {
      const response = await harness.routes.get(routePath)?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "tenant_health_review_unavailable",
        requestId: "req_tenant_health_review_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(consoleError).toHaveBeenCalledWith(
        expect.stringContaining('"error":"tenant_health_review_write_model_failed"')
      );
      expect(consoleError.mock.calls.flat().join(" ")).not.toContain("postgres://");
    } finally {
      consoleError.mockRestore();
    }
  });
});
