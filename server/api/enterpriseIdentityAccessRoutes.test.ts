import { createSign, generateKeyPairSync } from "crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  claimEnterpriseIdempotencyKey,
  completeEnterpriseIdempotencyKey,
  enterpriseIdempotencyRequestHash,
  failEnterpriseIdempotencyKey
} from "../enterprise/enterpriseApiIdempotency";
import {
  createEnterpriseInvitation,
  getEnterpriseSnapshot,
  retryIdentityProviderDirectoryEvent,
  runIdentityProviderDirectorySync,
  runIdentityProviderDirectorySyncJob,
  runIdentityProviderDirectoryWebhook,
  updateRolePermissions,
  updateUserRoles,
  upsertIdentityProviderDirectorySyncJob
} from "../enterprise/enterpriseRepository";
import { getEnterpriseActorWithPermission } from "../enterprise/authorization";
import { shouldUsePostgresEnterpriseState } from "../enterprise/enterpriseRuntimeBackend";
import { enterpriseSessionTokenCookieName } from "../enterprise/enterpriseSessionCookies";
import type {
  EnterpriseRouteHandler,
  EnterpriseRouteRegistrar,
  EnterpriseRouteRequest,
  EnterpriseRouteResponder
} from "./enterpriseRouteUtils";
import { registerEnterpriseIdentityAccessRoutes } from "./enterpriseIdentityAccessRoutes";

const repositoryMocks = vi.hoisted(() => ({
  acceptEnterpriseInvitation: vi.fn(),
  completeAccessReview: vi.fn(),
  createAccessReview: vi.fn(),
  createEnterpriseDemoSession: vi.fn(),
  createEnterpriseInvitation: vi.fn(),
  createEnterpriseSsoSession: vi.fn(),
  deprovisionEnterpriseUser: vi.fn(),
  getEnterpriseIdpDirectoryReadinessSummary: vi.fn(),
  getEnterpriseSnapshot: vi.fn(),
  hardenEnterpriseAccessReviewReadiness: vi.fn(),
  hardenEnterpriseIdpDirectoryReadiness: vi.fn(),
  retryIdentityProviderDirectoryEvent: vi.fn(),
  revokeEnterpriseInvitation: vi.fn(),
  runIdentityProviderDirectorySync: vi.fn(),
  runIdentityProviderDirectorySyncJob: vi.fn(),
  runIdentityProviderDirectoryWebhook: vi.fn(),
  updateRolePermissions: vi.fn(),
  updateUserRoles: vi.fn(),
  upsertIdentityProviderDirectorySyncJob: vi.fn()
}));

const authMocks = vi.hoisted(() => ({
  AuthorizationError: class AuthorizationError extends Error {
    constructor(
      public readonly status: number,
      message: string
    ) {
      super(message);
      this.name = "AuthorizationError";
    }
  },
  getEnterpriseActorWithPermission: vi.fn(),
  getEnterpriseRequestContext: vi.fn()
}));

const enterpriseIdempotencyMocks = vi.hoisted(() => ({
  claimEnterpriseIdempotencyKey: vi.fn(),
  completeEnterpriseIdempotencyKey: vi.fn(),
  failEnterpriseIdempotencyKey: vi.fn()
}));

const originalSsoJwtEnv = {
  ENTERPRISE_SSO_JWT_ALLOWED_ALGORITHMS: process.env.ENTERPRISE_SSO_JWT_ALLOWED_ALGORITHMS,
  ENTERPRISE_SSO_JWT_AUDIENCE: process.env.ENTERPRISE_SSO_JWT_AUDIENCE,
  ENTERPRISE_SSO_JWT_ISSUER: process.env.ENTERPRISE_SSO_JWT_ISSUER,
  ENTERPRISE_SSO_JWT_PUBLIC_KEY: process.env.ENTERPRISE_SSO_JWT_PUBLIC_KEY,
  ENTERPRISE_SSO_JWT_TENANT_CLAIM: process.env.ENTERPRISE_SSO_JWT_TENANT_CLAIM,
  REQUIRE_ENTERPRISE_SSO_JWT: process.env.REQUIRE_ENTERPRISE_SSO_JWT,
  REQUIRE_ENTERPRISE_SSO_JWT_TENANT_CLAIM:
    process.env.REQUIRE_ENTERPRISE_SSO_JWT_TENANT_CLAIM
};

const ssoJwtKeyPair = generateKeyPairSync("rsa", { modulusLength: 2048 });
const ssoJwtPublicKeyPem = ssoJwtKeyPair.publicKey
  .export({ format: "pem", type: "spki" })
  .toString();

vi.mock("../enterprise/enterpriseRepository", () => repositoryMocks);
vi.mock("../enterprise/authorization", () => authMocks);
vi.mock("../enterprise/enterpriseApiIdempotency", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../enterprise/enterpriseApiIdempotency")>();

  return {
    ...actual,
    claimEnterpriseIdempotencyKey: enterpriseIdempotencyMocks.claimEnterpriseIdempotencyKey,
    completeEnterpriseIdempotencyKey: enterpriseIdempotencyMocks.completeEnterpriseIdempotencyKey,
    failEnterpriseIdempotencyKey: enterpriseIdempotencyMocks.failEnterpriseIdempotencyKey
  };
});
vi.mock("../enterprise/enterpriseRuntimeBackend", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../enterprise/enterpriseRuntimeBackend")>();

  return {
    ...actual,
    shouldUsePostgresEnterpriseState: vi.fn(() => false)
  };
});

type RouteHandler = EnterpriseRouteHandler;

function registeredHandlers() {
  const patchHandlers = new Map<string, RouteHandler>();
  const postHandlers = new Map<string, RouteHandler>();
  const app = {
    delete: vi.fn(),
    get: vi.fn(),
    patch: vi.fn((path: string, routeHandler: RouteHandler) => {
      patchHandlers.set(path, routeHandler);
    }),
    post: vi.fn((path: string, routeHandler: RouteHandler) => {
      postHandlers.set(path, routeHandler);
    }),
    put: vi.fn()
  } as unknown as EnterpriseRouteRegistrar;

  registerEnterpriseIdentityAccessRoutes(app);

  return {
    patch(routePath: string): RouteHandler {
      const handler = patchHandlers.get(routePath);

      if (!handler) {
        throw new Error(`${routePath} route was not registered.`);
      }

      return handler;
    },
    post(routePath: string): RouteHandler {
      const handler = postHandlers.get(routePath);

      if (!handler) {
        throw new Error(`${routePath} route was not registered.`);
      }

      return handler;
    }
  };
}

function restoreEnvValue(key: keyof typeof originalSsoJwtEnv): void {
  const value = originalSsoJwtEnv[key];

  if (value === undefined) {
    delete process.env[key];
    return;
  }

  process.env[key] = value;
}

function base64UrlJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

function signSsoJwt(payloadOverrides: Record<string, unknown> = {}): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlJson({ alg: "RS256", kid: "route-key", typ: "JWT" });
  const payload = base64UrlJson({
    aud: "digentra-classroom-api",
    digentra_tenant_id: "tenant_northview",
    email: "teacher.verified@school.example",
    exp: now + 300,
    groups: ["teachers"],
    iat: now,
    iss: "https://idp.school.example",
    name: "Verified Teacher",
    role: "teacher",
    sub: "route-subject-unit",
    ...payloadOverrides
  });
  const signingInput = `${header}.${payload}`;
  const signature = createSign("RSA-SHA256")
    .update(signingInput)
    .sign(ssoJwtKeyPair.privateKey)
    .toString("base64url");

  return `${signingInput}.${signature}`;
}

function configureSsoJwtEnv(): void {
  process.env.REQUIRE_ENTERPRISE_SSO_JWT = "true";
  process.env.REQUIRE_ENTERPRISE_SSO_JWT_TENANT_CLAIM = "true";
  process.env.ENTERPRISE_SSO_JWT_ALLOWED_ALGORITHMS = "RS256";
  process.env.ENTERPRISE_SSO_JWT_AUDIENCE = "digentra-classroom-api";
  process.env.ENTERPRISE_SSO_JWT_ISSUER = "https://idp.school.example";
  process.env.ENTERPRISE_SSO_JWT_PUBLIC_KEY = ssoJwtPublicKeyPem;
  process.env.ENTERPRISE_SSO_JWT_TENANT_CLAIM = "digentra_tenant_id";
}

function createMockRequest(
  body: unknown = {},
  params: EnterpriseRouteRequest["params"] = {},
  headers: Record<string, string> = {}
) {
  const normalizedHeaders = Object.fromEntries(
    Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value])
  );

  return {
    body,
    header(name: string) {
      const normalizedName = name.toLowerCase();

      if (normalizedName === "x-digentra-request-id") {
        return "req_identity";
      }

      return normalizedHeaders[normalizedName];
    },
    params
  } as EnterpriseRouteRequest;
}

function createMockResponse(request: EnterpriseRouteRequest) {
  let response: EnterpriseRouteResponder & {
    getHeader(name: string): number | string | readonly string[] | undefined;
  };
  const headers = new Map<string, number | string | readonly string[]>();
  const json = vi.fn((_payload: unknown) => response);
  const getHeader = vi.fn((name: string) => headers.get(name));
  const setHeader = vi.fn((name: string, value: number | string | readonly string[]) => {
    headers.set(name, value);
    return response;
  });
  const status = vi.fn((_statusCode: number) => response);

  response = {
    getHeader,
    json,
    req: request,
    setHeader,
    status
  };

  return { getHeader, headers, json, response, setHeader, status };
}

describe("enterprise identity access routes", () => {
  const snapshot = {
    idpDirectorySyncJobs: [{ id: "idp_job_unit" }],
    rolePermissions: [{ role: "school_admin" }],
    teachers: [{ id: "teacher_unit" }],
    tenant: { id: "tenant_northview" }
  };
  const actor = {
    id: "user_001",
    name: "Security Admin",
    roles: ["owner"],
    tenantId: "tenant_northview"
  };

  function idpJobWithSecretMaterial() {
    return {
      adapter: "okta_scim",
      deprovisionMissingUsers: true,
      enabled: true,
      frequency: "daily",
      id: "idp_job_secret_route",
      mode: "apply",
      providerName: "Okta",
      sampleUsers: [],
      status: "scheduled",
      tenantId: "tenant_northview",
      updatedAt: "2026-06-19T12:00:00.000Z",
      webhookEnabled: true,
      webhookSecret: "raw-route-webhook-secret",
      webhookSecretConfigured: true,
      webhookSecretHash: "sha256:raw-route-webhook-secret",
      webhookSecretPreview: "raw-...cret"
    };
  }

  function snapshotWithIdpSecretMaterial() {
    return {
      ...snapshot,
      idpDirectorySyncJobs: [idpJobWithSecretMaterial()]
    };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getEnterpriseSnapshot).mockResolvedValue(snapshot as never);
    vi.mocked(getEnterpriseActorWithPermission).mockReturnValue(actor as never);
    vi.mocked(shouldUsePostgresEnterpriseState).mockReturnValue(false);
    vi.mocked(claimEnterpriseIdempotencyKey).mockResolvedValue({
      recordId: "idem_identity_route",
      status: "started"
    } as never);
    vi.mocked(completeEnterpriseIdempotencyKey).mockResolvedValue(undefined as never);
    vi.mocked(failEnterpriseIdempotencyKey).mockResolvedValue(undefined as never);
    vi.mocked(authMocks.getEnterpriseRequestContext).mockReturnValue({
      requestId: "req_identity",
      tenantId: "tenant_northview"
    });
  });

  afterEach(() => {
    for (const key of Object.keys(originalSsoJwtEnv) as (keyof typeof originalSsoJwtEnv)[]) {
      restoreEnvValue(key);
    }
  });

  it("rejects unknown demo-session fields before repository mutation", async () => {
    const handlers = registeredHandlers();
    const request = createMockRequest({
      deviceName: "Teacher Browser",
      role: "owner",
      userId: "user_001"
    });
    const { json, response, status } = createMockResponse(request);

    await handlers.post("/api/enterprise/auth/demo-session")(request, response);

    expect(status).toHaveBeenCalledWith(400);
    expect(repositoryMocks.createEnterpriseDemoSession).not.toHaveBeenCalled();
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        errorInfo: expect.objectContaining({
          code: "validation_error",
          status: 400
        })
      })
    );
  });

  it("rejects oversized SSO claim payloads before repository mutation", async () => {
    const handlers = registeredHandlers();
    const claims = Object.fromEntries(
      Array.from({ length: 51 }, (_, index) => [`claim_${index}`, `value_${index}`])
    );
    const request = createMockRequest({
      claims,
      deviceName: "SSO Browser",
      email: "teacher@school.example"
    });
    const { json, response, status } = createMockResponse(request);

    await handlers.post("/api/enterprise/auth/sso-session")(request, response);

    expect(status).toHaveBeenCalledWith(400);
    expect(repositoryMocks.createEnterpriseSsoSession).not.toHaveBeenCalled();
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        errorInfo: expect.objectContaining({
          code: "validation_error",
          status: 400
        })
      })
    );
  });

  it("requires verified SSO JWT proof before creating strict SSO sessions", async () => {
    configureSsoJwtEnv();
    const handlers = registeredHandlers();
    const request = createMockRequest({
      claims: { role: "teacher" },
      deviceName: "SSO Browser",
      email: "teacher@school.example"
    });
    const { json, response, status } = createMockResponse(request);

    await handlers.post("/api/enterprise/auth/sso-session")(request, response);

    expect(status).toHaveBeenCalledWith(401);
    expect(repositoryMocks.createEnterpriseSsoSession).not.toHaveBeenCalled();
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        errorInfo: expect.objectContaining({
          code: "unauthorized",
          status: 401
        })
      })
    );
  });

  it("passes verified SSO JWT claims into SSO session creation instead of spoofable body identity", async () => {
    configureSsoJwtEnv();
    repositoryMocks.createEnterpriseSsoSession.mockResolvedValue({
      session: {
        expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        id: "session_sso_route"
      },
      sessionToken: "token_sso_route",
      snapshot
    });
    const handlers = registeredHandlers();
    const request = createMockRequest({
      claims: {
        role: "owner"
      },
      deviceName: "SSO Browser",
      email: "attacker@school.example",
      idToken: signSsoJwt(),
      name: "Attacker"
    });
    const { response, status } = createMockResponse(request);

    await handlers.post("/api/enterprise/auth/sso-session")(request, response);

    expect(status).toHaveBeenCalledWith(201);
    expect(repositoryMocks.createEnterpriseSsoSession).toHaveBeenCalledWith(
      expect.objectContaining({
        claims: expect.objectContaining({
          digentra_tenant_id: "tenant_northview",
          groups: ["teachers"],
          role: "teacher",
          sub: "route-subject-unit"
        }),
        deviceName: "SSO Browser",
        email: "teacher.verified@school.example",
        name: "Verified Teacher"
      }),
      expect.objectContaining({
        requestId: "req_identity",
        tenantId: "tenant_northview"
      }),
      snapshot
    );
    expect(repositoryMocks.createEnterpriseSsoSession.mock.calls[0]?.[0].email).not.toBe(
      "attacker@school.example"
    );
    expect(repositoryMocks.createEnterpriseSsoSession.mock.calls[0]?.[0].claims.role).not.toBe(
      "owner"
    );
  });

  it("sets an HttpOnly secure enterprise session cookie on SSO session creation", async () => {
    repositoryMocks.createEnterpriseSsoSession.mockResolvedValue({
      session: {
        expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        id: "session_cookie_route"
      },
      sessionToken: "dst1.cookie-session-token",
      snapshot
    });
    const handlers = registeredHandlers();
    const request = createMockRequest({
      claims: {
        group: "teachers"
      },
      deviceName: "Managed teacher browser",
      email: "teacher@school.example"
    });
    const { headers, response, status } = createMockResponse(request);

    await handlers.post("/api/enterprise/auth/sso-session")(request, response);

    const setCookie = headers.get("Set-Cookie");
    const cookieHeader = Array.isArray(setCookie) ? setCookie.join("\n") : String(setCookie ?? "");

    expect(status).toHaveBeenCalledWith(201);
    expect(cookieHeader).toContain(`${enterpriseSessionTokenCookieName}=dst1.cookie-session-token`);
    expect(cookieHeader).toContain("HttpOnly");
    expect(cookieHeader).toContain("Secure");
    expect(cookieHeader).toContain("SameSite=Strict");
    expect(cookieHeader).toContain("Path=/");
    expect(cookieHeader).toMatch(/Max-Age=\d+/);
  });

  it("redacts raw SSO claims and snapshot secrets from auth session responses", async () => {
    repositoryMocks.createEnterpriseSsoSession.mockResolvedValue({
      session: {
        expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        id: "session_sso_route"
      },
      sessionToken: "token_sso_route",
      snapshot: snapshotWithIdpSecretMaterial(),
      ssoEvaluation: {
        allowed: true,
        assignedRoles: ["teacher"],
        email: "teacher@school.example",
        matchedMappingIds: ["sso_map_route"],
        normalizedClaims: {
          group: "raw_idp_group_secret",
          id_token: "raw_idp_token_secret"
        },
        tenantId: "tenant_northview"
      }
    });
    const handlers = registeredHandlers();
    const request = createMockRequest({
      claims: {
        group: "raw_idp_group_secret",
        id_token: "raw_idp_token_secret"
      },
      deviceName: "SSO Browser",
      email: "teacher@school.example"
    });
    const { json, response, status } = createMockResponse(request);

    await handlers.post("/api/enterprise/auth/sso-session")(request, response);

    expect(status).toHaveBeenCalledWith(201);
    const payload = json.mock.calls[0]?.[0] as {
      auth: {
        snapshot: { idpDirectorySyncJobs: Record<string, unknown>[] };
        ssoEvaluation: { normalizedClaims: Record<string, unknown> };
      };
    };
    expect(payload.auth.ssoEvaluation.normalizedClaims).toEqual({});
    expect(payload.auth.snapshot.idpDirectorySyncJobs[0]).toMatchObject({
      id: "idp_job_secret_route",
      webhookSecretConfigured: true
    });
    expect(payload.auth.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty("webhookSecret");
    expect(payload.auth.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty("webhookSecretHash");
    expect(payload.auth.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty("webhookSecretPreview");
    expect(JSON.stringify(payload)).not.toContain("raw_idp_group_secret");
    expect(JSON.stringify(payload)).not.toContain("raw_idp_token_secret");
    expect(JSON.stringify(payload)).not.toContain("raw-route-webhook-secret");
  });

  it("passes the authoritative route snapshot into RBAC mutations", async () => {
    vi.mocked(updateRolePermissions).mockResolvedValue(snapshotWithIdpSecretMaterial() as never);
    vi.mocked(updateUserRoles).mockResolvedValue(snapshot as never);
    const handlers = registeredHandlers();
    const roleRequest = createMockRequest(
      {
        permissions: ["enterprise.read", "security.manage"]
      },
      { role: "school_admin" }
    );
    const { json, response } = createMockResponse(roleRequest);

    await handlers.patch("/api/enterprise/access-control/roles/:role")(
      roleRequest,
      response
    );

    const userRequest = createMockRequest(
      {
        roles: ["school_admin", "teacher"]
      },
      { userId: "teacher_unit" }
    );
    await handlers.patch("/api/enterprise/access-control/users/:userId/roles")(
      userRequest,
      createMockResponse(userRequest).response
    );

    expect(updateRolePermissions).toHaveBeenCalledWith(
      {
        permissions: ["enterprise.read", "security.manage"],
        role: "school_admin"
      },
      actor,
      snapshot
    );
    expect(updateUserRoles).toHaveBeenCalledWith(
      {
        roles: ["school_admin", "teacher"],
        userId: "teacher_unit"
      },
      actor,
      snapshot
    );
    const payload = json.mock.calls[0]?.[0] as {
      snapshot: { idpDirectorySyncJobs: Record<string, unknown>[] };
    };
    expect(payload.snapshot.idpDirectorySyncJobs[0]).toMatchObject({
      id: "idp_job_secret_route",
      webhookSecretConfigured: true
    });
    expect(payload.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty("webhookSecret");
    expect(payload.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty("webhookSecretHash");
    expect(payload.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty("webhookSecretPreview");
    expect(JSON.stringify(payload)).not.toContain("raw-route-webhook-secret");
    expect(JSON.stringify(payload)).not.toContain("sha256:raw-route-webhook-secret");
  });

  it("passes the authoritative route snapshot into IdP sync job upserts", async () => {
    vi.mocked(upsertIdentityProviderDirectorySyncJob).mockResolvedValue(snapshot as never);
    const handlers = registeredHandlers();
    const request = createMockRequest({
      deprovisionMissingUsers: true,
      enabled: true,
      frequency: "daily",
      mode: "apply",
      providerName: "Google Workspace",
      sampleUsers: [
        {
          email: "teacher@school.example",
          status: "active"
        }
      ],
      webhookEnabled: true,
      webhookSecret: "super-secret-value"
    }, {}, { "Idempotency-Key": "idp-sync-job:unit" });
    const { response, status } = createMockResponse(request);

    await handlers.post("/api/enterprise/security/idp-directory-sync/jobs")(
      request,
      response
    );

    expect(status).toHaveBeenCalledWith(201);
    expect(upsertIdentityProviderDirectorySyncJob).toHaveBeenCalledWith(
      {
        deprovisionMissingUsers: true,
        enabled: true,
        frequency: "daily",
        mode: "apply",
        providerName: "Google Workspace",
        sampleUsers: [
          {
            email: "teacher@school.example",
            status: "active"
          }
        ],
        webhookEnabled: true,
        webhookSecret: "super-secret-value"
      },
      actor,
      snapshot
    );
  });

  it("rejects malformed IdP sync job run bodies before snapshot access", async () => {
    const handlers = registeredHandlers();
    const request = createMockRequest("unsafe-body", { jobId: "idp_job_unit" });
    const { json, response, status } = createMockResponse(request);

    await handlers.post("/api/enterprise/security/idp-directory-sync/jobs/:jobId/run")(
      request,
      response
    );

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        error: "Invalid enterprise request body.",
        errorInfo: expect.objectContaining({
          code: "bad_request",
          message: "Invalid enterprise request body.",
          status: 400
        })
      })
    );
    expect(getEnterpriseSnapshot).not.toHaveBeenCalled();
    expect(runIdentityProviderDirectorySyncJob).not.toHaveBeenCalled();
  });

  it("passes validated IdP signed webhook headers into webhook workflow", async () => {
    vi.mocked(runIdentityProviderDirectoryWebhook).mockResolvedValue({
      event: { id: "idp_event_unit" },
      job: idpJobWithSecretMaterial(),
      snapshot: snapshotWithIdpSecretMaterial(),
      syncRun: { status: "completed" }
    } as never);
    const handlers = registeredHandlers();
    const request = createMockRequest(
      {
        deprovisionMissingUsers: true,
        users: [
          {
            email: "teacher@school.example",
            status: "active"
          }
        ]
      },
      { jobId: "idp_job_unit" },
      {
        "x-digentra-idp-timestamp": "2026-06-17T12:00:00.000Z",
        "x-digentra-idp-signature": `sha256=${"b".repeat(64)}`
      }
    );
    const { response, status } = createMockResponse(request);

    await handlers.post("/api/enterprise/security/idp-directory-sync/webhook/:jobId")(
      request,
      response
    );

    expect(status).toHaveBeenCalledWith(202);
    expect(runIdentityProviderDirectoryWebhook).toHaveBeenCalledWith(
      {
        deprovisionMissingUsers: true,
        jobId: "idp_job_unit",
        signature: `sha256=${"b".repeat(64)}`,
        timestamp: "2026-06-17T12:00:00.000Z",
        users: [
          {
            email: "teacher@school.example",
            status: "active"
          }
        ]
      },
      snapshot
    );
  });

  it("rejects malformed IdP signed webhook headers before snapshot access", async () => {
    const cases = [
      {
        expectedError: "Invalid enterprise webhook timestamp header.",
        headers: {
          "x-digentra-idp-timestamp": "not-a-date",
          "x-digentra-idp-signature": `sha256=${"b".repeat(64)}`
        }
      },
      {
        expectedError: "Invalid enterprise signed webhook header.",
        headers: {
          "x-digentra-idp-timestamp": "2026-06-17T12:00:00.000Z",
          "x-digentra-idp-signature": "sha256=signature"
        }
      }
    ];

    for (const testCase of cases) {
      const handlers = registeredHandlers();
      const request = createMockRequest(
        {
          deprovisionMissingUsers: true,
          users: [
            {
              email: "teacher@school.example",
              status: "active"
            }
          ]
        },
        { jobId: "idp_job_unit" },
        testCase.headers
      );
      const { json, response, status } = createMockResponse(request);

      await handlers.post("/api/enterprise/security/idp-directory-sync/webhook/:jobId")(
        request,
        response
      );

      expect(status).toHaveBeenCalledWith(400);
      expect(json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: testCase.expectedError,
          errorInfo: expect.objectContaining({
            code: "bad_request",
            message: testCase.expectedError,
            status: 400
          })
        })
      );
    }

    expect(getEnterpriseSnapshot).not.toHaveBeenCalled();
    expect(runIdentityProviderDirectoryWebhook).not.toHaveBeenCalled();
  });

  it("redacts IdP webhook secret material from sync job mutation snapshots", async () => {
    vi.mocked(upsertIdentityProviderDirectorySyncJob).mockResolvedValue(
      snapshotWithIdpSecretMaterial() as never
    );
    const handlers = registeredHandlers();
    const request = createMockRequest({
      deprovisionMissingUsers: true,
      enabled: true,
      frequency: "daily",
      mode: "apply",
      providerName: "Okta",
      sampleUsers: [
        {
          email: "teacher@school.example",
          status: "active"
        }
      ],
      webhookEnabled: true,
      webhookSecret: "super-secret-value"
    }, {}, { "Idempotency-Key": "idp-sync-job:redaction" });
    const { json, response, status } = createMockResponse(request);

    await handlers.post("/api/enterprise/security/idp-directory-sync/jobs")(
      request,
      response
    );

    expect(status).toHaveBeenCalledWith(201);
    const payload = json.mock.calls[0]?.[0] as {
      snapshot: { idpDirectorySyncJobs: Record<string, unknown>[] };
    };
    expect(payload.snapshot.idpDirectorySyncJobs[0]).toMatchObject({
      id: "idp_job_secret_route",
      webhookSecretConfigured: true
    });
    expect(payload.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty("webhookSecret");
    expect(payload.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty("webhookSecretHash");
    expect(payload.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty("webhookSecretPreview");
    expect(JSON.stringify(payload)).not.toContain("raw-route-webhook-secret");
    expect(JSON.stringify(payload)).not.toContain("sha256:raw-route-webhook-secret");
    expect(JSON.stringify(payload)).not.toContain("raw-...cret");
  });

  it("requires an idempotency key before creating invitations", async () => {
    const handlers = registeredHandlers();
    const request = createMockRequest({
      email: "teacher@school.example",
      roles: ["teacher"]
    });
    const { json, response, status } = createMockResponse(request);

    await handlers.post("/api/enterprise/invitations")(request, response);

    expect(status).toHaveBeenCalledWith(400);
    expect(json.mock.calls[0]?.[0]).toMatchObject({
      success: false,
      error: "Idempotency-Key header is required for this mutation."
    });
    expect(claimEnterpriseIdempotencyKey).not.toHaveBeenCalled();
    expect(createEnterpriseInvitation).not.toHaveBeenCalled();
  });

  it("claims and completes PostgreSQL idempotency for direct IdP directory sync", async () => {
    vi.mocked(shouldUsePostgresEnterpriseState).mockReturnValue(true);
    vi.mocked(runIdentityProviderDirectorySync).mockResolvedValue({
      snapshot,
      syncRun: {
        id: "idp_sync_run_unit",
        status: "completed"
      }
    } as never);
    const handlers = registeredHandlers();
    const requestBody = {
      providerName: "Google Workspace",
      mode: "apply",
      users: [
        {
          email: "teacher@school.example",
          status: "active"
        }
      ]
    };
    const request = createMockRequest(requestBody, {}, {
      "Idempotency-Key": "idp-directory-sync:unit:complete"
    });
    const { response, status } = createMockResponse(request);

    await handlers.post("/api/enterprise/security/idp-directory-sync")(request, response);

    expect(claimEnterpriseIdempotencyKey).toHaveBeenCalledWith(
      expect.objectContaining({
        actorExternalKey: "user_001",
        idempotencyKey: "idp-directory-sync:unit:complete",
        operationKey: "enterprise.idp-directory.sync",
        requestHash: enterpriseIdempotencyRequestHash({
          body: requestBody,
          operationKey: "enterprise.idp-directory.sync",
          requestMethod: "POST",
          requestPath: "/api/enterprise/security/idp-directory-sync"
        }),
        requestMethod: "POST",
        requestPath: "/api/enterprise/security/idp-directory-sync",
        tenantExternalKey: "tenant_northview"
      })
    );
    expect(completeEnterpriseIdempotencyKey).toHaveBeenCalledWith(
      expect.objectContaining({
        recordId: "idem_identity_route",
        responseStatus: 201,
        tenantExternalKey: "tenant_northview"
      })
    );
    expect(failEnterpriseIdempotencyKey).not.toHaveBeenCalled();
    expect(status).toHaveBeenCalledWith(201);
  });

  it("replays completed PostgreSQL IdP event retries without retrying again", async () => {
    vi.mocked(shouldUsePostgresEnterpriseState).mockReturnValue(true);
    vi.mocked(claimEnterpriseIdempotencyKey).mockResolvedValue({
      responseBody: {
        success: true,
        event: {
          id: "idp_event_replayed",
          status: "retrying"
        }
      },
      responseStatus: 202,
      status: "replayed"
    } as never);
    const handlers = registeredHandlers();
    const request = createMockRequest({}, { eventId: "idp_event_unit" }, {
      "Idempotency-Key": "idp-event-retry:unit:replay"
    });
    const { json, response, setHeader, status } = createMockResponse(request);

    await handlers.post("/api/enterprise/security/idp-directory-sync/events/:eventId/retry")(
      request,
      response
    );

    expect(status).toHaveBeenCalledWith(202);
    expect(setHeader).toHaveBeenCalledWith("x-digentra-idempotency-replayed", "true");
    expect(json.mock.calls[0]?.[0]).toMatchObject({
      success: true,
      event: {
        id: "idp_event_replayed",
        status: "retrying"
      }
    });
    expect(retryIdentityProviderDirectoryEvent).not.toHaveBeenCalled();
    expect(completeEnterpriseIdempotencyKey).not.toHaveBeenCalled();
  });

  it("marks PostgreSQL idempotency failed when IdP sync job run persistence fails", async () => {
    vi.mocked(shouldUsePostgresEnterpriseState).mockReturnValue(true);
    const persistenceError = new Error("IdP sync job ledger unavailable.");
    vi.mocked(runIdentityProviderDirectorySyncJob).mockRejectedValue(persistenceError);
    const handlers = registeredHandlers();
    const request = createMockRequest(
      {
        trigger: "manual"
      },
      { jobId: "idp_job_unit" },
      {
        "Idempotency-Key": "idp-sync-job-run:unit:failure"
      }
    );
    const { response, status } = createMockResponse(request);

    await handlers.post("/api/enterprise/security/idp-directory-sync/jobs/:jobId/run")(
      request,
      response
    );

    expect(status).toHaveBeenCalledWith(500);
    expect(failEnterpriseIdempotencyKey).toHaveBeenCalledWith({
      error: persistenceError,
      recordId: "idem_identity_route",
      tenantExternalKey: "tenant_northview"
    });
    expect(completeEnterpriseIdempotencyKey).not.toHaveBeenCalled();
  });
});
