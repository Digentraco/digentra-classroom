import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerReportReadRoutes,
  type WorkerReportReadAuthorizationError,
  type WorkerReportReadRoutesConfig,
  type WorkerReportReadRoutesContext
} from "./reportReadRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-04T13:00:00.000Z");
const fixedPeriod = {
  periodEnd: "2026-07-04T00:00:00.000Z",
  periodStart: "2026-06-04T00:00:00.000Z"
};

function reportConfig(
  overrides: Partial<WorkerReportReadRoutesConfig> = {}
): WorkerReportReadRoutesConfig {
  return {
    renewalEvidenceReadModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    trustEvidenceReadModelEnabled: true,
    usageReportReadModelEnabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerReportReadRoutesConfig;
  env?: WorkerReportReadRoutesContext<WorkerReportReadRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (c: WorkerReportReadRoutesContext<WorkerReportReadRoutesConfig>) => Response | Promise<Response>
  >();
  const config = input.config ?? reportConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/reports/usage", {
      headers: {
        "X-Digentra-Tenant-Id": "tenant_northview"
      }
    });

  function getContextValue(key: "config"): WorkerReportReadRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(key: "config" | "requestId"): WorkerReportReadRoutesConfig | string {
    if (key === "config") {
      return config;
    }

    return "req_report_read_routes";
  }

  const context: WorkerReportReadRoutesContext<WorkerReportReadRoutesConfig> = {
    env,
    req: {
      raw: request
    },
    get: getContextValue,
    json(body, status = 200) {
      return new Response(JSON.stringify(body), {
        status
      });
    }
  };

  return {
    app: {
      get(
        path: string,
        handler: (
          c: WorkerReportReadRoutesContext<WorkerReportReadRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerReportReadRoutes<
    WorkerReportReadRoutesConfig,
    TestDependencies
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerReportReadRoutes<
    WorkerReportReadRoutesConfig,
    TestDependencies
  >>[1] = {
    dependencies,
    isAuthorizationError: () => undefined,
    now: () => fixedNow,
    periodFromRequest: vi.fn(() => fixedPeriod),
    readRenewalEvidence: vi.fn(async () => ({ renewal: true })),
    readTrustEvidence: vi.fn(async () => ({ trust: true })),
    readUsageReport: vi.fn(async () => ({ usage: true })),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerReportReadRoutes<WorkerReportReadRoutesConfig, TestDependencies>(
    harness.app,
    options
  );

  return options;
}

describe("Worker report read routes", () => {
  it("parses usage report period before the feature flag guard", async () => {
    const periodFromRequest = vi.fn(() => fixedPeriod);
    const readUsageReport = vi.fn();
    const harness = createRouteHarness({
      config: reportConfig({
        usageReportReadModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      periodFromRequest,
      readUsageReport
    });

    const response = await harness.routes.get("/api/enterprise/reports/usage")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_usage_report_read_model_route_disabled",
      success: false
    });
    expect(periodFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(readUsageReport).not.toHaveBeenCalled();
  });

  it("returns usage reports with tenant, period, and delegated reader inputs", async () => {
    const readUsageReport = vi.fn(async () => ({ usage: true }));
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      readUsageReport
    });

    const response = await harness.routes.get("/api/enterprise/reports/usage")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      report: {
        usage: true
      },
      success: true
    });
    expect(readUsageReport).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: reportConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      periodEnd: fixedPeriod.periodEnd,
      periodStart: fixedPeriod.periodStart,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("returns renewal evidence packets with generatedAt matching now", async () => {
    const readRenewalEvidence = vi.fn(async () => ({ renewal: true }));
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/reports/renewal-evidence", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      })
    });
    const options = registerHarnessRoutes(harness, {
      readRenewalEvidence
    });

    const response = await harness.routes
      .get("/api/enterprise/reports/renewal-evidence")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      packet: {
        renewal: true
      },
      success: true
    });
    expect(readRenewalEvidence).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: reportConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      generatedAt: fixedNow,
      now: fixedNow,
      periodEnd: fixedPeriod.periodEnd,
      periodStart: fixedPeriod.periodStart,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("does not parse a period for trust evidence reads", async () => {
    const periodFromRequest = vi.fn(() => fixedPeriod);
    const readTrustEvidence = vi.fn(async () => ({ trust: true }));
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/reports/trust-evidence", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      })
    });
    registerHarnessRoutes(harness, {
      periodFromRequest,
      readTrustEvidence
    });

    const response = await harness.routes
      .get("/api/enterprise/reports/trust-evidence")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      packet: {
        trust: true
      },
      success: true
    });
    expect(periodFromRequest).not.toHaveBeenCalled();
  });

  it("preserves period parser authorization errors", async () => {
    const authorizationError: WorkerReportReadAuthorizationError = {
      code: "usage_report_period_invalid",
      status: 400
    };
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      isAuthorizationError: () => authorizationError,
      periodFromRequest: vi.fn(() => {
        throw new Error("simulated period failure");
      })
    });

    const response = await harness.routes.get("/api/enterprise/reports/usage")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "usage_report_period_invalid",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("simulated period failure");
  });
});
