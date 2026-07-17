import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerInvitationAcceptWriteRoutes,
  type WorkerInvitationAcceptAuthorizationError,
  type WorkerInvitationAcceptWriteRoutesConfig,
  type WorkerInvitationAcceptWriteRoutesContext
} from "./invitationAcceptWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestInvitationAcceptRequestBody = {
  acceptanceCode: string;
  deviceName: string;
  invitationId: string;
};

type TestEnterpriseSession = {
  deviceName: string;
  expiresAt: string;
  id: string;
  status: "active" | "revoked";
  tenantId: string;
  userId: string;
};

type TestEnterpriseInvitation = {
  acceptedAt: string;
  acceptedByUserId: string;
  email: string;
  id: string;
  roles: string[];
  status: "accepted";
  tenantId: string;
};

type TestInvitationAcceptResult = {
  invitation: TestEnterpriseInvitation;
  session: TestEnterpriseSession;
  sessionToken: string;
};

type TestSnapshot = {
  tenant: {
    id: string;
  };
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerInvitationAcceptAuthorizationError["status"];

  constructor(status: WorkerInvitationAcceptAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T16:10:00.000Z");

function invitationAcceptWriteConfig(
  overrides: Partial<WorkerInvitationAcceptWriteRoutesConfig> = {}
): WorkerInvitationAcceptWriteRoutesConfig {
  return {
    invitationAcceptWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function requestBody(): TestInvitationAcceptRequestBody {
  return {
    acceptanceCode: "00112233445566778899AABBCCDDEEFF",
    deviceName: "Managed MacBook Pro",
    invitationId: "invitation_teacher_001"
  };
}

function acceptedResult(): TestInvitationAcceptResult {
  return {
    invitation: {
      acceptedAt: "2026-07-05T16:10:00.000Z",
      acceptedByUserId: "teacher_northview_001",
      email: "teacher@northview.edu",
      id: "invitation_teacher_001",
      roles: ["teacher", "reviewer"],
      status: "accepted",
      tenantId: "tenant_northview"
    },
    session: {
      deviceName: "Managed MacBook Pro",
      expiresAt: "2026-07-06T16:10:00.000Z",
      id: "session_invitation_accept_001",
      status: "active",
      tenantId: "tenant_northview",
      userId: "teacher_northview_001"
    },
    sessionToken: "dst1.header.payload"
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
  config?: WorkerInvitationAcceptWriteRoutesConfig;
  env?: WorkerInvitationAcceptWriteRoutesContext<WorkerInvitationAcceptWriteRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerInvitationAcceptWriteRoutesContext<WorkerInvitationAcceptWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const responseHeaders = new Map<string, string>();
  const config = input.config ?? invitationAcceptWriteConfig();
  const env = input.env ?? {
    ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY: "r".repeat(48),
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/auth/accept-invitation", {
      body: JSON.stringify(requestBody()),
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": "invitation-accept:route:001",
        "X-Digentra-Tenant-Id": "tenant_northview"
      },
      method: "POST"
    });

  function getContextValue(key: "config"): WorkerInvitationAcceptWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerInvitationAcceptWriteRoutesConfig | string {
    return key === "config" ? config : "req_invitation_accept_routes";
  }

  const context: WorkerInvitationAcceptWriteRoutesContext<WorkerInvitationAcceptWriteRoutesConfig> = {
    env,
    req: {
      raw: request
    },
    get: getContextValue,
    header(name, value) {
      responseHeaders.set(name, value);
    },
    json(body, status = 200) {
      return new Response(JSON.stringify(body), { status });
    }
  };

  return {
    app: {
      post(
        path: string,
        handler: (
          c: WorkerInvitationAcceptWriteRoutesContext<WorkerInvitationAcceptWriteRoutesConfig>
        ) => Response | Promise<Response>
      ) {
        routes.set(path, handler);
      }
    },
    context,
    responseHeaders,
    routes
  };
}

function registerHarnessRoutes(
  harness: ReturnType<typeof createRouteHarness>,
  overrides: Partial<Parameters<typeof registerWorkerInvitationAcceptWriteRoutes<
    WorkerInvitationAcceptWriteRoutesConfig,
    TestDependencies,
    TestInvitationAcceptRequestBody,
    TestInvitationAcceptResult,
    TestSnapshot
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const sessionProofRequest = new Request("https://api.digentra.example/snapshot-proof", {
    headers: {
      "X-Digentra-Session-Token": acceptedResult().sessionToken
    }
  });
  const defaults: Parameters<typeof registerWorkerInvitationAcceptWriteRoutes<
    WorkerInvitationAcceptWriteRoutesConfig,
    TestDependencies,
    TestInvitationAcceptRequestBody,
    TestInvitationAcceptResult,
    TestSnapshot
  >>[1] = {
    acceptInvitation: vi.fn(async () => acceptedResult()),
    dependencies,
    inputFromRequest: vi.fn(async () => requestBody()),
    isAuthorizationError: (error) =>
      error instanceof TestRouteError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined,
    now: () => fixedNow,
    readSnapshot: vi.fn(async () => snapshot()),
    requestWithSessionProof: vi.fn(() => sessionProofRequest),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName,
    sessionCookieHeader: vi.fn(() =>
      "__Host-digentra-enterprise-session-token=dst1.header.payload; HttpOnly; Secure; SameSite=Strict; Path=/"
    )
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerInvitationAcceptWriteRoutes<
    WorkerInvitationAcceptWriteRoutesConfig,
    TestDependencies,
    TestInvitationAcceptRequestBody,
    TestInvitationAcceptResult,
    TestSnapshot
  >(harness.app, options);

  return options;
}

describe("Worker invitation accept write route", () => {
  it("fails closed when invitation acceptance writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const acceptInvitation = vi.fn();
    const harness = createRouteHarness({
      config: invitationAcceptWriteConfig({
        invitationAcceptWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      acceptInvitation,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/auth/accept-invitation")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_invitation_accept_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(acceptInvitation).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing invitation bodies", async () => {
    const inputFromRequest = vi.fn();
    const acceptInvitation = vi.fn();
    const harness = createRouteHarness({
      config: invitationAcceptWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      acceptInvitation,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/auth/accept-invitation")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(acceptInvitation).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing invitation bodies", async () => {
    const inputFromRequest = vi.fn();
    const acceptInvitation = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      acceptInvitation,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/auth/accept-invitation")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(acceptInvitation).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing invitation bodies", async () => {
    const inputFromRequest = vi.fn();
    const acceptInvitation = vi.fn();
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/auth/accept-invitation", {
        body: JSON.stringify(requestBody()),
        headers: {
          "Content-Type": "application/json"
        },
        method: "POST"
      })
    });
    registerHarnessRoutes(harness, {
      acceptInvitation,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/auth/accept-invitation")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(acceptInvitation).not.toHaveBeenCalled();
  });

  it("accepts the invitation, sets the host-only cookie, and omits the browser bearer token", async () => {
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness);

    const response = await harness.routes
      .get("/api/enterprise/auth/accept-invitation")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      auth: {
        session: acceptedResult().session,
        snapshot: snapshot()
      },
      success: true
    });
    expect(options.inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(options.acceptInvitation).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: invitationAcceptWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      recoveryEncryptionKey: "r".repeat(48),
      request: harness.context.req.raw,
      requestBody: requestBody(),
      requestId: "req_invitation_accept_routes",
      tenantExternalKey: "tenant_northview"
    });
    expect(options.sessionCookieHeader).toHaveBeenCalledWith({
      now: fixedNow,
      session: acceptedResult().session,
      sessionToken: acceptedResult().sessionToken
    });
    expect(harness.responseHeaders.get("Set-Cookie")).toContain(
      "__Host-digentra-enterprise-session-token="
    );
    expect(options.requestWithSessionProof).toHaveBeenCalledWith(
      harness.context.req.raw,
      acceptedResult().sessionToken
    );
    expect(options.readSnapshot).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: harness.context.get("config"),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      dependencies: options.dependencies,
      request: expect.any(Request),
      tenantExternalKey: "tenant_northview"
    });
    expect(JSON.stringify(body)).not.toContain(acceptedResult().sessionToken);
  });

  it("returns the bearer session proof only to an explicit native client", async () => {
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/auth/accept-invitation",
        {
          body: JSON.stringify(requestBody()),
          headers: {
            "Content-Type": "application/json",
            "X-Digentra-Client-Platform": "native",
            "X-Digentra-Tenant-Id": "tenant_northview"
          },
          method: "POST"
        }
      )
    });
    const options = registerHarnessRoutes(harness);

    const response = await harness.routes
      .get("/api/enterprise/auth/accept-invitation")
      ?.(harness.context);

    const body = await response?.json();

    expect(body).toMatchObject({
      auth: {
        sessionToken: acceptedResult().sessionToken
      },
      success: true
    });
    expect(body).not.toHaveProperty("result");
    expect(options.sessionCookieHeader).not.toHaveBeenCalled();
    expect(harness.responseHeaders.has("Set-Cookie")).toBe(false);
  });

  it("fails closed when browser credential delivery cannot build a cookie", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      sessionCookieHeader: vi.fn(() => undefined) as never
    });

    const response = await harness.routes
      .get("/api/enterprise/auth/accept-invitation")
      ?.(harness.context);

    expect(response?.status).toBe(503);
    await expect(response?.json()).resolves.toEqual({
      error: "invitation_accept_unavailable",
      requestId: "req_invitation_accept_routes",
      success: false
    });
    expect(harness.responseHeaders.has("Set-Cookie")).toBe(false);
  });

  it("preserves authorization errors from parsing, acceptance, and snapshot reads", async () => {
    const parserHarness = createRouteHarness();
    registerHarnessRoutes(parserHarness, {
      inputFromRequest: vi.fn(async () => {
        throw new TestRouteError(400, "invalid_request_body");
      })
    });

    const parserResponse = await parserHarness.routes
      .get("/api/enterprise/auth/accept-invitation")
      ?.(parserHarness.context);
    const parserBody = await parserResponse?.json();

    expect(parserResponse?.status).toBe(400);
    expect(parserBody).toEqual({
      error: "invalid_request_body",
      success: false
    });

    const writerHarness = createRouteHarness();
    registerHarnessRoutes(writerHarness, {
      acceptInvitation: vi.fn(async () => {
        throw new TestRouteError(403, "invitation_code_invalid");
      })
    });

    const writerResponse = await writerHarness.routes
      .get("/api/enterprise/auth/accept-invitation")
      ?.(writerHarness.context);
    const writerBody = await writerResponse?.json();

    expect(writerResponse?.status).toBe(403);
    expect(writerBody).toEqual({
      error: "invitation_code_invalid",
      success: false
    });

    const snapshotHarness = createRouteHarness();
    registerHarnessRoutes(snapshotHarness, {
      readSnapshot: vi.fn(async () => {
        throw new TestRouteError(503, "snapshot_unavailable");
      })
    });

    const snapshotResponse = await snapshotHarness.routes
      .get("/api/enterprise/auth/accept-invitation")
      ?.(snapshotHarness.context);
    const snapshotBody = await snapshotResponse?.json();

    expect(snapshotResponse?.status).toBe(503);
    expect(snapshotBody).toEqual({
      error: "snapshot_unavailable",
      success: false
    });
  });

  it("redacts unexpected invitation acceptance failures", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      acceptInvitation: vi.fn(async () => {
        throw new Error("postgres://must-not-leak");
      })
    });

    try {
      const response = await harness.routes
        .get("/api/enterprise/auth/accept-invitation")
        ?.(harness.context);
      const body = await response?.json();
      const logged = consoleError.mock.calls.map((call) => String(call[0])).join("\n");

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "invitation_accept_unavailable",
        requestId: "req_invitation_accept_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(logged).toContain("invitation_accept_write_model_failed");
      expect(logged).toContain("req_invitation_accept_routes");
      expect(logged).not.toContain("postgres://must-not-leak");
    } finally {
      consoleError.mockRestore();
    }
  });
});
