import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerAiOperationsReadRoutes,
  type WorkerAiOperationsReadAuthorizationError,
  type WorkerAiOperationsReadRoutesConfig,
  type WorkerAiOperationsReadRoutesContext
} from "./aiOperationsReadRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-04T19:00:00.000Z");

function aiOperationsReadConfig(
  overrides: Partial<WorkerAiOperationsReadRoutesConfig> = {}
): WorkerAiOperationsReadRoutesConfig {
  return {
    aiOperationsEvidenceReadModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerAiOperationsReadRoutesConfig;
  env?: WorkerAiOperationsReadRoutesContext<WorkerAiOperationsReadRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerAiOperationsReadRoutesContext<WorkerAiOperationsReadRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? aiOperationsReadConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request(
      "https://api.digentra.example/api/enterprise/ai/operations-evidence?category=provider_failover",
      {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }
    );

  function getContextValue(key: "config"): WorkerAiOperationsReadRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerAiOperationsReadRoutesConfig | string {
    return key === "config" ? config : "req_ai_operations_read_routes";
  }

  const context: WorkerAiOperationsReadRoutesContext<WorkerAiOperationsReadRoutesConfig> = {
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
          c: WorkerAiOperationsReadRoutesContext<WorkerAiOperationsReadRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerAiOperationsReadRoutes<
    WorkerAiOperationsReadRoutesConfig,
    TestDependencies
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerAiOperationsReadRoutes<
    WorkerAiOperationsReadRoutesConfig,
    TestDependencies
  >>[1] = {
    dependencies,
    filtersFromRequest: vi.fn(() => ({ category: "provider_failover" })),
    isAuthorizationError: () => undefined,
    now: () => fixedNow,
    readAiOperationsEvidence: vi.fn(async () => ({ records: [] })),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerAiOperationsReadRoutes<
    WorkerAiOperationsReadRoutesConfig,
    TestDependencies
  >(harness.app, options);

  return options;
}

describe("Worker AI operations read routes", () => {
  it("fails closed when operations evidence reads are disabled", async () => {
    const readAiOperationsEvidence = vi.fn();
    const harness = createRouteHarness({
      config: aiOperationsReadConfig({
        aiOperationsEvidenceReadModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, { readAiOperationsEvidence });

    const response = await harness.routes
      .get("/api/enterprise/ai/operations-evidence")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_ai_operations_evidence_read_model_route_disabled",
      success: false
    });
    expect(readAiOperationsEvidence).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before operations evidence reads", async () => {
    const readAiOperationsEvidence = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, { readAiOperationsEvidence });

    const response = await harness.routes
      .get("/api/enterprise/ai/operations-evidence")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(readAiOperationsEvidence).not.toHaveBeenCalled();
  });

  it("passes parsed filters to the delegated reader", async () => {
    const filters = {
      category: "provider_failover",
      status: "passed"
    };
    const filtersFromRequest = vi.fn(() => filters);
    const readAiOperationsEvidence = vi.fn(async () => ({ records: [{ id: "evidence_001" }] }));
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      filtersFromRequest,
      readAiOperationsEvidence
    });

    const response = await harness.routes
      .get("/api/enterprise/ai/operations-evidence")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: {
        records: [{ id: "evidence_001" }]
      },
      success: true
    });
    expect(filtersFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(readAiOperationsEvidence).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: aiOperationsReadConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      filters,
      now: fixedNow,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const authorizationError: WorkerAiOperationsReadAuthorizationError = {
      code: "enterprise_session_required",
      status: 401
    };
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      isAuthorizationError: () => authorizationError,
      readAiOperationsEvidence: vi.fn(async () => {
        throw new Error("simulated evidence failure");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/ai/operations-evidence")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(401);
    expect(body).toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("simulated evidence failure");
  });
});
