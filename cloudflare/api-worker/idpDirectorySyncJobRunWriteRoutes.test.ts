import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerIdpDirectorySyncJobRunWriteRoutes,
  type WorkerIdpDirectorySyncJobRunWriteAuthorizationError,
  type WorkerIdpDirectorySyncJobRunWriteRoutesConfig,
  type WorkerIdpDirectorySyncJobRunWriteRoutesContext
} from "./idpDirectorySyncJobRunWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestRunInput = {
  jobId: string;
  trigger?: "manual" | "scheduled";
};

type TestIdpDirectoryEvent = {
  id: string;
  jobId: string;
  status: "completed" | "processing";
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
  idpDirectorySyncJobs: TestIdpDirectoryJob[];
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerIdpDirectorySyncJobRunWriteAuthorizationError["status"];

  constructor(status: WorkerIdpDirectorySyncJobRunWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const routePath = "/api/enterprise/security/idp-directory-sync/jobs/:jobId/run";
const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T17:20:00.000Z");

function jobRunConfig(
  overrides: Partial<WorkerIdpDirectorySyncJobRunWriteRoutesConfig> = {}
): WorkerIdpDirectorySyncJobRunWriteRoutesConfig {
  return {
    idpDirectorySyncJobRunWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function runInput(): TestRunInput {
  return {
    jobId: "idp_sync_job_google_workspace_daily",
    trigger: "manual"
  };
}

function idpEvent(status: TestIdpDirectoryEvent["status"] = "completed"): TestIdpDirectoryEvent {
  return {
    id: "idp_event_google_workspace_manual",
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
    id: "idp_sync_run_google_workspace_manual",
    status
  };
}

function enterpriseSnapshot(): TestEnterpriseSnapshot {
  return {
    idpDirectorySyncJobs: [idpJob()]
  };
}

function jobRunRequest(headers: Record<string, string> = {}) {
  return new Request(
    "https://api.digentra.example/api/enterprise/security/idp-directory-sync/jobs/idp_sync_job_google_workspace_daily/run",
    {
      body: JSON.stringify({ trigger: "manual" }),
      headers: {
        "Content-Type": "application/json",
        "X-Digentra-Tenant-Id": "tenant_northview",
        ...headers
      },
      method: "POST"
    }
  );
}

function createRouteHarness(input: {
  config?: WorkerIdpDirectorySyncJobRunWriteRoutesConfig;
  env?: WorkerIdpDirectorySyncJobRunWriteRoutesContext<
    WorkerIdpDirectorySyncJobRunWriteRoutesConfig
  >["env"];
  jobIdParam?: string;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerIdpDirectorySyncJobRunWriteRoutesContext<
        WorkerIdpDirectorySyncJobRunWriteRoutesConfig
      >
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? jobRunConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request = input.request ?? jobRunRequest();
  const jobIdParam = input.jobIdParam ?? "idp_sync_job_google_workspace_daily";

  function getContextValue(key: "config"): WorkerIdpDirectorySyncJobRunWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerIdpDirectorySyncJobRunWriteRoutesConfig | string {
    return key === "config" ? config : "req_idp_directory_sync_job_run_routes";
  }

  const context: WorkerIdpDirectorySyncJobRunWriteRoutesContext<
    WorkerIdpDirectorySyncJobRunWriteRoutesConfig
  > = {
    env,
    req: {
      param(key: "jobId") {
        if (key !== "jobId") {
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
          c: WorkerIdpDirectorySyncJobRunWriteRoutesContext<
            WorkerIdpDirectorySyncJobRunWriteRoutesConfig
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
  overrides: Partial<Parameters<typeof registerWorkerIdpDirectorySyncJobRunWriteRoutes<
    WorkerIdpDirectorySyncJobRunWriteRoutesConfig,
    TestDependencies,
    TestRunInput,
    TestEnterpriseSnapshot,
    TestIdpDirectoryEvent,
    TestIdpDirectoryJob,
    TestIdpDirectorySyncRun
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerIdpDirectorySyncJobRunWriteRoutes<
    WorkerIdpDirectorySyncJobRunWriteRoutesConfig,
    TestDependencies,
    TestRunInput,
    TestEnterpriseSnapshot,
    TestIdpDirectoryEvent,
    TestIdpDirectoryJob,
    TestIdpDirectorySyncRun
  >>[1] = {
    dependencies,
    inputFromRequest: vi.fn(async () => runInput()),
    isAuthorizationError: (error) =>
      error instanceof TestRouteError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined,
    now: () => fixedNow,
    readEnterpriseSnapshot: vi.fn(async () => enterpriseSnapshot()),
    runIdpDirectorySyncJob: vi.fn(async () => ({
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

  registerWorkerIdpDirectorySyncJobRunWriteRoutes<
    WorkerIdpDirectorySyncJobRunWriteRoutesConfig,
    TestDependencies,
    TestRunInput,
    TestEnterpriseSnapshot,
    TestIdpDirectoryEvent,
    TestIdpDirectoryJob,
    TestIdpDirectorySyncRun
  >(harness.app, options);

  return options;
}

describe("Worker IdP directory sync job run write route", () => {
  it("fails closed when IdP directory sync job runs are disabled", async () => {
    const inputFromRequest = vi.fn();
    const runIdpDirectorySyncJob = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      config: jobRunConfig({
        idpDirectorySyncJobRunWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      readEnterpriseSnapshot,
      runIdpDirectorySyncJob
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_idp_directory_sync_job_run_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(runIdpDirectorySyncJob).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing run bodies", async () => {
    const inputFromRequest = vi.fn();
    const runIdpDirectorySyncJob = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      config: jobRunConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      readEnterpriseSnapshot,
      runIdpDirectorySyncJob
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(runIdpDirectorySyncJob).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing run bodies", async () => {
    const inputFromRequest = vi.fn();
    const runIdpDirectorySyncJob = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      readEnterpriseSnapshot,
      runIdpDirectorySyncJob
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
    expect(runIdpDirectorySyncJob).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing run bodies", async () => {
    const inputFromRequest = vi.fn();
    const runIdpDirectorySyncJob = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      request: jobRunRequest({
        "X-Digentra-Tenant-Id": ""
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      readEnterpriseSnapshot,
      runIdpDirectorySyncJob
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(runIdpDirectorySyncJob).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("runs the delegated IdP directory sync job and returns completed run evidence", async () => {
    const parsedBody = runInput();
    const inputFromRequest = vi.fn(async () => parsedBody);
    const result = {
      event: idpEvent("completed"),
      job: idpJob(),
      syncRun: syncRun("completed")
    };
    const runIdpDirectorySyncJob = vi.fn(async () => result);
    const readEnterpriseSnapshot = vi.fn(async () => enterpriseSnapshot());
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      inputFromRequest,
      readEnterpriseSnapshot,
      runIdpDirectorySyncJob
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(201);
    expect(body).toEqual({
      event: result.event,
      job: result.job,
      snapshot: enterpriseSnapshot(),
      success: true,
      syncRun: result.syncRun
    });
    expect(inputFromRequest).toHaveBeenCalledWith(
      harness.context.req.raw,
      "idp_sync_job_google_workspace_daily"
    );
    expect(runIdpDirectorySyncJob).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: jobRunConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: parsedBody,
      requestId: "req_idp_directory_sync_job_run_routes",
      tenantExternalKey: "tenant_northview"
    });
    expect(readEnterpriseSnapshot).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: jobRunConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      dependencies: options.dependencies,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
  });

  it("returns ok while the delegated IdP directory sync job run is still running", async () => {
    const result = {
      event: idpEvent("processing"),
      job: idpJob(),
      syncRun: syncRun("running")
    };
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      runIdpDirectorySyncJob: vi.fn(async () => result)
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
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
      runIdpDirectorySyncJob: vi.fn(async () => {
        throw new TestRouteError(409, "idp_directory_sync_job_paused");
      })
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(409);
    expect(body).toEqual({
      error: "idp_directory_sync_job_paused",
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
      runIdpDirectorySyncJob: vi.fn(async () => {
        throw new Error("postgres://fixture-user:fixture-password@db.invalid");
      })
    });

    try {
      const response = await harness.routes.get(routePath)?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "idp_directory_sync_job_run_unavailable",
        requestId: "req_idp_directory_sync_job_run_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
      expect(consoleError).toHaveBeenCalledWith(
        expect.stringContaining('"error":"idp_directory_sync_job_run_write_model_failed"')
      );
      expect(consoleError.mock.calls.flat().join(" ")).not.toContain("postgres://");
    } finally {
      consoleError.mockRestore();
    }
  });
});
