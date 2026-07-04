import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerLmsSyncRetryWriteRoutes,
  type WorkerLmsSyncRetryWriteAuthorizationError,
  type WorkerLmsSyncRetryWriteRoutesConfig,
  type WorkerLmsSyncRetryWriteRoutesContext
} from "./lmsSyncRetryWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestLmsSyncRetryRequestBody = {
  integrationId?: string;
};

type TestLmsSyncRetryResult = {
  assignment: {
    id: string;
  };
  lmsSyncRun: {
    id: string;
    status: "completed" | "failed";
  };
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerLmsSyncRetryWriteAuthorizationError["status"];

  constructor(status: WorkerLmsSyncRetryWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T22:15:00.000Z");

function lmsSyncRetryWriteConfig(
  overrides: Partial<WorkerLmsSyncRetryWriteRoutesConfig> = {}
): WorkerLmsSyncRetryWriteRoutesConfig {
  return {
    lmsSyncRetryWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function requestBody(): TestLmsSyncRetryRequestBody {
  return {
    integrationId: "lms_canvas_001"
  };
}

function lmsSyncRetryResult(): TestLmsSyncRetryResult {
  return {
    assignment: {
      id: "assignment_lms_sync_001"
    },
    lmsSyncRun: {
      id: "lms_sync_run_retry_001",
      status: "completed"
    }
  };
}

function createRouteHarness(input: {
  config?: WorkerLmsSyncRetryWriteRoutesConfig;
  env?: WorkerLmsSyncRetryWriteRoutesContext<WorkerLmsSyncRetryWriteRoutesConfig>["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerLmsSyncRetryWriteRoutesContext<WorkerLmsSyncRetryWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? lmsSyncRetryWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const params = input.params ?? {
    id: "lms_sync_run_retry_001"
  };
  const request =
    input.request ??
    new Request(
      "https://api.digentra.example/api/enterprise/lms-sync-runs/lms_sync_run_retry_001/retry",
      {
        body: JSON.stringify(requestBody()),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }
    );

  function getContextValue(key: "config"): WorkerLmsSyncRetryWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerLmsSyncRetryWriteRoutesConfig | string {
    return key === "config" ? config : "req_lms_sync_retry_routes";
  }

  const context: WorkerLmsSyncRetryWriteRoutesContext<WorkerLmsSyncRetryWriteRoutesConfig> = {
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
          c: WorkerLmsSyncRetryWriteRoutesContext<WorkerLmsSyncRetryWriteRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerLmsSyncRetryWriteRoutes<
    WorkerLmsSyncRetryWriteRoutesConfig,
    TestDependencies,
    TestLmsSyncRetryRequestBody,
    TestLmsSyncRetryResult
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerLmsSyncRetryWriteRoutes<
    WorkerLmsSyncRetryWriteRoutesConfig,
    TestDependencies,
    TestLmsSyncRetryRequestBody,
    TestLmsSyncRetryResult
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
    retryLmsSyncRun: vi.fn(async () => lmsSyncRetryResult()),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerLmsSyncRetryWriteRoutes<
    WorkerLmsSyncRetryWriteRoutesConfig,
    TestDependencies,
    TestLmsSyncRetryRequestBody,
    TestLmsSyncRetryResult
  >(harness.app, options);

  return options;
}

describe("Worker LMS sync retry write route", () => {
  it("fails closed when LMS sync retry writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const retryLmsSyncRun = vi.fn();
    const harness = createRouteHarness({
      config: lmsSyncRetryWriteConfig({
        lmsSyncRetryWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      retryLmsSyncRun
    });

    const response = await harness.routes
      .get("/api/enterprise/lms-sync-runs/:id/retry")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_lms_sync_retry_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(retryLmsSyncRun).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing retry bodies", async () => {
    const inputFromRequest = vi.fn();
    const retryLmsSyncRun = vi.fn();
    const harness = createRouteHarness({
      config: lmsSyncRetryWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      retryLmsSyncRun
    });

    const response = await harness.routes
      .get("/api/enterprise/lms-sync-runs/:id/retry")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(retryLmsSyncRun).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing retry bodies", async () => {
    const inputFromRequest = vi.fn();
    const retryLmsSyncRun = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      retryLmsSyncRun
    });

    const response = await harness.routes
      .get("/api/enterprise/lms-sync-runs/:id/retry")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(retryLmsSyncRun).not.toHaveBeenCalled();
  });

  it("requires tenant headers before parsing retry bodies", async () => {
    const inputFromRequest = vi.fn();
    const retryLmsSyncRun = vi.fn();
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/lms-sync-runs/lms_sync_run_retry_001/retry",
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
      retryLmsSyncRun
    });

    const response = await harness.routes
      .get("/api/enterprise/lms-sync-runs/:id/retry")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(retryLmsSyncRun).not.toHaveBeenCalled();
  });

  it("passes sanitized run ids and parsed retry bodies to the delegated writer", async () => {
    const parsedBody = requestBody();
    const pathParam = vi.fn(() => "lms_sync_run_retry_clean");
    const inputFromRequest = vi.fn(async () => parsedBody);
    const retryLmsSyncRun = vi.fn(async () => lmsSyncRetryResult());
    const harness = createRouteHarness({
      params: {
        id: " lms_sync_run_retry_clean "
      }
    });
    const options = registerHarnessRoutes(harness, {
      inputFromRequest,
      pathParam,
      retryLmsSyncRun
    });

    const response = await harness.routes
      .get("/api/enterprise/lms-sync-runs/:id/retry")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: lmsSyncRetryResult(),
      success: true
    });
    expect(pathParam).toHaveBeenCalledWith(" lms_sync_run_retry_clean ");
    expect(inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(retryLmsSyncRun).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: lmsSyncRetryWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: parsedBody,
      requestId: "req_lms_sync_retry_routes",
      runId: "lms_sync_run_retry_clean",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      retryLmsSyncRun: vi.fn(async () => {
        throw new TestRouteError(404, "lms_sync_run_not_found");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/lms-sync-runs/:id/retry")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(404);
    expect(body).toEqual({
      error: "lms_sync_run_not_found",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("TestRouteError");
  });

  it("redacts unexpected LMS sync retry failures", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      retryLmsSyncRun: vi.fn(async () => {
        throw new Error("postgres://secret-internal-host");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/lms-sync-runs/:id/retry")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "lms_sync_retry_unavailable",
      requestId: "req_lms_sync_retry_routes",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://secret-internal-host");
    expect(consoleError).toHaveBeenCalledWith(
      JSON.stringify({
        error: "lms_sync_retry_write_model_failed",
        errorType: "Error",
        requestId: "req_lms_sync_retry_routes",
        service: serviceName
      })
    );

    consoleError.mockRestore();
  });
});
