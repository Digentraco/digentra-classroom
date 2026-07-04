import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerAuditReadRoutes,
  type WorkerAuditReadAuthorizationError,
  type WorkerAuditReadRoutesConfig,
  type WorkerAuditReadRoutesContext
} from "./auditReadRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-04T14:00:00.000Z");

function auditConfig(overrides: Partial<WorkerAuditReadRoutesConfig> = {}): WorkerAuditReadRoutesConfig {
  return {
    auditLogIntegrityReadModelEnabled: true,
    auditLogReadModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerAuditReadRoutesConfig;
  env?: WorkerAuditReadRoutesContext<WorkerAuditReadRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (c: WorkerAuditReadRoutesContext<WorkerAuditReadRoutesConfig>) => Response | Promise<Response>
  >();
  const config = input.config ?? auditConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/audit-log", {
      headers: {
        "X-Digentra-Tenant-Id": "tenant_northview"
      }
    });

  function getContextValue(key: "config"): WorkerAuditReadRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(key: "config" | "requestId"): WorkerAuditReadRoutesConfig | string {
    return key === "config" ? config : "req_audit_read_routes";
  }

  const context: WorkerAuditReadRoutesContext<WorkerAuditReadRoutesConfig> = {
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
        handler: (c: WorkerAuditReadRoutesContext<WorkerAuditReadRoutesConfig>) => Response | Promise<Response>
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
  overrides: Partial<Parameters<typeof registerWorkerAuditReadRoutes<
    WorkerAuditReadRoutesConfig,
    TestDependencies
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerAuditReadRoutes<
    WorkerAuditReadRoutesConfig,
    TestDependencies
  >>[1] = {
    dependencies,
    isAuthorizationError: () => undefined,
    now: () => fixedNow,
    readAuditLog: vi.fn(async () => ({ entries: [] })),
    readAuditLogIntegrity: vi.fn(async () => ({ chainValid: true })),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerAuditReadRoutes<WorkerAuditReadRoutesConfig, TestDependencies>(
    harness.app,
    options
  );

  return options;
}

describe("Worker audit read routes", () => {
  it("fails closed when audit log reads are disabled", async () => {
    const readAuditLog = vi.fn();
    const harness = createRouteHarness({
      config: auditConfig({
        auditLogReadModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, { readAuditLog });

    const response = await harness.routes.get("/api/enterprise/audit-log")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_audit_log_read_model_route_disabled",
      success: false
    });
    expect(readAuditLog).not.toHaveBeenCalled();
  });

  it("returns audit log entries from the delegated reader", async () => {
    const readAuditLog = vi.fn(async () => ({ entries: [{ id: "audit_001" }] }));
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, { readAuditLog });

    const response = await harness.routes.get("/api/enterprise/audit-log")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      auditLog: {
        entries: [{ id: "audit_001" }]
      },
      success: true
    });
    expect(readAuditLog).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: auditConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("returns audit integrity from the delegated reader", async () => {
    const readAuditLogIntegrity = vi.fn(async () => ({ chainValid: true }));
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/audit-log/integrity", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      })
    });
    registerHarnessRoutes(harness, { readAuditLogIntegrity });

    const response = await harness.routes
      .get("/api/enterprise/audit-log/integrity")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      integrity: {
        chainValid: true
      },
      success: true
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const authorizationError: WorkerAuditReadAuthorizationError = {
      code: "enterprise_session_required",
      status: 401
    };
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      isAuthorizationError: () => authorizationError,
      readAuditLog: vi.fn(async () => {
        throw new Error("simulated audit failure");
      })
    });

    const response = await harness.routes.get("/api/enterprise/audit-log")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(401);
    expect(body).toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("simulated audit failure");
  });
});
