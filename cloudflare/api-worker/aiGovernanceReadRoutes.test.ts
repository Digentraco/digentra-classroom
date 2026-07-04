import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerAiGovernanceReadRoutes,
  type WorkerAiGovernanceReadAuthorizationError,
  type WorkerAiGovernanceReadRoutesConfig,
  type WorkerAiGovernanceReadRoutesContext
} from "./aiGovernanceReadRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-04T17:30:00.000Z");

function aiGovernanceReadConfig(
  overrides: Partial<WorkerAiGovernanceReadRoutesConfig> = {}
): WorkerAiGovernanceReadRoutesConfig {
  return {
    aiEvaluationRegressionsReadModelEnabled: true,
    aiPolicyDecisionsReadModelEnabled: true,
    aiProviderObservabilityReadModelEnabled: true,
    aiSafetyEvaluationsReadModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerAiGovernanceReadRoutesConfig;
  env?: WorkerAiGovernanceReadRoutesContext<WorkerAiGovernanceReadRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerAiGovernanceReadRoutesContext<WorkerAiGovernanceReadRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? aiGovernanceReadConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/ai/provider-observability", {
      headers: {
        "X-Digentra-Tenant-Id": "tenant_northview"
      }
    });

  function getContextValue(key: "config"): WorkerAiGovernanceReadRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerAiGovernanceReadRoutesConfig | string {
    return key === "config" ? config : "req_ai_governance_read_routes";
  }

  const context: WorkerAiGovernanceReadRoutesContext<WorkerAiGovernanceReadRoutesConfig> = {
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
        handler: (
          c: WorkerAiGovernanceReadRoutesContext<WorkerAiGovernanceReadRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerAiGovernanceReadRoutes<
    WorkerAiGovernanceReadRoutesConfig,
    TestDependencies
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerAiGovernanceReadRoutes<
    WorkerAiGovernanceReadRoutesConfig,
    TestDependencies
  >>[1] = {
    dependencies,
    isAuthorizationError: () => undefined,
    now: () => fixedNow,
    policyDecisionsLimitFromQuery: vi.fn(() => 50),
    readAiEvaluationRegressionReport: vi.fn(async () => ({ regressions: [] })),
    readAiPolicyDecisions: vi.fn(async () => [{ id: "policy_decision_001" }]),
    readAiProviderObservability: vi.fn(async () => ({ providers: [] })),
    readAiSafetyEvaluationSummary: vi.fn(async () => ({ status: "ready" })),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName,
    windowHoursFromQuery: vi.fn(() => 24)
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerAiGovernanceReadRoutes<
    WorkerAiGovernanceReadRoutesConfig,
    TestDependencies
  >(harness.app, options);

  return options;
}

describe("Worker AI governance read routes", () => {
  it("fails closed when provider observability reads are disabled", async () => {
    const readAiProviderObservability = vi.fn();
    const harness = createRouteHarness({
      config: aiGovernanceReadConfig({
        aiProviderObservabilityReadModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, { readAiProviderObservability });

    const response = await harness.routes
      .get("/api/enterprise/ai/provider-observability")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_ai_provider_observability_read_model_route_disabled",
      success: false
    });
    expect(readAiProviderObservability).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before AI evaluation regression reads", async () => {
    const readAiEvaluationRegressionReport = vi.fn();
    const harness = createRouteHarness({
      env: {},
      request: new Request("https://api.digentra.example/api/enterprise/ai/evaluation-regressions", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      })
    });
    registerHarnessRoutes(harness, { readAiEvaluationRegressionReport });

    const response = await harness.routes
      .get("/api/enterprise/ai/evaluation-regressions")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(readAiEvaluationRegressionReport).not.toHaveBeenCalled();
  });

  it("passes observability window hours through the existing parser dependency", async () => {
    const windowHoursFromQuery = vi.fn(() => 48);
    const readAiProviderObservability = vi.fn(async () => ({ windowHours: 48 }));
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/ai/provider-observability?windowHours=48",
        {
          headers: {
            "X-Digentra-Tenant-Id": "tenant_northview"
          }
        }
      )
    });
    const options = registerHarnessRoutes(harness, {
      readAiProviderObservability,
      windowHoursFromQuery
    });

    const response = await harness.routes
      .get("/api/enterprise/ai/provider-observability")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      observability: {
        windowHours: 48
      },
      success: true
    });
    expect(windowHoursFromQuery).toHaveBeenCalledWith(expect.any(URLSearchParams));
    expect(readAiProviderObservability).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: aiGovernanceReadConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview",
      windowHours: 48
    });
  });

  it("passes policy decision limits through the existing parser dependency", async () => {
    const policyDecisionsLimitFromQuery = vi.fn(() => 2);
    const readAiPolicyDecisions = vi.fn(async () => [{ id: "policy_decision_002" }]);
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/ai/policy-decisions?limit=2", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      })
    });
    const options = registerHarnessRoutes(harness, {
      policyDecisionsLimitFromQuery,
      readAiPolicyDecisions
    });

    const response = await harness.routes
      .get("/api/enterprise/ai/policy-decisions")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      policyDecisions: [{ id: "policy_decision_002" }],
      success: true
    });
    expect(policyDecisionsLimitFromQuery).toHaveBeenCalledWith(expect.any(URLSearchParams));
    expect(readAiPolicyDecisions).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: aiGovernanceReadConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      limit: 2,
      now: fixedNow,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("returns AI safety evaluation summaries from the delegated reader", async () => {
    const readAiSafetyEvaluationSummary = vi.fn(async () => ({ status: "ready" }));
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/ai-safety/evaluations", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      })
    });
    registerHarnessRoutes(harness, { readAiSafetyEvaluationSummary });

    const response = await harness.routes
      .get("/api/enterprise/ai-safety/evaluations")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      success: true,
      summary: {
        status: "ready"
      }
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const authorizationError: WorkerAiGovernanceReadAuthorizationError = {
      code: "enterprise_permission_denied",
      status: 403
    };
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      isAuthorizationError: () => authorizationError,
      readAiProviderObservability: vi.fn(async () => {
        throw new Error("simulated observability failure");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/ai/provider-observability")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "enterprise_permission_denied",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("simulated observability failure");
  });
});
