import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerRosterSyncJobWriteRoutes,
  type WorkerRosterSyncJobWriteAuthorizationError,
  type WorkerRosterSyncJobWriteRoutesConfig,
  type WorkerRosterSyncJobWriteRoutesContext
} from "./rosterSyncJobWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestRosterSyncJobInput = {
  frequency: "daily" | "weekly";
  id?: string;
  provider: "clever" | "classlink";
};

type TestRosterSyncJob = {
  frequency: "daily" | "weekly";
  id: string;
  provider: "clever" | "classlink";
  status: "scheduled" | "paused";
};

type TestEnterpriseSnapshot = {
  rosterSyncJobs: Array<{
    id: string;
  }>;
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerRosterSyncJobWriteAuthorizationError["status"];

  constructor(status: WorkerRosterSyncJobWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const routePath = "/api/enterprise/roster/sync-jobs";
const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-06T16:45:00.000Z");

function rosterSyncJobConfig(
  overrides: Partial<WorkerRosterSyncJobWriteRoutesConfig> = {}
): WorkerRosterSyncJobWriteRoutesConfig {
  return {
    rosterSyncJobWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function rosterSyncJobInput(overrides: Partial<TestRosterSyncJobInput> = {}): TestRosterSyncJobInput {
  return {
    frequency: "daily",
    provider: "clever",
    ...overrides
  };
}

function rosterSyncJob(): TestRosterSyncJob {
  return {
    frequency: "daily",
    id: "roster_sync_job_clever_daily",
    provider: "clever",
    status: "scheduled"
  };
}

function enterpriseSnapshot(): TestEnterpriseSnapshot {
  return {
    rosterSyncJobs: [
      {
        id: "roster_sync_job_clever_daily"
      }
    ]
  };
}

function rosterSyncJobRequest(headers: Record<string, string> = {}) {
  return new Request("https://api.digentra.example/api/enterprise/roster/sync-jobs", {
    body: JSON.stringify(rosterSyncJobInput()),
    headers: {
      "Content-Type": "application/json",
      "X-Digentra-Tenant-Id": "tenant_northview",
      ...headers
    },
    method: "POST"
  });
}

function createRouteHarness(input: {
  config?: WorkerRosterSyncJobWriteRoutesConfig;
  env?: WorkerRosterSyncJobWriteRoutesContext<WorkerRosterSyncJobWriteRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerRosterSyncJobWriteRoutesContext<WorkerRosterSyncJobWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? rosterSyncJobConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request = input.request ?? rosterSyncJobRequest();

  function getContextValue(key: "config"): WorkerRosterSyncJobWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerRosterSyncJobWriteRoutesConfig | string {
    return key === "config" ? config : "req_roster_sync_job_routes";
  }

  const context: WorkerRosterSyncJobWriteRoutesContext<
    WorkerRosterSyncJobWriteRoutesConfig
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
          c: WorkerRosterSyncJobWriteRoutesContext<WorkerRosterSyncJobWriteRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerRosterSyncJobWriteRoutes<
    WorkerRosterSyncJobWriteRoutesConfig,
    TestDependencies,
    TestRosterSyncJobInput,
    TestRosterSyncJob,
    TestEnterpriseSnapshot
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerRosterSyncJobWriteRoutes<
    WorkerRosterSyncJobWriteRoutesConfig,
    TestDependencies,
    TestRosterSyncJobInput,
    TestRosterSyncJob,
    TestEnterpriseSnapshot
  >>[1] = {
    dependencies,
    inputFromRequest: vi.fn(async () => rosterSyncJobInput()),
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
    serviceName,
    upsertRosterSyncJob: vi.fn(async () => rosterSyncJob())
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerRosterSyncJobWriteRoutes<
    WorkerRosterSyncJobWriteRoutesConfig,
    TestDependencies,
    TestRosterSyncJobInput,
    TestRosterSyncJob,
    TestEnterpriseSnapshot
  >(harness.app, options);

  return options;
}

describe("Worker roster sync job write route", () => {
  it("fails closed when roster sync job writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const upsertRosterSyncJob = vi.fn();
    const harness = createRouteHarness({
      config: rosterSyncJobConfig({
        rosterSyncJobWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      readEnterpriseSnapshot,
      upsertRosterSyncJob
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_roster_sync_job_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(upsertRosterSyncJob).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing sync job bodies", async () => {
    const inputFromRequest = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const upsertRosterSyncJob = vi.fn();
    const harness = createRouteHarness({
      config: rosterSyncJobConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      readEnterpriseSnapshot,
      upsertRosterSyncJob
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(upsertRosterSyncJob).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing sync job bodies", async () => {
    const inputFromRequest = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const upsertRosterSyncJob = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      readEnterpriseSnapshot,
      upsertRosterSyncJob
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
    expect(upsertRosterSyncJob).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing sync job bodies", async () => {
    const inputFromRequest = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const upsertRosterSyncJob = vi.fn();
    const harness = createRouteHarness({
      request: rosterSyncJobRequest({
        "X-Digentra-Tenant-Id": ""
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      readEnterpriseSnapshot,
      upsertRosterSyncJob
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(upsertRosterSyncJob).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("creates roster sync jobs and hydrates the enterprise snapshot", async () => {
    const parsedBody = rosterSyncJobInput();
    const syncJob = rosterSyncJob();
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      inputFromRequest: vi.fn(async () => parsedBody),
      readEnterpriseSnapshot: vi.fn(async () => enterpriseSnapshot()),
      upsertRosterSyncJob: vi.fn(async () => syncJob)
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(201);
    expect(body).toEqual({
      snapshot: enterpriseSnapshot(),
      success: true,
      syncJob
    });
    expect(options.inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(options.upsertRosterSyncJob).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: rosterSyncJobConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: parsedBody,
      requestId: "req_roster_sync_job_routes",
      tenantExternalKey: "tenant_northview"
    });
    expect(options.readEnterpriseSnapshot).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: rosterSyncJobConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      dependencies: options.dependencies,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("returns 200 when updating an existing roster sync job", async () => {
    const parsedBody = rosterSyncJobInput({
      id: "roster_sync_job_clever_daily"
    });
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      inputFromRequest: vi.fn(async () => parsedBody)
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      snapshot: enterpriseSnapshot(),
      success: true,
      syncJob: rosterSyncJob()
    });
  });

  it("preserves delegated authorization errors", async () => {
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      readEnterpriseSnapshot,
      upsertRosterSyncJob: vi.fn(async () => {
        throw new TestRouteError(409, "roster_sync_job_policy_gate_blocked");
      })
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(409);
    expect(body).toEqual({
      error: "roster_sync_job_policy_gate_blocked",
      success: false
    });
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("redacts unexpected sync job write failures", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      readEnterpriseSnapshot,
      upsertRosterSyncJob: vi.fn(async () => {
        throw new Error("postgres://should-not-leak");
      })
    });

    try {
      const response = await harness.routes.get(routePath)?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "roster_sync_job_unavailable",
        requestId: "req_roster_sync_job_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
      expect(consoleError).toHaveBeenCalledWith(
        JSON.stringify({
          error: "roster_sync_job_write_model_failed",
          errorType: "Error",
          requestId: "req_roster_sync_job_routes",
          service: serviceName
        })
      );
    } finally {
      consoleError.mockRestore();
    }
  });
});
