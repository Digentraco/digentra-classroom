import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerRiskRegisterRoutes,
  type WorkerRiskRegisterAuthorizationError,
  type WorkerRiskRegisterRoutesConfig,
  type WorkerRiskRegisterRoutesContext
} from "./riskRegisterRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-04T12:30:00.000Z");

function riskRegisterConfig(
  overrides: Partial<WorkerRiskRegisterRoutesConfig> = {}
): WorkerRiskRegisterRoutesConfig {
  return {
    riskRegisterReadModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerRiskRegisterRoutesConfig;
  env?: WorkerRiskRegisterRoutesContext<WorkerRiskRegisterRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerRiskRegisterRoutesContext<WorkerRiskRegisterRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? riskRegisterConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/risk-register", {
      headers: {
        "X-Digentra-Tenant-Id": "tenant_northview"
      }
    });

  function getContextValue(key: "config"): WorkerRiskRegisterRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerRiskRegisterRoutesConfig | string {
    if (key === "config") {
      return config;
    }

    return "req_risk_register_routes";
  }

  const context: WorkerRiskRegisterRoutesContext<WorkerRiskRegisterRoutesConfig> = {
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
          c: WorkerRiskRegisterRoutesContext<WorkerRiskRegisterRoutesConfig>
        ) => Response | Promise<Response>
      ) {
        routes.set(path, handler);
      }
    },
    context,
    routes
  };
}

describe("Worker risk register route", () => {
  it("fails closed when the risk register read model is disabled", async () => {
    const harness = createRouteHarness({
      config: riskRegisterConfig({
        riskRegisterReadModelEnabled: false
      })
    });
    const readRiskRegister = vi.fn();
    registerWorkerRiskRegisterRoutes<WorkerRiskRegisterRoutesConfig, TestDependencies>(
      harness.app,
      {
        dependencies: {
          createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
        },
        isAuthorizationError: () => undefined,
        now: () => fixedNow,
        readRiskRegister,
        safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
        serviceName
      }
    );

    const response = await harness.routes.get("/api/enterprise/risk-register")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_risk_register_read_model_route_disabled",
      success: false
    });
    expect(readRiskRegister).not.toHaveBeenCalled();
  });

  it("requires tenant context before reading the risk register", async () => {
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/risk-register")
    });
    const readRiskRegister = vi.fn();
    registerWorkerRiskRegisterRoutes<WorkerRiskRegisterRoutesConfig, TestDependencies>(
      harness.app,
      {
        dependencies: {
          createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
        },
        isAuthorizationError: () => undefined,
        now: () => fixedNow,
        readRiskRegister,
        safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
        serviceName
      }
    );

    const response = await harness.routes.get("/api/enterprise/risk-register")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(readRiskRegister).not.toHaveBeenCalled();
  });

  it("returns the delegated risk register read model", async () => {
    const dependencies = {
      createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
    };
    const readRiskRegister = vi.fn(async () => ({
      risks: [{ id: "risk_ai_safety" }]
    }));
    const harness = createRouteHarness();
    registerWorkerRiskRegisterRoutes<WorkerRiskRegisterRoutesConfig, TestDependencies>(
      harness.app,
      {
        dependencies,
        isAuthorizationError: () => undefined,
        now: () => fixedNow,
        readRiskRegister,
        safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
        serviceName
      }
    );

    const response = await harness.routes.get("/api/enterprise/risk-register")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      register: {
        risks: [{ id: "risk_ai_safety" }]
      },
      success: true
    });
    expect(readRiskRegister).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: riskRegisterConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: dependencies.createPostgresClient,
      generatedAt: fixedNow,
      now: fixedNow,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors", async () => {
    const authorizationError: WorkerRiskRegisterAuthorizationError = {
      code: "enterprise_session_required",
      status: 401
    };
    const harness = createRouteHarness();
    registerWorkerRiskRegisterRoutes<WorkerRiskRegisterRoutesConfig, TestDependencies>(
      harness.app,
      {
        dependencies: {
          createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
        },
        isAuthorizationError: () => authorizationError,
        now: () => fixedNow,
        readRiskRegister: vi.fn(async () => {
          throw new Error("simulated risk register failure");
        }),
        safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
        serviceName
      }
    );

    const response = await harness.routes.get("/api/enterprise/risk-register")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(401);
    expect(body).toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("simulated risk register failure");
  });
});
