import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerUserDeprovisionWriteRoutes,
  type WorkerUserDeprovisionWriteAuthorizationError,
  type WorkerUserDeprovisionWriteRoutesConfig,
  type WorkerUserDeprovisionWriteRoutesContext
} from "./userDeprovisionWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestUserDeprovisionInput = {
  reason: string;
  userType: "teacher" | "student";
};

type TestUserDeprovisionResult = {
  affectedAssignmentIds: string[];
  notificationId: string;
  revokedSessionIds: string[];
  userId: string;
  userType: "teacher" | "student";
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerUserDeprovisionWriteAuthorizationError["status"];

  constructor(status: WorkerUserDeprovisionWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T10:35:00.000Z");

function userDeprovisionWriteConfig(
  overrides: Partial<WorkerUserDeprovisionWriteRoutesConfig> = {}
): WorkerUserDeprovisionWriteRoutesConfig {
  return {
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    userDeprovisionWriteModelEnabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerUserDeprovisionWriteRoutesConfig;
  env?: WorkerUserDeprovisionWriteRoutesContext<
    WorkerUserDeprovisionWriteRoutesConfig
  >["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerUserDeprovisionWriteRoutesContext<WorkerUserDeprovisionWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? userDeprovisionWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const params = input.params ?? {
    userId: "teacher_northview_001"
  };
  const request =
    input.request ??
    new Request(
      "https://api.digentra.example/api/enterprise/users/teacher_northview_001/deprovision",
      {
        body: JSON.stringify({
          reason: "Teacher left the district.",
          userType: "teacher"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }
    );

  function getContextValue(key: "config"): WorkerUserDeprovisionWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerUserDeprovisionWriteRoutesConfig | string {
    return key === "config" ? config : "req_user_deprovision_routes";
  }

  const context: WorkerUserDeprovisionWriteRoutesContext<
    WorkerUserDeprovisionWriteRoutesConfig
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
          c: WorkerUserDeprovisionWriteRoutesContext<WorkerUserDeprovisionWriteRoutesConfig>
        ) => Response | Promise<Response>
      ) {
        routes.set(path, handler);
      }
    },
    context,
    routes
  };
}

function deprovisionInput(): TestUserDeprovisionInput {
  return {
    reason: "Teacher left the district.",
    userType: "teacher"
  };
}

function deprovisionResult(): TestUserDeprovisionResult {
  return {
    affectedAssignmentIds: ["assignment_open_2", "assignment_open_1"],
    notificationId: "notification_deprovision_0123456789abcdef01234567",
    revokedSessionIds: ["session_teacher_deprovision"],
    userId: "teacher_northview_001",
    userType: "teacher"
  };
}

function registerHarnessRoutes(
  harness: ReturnType<typeof createRouteHarness>,
  overrides: Partial<Parameters<typeof registerWorkerUserDeprovisionWriteRoutes<
    WorkerUserDeprovisionWriteRoutesConfig,
    TestDependencies,
    TestUserDeprovisionInput,
    TestUserDeprovisionResult
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerUserDeprovisionWriteRoutes<
    WorkerUserDeprovisionWriteRoutesConfig,
    TestDependencies,
    TestUserDeprovisionInput,
    TestUserDeprovisionResult
  >>[1] = {
    dependencies,
    deprovisionUser: vi.fn(async () => deprovisionResult()),
    inputFromRequest: vi.fn(async () => deprovisionInput()),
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

  registerWorkerUserDeprovisionWriteRoutes<
    WorkerUserDeprovisionWriteRoutesConfig,
    TestDependencies,
    TestUserDeprovisionInput,
    TestUserDeprovisionResult
  >(harness.app, options);

  return options;
}

describe("Worker user deprovision write route", () => {
  it("fails closed when user deprovision writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const deprovisionUser = vi.fn();
    const harness = createRouteHarness({
      config: userDeprovisionWriteConfig({
        userDeprovisionWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      deprovisionUser,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/users/:userId/deprovision")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_user_deprovision_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(deprovisionUser).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing deprovision bodies", async () => {
    const inputFromRequest = vi.fn();
    const deprovisionUser = vi.fn();
    const harness = createRouteHarness({
      config: userDeprovisionWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      deprovisionUser,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/users/:userId/deprovision")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(deprovisionUser).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing deprovision bodies", async () => {
    const inputFromRequest = vi.fn();
    const deprovisionUser = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      deprovisionUser,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/users/:userId/deprovision")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(deprovisionUser).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing deprovision bodies", async () => {
    const inputFromRequest = vi.fn();
    const deprovisionUser = vi.fn();
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/users/teacher_northview_001/deprovision",
        {
          body: JSON.stringify({
            reason: "Teacher left the district.",
            userType: "teacher"
          }),
          headers: {
            "Content-Type": "application/json"
          },
          method: "POST"
        }
      )
    });
    registerHarnessRoutes(harness, {
      deprovisionUser,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/users/:userId/deprovision")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(deprovisionUser).not.toHaveBeenCalled();
  });

  it("delegates validated route inputs to the PostgreSQL deprovision writer", async () => {
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness);

    const response = await harness.routes
      .get("/api/enterprise/users/:userId/deprovision")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: deprovisionResult(),
      success: true
    });
    expect(options.pathParam).toHaveBeenCalledWith("teacher_northview_001");
    expect(options.inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(options.deprovisionUser).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: harness.context.get("config"),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: deprovisionInput(),
      requestId: "req_user_deprovision_routes",
      tenantExternalKey: "tenant_northview",
      userId: "teacher_northview_001"
    });
  });

  it("returns delegated authorization errors without opening the body parser", async () => {
    const inputFromRequest = vi.fn();
    const deprovisionUser = vi.fn();
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      deprovisionUser,
      inputFromRequest,
      pathParam: vi.fn(() => {
        throw new TestRouteError(400, "invalid_path_parameter");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/users/:userId/deprovision")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_path_parameter",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(deprovisionUser).not.toHaveBeenCalled();
  });

  it("preserves authorization errors from the deprovision writer", async () => {
    const harness = createRouteHarness();
    const deprovisionUser = vi.fn(async () => {
      throw new TestRouteError(409, "user_deprovision_self_blocked");
    });
    registerHarnessRoutes(harness, {
      deprovisionUser
    });

    const response = await harness.routes
      .get("/api/enterprise/users/:userId/deprovision")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(409);
    expect(body).toEqual({
      error: "user_deprovision_self_blocked",
      success: false
    });
  });

  it("redacts unexpected deprovision writer failures", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      deprovisionUser: vi.fn(async () => {
        throw new Error("postgres://must-not-leak");
      })
    });

    try {
      const response = await harness.routes
        .get("/api/enterprise/users/:userId/deprovision")
        ?.(harness.context);
      const body = await response?.json();
      const logged = consoleError.mock.calls.map((call) => String(call[0])).join("\n");

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "user_deprovision_unavailable",
        requestId: "req_user_deprovision_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(logged).toContain("user_deprovision_write_model_failed");
      expect(logged).toContain("req_user_deprovision_routes");
      expect(logged).not.toContain("postgres://must-not-leak");
    } finally {
      consoleError.mockRestore();
    }
  });
});
