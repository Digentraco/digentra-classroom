import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerRenewalReadinessHardeningWriteRoutes,
  type WorkerRenewalReadinessHardeningWriteAuthorizationError,
  type WorkerRenewalReadinessHardeningWriteRoutesConfig,
  type WorkerRenewalReadinessHardeningWriteRoutesContext
} from "./renewalReadinessHardeningWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestRenewalReadinessHardeningRequestBody = {
  checklistItemIds?: string[];
  note?: string;
  renewalRiskIds?: string[];
};

type TestRenewalReadinessHardeningResult = {
  customerSuccess: {
    status: "healthy" | "watch" | "at_risk";
  };
  renewalReadiness: {
    status: "ready" | "watch" | "blocked";
  };
};

type TestSnapshot = {
  renewal: {
    readinessStatus: "ready" | "watch" | "blocked";
  };
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerRenewalReadinessHardeningWriteAuthorizationError["status"];

  constructor(
    status: WorkerRenewalReadinessHardeningWriteAuthorizationError["status"],
    code: string
  ) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T10:05:00.000Z");

function renewalReadinessHardeningWriteConfig(
  overrides: Partial<WorkerRenewalReadinessHardeningWriteRoutesConfig> = {}
): WorkerRenewalReadinessHardeningWriteRoutesConfig {
  return {
    renewalReadinessHardeningWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function requestBody(): TestRenewalReadinessHardeningRequestBody {
  return {
    checklistItemIds: ["renewal_health_review", "renewal_export_packet"],
    note: "Harden renewal readiness evidence before executive renewal review.",
    renewalRiskIds: ["contract_risk_low_activation"]
  };
}

function hardeningResult(): TestRenewalReadinessHardeningResult {
  return {
    customerSuccess: {
      status: "watch"
    },
    renewalReadiness: {
      status: "watch"
    }
  };
}

function snapshot(): TestSnapshot {
  return {
    renewal: {
      readinessStatus: "watch"
    }
  };
}

function createRouteHarness(input: {
  config?: WorkerRenewalReadinessHardeningWriteRoutesConfig;
  env?: WorkerRenewalReadinessHardeningWriteRoutesContext<
    WorkerRenewalReadinessHardeningWriteRoutesConfig
  >["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerRenewalReadinessHardeningWriteRoutesContext<
        WorkerRenewalReadinessHardeningWriteRoutesConfig
      >
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? renewalReadinessHardeningWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request(
      "https://api.digentra.example/api/enterprise/renewal/readiness-hardening",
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
  ): WorkerRenewalReadinessHardeningWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerRenewalReadinessHardeningWriteRoutesConfig | string {
    return key === "config" ? config : "req_renewal_readiness_hardening_routes";
  }

  const context: WorkerRenewalReadinessHardeningWriteRoutesContext<
    WorkerRenewalReadinessHardeningWriteRoutesConfig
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
          c: WorkerRenewalReadinessHardeningWriteRoutesContext<
            WorkerRenewalReadinessHardeningWriteRoutesConfig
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
  overrides: Partial<Parameters<typeof registerWorkerRenewalReadinessHardeningWriteRoutes<
    WorkerRenewalReadinessHardeningWriteRoutesConfig,
    TestDependencies,
    TestRenewalReadinessHardeningRequestBody,
    TestRenewalReadinessHardeningResult,
    TestSnapshot
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerRenewalReadinessHardeningWriteRoutes<
    WorkerRenewalReadinessHardeningWriteRoutesConfig,
    TestDependencies,
    TestRenewalReadinessHardeningRequestBody,
    TestRenewalReadinessHardeningResult,
    TestSnapshot
  >>[1] = {
    dependencies,
    hardenRenewalReadiness: vi.fn(async () => hardeningResult()),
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

  registerWorkerRenewalReadinessHardeningWriteRoutes<
    WorkerRenewalReadinessHardeningWriteRoutesConfig,
    TestDependencies,
    TestRenewalReadinessHardeningRequestBody,
    TestRenewalReadinessHardeningResult,
    TestSnapshot
  >(harness.app, options);

  return options;
}

describe("Worker renewal readiness hardening write route", () => {
  it("fails closed when renewal readiness hardening writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const hardenRenewalReadiness = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      config: renewalReadinessHardeningWriteConfig({
        renewalReadinessHardeningWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      hardenRenewalReadiness,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/renewal/readiness-hardening")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_renewal_readiness_hardening_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(hardenRenewalReadiness).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing hardening bodies", async () => {
    const inputFromRequest = vi.fn();
    const hardenRenewalReadiness = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      config: renewalReadinessHardeningWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      hardenRenewalReadiness,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/renewal/readiness-hardening")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(hardenRenewalReadiness).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing hardening bodies", async () => {
    const inputFromRequest = vi.fn();
    const hardenRenewalReadiness = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      hardenRenewalReadiness,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/renewal/readiness-hardening")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(hardenRenewalReadiness).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing hardening bodies", async () => {
    const inputFromRequest = vi.fn();
    const hardenRenewalReadiness = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/renewal/readiness-hardening",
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
      hardenRenewalReadiness,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/renewal/readiness-hardening")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(hardenRenewalReadiness).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("hardens renewal readiness and hydrates the enterprise snapshot", async () => {
    const parsedBody = requestBody();
    const inputFromRequest = vi.fn(async () => parsedBody);
    const hardenRenewalReadiness = vi.fn(async () => hardeningResult());
    const readEnterpriseSnapshot = vi.fn(async () => snapshot());
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      hardenRenewalReadiness,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/renewal/readiness-hardening")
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
    expect(hardenRenewalReadiness).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: renewalReadinessHardeningWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: parsedBody,
      requestId: "req_renewal_readiness_hardening_routes",
      tenantExternalKey: "tenant_northview"
    });
    expect(readEnterpriseSnapshot).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: renewalReadinessHardeningWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      dependencies: options.dependencies,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      hardenRenewalReadiness: vi.fn(async () => {
        throw new TestRouteError(403, "enterprise_permission_required");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/renewal/readiness-hardening")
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
      hardenRenewalReadiness: vi.fn(async () => {
        throw new Error("postgres://fixture-user:fixture-password@db.invalid");
      })
    });

    try {
      const response = await harness.routes
        .get("/api/enterprise/renewal/readiness-hardening")
        ?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "renewal_readiness_hardening_unavailable",
        requestId: "req_renewal_readiness_hardening_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("password");
      expect(consoleError).toHaveBeenCalledWith(
        JSON.stringify({
          error: "renewal_readiness_hardening_write_model_failed",
          errorType: "Error",
          requestId: "req_renewal_readiness_hardening_routes",
          service: serviceName
        })
      );
    } finally {
      consoleError.mockRestore();
    }
  });
});
