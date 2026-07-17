import type { Request } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  EnterpriseSession,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import {
  AuthorizationError,
  getEnterpriseRequestContext,
  getEnterpriseActorWithAnyPermission
} from "./authorization";
import { attachEnterpriseSessionAuthority } from "./enterpriseSessionAuthority";
import {
  enterpriseSessionTokenHash,
  signEnterpriseSessionToken
} from "./enterpriseSessionTokens";
import { enterpriseSessionTokenCookieName } from "./enterpriseSessionCookies";

const originalNodeEnv = process.env.NODE_ENV;
const originalRequireEnterpriseSession = process.env.REQUIRE_ENTERPRISE_SESSION;
const originalRequireSignedEnterpriseSession = process.env.REQUIRE_SIGNED_ENTERPRISE_SESSION;
const originalRequirePostgresEnterpriseSessionAuth =
  process.env.REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH;
const originalEnterpriseStateBackend = process.env.ENTERPRISE_STATE_BACKEND;
const originalSessionTokenSecret = process.env.ENTERPRISE_SESSION_TOKEN_SECRET;
const originalSessionTokenAudience = process.env.ENTERPRISE_SESSION_TOKEN_AUDIENCE;
const originalAllowRoleOverride = process.env.ALLOW_ROLE_OVERRIDE;

function restoreEnvValue(key: string, value: string | undefined): void {
  if (value === undefined) {
    delete process.env[key];
    return;
  }

  process.env[key] = value;
}

function createRequest(
  headers: Record<string, string> = {},
  options: { ip?: string; remoteAddress?: string } = {}
) {
  const normalizedHeaders = Object.fromEntries(
    Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value])
  );

  return {
    header(name: string) {
      return normalizedHeaders[name.toLowerCase()];
    },
    ip: options.ip ?? "127.0.0.1",
    socket: {
      remoteAddress: options.remoteAddress
    }
  } as unknown as Request;
}

function createSession(overrides: Partial<EnterpriseSession> = {}): EnterpriseSession {
  const now = new Date().toISOString();

  return {
    id: "session_teacher_unit",
    tenantId: "tenant_unit",
    userId: "teacher_unit",
    userName: "Teacher Unit",
    userEmail: "teacher@school.example",
    roles: ["teacher"],
    deviceName: "Managed Browser",
    deviceTrustLevel: "managed",
    ipAddress: "127.0.0.1",
    status: "active",
    createdAt: now,
    lastSeenAt: now,
    reauthRequiredAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    ...overrides
  };
}

function createSnapshot(options: { sessions?: EnterpriseSession[] } = {}): EnterpriseSnapshot {
  return {
    rolePermissions: [
      {
        role: "teacher",
        label: "Teacher",
        description: "Teacher permissions",
        permissions: ["enterprise.read", "assignment.review"]
      },
      {
        role: "student",
        label: "Student",
        description: "Student permissions",
        permissions: ["student.access"]
      }
    ],
    securityPolicy: {
      allowedEmailDomains: ["school.example"],
      allowStudentSelfAccess: true
    },
    sessions: options.sessions ?? [],
    sso: {
      enforcedForStaff: false,
      enforcedForStudents: false,
      status: "not_connected"
    },
    students: [
      {
        id: "student_unit",
        name: "Student Unit",
        roles: ["student"],
        status: "active",
        tenantId: "tenant_unit"
      }
    ],
    teachers: [
      {
        email: "teacher@school.example",
        id: "teacher_unit",
        name: "Teacher Unit",
        roles: ["teacher"],
        status: "active",
        tenantId: "tenant_unit"
      }
    ],
    tenant: {
      id: "tenant_unit",
      status: "active"
    },
    user: {
      email: "owner@school.example",
      id: "owner_unit",
      name: "Owner Unit",
      roles: ["teacher"],
      tenantId: "tenant_unit"
    }
  } as unknown as EnterpriseSnapshot;
}

describe("enterprise authorization", () => {
  beforeEach(() => {
    process.env.ENTERPRISE_STATE_BACKEND = "file";
  });

  afterEach(() => {
    restoreEnvValue("NODE_ENV", originalNodeEnv);
    restoreEnvValue("REQUIRE_ENTERPRISE_SESSION", originalRequireEnterpriseSession);
    restoreEnvValue(
      "REQUIRE_SIGNED_ENTERPRISE_SESSION",
      originalRequireSignedEnterpriseSession
    );
    restoreEnvValue(
      "REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH",
      originalRequirePostgresEnterpriseSessionAuth
    );
    restoreEnvValue("ENTERPRISE_STATE_BACKEND", originalEnterpriseStateBackend);
    restoreEnvValue("ENTERPRISE_SESSION_TOKEN_SECRET", originalSessionTokenSecret);
    restoreEnvValue("ENTERPRISE_SESSION_TOKEN_AUDIENCE", originalSessionTokenAudience);
    restoreEnvValue("ALLOW_ROLE_OVERRIDE", originalAllowRoleOverride);
    vi.resetModules();
  });

  it("allows a route when any configured permission matches the actor role matrix", () => {
    const actor = getEnterpriseActorWithAnyPermission(
      createSnapshot(),
      createRequest({
        "x-digentra-tenant-id": "tenant_unit",
        "x-digentra-user-id": "teacher_unit"
      }),
      ["student.access", "assignment.review"]
    );

    expect(actor).toMatchObject({
      id: "teacher_unit",
      roles: ["teacher"],
      tenantId: "tenant_unit"
    });
  });

  it("derives request context IP from the network peer instead of forwarded-for headers", () => {
    const context = getEnterpriseRequestContext(
      createSnapshot(),
      createRequest(
        {
          "x-digentra-tenant-id": "tenant_unit",
          "x-forwarded-for": "198.51.100.99, 10.0.0.12"
        },
        {
          ip: "198.51.100.20",
          remoteAddress: "::ffff:203.0.113.10"
        }
      )
    );

    expect(context.ipAddress).toBe("203.0.113.10");
    expect(context.ipAddress).not.toBe("198.51.100.99");
  });

  it("falls back to Express request IP when the socket peer is unavailable", () => {
    const context = getEnterpriseRequestContext(
      createSnapshot(),
      createRequest(
        {
          "x-digentra-tenant-id": "tenant_unit"
        },
        {
          ip: "198.51.100.20"
        }
      )
    );

    expect(context.ipAddress).toBe("198.51.100.20");
  });

  it("rejects malformed tenant headers before request context or actor resolution", () => {
    for (const malformedTenantId of [
      "tenant_unit\nx-digentra-user-id:teacher_unit",
      "../tenant_unit",
      "tenant_unit/../tenant_other",
      "t".repeat(161)
    ]) {
      const request = createRequest({
        "x-digentra-tenant-id": malformedTenantId,
        "x-digentra-user-id": "teacher_unit"
      });

      expect(() => getEnterpriseRequestContext(createSnapshot(), request)).toThrow(
        "Invalid enterprise tenant header."
      );
      expect(() =>
        getEnterpriseActorWithAnyPermission(
          createSnapshot(),
          request,
          ["assignment.review"]
        )
      ).toThrow("Invalid enterprise tenant header.");
    }
  });

  it("preserves valid bounded request ids for context and actor audit evidence", () => {
    const request = createRequest({
      "x-digentra-request-id": "req_valid-123.abc",
      "x-digentra-tenant-id": "tenant_unit",
      "x-digentra-user-id": "teacher_unit"
    });
    const context = getEnterpriseRequestContext(createSnapshot(), request);
    const actor = getEnterpriseActorWithAnyPermission(
      createSnapshot(),
      request,
      ["assignment.review"]
    );

    expect(context.requestId).toBe("req_valid-123.abc");
    expect(actor.requestId).toBe("req_valid-123.abc");
  });

  it("does not carry unsafe request ids into context or actor audit evidence", () => {
    const request = createRequest({
      "x-digentra-request-id": "req_bad\nx-digentra-session-token:raw-request-id-token",
      "x-digentra-tenant-id": "tenant_unit",
      "x-digentra-user-id": "teacher_unit"
    });
    const context = getEnterpriseRequestContext(createSnapshot(), request);
    const actor = getEnterpriseActorWithAnyPermission(
      createSnapshot(),
      request,
      ["assignment.review"]
    );

    expect(context.requestId).toMatch(/^req_/);
    expect(actor.requestId).toMatch(/^req_/);
    expect(context.requestId).toBe(actor.requestId);
    expect(context.requestId).not.toContain("raw-request-id-token");
    expect(actor.requestId).not.toContain("raw-request-id-token");
    expect(context.requestId).not.toContain("\n");
    expect(actor.requestId).not.toContain("\n");
  });

  it("generates stable unique fallback request ids per request for audit correlation", () => {
    const clock = vi.spyOn(Date, "now").mockReturnValue(1_800_000_000_000);
    const firstRequest = createRequest({
      "x-digentra-tenant-id": "tenant_unit",
      "x-digentra-user-id": "teacher_unit"
    });
    const secondRequest = createRequest({
      "x-digentra-request-id": "req_bad\nx-digentra-session-token:raw-request-id-token",
      "x-digentra-tenant-id": "tenant_unit",
      "x-digentra-user-id": "teacher_unit"
    });

    try {
      const firstContext = getEnterpriseRequestContext(createSnapshot(), firstRequest);
      const firstActor = getEnterpriseActorWithAnyPermission(
        createSnapshot(),
        firstRequest,
        ["assignment.review"]
      );
      const secondContext = getEnterpriseRequestContext(createSnapshot(), secondRequest);
      const secondActor = getEnterpriseActorWithAnyPermission(
        createSnapshot(),
        secondRequest,
        ["assignment.review"]
      );

      expect(firstContext.requestId).toBe(firstActor.requestId);
      expect(secondContext.requestId).toBe(secondActor.requestId);
      expect(firstContext.requestId).toMatch(
        /^req_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
      );
      expect(secondContext.requestId).toMatch(
        /^req_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
      );
      expect(firstContext.requestId).not.toBe(secondContext.requestId);
    } finally {
      clock.mockRestore();
    }
  });

  it("preserves bounded printable user agents for context and actor audit evidence", () => {
    const request = createRequest({
      "user-agent": "DigentraClassroom/1.0 ManagedBrowser/2026",
      "x-digentra-tenant-id": "tenant_unit",
      "x-digentra-user-id": "teacher_unit"
    });
    const context = getEnterpriseRequestContext(createSnapshot(), request);
    const actor = getEnterpriseActorWithAnyPermission(
      createSnapshot(),
      request,
      ["assignment.review"]
    );

    expect(context.userAgent).toBe("DigentraClassroom/1.0 ManagedBrowser/2026");
    expect(actor.userAgent).toBe("DigentraClassroom/1.0 ManagedBrowser/2026");
  });

  it("does not carry unsafe user agents into context or actor audit evidence", () => {
    for (const unsafeUserAgent of [
      "DigentraClassroom/1.0\nAuthorization: Bearer raw-user-agent-token",
      `DigentraClassroom/1.0 FAL_KEY=${"a".repeat(24)}`,
      "A".repeat(257)
    ]) {
      const request = createRequest({
        "user-agent": unsafeUserAgent,
        "x-digentra-tenant-id": "tenant_unit",
        "x-digentra-user-id": "teacher_unit"
      });
      const context = getEnterpriseRequestContext(createSnapshot(), request);
      const actor = getEnterpriseActorWithAnyPermission(
        createSnapshot(),
        request,
        ["assignment.review"]
      );

      expect(context.userAgent).toBeUndefined();
      expect(actor.userAgent).toBeUndefined();
      expect(JSON.stringify(context)).not.toContain("raw-user-agent-token");
      expect(JSON.stringify(actor)).not.toContain("raw-user-agent-token");
      expect(JSON.stringify(context)).not.toContain("FAL_KEY");
      expect(JSON.stringify(actor)).not.toContain("FAL_KEY");
    }
  });

  it("enriches authorized actors with the network peer IP when forwarded-for is spoofed", () => {
    const actor = getEnterpriseActorWithAnyPermission(
      createSnapshot(),
      createRequest(
        {
          "x-digentra-tenant-id": "tenant_unit",
          "x-digentra-user-id": "teacher_unit",
          "x-forwarded-for": "198.51.100.99"
        },
        {
          remoteAddress: "::ffff:203.0.113.10"
        }
      ),
      ["assignment.review"]
    );

    expect(actor.ipAddress).toBe("203.0.113.10");
    expect(actor.ipAddress).not.toBe("198.51.100.99");
  });

  it("keeps student access scoped to student-facing permissions", () => {
    const actor = getEnterpriseActorWithAnyPermission(
      createSnapshot(),
      createRequest({
        "x-digentra-tenant-id": "tenant_unit",
        "x-digentra-user-id": "student_unit"
      }),
      ["student.access", "assignment.review"]
    );

    expect(actor).toMatchObject({
      id: "student_unit",
      roles: ["student"],
      tenantId: "tenant_unit"
    });
  });

  it("rejects actors who have none of the route permissions", () => {
    expect(() =>
      getEnterpriseActorWithAnyPermission(
        createSnapshot(),
        createRequest({
          "x-digentra-tenant-id": "tenant_unit",
          "x-digentra-user-id": "student_unit"
        }),
        ["assignment.review"]
      )
    ).toThrow(AuthorizationError);
  });

  it("rejects role override headers by default and even when enabled in production", () => {
    expect(() =>
      getEnterpriseActorWithAnyPermission(
        createSnapshot(),
        createRequest({
          "x-digentra-role": "teacher",
          "x-digentra-tenant-id": "tenant_unit",
          "x-digentra-user-id": "teacher_unit"
        }),
        ["assignment.review"]
      )
    ).toThrow("Role override headers are disabled for this environment.");

    process.env.ALLOW_ROLE_OVERRIDE = "true";
    process.env.NODE_ENV = "production";

    expect(() =>
      getEnterpriseActorWithAnyPermission(
        createSnapshot(),
        createRequest({
          "x-digentra-role": "teacher",
          "x-digentra-tenant-id": "tenant_unit",
          "x-digentra-user-id": "teacher_unit"
        }),
        ["assignment.review"]
      )
    ).toThrow("Role override headers are disabled for this environment.");
  });

  it("rejects unrecognized and privilege-escalating role override headers", () => {
    process.env.ALLOW_ROLE_OVERRIDE = "true";

    expect(() =>
      getEnterpriseActorWithAnyPermission(
        createSnapshot(),
        createRequest({
          "x-digentra-role": "district_admin",
          "x-digentra-tenant-id": "tenant_unit",
          "x-digentra-user-id": "teacher_unit"
        }),
        ["assignment.review"]
      )
    ).toThrow("Role override header is not a recognized enterprise role.");

    expect(() =>
      getEnterpriseActorWithAnyPermission(
        createSnapshot(),
        createRequest({
          "x-digentra-role": "owner",
          "x-digentra-tenant-id": "tenant_unit",
          "x-digentra-user-id": "teacher_unit"
        }),
        ["assignment.review"]
      )
    ).toThrow("Role override cannot grant a role the actor does not already hold.");
  });

  it("rejects malformed role override headers before feature flag or role matching", () => {
    for (const malformedRole of [
      "teacher\u0000",
      "teacher\nx-digentra-user-id:owner_unit",
      "../owner",
      "teacher/../owner",
      "r".repeat(161)
    ]) {
      expect(() =>
        getEnterpriseActorWithAnyPermission(
          createSnapshot(),
          createRequest({
            "x-digentra-role": malformedRole,
            "x-digentra-tenant-id": "tenant_unit",
            "x-digentra-user-id": "teacher_unit"
          }),
          ["assignment.review"]
        )
      ).toThrow("Invalid enterprise role header.");
    }
  });

  it("does not normalize malformed actor headers into privileged identities", () => {
    for (const malformedUserId of [
      "teacher_unit\u0000",
      "teacher_unit\nx-digentra-role:owner",
      "../teacher_unit",
      "teacher_unit/../student_unit",
      "u".repeat(161)
    ]) {
      expect(() =>
        getEnterpriseActorWithAnyPermission(
          createSnapshot(),
          createRequest({
            "x-digentra-tenant-id": "tenant_unit",
            "x-digentra-user-id": malformedUserId
          }),
          ["assignment.review"]
        )
      ).toThrow("Invalid enterprise actor header.");
    }
  });

  it("requires signed proof before accepting a browser supplied session id", () => {
    process.env.REQUIRE_SIGNED_ENTERPRISE_SESSION = "true";
    const session = createSession();

    expect(() =>
      getEnterpriseActorWithAnyPermission(
        createSnapshot({
          sessions: [session]
        }),
        createRequest({
          "x-digentra-session-id": session.id,
          "x-digentra-tenant-id": "tenant_unit",
          "x-digentra-user-id": "teacher_unit"
        }),
        ["assignment.review"]
      )
    ).toThrow("Signed enterprise session proof is required.");
  });

  it("accepts a signed session proof for the session subject", () => {
    process.env.REQUIRE_SIGNED_ENTERPRISE_SESSION = "true";
    const session = createSession();
    const token = signEnterpriseSessionToken(session);

    const actor = getEnterpriseActorWithAnyPermission(
      createSnapshot({
        sessions: [session]
      }),
      createRequest({
        "x-digentra-session-id": session.id,
        "x-digentra-session-token": token,
        "x-digentra-tenant-id": "tenant_unit",
        "x-digentra-user-id": "teacher_unit"
      }),
      ["assignment.review"]
    );

    expect(actor).toMatchObject({
      id: "teacher_unit",
      roles: ["teacher"],
      sessionId: session.id,
      tenantId: "tenant_unit"
    });
  });

  it("accepts Authorization bearer session proofs when header and cookie tokens are absent", () => {
    process.env.REQUIRE_SIGNED_ENTERPRISE_SESSION = "true";
    const session = createSession();
    const token = signEnterpriseSessionToken(session);

    const actor = getEnterpriseActorWithAnyPermission(
      createSnapshot({
        sessions: [session]
      }),
      createRequest({
        authorization: `Bearer ${token}`,
        "x-digentra-session-id": session.id,
        "x-digentra-tenant-id": "tenant_unit",
        "x-digentra-user-id": "teacher_unit"
      }),
      ["assignment.review"]
    );

    expect(actor).toMatchObject({
      id: "teacher_unit",
      sessionId: session.id,
      sessionTokenHash: enterpriseSessionTokenHash(token),
      tenantId: "tenant_unit"
    });
    expect(JSON.stringify(actor)).not.toContain(token);
  });

  it("accepts HttpOnly cookie session proofs when header tokens are absent", () => {
    process.env.REQUIRE_SIGNED_ENTERPRISE_SESSION = "true";
    const session = createSession();
    const token = signEnterpriseSessionToken(session);

    const actor = getEnterpriseActorWithAnyPermission(
      createSnapshot({
        sessions: [session]
      }),
      createRequest({
        cookie: `${enterpriseSessionTokenCookieName}=${encodeURIComponent(token)}`,
        "x-digentra-session-id": session.id,
        "x-digentra-tenant-id": "tenant_unit",
        "x-digentra-user-id": "teacher_unit"
      }),
      ["assignment.review"]
    );

    expect(actor).toMatchObject({
      id: "teacher_unit",
      sessionId: session.id,
      tenantId: "tenant_unit"
    });
  });

  it("does not let explicit native clients authenticate through cookie fallback", () => {
    process.env.REQUIRE_SIGNED_ENTERPRISE_SESSION = "true";
    const session = createSession();
    const token = signEnterpriseSessionToken(session);

    expect(() =>
      getEnterpriseActorWithAnyPermission(
        createSnapshot({ sessions: [session] }),
        createRequest({
          cookie: `${enterpriseSessionTokenCookieName}=${encodeURIComponent(token)}`,
          "x-digentra-client-platform": "native",
          "x-digentra-session-id": session.id,
          "x-digentra-tenant-id": "tenant_unit",
          "x-digentra-user-id": "teacher_unit"
        }),
        ["assignment.review"]
      )
    ).toThrow("Signed enterprise session proof is required.");
  });

  it("rejects malformed session id headers before session lookup or proof verification", () => {
    process.env.REQUIRE_SIGNED_ENTERPRISE_SESSION = "true";
    const session = createSession();
    const token = signEnterpriseSessionToken(session);
    const snapshot = createSnapshot({
      sessions: [session]
    });

    for (const malformedSessionId of [
      "session_teacher_unit\nx-digentra-user-id:student_unit",
      "../session_teacher_unit",
      "session_teacher_unit/../session_other",
      "s".repeat(161)
    ]) {
      expect(() =>
        getEnterpriseActorWithAnyPermission(
          snapshot,
          createRequest({
            authorization: `Bearer ${token}`,
            cookie: `${enterpriseSessionTokenCookieName}=${encodeURIComponent(token)}`,
            "x-digentra-session-id": malformedSessionId,
            "x-digentra-session-token": token,
            "x-digentra-tenant-id": "tenant_unit",
            "x-digentra-user-id": "teacher_unit"
          }),
          ["assignment.review"]
        )
      ).toThrow("Invalid enterprise session header.");
    }
  });

  it("rejects malformed session proofs before cookie or bearer fallback", () => {
    process.env.REQUIRE_SIGNED_ENTERPRISE_SESSION = "true";
    const session = createSession();
    const token = signEnterpriseSessionToken(session);
    const snapshot = createSnapshot({
      sessions: [session]
    });

    for (const malformedProof of [
      "dst1.invalid\nAuthorization: Bearer raw-session-proof-token.signature",
      "dst1.invalid.signature.extra",
      `dst1.${"a".repeat(769)}.${"b".repeat(43)}`
    ]) {
      expect(() =>
        getEnterpriseActorWithAnyPermission(
          snapshot,
          createRequest({
            authorization: `Bearer ${token}`,
            cookie: `${enterpriseSessionTokenCookieName}=${encodeURIComponent(token)}`,
            "x-digentra-session-id": session.id,
            "x-digentra-session-token": malformedProof,
            "x-digentra-tenant-id": "tenant_unit",
            "x-digentra-user-id": "teacher_unit"
          }),
          ["assignment.review"]
        )
      ).toThrow("Signed enterprise session proof is invalid.");
    }
  });

  it("derives strict session actors from the signed session subject without trusting actor headers", () => {
    process.env.REQUIRE_ENTERPRISE_SESSION = "true";
    process.env.REQUIRE_SIGNED_ENTERPRISE_SESSION = "true";
    const session = createSession();
    const token = signEnterpriseSessionToken(session);

    const actor = getEnterpriseActorWithAnyPermission(
      createSnapshot({
        sessions: [session]
      }),
      createRequest({
        "x-digentra-session-id": session.id,
        "x-digentra-session-token": token,
        "x-digentra-tenant-id": "tenant_unit"
      }),
      ["assignment.review"]
    );

    expect(actor).toMatchObject({
      id: "teacher_unit",
      roles: ["teacher"],
      sessionId: session.id,
      tenantId: "tenant_unit"
    });
  });

  it("rejects actor identity headers that conflict with a strict session subject", () => {
    process.env.REQUIRE_ENTERPRISE_SESSION = "true";
    process.env.REQUIRE_SIGNED_ENTERPRISE_SESSION = "true";
    const session = createSession();
    const token = signEnterpriseSessionToken(session);

    expect(() =>
      getEnterpriseActorWithAnyPermission(
        createSnapshot({
          sessions: [session]
        }),
        createRequest({
          "x-digentra-session-id": session.id,
          "x-digentra-session-token": token,
          "x-digentra-tenant-id": "tenant_unit",
          "x-digentra-user-id": "student_unit"
        }),
        ["student.access"]
      )
    ).toThrow("Enterprise session does not match requested actor.");
  });

  it("requires PostgreSQL session authority when postgres-backed auth is enabled", () => {
    process.env.REQUIRE_SIGNED_ENTERPRISE_SESSION = "true";
    process.env.REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH = "true";
    const session = createSession();
    const token = signEnterpriseSessionToken(session);

    expect(() =>
      getEnterpriseActorWithAnyPermission(
        createSnapshot({
          sessions: [session]
        }),
        createRequest({
          "x-digentra-session-id": session.id,
          "x-digentra-session-token": token,
          "x-digentra-tenant-id": "tenant_unit",
          "x-digentra-user-id": "teacher_unit"
        }),
        ["assignment.review"]
      )
    ).toThrow("PostgreSQL enterprise session authority is required.");
  });

  it("accepts signed session proofs only when PostgreSQL token authority matches", () => {
    process.env.REQUIRE_SIGNED_ENTERPRISE_SESSION = "true";
    process.env.REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH = "true";
    const session = createSession();
    const token = signEnterpriseSessionToken(session);
    const snapshot = attachEnterpriseSessionAuthority(
      createSnapshot({
        sessions: [session]
      }),
      [
        {
          expiresAt: session.expiresAt,
          sessionId: session.id,
          status: "active",
          tenantId: session.tenantId,
          tokenHash: enterpriseSessionTokenHash(token),
          userId: session.userId
        }
      ]
    );

    const actor = getEnterpriseActorWithAnyPermission(
      snapshot,
      createRequest({
        "x-digentra-session-id": session.id,
        "x-digentra-session-token": token,
        "x-digentra-tenant-id": "tenant_unit",
        "x-digentra-user-id": "teacher_unit"
      }),
      ["assignment.review"]
    );

    expect(actor).toMatchObject({
      id: "teacher_unit",
      sessionId: session.id,
      tenantId: "tenant_unit"
    });
  });

  it("rejects signed proofs when PostgreSQL token hashes are missing or mismatched", () => {
    process.env.REQUIRE_SIGNED_ENTERPRISE_SESSION = "true";
    process.env.REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH = "true";
    const session = createSession();
    const token = signEnterpriseSessionToken(session);
    const request = createRequest({
      "x-digentra-session-id": session.id,
      "x-digentra-session-token": token,
      "x-digentra-tenant-id": "tenant_unit",
      "x-digentra-user-id": "teacher_unit"
    });

    expect(() =>
      getEnterpriseActorWithAnyPermission(
        attachEnterpriseSessionAuthority(
          createSnapshot({
            sessions: [session]
          }),
          [
            {
              expiresAt: session.expiresAt,
              sessionId: session.id,
              status: "active",
              tenantId: session.tenantId,
              userId: session.userId
            }
          ]
        ),
        request,
        ["assignment.review"]
      )
    ).toThrow("Enterprise session token hash is missing.");

    expect(() =>
      getEnterpriseActorWithAnyPermission(
        attachEnterpriseSessionAuthority(
          createSnapshot({
            sessions: [session]
          }),
          [
            {
              expiresAt: session.expiresAt,
              sessionId: session.id,
              status: "active",
              tenantId: session.tenantId,
              tokenHash: enterpriseSessionTokenHash(
                signEnterpriseSessionToken(createSession({ id: "session_attacker" }))
              ),
              userId: session.userId
            }
          ]
        ),
        request,
        ["assignment.review"]
      )
    ).toThrow("Signed enterprise session proof is invalid.");
  });

  it("rejects PostgreSQL authority for expired, revoked, or cross-tenant sessions", () => {
    process.env.REQUIRE_SIGNED_ENTERPRISE_SESSION = "true";
    process.env.REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH = "true";
    const session = createSession();
    const token = signEnterpriseSessionToken(session);
    const request = createRequest({
      "x-digentra-session-id": session.id,
      "x-digentra-session-token": token,
      "x-digentra-tenant-id": "tenant_unit",
      "x-digentra-user-id": "teacher_unit"
    });

    for (const authority of [
      {
        expiresAt: new Date(Date.now() - 60 * 1000).toISOString(),
        sessionId: session.id,
        status: "active",
        tenantId: session.tenantId,
        tokenHash: enterpriseSessionTokenHash(token),
        userId: session.userId
      },
      {
        expiresAt: session.expiresAt,
        revokedAt: new Date().toISOString(),
        sessionId: session.id,
        status: "revoked",
        tenantId: session.tenantId,
        tokenHash: enterpriseSessionTokenHash(token),
        userId: session.userId
      },
      {
        expiresAt: session.expiresAt,
        sessionId: session.id,
        status: "active",
        tenantId: "tenant_other",
        tokenHash: enterpriseSessionTokenHash(token),
        userId: session.userId
      }
    ]) {
      expect(() =>
        getEnterpriseActorWithAnyPermission(
          attachEnterpriseSessionAuthority(
            createSnapshot({
              sessions: [session]
            }),
            [authority]
          ),
          request,
          ["assignment.review"]
        )
      ).toThrow("Enterprise session is not active.");
    }
  });

  it("rejects actor spoofing even when the attacker reuses a valid session proof", () => {
    process.env.REQUIRE_SIGNED_ENTERPRISE_SESSION = "true";
    const session = createSession();
    const token = signEnterpriseSessionToken(session);

    expect(() =>
      getEnterpriseActorWithAnyPermission(
        createSnapshot({
          sessions: [session]
        }),
        createRequest({
          "x-digentra-session-id": session.id,
          "x-digentra-session-token": token,
          "x-digentra-tenant-id": "tenant_unit",
          "x-digentra-user-id": "student_unit"
        }),
        ["student.access"]
      )
    ).toThrow("Enterprise session is not active.");
  });

  it("requires an enterprise session when the module is loaded in production mode", async () => {
    process.env.NODE_ENV = "production";
    process.env.ENTERPRISE_SESSION_TOKEN_SECRET = "unit-production-session-secret-123456";
    vi.resetModules();
    const { getEnterpriseActorWithAnyPermission: getProductionActor } = await import(
      "./authorization"
    );

    expect(() =>
      getProductionActor(
        createSnapshot(),
        createRequest({
          "x-digentra-tenant-id": "tenant_unit",
          "x-digentra-user-id": "teacher_unit"
        }),
        ["assignment.review"]
      )
    ).toThrow("Enterprise session is required.");
  });
});
