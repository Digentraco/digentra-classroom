import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerTenantSecurityPolicyWriteRoutes,
  type WorkerTenantSecurityPolicyWriteAuthorizationError,
  type WorkerTenantSecurityPolicyWriteRoutesConfig,
  type WorkerTenantSecurityPolicyWriteRoutesContext
} from "./tenantSecurityPolicyWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestTenantSecurityPolicyInput = {
  allowStudentSelfAccess: boolean;
  allowedEmailDomains: string[];
  dataRetentionDays: number;
  defaultTemplateVisibility: string;
  legalHoldEnabled: boolean;
  requireApprovalBeforeSharing: boolean;
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T01:30:00.000Z");

function tenantSecurityPolicyWriteConfig(
  overrides: Partial<WorkerTenantSecurityPolicyWriteRoutesConfig> = {}
): WorkerTenantSecurityPolicyWriteRoutesConfig {
  return {
    securityPolicyWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerTenantSecurityPolicyWriteRoutesConfig;
  env?: WorkerTenantSecurityPolicyWriteRoutesContext<WorkerTenantSecurityPolicyWriteRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerTenantSecurityPolicyWriteRoutesContext<WorkerTenantSecurityPolicyWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? tenantSecurityPolicyWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/security-policy", {
      headers: {
        "X-Digentra-Tenant-Id": "tenant_northview"
      }
    });

  function getContextValue(key: "config"): WorkerTenantSecurityPolicyWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerTenantSecurityPolicyWriteRoutesConfig | string {
    return key === "config" ? config : "req_tenant_security_policy_routes";
  }

  const context: WorkerTenantSecurityPolicyWriteRoutesContext<WorkerTenantSecurityPolicyWriteRoutesConfig> = {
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
          c: WorkerTenantSecurityPolicyWriteRoutesContext<WorkerTenantSecurityPolicyWriteRoutesConfig>
        ) => Response | Promise<Response>
      ) {
        routes.set(path, handler);
      }
    },
    context,
    routes
  };
}

function securityPolicyInput(): TestTenantSecurityPolicyInput {
  return {
    allowStudentSelfAccess: false,
    allowedEmailDomains: ["northview.example"],
    dataRetentionDays: 365,
    defaultTemplateVisibility: "school",
    legalHoldEnabled: false,
    requireApprovalBeforeSharing: true
  };
}

function registerHarnessRoutes(
  harness: ReturnType<typeof createRouteHarness>,
  overrides: Partial<Parameters<typeof registerWorkerTenantSecurityPolicyWriteRoutes<
    WorkerTenantSecurityPolicyWriteRoutesConfig,
    TestDependencies,
    TestTenantSecurityPolicyInput
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerTenantSecurityPolicyWriteRoutes<
    WorkerTenantSecurityPolicyWriteRoutesConfig,
    TestDependencies,
    TestTenantSecurityPolicyInput
  >>[1] = {
    dependencies,
    inputFromRequest: vi.fn(async () => securityPolicyInput()),
    isAuthorizationError: () => undefined,
    now: () => fixedNow,
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName,
    updateTenantSecurityPolicy: vi.fn(async () => ({ dataRetentionDays: 365 }))
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerTenantSecurityPolicyWriteRoutes<
    WorkerTenantSecurityPolicyWriteRoutesConfig,
    TestDependencies,
    TestTenantSecurityPolicyInput
  >(harness.app, options);

  return options;
}

describe("Worker tenant security policy write route", () => {
  it("fails closed when tenant security policy writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const updateTenantSecurityPolicy = vi.fn();
    const harness = createRouteHarness({
      config: tenantSecurityPolicyWriteConfig({
        securityPolicyWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateTenantSecurityPolicy
    });

    const response = await harness.routes.get("/api/enterprise/security-policy")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_tenant_security_policy_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateTenantSecurityPolicy).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing tenant security policy bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateTenantSecurityPolicy = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateTenantSecurityPolicy
    });

    const response = await harness.routes.get("/api/enterprise/security-policy")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateTenantSecurityPolicy).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing tenant security policy bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateTenantSecurityPolicy = vi.fn();
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/security-policy")
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateTenantSecurityPolicy
    });

    const response = await harness.routes.get("/api/enterprise/security-policy")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateTenantSecurityPolicy).not.toHaveBeenCalled();
  });

  it("updates tenant security policy through the delegated write model", async () => {
    const requestBody = securityPolicyInput();
    const inputFromRequest = vi.fn(async () => requestBody);
    const updateTenantSecurityPolicy = vi.fn(async () => ({ dataRetentionDays: 365 }));
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      inputFromRequest,
      updateTenantSecurityPolicy
    });

    const response = await harness.routes.get("/api/enterprise/security-policy")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: {
        securityPolicy: {
          dataRetentionDays: 365
        }
      },
      success: true
    });
    expect(inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(updateTenantSecurityPolicy).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: tenantSecurityPolicyWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody,
      requestId: "req_tenant_security_policy_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const authorizationError: WorkerTenantSecurityPolicyWriteAuthorizationError = {
      code: "enterprise_permission_denied",
      status: 403
    };
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      isAuthorizationError: () => authorizationError,
      updateTenantSecurityPolicy: vi.fn(async () => {
        throw new Error("simulated tenant security policy failure");
      })
    });

    const response = await harness.routes.get("/api/enterprise/security-policy")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "enterprise_permission_denied",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("simulated tenant security policy failure");
  });
});
