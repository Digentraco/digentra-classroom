import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerDataRetentionRunWriteRoutes,
  type WorkerDataRetentionRunWriteAuthorizationError,
  type WorkerDataRetentionRunWriteRoutesConfig,
  type WorkerDataRetentionRunWriteRoutesContext
} from "./dataRetentionRunWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestDataRetentionRunInput = {
  mode: "apply" | "dry_run";
};

type TestDataRetentionRun = {
  id: string;
  mode: "apply" | "dry_run";
  status: "completed";
  tenantId: string;
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerDataRetentionRunWriteAuthorizationError["status"];

  constructor(status: WorkerDataRetentionRunWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-06T12:05:00.000Z");

function dataRetentionRunWriteConfig(
  overrides: Partial<WorkerDataRetentionRunWriteRoutesConfig> = {}
): WorkerDataRetentionRunWriteRoutesConfig {
  return {
    dataRetentionRunWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function dataRetentionRunInput(): TestDataRetentionRunInput {
  return {
    mode: "dry_run"
  };
}

function dataRetentionRun(): TestDataRetentionRun {
  return {
    id: "retention_001",
    mode: "dry_run",
    status: "completed",
    tenantId: "tenant_northview"
  };
}

function dataRetentionRunRequest(headers: Record<string, string> = {}) {
  return new Request("https://api.digentra.example/api/enterprise/data-governance/retention-runs", {
    body: JSON.stringify({
      mode: "dry_run"
    }),
    headers: {
      "Content-Type": "application/json",
      "X-Digentra-Tenant-Id": "tenant_northview",
      ...headers
    },
    method: "POST"
  });
}

function createRouteHarness(input: {
  config?: WorkerDataRetentionRunWriteRoutesConfig;
  env?: WorkerDataRetentionRunWriteRoutesContext<
    WorkerDataRetentionRunWriteRoutesConfig
  >["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerDataRetentionRunWriteRoutesContext<
        WorkerDataRetentionRunWriteRoutesConfig
      >
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? dataRetentionRunWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request = input.request ?? dataRetentionRunRequest();

  function getContextValue(key: "config"): WorkerDataRetentionRunWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerDataRetentionRunWriteRoutesConfig | string {
    return key === "config" ? config : "req_data_retention_run_routes";
  }

  const context: WorkerDataRetentionRunWriteRoutesContext<
    WorkerDataRetentionRunWriteRoutesConfig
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
          c: WorkerDataRetentionRunWriteRoutesContext<
            WorkerDataRetentionRunWriteRoutesConfig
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
  overrides: Partial<Parameters<typeof registerWorkerDataRetentionRunWriteRoutes<
    WorkerDataRetentionRunWriteRoutesConfig,
    TestDependencies,
    TestDataRetentionRunInput,
    TestDataRetentionRun
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerDataRetentionRunWriteRoutes<
    WorkerDataRetentionRunWriteRoutesConfig,
    TestDependencies,
    TestDataRetentionRunInput,
    TestDataRetentionRun
  >>[1] = {
    createDataRetentionRun: vi.fn(async () => dataRetentionRun()),
    dependencies,
    inputFromRequest: vi.fn(async () => dataRetentionRunInput()),
    isAuthorizationError: (error) =>
      error instanceof TestRouteError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined,
    now: () => fixedNow,
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerDataRetentionRunWriteRoutes<
    WorkerDataRetentionRunWriteRoutesConfig,
    TestDependencies,
    TestDataRetentionRunInput,
    TestDataRetentionRun
  >(harness.app, options);

  return options;
}

describe("Worker data retention run write route", () => {
  it("fails closed when data retention runs are disabled", async () => {
    const inputFromRequest = vi.fn();
    const createDataRetentionRun = vi.fn();
    const harness = createRouteHarness({
      config: dataRetentionRunWriteConfig({
        dataRetentionRunWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createDataRetentionRun,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/data-governance/retention-runs")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_data_retention_run_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createDataRetentionRun).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing retention bodies", async () => {
    const inputFromRequest = vi.fn();
    const createDataRetentionRun = vi.fn();
    const harness = createRouteHarness({
      config: dataRetentionRunWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createDataRetentionRun,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/data-governance/retention-runs")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createDataRetentionRun).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing retention bodies", async () => {
    const inputFromRequest = vi.fn();
    const createDataRetentionRun = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      createDataRetentionRun,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/data-governance/retention-runs")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createDataRetentionRun).not.toHaveBeenCalled();
  });

  it("requires a tenant header before parsing retention bodies", async () => {
    const inputFromRequest = vi.fn();
    const createDataRetentionRun = vi.fn();
    const harness = createRouteHarness({
      request: dataRetentionRunRequest({
        "X-Digentra-Tenant-Id": ""
      })
    });
    registerHarnessRoutes(harness, {
      createDataRetentionRun,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/data-governance/retention-runs")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createDataRetentionRun).not.toHaveBeenCalled();
  });

  it("delegates parsed retention requests to the PostgreSQL write model", async () => {
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness);

    const response = await harness.routes
      .get("/api/enterprise/data-governance/retention-runs")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(201);
    expect(body).toEqual({
      result: {
        retentionRun: dataRetentionRun()
      },
      success: true
    });
    expect(options.inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(options.createDataRetentionRun).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: harness.context.get("config"),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: dataRetentionRunInput(),
      requestId: "req_data_retention_run_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves authorization error responses from the write model", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      createDataRetentionRun: vi.fn(async () => {
        throw new TestRouteError(403, "enterprise_permission_denied");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/data-governance/retention-runs")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "enterprise_permission_denied",
      success: false
    });
  });

  it("redacts unexpected write-model errors", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      createDataRetentionRun: vi.fn(async () => {
        throw new Error("postgres://should-not-leak");
      })
    });

    try {
      const response = await harness.routes
        .get("/api/enterprise/data-governance/retention-runs")
        ?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "data_retention_run_unavailable",
        requestId: "req_data_retention_run_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(consoleError).toHaveBeenCalledOnce();
      expect(String(consoleError.mock.calls[0]?.[0])).not.toContain("postgres://");
    } finally {
      consoleError.mockRestore();
    }
  });
});
