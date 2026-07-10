import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerIdpDirectoryEventRetryWriteRoutes,
  type WorkerIdpDirectoryEventRetryWriteAuthorizationError,
  type WorkerIdpDirectoryEventRetryWriteRoutesConfig,
  type WorkerIdpDirectoryEventRetryWriteRoutesContext
} from "./idpDirectoryEventRetryWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestRetryInput = {
  eventId: string;
};

type TestIdpDirectoryEvent = {
  id: string;
  jobId: string;
  status: "completed" | "failed" | "processing";
};

type TestIdpDirectoryJob = {
  id: string;
  providerName: string;
  status: "scheduled" | "running";
};

type TestIdpDirectorySyncRun = {
  id: string;
  status: "completed" | "running";
};

type TestEnterpriseSnapshot = {
  idpDirectoryEvents: TestIdpDirectoryEvent[];
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerIdpDirectoryEventRetryWriteAuthorizationError["status"];

  constructor(status: WorkerIdpDirectoryEventRetryWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const routePath = "/api/enterprise/security/idp-directory-sync/events/:eventId/retry";
const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T16:15:00.000Z");

function eventRetryConfig(
  overrides: Partial<WorkerIdpDirectoryEventRetryWriteRoutesConfig> = {}
): WorkerIdpDirectoryEventRetryWriteRoutesConfig {
  return {
    idpDirectoryEventRetryWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function retryInput(): TestRetryInput {
  return {
    eventId: "idp_event_google_workspace_retry"
  };
}

function idpEvent(status: TestIdpDirectoryEvent["status"] = "completed"): TestIdpDirectoryEvent {
  return {
    id: "idp_event_google_workspace_retry",
    jobId: "idp_sync_job_google_workspace_daily",
    status
  };
}

function idpJob(): TestIdpDirectoryJob {
  return {
    id: "idp_sync_job_google_workspace_daily",
    providerName: "Google Workspace",
    status: "scheduled"
  };
}

function syncRun(status: TestIdpDirectorySyncRun["status"] = "completed"): TestIdpDirectorySyncRun {
  return {
    id: "idp_sync_run_google_workspace_retry",
    status
  };
}

function enterpriseSnapshot(): TestEnterpriseSnapshot {
  return {
    idpDirectoryEvents: [idpEvent()]
  };
}

function eventRetryRequest(headers: Record<string, string> = {}) {
  return new Request(
    "https://api.digentra.example/api/enterprise/security/idp-directory-sync/events/idp_event_google_workspace_retry/retry",
    {
      headers: {
        "X-Digentra-Tenant-Id": "tenant_northview",
        ...headers
      },
      method: "POST"
    }
  );
}

function createRouteHarness(input: {
  config?: WorkerIdpDirectoryEventRetryWriteRoutesConfig;
  env?: WorkerIdpDirectoryEventRetryWriteRoutesContext<
    WorkerIdpDirectoryEventRetryWriteRoutesConfig
  >["env"];
  eventIdParam?: string;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerIdpDirectoryEventRetryWriteRoutesContext<
        WorkerIdpDirectoryEventRetryWriteRoutesConfig
      >
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? eventRetryConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request = input.request ?? eventRetryRequest();
  const eventIdParam = input.eventIdParam ?? "idp_event_google_workspace_retry";

  function getContextValue(key: "config"): WorkerIdpDirectoryEventRetryWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerIdpDirectoryEventRetryWriteRoutesConfig | string {
    return key === "config" ? config : "req_idp_directory_event_retry_routes";
  }

  const context: WorkerIdpDirectoryEventRetryWriteRoutesContext<
    WorkerIdpDirectoryEventRetryWriteRoutesConfig
  > = {
    env,
    req: {
      param(key: "eventId") {
        if (key !== "eventId") {
          throw new Error(`Unexpected route param: ${key}`);
        }

        return eventIdParam;
      },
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
          c: WorkerIdpDirectoryEventRetryWriteRoutesContext<
            WorkerIdpDirectoryEventRetryWriteRoutesConfig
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
  overrides: Partial<Parameters<typeof registerWorkerIdpDirectoryEventRetryWriteRoutes<
    WorkerIdpDirectoryEventRetryWriteRoutesConfig,
    TestDependencies,
    TestRetryInput,
    TestEnterpriseSnapshot,
    TestIdpDirectoryEvent,
    TestIdpDirectoryJob,
    TestIdpDirectorySyncRun
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerIdpDirectoryEventRetryWriteRoutes<
    WorkerIdpDirectoryEventRetryWriteRoutesConfig,
    TestDependencies,
    TestRetryInput,
    TestEnterpriseSnapshot,
    TestIdpDirectoryEvent,
    TestIdpDirectoryJob,
    TestIdpDirectorySyncRun
  >>[1] = {
    dependencies,
    inputFromEventIdParam: vi.fn(() => retryInput()),
    isAuthorizationError: (error) =>
      error instanceof TestRouteError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined,
    now: () => fixedNow,
    readEnterpriseSnapshot: vi.fn(async () => enterpriseSnapshot()),
    runIdpDirectoryEventRetry: vi.fn(async () => ({
      event: idpEvent(),
      job: idpJob(),
      syncRun: syncRun()
    })),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerIdpDirectoryEventRetryWriteRoutes<
    WorkerIdpDirectoryEventRetryWriteRoutesConfig,
    TestDependencies,
    TestRetryInput,
    TestEnterpriseSnapshot,
    TestIdpDirectoryEvent,
    TestIdpDirectoryJob,
    TestIdpDirectorySyncRun
  >(harness.app, options);

  return options;
}

describe("Worker IdP directory event retry write route", () => {
  it("fails closed when IdP directory event retry writes are disabled", async () => {
    const inputFromEventIdParam = vi.fn();
    const runIdpDirectoryEventRetry = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      config: eventRetryConfig({
        idpDirectoryEventRetryWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromEventIdParam,
      readEnterpriseSnapshot,
      runIdpDirectoryEventRetry
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_idp_directory_event_retry_write_model_route_disabled",
      success: false
    });
    expect(inputFromEventIdParam).not.toHaveBeenCalled();
    expect(runIdpDirectoryEventRetry).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing path params", async () => {
    const inputFromEventIdParam = vi.fn();
    const runIdpDirectoryEventRetry = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      config: eventRetryConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromEventIdParam,
      readEnterpriseSnapshot,
      runIdpDirectoryEventRetry
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromEventIdParam).not.toHaveBeenCalled();
    expect(runIdpDirectoryEventRetry).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing path params", async () => {
    const inputFromEventIdParam = vi.fn();
    const runIdpDirectoryEventRetry = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      inputFromEventIdParam,
      readEnterpriseSnapshot,
      runIdpDirectoryEventRetry
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromEventIdParam).not.toHaveBeenCalled();
    expect(runIdpDirectoryEventRetry).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing path params", async () => {
    const inputFromEventIdParam = vi.fn();
    const runIdpDirectoryEventRetry = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      request: eventRetryRequest({
        "X-Digentra-Tenant-Id": ""
      })
    });
    registerHarnessRoutes(harness, {
      inputFromEventIdParam,
      readEnterpriseSnapshot,
      runIdpDirectoryEventRetry
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromEventIdParam).not.toHaveBeenCalled();
    expect(runIdpDirectoryEventRetry).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("runs the delegated IdP event retry and returns a completed event with snapshot", async () => {
    const parsedBody = retryInput();
    const inputFromEventIdParam = vi.fn(() => parsedBody);
    const result = {
      event: idpEvent("completed"),
      job: idpJob(),
      syncRun: syncRun("completed")
    };
    const runIdpDirectoryEventRetry = vi.fn(async () => result);
    const readEnterpriseSnapshot = vi.fn(async () => enterpriseSnapshot());
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      inputFromEventIdParam,
      readEnterpriseSnapshot,
      runIdpDirectoryEventRetry
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      event: result.event,
      job: result.job,
      snapshot: enterpriseSnapshot(),
      success: true,
      syncRun: result.syncRun
    });
    expect(inputFromEventIdParam).toHaveBeenCalledWith("idp_event_google_workspace_retry");
    expect(runIdpDirectoryEventRetry).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: eventRetryConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: parsedBody,
      requestId: "req_idp_directory_event_retry_routes",
      tenantExternalKey: "tenant_northview"
    });
    expect(readEnterpriseSnapshot).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: eventRetryConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      dependencies: options.dependencies,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
  });

  it("returns accepted while the retried IdP event is still processing", async () => {
    const result = {
      event: idpEvent("processing"),
      job: idpJob(),
      syncRun: syncRun("running")
    };
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      runIdpDirectoryEventRetry: vi.fn(async () => result)
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(202);
    expect(body).toMatchObject({
      event: result.event,
      job: result.job,
      success: true,
      syncRun: result.syncRun
    });
  });

  it("preserves delegated authorization errors", async () => {
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      readEnterpriseSnapshot,
      runIdpDirectoryEventRetry: vi.fn(async () => {
        throw new TestRouteError(404, "idp_directory_event_not_found");
      })
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(404);
    expect(body).toEqual({
      error: "idp_directory_event_not_found",
      success: false
    });
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("redacts unexpected event retry failures from responses", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      readEnterpriseSnapshot,
      runIdpDirectoryEventRetry: vi.fn(async () => {
        throw new Error("postgres://fixture-user:fixture-password@db.invalid");
      })
    });

    try {
      const response = await harness.routes.get(routePath)?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "idp_directory_event_retry_unavailable",
        requestId: "req_idp_directory_event_retry_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
      expect(consoleError).toHaveBeenCalledWith(
        expect.stringContaining('"error":"idp_directory_event_retry_write_model_failed"')
      );
      expect(consoleError.mock.calls.flat().join(" ")).not.toContain("postgres://");
    } finally {
      consoleError.mockRestore();
    }
  });
});
