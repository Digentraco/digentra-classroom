import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerDataSubjectRequestCreateWriteRoutes,
  type WorkerDataSubjectRequestCreateWriteAuthorizationError,
  type WorkerDataSubjectRequestCreateWriteRoutesConfig,
  type WorkerDataSubjectRequestCreateWriteRoutesContext
} from "./dataSubjectRequestCreateWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestDataSubjectRequestCreateInput = {
  reason?: string;
  requestType: "access" | "export" | "correction" | "deletion";
  requesterName: string;
  studentId: string;
};

type TestDataSubjectRequest = {
  createdAt: string;
  id: string;
  requestType: string;
  requesterName: string;
  status: string;
  studentId: string;
  studentName: string;
  tenantId: string;
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerDataSubjectRequestCreateWriteAuthorizationError["status"];

  constructor(
    status: WorkerDataSubjectRequestCreateWriteAuthorizationError["status"],
    code: string
  ) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-06T12:05:00.000Z");

function dataSubjectRequestCreateWriteConfig(
  overrides: Partial<WorkerDataSubjectRequestCreateWriteRoutesConfig> = {}
): WorkerDataSubjectRequestCreateWriteRoutesConfig {
  return {
    dataSubjectRequestCreateWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function dataSubjectRequestCreateInput(): TestDataSubjectRequestCreateInput {
  return {
    reason: "Parent requested a portable export.",
    requestType: "export",
    requesterName: "Northview Parent",
    studentId: "student_001"
  };
}

function dataSubjectRequest(): TestDataSubjectRequest {
  return {
    createdAt: "2026-07-06T12:05:00.000Z",
    id: "dsr_export_open",
    requestType: "export",
    requesterName: "Northview Parent",
    status: "open",
    studentId: "student_001",
    studentName: "Avery Student",
    tenantId: "tenant_northview"
  };
}

function dataSubjectRequestCreateRequest(headers: Record<string, string> = {}) {
  return new Request(
    "https://api.digentra.example/api/enterprise/data-governance/subject-requests",
    {
      body: JSON.stringify({
        reason: "Parent requested a portable export.",
        requestType: "export",
        requesterName: "Northview Parent",
        studentId: "student_001"
      }),
      headers: {
        "Content-Type": "application/json",
        "X-Digentra-Tenant-Id": "tenant_northview",
        ...headers
      },
      method: "POST"
    }
  );
}

function createRouteHarness(input: {
  config?: WorkerDataSubjectRequestCreateWriteRoutesConfig;
  env?: WorkerDataSubjectRequestCreateWriteRoutesContext<
    WorkerDataSubjectRequestCreateWriteRoutesConfig
  >["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerDataSubjectRequestCreateWriteRoutesContext<
        WorkerDataSubjectRequestCreateWriteRoutesConfig
      >
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? dataSubjectRequestCreateWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request = input.request ?? dataSubjectRequestCreateRequest();

  function getContextValue(key: "config"): WorkerDataSubjectRequestCreateWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerDataSubjectRequestCreateWriteRoutesConfig | string {
    return key === "config" ? config : "req_data_subject_request_create_routes";
  }

  const context: WorkerDataSubjectRequestCreateWriteRoutesContext<
    WorkerDataSubjectRequestCreateWriteRoutesConfig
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
          c: WorkerDataSubjectRequestCreateWriteRoutesContext<
            WorkerDataSubjectRequestCreateWriteRoutesConfig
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
  overrides: Partial<Parameters<typeof registerWorkerDataSubjectRequestCreateWriteRoutes<
    WorkerDataSubjectRequestCreateWriteRoutesConfig,
    TestDependencies,
    TestDataSubjectRequestCreateInput,
    TestDataSubjectRequest
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerDataSubjectRequestCreateWriteRoutes<
    WorkerDataSubjectRequestCreateWriteRoutesConfig,
    TestDependencies,
    TestDataSubjectRequestCreateInput,
    TestDataSubjectRequest
  >>[1] = {
    createDataSubjectRequest: vi.fn(async () => dataSubjectRequest()),
    dependencies,
    inputFromRequest: vi.fn(async () => dataSubjectRequestCreateInput()),
    isAuthorizationError: (error) =>
      error instanceof TestRouteError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined,
    now: () => fixedNow,
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerDataSubjectRequestCreateWriteRoutes<
    WorkerDataSubjectRequestCreateWriteRoutesConfig,
    TestDependencies,
    TestDataSubjectRequestCreateInput,
    TestDataSubjectRequest
  >(harness.app, options);

  return options;
}

describe("Worker data subject request create write route", () => {
  it("fails closed when data subject request creation is disabled", async () => {
    const inputFromRequest = vi.fn();
    const createDataSubjectRequest = vi.fn();
    const harness = createRouteHarness({
      config: dataSubjectRequestCreateWriteConfig({
        dataSubjectRequestCreateWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createDataSubjectRequest,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/data-governance/subject-requests")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_data_subject_request_create_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createDataSubjectRequest).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing request bodies", async () => {
    const inputFromRequest = vi.fn();
    const createDataSubjectRequest = vi.fn();
    const harness = createRouteHarness({
      config: dataSubjectRequestCreateWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createDataSubjectRequest,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/data-governance/subject-requests")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createDataSubjectRequest).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing request bodies", async () => {
    const inputFromRequest = vi.fn();
    const createDataSubjectRequest = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      createDataSubjectRequest,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/data-governance/subject-requests")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createDataSubjectRequest).not.toHaveBeenCalled();
  });

  it("requires a tenant header before parsing request bodies", async () => {
    const inputFromRequest = vi.fn();
    const createDataSubjectRequest = vi.fn();
    const harness = createRouteHarness({
      request: dataSubjectRequestCreateRequest({
        "X-Digentra-Tenant-Id": ""
      })
    });
    registerHarnessRoutes(harness, {
      createDataSubjectRequest,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/data-governance/subject-requests")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createDataSubjectRequest).not.toHaveBeenCalled();
  });

  it("delegates parsed create requests to the PostgreSQL write model", async () => {
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness);

    const response = await harness.routes
      .get("/api/enterprise/data-governance/subject-requests")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(201);
    expect(body).toEqual({
      result: {
        request: dataSubjectRequest()
      },
      success: true
    });
    expect(options.inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(options.createDataSubjectRequest).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: harness.context.get("config"),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: dataSubjectRequestCreateInput(),
      requestId: "req_data_subject_request_create_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves authorization error responses from the request parser", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      inputFromRequest: vi.fn(async () => {
        throw new TestRouteError(400, "invalid_request_body");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/data-governance/subject-requests")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_request_body",
      success: false
    });
  });

  it("preserves authorization error responses from the write model", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      createDataSubjectRequest: vi.fn(async () => {
        throw new TestRouteError(403, "enterprise_permission_denied");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/data-governance/subject-requests")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "enterprise_permission_denied",
      success: false
    });
  });

  it("redacts unexpected write-model errors", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      createDataSubjectRequest: vi.fn(async () => {
        throw new Error("postgres://should-not-leak");
      })
    });

    try {
      const response = await harness.routes
        .get("/api/enterprise/data-governance/subject-requests")
        ?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "data_subject_request_create_unavailable",
        requestId: "req_data_subject_request_create_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(consoleError).toHaveBeenCalledOnce();
      expect(String(consoleError.mock.calls[0]?.[0])).not.toContain("postgres://");
      expect(consoleError).toHaveBeenCalledWith(
        JSON.stringify({
          error: "data_subject_request_create_write_model_failed",
          errorType: "Error",
          requestId: "req_data_subject_request_create_routes",
          service: serviceName
        })
      );
    } finally {
      consoleError.mockRestore();
    }
  });
});
