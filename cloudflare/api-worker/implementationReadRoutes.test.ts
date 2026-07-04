import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerImplementationReadRoutes,
  type WorkerImplementationReadAuthorizationError,
  type WorkerImplementationReadRoutesConfig,
  type WorkerImplementationReadRoutesContext
} from "./implementationReadRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-04T15:30:00.000Z");

function implementationReadConfig(
  overrides: Partial<WorkerImplementationReadRoutesConfig> = {}
): WorkerImplementationReadRoutesConfig {
  return {
    implementationReadinessReadModelEnabled: true,
    launchEvidenceReadModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerImplementationReadRoutesConfig;
  env?: WorkerImplementationReadRoutesContext<WorkerImplementationReadRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerImplementationReadRoutesContext<WorkerImplementationReadRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? implementationReadConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/implementation-readiness", {
      headers: {
        "X-Digentra-Tenant-Id": "tenant_northview"
      }
    });

  function getContextValue(key: "config"): WorkerImplementationReadRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerImplementationReadRoutesConfig | string {
    return key === "config" ? config : "req_implementation_read_routes";
  }

  const context: WorkerImplementationReadRoutesContext<WorkerImplementationReadRoutesConfig> = {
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
          c: WorkerImplementationReadRoutesContext<WorkerImplementationReadRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerImplementationReadRoutes<
    WorkerImplementationReadRoutesConfig,
    TestDependencies
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerImplementationReadRoutes<
    WorkerImplementationReadRoutesConfig,
    TestDependencies
  >>[1] = {
    dependencies,
    isAuthorizationError: () => undefined,
    now: () => fixedNow,
    readImplementationReadiness: vi.fn(async () => ({ launch: "ready" })),
    readLaunchEvidence: vi.fn(async () => ({ evidence: [] })),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerImplementationReadRoutes<
    WorkerImplementationReadRoutesConfig,
    TestDependencies
  >(harness.app, options);

  return options;
}

describe("Worker implementation read routes", () => {
  it("fails closed when implementation readiness reads are disabled", async () => {
    const readImplementationReadiness = vi.fn();
    const harness = createRouteHarness({
      config: implementationReadConfig({
        implementationReadinessReadModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, { readImplementationReadiness });

    const response = await harness.routes
      .get("/api/enterprise/implementation-readiness")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_implementation_readiness_read_model_route_disabled",
      success: false
    });
    expect(readImplementationReadiness).not.toHaveBeenCalled();
  });

  it("requires tenant-scoped Hyperdrive readiness before launch evidence reads", async () => {
    const readLaunchEvidence = vi.fn();
    const harness = createRouteHarness({
      config: implementationReadConfig({
        tenantDataHyperdriveCacheDisabled: false
      }),
      request: new Request("https://api.digentra.example/api/enterprise/implementation/launch-evidence", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      })
    });
    registerHarnessRoutes(harness, { readLaunchEvidence });

    const response = await harness.routes
      .get("/api/enterprise/implementation/launch-evidence")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(readLaunchEvidence).not.toHaveBeenCalled();
  });

  it("requires explicit tenant headers before implementation reads", async () => {
    const readImplementationReadiness = vi.fn();
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/implementation-readiness")
    });
    registerHarnessRoutes(harness, { readImplementationReadiness });

    const response = await harness.routes
      .get("/api/enterprise/implementation-readiness")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(readImplementationReadiness).not.toHaveBeenCalled();
  });

  it("returns implementation readiness from the delegated reader", async () => {
    const readImplementationReadiness = vi.fn(async () => ({ status: "ready" }));
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, { readImplementationReadiness });

    const response = await harness.routes
      .get("/api/enterprise/implementation-readiness")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      readiness: {
        status: "ready"
      },
      success: true
    });
    expect(readImplementationReadiness).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: implementationReadConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("returns launch evidence packets from the delegated reader", async () => {
    const readLaunchEvidence = vi.fn(async () => ({ approvals: [] }));
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/implementation/launch-evidence", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      })
    });
    const options = registerHarnessRoutes(harness, { readLaunchEvidence });

    const response = await harness.routes
      .get("/api/enterprise/implementation/launch-evidence")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      packet: {
        approvals: []
      },
      success: true
    });
    expect(readLaunchEvidence).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: implementationReadConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      generatedAt: fixedNow,
      now: fixedNow,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const authorizationError: WorkerImplementationReadAuthorizationError = {
      code: "enterprise_permission_denied",
      status: 403
    };
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      isAuthorizationError: () => authorizationError,
      readImplementationReadiness: vi.fn(async () => {
        throw new Error("simulated implementation failure");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/implementation-readiness")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "enterprise_permission_denied",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("simulated implementation failure");
  });
});
