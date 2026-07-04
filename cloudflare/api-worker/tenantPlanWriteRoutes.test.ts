import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerTenantPlanWriteRoutes,
  type WorkerTenantPlanWriteAuthorizationError,
  type WorkerTenantPlanWriteRoutesConfig,
  type WorkerTenantPlanWriteRoutesContext
} from "./tenantPlanWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestTenantPlanInput = {
  billingEmail?: string;
  billingStatus: "trialing" | "active" | "past_due" | "paused";
  plan: "pilot" | "school" | "district" | "enterprise";
  renewalAt: string;
  seatLimit: number;
  studentLimit: number;
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T01:45:00.000Z");

function tenantPlanWriteConfig(
  overrides: Partial<WorkerTenantPlanWriteRoutesConfig> = {}
): WorkerTenantPlanWriteRoutesConfig {
  return {
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    tenantPlanWriteModelEnabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerTenantPlanWriteRoutesConfig;
  env?: WorkerTenantPlanWriteRoutesContext<WorkerTenantPlanWriteRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerTenantPlanWriteRoutesContext<WorkerTenantPlanWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? tenantPlanWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/billing/plan", {
      headers: {
        "X-Digentra-Tenant-Id": "tenant_northview"
      }
    });

  function getContextValue(key: "config"): WorkerTenantPlanWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerTenantPlanWriteRoutesConfig | string {
    return key === "config" ? config : "req_tenant_plan_routes";
  }

  const context: WorkerTenantPlanWriteRoutesContext<WorkerTenantPlanWriteRoutesConfig> = {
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
          c: WorkerTenantPlanWriteRoutesContext<WorkerTenantPlanWriteRoutesConfig>
        ) => Response | Promise<Response>
      ) {
        routes.set(path, handler);
      }
    },
    context,
    routes
  };
}

function tenantPlanInput(): TestTenantPlanInput {
  return {
    billingEmail: "billing@northview.edu",
    billingStatus: "active",
    plan: "district",
    renewalAt: "2027-07-01T00:00:00.000Z",
    seatLimit: 5000,
    studentLimit: 125000
  };
}

function registerHarnessRoutes(
  harness: ReturnType<typeof createRouteHarness>,
  overrides: Partial<Parameters<typeof registerWorkerTenantPlanWriteRoutes<
    WorkerTenantPlanWriteRoutesConfig,
    TestDependencies,
    TestTenantPlanInput
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerTenantPlanWriteRoutes<
    WorkerTenantPlanWriteRoutesConfig,
    TestDependencies,
    TestTenantPlanInput
  >>[1] = {
    dependencies,
    inputFromRequest: vi.fn(async () => tenantPlanInput()),
    isAuthorizationError: () => undefined,
    now: () => fixedNow,
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName,
    updateTenantPlan: vi.fn(async () => ({ billingStatus: "active", plan: "district" }))
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerTenantPlanWriteRoutes<
    WorkerTenantPlanWriteRoutesConfig,
    TestDependencies,
    TestTenantPlanInput
  >(harness.app, options);

  return options;
}

describe("Worker tenant plan write route", () => {
  it("fails closed when tenant plan writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const updateTenantPlan = vi.fn();
    const harness = createRouteHarness({
      config: tenantPlanWriteConfig({
        tenantPlanWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateTenantPlan
    });

    const response = await harness.routes.get("/api/enterprise/billing/plan")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_tenant_plan_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateTenantPlan).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing tenant plan bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateTenantPlan = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateTenantPlan
    });

    const response = await harness.routes.get("/api/enterprise/billing/plan")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateTenantPlan).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing tenant plan bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateTenantPlan = vi.fn();
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/billing/plan")
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateTenantPlan
    });

    const response = await harness.routes.get("/api/enterprise/billing/plan")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateTenantPlan).not.toHaveBeenCalled();
  });

  it("updates tenant plan through the delegated write model", async () => {
    const requestBody = tenantPlanInput();
    const inputFromRequest = vi.fn(async () => requestBody);
    const updateTenantPlan = vi.fn(async () => ({ billingStatus: "active", plan: "district" }));
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      inputFromRequest,
      updateTenantPlan
    });

    const response = await harness.routes.get("/api/enterprise/billing/plan")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: {
        tenantPlan: {
          billingStatus: "active",
          plan: "district"
        }
      },
      success: true
    });
    expect(inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(updateTenantPlan).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: tenantPlanWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody,
      requestId: "req_tenant_plan_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const authorizationError: WorkerTenantPlanWriteAuthorizationError = {
      code: "enterprise_permission_denied",
      status: 403
    };
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      isAuthorizationError: () => authorizationError,
      updateTenantPlan: vi.fn(async () => {
        throw new Error("simulated tenant plan failure");
      })
    });

    const response = await harness.routes.get("/api/enterprise/billing/plan")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "enterprise_permission_denied",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("simulated tenant plan failure");
  });
});
