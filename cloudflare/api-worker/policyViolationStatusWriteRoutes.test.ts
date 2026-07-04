import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerPolicyViolationStatusWriteRoutes,
  type WorkerPolicyViolationStatusWriteAuthorizationError,
  type WorkerPolicyViolationStatusWriteRoutesConfig,
  type WorkerPolicyViolationStatusWriteRoutesContext
} from "./policyViolationStatusWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestPolicyViolationStatusInput = {
  resolutionNote?: string;
  status: "acknowledged" | "resolved";
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-04T22:00:00.000Z");

function policyViolationStatusWriteConfig(
  overrides: Partial<WorkerPolicyViolationStatusWriteRoutesConfig> = {}
): WorkerPolicyViolationStatusWriteRoutesConfig {
  return {
    policyViolationStatusWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerPolicyViolationStatusWriteRoutesConfig;
  env?: WorkerPolicyViolationStatusWriteRoutesContext<WorkerPolicyViolationStatusWriteRoutesConfig>["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerPolicyViolationStatusWriteRoutesContext<WorkerPolicyViolationStatusWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? policyViolationStatusWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const params = input.params ?? {
    id: "violation_001"
  };
  const request =
    input.request ??
    new Request(
      "https://api.digentra.example/api/enterprise/compliance/violations/violation_001/status",
      {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }
    );

  function getContextValue(key: "config"): WorkerPolicyViolationStatusWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerPolicyViolationStatusWriteRoutesConfig | string {
    return key === "config" ? config : "req_policy_violation_status_routes";
  }

  const context: WorkerPolicyViolationStatusWriteRoutesContext<WorkerPolicyViolationStatusWriteRoutesConfig> = {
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
      patch(
        path: string,
        handler: (
          c: WorkerPolicyViolationStatusWriteRoutesContext<WorkerPolicyViolationStatusWriteRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerPolicyViolationStatusWriteRoutes<
    WorkerPolicyViolationStatusWriteRoutesConfig,
    TestDependencies,
    TestPolicyViolationStatusInput
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerPolicyViolationStatusWriteRoutes<
    WorkerPolicyViolationStatusWriteRoutesConfig,
    TestDependencies,
    TestPolicyViolationStatusInput
  >>[1] = {
    dependencies,
    isAuthorizationError: () => undefined,
    now: () => fixedNow,
    pathParam: vi.fn((value) => value ?? ""),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName,
    statusInputFromRequest: vi.fn(async (): Promise<TestPolicyViolationStatusInput> => ({
      resolutionNote: "Reviewed and remediated.",
      status: "resolved"
    })),
    updatePolicyViolationStatus: vi.fn(async () => ({ id: "violation_001" }))
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerPolicyViolationStatusWriteRoutes<
    WorkerPolicyViolationStatusWriteRoutesConfig,
    TestDependencies,
    TestPolicyViolationStatusInput
  >(harness.app, options);

  return options;
}

describe("Worker policy violation status write route", () => {
  it("fails closed when policy violation status writes are disabled", async () => {
    const statusInputFromRequest = vi.fn();
    const updatePolicyViolationStatus = vi.fn();
    const harness = createRouteHarness({
      config: policyViolationStatusWriteConfig({
        policyViolationStatusWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      statusInputFromRequest,
      updatePolicyViolationStatus
    });

    const response = await harness.routes
      .get("/api/enterprise/compliance/violations/:id/status")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_policy_violation_status_write_model_route_disabled",
      success: false
    });
    expect(statusInputFromRequest).not.toHaveBeenCalled();
    expect(updatePolicyViolationStatus).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing policy violation status bodies", async () => {
    const statusInputFromRequest = vi.fn();
    const updatePolicyViolationStatus = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      statusInputFromRequest,
      updatePolicyViolationStatus
    });

    const response = await harness.routes
      .get("/api/enterprise/compliance/violations/:id/status")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(statusInputFromRequest).not.toHaveBeenCalled();
    expect(updatePolicyViolationStatus).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing policy violation status bodies", async () => {
    const statusInputFromRequest = vi.fn();
    const updatePolicyViolationStatus = vi.fn();
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/compliance/violations/violation_001/status"
      )
    });
    registerHarnessRoutes(harness, {
      statusInputFromRequest,
      updatePolicyViolationStatus
    });

    const response = await harness.routes
      .get("/api/enterprise/compliance/violations/:id/status")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(statusInputFromRequest).not.toHaveBeenCalled();
    expect(updatePolicyViolationStatus).not.toHaveBeenCalled();
  });

  it("updates policy violation statuses with sanitized ids", async () => {
    const requestBody: TestPolicyViolationStatusInput = {
      resolutionNote: "Reviewed and remediated.",
      status: "resolved"
    };
    const statusInputFromRequest = vi.fn(async () => requestBody);
    const updatePolicyViolationStatus = vi.fn(async () => ({ id: "violation_clean" }));
    const pathParam = vi.fn(() => "violation_clean");
    const harness = createRouteHarness({
      params: {
        id: " violation_clean "
      }
    });
    const options = registerHarnessRoutes(harness, {
      pathParam,
      statusInputFromRequest,
      updatePolicyViolationStatus
    });

    const response = await harness.routes
      .get("/api/enterprise/compliance/violations/:id/status")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: {
        violation: {
          id: "violation_clean"
        }
      },
      success: true
    });
    expect(pathParam).toHaveBeenCalledWith(" violation_clean ");
    expect(statusInputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(updatePolicyViolationStatus).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: policyViolationStatusWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      policyViolationId: "violation_clean",
      request: harness.context.req.raw,
      requestBody,
      requestId: "req_policy_violation_status_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const authorizationError: WorkerPolicyViolationStatusWriteAuthorizationError = {
      code: "enterprise_permission_denied",
      status: 403
    };
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      isAuthorizationError: () => authorizationError,
      updatePolicyViolationStatus: vi.fn(async () => {
        throw new Error("simulated policy violation status failure");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/compliance/violations/:id/status")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "enterprise_permission_denied",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("simulated policy violation status failure");
  });
});
