import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerAiSafetyHardeningWriteRoutes,
  type WorkerAiSafetyHardeningWriteAuthorizationError,
  type WorkerAiSafetyHardeningWriteRoutesConfig,
  type WorkerAiSafetyHardeningWriteRoutesContext
} from "./aiSafetyHardeningWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestAiSafetyHardeningInput = {
  reviewNote?: string;
};

type TestAiSafetyHardeningResult = {
  aiSafetySummary: {
    blocked: number;
    cleared: number;
    highRisk: number;
    needsReview: number;
    tenantId: string;
    total: number;
  };
  procurementReadiness: {
    status: "ready" | "needs_attention";
  };
  reviewedEvaluationIds: string[];
  trustEvidence: {
    status: "ready" | "needs_attention";
  };
};

type TestEnterpriseSnapshot = {
  aiSafetyEvaluations: {
    id: string;
    status: "cleared";
  }[];
  tenant: {
    id: string;
  };
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerAiSafetyHardeningWriteAuthorizationError["status"];

  constructor(status: WorkerAiSafetyHardeningWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const routePath = "/api/enterprise/security/ai-safety-hardening";
const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-06T16:10:00.000Z");

function hardeningConfig(
  overrides: Partial<WorkerAiSafetyHardeningWriteRoutesConfig> = {}
): WorkerAiSafetyHardeningWriteRoutesConfig {
  return {
    aiSafetyHardeningWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function hardeningInput(): TestAiSafetyHardeningInput {
  return {
    reviewNote: "Curriculum lead reviewed flagged AI safety evaluations."
  };
}

function hardeningResult(): TestAiSafetyHardeningResult {
  return {
    aiSafetySummary: {
      blocked: 0,
      cleared: 1,
      highRisk: 0,
      needsReview: 0,
      tenantId: "tenant_northview",
      total: 1
    },
    procurementReadiness: {
      status: "ready"
    },
    reviewedEvaluationIds: ["eval_resource_high_risk"],
    trustEvidence: {
      status: "ready"
    }
  };
}

function enterpriseSnapshot(): TestEnterpriseSnapshot {
  return {
    aiSafetyEvaluations: [
      {
        id: "eval_resource_high_risk",
        status: "cleared"
      }
    ],
    tenant: {
      id: "tenant_northview"
    }
  };
}

function hardeningRequest(headers: Record<string, string> = {}) {
  return new Request("https://api.digentra.example/api/enterprise/security/ai-safety-hardening", {
    body: JSON.stringify(hardeningInput()),
    headers: {
      "Content-Type": "application/json",
      "X-Digentra-Tenant-Id": "tenant_northview",
      ...headers
    },
    method: "POST"
  });
}

function createRouteHarness(input: {
  config?: WorkerAiSafetyHardeningWriteRoutesConfig;
  env?: WorkerAiSafetyHardeningWriteRoutesContext<
    WorkerAiSafetyHardeningWriteRoutesConfig
  >["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerAiSafetyHardeningWriteRoutesContext<
        WorkerAiSafetyHardeningWriteRoutesConfig
      >
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? hardeningConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request = input.request ?? hardeningRequest();

  function getContextValue(key: "config"): WorkerAiSafetyHardeningWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerAiSafetyHardeningWriteRoutesConfig | string {
    return key === "config" ? config : "req_ai_safety_hardening_routes";
  }

  const context: WorkerAiSafetyHardeningWriteRoutesContext<
    WorkerAiSafetyHardeningWriteRoutesConfig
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
          c: WorkerAiSafetyHardeningWriteRoutesContext<
            WorkerAiSafetyHardeningWriteRoutesConfig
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
  overrides: Partial<Parameters<typeof registerWorkerAiSafetyHardeningWriteRoutes<
    WorkerAiSafetyHardeningWriteRoutesConfig,
    TestDependencies,
    TestAiSafetyHardeningInput,
    TestAiSafetyHardeningResult,
    TestEnterpriseSnapshot
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerAiSafetyHardeningWriteRoutes<
    WorkerAiSafetyHardeningWriteRoutesConfig,
    TestDependencies,
    TestAiSafetyHardeningInput,
    TestAiSafetyHardeningResult,
    TestEnterpriseSnapshot
  >>[1] = {
    dependencies,
    hardenAiSafetyReadiness: vi.fn(async () => hardeningResult()),
    inputFromRequest: vi.fn(async () => hardeningInput()),
    isAuthorizationError: (error) =>
      error instanceof TestRouteError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined,
    now: () => fixedNow,
    readEnterpriseSnapshot: vi.fn(async () => enterpriseSnapshot()),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerAiSafetyHardeningWriteRoutes<
    WorkerAiSafetyHardeningWriteRoutesConfig,
    TestDependencies,
    TestAiSafetyHardeningInput,
    TestAiSafetyHardeningResult,
    TestEnterpriseSnapshot
  >(harness.app, options);

  return options;
}

describe("Worker AI safety hardening write route", () => {
  it("fails closed when AI safety hardening writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const hardenAiSafetyReadiness = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      config: hardeningConfig({
        aiSafetyHardeningWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      hardenAiSafetyReadiness,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_ai_safety_hardening_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(hardenAiSafetyReadiness).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing hardening bodies", async () => {
    const inputFromRequest = vi.fn();
    const hardenAiSafetyReadiness = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      config: hardeningConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      hardenAiSafetyReadiness,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(hardenAiSafetyReadiness).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing hardening bodies", async () => {
    const inputFromRequest = vi.fn();
    const hardenAiSafetyReadiness = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      hardenAiSafetyReadiness,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(hardenAiSafetyReadiness).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing hardening bodies", async () => {
    const inputFromRequest = vi.fn();
    const hardenAiSafetyReadiness = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      request: hardeningRequest({
        "X-Digentra-Tenant-Id": ""
      })
    });
    registerHarnessRoutes(harness, {
      hardenAiSafetyReadiness,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(hardenAiSafetyReadiness).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("hardens AI safety readiness and hydrates the enterprise snapshot", async () => {
    const parsedBody = hardeningInput();
    const inputFromRequest = vi.fn(async () => parsedBody);
    const result = hardeningResult();
    const hardenAiSafetyReadiness = vi.fn(async () => result);
    const readEnterpriseSnapshot = vi.fn(async () => enterpriseSnapshot());
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      hardenAiSafetyReadiness,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: {
        ...result,
        snapshot: enterpriseSnapshot()
      },
      success: true
    });
    expect(inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(hardenAiSafetyReadiness).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: hardeningConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: parsedBody,
      requestId: "req_ai_safety_hardening_routes",
      tenantExternalKey: "tenant_northview"
    });
    expect(readEnterpriseSnapshot).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: hardeningConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      dependencies: options.dependencies,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
  });

  it("preserves delegated authorization errors", async () => {
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      hardenAiSafetyReadiness: vi.fn(async () => {
        throw new TestRouteError(403, "enterprise_permission_denied");
      }),
      readEnterpriseSnapshot
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "enterprise_permission_denied",
      success: false
    });
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("redacts unexpected hardening failures from responses", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      hardenAiSafetyReadiness: vi.fn(async () => {
        throw new Error("postgres://fixture-user:fixture-password@db.invalid");
      }),
      readEnterpriseSnapshot
    });

    try {
      const response = await harness.routes.get(routePath)?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "ai_safety_hardening_unavailable",
        requestId: "req_ai_safety_hardening_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
      expect(consoleError).toHaveBeenCalledWith(
        expect.stringContaining('"error":"ai_safety_hardening_write_model_failed"')
      );
      expect(consoleError.mock.calls.flat().join(" ")).not.toContain("postgres://");
    } finally {
      consoleError.mockRestore();
    }
  });
});
