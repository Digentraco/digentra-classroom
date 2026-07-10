import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerRosterSyncJobRunWriteRoutes,
  type WorkerRosterSyncJobRunWriteAuthorizationError,
  type WorkerRosterSyncJobRunWriteRoutesConfig,
  type WorkerRosterSyncJobRunWriteRoutesContext
} from "./rosterSyncJobRunWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestRosterImportRun = {
  id: string;
  mode: "apply";
  status: "applied" | "blocked";
};

type TestRosterSyncRun = {
  id: string;
  jobId: string;
  status: "completed" | "blocked";
};

type TestEnterpriseSnapshot = {
  rosterSyncRuns: {
    id: string;
  }[];
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerRosterSyncJobRunWriteAuthorizationError["status"];

  constructor(status: WorkerRosterSyncJobRunWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const routePath = "/api/enterprise/roster/sync-jobs/:id/run";
const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-06T17:35:00.000Z");

function rosterSyncJobRunConfig(
  overrides: Partial<WorkerRosterSyncJobRunWriteRoutesConfig> = {}
): WorkerRosterSyncJobRunWriteRoutesConfig {
  return {
    rosterSyncJobRunWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function importRun(): TestRosterImportRun {
  return {
    id: "roster_import_run_sis_daily",
    mode: "apply",
    status: "applied"
  };
}

function syncRun(): TestRosterSyncRun {
  return {
    id: "roster_sync_run_sis_daily",
    jobId: "roster_sync_job_sis_daily",
    status: "completed"
  };
}

function enterpriseSnapshot(): TestEnterpriseSnapshot {
  return {
    rosterSyncRuns: [
      {
        id: "roster_sync_run_sis_daily"
      }
    ]
  };
}

function rosterSyncJobRunRequest(headers: Record<string, string> = {}) {
  return new Request(
    "https://api.digentra.example/api/enterprise/roster/sync-jobs/roster_sync_job_sis_daily/run",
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
  config?: WorkerRosterSyncJobRunWriteRoutesConfig;
  env?: WorkerRosterSyncJobRunWriteRoutesContext<
    WorkerRosterSyncJobRunWriteRoutesConfig
  >["env"];
  jobIdParam?: string;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerRosterSyncJobRunWriteRoutesContext<
        WorkerRosterSyncJobRunWriteRoutesConfig
      >
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? rosterSyncJobRunConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const jobIdParam = input.jobIdParam ?? "roster_sync_job_sis_daily";
  const request = input.request ?? rosterSyncJobRunRequest();

  function getContextValue(key: "config"): WorkerRosterSyncJobRunWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerRosterSyncJobRunWriteRoutesConfig | string {
    return key === "config" ? config : "req_roster_sync_job_run_routes";
  }

  const context: WorkerRosterSyncJobRunWriteRoutesContext<
    WorkerRosterSyncJobRunWriteRoutesConfig
  > = {
    env,
    req: {
      param(key: "id") {
        if (key !== "id") {
          throw new Error(`Unexpected route param: ${key}`);
        }

        return jobIdParam;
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
          c: WorkerRosterSyncJobRunWriteRoutesContext<
            WorkerRosterSyncJobRunWriteRoutesConfig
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
  overrides: Partial<Parameters<typeof registerWorkerRosterSyncJobRunWriteRoutes<
    WorkerRosterSyncJobRunWriteRoutesConfig,
    TestDependencies,
    TestRosterImportRun,
    TestRosterSyncRun,
    TestEnterpriseSnapshot
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerRosterSyncJobRunWriteRoutes<
    WorkerRosterSyncJobRunWriteRoutesConfig,
    TestDependencies,
    TestRosterImportRun,
    TestRosterSyncRun,
    TestEnterpriseSnapshot
  >>[1] = {
    dependencies,
    inputFromRequest: vi.fn(async () => undefined),
    isAuthorizationError: (error) =>
      error instanceof TestRouteError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined,
    now: () => fixedNow,
    pathParam: vi.fn((value: string) => value),
    readEnterpriseSnapshot: vi.fn(async () => enterpriseSnapshot()),
    runRosterSyncJob: vi.fn(async () => ({
      importRun: importRun(),
      syncRun: syncRun()
    })),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerRosterSyncJobRunWriteRoutes<
    WorkerRosterSyncJobRunWriteRoutesConfig,
    TestDependencies,
    TestRosterImportRun,
    TestRosterSyncRun,
    TestEnterpriseSnapshot
  >(harness.app, options);

  return options;
}

describe("Worker roster sync job run write route", () => {
  it("fails closed when roster sync job runs are disabled", async () => {
    const inputFromRequest = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const runRosterSyncJob = vi.fn();
    const harness = createRouteHarness({
      config: rosterSyncJobRunConfig({
        rosterSyncJobRunWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      readEnterpriseSnapshot,
      runRosterSyncJob
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_roster_sync_job_run_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(runRosterSyncJob).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing run bodies", async () => {
    const inputFromRequest = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const runRosterSyncJob = vi.fn();
    const harness = createRouteHarness({
      config: rosterSyncJobRunConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      readEnterpriseSnapshot,
      runRosterSyncJob
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(runRosterSyncJob).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing run bodies", async () => {
    const inputFromRequest = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const runRosterSyncJob = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      readEnterpriseSnapshot,
      runRosterSyncJob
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
    expect(runRosterSyncJob).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing run bodies", async () => {
    const inputFromRequest = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const runRosterSyncJob = vi.fn();
    const harness = createRouteHarness({
      request: rosterSyncJobRunRequest({
        "X-Digentra-Tenant-Id": ""
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      readEnterpriseSnapshot,
      runRosterSyncJob
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(runRosterSyncJob).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("runs the delegated roster sync job and hydrates the enterprise snapshot", async () => {
    const inputFromRequest = vi.fn(async () => undefined);
    const pathParam = vi.fn((value: string) => `normalized_${value}`);
    const result = {
      importRun: importRun(),
      syncRun: syncRun()
    };
    const runRosterSyncJob = vi.fn(async () => result);
    const readEnterpriseSnapshot = vi.fn(async () => enterpriseSnapshot());
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      inputFromRequest,
      pathParam,
      readEnterpriseSnapshot,
      runRosterSyncJob
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      importRun: result.importRun,
      snapshot: enterpriseSnapshot(),
      success: true,
      syncRun: result.syncRun
    });
    expect(inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(pathParam).toHaveBeenCalledWith("roster_sync_job_sis_daily");
    expect(runRosterSyncJob).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: rosterSyncJobRunConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      jobId: "normalized_roster_sync_job_sis_daily",
      now: fixedNow,
      request: harness.context.req.raw,
      requestId: "req_roster_sync_job_run_routes",
      tenantExternalKey: "tenant_northview"
    });
    expect(readEnterpriseSnapshot).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: rosterSyncJobRunConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      dependencies: options.dependencies,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
  });

  it("preserves delegated path parameter authorization errors", async () => {
    const runRosterSyncJob = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      jobIdParam: "bad,job"
    });
    registerHarnessRoutes(harness, {
      pathParam: vi.fn(() => {
        throw new TestRouteError(400, "invalid_path_parameter");
      }),
      readEnterpriseSnapshot,
      runRosterSyncJob
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_path_parameter",
      success: false
    });
    expect(runRosterSyncJob).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("preserves delegated sync job run authorization errors", async () => {
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      readEnterpriseSnapshot,
      runRosterSyncJob: vi.fn(async () => {
        throw new TestRouteError(409, "roster_sync_job_paused");
      })
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(409);
    expect(body).toEqual({
      error: "roster_sync_job_paused",
      success: false
    });
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("redacts unexpected sync job run failures from responses", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      readEnterpriseSnapshot,
      runRosterSyncJob: vi.fn(async () => {
        throw new Error("postgres://fixture-user:fixture-password@db.invalid");
      })
    });

    try {
      const response = await harness.routes.get(routePath)?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "roster_sync_job_run_unavailable",
        requestId: "req_roster_sync_job_run_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
      expect(consoleError).toHaveBeenCalledWith(
        expect.stringContaining('"error":"roster_sync_job_run_write_model_failed"')
      );
      expect(consoleError.mock.calls.flat().join(" ")).not.toContain("postgres://");
    } finally {
      consoleError.mockRestore();
    }
  });
});
