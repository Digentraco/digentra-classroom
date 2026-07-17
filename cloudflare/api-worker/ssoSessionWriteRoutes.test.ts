import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerSsoSessionWriteRoutes,
  type WorkerSsoSessionWriteAuthorizationError,
  type WorkerSsoSessionWriteRoutesConfig,
  type WorkerSsoSessionWriteRoutesContext
} from "./ssoSessionWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestSsoSessionParsedInput = {
  claims: Record<string, unknown>;
  deviceName: string;
  email?: string;
  idToken?: string;
  name?: string;
};

type TestSsoSessionRequestBody = {
  claims: Record<string, unknown>;
  deviceName: string;
  email: string;
  name?: string;
};

type TestEnterpriseSession = {
  deviceName: string;
  expiresAt: string;
  id: string;
  status: "active" | "revoked";
  tenantId: string;
  userId: string;
};

type TestSsoEvaluation = {
  allowed: boolean;
  assignedRoles: string[];
  email: string;
  matchedMappingIds: string[];
  tenantId: string;
};

type TestSsoSessionAuth = {
  session: TestEnterpriseSession;
  sessionToken: string;
  ssoEvaluation: TestSsoEvaluation;
};

type TestSnapshot = {
  tenant: {
    id: string;
  };
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerSsoSessionWriteAuthorizationError["status"];

  constructor(status: WorkerSsoSessionWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T15:05:00.000Z");
const verifiedIdentityProofDigest = `sha256:${"a".repeat(64)}`;

function ssoSessionWriteConfig(
  overrides: Partial<WorkerSsoSessionWriteRoutesConfig> = {}
): WorkerSsoSessionWriteRoutesConfig {
  return {
    sessionTokenAudience: "digentra-classroom-api",
    ssoSessionWriteModelEnabled: true,
    tenantDataHyperdriveCacheDisabled: true,
    workerAppRateLimitMax: 100,
    workerAppRateLimitStore: "postgres",
    workerAppRateLimitWindowMs: 60_000,
    ...overrides
  };
}

function parsedInput(): TestSsoSessionParsedInput {
  return {
    claims: {
      groups: ["teachers"]
    },
    deviceName: "Managed MacBook Pro",
    email: "teacher@northview.edu",
    name: "Northview Teacher"
  };
}

function requestBody(): TestSsoSessionRequestBody {
  return {
    claims: {
      groups: ["teachers"]
    },
    deviceName: "Managed MacBook Pro",
    email: "teacher@northview.edu",
    name: "Northview Teacher"
  };
}

function authResult(): TestSsoSessionAuth {
  return {
    session: {
      deviceName: "Managed MacBook Pro",
      expiresAt: "2026-07-06T15:05:00.000Z",
      id: "session_sso_001",
      status: "active",
      tenantId: "tenant_northview",
      userId: "teacher_sso_001"
    },
    sessionToken: "dst1.header.payload",
    ssoEvaluation: {
      allowed: true,
      assignedRoles: ["teacher"],
      email: "teacher@northview.edu",
      matchedMappingIds: ["claim_mapping_teachers"],
      tenantId: "tenant_northview"
    }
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
  config?: WorkerSsoSessionWriteRoutesConfig;
  env?: WorkerSsoSessionWriteRoutesContext<WorkerSsoSessionWriteRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerSsoSessionWriteRoutesContext<WorkerSsoSessionWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const responseHeaders = new Map<string, string>();
  const config = input.config ?? ssoSessionWriteConfig();
  const env = input.env ?? {
    ENTERPRISE_SSO_SESSION_RECOVERY_ENCRYPTION_KEY:
      "sso-session-recovery-key-that-is-at-least-32-characters",
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/auth/sso-session", {
      body: JSON.stringify(parsedInput()),
      headers: {
        "Content-Type": "application/json",
        "X-Digentra-Tenant-Id": "tenant_northview"
      },
      method: "POST"
    });

  function getContextValue(key: "config"): WorkerSsoSessionWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerSsoSessionWriteRoutesConfig | string {
    return key === "config" ? config : "req_sso_session_routes";
  }

  const context: WorkerSsoSessionWriteRoutesContext<WorkerSsoSessionWriteRoutesConfig> = {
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
          c: WorkerSsoSessionWriteRoutesContext<WorkerSsoSessionWriteRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerSsoSessionWriteRoutes<
    WorkerSsoSessionWriteRoutesConfig,
    TestDependencies,
    TestSsoSessionParsedInput,
    TestSsoSessionRequestBody,
    TestSsoSessionAuth,
    TestSnapshot
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const sessionProofRequest = new Request("https://api.digentra.example/snapshot-proof", {
    headers: {
      "X-Digentra-Session-Token": authResult().sessionToken
    }
  });
  const defaults: Parameters<typeof registerWorkerSsoSessionWriteRoutes<
    WorkerSsoSessionWriteRoutesConfig,
    TestDependencies,
    TestSsoSessionParsedInput,
    TestSsoSessionRequestBody,
    TestSsoSessionAuth,
    TestSnapshot
  >>[1] = {
    createSession: vi.fn(async () => authResult()),
    dependencies,
    inputFromRequest: vi.fn(async () => parsedInput()),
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
    resolveInput: vi.fn(async () => ({
      requestBody: requestBody(),
      verifiedIdentityProofDigest
    })),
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

  registerWorkerSsoSessionWriteRoutes<
    WorkerSsoSessionWriteRoutesConfig,
    TestDependencies,
    TestSsoSessionParsedInput,
    TestSsoSessionRequestBody,
    TestSsoSessionAuth,
    TestSnapshot
  >(harness.app, options);

  return options;
}

describe("Worker SSO session write route", () => {
  it("fails closed when SSO session writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const createSession = vi.fn();
    const harness = createRouteHarness({
      config: ssoSessionWriteConfig({
        ssoSessionWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createSession,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/auth/sso-session")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_sso_session_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createSession).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing SSO session bodies", async () => {
    const inputFromRequest = vi.fn();
    const createSession = vi.fn();
    const harness = createRouteHarness({
      config: ssoSessionWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createSession,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/auth/sso-session")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createSession).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing SSO session bodies", async () => {
    const inputFromRequest = vi.fn();
    const createSession = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      createSession,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/auth/sso-session")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createSession).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing SSO session bodies", async () => {
    const inputFromRequest = vi.fn();
    const createSession = vi.fn();
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/auth/sso-session", {
        body: JSON.stringify(parsedInput()),
        headers: {
          "Content-Type": "application/json"
        },
        method: "POST"
      })
    });
    registerHarnessRoutes(harness, {
      createSession,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/auth/sso-session")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createSession).not.toHaveBeenCalled();
  });

  it("creates the SSO session, sets the host-only cookie, and omits the browser bearer token", async () => {
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness);

    const response = await harness.routes
      .get("/api/enterprise/auth/sso-session")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(201);
    expect(body).toEqual({
      auth: {
        session: authResult().session,
        snapshot: snapshot(),
        ssoEvaluation: authResult().ssoEvaluation
      },
      success: true
    });
    expect(options.inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(options.resolveInput).toHaveBeenCalledWith({
      config: harness.context.get("config"),
      env: harness.context.env,
      parsedInput: parsedInput(),
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
    expect(options.createSession).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      credentialCustody: "browser-cookie",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      rateLimitConfig: harness.context.get("config"),
      request: harness.context.req.raw,
      requestBody: requestBody(),
      requestId: "req_sso_session_routes",
      recoveryEncryptionKey:
        "sso-session-recovery-key-that-is-at-least-32-characters",
      tenantExternalKey: "tenant_northview",
      verifiedIdentityProofDigest
    });
    expect(options.sessionCookieHeader).toHaveBeenCalledWith({
      now: fixedNow,
      session: authResult().session,
      sessionToken: authResult().sessionToken
    });
    expect(harness.responseHeaders.get("Set-Cookie")).toContain(
      "__Host-digentra-enterprise-session-token="
    );
    expect(options.requestWithSessionProof).toHaveBeenCalledWith(
      harness.context.req.raw,
      authResult().sessionToken
    );
    expect(options.readSnapshot).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: harness.context.get("config"),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      dependencies: options.dependencies,
      request: expect.any(Request),
      tenantExternalKey: "tenant_northview"
    });
    expect(JSON.stringify(body)).not.toContain(authResult().sessionToken);
  });

  it("returns the bearer session proof only to an explicit native client", async () => {
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/auth/sso-session", {
        body: JSON.stringify(parsedInput()),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Client-Platform": "native",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      })
    });
    const options = registerHarnessRoutes(harness);

    const response = await harness.routes
      .get("/api/enterprise/auth/sso-session")
      ?.(harness.context);

    await expect(response?.json()).resolves.toMatchObject({
      auth: {
        sessionToken: authResult().sessionToken
      },
      success: true
    });
    expect(options.sessionCookieHeader).not.toHaveBeenCalled();
    expect(harness.responseHeaders.has("Set-Cookie")).toBe(false);
  });

  it("fails closed when browser credential delivery cannot build a cookie", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      sessionCookieHeader: vi.fn(() => undefined) as never
    });

    const response = await harness.routes
      .get("/api/enterprise/auth/sso-session")
      ?.(harness.context);

    expect(response?.status).toBe(503);
    await expect(response?.json()).resolves.toEqual({
      error: "sso_session_unavailable",
      requestId: "req_sso_session_routes",
      success: false
    });
    expect(harness.responseHeaders.has("Set-Cookie")).toBe(false);
  });

  it("preserves authorization errors from SSO parsing, resolution, creation, and snapshot reads", async () => {
    const parserHarness = createRouteHarness();
    registerHarnessRoutes(parserHarness, {
      inputFromRequest: vi.fn(async () => {
        throw new TestRouteError(400, "invalid_request_body");
      })
    });

    const parserResponse = await parserHarness.routes
      .get("/api/enterprise/auth/sso-session")
      ?.(parserHarness.context);
    const parserBody = await parserResponse?.json();

    expect(parserResponse?.status).toBe(400);
    expect(parserBody).toEqual({
      error: "invalid_request_body",
      success: false
    });

    const resolverHarness = createRouteHarness();
    registerHarnessRoutes(resolverHarness, {
      resolveInput: vi.fn(async () => {
        throw new TestRouteError(401, "sso_jwt_required");
      })
    });

    const resolverResponse = await resolverHarness.routes
      .get("/api/enterprise/auth/sso-session")
      ?.(resolverHarness.context);
    const resolverBody = await resolverResponse?.json();

    expect(resolverResponse?.status).toBe(401);
    expect(resolverBody).toEqual({
      error: "sso_jwt_required",
      success: false
    });

    const writerHarness = createRouteHarness();
    registerHarnessRoutes(writerHarness, {
      createSession: vi.fn(async () => {
        throw new TestRouteError(403, "sso_claim_mapping_denied");
      })
    });

    const writerResponse = await writerHarness.routes
      .get("/api/enterprise/auth/sso-session")
      ?.(writerHarness.context);
    const writerBody = await writerResponse?.json();

    expect(writerResponse?.status).toBe(403);
    expect(writerBody).toEqual({
      error: "sso_claim_mapping_denied",
      success: false
    });

    const snapshotHarness = createRouteHarness();
    registerHarnessRoutes(snapshotHarness, {
      readSnapshot: vi.fn(async () => {
        throw new TestRouteError(503, "snapshot_unavailable");
      })
    });

    const snapshotResponse = await snapshotHarness.routes
      .get("/api/enterprise/auth/sso-session")
      ?.(snapshotHarness.context);
    const snapshotBody = await snapshotResponse?.json();

    expect(snapshotResponse?.status).toBe(503);
    expect(snapshotBody).toEqual({
      error: "snapshot_unavailable",
      success: false
    });
    expect(snapshotHarness.responseHeaders.has("Set-Cookie")).toBe(false);
  });

  it("redacts unexpected SSO session failures", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      createSession: vi.fn(async () => {
        throw new Error("postgres://must-not-leak");
      })
    });

    try {
      const response = await harness.routes
        .get("/api/enterprise/auth/sso-session")
        ?.(harness.context);
      const body = await response?.json();
      const logged = consoleError.mock.calls.map((call) => String(call[0])).join("\n");

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "sso_session_unavailable",
        requestId: "req_sso_session_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(logged).toContain("sso_session_write_model_failed");
      expect(logged).toContain("req_sso_session_routes");
      expect(logged).not.toContain("postgres://must-not-leak");
    } finally {
      consoleError.mockRestore();
    }
  });
});
