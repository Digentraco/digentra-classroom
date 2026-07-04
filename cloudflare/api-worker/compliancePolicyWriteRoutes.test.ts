import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerCompliancePolicyWriteRoutes,
  type WorkerCompliancePolicyWriteAuthorizationError,
  type WorkerCompliancePolicyWriteRoutesConfig,
  type WorkerCompliancePolicyWriteRoutesContext
} from "./compliancePolicyWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestCompliancePolicyRuleInput = {
  approvalStatus?: "pending" | "approved" | "rejected";
  changeSummary?: string;
  effect: "require_review" | "block";
  effectiveAt?: string;
  id: string;
  organizationUnitIds?: string[];
  rollbackVersion?: number;
  severity: "medium" | "high";
  status: "draft" | "active";
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T04:45:00.000Z");

function compliancePolicyWriteConfig(
  overrides: Partial<WorkerCompliancePolicyWriteRoutesConfig> = {}
): WorkerCompliancePolicyWriteRoutesConfig {
  return {
    compliancePolicyWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerCompliancePolicyWriteRoutesConfig;
  env?: WorkerCompliancePolicyWriteRoutesContext<WorkerCompliancePolicyWriteRoutesConfig>["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerCompliancePolicyWriteRoutesContext<WorkerCompliancePolicyWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? compliancePolicyWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const params = input.params ?? {
    id: "policy.rule_001"
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/compliance/policies/policy.rule_001", {
      headers: {
        "Content-Type": "application/json",
        "X-Digentra-Tenant-Id": "tenant_northview"
      },
      method: "PATCH"
    });

  function getContextValue(key: "config"): WorkerCompliancePolicyWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerCompliancePolicyWriteRoutesConfig | string {
    return key === "config" ? config : "req_compliance_policy_write_routes";
  }

  const context: WorkerCompliancePolicyWriteRoutesContext<WorkerCompliancePolicyWriteRoutesConfig> = {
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
          c: WorkerCompliancePolicyWriteRoutesContext<WorkerCompliancePolicyWriteRoutesConfig>
        ) => Response | Promise<Response>
      ) {
        routes.set(path, handler);
      }
    },
    context,
    routes
  };
}

function compliancePolicyRuleInput(
  id = "policy.rule_001"
): TestCompliancePolicyRuleInput {
  return {
    approvalStatus: "approved",
    changeSummary: "Tightened review coverage.",
    effect: "require_review",
    effectiveAt: "2026-07-05T04:45:00.000Z",
    id,
    organizationUnitIds: ["org_northview_high"],
    severity: "high",
    status: "active"
  };
}

function registerHarnessRoutes(
  harness: ReturnType<typeof createRouteHarness>,
  overrides: Partial<Parameters<typeof registerWorkerCompliancePolicyWriteRoutes<
    WorkerCompliancePolicyWriteRoutesConfig,
    TestDependencies,
    TestCompliancePolicyRuleInput
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerCompliancePolicyWriteRoutes<
    WorkerCompliancePolicyWriteRoutesConfig,
    TestDependencies,
    TestCompliancePolicyRuleInput
  >>[1] = {
    dependencies,
    inputFromRequest: vi.fn(async ({ policyId }) => compliancePolicyRuleInput(policyId)),
    isAuthorizationError: () => undefined,
    now: () => fixedNow,
    policyRuleIdFromParam: vi.fn((value) => value?.trim()),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName,
    updateCompliancePolicyRule: vi.fn(async () => ({
      id: "policy.rule_001",
      status: "active"
    }))
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerCompliancePolicyWriteRoutes<
    WorkerCompliancePolicyWriteRoutesConfig,
    TestDependencies,
    TestCompliancePolicyRuleInput
  >(harness.app, options);

  return options;
}

describe("Worker compliance policy write route", () => {
  it("fails closed when compliance policy writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const updateCompliancePolicyRule = vi.fn();
    const harness = createRouteHarness({
      config: compliancePolicyWriteConfig({
        compliancePolicyWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateCompliancePolicyRule
    });

    const response = await harness.routes
      .get("/api/enterprise/compliance/policies/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_compliance_policy_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateCompliancePolicyRule).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing compliance policy bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateCompliancePolicyRule = vi.fn();
    const harness = createRouteHarness({
      config: compliancePolicyWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateCompliancePolicyRule
    });

    const response = await harness.routes
      .get("/api/enterprise/compliance/policies/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateCompliancePolicyRule).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing compliance policy bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateCompliancePolicyRule = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateCompliancePolicyRule
    });

    const response = await harness.routes
      .get("/api/enterprise/compliance/policies/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateCompliancePolicyRule).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing compliance policy bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateCompliancePolicyRule = vi.fn();
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/compliance/policies/policy.rule_001", {
        headers: {
          "Content-Type": "application/json"
        },
        method: "PATCH"
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateCompliancePolicyRule
    });

    const response = await harness.routes
      .get("/api/enterprise/compliance/policies/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateCompliancePolicyRule).not.toHaveBeenCalled();
  });

  it("rejects invalid policy ids before parsing compliance policy bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateCompliancePolicyRule = vi.fn();
    const policyRuleIdFromParam = vi.fn(() => undefined);
    const harness = createRouteHarness({
      params: {
        id: " invalid id "
      }
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      policyRuleIdFromParam,
      updateCompliancePolicyRule
    });

    const response = await harness.routes
      .get("/api/enterprise/compliance/policies/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_policy_rule_id",
      success: false
    });
    expect(policyRuleIdFromParam).toHaveBeenCalledWith(" invalid id ");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateCompliancePolicyRule).not.toHaveBeenCalled();
  });

  it("updates compliance policies with sanitized ids", async () => {
    const requestBody = compliancePolicyRuleInput("policy.rule_clean");
    const inputFromRequest = vi.fn(async () => requestBody);
    const updateCompliancePolicyRule = vi.fn(async () => ({
      id: "policy.rule_clean",
      status: "active"
    }));
    const policyRuleIdFromParam = vi.fn(() => "policy.rule_clean");
    const harness = createRouteHarness({
      params: {
        id: " policy.rule_clean "
      }
    });
    const options = registerHarnessRoutes(harness, {
      inputFromRequest,
      policyRuleIdFromParam,
      updateCompliancePolicyRule
    });

    const response = await harness.routes
      .get("/api/enterprise/compliance/policies/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: {
        policyRule: {
          id: "policy.rule_clean",
          status: "active"
        }
      },
      success: true
    });
    expect(policyRuleIdFromParam).toHaveBeenCalledWith(" policy.rule_clean ");
    expect(inputFromRequest).toHaveBeenCalledWith({
      policyId: "policy.rule_clean",
      request: harness.context.req.raw
    });
    expect(updateCompliancePolicyRule).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: compliancePolicyWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      policyRuleId: "policy.rule_clean",
      request: harness.context.req.raw,
      requestBody,
      requestId: "req_compliance_policy_write_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const authorizationError: WorkerCompliancePolicyWriteAuthorizationError = {
      code: "enterprise_permission_denied",
      status: 403
    };
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      isAuthorizationError: () => authorizationError,
      updateCompliancePolicyRule: vi.fn(async () => {
        throw new Error("simulated compliance policy failure");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/compliance/policies/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "enterprise_permission_denied",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("simulated compliance policy failure");
  });

  it("redacts unexpected write failures and emits structured diagnostics", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      updateCompliancePolicyRule: vi.fn(async () => {
        throw new TypeError("database password leaked in stack");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/compliance/policies/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "compliance_policy_unavailable",
      requestId: "req_compliance_policy_write_routes",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("database password");
    expect(consoleError).toHaveBeenCalledWith(
      JSON.stringify({
        error: "compliance_policy_write_model_failed",
        errorType: "TypeError",
        requestId: "req_compliance_policy_write_routes",
        service: serviceName
      })
    );

    consoleError.mockRestore();
  });
});
