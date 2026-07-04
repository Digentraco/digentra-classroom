import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerSessionPolicyExceptionApprovalWriteRoutes,
  type WorkerSessionPolicyExceptionApprovalWriteAuthorizationError,
  type WorkerSessionPolicyExceptionApprovalWriteRoutesConfig,
  type WorkerSessionPolicyExceptionApprovalWriteRoutesContext
} from "./sessionPolicyExceptionApprovalWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestSessionPolicyExceptionApprovalInput = {
  reviewerNote?: string;
};

type TestSessionPolicyExceptionApproval = {
  id: string;
  requestedById: string;
  riskLevel: string;
  sessionId: string;
  status: string;
  tenantId: string;
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerSessionPolicyExceptionApprovalWriteAuthorizationError["status"];

  constructor(
    status: WorkerSessionPolicyExceptionApprovalWriteAuthorizationError["status"],
    code: string
  ) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T12:05:00.000Z");

function sessionPolicyExceptionApprovalWriteConfig(
  overrides: Partial<WorkerSessionPolicyExceptionApprovalWriteRoutesConfig> = {}
): WorkerSessionPolicyExceptionApprovalWriteRoutesConfig {
  return {
    sessionPolicyExceptionApprovalWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerSessionPolicyExceptionApprovalWriteRoutesConfig;
  env?: WorkerSessionPolicyExceptionApprovalWriteRoutesContext<
    WorkerSessionPolicyExceptionApprovalWriteRoutesConfig
  >["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerSessionPolicyExceptionApprovalWriteRoutesContext<
        WorkerSessionPolicyExceptionApprovalWriteRoutesConfig
      >
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? sessionPolicyExceptionApprovalWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const params = input.params ?? {
    id: "session_security_target"
  };
  const request =
    input.request ??
    new Request(
      "https://api.digentra.example/api/enterprise/sessions/session_security_target/policy-exception-approvals",
      {
        body: JSON.stringify({
          reviewerNote: "Allow monitored recovery."
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }
    );

  function getContextValue(key: "config"): WorkerSessionPolicyExceptionApprovalWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerSessionPolicyExceptionApprovalWriteRoutesConfig | string {
    return key === "config" ? config : "req_session_policy_exception_approval_routes";
  }

  const context: WorkerSessionPolicyExceptionApprovalWriteRoutesContext<
    WorkerSessionPolicyExceptionApprovalWriteRoutesConfig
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
          c: WorkerSessionPolicyExceptionApprovalWriteRoutesContext<
            WorkerSessionPolicyExceptionApprovalWriteRoutesConfig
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

function approvalInput(): TestSessionPolicyExceptionApprovalInput {
  return {
    reviewerNote: "Allow monitored recovery."
  };
}

function approval(): TestSessionPolicyExceptionApproval {
  return {
    id: "session_policy_exception_approval_001",
    requestedById: "user_admin",
    riskLevel: "medium",
    sessionId: "session_security_target",
    status: "pending",
    tenantId: "tenant_northview"
  };
}

function registerHarnessRoutes(
  harness: ReturnType<typeof createRouteHarness>,
  overrides: Partial<Parameters<typeof registerWorkerSessionPolicyExceptionApprovalWriteRoutes<
    WorkerSessionPolicyExceptionApprovalWriteRoutesConfig,
    TestDependencies,
    TestSessionPolicyExceptionApprovalInput,
    TestSessionPolicyExceptionApproval
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerSessionPolicyExceptionApprovalWriteRoutes<
    WorkerSessionPolicyExceptionApprovalWriteRoutesConfig,
    TestDependencies,
    TestSessionPolicyExceptionApprovalInput,
    TestSessionPolicyExceptionApproval
  >>[1] = {
    createApproval: vi.fn(async () => approval()),
    dependencies,
    inputFromRequest: vi.fn(async () => approvalInput()),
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
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerSessionPolicyExceptionApprovalWriteRoutes<
    WorkerSessionPolicyExceptionApprovalWriteRoutesConfig,
    TestDependencies,
    TestSessionPolicyExceptionApprovalInput,
    TestSessionPolicyExceptionApproval
  >(harness.app, options);

  return options;
}

describe("Worker session policy exception approval write route", () => {
  it("fails closed when policy exception approval writes are disabled", async () => {
    const createApproval = vi.fn();
    const inputFromRequest = vi.fn();
    const harness = createRouteHarness({
      config: sessionPolicyExceptionApprovalWriteConfig({
        sessionPolicyExceptionApprovalWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createApproval,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/sessions/:id/policy-exception-approvals")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_session_policy_exception_approval_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createApproval).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing approval bodies", async () => {
    const createApproval = vi.fn();
    const inputFromRequest = vi.fn();
    const harness = createRouteHarness({
      config: sessionPolicyExceptionApprovalWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createApproval,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/sessions/:id/policy-exception-approvals")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createApproval).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing approval bodies", async () => {
    const createApproval = vi.fn();
    const inputFromRequest = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      createApproval,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/sessions/:id/policy-exception-approvals")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createApproval).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing approval bodies", async () => {
    const createApproval = vi.fn();
    const inputFromRequest = vi.fn();
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/sessions/session_security_target/policy-exception-approvals",
        {
          body: JSON.stringify({
            reviewerNote: "Allow monitored recovery."
          }),
          headers: {
            "Content-Type": "application/json"
          },
          method: "POST"
        }
      )
    });
    registerHarnessRoutes(harness, {
      createApproval,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/sessions/:id/policy-exception-approvals")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createApproval).not.toHaveBeenCalled();
  });

  it("delegates validated route inputs to the PostgreSQL approval writer", async () => {
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness);

    const response = await harness.routes
      .get("/api/enterprise/sessions/:id/policy-exception-approvals")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(201);
    expect(body).toEqual({
      result: {
        approval: approval()
      },
      success: true
    });
    expect(options.pathParam).toHaveBeenCalledWith("session_security_target");
    expect(options.inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(options.createApproval).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: harness.context.get("config"),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestId: "req_session_policy_exception_approval_routes",
      reviewerNote: "Allow monitored recovery.",
      sessionId: "session_security_target",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("returns delegated path authorization errors before parsing approval bodies", async () => {
    const createApproval = vi.fn();
    const inputFromRequest = vi.fn();
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      createApproval,
      inputFromRequest,
      pathParam: vi.fn(() => {
        throw new TestRouteError(400, "invalid_path_parameter");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/sessions/:id/policy-exception-approvals")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_path_parameter",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createApproval).not.toHaveBeenCalled();
  });

  it("preserves authorization errors from the approval parser and writer", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      inputFromRequest: vi.fn(async () => {
        throw new TestRouteError(400, "invalid_request_body");
      })
    });

    const parserResponse = await harness.routes
      .get("/api/enterprise/sessions/:id/policy-exception-approvals")
      ?.(harness.context);
    const parserBody = await parserResponse?.json();

    expect(parserResponse?.status).toBe(400);
    expect(parserBody).toEqual({
      error: "invalid_request_body",
      success: false
    });

    const writerHarness = createRouteHarness();
    registerHarnessRoutes(writerHarness, {
      createApproval: vi.fn(async () => {
        throw new TestRouteError(409, "session_policy_exception_approval_exists");
      })
    });

    const writerResponse = await writerHarness.routes
      .get("/api/enterprise/sessions/:id/policy-exception-approvals")
      ?.(writerHarness.context);
    const writerBody = await writerResponse?.json();

    expect(writerResponse?.status).toBe(409);
    expect(writerBody).toEqual({
      error: "session_policy_exception_approval_exists",
      success: false
    });
  });

  it("redacts unexpected approval writer failures", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      createApproval: vi.fn(async () => {
        throw new Error("postgres://must-not-leak");
      })
    });

    try {
      const response = await harness.routes
        .get("/api/enterprise/sessions/:id/policy-exception-approvals")
        ?.(harness.context);
      const body = await response?.json();
      const logged = consoleError.mock.calls.map((call) => String(call[0])).join("\n");

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "session_policy_exception_approval_unavailable",
        requestId: "req_session_policy_exception_approval_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(logged).toContain("session_policy_exception_approval_write_model_failed");
      expect(logged).toContain("req_session_policy_exception_approval_routes");
      expect(logged).not.toContain("postgres://must-not-leak");
    } finally {
      consoleError.mockRestore();
    }
  });
});
