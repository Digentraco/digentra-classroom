import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerDataSubjectRequestStatusWriteRoutes,
  type WorkerDataSubjectRequestStatusWriteAuthorizationError,
  type WorkerDataSubjectRequestStatusWriteRoutesConfig,
  type WorkerDataSubjectRequestStatusWriteRoutesContext
} from "./dataSubjectRequestStatusWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestDataSubjectRequestStatusInput = {
  status: "fulfilled" | "rejected";
};

type TestDataSubjectRequest = {
  id: string;
  resolvedByName: string;
  status: string;
  tenantId: string;
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T08:25:00.000Z");

function dataSubjectRequestStatusWriteConfig(
  overrides: Partial<WorkerDataSubjectRequestStatusWriteRoutesConfig> = {}
): WorkerDataSubjectRequestStatusWriteRoutesConfig {
  return {
    dataSubjectRequestStatusWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerDataSubjectRequestStatusWriteRoutesConfig;
  env?: WorkerDataSubjectRequestStatusWriteRoutesContext<
    WorkerDataSubjectRequestStatusWriteRoutesConfig
  >["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerDataSubjectRequestStatusWriteRoutesContext<
        WorkerDataSubjectRequestStatusWriteRoutesConfig
      >
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? dataSubjectRequestStatusWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const params = input.params ?? {
    id: "dsr_export_open"
  };
  const request =
    input.request ??
    new Request(
      "https://api.digentra.example/api/enterprise/data-governance/subject-requests/dsr_export_open",
      {
        body: JSON.stringify({ status: "fulfilled" }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PATCH"
      }
    );

  function getContextValue(key: "config"): WorkerDataSubjectRequestStatusWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerDataSubjectRequestStatusWriteRoutesConfig | string {
    return key === "config" ? config : "req_data_subject_request_status_routes";
  }

  const context: WorkerDataSubjectRequestStatusWriteRoutesContext<
    WorkerDataSubjectRequestStatusWriteRoutesConfig
  > = {
    env,
    req: {
      raw: request,
      param(name) {
        return params[name];
      }
    },
    get: getContextValue,
    json(body, status = 200) {
      return new Response(JSON.stringify(body), { status });
    }
  };

  return {
    app: {
      patch(
        path: string,
        handler: (
          c: WorkerDataSubjectRequestStatusWriteRoutesContext<
            WorkerDataSubjectRequestStatusWriteRoutesConfig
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

function statusInput(): TestDataSubjectRequestStatusInput {
  return {
    status: "fulfilled"
  };
}

function registerHarnessRoutes(
  harness: ReturnType<typeof createRouteHarness>,
  overrides: Partial<Parameters<typeof registerWorkerDataSubjectRequestStatusWriteRoutes<
    WorkerDataSubjectRequestStatusWriteRoutesConfig,
    TestDependencies,
    TestDataSubjectRequestStatusInput,
    TestDataSubjectRequest
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerDataSubjectRequestStatusWriteRoutes<
    WorkerDataSubjectRequestStatusWriteRoutesConfig,
    TestDependencies,
    TestDataSubjectRequestStatusInput,
    TestDataSubjectRequest
  >>[1] = {
    dependencies,
    inputFromRequest: vi.fn(async () => statusInput()),
    isAuthorizationError: () => undefined,
    now: () => fixedNow,
    pathParam: vi.fn((value) => value?.trim() ?? ""),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName,
    updateDataSubjectRequestStatus: vi.fn(async () => ({
      id: "dsr_export_open",
      resolvedByName: "Northview Admin",
      status: "fulfilled",
      tenantId: "tenant_northview"
    }))
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerDataSubjectRequestStatusWriteRoutes<
    WorkerDataSubjectRequestStatusWriteRoutesConfig,
    TestDependencies,
    TestDataSubjectRequestStatusInput,
    TestDataSubjectRequest
  >(harness.app, options);

  return options;
}

describe("Worker data subject request status write route", () => {
  it("fails closed when data subject request status writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const updateDataSubjectRequestStatus = vi.fn();
    const harness = createRouteHarness({
      config: dataSubjectRequestStatusWriteConfig({
        dataSubjectRequestStatusWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateDataSubjectRequestStatus
    });

    const response = await harness.routes
      .get("/api/enterprise/data-governance/subject-requests/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_data_subject_request_status_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateDataSubjectRequestStatus).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing status bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateDataSubjectRequestStatus = vi.fn();
    const harness = createRouteHarness({
      config: dataSubjectRequestStatusWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateDataSubjectRequestStatus
    });

    const response = await harness.routes
      .get("/api/enterprise/data-governance/subject-requests/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateDataSubjectRequestStatus).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing status bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateDataSubjectRequestStatus = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateDataSubjectRequestStatus
    });

    const response = await harness.routes
      .get("/api/enterprise/data-governance/subject-requests/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateDataSubjectRequestStatus).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing status bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateDataSubjectRequestStatus = vi.fn();
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/data-governance/subject-requests/dsr_export_open",
        {
          body: JSON.stringify({ status: "fulfilled" }),
          headers: {
            "Content-Type": "application/json"
          },
          method: "PATCH"
        }
      )
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateDataSubjectRequestStatus
    });

    const response = await harness.routes
      .get("/api/enterprise/data-governance/subject-requests/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateDataSubjectRequestStatus).not.toHaveBeenCalled();
  });

  it("preserves delegated path authorization errors", async () => {
    const authorizationError: WorkerDataSubjectRequestStatusWriteAuthorizationError = {
      code: "invalid_path_parameter",
      status: 400
    };
    const inputFromRequest = vi.fn();
    const updateDataSubjectRequestStatus = vi.fn();
    const harness = createRouteHarness({
      params: {
        id: "bad,secret"
      }
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      isAuthorizationError: (error) => error === authorizationError ? authorizationError : undefined,
      pathParam: vi.fn(() => {
        throw authorizationError;
      }),
      updateDataSubjectRequestStatus
    });

    const response = await harness.routes
      .get("/api/enterprise/data-governance/subject-requests/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_path_parameter",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateDataSubjectRequestStatus).not.toHaveBeenCalled();
  });

  it("updates data subject request status through the delegated write model", async () => {
    const requestBody = statusInput();
    const inputFromRequest = vi.fn(async () => requestBody);
    const updateDataSubjectRequestStatus = vi.fn(async () => ({
      id: "dsr_export_open",
      resolvedByName: "Northview Admin",
      status: "fulfilled",
      tenantId: "tenant_northview"
    }));
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      inputFromRequest,
      updateDataSubjectRequestStatus
    });

    const response = await harness.routes
      .get("/api/enterprise/data-governance/subject-requests/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: {
        request: {
          id: "dsr_export_open",
          resolvedByName: "Northview Admin",
          status: "fulfilled",
          tenantId: "tenant_northview"
        }
      },
      success: true
    });
    expect(inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(updateDataSubjectRequestStatus).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: dataSubjectRequestStatusWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody,
      requestId: "req_data_subject_request_status_routes",
      subjectRequestId: "dsr_export_open",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const authorizationError: WorkerDataSubjectRequestStatusWriteAuthorizationError = {
      code: "enterprise_permission_denied",
      status: 403
    };
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      isAuthorizationError: (error) => error === authorizationError ? authorizationError : undefined,
      updateDataSubjectRequestStatus: vi.fn(async () => {
        throw authorizationError;
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/data-governance/subject-requests/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "enterprise_permission_denied",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
  });

  it("redacts unexpected status update failures", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      updateDataSubjectRequestStatus: vi.fn(async () => {
        throw new Error("postgres://should-not-leak");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/data-governance/subject-requests/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "data_subject_request_status_unavailable",
      requestId: "req_data_subject_request_status_routes",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(consoleError).toHaveBeenCalledWith(
      JSON.stringify({
        error: "data_subject_request_status_write_model_failed",
        errorType: "Error",
        requestId: "req_data_subject_request_status_routes",
        service: serviceName
      })
    );
    consoleError.mockRestore();
  });
});
