import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerAssignmentLmsSyncWriteRoutes,
  type WorkerAssignmentLmsSyncWriteAuthorizationError,
  type WorkerAssignmentLmsSyncWriteRoutesConfig,
  type WorkerAssignmentLmsSyncWriteRoutesContext
} from "./assignmentLmsSyncWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestAssignmentLmsSyncRequestBody = {
  integrationId: string;
};

type TestAssignmentLmsSyncResult = {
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
  readonly status: WorkerAssignmentLmsSyncWriteAuthorizationError["status"];

  constructor(status: WorkerAssignmentLmsSyncWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T21:45:00.000Z");

function assignmentLmsSyncWriteConfig(
  overrides: Partial<WorkerAssignmentLmsSyncWriteRoutesConfig> = {}
): WorkerAssignmentLmsSyncWriteRoutesConfig {
  return {
    assignmentLmsSyncWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function requestBody(): TestAssignmentLmsSyncRequestBody {
  return {
    integrationId: "lms_canvas_001"
  };
}

function assignmentLmsSyncResult(): TestAssignmentLmsSyncResult {
  return {
    assignment: {
      id: "assignment_lms_sync_001"
    },
    lmsSyncRun: {
      id: "lms_sync_run_001",
      status: "completed"
    }
  };
}

function createRouteHarness(input: {
  config?: WorkerAssignmentLmsSyncWriteRoutesConfig;
  env?: WorkerAssignmentLmsSyncWriteRoutesContext<
    WorkerAssignmentLmsSyncWriteRoutesConfig
  >["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerAssignmentLmsSyncWriteRoutesContext<WorkerAssignmentLmsSyncWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? assignmentLmsSyncWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const params = input.params ?? {
    id: "assignment_lms_sync_001"
  };
  const request =
    input.request ??
    new Request(
      "https://api.digentra.example/api/enterprise/assignments/assignment_lms_sync_001/lms-sync",
      {
        body: JSON.stringify(requestBody()),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }
    );

  function getContextValue(key: "config"): WorkerAssignmentLmsSyncWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerAssignmentLmsSyncWriteRoutesConfig | string {
    return key === "config" ? config : "req_assignment_lms_sync_routes";
  }

  const context: WorkerAssignmentLmsSyncWriteRoutesContext<
    WorkerAssignmentLmsSyncWriteRoutesConfig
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
          c: WorkerAssignmentLmsSyncWriteRoutesContext<WorkerAssignmentLmsSyncWriteRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerAssignmentLmsSyncWriteRoutes<
    WorkerAssignmentLmsSyncWriteRoutesConfig,
    TestDependencies,
    TestAssignmentLmsSyncRequestBody,
    TestAssignmentLmsSyncResult
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerAssignmentLmsSyncWriteRoutes<
    WorkerAssignmentLmsSyncWriteRoutesConfig,
    TestDependencies,
    TestAssignmentLmsSyncRequestBody,
    TestAssignmentLmsSyncResult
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
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName,
    syncAssignmentToLms: vi.fn(async () => assignmentLmsSyncResult())
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerAssignmentLmsSyncWriteRoutes<
    WorkerAssignmentLmsSyncWriteRoutesConfig,
    TestDependencies,
    TestAssignmentLmsSyncRequestBody,
    TestAssignmentLmsSyncResult
  >(harness.app, options);

  return options;
}

describe("Worker assignment LMS sync write route", () => {
  it("fails closed when assignment LMS sync writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const syncAssignmentToLms = vi.fn();
    const harness = createRouteHarness({
      config: assignmentLmsSyncWriteConfig({
        assignmentLmsSyncWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      syncAssignmentToLms
    });

    const response = await harness.routes
      .get("/api/enterprise/assignments/:id/lms-sync")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_assignment_lms_sync_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(syncAssignmentToLms).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing LMS sync bodies", async () => {
    const inputFromRequest = vi.fn();
    const syncAssignmentToLms = vi.fn();
    const harness = createRouteHarness({
      config: assignmentLmsSyncWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      syncAssignmentToLms
    });

    const response = await harness.routes
      .get("/api/enterprise/assignments/:id/lms-sync")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(syncAssignmentToLms).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing LMS sync bodies", async () => {
    const inputFromRequest = vi.fn();
    const syncAssignmentToLms = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      syncAssignmentToLms
    });

    const response = await harness.routes
      .get("/api/enterprise/assignments/:id/lms-sync")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(syncAssignmentToLms).not.toHaveBeenCalled();
  });

  it("requires tenant headers before parsing LMS sync bodies", async () => {
    const inputFromRequest = vi.fn();
    const syncAssignmentToLms = vi.fn();
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/assignments/assignment_lms_sync_001/lms-sync",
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
      syncAssignmentToLms
    });

    const response = await harness.routes
      .get("/api/enterprise/assignments/:id/lms-sync")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(syncAssignmentToLms).not.toHaveBeenCalled();
  });

  it("passes sanitized assignment ids and parsed LMS sync bodies to the delegated writer", async () => {
    const parsedBody = requestBody();
    const pathParam = vi.fn(() => "assignment_lms_sync_clean");
    const inputFromRequest = vi.fn(async () => parsedBody);
    const syncAssignmentToLms = vi.fn(async () => assignmentLmsSyncResult());
    const harness = createRouteHarness({
      params: {
        id: " assignment_lms_sync_clean "
      }
    });
    const options = registerHarnessRoutes(harness, {
      inputFromRequest,
      pathParam,
      syncAssignmentToLms
    });

    const response = await harness.routes
      .get("/api/enterprise/assignments/:id/lms-sync")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: assignmentLmsSyncResult(),
      success: true
    });
    expect(pathParam).toHaveBeenCalledWith(" assignment_lms_sync_clean ");
    expect(inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(syncAssignmentToLms).toHaveBeenCalledWith({
      assignmentId: "assignment_lms_sync_clean",
      audience: "digentra-classroom-api",
      config: assignmentLmsSyncWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: parsedBody,
      requestId: "req_assignment_lms_sync_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      syncAssignmentToLms: vi.fn(async () => {
        throw new TestRouteError(404, "lms_integration_not_found");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/assignments/:id/lms-sync")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(404);
    expect(body).toEqual({
      error: "lms_integration_not_found",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("TestRouteError");
  });

  it("redacts unexpected assignment LMS sync failures", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      syncAssignmentToLms: vi.fn(async () => {
        throw new Error("postgres://secret-internal-host");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/assignments/:id/lms-sync")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "assignment_lms_sync_unavailable",
      requestId: "req_assignment_lms_sync_routes",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://secret-internal-host");
    expect(consoleError).toHaveBeenCalledWith(
      JSON.stringify({
        error: "assignment_lms_sync_write_model_failed",
        errorType: "Error",
        requestId: "req_assignment_lms_sync_routes",
        service: serviceName
      })
    );

    consoleError.mockRestore();
  });
});
