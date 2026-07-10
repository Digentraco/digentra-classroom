import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerLaunchApprovalHardeningWriteRoutes,
  type WorkerLaunchApprovalHardeningWriteAuthorizationError,
  type WorkerLaunchApprovalHardeningWriteRoutesConfig,
  type WorkerLaunchApprovalHardeningWriteRoutesContext
} from "./launchApprovalHardeningWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestLaunchApprovalHardeningRequestBody = {
  acknowledgeProcurementRisk?: boolean;
  checklistItemIds?: string[];
  note?: string;
};

type TestLaunchApprovalHardeningResult = {
  approvalGate: {
    status: "approved" | "blocked" | "pending";
  };
  launchReadiness: {
    status: "ready" | "watch" | "blocked";
  };
  procurementReadiness: {
    status: "ready" | "watch" | "blocked";
  };
};

type TestSnapshot = {
  implementation: {
    approvalStatus: "approved" | "blocked" | "pending";
  };
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerLaunchApprovalHardeningWriteAuthorizationError["status"];

  constructor(
    status: WorkerLaunchApprovalHardeningWriteAuthorizationError["status"],
    code: string
  ) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T08:30:00.000Z");

function launchApprovalHardeningWriteConfig(
  overrides: Partial<WorkerLaunchApprovalHardeningWriteRoutesConfig> = {}
): WorkerLaunchApprovalHardeningWriteRoutesConfig {
  return {
    launchApprovalHardeningWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function requestBody(): TestLaunchApprovalHardeningRequestBody {
  return {
    acknowledgeProcurementRisk: true,
    checklistItemIds: ["approval_procurement", "approval_security"],
    note: "Harden launch approval evidence before signed go-live."
  };
}

function hardeningResult(): TestLaunchApprovalHardeningResult {
  return {
    approvalGate: {
      status: "pending"
    },
    launchReadiness: {
      status: "watch"
    },
    procurementReadiness: {
      status: "watch"
    }
  };
}

function snapshot(): TestSnapshot {
  return {
    implementation: {
      approvalStatus: "pending"
    }
  };
}

function createRouteHarness(input: {
  config?: WorkerLaunchApprovalHardeningWriteRoutesConfig;
  env?: WorkerLaunchApprovalHardeningWriteRoutesContext<
    WorkerLaunchApprovalHardeningWriteRoutesConfig
  >["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerLaunchApprovalHardeningWriteRoutesContext<
        WorkerLaunchApprovalHardeningWriteRoutesConfig
      >
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? launchApprovalHardeningWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request(
      "https://api.digentra.example/api/enterprise/implementation/launch-approval-hardening",
      {
        body: JSON.stringify(requestBody()),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }
    );

  function getContextValue(key: "config"): WorkerLaunchApprovalHardeningWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerLaunchApprovalHardeningWriteRoutesConfig | string {
    return key === "config" ? config : "req_launch_approval_hardening_routes";
  }

  const context: WorkerLaunchApprovalHardeningWriteRoutesContext<
    WorkerLaunchApprovalHardeningWriteRoutesConfig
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
          c: WorkerLaunchApprovalHardeningWriteRoutesContext<
            WorkerLaunchApprovalHardeningWriteRoutesConfig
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
  overrides: Partial<Parameters<typeof registerWorkerLaunchApprovalHardeningWriteRoutes<
    WorkerLaunchApprovalHardeningWriteRoutesConfig,
    TestDependencies,
    TestLaunchApprovalHardeningRequestBody,
    TestLaunchApprovalHardeningResult,
    TestSnapshot
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerLaunchApprovalHardeningWriteRoutes<
    WorkerLaunchApprovalHardeningWriteRoutesConfig,
    TestDependencies,
    TestLaunchApprovalHardeningRequestBody,
    TestLaunchApprovalHardeningResult,
    TestSnapshot
  >>[1] = {
    dependencies,
    hardenLaunchApproval: vi.fn(async () => hardeningResult()),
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

  registerWorkerLaunchApprovalHardeningWriteRoutes<
    WorkerLaunchApprovalHardeningWriteRoutesConfig,
    TestDependencies,
    TestLaunchApprovalHardeningRequestBody,
    TestLaunchApprovalHardeningResult,
    TestSnapshot
  >(harness.app, options);

  return options;
}

describe("Worker launch approval hardening write route", () => {
  it("fails closed when launch approval hardening writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const hardenLaunchApproval = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      config: launchApprovalHardeningWriteConfig({
        launchApprovalHardeningWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      hardenLaunchApproval,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/implementation/launch-approval-hardening")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_launch_approval_hardening_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(hardenLaunchApproval).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing hardening bodies", async () => {
    const inputFromRequest = vi.fn();
    const hardenLaunchApproval = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      config: launchApprovalHardeningWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      hardenLaunchApproval,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/implementation/launch-approval-hardening")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(hardenLaunchApproval).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing hardening bodies", async () => {
    const inputFromRequest = vi.fn();
    const hardenLaunchApproval = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      hardenLaunchApproval,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/implementation/launch-approval-hardening")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(hardenLaunchApproval).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing hardening bodies", async () => {
    const inputFromRequest = vi.fn();
    const hardenLaunchApproval = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/implementation/launch-approval-hardening",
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
      hardenLaunchApproval,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/implementation/launch-approval-hardening")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(hardenLaunchApproval).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("hardens launch approval and hydrates the enterprise snapshot", async () => {
    const parsedBody = requestBody();
    const inputFromRequest = vi.fn(async () => parsedBody);
    const hardenLaunchApproval = vi.fn(async () => hardeningResult());
    const readEnterpriseSnapshot = vi.fn(async () => snapshot());
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      hardenLaunchApproval,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/implementation/launch-approval-hardening")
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
    expect(hardenLaunchApproval).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: launchApprovalHardeningWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: parsedBody,
      requestId: "req_launch_approval_hardening_routes",
      tenantExternalKey: "tenant_northview"
    });
    expect(readEnterpriseSnapshot).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: launchApprovalHardeningWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      dependencies: options.dependencies,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      hardenLaunchApproval: vi.fn(async () => {
        throw new TestRouteError(403, "enterprise_permission_required");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/implementation/launch-approval-hardening")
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
      hardenLaunchApproval: vi.fn(async () => {
        throw new Error("postgres://fixture-user:fixture-password@db.invalid");
      })
    });

    try {
      const response = await harness.routes
        .get("/api/enterprise/implementation/launch-approval-hardening")
        ?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "launch_approval_hardening_unavailable",
        requestId: "req_launch_approval_hardening_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("password");
      expect(consoleError).toHaveBeenCalledWith(
        JSON.stringify({
          error: "launch_approval_hardening_write_model_failed",
          errorType: "Error",
          requestId: "req_launch_approval_hardening_routes",
          service: serviceName
        })
      );
    } finally {
      consoleError.mockRestore();
    }
  });
});
