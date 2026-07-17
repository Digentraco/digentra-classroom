import { createSign, generateKeyPairSync } from "crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  claimEnterpriseIdempotencyKey,
  completeEnterpriseIdempotencyKey,
  completeEnterpriseIdempotencyKeyInTransaction,
  enterpriseIdempotencyRequestHash,
  failEnterpriseIdempotencyKey
} from "../enterprise/enterpriseApiIdempotency";
import {
  createEnterpriseInvitation,
  getEnterpriseAuthoritativeSnapshot,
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
import { invitationAcceptanceCodeHash } from "../enterprise/enterpriseInvitationCode";
import {
  decryptEnterpriseInvitationAcceptanceCode,
  encryptEnterpriseInvitationAcceptanceCode
} from "../enterprise/enterpriseInvitationCredentialRecovery";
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
  getEnterpriseAuthoritativeSnapshot: vi.fn(),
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
  completeEnterpriseIdempotencyKeyInTransaction: vi.fn(),
  failEnterpriseIdempotencyKey: vi.fn()
}));
const invitationCreateAuthorizationMocks = vi.hoisted(() => ({
  verifyEnterpriseInvitationCreateAuthorization: vi.fn(async () => undefined),
  verifyEnterpriseInvitationCreateAuthorizationInTransaction: vi.fn(async () => undefined)
}));

const originalSsoJwtEnv = {
  ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY:
    process.env.ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY,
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
    completeEnterpriseIdempotencyKeyInTransaction:
      enterpriseIdempotencyMocks.completeEnterpriseIdempotencyKeyInTransaction,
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
vi.mock(
  "../enterprise/enterpriseInvitationCreateAuthorization",
  () => invitationCreateAuthorizationMocks
);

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

  function invitationRecord(tokenPreview: string | undefined) {
    const invitation = {
      createdAt: "2026-07-14T08:00:00.000Z",
      email: "teacher@school.example",
      expiresAt: "2026-07-21T08:00:00.000Z",
      id: "invitation_route_unit",
      invitedById: "user_001",
      invitedByName: "Security Admin",
      roles: ["teacher" as const],
      status: "pending" as const,
      tenantId: "tenant_northview"
    };

    return tokenPreview === undefined
      ? invitation
      : { ...invitation, tokenPreview };
  }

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
    vi.mocked(claimEnterpriseIdempotencyKey).mockReset();
    vi.mocked(completeEnterpriseIdempotencyKey).mockReset();
    vi.mocked(completeEnterpriseIdempotencyKeyInTransaction).mockReset();
    vi.mocked(failEnterpriseIdempotencyKey).mockReset();
    invitationCreateAuthorizationMocks.verifyEnterpriseInvitationCreateAuthorization.mockClear();
    invitationCreateAuthorizationMocks.verifyEnterpriseInvitationCreateAuthorizationInTransaction.mockClear();
    vi.mocked(getEnterpriseSnapshot).mockResolvedValue(snapshot as never);
    vi.mocked(getEnterpriseAuthoritativeSnapshot).mockResolvedValue(snapshot as never);
    vi.mocked(getEnterpriseActorWithPermission).mockReturnValue(actor as never);
    vi.mocked(shouldUsePostgresEnterpriseState).mockReturnValue(false);
    vi.mocked(claimEnterpriseIdempotencyKey).mockResolvedValue({
      leaseGeneration: "1",
      recordId: "idem_identity_route",
      status: "started"
    } as never);
    vi.mocked(completeEnterpriseIdempotencyKey).mockResolvedValue(undefined as never);
    vi.mocked(completeEnterpriseIdempotencyKeyInTransaction).mockResolvedValue(
      undefined as never
    );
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
        id: "session_sso_route",
        status: "active"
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
        id: "session_cookie_route",
        status: "active"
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
    const { headers, json, response, status } = createMockResponse(request);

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
    expect(json.mock.calls[0]?.[0]).not.toHaveProperty("auth.sessionToken");
  });

  it("returns a session proof only to an explicit non-browser native client", async () => {
    repositoryMocks.createEnterpriseSsoSession.mockResolvedValue({
      session: {
        expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        id: "session_native_route",
        status: "active"
      },
      sessionToken: "dst1.native-session-token",
      snapshot
    });
    const handlers = registeredHandlers();
    const request = createMockRequest(
      {
        claims: { group: "teachers" },
        deviceName: "Managed native device",
        email: "teacher@school.example"
      },
      {},
      { "x-digentra-client-platform": "native" }
    );
    const { headers, json, response } = createMockResponse(request);

    await handlers.post("/api/enterprise/auth/sso-session")(request, response);

    expect(json.mock.calls[0]?.[0]).toHaveProperty(
      "auth.sessionToken",
      "dst1.native-session-token"
    );
    expect(headers.has("Set-Cookie")).toBe(false);
  });

  it("fails closed when the repository cannot deliver a valid issued credential", async () => {
    const handlers = registeredHandlers();

    for (const auth of [
      {
        session: {
          expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
          id: "session_missing_token",
          status: "active"
        },
        snapshot
      },
      {
        session: {
          expiresAt: new Date(Date.now() - 1).toISOString(),
          id: "session_expired_delivery",
          status: "active"
        },
        sessionToken: "dst1.expired-session-token",
        snapshot
      }
    ]) {
      repositoryMocks.createEnterpriseSsoSession.mockResolvedValueOnce(auth as never);
      const request = createMockRequest({
        claims: { group: "teachers" },
        deviceName: "Managed teacher browser",
        email: "teacher@school.example"
      });
      const { headers, json, response, status } = createMockResponse(request);

      await handlers.post("/api/enterprise/auth/sso-session")(request, response);

      expect(status).toHaveBeenCalledWith(500);
      expect(json.mock.calls[0]?.[0]).toMatchObject({
        errorInfo: { code: "internal_error" },
        success: false
      });
      expect(headers.has("Set-Cookie")).toBe(false);
    }
  });

  it("keeps native bearer custody cookie-free across invitation and demo session issuance", async () => {
    const auth = {
      session: {
        expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        id: "session_native_route",
        status: "active"
      },
      sessionToken: "dst1.native-route-session-token",
      snapshot
    };
    repositoryMocks.acceptEnterpriseInvitation.mockResolvedValue(auth);
    repositoryMocks.createEnterpriseDemoSession.mockResolvedValue(auth);
    const handlers = registeredHandlers();
    const scenarios = [
      {
        body: {
          acceptanceCode: "00112233445566778899AABBCCDDEEFF",
          deviceName: "Managed native device",
          invitationId: "invitation_native_001"
        },
        path: "/api/enterprise/auth/accept-invitation"
      },
      {
        body: {
          deviceName: "Managed native device",
          userId: "teacher_native_001"
        },
        path: "/api/enterprise/auth/demo-session"
      }
    ] as const;

    for (const scenario of scenarios) {
      const request = createMockRequest(
        scenario.body,
        {},
        { "x-digentra-client-platform": "native" }
      );
      const { headers, json, response } = createMockResponse(request);

      await handlers.post(scenario.path)(request, response);

      expect(json.mock.calls[0]?.[0]).toHaveProperty(
        "auth.sessionToken",
        auth.sessionToken
      );
      expect(headers.has("Set-Cookie")).toBe(false);
    }
  });

  it("uses the internal snapshot authority for invitation acceptance without exposing its digest", async () => {
    const acceptanceCode = "00112233445566778899AABBCCDDEEFF";
    const authoritativeSnapshot = {
      ...snapshot,
      invitations: [
        {
          ...invitationRecord(invitationAcceptanceCodeHash(acceptanceCode)),
          id: "invitation_authority_route_001"
        }
      ]
    };
    const clientSnapshot = {
      ...authoritativeSnapshot,
      invitations: [
        {
          ...invitationRecord(undefined),
          id: "invitation_authority_route_001"
        }
      ]
    };
    const auth = {
      session: {
        expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        id: "session_invitation_authority_route_001",
        status: "active"
      },
      sessionToken: "dst1.invitation-authority-route-token",
      snapshot: clientSnapshot
    };
    vi.mocked(getEnterpriseSnapshot).mockResolvedValueOnce(clientSnapshot as never);
    vi.mocked(getEnterpriseAuthoritativeSnapshot).mockResolvedValueOnce(
      authoritativeSnapshot as never
    );
    repositoryMocks.acceptEnterpriseInvitation.mockResolvedValueOnce(auth as never);
    const request = createMockRequest({
      acceptanceCode,
      deviceName: "Managed native device",
      invitationId: "invitation_authority_route_001"
    }, {}, {
      "x-digentra-client-platform": "native"
    });
    const { json, response } = createMockResponse(request);

    await registeredHandlers().post("/api/enterprise/auth/accept-invitation")(
      request,
      response
    );

    expect(getEnterpriseAuthoritativeSnapshot).toHaveBeenCalledOnce();
    expect(getEnterpriseSnapshot).not.toHaveBeenCalled();
    expect(authMocks.getEnterpriseRequestContext).toHaveBeenCalledWith(
      authoritativeSnapshot,
      request
    );
    expect(repositoryMocks.acceptEnterpriseInvitation).toHaveBeenCalledWith(
      expect.objectContaining({ invitationId: "invitation_authority_route_001" }),
      expect.anything(),
      authoritativeSnapshot
    );
    expect(JSON.stringify(json.mock.calls[0]?.[0])).not.toContain(
      invitationAcceptanceCodeHash(acceptanceCode)
    );
  });

  it("atomically completes PostgreSQL invitation acceptance with an encrypted session recovery", async () => {
    process.env.ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY = "r".repeat(48);
    vi.mocked(shouldUsePostgresEnterpriseState).mockReturnValue(true);
    vi.mocked(claimEnterpriseIdempotencyKey).mockResolvedValueOnce({
      leaseGeneration: "1",
      recordId: "00000000-0000-4000-8000-000000000029",
      status: "started"
    });
    const sessionToken = `dst1.${"a".repeat(32)}.${"b".repeat(43)}`;
    const auth = {
      session: {
        createdAt: "2026-07-14T10:00:00.000Z",
        deviceName: "Managed native device",
        expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        id: "session_invitation_accept_route_001",
        lastSeenAt: "2026-07-14T10:00:00.000Z",
        roles: ["teacher"],
        status: "active",
        tenantId: "tenant_northview",
        userId: "teacher_invitation_accept_route_001",
        userName: "Invited teacher"
      },
      sessionToken,
      snapshot
    };
    repositoryMocks.acceptEnterpriseInvitation.mockImplementationOnce(
      async (_input, _context, _snapshot, options) => {
        if (!options?.afterPersist) {
          throw new Error("expected invitation acceptance idempotency persistence hook");
        }

        await options.afterPersist({
          client: {} as never,
          session: auth.session as never,
          sessionToken,
          snapshot: snapshot as never,
          tenantId: "11111111-1111-1111-1111-111111111111"
        });
        return auth as never;
      }
    );
    const handlers = registeredHandlers();
    const request = createMockRequest({
      acceptanceCode: "00112233445566778899AABBCCDDEEFF",
      deviceName: "Managed native device",
      invitationId: "invitation_native_001"
    }, {}, {
      "Idempotency-Key": "invitation-accept:route:001",
      "x-digentra-client-platform": "native"
    });
    const { json, response } = createMockResponse(request);

    await handlers.post("/api/enterprise/auth/accept-invitation")(request, response);

    expect(claimEnterpriseIdempotencyKey).toHaveBeenCalledWith(expect.objectContaining({
      actorExternalKey: undefined,
      idempotencyKey: "invitation-accept:route:001",
      operationKey: "enterprise.invitations.accept",
      requestPath: "/api/enterprise/auth/accept-invitation"
    }));
    expect(completeEnterpriseIdempotencyKeyInTransaction).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        recovery: expect.objectContaining({
          expiresInSeconds: 300,
          purpose: "invitation_session_token"
        }),
        responseBody: {
          result: {
            invitationId: "invitation_native_001",
            sessionId: auth.session.id
          },
          success: true
        },
        responseStatus: 200
      })
    );
    expect(JSON.stringify(
      vi.mocked(completeEnterpriseIdempotencyKeyInTransaction).mock.calls[0]?.[1]
    )).not.toContain(sessionToken);
    expect(json.mock.calls[0]?.[0]).toHaveProperty("auth.sessionToken", sessionToken);
  });

  it("rejects legacy low-entropy invitation codes before repository access", async () => {
    const handlers = registeredHandlers();
    const request = createMockRequest({
      acceptanceCode: "0000AAAA",
      deviceName: "Managed native device",
      invitationId: "invitation_native_001"
    });
    const { json, response, status } = createMockResponse(request);

    await handlers.post("/api/enterprise/auth/accept-invitation")(request, response);

    expect(status).toHaveBeenCalledWith(400);
    expect(json.mock.calls[0]?.[0]).toMatchObject({ success: false });
    expect(repositoryMocks.acceptEnterpriseInvitation).not.toHaveBeenCalled();
  });

  it("redacts raw SSO claims and snapshot secrets from auth session responses", async () => {
    repositoryMocks.createEnterpriseSsoSession.mockResolvedValue({
      session: {
        expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        id: "session_sso_route",
        status: "active"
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

  it("returns only the new invitation and its one-time acceptance code", async () => {
    vi.mocked(createEnterpriseInvitation).mockImplementationOnce(
      async (_input, _actor, _snapshot, options) => {
        const acceptanceCode = options?.codeFactory?.();

        if (!acceptanceCode) {
          throw new Error("expected invitation acceptance code factory");
        }

        return {
          ...snapshot,
          invitations: [invitationRecord(acceptanceCode)]
        } as never;
      }
    );
    const handlers = registeredHandlers();
    const request = createMockRequest({
      email: "teacher@school.example",
      expiresInDays: 7,
      roles: ["teacher"]
    }, {}, { "Idempotency-Key": "invitation-create:unit:local" });
    const { json, response, status } = createMockResponse(request);

    await handlers.post("/api/enterprise/invitations")(request, response);

    expect(status).toHaveBeenCalledWith(201);
    const payload = json.mock.calls[0]?.[0] as Record<string, unknown> & {
      result: { acceptanceCode: string; invitation: Record<string, unknown> };
    };
    expect(Object.keys(payload).sort()).toEqual(["result", "success"]);
    expect(Object.keys(payload.result).sort()).toEqual(["acceptanceCode", "invitation"]);
    expect(payload.result.acceptanceCode).toMatch(/^[A-F0-9]{32}$/u);
    expect(payload.result.invitation).not.toHaveProperty("tokenPreview");
    expect(payload).not.toHaveProperty("snapshot");
  });

  it("atomically completes invitation creation with encrypted recovery and a secret-free replay body", async () => {
    process.env.ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY = "r".repeat(48);
    vi.mocked(shouldUsePostgresEnterpriseState).mockReturnValue(true);
    vi.mocked(claimEnterpriseIdempotencyKey).mockResolvedValueOnce({
      leaseGeneration: "1",
      recordId: "00000000-0000-4000-8000-000000000019",
      status: "started"
    });
    vi.mocked(createEnterpriseInvitation).mockImplementationOnce(
      async (_input, _actor, _snapshot, options) => {
        const acceptanceCode = options?.codeFactory?.();

        if (!acceptanceCode || !options?.afterPersist) {
          throw new Error("expected atomic invitation persistence hooks");
        }

        const createdSnapshot = {
          ...snapshot,
          invitations: [invitationRecord(acceptanceCode)]
        };
        await options.beforePersist?.({
          client: {} as never,
          tenantId: "11111111-1111-1111-1111-111111111111"
        });
        await options.afterPersist({
          client: {} as never,
          snapshot: createdSnapshot as never,
          tenantId: "11111111-1111-1111-1111-111111111111"
        });
        return createdSnapshot as never;
      }
    );
    const requestBody = {
      email: "teacher@school.example",
      expiresInDays: 7,
      roles: ["teacher"]
    };
    const request = createMockRequest(requestBody, {}, {
      "Idempotency-Key": "invitation-create:unit:atomic"
    });
    const { json, response } = createMockResponse(request);

    await registeredHandlers().post("/api/enterprise/invitations")(request, response);

    const publicBody = json.mock.calls[0]?.[0] as {
      result: { acceptanceCode: string };
    };
    const completion = vi.mocked(completeEnterpriseIdempotencyKeyInTransaction)
      .mock.calls[0]?.[1];
    expect(completion?.responseBody).not.toHaveProperty("result.acceptanceCode");
    expect(JSON.stringify(completion?.responseBody)).not.toContain(
      publicBody.result.acceptanceCode
    );
    expect(completion?.recovery?.ciphertext).not.toContain(
      publicBody.result.acceptanceCode
    );
    expect(decryptEnterpriseInvitationAcceptanceCode({
      context: {
        actorExternalKey: "user_001",
        idempotencyKey: "invitation-create:unit:atomic",
        operationKey: "enterprise.invitations.create",
        recordId: "00000000-0000-4000-8000-000000000019",
        requestHash: enterpriseIdempotencyRequestHash({
          body: requestBody,
          operationKey: "enterprise.invitations.create",
          requestMethod: "POST",
          requestPath: "/api/enterprise/invitations"
        }),
        requestMethod: "POST",
        requestPath: "/api/enterprise/invitations",
        tenantExternalKey: "tenant_northview"
      },
      encryptedAcceptanceCode: completion!.recovery!.ciphertext,
      encryptionKey: process.env.ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY!
    })).toBe(publicBody.result.acceptanceCode);
    expect(completeEnterpriseIdempotencyKey).not.toHaveBeenCalled();
    expect(
      invitationCreateAuthorizationMocks
        .verifyEnterpriseInvitationCreateAuthorizationInTransaction
    ).toHaveBeenCalledTimes(1);
  });

  it("replays the same invitation credential only after snapshot authority matches", async () => {
    const encryptionKey = "s".repeat(48);
    const acceptanceCode = "00112233445566778899AABBCCDDEEFF";
    const requestBody = {
      email: "teacher@school.example",
      expiresInDays: 7,
      roles: ["teacher"]
    };
    const idempotencyKey = "invitation-create:unit:replay";
    const recordId = "00000000-0000-4000-8000-000000000029";
    const requestHash = enterpriseIdempotencyRequestHash({
      body: requestBody,
      operationKey: "enterprise.invitations.create",
      requestMethod: "POST",
      requestPath: "/api/enterprise/invitations"
    });
    const invitation = invitationRecord(invitationAcceptanceCodeHash(acceptanceCode));
    const safeBody = {
      result: {
        invitation: invitationRecord(undefined)
      },
      success: true as const
    };
    process.env.ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY = encryptionKey;
    vi.mocked(shouldUsePostgresEnterpriseState).mockReturnValue(true);
    vi.mocked(getEnterpriseAuthoritativeSnapshot)
      .mockResolvedValueOnce(snapshot as never)
      .mockResolvedValueOnce({
        ...snapshot,
        invitations: [invitation]
      } as never);
    vi.mocked(claimEnterpriseIdempotencyKey).mockResolvedValueOnce({
      recordId,
      recovery: {
        ciphertext: encryptEnterpriseInvitationAcceptanceCode({
          acceptanceCode,
          context: {
            actorExternalKey: "user_001",
            idempotencyKey,
            operationKey: "enterprise.invitations.create",
            recordId,
            requestHash,
            requestMethod: "POST",
            requestPath: "/api/enterprise/invitations",
            tenantExternalKey: "tenant_northview"
          },
          encryptionKey
        }),
        expiresAt: "2099-07-14T08:05:00.000Z",
        purpose: "invitation_acceptance_code"
      },
      responseBody: safeBody,
      responseStatus: 201,
      status: "replayed"
    });
    const request = createMockRequest(requestBody, {}, { "Idempotency-Key": idempotencyKey });
    const { json, response, setHeader, status } = createMockResponse(request);

    await registeredHandlers().post("/api/enterprise/invitations")(request, response);

    expect(status).toHaveBeenCalledWith(201);
    expect(setHeader).toHaveBeenCalledWith("x-digentra-idempotency-replayed", "true");
    expect(json).toHaveBeenCalledWith({
      result: {
        acceptanceCode,
        invitation: invitationRecord(undefined)
      },
      success: true
    });
    expect(createEnterpriseInvitation).not.toHaveBeenCalled();
    expect(completeEnterpriseIdempotencyKeyInTransaction).not.toHaveBeenCalled();
    expect(getEnterpriseAuthoritativeSnapshot).toHaveBeenCalledTimes(2);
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
      leaseGeneration: "1",
      recordId: "idem_identity_route",
      tenantExternalKey: "tenant_northview"
    });
    expect(completeEnterpriseIdempotencyKey).not.toHaveBeenCalled();
  });
});
