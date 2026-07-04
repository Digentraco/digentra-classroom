import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerCustomerSuccessMilestoneWriteRoutes,
  type WorkerCustomerSuccessMilestoneWriteAuthorizationError,
  type WorkerCustomerSuccessMilestoneWriteRoutesConfig,
  type WorkerCustomerSuccessMilestoneWriteRoutesContext
} from "./customerSuccessMilestoneWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestCustomerSuccessMilestoneInput = {
  id: string;
  note?: string;
  status: "not_started" | "in_progress" | "completed" | "blocked";
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T05:20:00.000Z");

function customerSuccessMilestoneWriteConfig(
  overrides: Partial<WorkerCustomerSuccessMilestoneWriteRoutesConfig> = {}
): WorkerCustomerSuccessMilestoneWriteRoutesConfig {
  return {
    customerSuccessMilestoneWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerCustomerSuccessMilestoneWriteRoutesConfig;
  env?: WorkerCustomerSuccessMilestoneWriteRoutesContext<WorkerCustomerSuccessMilestoneWriteRoutesConfig>["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerCustomerSuccessMilestoneWriteRoutesContext<WorkerCustomerSuccessMilestoneWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? customerSuccessMilestoneWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const params = input.params ?? {
    id: "success_lms_handoff"
  };
  const request =
    input.request ??
    new Request(
      "https://api.digentra.example/api/enterprise/customer-success/milestones/success_lms_handoff",
      {
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PATCH"
      }
    );

  function getContextValue(key: "config"): WorkerCustomerSuccessMilestoneWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerCustomerSuccessMilestoneWriteRoutesConfig | string {
    return key === "config" ? config : "req_customer_success_milestone_routes";
  }

  const context: WorkerCustomerSuccessMilestoneWriteRoutesContext<WorkerCustomerSuccessMilestoneWriteRoutesConfig> = {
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
          c: WorkerCustomerSuccessMilestoneWriteRoutesContext<WorkerCustomerSuccessMilestoneWriteRoutesConfig>
        ) => Response | Promise<Response>
      ) {
        routes.set(path, handler);
      }
    },
    context,
    routes
  };
}

function milestoneInput(id = "success_lms_handoff"): TestCustomerSuccessMilestoneInput {
  return {
    id,
    note: "Complete district LMS production handoff.",
    status: "completed"
  };
}

function registerHarnessRoutes(
  harness: ReturnType<typeof createRouteHarness>,
  overrides: Partial<Parameters<typeof registerWorkerCustomerSuccessMilestoneWriteRoutes<
    WorkerCustomerSuccessMilestoneWriteRoutesConfig,
    TestDependencies,
    TestCustomerSuccessMilestoneInput
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerCustomerSuccessMilestoneWriteRoutes<
    WorkerCustomerSuccessMilestoneWriteRoutesConfig,
    TestDependencies,
    TestCustomerSuccessMilestoneInput
  >>[1] = {
    dependencies,
    inputFromRequest: vi.fn(async ({ milestoneId }) => milestoneInput(milestoneId)),
    isAuthorizationError: () => undefined,
    milestoneIdFromParam: vi.fn((value) => value?.trim()),
    now: () => fixedNow,
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName,
    updateCustomerSuccessMilestone: vi.fn(async () => ({
      customerSuccessPlan: {
        tenantId: "tenant_northview"
      },
      milestone: {
        id: "success_lms_handoff",
        status: "completed"
      }
    }))
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerCustomerSuccessMilestoneWriteRoutes<
    WorkerCustomerSuccessMilestoneWriteRoutesConfig,
    TestDependencies,
    TestCustomerSuccessMilestoneInput
  >(harness.app, options);

  return options;
}

describe("Worker customer success milestone write route", () => {
  it("fails closed when customer success milestone writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const updateCustomerSuccessMilestone = vi.fn();
    const harness = createRouteHarness({
      config: customerSuccessMilestoneWriteConfig({
        customerSuccessMilestoneWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateCustomerSuccessMilestone
    });

    const response = await harness.routes
      .get("/api/enterprise/customer-success/milestones/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_customer_success_milestone_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateCustomerSuccessMilestone).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing milestone bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateCustomerSuccessMilestone = vi.fn();
    const harness = createRouteHarness({
      config: customerSuccessMilestoneWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateCustomerSuccessMilestone
    });

    const response = await harness.routes
      .get("/api/enterprise/customer-success/milestones/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateCustomerSuccessMilestone).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing milestone bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateCustomerSuccessMilestone = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateCustomerSuccessMilestone
    });

    const response = await harness.routes
      .get("/api/enterprise/customer-success/milestones/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateCustomerSuccessMilestone).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing milestone bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateCustomerSuccessMilestone = vi.fn();
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/customer-success/milestones/success_lms_handoff",
        {
          headers: {
            "Content-Type": "application/json"
          },
          method: "PATCH"
        }
      )
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateCustomerSuccessMilestone
    });

    const response = await harness.routes
      .get("/api/enterprise/customer-success/milestones/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateCustomerSuccessMilestone).not.toHaveBeenCalled();
  });

  it("rejects invalid milestone ids before parsing milestone bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateCustomerSuccessMilestone = vi.fn();
    const milestoneIdFromParam = vi.fn(() => undefined);
    const harness = createRouteHarness({
      params: {
        id: "../bad"
      }
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      milestoneIdFromParam,
      updateCustomerSuccessMilestone
    });

    const response = await harness.routes
      .get("/api/enterprise/customer-success/milestones/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_customer_success_milestone_id",
      success: false
    });
    expect(milestoneIdFromParam).toHaveBeenCalledWith("../bad");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateCustomerSuccessMilestone).not.toHaveBeenCalled();
  });

  it("updates customer success milestones with sanitized ids", async () => {
    const requestBody = milestoneInput("success_clean");
    const inputFromRequest = vi.fn(async () => requestBody);
    const updateCustomerSuccessMilestone = vi.fn(async () => ({
      customerSuccessPlan: {
        tenantId: "tenant_northview"
      },
      milestone: {
        id: "success_clean",
        status: "completed"
      }
    }));
    const milestoneIdFromParam = vi.fn(() => "success_clean");
    const harness = createRouteHarness({
      params: {
        id: " success_clean "
      }
    });
    const options = registerHarnessRoutes(harness, {
      inputFromRequest,
      milestoneIdFromParam,
      updateCustomerSuccessMilestone
    });

    const response = await harness.routes
      .get("/api/enterprise/customer-success/milestones/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: {
        customerSuccessPlan: {
          tenantId: "tenant_northview"
        },
        milestone: {
          id: "success_clean",
          status: "completed"
        }
      },
      success: true
    });
    expect(milestoneIdFromParam).toHaveBeenCalledWith(" success_clean ");
    expect(inputFromRequest).toHaveBeenCalledWith({
      milestoneId: "success_clean",
      request: harness.context.req.raw
    });
    expect(updateCustomerSuccessMilestone).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: customerSuccessMilestoneWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      milestoneId: "success_clean",
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody,
      requestId: "req_customer_success_milestone_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const authorizationError: WorkerCustomerSuccessMilestoneWriteAuthorizationError = {
      code: "enterprise_permission_denied",
      status: 403
    };
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      isAuthorizationError: () => authorizationError,
      updateCustomerSuccessMilestone: vi.fn(async () => {
        throw new Error("simulated customer success milestone failure");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/customer-success/milestones/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "enterprise_permission_denied",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("simulated customer success milestone failure");
  });

  it("redacts unexpected write failures and emits structured diagnostics", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      updateCustomerSuccessMilestone: vi.fn(async () => {
        throw new TypeError("tenant database password leaked in stack");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/customer-success/milestones/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "customer_success_milestone_unavailable",
      requestId: "req_customer_success_milestone_routes",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("database password");
    expect(consoleError).toHaveBeenCalledWith(
      JSON.stringify({
        error: "customer_success_milestone_write_model_failed",
        errorType: "TypeError",
        requestId: "req_customer_success_milestone_routes",
        service: serviceName
      })
    );

    consoleError.mockRestore();
  });
});
