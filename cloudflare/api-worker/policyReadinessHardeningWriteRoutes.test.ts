import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerPolicyReadinessHardeningWriteRoutes,
  type WorkerPolicyReadinessHardeningWriteAuthorizationError,
  type WorkerPolicyReadinessHardeningWriteRoutesConfig,
  type WorkerPolicyReadinessHardeningWriteRoutesContext
} from "./policyReadinessHardeningWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestPolicyReadinessHardeningRequestBody = {
  note?: string;
};

type TestPolicyReadinessHardeningResult = {
  policyReadiness: {
    status: "ready" | "watch" | "blocked";
  };
  remediation: {
    status: "queued" | "complete";
  };
};

type TestSnapshot = {
  compliance: {
    openViolationCount: number;
  };
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerPolicyReadinessHardeningWriteAuthorizationError["status"];

  constructor(
    status: WorkerPolicyReadinessHardeningWriteAuthorizationError["status"],
    code: string
  ) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const routePath = "/api/enterprise/security/policy-readiness-hardening";
const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T10:20:00.000Z");

function policyReadinessHardeningWriteConfig(
  overrides: Partial<WorkerPolicyReadinessHardeningWriteRoutesConfig> = {}
): WorkerPolicyReadinessHardeningWriteRoutesConfig {
  return {
    policyReadinessHardeningWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function requestBody(): TestPolicyReadinessHardeningRequestBody {
  return {
    note: "Harden policy readiness evidence before customer launch."
  };
}

function hardeningResult(): TestPolicyReadinessHardeningResult {
  return {
    policyReadiness: {
      status: "watch"
    },
    remediation: {
      status: "queued"
    }
  };
}

function snapshot(): TestSnapshot {
  return {
    compliance: {
      openViolationCount: 2
    }
  };
}

function createRouteHarness(input: {
  config?: WorkerPolicyReadinessHardeningWriteRoutesConfig;
  env?: WorkerPolicyReadinessHardeningWriteRoutesContext<
    WorkerPolicyReadinessHardeningWriteRoutesConfig
  >["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerPolicyReadinessHardeningWriteRoutesContext<
        WorkerPolicyReadinessHardeningWriteRoutesConfig
      >
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? policyReadinessHardeningWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/security/policy-readiness-hardening", {
      body: JSON.stringify(requestBody()),
      headers: {
        "Content-Type": "application/json",
        "X-Digentra-Tenant-Id": "tenant_northview"
      },
      method: "POST"
    });

  function getContextValue(
    key: "config"
  ): WorkerPolicyReadinessHardeningWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerPolicyReadinessHardeningWriteRoutesConfig | string {
    return key === "config" ? config : "req_policy_readiness_hardening_routes";
  }

  const context: WorkerPolicyReadinessHardeningWriteRoutesContext<
    WorkerPolicyReadinessHardeningWriteRoutesConfig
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
          c: WorkerPolicyReadinessHardeningWriteRoutesContext<
            WorkerPolicyReadinessHardeningWriteRoutesConfig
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
  overrides: Partial<Parameters<typeof registerWorkerPolicyReadinessHardeningWriteRoutes<
    WorkerPolicyReadinessHardeningWriteRoutesConfig,
    TestDependencies,
    TestPolicyReadinessHardeningRequestBody,
    TestPolicyReadinessHardeningResult,
    TestSnapshot
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerPolicyReadinessHardeningWriteRoutes<
    WorkerPolicyReadinessHardeningWriteRoutesConfig,
    TestDependencies,
    TestPolicyReadinessHardeningRequestBody,
    TestPolicyReadinessHardeningResult,
    TestSnapshot
  >>[1] = {
    dependencies,
    hardenPolicyReadiness: vi.fn(async () => hardeningResult()),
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

  registerWorkerPolicyReadinessHardeningWriteRoutes<
    WorkerPolicyReadinessHardeningWriteRoutesConfig,
    TestDependencies,
    TestPolicyReadinessHardeningRequestBody,
    TestPolicyReadinessHardeningResult,
    TestSnapshot
  >(harness.app, options);

  return options;
}

describe("Worker policy readiness hardening write route", () => {
  it("fails closed when policy readiness hardening writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const hardenPolicyReadiness = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      config: policyReadinessHardeningWriteConfig({
        policyReadinessHardeningWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      hardenPolicyReadiness,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_policy_readiness_hardening_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(hardenPolicyReadiness).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing hardening bodies", async () => {
    const inputFromRequest = vi.fn();
    const hardenPolicyReadiness = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      config: policyReadinessHardeningWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      hardenPolicyReadiness,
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
    expect(hardenPolicyReadiness).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing hardening bodies", async () => {
    const inputFromRequest = vi.fn();
    const hardenPolicyReadiness = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      hardenPolicyReadiness,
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
    expect(hardenPolicyReadiness).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing hardening bodies", async () => {
    const inputFromRequest = vi.fn();
    const hardenPolicyReadiness = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/security/policy-readiness-hardening",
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
      hardenPolicyReadiness,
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
    expect(hardenPolicyReadiness).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("hardens policy readiness and hydrates the enterprise snapshot", async () => {
    const parsedBody = requestBody();
    const inputFromRequest = vi.fn(async () => parsedBody);
    const hardenPolicyReadiness = vi.fn(async () => hardeningResult());
    const readEnterpriseSnapshot = vi.fn(async () => snapshot());
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      hardenPolicyReadiness,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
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
    expect(hardenPolicyReadiness).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: policyReadinessHardeningWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: parsedBody,
      requestId: "req_policy_readiness_hardening_routes",
      tenantExternalKey: "tenant_northview"
    });
    expect(readEnterpriseSnapshot).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: policyReadinessHardeningWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      dependencies: options.dependencies,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      hardenPolicyReadiness: vi.fn(async () => {
        throw new TestRouteError(403, "enterprise_permission_required");
      })
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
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
      hardenPolicyReadiness: vi.fn(async () => {
        throw new Error("postgres://fixture-user:fixture-password@db.invalid");
      })
    });

    try {
      const response = await harness.routes.get(routePath)?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "policy_readiness_hardening_unavailable",
        requestId: "req_policy_readiness_hardening_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(consoleError).toHaveBeenCalledWith(
        expect.stringContaining('"error":"policy_readiness_hardening_write_model_failed"')
      );
      expect(consoleError.mock.calls.flat().join(" ")).not.toContain("postgres://");
    } finally {
      consoleError.mockRestore();
    }
  });
});
