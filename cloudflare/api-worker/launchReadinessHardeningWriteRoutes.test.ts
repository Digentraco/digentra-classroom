import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerLaunchReadinessHardeningWriteRoutes,
  type WorkerLaunchReadinessHardeningWriteAuthorizationError,
  type WorkerLaunchReadinessHardeningWriteRoutesConfig,
  type WorkerLaunchReadinessHardeningWriteRoutesContext
} from "./launchReadinessHardeningWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestLaunchReadinessHardeningRequestBody = {
  checklistItemIds?: string[];
  note?: string;
};

type TestLaunchReadinessHardeningResult = {
  checklist: {
    completed: number;
    total: number;
  };
  launchReadiness: {
    status: "ready" | "watch" | "blocked";
  };
};

type TestSnapshot = {
  implementation: {
    readinessStatus: "ready" | "watch" | "blocked";
  };
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerLaunchReadinessHardeningWriteAuthorizationError["status"];

  constructor(
    status: WorkerLaunchReadinessHardeningWriteAuthorizationError["status"],
    code: string
  ) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T07:45:00.000Z");

function launchReadinessHardeningWriteConfig(
  overrides: Partial<WorkerLaunchReadinessHardeningWriteRoutesConfig> = {}
): WorkerLaunchReadinessHardeningWriteRoutesConfig {
  return {
    launchReadinessHardeningWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function requestBody(): TestLaunchReadinessHardeningRequestBody {
  return {
    checklistItemIds: ["launch_checklist_sso", "launch_checklist_backup"],
    note: "Harden launch readiness evidence before district go-live."
  };
}

function hardeningResult(): TestLaunchReadinessHardeningResult {
  return {
    checklist: {
      completed: 2,
      total: 4
    },
    launchReadiness: {
      status: "watch"
    }
  };
}

function snapshot(): TestSnapshot {
  return {
    implementation: {
      readinessStatus: "watch"
    }
  };
}

function createRouteHarness(input: {
  config?: WorkerLaunchReadinessHardeningWriteRoutesConfig;
  env?: WorkerLaunchReadinessHardeningWriteRoutesContext<
    WorkerLaunchReadinessHardeningWriteRoutesConfig
  >["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerLaunchReadinessHardeningWriteRoutesContext<
        WorkerLaunchReadinessHardeningWriteRoutesConfig
      >
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? launchReadinessHardeningWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request(
      "https://api.digentra.example/api/enterprise/implementation/launch-readiness-hardening",
      {
        body: JSON.stringify(requestBody()),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }
    );

  function getContextValue(key: "config"): WorkerLaunchReadinessHardeningWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerLaunchReadinessHardeningWriteRoutesConfig | string {
    return key === "config" ? config : "req_launch_readiness_hardening_routes";
  }

  const context: WorkerLaunchReadinessHardeningWriteRoutesContext<
    WorkerLaunchReadinessHardeningWriteRoutesConfig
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
          c: WorkerLaunchReadinessHardeningWriteRoutesContext<
            WorkerLaunchReadinessHardeningWriteRoutesConfig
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
  overrides: Partial<Parameters<typeof registerWorkerLaunchReadinessHardeningWriteRoutes<
    WorkerLaunchReadinessHardeningWriteRoutesConfig,
    TestDependencies,
    TestLaunchReadinessHardeningRequestBody,
    TestLaunchReadinessHardeningResult,
    TestSnapshot
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerLaunchReadinessHardeningWriteRoutes<
    WorkerLaunchReadinessHardeningWriteRoutesConfig,
    TestDependencies,
    TestLaunchReadinessHardeningRequestBody,
    TestLaunchReadinessHardeningResult,
    TestSnapshot
  >>[1] = {
    dependencies,
    hardenLaunchReadiness: vi.fn(async () => hardeningResult()),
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

  registerWorkerLaunchReadinessHardeningWriteRoutes<
    WorkerLaunchReadinessHardeningWriteRoutesConfig,
    TestDependencies,
    TestLaunchReadinessHardeningRequestBody,
    TestLaunchReadinessHardeningResult,
    TestSnapshot
  >(harness.app, options);

  return options;
}

describe("Worker launch readiness hardening write route", () => {
  it("fails closed when launch readiness hardening writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const hardenLaunchReadiness = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      config: launchReadinessHardeningWriteConfig({
        launchReadinessHardeningWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      hardenLaunchReadiness,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/implementation/launch-readiness-hardening")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_launch_readiness_hardening_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(hardenLaunchReadiness).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing hardening bodies", async () => {
    const inputFromRequest = vi.fn();
    const hardenLaunchReadiness = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      config: launchReadinessHardeningWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      hardenLaunchReadiness,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/implementation/launch-readiness-hardening")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(hardenLaunchReadiness).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing hardening bodies", async () => {
    const inputFromRequest = vi.fn();
    const hardenLaunchReadiness = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      hardenLaunchReadiness,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/implementation/launch-readiness-hardening")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(hardenLaunchReadiness).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing hardening bodies", async () => {
    const inputFromRequest = vi.fn();
    const hardenLaunchReadiness = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/implementation/launch-readiness-hardening",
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
      hardenLaunchReadiness,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/implementation/launch-readiness-hardening")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(hardenLaunchReadiness).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("hardens launch readiness and hydrates the enterprise snapshot", async () => {
    const parsedBody = requestBody();
    const inputFromRequest = vi.fn(async () => parsedBody);
    const hardenLaunchReadiness = vi.fn(async () => hardeningResult());
    const readEnterpriseSnapshot = vi.fn(async () => snapshot());
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      hardenLaunchReadiness,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/implementation/launch-readiness-hardening")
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
    expect(hardenLaunchReadiness).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: launchReadinessHardeningWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: parsedBody,
      requestId: "req_launch_readiness_hardening_routes",
      tenantExternalKey: "tenant_northview"
    });
    expect(readEnterpriseSnapshot).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: launchReadinessHardeningWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      dependencies: options.dependencies,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      hardenLaunchReadiness: vi.fn(async () => {
        throw new TestRouteError(403, "enterprise_permission_required");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/implementation/launch-readiness-hardening")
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
      hardenLaunchReadiness: vi.fn(async () => {
        throw new Error("postgres://fixture-user:fixture-password@db.invalid");
      })
    });

    try {
      const response = await harness.routes
        .get("/api/enterprise/implementation/launch-readiness-hardening")
        ?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "launch_readiness_hardening_unavailable",
        requestId: "req_launch_readiness_hardening_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("password");
      expect(consoleError).toHaveBeenCalledWith(
        JSON.stringify({
          error: "launch_readiness_hardening_write_model_failed",
          errorType: "Error",
          requestId: "req_launch_readiness_hardening_routes",
          service: serviceName
        })
      );
    } finally {
      consoleError.mockRestore();
    }
  });
});
