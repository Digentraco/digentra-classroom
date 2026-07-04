import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerLaunchWorkOrderSlaReviewWriteRoutes,
  type WorkerLaunchWorkOrderSlaReviewWriteAuthorizationError,
  type WorkerLaunchWorkOrderSlaReviewWriteRoutesConfig,
  type WorkerLaunchWorkOrderSlaReviewWriteRoutesContext
} from "./launchWorkOrderSlaReviewWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestLaunchWorkOrderSlaReviewInput = {
  dryRun?: boolean;
  organizationUnitId?: string;
  reviewWindowHours?: number;
  statuses?: string[];
};

type TestLaunchWorkOrderSlaReviewResult = {
  breachedCount: number;
  dueSoonCount: number;
  reviewedCount: number;
  workOrders: Array<{
    id: string;
    slaStatus: string;
  }>;
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerLaunchWorkOrderSlaReviewWriteAuthorizationError["status"];

  constructor(status: WorkerLaunchWorkOrderSlaReviewWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-06T08:15:00.000Z");

function launchWorkOrderSlaReviewWriteConfig(
  overrides: Partial<WorkerLaunchWorkOrderSlaReviewWriteRoutesConfig> = {}
): WorkerLaunchWorkOrderSlaReviewWriteRoutesConfig {
  return {
    launchWorkOrderSlaReviewWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function launchWorkOrderSlaReviewInput(): TestLaunchWorkOrderSlaReviewInput {
  return {
    dryRun: false,
    organizationUnitId: "ou_high_school",
    reviewWindowHours: 24,
    statuses: ["open", "in_progress", "blocked"]
  };
}

function launchWorkOrderSlaReviewResult(): TestLaunchWorkOrderSlaReviewResult {
  return {
    breachedCount: 1,
    dueSoonCount: 2,
    reviewedCount: 5,
    workOrders: [
      {
        id: "launch_work_order_001",
        slaStatus: "breached"
      }
    ]
  };
}

function createRouteHarness(input: {
  config?: WorkerLaunchWorkOrderSlaReviewWriteRoutesConfig;
  env?: WorkerLaunchWorkOrderSlaReviewWriteRoutesContext<WorkerLaunchWorkOrderSlaReviewWriteRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerLaunchWorkOrderSlaReviewWriteRoutesContext<WorkerLaunchWorkOrderSlaReviewWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? launchWorkOrderSlaReviewWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/launch-work-orders/sla-review", {
      body: JSON.stringify(launchWorkOrderSlaReviewInput()),
      headers: {
        "Content-Type": "application/json",
        "X-Digentra-Tenant-Id": "tenant_northview"
      },
      method: "POST"
    });

  function getContextValue(key: "config"): WorkerLaunchWorkOrderSlaReviewWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerLaunchWorkOrderSlaReviewWriteRoutesConfig | string {
    return key === "config" ? config : "req_launch_work_order_sla_review_routes";
  }

  const context: WorkerLaunchWorkOrderSlaReviewWriteRoutesContext<WorkerLaunchWorkOrderSlaReviewWriteRoutesConfig> = {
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
          c: WorkerLaunchWorkOrderSlaReviewWriteRoutesContext<WorkerLaunchWorkOrderSlaReviewWriteRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerLaunchWorkOrderSlaReviewWriteRoutes<
    WorkerLaunchWorkOrderSlaReviewWriteRoutesConfig,
    TestDependencies,
    TestLaunchWorkOrderSlaReviewInput,
    TestLaunchWorkOrderSlaReviewResult
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerLaunchWorkOrderSlaReviewWriteRoutes<
    WorkerLaunchWorkOrderSlaReviewWriteRoutesConfig,
    TestDependencies,
    TestLaunchWorkOrderSlaReviewInput,
    TestLaunchWorkOrderSlaReviewResult
  >>[1] = {
    dependencies,
    inputFromRequest: vi.fn(async () => launchWorkOrderSlaReviewInput()),
    isAuthorizationError: (error) =>
      error instanceof TestRouteError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined,
    now: () => fixedNow,
    reviewLaunchWorkOrderSla: vi.fn(async () => launchWorkOrderSlaReviewResult()),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerLaunchWorkOrderSlaReviewWriteRoutes<
    WorkerLaunchWorkOrderSlaReviewWriteRoutesConfig,
    TestDependencies,
    TestLaunchWorkOrderSlaReviewInput,
    TestLaunchWorkOrderSlaReviewResult
  >(harness.app, options);

  return options;
}

describe("Worker launch work-order SLA review write route", () => {
  it("fails closed when launch work-order SLA review writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const reviewLaunchWorkOrderSla = vi.fn();
    const harness = createRouteHarness({
      config: launchWorkOrderSlaReviewWriteConfig({
        launchWorkOrderSlaReviewWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      reviewLaunchWorkOrderSla
    });

    const response = await harness.routes
      .get("/api/enterprise/launch-work-orders/sla-review")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_launch_work_order_sla_review_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(reviewLaunchWorkOrderSla).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing launch work-order SLA review bodies", async () => {
    const inputFromRequest = vi.fn();
    const reviewLaunchWorkOrderSla = vi.fn();
    const harness = createRouteHarness({
      config: launchWorkOrderSlaReviewWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      reviewLaunchWorkOrderSla
    });

    const response = await harness.routes
      .get("/api/enterprise/launch-work-orders/sla-review")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(reviewLaunchWorkOrderSla).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing launch work-order SLA review bodies", async () => {
    const inputFromRequest = vi.fn();
    const reviewLaunchWorkOrderSla = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      reviewLaunchWorkOrderSla
    });

    const response = await harness.routes
      .get("/api/enterprise/launch-work-orders/sla-review")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(reviewLaunchWorkOrderSla).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing launch work-order SLA review bodies", async () => {
    const inputFromRequest = vi.fn();
    const reviewLaunchWorkOrderSla = vi.fn();
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/launch-work-orders/sla-review", {
        body: JSON.stringify(launchWorkOrderSlaReviewInput()),
        headers: {
          "Content-Type": "application/json"
        },
        method: "POST"
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      reviewLaunchWorkOrderSla
    });

    const response = await harness.routes
      .get("/api/enterprise/launch-work-orders/sla-review")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(reviewLaunchWorkOrderSla).not.toHaveBeenCalled();
  });

  it("delegates authorized launch work-order SLA review writes to the PostgreSQL write model", async () => {
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness);

    const response = await harness.routes
      .get("/api/enterprise/launch-work-orders/sla-review")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: launchWorkOrderSlaReviewResult(),
      success: true
    });
    expect(options.inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(options.reviewLaunchWorkOrderSla).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: harness.context.get("config"),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: launchWorkOrderSlaReviewInput(),
      requestId: "req_launch_work_order_sla_review_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated launch work-order SLA review authorization errors", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      reviewLaunchWorkOrderSla: vi.fn(async () => {
        throw new TestRouteError(403, "permission_denied");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/launch-work-orders/sla-review")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "permission_denied",
      success: false
    });
  });

  it("redacts unexpected launch work-order SLA review failures", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      reviewLaunchWorkOrderSla: vi.fn(async () => {
        throw new Error("postgres://hyperdrive.internal/leaked");
      })
    });

    try {
      const response = await harness.routes
        .get("/api/enterprise/launch-work-orders/sla-review")
        ?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "launch_work_order_sla_review_unavailable",
        requestId: "req_launch_work_order_sla_review_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(consoleError).toHaveBeenCalledTimes(1);
      const logEntry = JSON.parse(String(consoleError.mock.calls[0]?.[0]));
      expect(logEntry).toEqual({
        error: "launch_work_order_sla_review_write_model_failed",
        errorType: "Error",
        requestId: "req_launch_work_order_sla_review_routes",
        service: serviceName
      });
      expect(JSON.stringify(logEntry)).not.toContain("postgres://");
    } finally {
      consoleError.mockRestore();
    }
  });
});
