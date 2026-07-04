import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerOperationalReadRoutes,
  type WorkerOperationalReadAuthorizationError,
  type WorkerOperationalReadRoutesConfig,
  type WorkerOperationalReadRoutesContext
} from "./operationalReadRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-04T15:00:00.000Z");

function operationalReadConfig(
  overrides: Partial<WorkerOperationalReadRoutesConfig> = {}
): WorkerOperationalReadRoutesConfig {
  return {
    accessibilityReadModelEnabled: true,
    continuityReadModelEnabled: true,
    legalPrivacyReadModelEnabled: true,
    procurementReadinessReadModelEnabled: true,
    serviceHealthReadModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    supportSlaReadModelEnabled: true,
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerOperationalReadRoutesConfig;
  env?: WorkerOperationalReadRoutesContext<WorkerOperationalReadRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerOperationalReadRoutesContext<WorkerOperationalReadRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? operationalReadConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/service-health", {
      headers: {
        "X-Digentra-Tenant-Id": "tenant_northview"
      }
    });

  function getContextValue(key: "config"): WorkerOperationalReadRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerOperationalReadRoutesConfig | string {
    return key === "config" ? config : "req_operational_read_routes";
  }

  const context: WorkerOperationalReadRoutesContext<WorkerOperationalReadRoutesConfig> = {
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
          c: WorkerOperationalReadRoutesContext<WorkerOperationalReadRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerOperationalReadRoutes<
    WorkerOperationalReadRoutesConfig,
    TestDependencies
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerOperationalReadRoutes<
    WorkerOperationalReadRoutesConfig,
    TestDependencies
  >>[1] = {
    dependencies,
    isAuthorizationError: () => undefined,
    now: () => fixedNow,
    readAccessibilitySummary: vi.fn(async () => ({ accessibility: true })),
    readContinuitySummary: vi.fn(async () => ({ continuity: true })),
    readLegalPrivacySummary: vi.fn(async () => ({ legalPrivacy: true })),
    readProcurementReadiness: vi.fn(async () => ({ procurement: true })),
    readServiceHealthSummary: vi.fn(async () => ({ serviceHealth: true })),
    readSupportSlaSummary: vi.fn(async () => ({ supportSla: true })),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerOperationalReadRoutes<WorkerOperationalReadRoutesConfig, TestDependencies>(
    harness.app,
    options
  );

  return options;
}

describe("Worker operational read routes", () => {
  it("fails closed when service-health reads are disabled", async () => {
    const readServiceHealthSummary = vi.fn();
    const harness = createRouteHarness({
      config: operationalReadConfig({
        serviceHealthReadModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, { readServiceHealthSummary });

    const response = await harness.routes.get("/api/enterprise/service-health")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_read_model_route_disabled",
      success: false
    });
    expect(readServiceHealthSummary).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before reading operational summaries", async () => {
    const readContinuitySummary = vi.fn();
    const harness = createRouteHarness({
      env: {},
      request: new Request("https://api.digentra.example/api/enterprise/continuity", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      })
    });
    registerHarnessRoutes(harness, { readContinuitySummary });

    const response = await harness.routes.get("/api/enterprise/continuity")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(readContinuitySummary).not.toHaveBeenCalled();
  });

  it("requires an explicit tenant header before operational reads", async () => {
    const readSupportSlaSummary = vi.fn();
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/support-sla")
    });
    registerHarnessRoutes(harness, { readSupportSlaSummary });

    const response = await harness.routes.get("/api/enterprise/support-sla")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(readSupportSlaSummary).not.toHaveBeenCalled();
  });

  it("returns service-health summaries from the delegated reader", async () => {
    const readServiceHealthSummary = vi.fn(async () => ({ status: "ready" }));
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, { readServiceHealthSummary });

    const response = await harness.routes.get("/api/enterprise/service-health")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      success: true,
      summary: {
        status: "ready"
      }
    });
    expect(readServiceHealthSummary).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: operationalReadConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("returns procurement readiness packets from the delegated reader", async () => {
    const readProcurementReadiness = vi.fn(async () => ({ controls: [] }));
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/procurement-readiness", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      })
    });
    const options = registerHarnessRoutes(harness, { readProcurementReadiness });

    const response = await harness.routes
      .get("/api/enterprise/procurement-readiness")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      packet: {
        controls: []
      },
      success: true
    });
    expect(readProcurementReadiness).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: operationalReadConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const authorizationError: WorkerOperationalReadAuthorizationError = {
      code: "enterprise_session_required",
      status: 401
    };
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/accessibility", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      })
    });
    registerHarnessRoutes(harness, {
      isAuthorizationError: () => authorizationError,
      readAccessibilitySummary: vi.fn(async () => {
        throw new Error("simulated accessibility failure");
      })
    });

    const response = await harness.routes.get("/api/enterprise/accessibility")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(401);
    expect(body).toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("simulated accessibility failure");
  });
});
