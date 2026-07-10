import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerRiskRemediationPlanWriteRoutes,
  type WorkerRiskRemediationPlanWriteAuthorizationError,
  type WorkerRiskRemediationPlanWriteRoutesConfig,
  type WorkerRiskRemediationPlanWriteRoutesContext
} from "./riskRemediationPlanWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestRiskRemediationPlanRequestBody = {
  acknowledgeCriticalRisks?: boolean;
  note?: string;
  selectedRiskIds?: string[];
};

type TestRiskRemediationPlanResult = {
  plan: {
    id: string;
    selectedRiskCount: number;
  };
  register: {
    critical: number;
    total: number;
  };
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerRiskRemediationPlanWriteAuthorizationError["status"];

  constructor(
    status: WorkerRiskRemediationPlanWriteAuthorizationError["status"],
    code: string
  ) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T06:30:00.000Z");

function riskRemediationPlanWriteConfig(
  overrides: Partial<WorkerRiskRemediationPlanWriteRoutesConfig> = {}
): WorkerRiskRemediationPlanWriteRoutesConfig {
  return {
    riskRemediationPlanWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function requestBody(): TestRiskRemediationPlanRequestBody {
  return {
    acknowledgeCriticalRisks: true,
    note: "Create an enterprise remediation plan.",
    selectedRiskIds: ["risk_ai_safety", "risk_backup_rpo"]
  };
}

function remediationPlanResult(): TestRiskRemediationPlanResult {
  return {
    plan: {
      id: "risk_remediation_plan_2026_07",
      selectedRiskCount: 2
    },
    register: {
      critical: 1,
      total: 8
    }
  };
}

function createRouteHarness(input: {
  config?: WorkerRiskRemediationPlanWriteRoutesConfig;
  env?: WorkerRiskRemediationPlanWriteRoutesContext<
    WorkerRiskRemediationPlanWriteRoutesConfig
  >["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerRiskRemediationPlanWriteRoutesContext<
        WorkerRiskRemediationPlanWriteRoutesConfig
      >
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? riskRemediationPlanWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request(
      "https://api.digentra.example/api/enterprise/risk-register/remediation-plan",
      {
        body: JSON.stringify(requestBody()),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }
    );

  function getContextValue(key: "config"): WorkerRiskRemediationPlanWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerRiskRemediationPlanWriteRoutesConfig | string {
    return key === "config" ? config : "req_risk_remediation_plan_routes";
  }

  const context: WorkerRiskRemediationPlanWriteRoutesContext<
    WorkerRiskRemediationPlanWriteRoutesConfig
  > = {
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
      post(
        path: string,
        handler: (
          c: WorkerRiskRemediationPlanWriteRoutesContext<
            WorkerRiskRemediationPlanWriteRoutesConfig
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
  overrides: Partial<Parameters<typeof registerWorkerRiskRemediationPlanWriteRoutes<
    WorkerRiskRemediationPlanWriteRoutesConfig,
    TestDependencies,
    TestRiskRemediationPlanRequestBody,
    TestRiskRemediationPlanResult
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerRiskRemediationPlanWriteRoutes<
    WorkerRiskRemediationPlanWriteRoutesConfig,
    TestDependencies,
    TestRiskRemediationPlanRequestBody,
    TestRiskRemediationPlanResult
  >>[1] = {
    createRiskRemediationPlan: vi.fn(async () => remediationPlanResult()),
    dependencies,
    inputFromRequest: vi.fn(async () => requestBody()),
    isAuthorizationError: (error) =>
      error instanceof TestRouteError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined,
    now: () => fixedNow,
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerRiskRemediationPlanWriteRoutes<
    WorkerRiskRemediationPlanWriteRoutesConfig,
    TestDependencies,
    TestRiskRemediationPlanRequestBody,
    TestRiskRemediationPlanResult
  >(harness.app, options);

  return options;
}

describe("Worker risk remediation plan write route", () => {
  it("fails closed when risk remediation plan writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const createRiskRemediationPlan = vi.fn();
    const harness = createRouteHarness({
      config: riskRemediationPlanWriteConfig({
        riskRemediationPlanWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createRiskRemediationPlan,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/risk-register/remediation-plan")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_risk_remediation_plan_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createRiskRemediationPlan).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing remediation plan bodies", async () => {
    const inputFromRequest = vi.fn();
    const createRiskRemediationPlan = vi.fn();
    const harness = createRouteHarness({
      config: riskRemediationPlanWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createRiskRemediationPlan,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/risk-register/remediation-plan")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createRiskRemediationPlan).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing remediation plan bodies", async () => {
    const inputFromRequest = vi.fn();
    const createRiskRemediationPlan = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      createRiskRemediationPlan,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/risk-register/remediation-plan")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createRiskRemediationPlan).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing remediation plan bodies", async () => {
    const inputFromRequest = vi.fn();
    const createRiskRemediationPlan = vi.fn();
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/risk-register/remediation-plan",
        {
          body: JSON.stringify(requestBody()),
          headers: {
            "Content-Type": "application/json"
          },
          method: "POST"
        }
      )
    });
    registerHarnessRoutes(harness, {
      createRiskRemediationPlan,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/risk-register/remediation-plan")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createRiskRemediationPlan).not.toHaveBeenCalled();
  });

  it("creates risk remediation plans with parsed input and tenant context", async () => {
    const parsedBody = requestBody();
    const inputFromRequest = vi.fn(async () => parsedBody);
    const createRiskRemediationPlan = vi.fn(async () => remediationPlanResult());
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      createRiskRemediationPlan,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/risk-register/remediation-plan")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(201);
    expect(body).toEqual({
      result: remediationPlanResult(),
      success: true
    });
    expect(inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(createRiskRemediationPlan).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: riskRemediationPlanWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      generatedAt: fixedNow,
      request: harness.context.req.raw,
      requestBody: parsedBody,
      requestId: "req_risk_remediation_plan_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      createRiskRemediationPlan: vi.fn(async () => {
        throw new TestRouteError(403, "enterprise_permission_required");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/risk-register/remediation-plan")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "enterprise_permission_required",
      success: false
    });
  });

  it("redacts unexpected failures from responses", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      createRiskRemediationPlan: vi.fn(async () => {
        throw new Error("postgres://fixture-user:fixture-password@db.invalid");
      })
    });

    try {
      const response = await harness.routes
        .get("/api/enterprise/risk-register/remediation-plan")
        ?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "risk_remediation_plan_unavailable",
        requestId: "req_risk_remediation_plan_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("password");
      expect(consoleError).toHaveBeenCalledWith(
        JSON.stringify({
          error: "risk_remediation_plan_write_model_failed",
          errorType: "Error",
          requestId: "req_risk_remediation_plan_routes",
          service: serviceName
        })
      );
    } finally {
      consoleError.mockRestore();
    }
  });
});
