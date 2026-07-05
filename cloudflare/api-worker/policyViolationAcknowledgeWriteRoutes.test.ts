import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerPolicyViolationAcknowledgeWriteRoutes,
  type WorkerPolicyViolationAcknowledgeWriteAuthorizationError,
  type WorkerPolicyViolationAcknowledgeWriteRoutesConfig,
  type WorkerPolicyViolationAcknowledgeWriteRoutesContext
} from "./policyViolationAcknowledgeWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestPolicyViolationAcknowledgeInput = {
  status: "acknowledged";
};

type TestPolicyViolation = {
  acknowledgedAt: string;
  id: string;
  status: "acknowledged";
  tenantId: string;
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerPolicyViolationAcknowledgeWriteAuthorizationError["status"];

  constructor(
    status: WorkerPolicyViolationAcknowledgeWriteAuthorizationError["status"],
    code: string
  ) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-06T16:20:00.000Z");

function policyViolationAcknowledgeWriteConfig(
  overrides: Partial<WorkerPolicyViolationAcknowledgeWriteRoutesConfig> = {}
): WorkerPolicyViolationAcknowledgeWriteRoutesConfig {
  return {
    policyViolationStatusWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function acknowledgedViolation(): TestPolicyViolation {
  return {
    acknowledgedAt: "2026-07-06T16:20:00.000Z",
    id: "policy_violation_resource_ela",
    status: "acknowledged",
    tenantId: "tenant_northview"
  };
}

function acknowledgeRequest(headers: Record<string, string> = {}) {
  return new Request(
    "https://api.digentra.example/api/enterprise/compliance/violations/policy_violation_resource_ela/acknowledge",
    {
      body: JSON.stringify({}),
      headers: {
        "Content-Type": "application/json",
        "X-Digentra-Tenant-Id": "tenant_northview",
        ...headers
      },
      method: "POST"
    }
  );
}

function createRouteHarness(input: {
  config?: WorkerPolicyViolationAcknowledgeWriteRoutesConfig;
  env?: WorkerPolicyViolationAcknowledgeWriteRoutesContext<
    WorkerPolicyViolationAcknowledgeWriteRoutesConfig
  >["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerPolicyViolationAcknowledgeWriteRoutesContext<
        WorkerPolicyViolationAcknowledgeWriteRoutesConfig
      >
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? policyViolationAcknowledgeWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const params = input.params ?? {
    id: "policy_violation_resource_ela"
  };
  const request = input.request ?? acknowledgeRequest();

  function getContextValue(key: "config"): WorkerPolicyViolationAcknowledgeWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerPolicyViolationAcknowledgeWriteRoutesConfig | string {
    return key === "config" ? config : "req_policy_violation_acknowledge_routes";
  }

  const context: WorkerPolicyViolationAcknowledgeWriteRoutesContext<
    WorkerPolicyViolationAcknowledgeWriteRoutesConfig
  > = {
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
      post(
        path: string,
        handler: (
          c: WorkerPolicyViolationAcknowledgeWriteRoutesContext<
            WorkerPolicyViolationAcknowledgeWriteRoutesConfig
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
  overrides: Partial<Parameters<typeof registerWorkerPolicyViolationAcknowledgeWriteRoutes<
    WorkerPolicyViolationAcknowledgeWriteRoutesConfig,
    TestDependencies,
    TestPolicyViolationAcknowledgeInput,
    TestPolicyViolation
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerPolicyViolationAcknowledgeWriteRoutes<
    WorkerPolicyViolationAcknowledgeWriteRoutesConfig,
    TestDependencies,
    TestPolicyViolationAcknowledgeInput,
    TestPolicyViolation
  >>[1] = {
    dependencies,
    emptyInputFromRequest: vi.fn(async () => undefined),
    isAuthorizationError: (error) =>
      error instanceof TestRouteError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined,
    now: () => fixedNow,
    pathParam: vi.fn((value) => value?.trim() ?? ""),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName,
    updatePolicyViolationStatus: vi.fn(async () => acknowledgedViolation())
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerPolicyViolationAcknowledgeWriteRoutes<
    WorkerPolicyViolationAcknowledgeWriteRoutesConfig,
    TestDependencies,
    TestPolicyViolationAcknowledgeInput,
    TestPolicyViolation
  >(harness.app, options);

  return options;
}

describe("Worker policy violation acknowledge write route", () => {
  it("fails closed when policy violation status writes are disabled", async () => {
    const emptyInputFromRequest = vi.fn();
    const updatePolicyViolationStatus = vi.fn();
    const harness = createRouteHarness({
      config: policyViolationAcknowledgeWriteConfig({
        policyViolationStatusWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      emptyInputFromRequest,
      updatePolicyViolationStatus
    });

    const response = await harness.routes
      .get("/api/enterprise/compliance/violations/:id/acknowledge")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_policy_violation_acknowledge_write_model_route_disabled",
      success: false
    });
    expect(emptyInputFromRequest).not.toHaveBeenCalled();
    expect(updatePolicyViolationStatus).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing acknowledge bodies", async () => {
    const emptyInputFromRequest = vi.fn();
    const updatePolicyViolationStatus = vi.fn();
    const harness = createRouteHarness({
      config: policyViolationAcknowledgeWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      emptyInputFromRequest,
      updatePolicyViolationStatus
    });

    const response = await harness.routes
      .get("/api/enterprise/compliance/violations/:id/acknowledge")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(emptyInputFromRequest).not.toHaveBeenCalled();
    expect(updatePolicyViolationStatus).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing acknowledge bodies", async () => {
    const emptyInputFromRequest = vi.fn();
    const updatePolicyViolationStatus = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      emptyInputFromRequest,
      updatePolicyViolationStatus
    });

    const response = await harness.routes
      .get("/api/enterprise/compliance/violations/:id/acknowledge")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(emptyInputFromRequest).not.toHaveBeenCalled();
    expect(updatePolicyViolationStatus).not.toHaveBeenCalled();
  });

  it("requires a tenant header before parsing acknowledge bodies", async () => {
    const emptyInputFromRequest = vi.fn();
    const updatePolicyViolationStatus = vi.fn();
    const harness = createRouteHarness({
      request: acknowledgeRequest({
        "X-Digentra-Tenant-Id": ""
      })
    });
    registerHarnessRoutes(harness, {
      emptyInputFromRequest,
      updatePolicyViolationStatus
    });

    const response = await harness.routes
      .get("/api/enterprise/compliance/violations/:id/acknowledge")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(emptyInputFromRequest).not.toHaveBeenCalled();
    expect(updatePolicyViolationStatus).not.toHaveBeenCalled();
  });

  it("acknowledges policy violations with sanitized ids and an empty body boundary", async () => {
    const emptyInputFromRequest = vi.fn(async () => undefined);
    const updatePolicyViolationStatus = vi.fn(async () => acknowledgedViolation());
    const pathParam = vi.fn(() => "policy_violation_resource_ela");
    const harness = createRouteHarness({
      params: {
        id: " policy_violation_resource_ela "
      }
    });
    const options = registerHarnessRoutes(harness, {
      emptyInputFromRequest,
      pathParam,
      updatePolicyViolationStatus
    });

    const response = await harness.routes
      .get("/api/enterprise/compliance/violations/:id/acknowledge")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: {
        violation: acknowledgedViolation()
      },
      success: true
    });
    expect(pathParam).toHaveBeenCalledWith(" policy_violation_resource_ela ");
    expect(emptyInputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(updatePolicyViolationStatus).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: policyViolationAcknowledgeWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      policyViolationId: "policy_violation_resource_ela",
      request: harness.context.req.raw,
      requestBody: {
        status: "acknowledged"
      },
      requestId: "req_policy_violation_acknowledge_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      updatePolicyViolationStatus: vi.fn(async () => {
        throw new TestRouteError(403, "enterprise_permission_denied");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/compliance/violations/:id/acknowledge")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "enterprise_permission_denied",
      success: false
    });
  });

  it("redacts unexpected acknowledgement failures", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      updatePolicyViolationStatus: vi.fn(async () => {
        throw new Error("postgres://hyperdrive.internal/digentra_classroom leaked");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/compliance/violations/:id/acknowledge")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "policy_violation_acknowledge_unavailable",
      requestId: "req_policy_violation_acknowledge_routes",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
  });
});
