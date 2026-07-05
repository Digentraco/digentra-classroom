import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerDataExportCreateWriteRoutes,
  type WorkerDataExportCreateWriteAuthorizationError,
  type WorkerDataExportCreateWriteRoutesConfig,
  type WorkerDataExportCreateWriteRoutesContext
} from "./dataExportCreateWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestDataExportCreateInput = {
  format: "csv" | "json";
  scope: "audit" | "students";
  studentId?: string;
};

type TestDataExport = {
  format: string;
  id: string;
  recordCount: number;
  scope: string;
  status: "completed";
  tenantId: string;
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerDataExportCreateWriteAuthorizationError["status"];

  constructor(status: WorkerDataExportCreateWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-06T11:20:00.000Z");

function dataExportCreateWriteConfig(
  overrides: Partial<WorkerDataExportCreateWriteRoutesConfig> = {}
): WorkerDataExportCreateWriteRoutesConfig {
  return {
    dataExportCreateWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function dataExportCreateInput(): TestDataExportCreateInput {
  return {
    format: "csv",
    scope: "students",
    studentId: "student_001"
  };
}

function dataExport(): TestDataExport {
  return {
    format: "csv",
    id: "export_001",
    recordCount: 8,
    scope: "students",
    status: "completed",
    tenantId: "tenant_northview"
  };
}

function dataExportCreateRequest(headers: Record<string, string> = {}) {
  return new Request("https://api.digentra.example/api/enterprise/data-governance/exports", {
    body: JSON.stringify({
      format: "csv",
      scope: "students",
      studentId: "student_001"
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
  config?: WorkerDataExportCreateWriteRoutesConfig;
  env?: WorkerDataExportCreateWriteRoutesContext<WorkerDataExportCreateWriteRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerDataExportCreateWriteRoutesContext<WorkerDataExportCreateWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? dataExportCreateWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request = input.request ?? dataExportCreateRequest();

  function getContextValue(key: "config"): WorkerDataExportCreateWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerDataExportCreateWriteRoutesConfig | string {
    return key === "config" ? config : "req_data_export_create_routes";
  }

  const context: WorkerDataExportCreateWriteRoutesContext<
    WorkerDataExportCreateWriteRoutesConfig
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
          c: WorkerDataExportCreateWriteRoutesContext<WorkerDataExportCreateWriteRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerDataExportCreateWriteRoutes<
    WorkerDataExportCreateWriteRoutesConfig,
    TestDependencies,
    TestDataExportCreateInput,
    TestDataExport
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerDataExportCreateWriteRoutes<
    WorkerDataExportCreateWriteRoutesConfig,
    TestDependencies,
    TestDataExportCreateInput,
    TestDataExport
  >>[1] = {
    createDataExport: vi.fn(async () => dataExport()),
    dependencies,
    inputFromRequest: vi.fn(async () => dataExportCreateInput()),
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

  registerWorkerDataExportCreateWriteRoutes<
    WorkerDataExportCreateWriteRoutesConfig,
    TestDependencies,
    TestDataExportCreateInput,
    TestDataExport
  >(harness.app, options);

  return options;
}

describe("Worker data export create write route", () => {
  it("fails closed when data export creation is disabled", async () => {
    const inputFromRequest = vi.fn();
    const createDataExport = vi.fn();
    const harness = createRouteHarness({
      config: dataExportCreateWriteConfig({
        dataExportCreateWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createDataExport,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/data-governance/exports")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_data_export_create_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createDataExport).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing export bodies", async () => {
    const inputFromRequest = vi.fn();
    const createDataExport = vi.fn();
    const harness = createRouteHarness({
      config: dataExportCreateWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createDataExport,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/data-governance/exports")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createDataExport).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing export bodies", async () => {
    const inputFromRequest = vi.fn();
    const createDataExport = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      createDataExport,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/data-governance/exports")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createDataExport).not.toHaveBeenCalled();
  });

  it("requires a tenant header before parsing export bodies", async () => {
    const inputFromRequest = vi.fn();
    const createDataExport = vi.fn();
    const harness = createRouteHarness({
      request: dataExportCreateRequest({
        "X-Digentra-Tenant-Id": ""
      })
    });
    registerHarnessRoutes(harness, {
      createDataExport,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/data-governance/exports")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createDataExport).not.toHaveBeenCalled();
  });

  it("delegates parsed export requests to the PostgreSQL write model", async () => {
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness);

    const response = await harness.routes
      .get("/api/enterprise/data-governance/exports")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(201);
    expect(body).toEqual({
      result: {
        export: dataExport()
      },
      success: true
    });
    expect(options.inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(options.createDataExport).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: harness.context.get("config"),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: dataExportCreateInput(),
      requestId: "req_data_export_create_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves authorization error responses from the write model", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      createDataExport: vi.fn(async () => {
        throw new TestRouteError(403, "enterprise_permission_denied");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/data-governance/exports")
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
      createDataExport: vi.fn(async () => {
        throw new Error("postgres://should-not-leak");
      })
    });

    try {
      const response = await harness.routes
        .get("/api/enterprise/data-governance/exports")
        ?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "data_export_create_unavailable",
        requestId: "req_data_export_create_routes",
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
