import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerSessionPolicyExceptionStatusWriteRoutes,
  type WorkerSessionPolicyExceptionStatusWriteAuthorizationError,
  type WorkerSessionPolicyExceptionStatusWriteRoutesConfig,
  type WorkerSessionPolicyExceptionStatusWriteRoutesContext
} from "./sessionPolicyExceptionStatusWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestSessionPolicyExceptionStatusInput = {
  reviewerNote?: string;
  status: "approved" | "rejected";
};

type TestSessionPolicyExceptionApproval = {
  id: string;
  reviewedAt: string;
  reviewedById: string;
  reviewerNote?: string;
  sessionId: string;
  status: "approved" | "rejected";
  tenantId: string;
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerSessionPolicyExceptionStatusWriteAuthorizationError["status"];

  constructor(
    status: WorkerSessionPolicyExceptionStatusWriteAuthorizationError["status"],
    code: string
  ) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T12:35:00.000Z");

function sessionPolicyExceptionStatusWriteConfig(
  overrides: Partial<WorkerSessionPolicyExceptionStatusWriteRoutesConfig> = {}
): WorkerSessionPolicyExceptionStatusWriteRoutesConfig {
  return {
    sessionPolicyExceptionStatusWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerSessionPolicyExceptionStatusWriteRoutesConfig;
  env?: WorkerSessionPolicyExceptionStatusWriteRoutesContext<
    WorkerSessionPolicyExceptionStatusWriteRoutesConfig
  >["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerSessionPolicyExceptionStatusWriteRoutesContext<
        WorkerSessionPolicyExceptionStatusWriteRoutesConfig
      >
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? sessionPolicyExceptionStatusWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const params = input.params ?? {
    id: "session_policy_exception_approval_001"
  };
  const request =
    input.request ??
    new Request(
      "https://api.digentra.example/api/enterprise/session-policy-exceptions/session_policy_exception_approval_001/status",
      {
        body: JSON.stringify({
          reviewerNote: "Approved for monitored device recovery.",
          status: "approved"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }
    );

  function getContextValue(key: "config"): WorkerSessionPolicyExceptionStatusWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerSessionPolicyExceptionStatusWriteRoutesConfig | string {
    return key === "config" ? config : "req_session_policy_exception_status_routes";
  }

  const context: WorkerSessionPolicyExceptionStatusWriteRoutesContext<
    WorkerSessionPolicyExceptionStatusWriteRoutesConfig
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
      post(
        path: string,
        handler: (
          c: WorkerSessionPolicyExceptionStatusWriteRoutesContext<
            WorkerSessionPolicyExceptionStatusWriteRoutesConfig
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

function statusInput(): TestSessionPolicyExceptionStatusInput {
  return {
    reviewerNote: "Approved for monitored device recovery.",
    status: "approved"
  };
}

function approval(): TestSessionPolicyExceptionApproval {
  return {
    id: "session_policy_exception_approval_001",
    reviewedAt: "2026-07-05T12:35:00.000Z",
    reviewedById: "user_security_admin",
    reviewerNote: "Approved for monitored device recovery.",
    sessionId: "session_security_target",
    status: "approved",
    tenantId: "tenant_northview"
  };
}

function registerHarnessRoutes(
  harness: ReturnType<typeof createRouteHarness>,
  overrides: Partial<Parameters<typeof registerWorkerSessionPolicyExceptionStatusWriteRoutes<
    WorkerSessionPolicyExceptionStatusWriteRoutesConfig,
    TestDependencies,
    TestSessionPolicyExceptionStatusInput,
    TestSessionPolicyExceptionApproval
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerSessionPolicyExceptionStatusWriteRoutes<
    WorkerSessionPolicyExceptionStatusWriteRoutesConfig,
    TestDependencies,
    TestSessionPolicyExceptionStatusInput,
    TestSessionPolicyExceptionApproval
  >>[1] = {
    dependencies,
    inputFromRequest: vi.fn(async () => statusInput()),
    isAuthorizationError: (error) =>
      error instanceof TestRouteError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined,
    now: () => fixedNow,
    pathParam: vi.fn((value) => value?.trim() ?? ""),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName,
    updateStatus: vi.fn(async () => approval())
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerSessionPolicyExceptionStatusWriteRoutes<
    WorkerSessionPolicyExceptionStatusWriteRoutesConfig,
    TestDependencies,
    TestSessionPolicyExceptionStatusInput,
    TestSessionPolicyExceptionApproval
  >(harness.app, options);

  return options;
}

describe("Worker session policy exception status write route", () => {
  it("fails closed when policy exception status writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const updateStatus = vi.fn();
    const harness = createRouteHarness({
      config: sessionPolicyExceptionStatusWriteConfig({
        sessionPolicyExceptionStatusWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateStatus
    });

    const response = await harness.routes
      .get("/api/enterprise/session-policy-exceptions/:id/status")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_session_policy_exception_status_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateStatus).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing status bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateStatus = vi.fn();
    const harness = createRouteHarness({
      config: sessionPolicyExceptionStatusWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateStatus
    });

    const response = await harness.routes
      .get("/api/enterprise/session-policy-exceptions/:id/status")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateStatus).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing status bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateStatus = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateStatus
    });

    const response = await harness.routes
      .get("/api/enterprise/session-policy-exceptions/:id/status")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateStatus).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing status bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateStatus = vi.fn();
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/session-policy-exceptions/session_policy_exception_approval_001/status",
        {
          body: JSON.stringify({
            reviewerNote: "Approved for monitored device recovery.",
            status: "approved"
          }),
          headers: {
            "Content-Type": "application/json"
          },
          method: "POST"
        }
      )
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateStatus
    });

    const response = await harness.routes
      .get("/api/enterprise/session-policy-exceptions/:id/status")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateStatus).not.toHaveBeenCalled();
  });

  it("delegates validated route inputs to the PostgreSQL status writer", async () => {
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness);

    const response = await harness.routes
      .get("/api/enterprise/session-policy-exceptions/:id/status")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: {
        approval: approval()
      },
      success: true
    });
    expect(options.pathParam).toHaveBeenCalledWith("session_policy_exception_approval_001");
    expect(options.inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(options.updateStatus).toHaveBeenCalledWith({
      approvalId: "session_policy_exception_approval_001",
      audience: "digentra-classroom-api",
      config: harness.context.get("config"),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestId: "req_session_policy_exception_status_routes",
      reviewerNote: "Approved for monitored device recovery.",
      status: "approved",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("returns delegated path authorization errors before parsing status bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateStatus = vi.fn();
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      inputFromRequest,
      pathParam: vi.fn(() => {
        throw new TestRouteError(400, "invalid_path_parameter");
      }),
      updateStatus
    });

    const response = await harness.routes
      .get("/api/enterprise/session-policy-exceptions/:id/status")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_path_parameter",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateStatus).not.toHaveBeenCalled();
  });

  it("preserves authorization errors from the status parser and writer", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      inputFromRequest: vi.fn(async () => {
        throw new TestRouteError(400, "invalid_request_body");
      })
    });

    const parserResponse = await harness.routes
      .get("/api/enterprise/session-policy-exceptions/:id/status")
      ?.(harness.context);
    const parserBody = await parserResponse?.json();

    expect(parserResponse?.status).toBe(400);
    expect(parserBody).toEqual({
      error: "invalid_request_body",
      success: false
    });

    const writerHarness = createRouteHarness();
    registerHarnessRoutes(writerHarness, {
      updateStatus: vi.fn(async () => {
        throw new TestRouteError(404, "session_policy_exception_approval_not_found");
      })
    });

    const writerResponse = await writerHarness.routes
      .get("/api/enterprise/session-policy-exceptions/:id/status")
      ?.(writerHarness.context);
    const writerBody = await writerResponse?.json();

    expect(writerResponse?.status).toBe(404);
    expect(writerBody).toEqual({
      error: "session_policy_exception_approval_not_found",
      success: false
    });
  });

  it("redacts unexpected status writer failures", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      updateStatus: vi.fn(async () => {
        throw new Error("postgres://must-not-leak");
      })
    });

    try {
      const response = await harness.routes
        .get("/api/enterprise/session-policy-exceptions/:id/status")
        ?.(harness.context);
      const body = await response?.json();
      const logged = consoleError.mock.calls.map((call) => String(call[0])).join("\n");

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "session_policy_exception_status_unavailable",
        requestId: "req_session_policy_exception_status_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(logged).toContain("session_policy_exception_status_write_model_failed");
      expect(logged).toContain("req_session_policy_exception_status_routes");
      expect(logged).not.toContain("postgres://must-not-leak");
    } finally {
      consoleError.mockRestore();
    }
  });
});
