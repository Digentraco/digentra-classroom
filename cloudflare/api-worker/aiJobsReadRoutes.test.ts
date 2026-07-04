import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerAiJobsReadRoutes,
  type WorkerAiJobsReadAuthorizationError,
  type WorkerAiJobsReadRoutesConfig,
  type WorkerAiJobsReadRoutesContext
} from "./aiJobsReadRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-04T19:15:00.000Z");

function aiJobsReadConfig(overrides: Partial<WorkerAiJobsReadRoutesConfig> = {}): WorkerAiJobsReadRoutesConfig {
  return {
    aiJobsReadModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerAiJobsReadRoutesConfig;
  env?: WorkerAiJobsReadRoutesContext<WorkerAiJobsReadRoutesConfig>["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (c: WorkerAiJobsReadRoutesContext<WorkerAiJobsReadRoutesConfig>) => Response | Promise<Response>
  >();
  const config = input.config ?? aiJobsReadConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const params = input.params ?? {};
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/ai/jobs?limit=5", {
      headers: {
        "X-Digentra-Tenant-Id": "tenant_northview"
      }
    });

  function getContextValue(key: "config"): WorkerAiJobsReadRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(key: "config" | "requestId"): WorkerAiJobsReadRoutesConfig | string {
    return key === "config" ? config : "req_ai_jobs_read_routes";
  }

  const context: WorkerAiJobsReadRoutesContext<WorkerAiJobsReadRoutesConfig> = {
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
      get(
        path: string,
        handler: (c: WorkerAiJobsReadRoutesContext<WorkerAiJobsReadRoutesConfig>) => Response | Promise<Response>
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
  overrides: Partial<Parameters<typeof registerWorkerAiJobsReadRoutes<
    WorkerAiJobsReadRoutesConfig,
    TestDependencies
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerAiJobsReadRoutes<
    WorkerAiJobsReadRoutesConfig,
    TestDependencies
  >>[1] = {
    dependencies,
    isAuthorizationError: () => undefined,
    jobsLimitFromRequest: vi.fn(() => 5),
    now: () => fixedNow,
    pathParam: vi.fn((value) => value ?? ""),
    readAiGenerationJob: vi.fn(async () => ({ id: "ai_job_001" })),
    readAiGenerationJobs: vi.fn(async () => [{ id: "ai_job_001" }]),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerAiJobsReadRoutes<WorkerAiJobsReadRoutesConfig, TestDependencies>(
    harness.app,
    options
  );

  return options;
}

describe("Worker AI jobs read routes", () => {
  it("fails closed when AI jobs reads are disabled", async () => {
    const readAiGenerationJobs = vi.fn();
    const harness = createRouteHarness({
      config: aiJobsReadConfig({
        aiJobsReadModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, { readAiGenerationJobs });

    const response = await harness.routes.get("/api/enterprise/ai/jobs")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_ai_jobs_read_model_route_disabled",
      success: false
    });
    expect(readAiGenerationJobs).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before AI job detail reads", async () => {
    const readAiGenerationJob = vi.fn();
    const harness = createRouteHarness({
      env: {},
      params: {
        id: "ai_job_001"
      },
      request: new Request("https://api.digentra.example/api/enterprise/ai/jobs/ai_job_001", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      })
    });
    registerHarnessRoutes(harness, { readAiGenerationJob });

    const response = await harness.routes.get("/api/enterprise/ai/jobs/:id")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(readAiGenerationJob).not.toHaveBeenCalled();
  });

  it("passes list limits through the existing parser dependency", async () => {
    const jobsLimitFromRequest = vi.fn(() => 2);
    const readAiGenerationJobs = vi.fn(async () => [{ id: "ai_job_002" }]);
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/ai/jobs?limit=2", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      })
    });
    const options = registerHarnessRoutes(harness, {
      jobsLimitFromRequest,
      readAiGenerationJobs
    });

    const response = await harness.routes.get("/api/enterprise/ai/jobs")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      jobs: [{ id: "ai_job_002" }],
      success: true
    });
    expect(jobsLimitFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(readAiGenerationJobs).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: aiJobsReadConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      limit: 2,
      now: fixedNow,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("passes sanitized job ids through the existing path param dependency", async () => {
    const pathParam = vi.fn(() => "ai_job_clean");
    const readAiGenerationJob = vi.fn(async () => ({ id: "ai_job_clean" }));
    const harness = createRouteHarness({
      params: {
        id: " ai_job_clean "
      },
      request: new Request("https://api.digentra.example/api/enterprise/ai/jobs/ai_job_clean", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      })
    });
    const options = registerHarnessRoutes(harness, {
      pathParam,
      readAiGenerationJob
    });

    const response = await harness.routes.get("/api/enterprise/ai/jobs/:id")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      job: {
        id: "ai_job_clean"
      },
      success: true
    });
    expect(pathParam).toHaveBeenCalledWith(" ai_job_clean ");
    expect(readAiGenerationJob).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: aiJobsReadConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      jobId: "ai_job_clean",
      now: fixedNow,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const authorizationError: WorkerAiJobsReadAuthorizationError = {
      code: "enterprise_session_required",
      status: 401
    };
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      isAuthorizationError: () => authorizationError,
      readAiGenerationJobs: vi.fn(async () => {
        throw new Error("simulated ai jobs failure");
      })
    });

    const response = await harness.routes.get("/api/enterprise/ai/jobs")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(401);
    expect(body).toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("simulated ai jobs failure");
  });
});
