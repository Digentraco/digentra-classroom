import { afterEach, describe, expect, it } from "vitest";
import type { EnterpriseSession } from "../../src/features/enterprise/types";
import {
  enterpriseSessionTokenHash,
  signEnterpriseSessionToken,
  verifyEnterpriseSessionToken,
  verifyEnterpriseSessionTokenHash
} from "./enterpriseSessionTokens";

const originalNodeEnv = process.env.NODE_ENV;
const originalSessionSecret = process.env.ENTERPRISE_SESSION_TOKEN_SECRET;
const originalSessionAudience = process.env.ENTERPRISE_SESSION_TOKEN_AUDIENCE;

function restoreEnvValue(key: string, value: string | undefined): void {
  if (value === undefined) {
    delete process.env[key];
    return;
  }

  process.env[key] = value;
}

function createSession(overrides: Partial<EnterpriseSession> = {}): EnterpriseSession {
  const now = new Date().toISOString();

  return {
    id: "session_unit_signed",
    tenantId: "tenant_unit",
    userId: "teacher_unit",
    userName: "Teacher Unit",
    userEmail: "teacher@school.example",
    roles: ["teacher"],
    deviceName: "Unit Browser",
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

describe("enterprise session tokens", () => {
  afterEach(() => {
    restoreEnvValue("NODE_ENV", originalNodeEnv);
    restoreEnvValue("ENTERPRISE_SESSION_TOKEN_SECRET", originalSessionSecret);
    restoreEnvValue("ENTERPRISE_SESSION_TOKEN_AUDIENCE", originalSessionAudience);
  });

  it("signs and verifies a session-bound product-audience token", () => {
    process.env.ENTERPRISE_SESSION_TOKEN_AUDIENCE = "digentra-classroom-api";
    const session = createSession();
    const token = signEnterpriseSessionToken(session);

    expect(verifyEnterpriseSessionToken({ session, token })).toEqual({ ok: true });
  });

  it("issues a fresh bearer secret for every token even when the session fields are identical", () => {
    process.env.ENTERPRISE_SESSION_TOKEN_AUDIENCE = "digentra-classroom-api";
    const session = createSession();
    const firstToken = signEnterpriseSessionToken(session);
    const secondToken = signEnterpriseSessionToken(session);

    expect(firstToken).not.toBe(secondToken);
    expect(enterpriseSessionTokenHash(firstToken)).not.toBe(enterpriseSessionTokenHash(secondToken));
    expect(verifyEnterpriseSessionToken({ session, token: firstToken })).toEqual({ ok: true });
    expect(verifyEnterpriseSessionToken({ session, token: secondToken })).toEqual({ ok: true });
  });

  it("rejects a signed session token replayed against a different product audience", () => {
    process.env.ENTERPRISE_SESSION_TOKEN_AUDIENCE = "digentra-classroom-api";
    const session = createSession();
    const token = signEnterpriseSessionToken(session);

    process.env.ENTERPRISE_SESSION_TOKEN_AUDIENCE = "digentra-main-api";

    expect(verifyEnterpriseSessionToken({ session, token })).toMatchObject({
      ok: false,
      reason: "audience"
    });
  });

  it("hashes session bearer tokens without storing the raw token", () => {
    const session = createSession();
    const token = signEnterpriseSessionToken(session);
    const hash = enterpriseSessionTokenHash(token);

    expect(hash).toMatch(/^sha256:[a-f0-9]{64}$/u);
    expect(hash).not.toContain(token);
    expect(verifyEnterpriseSessionTokenHash({ token, tokenHash: hash })).toBe(true);
    expect(
      verifyEnterpriseSessionTokenHash({
        token: signEnterpriseSessionToken(createSession({ id: "session_other" })),
        tokenHash: hash
      })
    ).toBe(false);
  });

  it("rejects a token replayed against a different session", () => {
    const session = createSession();
    const token = signEnterpriseSessionToken(session);

    expect(
      verifyEnterpriseSessionToken({
        session: createSession({ id: "session_other" }),
        token
      })
    ).toMatchObject({
      ok: false,
      reason: "session"
    });
  });

  it("rejects tampered token payloads", () => {
    const session = createSession();
    const [version, payload, signature] = signEnterpriseSessionToken(session).split(".");
    const tamperedPayload = Buffer.from(
      JSON.stringify({
        expiresAt: session.expiresAt,
        sessionId: "session_attacker",
        tenantId: session.tenantId,
        tokenId: "a".repeat(43),
        userId: session.userId,
        version: 1
      }),
      "utf8"
    ).toString("base64url");

    expect(
      verifyEnterpriseSessionToken({
        session,
        token: `${version}.${tamperedPayload}.${signature}`
      })
    ).toMatchObject({
      ok: false,
      reason: "signature"
    });
    expect(payload).not.toBe(tamperedPayload);
  });

  it("fails closed when production has no signing secret", () => {
    const session = createSession();
    process.env.NODE_ENV = "production";
    delete process.env.ENTERPRISE_SESSION_TOKEN_SECRET;

    expect(() => signEnterpriseSessionToken(session)).toThrow(
      "ENTERPRISE_SESSION_TOKEN_SECRET is required in production."
    );
  });

  it("fails closed when production has no product audience", () => {
    const session = createSession();
    process.env.NODE_ENV = "production";
    process.env.ENTERPRISE_SESSION_TOKEN_SECRET = "unit-production-session-secret-123456";
    delete process.env.ENTERPRISE_SESSION_TOKEN_AUDIENCE;

    expect(() => signEnterpriseSessionToken(session)).toThrow(
      "ENTERPRISE_SESSION_TOKEN_AUDIENCE is required in production."
    );
  });

  it("fails closed when the product audience is malformed", () => {
    const session = createSession();
    process.env.ENTERPRISE_SESSION_TOKEN_AUDIENCE = "digentra-classroom-api\nother-api";

    expect(() => signEnterpriseSessionToken(session)).toThrow(
      "ENTERPRISE_SESSION_TOKEN_AUDIENCE must be a bounded product audience."
    );
  });
});
