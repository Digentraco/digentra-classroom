import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerInvitationRevokeWriteRoutes,
  type WorkerInvitationRevokeAuthorizationError,
  type WorkerInvitationRevokeWriteRoutesConfig,
  type WorkerInvitationRevokeWriteRoutesContext
} from "./invitationRevokeWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestEnterpriseInvitation = {
  email: string;
  id: string;
  revokedAt: string;
  revokedByName: string;
  roles: string[];
  status: "revoked";
  tenantId: string;
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerInvitationRevokeAuthorizationError["status"];

  constructor(status: WorkerInvitationRevokeAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T18:25:00.000Z");

function invitationRevokeWriteConfig(
  overrides: Partial<WorkerInvitationRevokeWriteRoutesConfig> = {}
): WorkerInvitationRevokeWriteRoutesConfig {
  return {
    invitationRevokeWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function revokedInvitation(): TestEnterpriseInvitation {
  return {
    email: "new.teacher@northview.edu",
    id: "invitation_teacher_002",
    revokedAt: "2026-07-05T18:25:00.000Z",
    revokedByName: "Northview Admin",
    roles: ["teacher", "reviewer"],
    status: "revoked",
    tenantId: "tenant_northview"
  };
}

function createRouteHarness(input: {
  config?: WorkerInvitationRevokeWriteRoutesConfig;
  env?: WorkerInvitationRevokeWriteRoutesContext<
    WorkerInvitationRevokeWriteRoutesConfig
  >["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerInvitationRevokeWriteRoutesContext<WorkerInvitationRevokeWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? invitationRevokeWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const params = input.params ?? {
    id: "invitation_teacher_002"
  };
  const request =
    input.request ??
    new Request(
      "https://api.digentra.example/api/enterprise/invitations/invitation_teacher_002/revoke",
      {
        body: JSON.stringify({}),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }
    );

  function getContextValue(key: "config"): WorkerInvitationRevokeWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerInvitationRevokeWriteRoutesConfig | string {
    return key === "config" ? config : "req_invitation_revoke_routes";
  }

  const context: WorkerInvitationRevokeWriteRoutesContext<
    WorkerInvitationRevokeWriteRoutesConfig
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
          c: WorkerInvitationRevokeWriteRoutesContext<WorkerInvitationRevokeWriteRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerInvitationRevokeWriteRoutes<
    WorkerInvitationRevokeWriteRoutesConfig,
    TestDependencies,
    TestEnterpriseInvitation
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerInvitationRevokeWriteRoutes<
    WorkerInvitationRevokeWriteRoutesConfig,
    TestDependencies,
    TestEnterpriseInvitation
  >>[1] = {
    dependencies,
    emptyInputFromRequest: vi.fn(async () => undefined),
    isAuthorizationError: (error) =>
      error instanceof TestRouteError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined,
    now: () => fixedNow,
    pathParam: vi.fn((value) => value?.trim() ?? ""),
    revokeInvitation: vi.fn(async () => revokedInvitation()),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerInvitationRevokeWriteRoutes<
    WorkerInvitationRevokeWriteRoutesConfig,
    TestDependencies,
    TestEnterpriseInvitation
  >(harness.app, options);

  return options;
}

describe("Worker invitation revoke write route", () => {
  it("fails closed when invitation revoke writes are disabled", async () => {
    const emptyInputFromRequest = vi.fn();
    const revokeInvitation = vi.fn();
    const harness = createRouteHarness({
      config: invitationRevokeWriteConfig({
        invitationRevokeWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      emptyInputFromRequest,
      revokeInvitation
    });

    const response = await harness.routes
      .get("/api/enterprise/invitations/:id/revoke")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_invitation_revoke_write_model_route_disabled",
      success: false
    });
    expect(emptyInputFromRequest).not.toHaveBeenCalled();
    expect(revokeInvitation).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before validating invitation revoke bodies", async () => {
    const emptyInputFromRequest = vi.fn();
    const revokeInvitation = vi.fn();
    const harness = createRouteHarness({
      config: invitationRevokeWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      emptyInputFromRequest,
      revokeInvitation
    });

    const response = await harness.routes
      .get("/api/enterprise/invitations/:id/revoke")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(emptyInputFromRequest).not.toHaveBeenCalled();
    expect(revokeInvitation).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before validating invitation revoke bodies", async () => {
    const emptyInputFromRequest = vi.fn();
    const revokeInvitation = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      emptyInputFromRequest,
      revokeInvitation
    });

    const response = await harness.routes
      .get("/api/enterprise/invitations/:id/revoke")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(emptyInputFromRequest).not.toHaveBeenCalled();
    expect(revokeInvitation).not.toHaveBeenCalled();
  });

  it("requires tenant context before validating invitation revoke bodies", async () => {
    const emptyInputFromRequest = vi.fn();
    const revokeInvitation = vi.fn();
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/invitations/invitation_teacher_002/revoke",
        {
          body: JSON.stringify({}),
          headers: {
            "Content-Type": "application/json"
          },
          method: "POST"
        }
      )
    });
    registerHarnessRoutes(harness, {
      emptyInputFromRequest,
      revokeInvitation
    });

    const response = await harness.routes
      .get("/api/enterprise/invitations/:id/revoke")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(emptyInputFromRequest).not.toHaveBeenCalled();
    expect(revokeInvitation).not.toHaveBeenCalled();
  });

  it("delegates validated route inputs to the PostgreSQL invitation revocation writer", async () => {
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness);

    const response = await harness.routes
      .get("/api/enterprise/invitations/:id/revoke")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: {
        invitation: revokedInvitation()
      },
      success: true
    });
    expect(options.pathParam).toHaveBeenCalledWith("invitation_teacher_002");
    expect(options.emptyInputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(options.revokeInvitation).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: harness.context.get("config"),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      invitationId: "invitation_teacher_002",
      now: fixedNow,
      request: harness.context.req.raw,
      requestId: "req_invitation_revoke_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("returns delegated path and body authorization errors before revoking invitations", async () => {
    const pathHarness = createRouteHarness();
    const pathRevokeInvitation = vi.fn();
    registerHarnessRoutes(pathHarness, {
      pathParam: vi.fn(() => {
        throw new TestRouteError(400, "invalid_path_parameter");
      }),
      revokeInvitation: pathRevokeInvitation
    });

    const pathResponse = await pathHarness.routes
      .get("/api/enterprise/invitations/:id/revoke")
      ?.(pathHarness.context);
    const pathBody = await pathResponse?.json();

    expect(pathResponse?.status).toBe(400);
    expect(pathBody).toEqual({
      error: "invalid_path_parameter",
      success: false
    });
    expect(pathRevokeInvitation).not.toHaveBeenCalled();

    const bodyHarness = createRouteHarness();
    const bodyRevokeInvitation = vi.fn();
    registerHarnessRoutes(bodyHarness, {
      emptyInputFromRequest: vi.fn(async () => {
        throw new TestRouteError(400, "invalid_request_body");
      }),
      revokeInvitation: bodyRevokeInvitation
    });

    const bodyResponse = await bodyHarness.routes
      .get("/api/enterprise/invitations/:id/revoke")
      ?.(bodyHarness.context);
    const body = await bodyResponse?.json();

    expect(bodyResponse?.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_request_body",
      success: false
    });
    expect(bodyRevokeInvitation).not.toHaveBeenCalled();
  });

  it("preserves authorization errors from the invitation revocation writer", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      revokeInvitation: vi.fn(async () => {
        throw new TestRouteError(409, "invitation_not_revocable");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/invitations/:id/revoke")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(409);
    expect(body).toEqual({
      error: "invitation_not_revocable",
      success: false
    });
  });

  it("redacts unexpected invitation revocation writer failures", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      revokeInvitation: vi.fn(async () => {
        throw new Error("postgres://must-not-leak");
      })
    });

    try {
      const response = await harness.routes
        .get("/api/enterprise/invitations/:id/revoke")
        ?.(harness.context);
      const body = await response?.json();
      const logged = consoleError.mock.calls.map((call) => String(call[0])).join("\n");

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "invitation_revoke_unavailable",
        requestId: "req_invitation_revoke_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(logged).toContain("invitation_revoke_write_model_failed");
      expect(logged).toContain("req_invitation_revoke_routes");
      expect(logged).not.toContain("postgres://must-not-leak");
    } finally {
      consoleError.mockRestore();
    }
  });
});
