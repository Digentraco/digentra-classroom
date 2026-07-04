import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerSessionRevokeWriteRoutes,
  type WorkerSessionRevokeWriteAuthorizationError,
  type WorkerSessionRevokeWriteRoutesConfig,
  type WorkerSessionRevokeWriteRoutesContext
} from "./sessionRevokeWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestEnterpriseSession = {
  deviceName: string;
  id: string;
  revokedAt: string;
  status: "active" | "revoked";
  tenantId: string;
  userId: string;
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerSessionRevokeWriteAuthorizationError["status"];

  constructor(status: WorkerSessionRevokeWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T11:20:00.000Z");

function sessionRevokeWriteConfig(
  overrides: Partial<WorkerSessionRevokeWriteRoutesConfig> = {}
): WorkerSessionRevokeWriteRoutesConfig {
  return {
    sessionRevokeWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerSessionRevokeWriteRoutesConfig;
  env?: WorkerSessionRevokeWriteRoutesContext<
    WorkerSessionRevokeWriteRoutesConfig
  >["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerSessionRevokeWriteRoutesContext<WorkerSessionRevokeWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? sessionRevokeWriteConfig();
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
      "https://api.digentra.example/api/enterprise/sessions/session_security_target/revoke",
      {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }
    );

  function getContextValue(key: "config"): WorkerSessionRevokeWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerSessionRevokeWriteRoutesConfig | string {
    return key === "config" ? config : "req_session_revoke_routes";
  }

  const context: WorkerSessionRevokeWriteRoutesContext<
    WorkerSessionRevokeWriteRoutesConfig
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
          c: WorkerSessionRevokeWriteRoutesContext<WorkerSessionRevokeWriteRoutesConfig>
        ) => Response | Promise<Response>
      ) {
        routes.set(path, handler);
      }
    },
    context,
    routes
  };
}

function revokedSession(): TestEnterpriseSession {
  return {
    deviceName: "Managed MacBook",
    id: "session_security_target",
    revokedAt: "2026-07-05T11:20:00.000Z",
    status: "revoked",
    tenantId: "tenant_northview",
    userId: "user_teacher"
  };
}

function registerHarnessRoutes(
  harness: ReturnType<typeof createRouteHarness>,
  overrides: Partial<Parameters<typeof registerWorkerSessionRevokeWriteRoutes<
    WorkerSessionRevokeWriteRoutesConfig,
    TestDependencies,
    TestEnterpriseSession
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerSessionRevokeWriteRoutes<
    WorkerSessionRevokeWriteRoutesConfig,
    TestDependencies,
    TestEnterpriseSession
  >>[1] = {
    dependencies,
    isAuthorizationError: (error) =>
      error instanceof TestRouteError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined,
    now: () => fixedNow,
    pathParam: vi.fn((value) => value?.trim() ?? ""),
    revokeSession: vi.fn(async () => revokedSession()),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerSessionRevokeWriteRoutes<
    WorkerSessionRevokeWriteRoutesConfig,
    TestDependencies,
    TestEnterpriseSession
  >(harness.app, options);

  return options;
}

describe("Worker session revoke write route", () => {
  it("fails closed when session revoke writes are disabled", async () => {
    const revokeSession = vi.fn();
    const harness = createRouteHarness({
      config: sessionRevokeWriteConfig({
        sessionRevokeWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      revokeSession
    });

    const response = await harness.routes
      .get("/api/enterprise/sessions/:id/revoke")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_session_revoke_write_model_route_disabled",
      success: false
    });
    expect(revokeSession).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before revoking sessions", async () => {
    const revokeSession = vi.fn();
    const harness = createRouteHarness({
      config: sessionRevokeWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      revokeSession
    });

    const response = await harness.routes
      .get("/api/enterprise/sessions/:id/revoke")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(revokeSession).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before revoking sessions", async () => {
    const revokeSession = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      revokeSession
    });

    const response = await harness.routes
      .get("/api/enterprise/sessions/:id/revoke")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(revokeSession).not.toHaveBeenCalled();
  });

  it("requires tenant context before revoking sessions", async () => {
    const revokeSession = vi.fn();
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/sessions/session_security_target/revoke",
        {
          method: "POST"
        }
      )
    });
    registerHarnessRoutes(harness, {
      revokeSession
    });

    const response = await harness.routes
      .get("/api/enterprise/sessions/:id/revoke")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(revokeSession).not.toHaveBeenCalled();
  });

  it("delegates validated route inputs to the PostgreSQL session revocation writer", async () => {
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness);

    const response = await harness.routes
      .get("/api/enterprise/sessions/:id/revoke")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      session: revokedSession(),
      success: true
    });
    expect(options.pathParam).toHaveBeenCalledWith("session_security_target");
    expect(options.revokeSession).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: harness.context.get("config"),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestId: "req_session_revoke_routes",
      sessionId: "session_security_target",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("returns delegated path authorization errors without revoking sessions", async () => {
    const revokeSession = vi.fn();
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      pathParam: vi.fn(() => {
        throw new TestRouteError(400, "invalid_path_parameter");
      }),
      revokeSession
    });

    const response = await harness.routes
      .get("/api/enterprise/sessions/:id/revoke")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_path_parameter",
      success: false
    });
    expect(revokeSession).not.toHaveBeenCalled();
  });

  it("preserves authorization errors from the session revocation writer", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      revokeSession: vi.fn(async () => {
        throw new TestRouteError(409, "session_not_revocable");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/sessions/:id/revoke")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(409);
    expect(body).toEqual({
      error: "session_not_revocable",
      success: false
    });
  });

  it("redacts unexpected session revocation writer failures", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      revokeSession: vi.fn(async () => {
        throw new Error("postgres://must-not-leak");
      })
    });

    try {
      const response = await harness.routes
        .get("/api/enterprise/sessions/:id/revoke")
        ?.(harness.context);
      const body = await response?.json();
      const logged = consoleError.mock.calls.map((call) => String(call[0])).join("\n");

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "session_revoke_unavailable",
        requestId: "req_session_revoke_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(logged).toContain("session_revoke_write_model_failed");
      expect(logged).toContain("req_session_revoke_routes");
      expect(logged).not.toContain("postgres://must-not-leak");
    } finally {
      consoleError.mockRestore();
    }
  });
});
