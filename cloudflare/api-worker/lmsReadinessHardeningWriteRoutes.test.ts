import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerLmsReadinessHardeningWriteRoutes,
  type WorkerLmsReadinessHardeningWriteAuthorizationError,
  type WorkerLmsReadinessHardeningWriteRoutesConfig,
  type WorkerLmsReadinessHardeningWriteRoutesContext
} from "./lmsReadinessHardeningWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestLmsReadinessHardeningRequestBody = {
  completeChecklist?: boolean;
  integrationId?: string;
  note?: string;
  retryFailedRuns?: boolean;
  syncDeliveredAssignments?: boolean;
};

type TestLmsReadinessHardeningResult = {
  completedChecklistItemIds: string[];
  integrationId: string;
  retriedRunIds: string[];
  syncedAssignmentIds: string[];
};

type TestSnapshot = {
  tenant: {
    id: string;
  };
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerLmsReadinessHardeningWriteAuthorizationError["status"];

  constructor(
    status: WorkerLmsReadinessHardeningWriteAuthorizationError["status"],
    code: string
  ) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-06T08:30:00.000Z");

function lmsReadinessHardeningWriteConfig(
  overrides: Partial<WorkerLmsReadinessHardeningWriteRoutesConfig> = {}
): WorkerLmsReadinessHardeningWriteRoutesConfig {
  return {
    lmsReadinessHardeningWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function requestBody(): TestLmsReadinessHardeningRequestBody {
  return {
    completeChecklist: true,
    integrationId: "lms_canvas_001",
    note: "Reconcile failed LMS sync jobs.",
    retryFailedRuns: true,
    syncDeliveredAssignments: true
  };
}

function lmsReadinessHardeningResult(): TestLmsReadinessHardeningResult {
  return {
    completedChecklistItemIds: ["implementation_checklist_lms"],
    integrationId: "lms_canvas_001",
    retriedRunIds: ["lms_sync_run_retry_001"],
    syncedAssignmentIds: ["assignment_lms_ready_001"]
  };
}

function snapshot(): TestSnapshot {
  return {
    tenant: {
      id: "tenant_northview"
    }
  };
}

function createRouteHarness(input: {
  config?: WorkerLmsReadinessHardeningWriteRoutesConfig;
  env?: WorkerLmsReadinessHardeningWriteRoutesContext<
    WorkerLmsReadinessHardeningWriteRoutesConfig
  >["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerLmsReadinessHardeningWriteRoutesContext<
        WorkerLmsReadinessHardeningWriteRoutesConfig
      >
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? lmsReadinessHardeningWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/lms/readiness-hardening", {
      body: JSON.stringify(requestBody()),
      headers: {
        "Content-Type": "application/json",
        "X-Digentra-Tenant-Id": "tenant_northview"
      },
      method: "POST"
    });

  function getContextValue(key: "config"): WorkerLmsReadinessHardeningWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerLmsReadinessHardeningWriteRoutesConfig | string {
    return key === "config" ? config : "req_lms_readiness_hardening_routes";
  }

  const context: WorkerLmsReadinessHardeningWriteRoutesContext<
    WorkerLmsReadinessHardeningWriteRoutesConfig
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
          c: WorkerLmsReadinessHardeningWriteRoutesContext<
            WorkerLmsReadinessHardeningWriteRoutesConfig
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
  overrides: Partial<Parameters<typeof registerWorkerLmsReadinessHardeningWriteRoutes<
    WorkerLmsReadinessHardeningWriteRoutesConfig,
    TestDependencies,
    TestLmsReadinessHardeningRequestBody,
    TestLmsReadinessHardeningResult,
    TestSnapshot
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerLmsReadinessHardeningWriteRoutes<
    WorkerLmsReadinessHardeningWriteRoutesConfig,
    TestDependencies,
    TestLmsReadinessHardeningRequestBody,
    TestLmsReadinessHardeningResult,
    TestSnapshot
  >>[1] = {
    dependencies,
    hardenLmsReadiness: vi.fn(async () => lmsReadinessHardeningResult()),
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

  registerWorkerLmsReadinessHardeningWriteRoutes<
    WorkerLmsReadinessHardeningWriteRoutesConfig,
    TestDependencies,
    TestLmsReadinessHardeningRequestBody,
    TestLmsReadinessHardeningResult,
    TestSnapshot
  >(harness.app, options);

  return options;
}

describe("Worker LMS readiness hardening write route", () => {
  it("fails closed when LMS readiness hardening writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const hardenLmsReadiness = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      config: lmsReadinessHardeningWriteConfig({
        lmsReadinessHardeningWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      hardenLmsReadiness,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/lms/readiness-hardening")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_lms_readiness_hardening_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(hardenLmsReadiness).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing hardening bodies", async () => {
    const inputFromRequest = vi.fn();
    const hardenLmsReadiness = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      config: lmsReadinessHardeningWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      hardenLmsReadiness,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/lms/readiness-hardening")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(hardenLmsReadiness).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing hardening bodies", async () => {
    const inputFromRequest = vi.fn();
    const hardenLmsReadiness = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      hardenLmsReadiness,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/lms/readiness-hardening")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(hardenLmsReadiness).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires a tenant header before parsing hardening bodies", async () => {
    const inputFromRequest = vi.fn();
    const hardenLmsReadiness = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/lms/readiness-hardening",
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
      hardenLmsReadiness,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/lms/readiness-hardening")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(hardenLmsReadiness).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("delegates hardening and appends the enterprise snapshot to the success envelope", async () => {
    const request = new Request(
      "https://api.digentra.example/api/enterprise/lms/readiness-hardening",
      {
        body: JSON.stringify(requestBody()),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }
    );
    const harness = createRouteHarness({ request });
    const parsedBody = requestBody();
    const hardeningResult = lmsReadinessHardeningResult();
    const enterpriseSnapshot = snapshot();
    const options = registerHarnessRoutes(harness, {
      hardenLmsReadiness: vi.fn(async () => hardeningResult),
      inputFromRequest: vi.fn(async () => parsedBody),
      readEnterpriseSnapshot: vi.fn(async () => enterpriseSnapshot)
    });

    const response = await harness.routes
      .get("/api/enterprise/lms/readiness-hardening")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: {
        ...hardeningResult,
        snapshot: enterpriseSnapshot
      },
      success: true
    });
    expect(options.inputFromRequest).toHaveBeenCalledWith(request);
    expect(options.hardenLmsReadiness).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: harness.context.get("config"),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request,
      requestBody: parsedBody,
      requestId: "req_lms_readiness_hardening_routes",
      tenantExternalKey: "tenant_northview"
    });
    expect(options.readEnterpriseSnapshot).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: harness.context.get("config"),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      dependencies: options.dependencies,
      request,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("maps authorization errors without reading snapshots", async () => {
    const inputFromRequest = vi.fn(async () => requestBody());
    const hardenLmsReadiness = vi.fn(async () => {
      throw new TestRouteError(403, "implementation_manage_required");
    });
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      hardenLmsReadiness,
      inputFromRequest,
      readEnterpriseSnapshot
    });

    const response = await harness.routes
      .get("/api/enterprise/lms/readiness-hardening")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "implementation_manage_required",
      success: false
    });
    expect(inputFromRequest).toHaveBeenCalledTimes(1);
    expect(hardenLmsReadiness).toHaveBeenCalledTimes(1);
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("redacts unexpected errors and returns a stable unavailable response", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      hardenLmsReadiness: vi.fn(async () => {
        throw new TypeError("database password leaked in thrown message");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/lms/readiness-hardening")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "lms_readiness_hardening_unavailable",
      requestId: "req_lms_readiness_hardening_routes",
      success: false
    });
    expect(consoleError).toHaveBeenCalledWith(
      JSON.stringify({
        error: "lms_readiness_hardening_write_model_failed",
        errorType: "TypeError",
        requestId: "req_lms_readiness_hardening_routes",
        service: serviceName
      })
    );
    expect(consoleError.mock.calls.join("\n")).not.toContain("database password");

    consoleError.mockRestore();
  });
});
