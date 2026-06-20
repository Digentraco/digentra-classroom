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
  });

  it("signs and verifies a session-bound token", () => {
    const session = createSession();
    const token = signEnterpriseSessionToken(session);

    expect(verifyEnterpriseSessionToken({ session, token })).toEqual({ ok: true });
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
});
