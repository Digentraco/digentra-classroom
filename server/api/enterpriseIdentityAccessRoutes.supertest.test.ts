import express from "express";
import { createServer } from "node:http";
import supertest from "supertest";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createEnterpriseDemoSession,
  createEnterpriseSsoSession,
  getEnterpriseSnapshot
} from "../enterprise/enterpriseRepository";
import { getEnterpriseRequestContext } from "../enterprise/authorization";
import { enterpriseSessionTokenCookieName } from "../enterprise/enterpriseSessionCookies";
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

vi.mock("../enterprise/enterpriseRepository", () => repositoryMocks);
vi.mock("../enterprise/authorization", () => authMocks);

let localSocketListenAllowed = false;

async function canOpenLocalSocket(): Promise<boolean> {
  return new Promise((resolve) => {
    const server = createServer((_request, response) => {
      response.end("ok");
    });

    server.once("error", () => {
      resolve(false);
    });
    server.listen(0, "127.0.0.1", () => {
      server.close(() => {
        resolve(true);
      });
    });
  });
}

function createHttpApp() {
  const app = express();

  app.use(express.json({ limit: "1mb" }));
  registerEnterpriseIdentityAccessRoutes(app);

  return app;
}

describe("enterprise identity access routes HTTP boundary", () => {
  const snapshot = {
    tenant: { id: "tenant_northview" }
  };
  const context = {
    requestId: "req_supertest",
    tenantId: "tenant_northview"
  };
  const session = {
    createdAt: "2026-06-19T12:00:00.000Z",
    deviceName: "Teacher Browser",
    expiresAt: "2026-06-21T13:00:00.000Z",
    id: "session_supertest",
    ipAddress: "127.0.0.1",
    lastSeenAt: "2026-06-19T12:00:00.000Z",
    roles: ["teacher"],
    status: "active",
    tenantId: "tenant_northview",
    userEmail: "teacher@school.example",
    userId: "teacher_supertest",
    userName: "Teacher Supertest"
  };

  beforeAll(async () => {
    localSocketListenAllowed = await canOpenLocalSocket();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getEnterpriseSnapshot).mockResolvedValue(snapshot as never);
    vi.mocked(getEnterpriseRequestContext).mockReturnValue(context as never);
  });

  it("rejects malformed demo-session JSON before repository access", async () => {
    if (!localSocketListenAllowed) {
      console.warn("Skipping Supertest HTTP boundary: local socket listen is sandbox-blocked.");
      return;
    }

    const response = await supertest(createHttpApp())
      .post("/api/enterprise/auth/demo-session")
      .set("x-digentra-request-id", "req_supertest_invalid")
      .send({
        deviceName: "Teacher Browser",
        role: "owner",
        userId: "teacher_supertest"
      })
      .expect(400);

    expect(response.body).toMatchObject({
      success: false,
      requestId: "req_supertest_invalid",
      errorInfo: {
        code: "validation_error",
        requestId: "req_supertest_invalid",
        status: 400
      }
    });
    expect(JSON.stringify(response.body)).toContain("Unrecognized key");
    expect(getEnterpriseSnapshot).not.toHaveBeenCalled();
    expect(createEnterpriseDemoSession).not.toHaveBeenCalled();
  });

  it("creates SSO sessions over HTTP and redacts normalized SSO claims", async () => {
    if (!localSocketListenAllowed) {
      console.warn("Skipping Supertest HTTP boundary: local socket listen is sandbox-blocked.");
      return;
    }

    vi.mocked(createEnterpriseSsoSession).mockResolvedValue({
      session,
      sessionToken: "dst1.client-session-token",
      snapshot,
      ssoEvaluation: {
        assignedRoles: ["teacher"],
        email: "teacher@school.example",
        matchedMappingIds: ["mapping_unit"],
        normalizedClaims: {
          groups: ["raw_claim_secret_group"],
          tenantSecret: "raw_claim_secret"
        },
        organizationUnitId: "org_unit",
        status: "matched",
        userId: "teacher_supertest"
      }
    } as never);

    const response = await supertest(createHttpApp())
      .post("/api/enterprise/auth/sso-session")
      .set("x-digentra-request-id", "req_supertest_sso")
      .send({
        email: "teacher@school.example",
        claims: {
          groups: ["teachers"],
          tenantSecret: "raw_claim_secret"
        },
        deviceName: "Managed teacher browser"
      })
      .expect(201);

    expect(getEnterpriseSnapshot).toHaveBeenCalledTimes(1);
    expect(getEnterpriseRequestContext).toHaveBeenCalledTimes(1);
    expect(createEnterpriseSsoSession).toHaveBeenCalledWith(
      {
        email: "teacher@school.example",
        claims: {
          groups: ["teachers"],
          tenantSecret: "raw_claim_secret"
        },
        deviceName: "Managed teacher browser"
      },
      context,
      snapshot
    );
    expect(response.body).toMatchObject({
      success: true,
      auth: {
        session: {
          id: "session_supertest",
          tenantId: "tenant_northview"
        },
        ssoEvaluation: {
          normalizedClaims: {}
        }
      }
    });
    const setCookie = response.headers["set-cookie"];
    const cookieHeader = Array.isArray(setCookie) ? setCookie.join("\n") : String(setCookie ?? "");

    expect(cookieHeader).toContain(`${enterpriseSessionTokenCookieName}=dst1.client-session-token`);
    expect(cookieHeader).toContain("HttpOnly");
    expect(cookieHeader).toContain("Secure");
    expect(cookieHeader).toContain("SameSite=Strict");
    expect(JSON.stringify(response.body)).not.toContain("raw_claim_secret");
  });
});
