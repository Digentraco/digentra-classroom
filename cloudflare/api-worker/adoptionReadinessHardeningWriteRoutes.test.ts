import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerAdoptionReadinessHardeningWriteRoutes,
  type WorkerAdoptionReadinessHardeningWriteAuthorizationError,
  type WorkerAdoptionReadinessHardeningWriteRoutesConfig,
  type WorkerAdoptionReadinessHardeningWriteRoutesContext
} from "./adoptionReadinessHardeningWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestAdoptionReadinessHardeningRequestBody = {
  checklistItemIds?: string[];
  note?: string;
  riskSignalIds?: string[];
};

type TestAdoptionReadinessHardeningResult = {
  adoptionReadiness: {
    status: "ready" | "watch" | "blocked";
  };
  customerSuccess: {
    status: "healthy" | "watch" | "at_risk";
  };
};

type TestSnapshot = {
  adoption: {
    readinessStatus: "ready" | "watch" | "blocked";
  };
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerAdoptionReadinessHardeningWriteAuthorizationError["status"];

  constructor(
    status: WorkerAdoptionReadinessHardeningWriteAuthorizationError["status"],
    code: string
  ) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T09:15:00.000Z");

function adoptionReadinessHardeningWriteConfig(
  overrides: Partial<WorkerAdoptionReadinessHardeningWriteRoutesConfig> = {}
): WorkerAdoptionReadinessHardeningWriteRoutesConfig {
  return {
    adoptionReadinessHardeningWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function requestBody(): TestAdoptionReadinessHardeningRequestBody {
  return {
    checklistItemIds: ["adoption_usage_signals", "adoption_training_plan"],
    note: "Harden adoption readiness evidence before renewal review.",
    riskSignalIds: ["low_teacher_activation"]
  };
}

function hardeningResult(): TestAdoptionReadinessHardeningResult {
  return {
    adoptionReadiness: {
      status: "watch"
    },
    customerSuccess: {
      status: "watch"
    }
  };
}

function snapshot(): TestSnapshot {
  return {
    adoption: {
      readinessStatus: "watch"
    }
  };
}

function createRouteHarness(input: {
  config?: WorkerAdoptionReadinessHardeningWriteRoutesConfig;
  env?: WorkerAdoptionReadinessHardeningWriteRoutesContext<
    WorkerAdoptionReadinessHardeningWriteRoutesConfig
  >["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerAdoptionReadinessHardeningWriteRoutesContext<
        WorkerAdoptionReadinessHardeningWriteRoutesConfig
      >
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? adoptionReadinessHardeningWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request(
      "https://api.digentra.example/api/enterprise/adoption/readiness-hardening",
      {
        body: JSON.stringify(requestBody()),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }
    );

  function getContextValue(
    key: "config"
  ): WorkerAdoptionReadinessHardeningWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerAdoptionReadinessHardeningWriteRoutesConfig | string {
    return key === "config" ? config : "req_adoption_readiness_hardening_routes";
  }

  const context: WorkerAdoptionReadinessHardeningWriteRoutesContext<
    WorkerAdoptionReadinessHardeningWriteRoutesConfig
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
          c: WorkerAdoptionReadinessHardeningWriteRoutesContext<
            WorkerAdoptionReadinessHardeningWriteRoutesConfig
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
  overrides: Partial<Parameters<typeof registerWorkerAdoptionReadinessHardeningWriteRoutes<
    WorkerAdoptionReadinessHardeningWriteRoutesConfig,
    TestDependencies,
    TestAdoptionReadinessHardeningRequestBody,
    TestAdoptionReadinessHardeningResult,
    TestSnapshot
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerAdoptionReadinessHardeningWriteRoutes<
    WorkerAdoptionReadinessHardeningWriteRoutesConfig,
    TestDependencies,
    TestAdoptionReadinessHardeningRequestBody,
    TestAdoptionReadinessHardeningResult,
    TestSnapshot
  >>[1] = {
    dependencies,
    hardenAdoptionReadiness: vi.fn(async () => hardeningResult()),
    inputFromRequest: vi.fn(async () => requestBody()),
    isAuthorizationError: (error) =>
      error instanceof TestRouteError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined,
    now: () => fixedNow,
    readEnterpriseSnapshot: vi.fn(async () => snapshot()),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerAdoptionReadinessHardeningWriteRoutes<
    WorkerAdoptionReadinessHardeningWriteRoutesConfig,
    TestDependencies,
    TestAdoptionReadinessHardeningRequestBody,
    TestAdoptionReadinessHardeningResult,
    TestSnapshot
  >(harness.app, options);

  return options;
}

describe("Worker adoption readiness hardening write route", () => {
  it("fails closed when adoption readiness hardening writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const hardenAdoptionReadiness = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      config: adoptionReadinessHardeningWriteConfig({
        adoptionReadinessHardeningWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      hardenAdoptionReadiness,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/adoption/readiness-hardening")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_adoption_readiness_hardening_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(hardenAdoptionReadiness).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing hardening bodies", async () => {
    const inputFromRequest = vi.fn();
    const hardenAdoptionReadiness = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      config: adoptionReadinessHardeningWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      hardenAdoptionReadiness,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/adoption/readiness-hardening")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(hardenAdoptionReadiness).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing hardening bodies", async () => {
    const inputFromRequest = vi.fn();
    const hardenAdoptionReadiness = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      hardenAdoptionReadiness,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/adoption/readiness-hardening")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(hardenAdoptionReadiness).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing hardening bodies", async () => {
    const inputFromRequest = vi.fn();
    const hardenAdoptionReadiness = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/adoption/readiness-hardening",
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
      hardenAdoptionReadiness,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/adoption/readiness-hardening")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(hardenAdoptionReadiness).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("hardens adoption readiness and hydrates the enterprise snapshot", async () => {
    const parsedBody = requestBody();
    const inputFromRequest = vi.fn(async () => parsedBody);
    const hardenAdoptionReadiness = vi.fn(async () => hardeningResult());
    const readEnterpriseSnapshot = vi.fn(async () => snapshot());
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      hardenAdoptionReadiness,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/adoption/readiness-hardening")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: {
        ...hardeningResult(),
        snapshot: snapshot()
      },
      success: true
    });
    expect(inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(hardenAdoptionReadiness).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: adoptionReadinessHardeningWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: parsedBody,
      requestId: "req_adoption_readiness_hardening_routes",
      tenantExternalKey: "tenant_northview"
    });
    expect(readEnterpriseSnapshot).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: adoptionReadinessHardeningWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      dependencies: options.dependencies,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      hardenAdoptionReadiness: vi.fn(async () => {
        throw new TestRouteError(403, "enterprise_permission_required");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/adoption/readiness-hardening")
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
      hardenAdoptionReadiness: vi.fn(async () => {
        throw new Error("postgres://fixture-user:fixture-password@db.invalid");
      })
    });

    try {
      const response = await harness.routes
        .get("/api/enterprise/adoption/readiness-hardening")
        ?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "adoption_readiness_hardening_unavailable",
        requestId: "req_adoption_readiness_hardening_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("password");
      expect(consoleError).toHaveBeenCalledWith(
        JSON.stringify({
          error: "adoption_readiness_hardening_write_model_failed",
          errorType: "Error",
          requestId: "req_adoption_readiness_hardening_routes",
          service: serviceName
        })
      );
    } finally {
      consoleError.mockRestore();
    }
  });
});
