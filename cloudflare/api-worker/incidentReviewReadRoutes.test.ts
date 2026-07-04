import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerIncidentReviewReadRoutes,
  type WorkerIncidentReviewReadAuthorizationError,
  type WorkerIncidentReviewReadRoutesConfig,
  type WorkerIncidentReviewReadRoutesContext
} from "./incidentReviewReadRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-04T18:30:00.000Z");

function incidentReviewReadConfig(
  overrides: Partial<WorkerIncidentReviewReadRoutesConfig> = {}
): WorkerIncidentReviewReadRoutesConfig {
  return {
    incidentQueueReadModelEnabled: true,
    reviewTaskQueueReadModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerIncidentReviewReadRoutesConfig;
  env?: WorkerIncidentReviewReadRoutesContext<WorkerIncidentReviewReadRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerIncidentReviewReadRoutesContext<WorkerIncidentReviewReadRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? incidentReviewReadConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/incidents", {
      headers: {
        "X-Digentra-Tenant-Id": "tenant_northview"
      }
    });

  function getContextValue(key: "config"): WorkerIncidentReviewReadRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerIncidentReviewReadRoutesConfig | string {
    return key === "config" ? config : "req_incident_review_read_routes";
  }

  const context: WorkerIncidentReviewReadRoutesContext<WorkerIncidentReviewReadRoutesConfig> = {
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
      get(
        path: string,
        handler: (
          c: WorkerIncidentReviewReadRoutesContext<WorkerIncidentReviewReadRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerIncidentReviewReadRoutes<
    WorkerIncidentReviewReadRoutesConfig,
    TestDependencies
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerIncidentReviewReadRoutes<
    WorkerIncidentReviewReadRoutesConfig,
    TestDependencies
  >>[1] = {
    dependencies,
    isAuthorizationError: () => undefined,
    now: () => fixedNow,
    readEnterpriseIncidentQueue: vi.fn(async () => [{ id: "incident_001" }]),
    readReviewTaskQueue: vi.fn(async () => [{ id: "review_task_001" }]),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerIncidentReviewReadRoutes<
    WorkerIncidentReviewReadRoutesConfig,
    TestDependencies
  >(harness.app, options);

  return options;
}

describe("Worker incident and review read routes", () => {
  it("fails closed when incident queue reads are disabled", async () => {
    const readEnterpriseIncidentQueue = vi.fn();
    const harness = createRouteHarness({
      config: incidentReviewReadConfig({
        incidentQueueReadModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, { readEnterpriseIncidentQueue });

    const response = await harness.routes.get("/api/enterprise/incidents")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_incident_queue_read_model_route_disabled",
      success: false
    });
    expect(readEnterpriseIncidentQueue).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before review task queue reads", async () => {
    const readReviewTaskQueue = vi.fn();
    const harness = createRouteHarness({
      env: {},
      request: new Request("https://api.digentra.example/api/enterprise/review-tasks", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      })
    });
    registerHarnessRoutes(harness, { readReviewTaskQueue });

    const response = await harness.routes
      .get("/api/enterprise/review-tasks")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(readReviewTaskQueue).not.toHaveBeenCalled();
  });

  it("requires a validated tenant header before incident reads", async () => {
    const readEnterpriseIncidentQueue = vi.fn();
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/incidents")
    });
    registerHarnessRoutes(harness, { readEnterpriseIncidentQueue });

    const response = await harness.routes.get("/api/enterprise/incidents")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(readEnterpriseIncidentQueue).not.toHaveBeenCalled();
  });

  it("returns incident queues from the delegated reader", async () => {
    const readEnterpriseIncidentQueue = vi.fn(async () => [{ id: "incident_002" }]);
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, { readEnterpriseIncidentQueue });

    const response = await harness.routes.get("/api/enterprise/incidents")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      queue: [{ id: "incident_002" }],
      success: true
    });
    expect(readEnterpriseIncidentQueue).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: incidentReviewReadConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("returns review task queues from the delegated reader", async () => {
    const readReviewTaskQueue = vi.fn(async () => [{ id: "review_task_002" }]);
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/review-tasks", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      })
    });
    const options = registerHarnessRoutes(harness, { readReviewTaskQueue });

    const response = await harness.routes
      .get("/api/enterprise/review-tasks")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      queue: [{ id: "review_task_002" }],
      success: true
    });
    expect(readReviewTaskQueue).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: incidentReviewReadConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const authorizationError: WorkerIncidentReviewReadAuthorizationError = {
      code: "enterprise_session_required",
      status: 401
    };
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      isAuthorizationError: () => authorizationError,
      readEnterpriseIncidentQueue: vi.fn(async () => {
        throw new Error("simulated incident failure");
      })
    });

    const response = await harness.routes.get("/api/enterprise/incidents")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(401);
    expect(body).toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("simulated incident failure");
  });
});
