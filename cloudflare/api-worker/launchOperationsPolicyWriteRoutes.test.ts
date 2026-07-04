import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerLaunchOperationsPolicyWriteRoutes,
  type WorkerLaunchOperationsPolicyWriteAuthorizationError,
  type WorkerLaunchOperationsPolicyWriteRoutesConfig,
  type WorkerLaunchOperationsPolicyWriteRoutesContext
} from "./launchOperationsPolicyWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestLaunchOperationsPolicyInput = {
  readinessWindowDays: number;
  requireApprovals: boolean;
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-04T23:30:00.000Z");

function launchOperationsPolicyWriteConfig(
  overrides: Partial<WorkerLaunchOperationsPolicyWriteRoutesConfig> = {}
): WorkerLaunchOperationsPolicyWriteRoutesConfig {
  return {
    launchOperationsPolicyWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerLaunchOperationsPolicyWriteRoutesConfig;
  env?: WorkerLaunchOperationsPolicyWriteRoutesContext<WorkerLaunchOperationsPolicyWriteRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerLaunchOperationsPolicyWriteRoutesContext<WorkerLaunchOperationsPolicyWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? launchOperationsPolicyWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/launch-operations-policy", {
      headers: {
        "X-Digentra-Tenant-Id": "tenant_northview"
      }
    });

  function getContextValue(key: "config"): WorkerLaunchOperationsPolicyWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerLaunchOperationsPolicyWriteRoutesConfig | string {
    return key === "config" ? config : "req_launch_operations_policy_routes";
  }

  const context: WorkerLaunchOperationsPolicyWriteRoutesContext<WorkerLaunchOperationsPolicyWriteRoutesConfig> = {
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
      patch(
        path: string,
        handler: (
          c: WorkerLaunchOperationsPolicyWriteRoutesContext<WorkerLaunchOperationsPolicyWriteRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerLaunchOperationsPolicyWriteRoutes<
    WorkerLaunchOperationsPolicyWriteRoutesConfig,
    TestDependencies,
    TestLaunchOperationsPolicyInput
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerLaunchOperationsPolicyWriteRoutes<
    WorkerLaunchOperationsPolicyWriteRoutesConfig,
    TestDependencies,
    TestLaunchOperationsPolicyInput
  >>[1] = {
    dependencies,
    inputFromRequest: vi.fn(async () => ({
      readinessWindowDays: 14,
      requireApprovals: true
    })),
    isAuthorizationError: () => undefined,
    now: () => fixedNow,
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName,
    updateLaunchOperationsPolicy: vi.fn(async () => ({ readinessWindowDays: 14 }))
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerLaunchOperationsPolicyWriteRoutes<
    WorkerLaunchOperationsPolicyWriteRoutesConfig,
    TestDependencies,
    TestLaunchOperationsPolicyInput
  >(harness.app, options);

  return options;
}

describe("Worker launch operations policy write route", () => {
  it("fails closed when launch operations policy writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const updateLaunchOperationsPolicy = vi.fn();
    const harness = createRouteHarness({
      config: launchOperationsPolicyWriteConfig({
        launchOperationsPolicyWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateLaunchOperationsPolicy
    });

    const response = await harness.routes
      .get("/api/enterprise/launch-operations-policy")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_launch_operations_policy_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateLaunchOperationsPolicy).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing launch operations policy bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateLaunchOperationsPolicy = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateLaunchOperationsPolicy
    });

    const response = await harness.routes
      .get("/api/enterprise/launch-operations-policy")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateLaunchOperationsPolicy).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing launch operations policy bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateLaunchOperationsPolicy = vi.fn();
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/launch-operations-policy")
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateLaunchOperationsPolicy
    });

    const response = await harness.routes
      .get("/api/enterprise/launch-operations-policy")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateLaunchOperationsPolicy).not.toHaveBeenCalled();
  });

  it("updates launch operations policy through the delegated write model", async () => {
    const requestBody = {
      readinessWindowDays: 14,
      requireApprovals: true
    };
    const inputFromRequest = vi.fn(async () => requestBody);
    const updateLaunchOperationsPolicy = vi.fn(async () => ({ readinessWindowDays: 14 }));
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      inputFromRequest,
      updateLaunchOperationsPolicy
    });

    const response = await harness.routes
      .get("/api/enterprise/launch-operations-policy")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: {
        launchOperationsPolicy: {
          readinessWindowDays: 14
        }
      },
      success: true
    });
    expect(inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(updateLaunchOperationsPolicy).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: launchOperationsPolicyWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody,
      requestId: "req_launch_operations_policy_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const authorizationError: WorkerLaunchOperationsPolicyWriteAuthorizationError = {
      code: "enterprise_permission_denied",
      status: 403
    };
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      isAuthorizationError: () => authorizationError,
      updateLaunchOperationsPolicy: vi.fn(async () => {
        throw new Error("simulated launch operations policy failure");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/launch-operations-policy")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "enterprise_permission_denied",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("simulated launch operations policy failure");
  });
});
