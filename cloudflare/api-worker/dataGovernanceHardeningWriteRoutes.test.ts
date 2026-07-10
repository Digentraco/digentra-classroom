import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerDataGovernanceHardeningWriteRoutes,
  type WorkerDataGovernanceHardeningWriteAuthorizationError,
  type WorkerDataGovernanceHardeningWriteRoutesConfig,
  type WorkerDataGovernanceHardeningWriteRoutesContext
} from "./dataGovernanceHardeningWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestHardeningInput = {
  subjectRequestStatus: "fulfilled" | "rejected";
};

type TestHardeningResult = {
  openDataSubjectRequests: number;
  procurementReadiness: {
    status: "ready" | "needs_attention";
  };
  trustEvidence: {
    status: "ready" | "needs_attention";
  };
  updatedRequestIds: string[];
};

type TestEnterpriseSnapshot = {
  dataSubjectRequests: {
    id: string;
  }[];
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerDataGovernanceHardeningWriteAuthorizationError["status"];

  constructor(
    status: WorkerDataGovernanceHardeningWriteAuthorizationError["status"],
    code: string
  ) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const routePath = "/api/enterprise/security/data-governance-hardening";
const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-06T13:10:00.000Z");

function hardeningConfig(
  overrides: Partial<WorkerDataGovernanceHardeningWriteRoutesConfig> = {}
): WorkerDataGovernanceHardeningWriteRoutesConfig {
  return {
    dataGovernanceHardeningWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function hardeningInput(): TestHardeningInput {
  return {
    subjectRequestStatus: "fulfilled"
  };
}

function hardeningResult(): TestHardeningResult {
  return {
    openDataSubjectRequests: 0,
    procurementReadiness: {
      status: "ready"
    },
    trustEvidence: {
      status: "ready"
    },
    updatedRequestIds: ["dsr_export_open"]
  };
}

function enterpriseSnapshot(): TestEnterpriseSnapshot {
  return {
    dataSubjectRequests: [
      {
        id: "dsr_export_open"
      }
    ]
  };
}

function hardeningRequest(headers: Record<string, string> = {}) {
  return new Request("https://api.digentra.example/api/enterprise/security/data-governance-hardening", {
    body: JSON.stringify({
      subjectRequestStatus: "fulfilled"
    }),
    headers: {
      "Content-Type": "application/json",
      "X-Digentra-Tenant-Id": "tenant_northview",
      ...headers
    },
    method: "POST"
  });
}

function createRouteHarness(input: {
  config?: WorkerDataGovernanceHardeningWriteRoutesConfig;
  env?: WorkerDataGovernanceHardeningWriteRoutesContext<
    WorkerDataGovernanceHardeningWriteRoutesConfig
  >["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerDataGovernanceHardeningWriteRoutesContext<
        WorkerDataGovernanceHardeningWriteRoutesConfig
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

  function getContextValue(key: "config"): WorkerDataGovernanceHardeningWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerDataGovernanceHardeningWriteRoutesConfig | string {
    return key === "config" ? config : "req_data_governance_hardening_routes";
  }

  const context: WorkerDataGovernanceHardeningWriteRoutesContext<
    WorkerDataGovernanceHardeningWriteRoutesConfig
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
          c: WorkerDataGovernanceHardeningWriteRoutesContext<
            WorkerDataGovernanceHardeningWriteRoutesConfig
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
  overrides: Partial<Parameters<typeof registerWorkerDataGovernanceHardeningWriteRoutes<
    WorkerDataGovernanceHardeningWriteRoutesConfig,
    TestDependencies,
    TestHardeningInput,
    TestHardeningResult,
    TestEnterpriseSnapshot
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerDataGovernanceHardeningWriteRoutes<
    WorkerDataGovernanceHardeningWriteRoutesConfig,
    TestDependencies,
    TestHardeningInput,
    TestHardeningResult,
    TestEnterpriseSnapshot
  >>[1] = {
    dependencies,
    hardenDataGovernanceReadiness: vi.fn(async () => hardeningResult()),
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

  registerWorkerDataGovernanceHardeningWriteRoutes<
    WorkerDataGovernanceHardeningWriteRoutesConfig,
    TestDependencies,
    TestHardeningInput,
    TestHardeningResult,
    TestEnterpriseSnapshot
  >(harness.app, options);

  return options;
}

describe("Worker data governance hardening write route", () => {
  it("fails closed when data governance hardening writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const hardenDataGovernanceReadiness = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      config: hardeningConfig({
        dataGovernanceHardeningWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      hardenDataGovernanceReadiness,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_data_governance_hardening_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(hardenDataGovernanceReadiness).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing hardening bodies", async () => {
    const inputFromRequest = vi.fn();
    const hardenDataGovernanceReadiness = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      config: hardeningConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      hardenDataGovernanceReadiness,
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
    expect(hardenDataGovernanceReadiness).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing hardening bodies", async () => {
    const inputFromRequest = vi.fn();
    const hardenDataGovernanceReadiness = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      hardenDataGovernanceReadiness,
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
    expect(hardenDataGovernanceReadiness).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing hardening bodies", async () => {
    const inputFromRequest = vi.fn();
    const hardenDataGovernanceReadiness = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      request: hardeningRequest({
        "X-Digentra-Tenant-Id": ""
      })
    });
    registerHarnessRoutes(harness, {
      hardenDataGovernanceReadiness,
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
    expect(hardenDataGovernanceReadiness).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("hardens data governance readiness and hydrates the enterprise snapshot", async () => {
    const parsedBody = hardeningInput();
    const inputFromRequest = vi.fn(async () => parsedBody);
    const result = hardeningResult();
    const hardenDataGovernanceReadiness = vi.fn(async () => result);
    const readEnterpriseSnapshot = vi.fn(async () => enterpriseSnapshot());
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      hardenDataGovernanceReadiness,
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
    expect(hardenDataGovernanceReadiness).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: hardeningConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: parsedBody,
      requestId: "req_data_governance_hardening_routes",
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
      hardenDataGovernanceReadiness: vi.fn(async () => {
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
      hardenDataGovernanceReadiness: vi.fn(async () => {
        throw new Error("postgres://fixture-user:fixture-password@db.invalid");
      }),
      readEnterpriseSnapshot
    });

    try {
      const response = await harness.routes.get(routePath)?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "data_governance_hardening_unavailable",
        requestId: "req_data_governance_hardening_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
      expect(consoleError).toHaveBeenCalledWith(
        expect.stringContaining('"error":"data_governance_hardening_write_model_failed"')
      );
      expect(consoleError.mock.calls.flat().join(" ")).not.toContain("postgres://");
    } finally {
      consoleError.mockRestore();
    }
  });
});
