import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerReportExportCreateWriteRoutes,
  type WorkerReportExportCreateWriteAuthorizationError,
  type WorkerReportExportCreateWriteRoutesConfig,
  type WorkerReportExportCreateWriteRoutesContext
} from "./reportExportCreateWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestReportExportCreateInput = {
  format: "csv" | "json";
  periodEnd?: string;
  periodStart?: string;
  reportType: "usage_summary" | "audit_activity";
};

type TestReportExport = {
  completedAt: string;
  downloadUrl: string;
  format: "csv" | "json";
  id: string;
  recordCount: number;
  reportType: string;
  requestedById: string;
  status: "completed";
  tenantId: string;
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerReportExportCreateWriteAuthorizationError["status"];

  constructor(status: WorkerReportExportCreateWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T13:10:00.000Z");

function reportExportCreateWriteConfig(
  overrides: Partial<WorkerReportExportCreateWriteRoutesConfig> = {}
): WorkerReportExportCreateWriteRoutesConfig {
  return {
    reportExportCreateWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function reportExportCreateInput(): TestReportExportCreateInput {
  return {
    format: "csv",
    periodEnd: "2026-07-05T13:00:00.000Z",
    periodStart: "2026-07-01T00:00:00.000Z",
    reportType: "usage_summary"
  };
}

function reportExport(): TestReportExport {
  return {
    completedAt: "2026-07-05T13:10:00.000Z",
    downloadUrl: "digentra://reports/tenant_northview/report_export_001.csv",
    format: "csv",
    id: "report_export_001",
    recordCount: 42,
    reportType: "usage_summary",
    requestedById: "user_reports_admin",
    status: "completed",
    tenantId: "tenant_northview"
  };
}

function reportExportCreateRequest(headers: Record<string, string> = {}) {
  return new Request("https://api.digentra.example/api/enterprise/reports/exports", {
    body: JSON.stringify({
      format: "csv",
      periodEnd: "2026-07-05T13:00:00.000Z",
      periodStart: "2026-07-01T00:00:00.000Z",
      reportType: "usage_summary"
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
  config?: WorkerReportExportCreateWriteRoutesConfig;
  env?: WorkerReportExportCreateWriteRoutesContext<
    WorkerReportExportCreateWriteRoutesConfig
  >["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerReportExportCreateWriteRoutesContext<
        WorkerReportExportCreateWriteRoutesConfig
      >
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? reportExportCreateWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request = input.request ?? reportExportCreateRequest();

  function getContextValue(key: "config"): WorkerReportExportCreateWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerReportExportCreateWriteRoutesConfig | string {
    return key === "config" ? config : "req_report_export_create_routes";
  }

  const context: WorkerReportExportCreateWriteRoutesContext<
    WorkerReportExportCreateWriteRoutesConfig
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
          c: WorkerReportExportCreateWriteRoutesContext<
            WorkerReportExportCreateWriteRoutesConfig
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
  overrides: Partial<Parameters<typeof registerWorkerReportExportCreateWriteRoutes<
    WorkerReportExportCreateWriteRoutesConfig,
    TestDependencies,
    TestReportExportCreateInput,
    TestReportExport
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerReportExportCreateWriteRoutes<
    WorkerReportExportCreateWriteRoutesConfig,
    TestDependencies,
    TestReportExportCreateInput,
    TestReportExport
  >>[1] = {
    createReportExport: vi.fn(async () => reportExport()),
    dependencies,
    inputFromRequest: vi.fn(async () => reportExportCreateInput()),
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

  registerWorkerReportExportCreateWriteRoutes<
    WorkerReportExportCreateWriteRoutesConfig,
    TestDependencies,
    TestReportExportCreateInput,
    TestReportExport
  >(harness.app, options);

  return options;
}

describe("Worker report export create write route", () => {
  it("fails closed when report export creation is disabled", async () => {
    const inputFromRequest = vi.fn();
    const createReportExport = vi.fn();
    const harness = createRouteHarness({
      config: reportExportCreateWriteConfig({
        reportExportCreateWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createReportExport,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/reports/exports")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_report_export_create_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createReportExport).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing report export bodies", async () => {
    const inputFromRequest = vi.fn();
    const createReportExport = vi.fn();
    const harness = createRouteHarness({
      config: reportExportCreateWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createReportExport,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/reports/exports")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createReportExport).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing report export bodies", async () => {
    const inputFromRequest = vi.fn();
    const createReportExport = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      createReportExport,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/reports/exports")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createReportExport).not.toHaveBeenCalled();
  });

  it("requires a tenant header before parsing report export bodies", async () => {
    const inputFromRequest = vi.fn();
    const createReportExport = vi.fn();
    const harness = createRouteHarness({
      request: reportExportCreateRequest({
        "X-Digentra-Tenant-Id": ""
      })
    });
    registerHarnessRoutes(harness, {
      createReportExport,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/reports/exports")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createReportExport).not.toHaveBeenCalled();
  });

  it("delegates parsed report export requests to the PostgreSQL write model", async () => {
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness);

    const response = await harness.routes
      .get("/api/enterprise/reports/exports")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(201);
    expect(body).toEqual({
      result: {
        reportExport: reportExport()
      },
      success: true
    });
    expect(options.inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw, fixedNow);
    expect(options.createReportExport).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: harness.context.get("config"),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: reportExportCreateInput(),
      requestId: "req_report_export_create_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves authorization error responses from the report export parser and writer", async () => {
    const parserHarness = createRouteHarness();
    registerHarnessRoutes(parserHarness, {
      inputFromRequest: vi.fn(async () => {
        throw new TestRouteError(400, "invalid_request_body");
      })
    });

    const parserResponse = await parserHarness.routes
      .get("/api/enterprise/reports/exports")
      ?.(parserHarness.context);
    const parserBody = await parserResponse?.json();

    expect(parserResponse?.status).toBe(400);
    expect(parserBody).toEqual({
      error: "invalid_request_body",
      success: false
    });

    const writerHarness = createRouteHarness();
    registerHarnessRoutes(writerHarness, {
      createReportExport: vi.fn(async () => {
        throw new TestRouteError(403, "enterprise_permission_denied");
      })
    });

    const writerResponse = await writerHarness.routes
      .get("/api/enterprise/reports/exports")
      ?.(writerHarness.context);
    const writerBody = await writerResponse?.json();

    expect(writerResponse?.status).toBe(403);
    expect(writerBody).toEqual({
      error: "enterprise_permission_denied",
      success: false
    });
  });

  it("redacts unexpected write-model errors", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      createReportExport: vi.fn(async () => {
        throw new Error("postgres://should-not-leak");
      })
    });

    try {
      const response = await harness.routes
        .get("/api/enterprise/reports/exports")
        ?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "report_export_create_unavailable",
        requestId: "req_report_export_create_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(consoleError).toHaveBeenCalledOnce();
      expect(String(consoleError.mock.calls[0]?.[0])).toContain(
        "report_export_create_write_model_failed"
      );
      expect(String(consoleError.mock.calls[0]?.[0])).not.toContain("postgres://");
    } finally {
      consoleError.mockRestore();
    }
  });
});
