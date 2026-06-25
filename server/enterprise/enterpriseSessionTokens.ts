import { createHash, createHmac, randomBytes, timingSafeEqual } from "crypto";
import type { EnterpriseSession } from "../../src/features/enterprise/types";

const tokenVersion = "dst1";
const localDevelopmentSecret = "digentra-local-enterprise-session-token-secret-v1";
const localDevelopmentAudience = "digentra-classroom-api";
const minimumProductionSecretLength = 32;
const enterpriseSessionTokenAudiencePattern = /^[A-Za-z0-9][A-Za-z0-9_.:-]{2,120}$/;
const enterpriseSessionTokenIdPattern = /^[A-Za-z0-9_-]{32,128}$/;

export interface EnterpriseSessionTokenPayload {
  audience: string;
  createdAt?: string;
  expiresAt: string;
  sessionId: string;
  tenantId?: string;
  tokenId: string;
  userId: string;
  version: 1;
}

export interface EnterpriseSessionTokenVerificationResult {
  ok: boolean;
  reason?: string;
}

export interface IssuedEnterpriseSessionToken {
  sessionToken: string;
  sessionTokenHash: string;
}

function enterpriseSessionTokenSecret(): string {
  const configuredSecret = process.env.ENTERPRISE_SESSION_TOKEN_SECRET?.trim();

  if (configuredSecret) {
    if (
      process.env.NODE_ENV === "production" &&
      configuredSecret.length < minimumProductionSecretLength
    ) {
      throw new Error("ENTERPRISE_SESSION_TOKEN_SECRET must be at least 32 characters in production.");
    }

    return configuredSecret;
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("ENTERPRISE_SESSION_TOKEN_SECRET is required in production.");
  }

  return localDevelopmentSecret;
}

function enterpriseSessionTokenAudience(): string {
  const configuredAudience = process.env.ENTERPRISE_SESSION_TOKEN_AUDIENCE?.trim();

  if (configuredAudience) {
    if (!enterpriseSessionTokenAudiencePattern.test(configuredAudience)) {
      throw new Error("ENTERPRISE_SESSION_TOKEN_AUDIENCE must be a bounded product audience.");
    }

    return configuredAudience;
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("ENTERPRISE_SESSION_TOKEN_AUDIENCE is required in production.");
  }

  return localDevelopmentAudience;
}

export function shouldRequireSignedEnterpriseSessionProof(): boolean {
  return (
    process.env.REQUIRE_SIGNED_ENTERPRISE_SESSION === "true" ||
    process.env.NODE_ENV === "production"
  );
}

function encodePayload(payload: EnterpriseSessionTokenPayload): string {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

function decodePayload(value: string): EnterpriseSessionTokenPayload | undefined {
  try {
    const decoded = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as unknown;

    if (!decoded || typeof decoded !== "object") {
      return undefined;
    }

    const payload = decoded as Partial<EnterpriseSessionTokenPayload>;

    if (
      payload.version !== 1 ||
      typeof payload.audience !== "string" ||
      typeof payload.sessionId !== "string" ||
      typeof payload.userId !== "string" ||
      typeof payload.tokenId !== "string" ||
      !enterpriseSessionTokenIdPattern.test(payload.tokenId) ||
      typeof payload.expiresAt !== "string" ||
      (payload.tenantId !== undefined && typeof payload.tenantId !== "string") ||
      (payload.createdAt !== undefined && typeof payload.createdAt !== "string")
    ) {
      return undefined;
    }

    return payload as EnterpriseSessionTokenPayload;
  } catch {
    return undefined;
  }
}

function signEncodedPayload(encodedPayload: string): string {
  return signEncodedPayloadWithSecret(encodedPayload, enterpriseSessionTokenSecret());
}

function signEncodedPayloadWithSecret(encodedPayload: string, secret: string): string {
  return createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("base64url");
}

function constantTimeEquals(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);

  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }

  return timingSafeEqual(leftBuffer, rightBuffer);
}

function isExpired(expiresAt: string): boolean {
  const expiresAtMs = Date.parse(expiresAt);

  return !Number.isFinite(expiresAtMs) || expiresAtMs <= Date.now();
}

function newEnterpriseSessionTokenId(): string {
  return randomBytes(32).toString("base64url");
}

export function signEnterpriseSessionToken(session: EnterpriseSession): string {
  const signingSecret = enterpriseSessionTokenSecret();
  const audience = enterpriseSessionTokenAudience();
  const encodedPayload = encodePayload({
    audience,
    createdAt: session.createdAt,
    expiresAt: session.expiresAt,
    sessionId: session.id,
    tenantId: session.tenantId,
    tokenId: newEnterpriseSessionTokenId(),
    userId: session.userId,
    version: 1
  });
  const signature = signEncodedPayloadWithSecret(encodedPayload, signingSecret);

  return `${tokenVersion}.${encodedPayload}.${signature}`;
}

export function issueEnterpriseSessionToken(
  session: EnterpriseSession
): IssuedEnterpriseSessionToken {
  const sessionToken = signEnterpriseSessionToken(session);

  return {
    sessionToken,
    sessionTokenHash: enterpriseSessionTokenHash(sessionToken)
  };
}

export function attachEnterpriseSessionToken<Result extends { session: EnterpriseSession }>(
  result: Result
): Result & { sessionToken: string } {
  const issued = issueEnterpriseSessionToken(result.session);

  return {
    ...result,
    sessionToken: issued.sessionToken
  };
}

export function enterpriseSessionTokenHash(token: string): string {
  return `sha256:${createHash("sha256").update(token.trim(), "utf8").digest("hex")}`;
}

export function verifyEnterpriseSessionTokenHash(input: {
  token: string;
  tokenHash: string;
}): boolean {
  const actualHash = enterpriseSessionTokenHash(input.token);

  return constantTimeEquals(actualHash, input.tokenHash);
}

export function verifiedEnterpriseSessionTokenPayload(
  token: string
): EnterpriseSessionTokenPayload | undefined {
  const [version, encodedPayload, signature, extra] = token.trim().split(".");

  if (version !== tokenVersion || !encodedPayload || !signature || extra !== undefined) {
    return undefined;
  }

  const expectedSignature = signEncodedPayload(encodedPayload);

  if (!constantTimeEquals(signature, expectedSignature)) {
    return undefined;
  }

  const payload = decodePayload(encodedPayload);

  if (!payload || payload.audience !== enterpriseSessionTokenAudience() || isExpired(payload.expiresAt)) {
    return undefined;
  }

  return payload;
}

export function verifyEnterpriseSessionToken(input: {
  session: EnterpriseSession;
  token: string;
}): EnterpriseSessionTokenVerificationResult {
  const [version, encodedPayload, signature, extra] = input.token.trim().split(".");

  if (version !== tokenVersion || !encodedPayload || !signature || extra !== undefined) {
    return {
      ok: false,
      reason: "malformed"
    };
  }

  const expectedSignature = signEncodedPayload(encodedPayload);

  if (!constantTimeEquals(signature, expectedSignature)) {
    return {
      ok: false,
      reason: "signature"
    };
  }

  const payload = decodePayload(encodedPayload);

  if (!payload) {
    return {
      ok: false,
      reason: "payload"
    };
  }

  if (payload.audience !== enterpriseSessionTokenAudience()) {
    return {
      ok: false,
      reason: "audience"
    };
  }

  if (
    payload.sessionId !== input.session.id ||
    payload.userId !== input.session.userId ||
    payload.tenantId !== input.session.tenantId ||
    payload.expiresAt !== input.session.expiresAt ||
    payload.createdAt !== input.session.createdAt
  ) {
    return {
      ok: false,
      reason: "session"
    };
  }

  if (isExpired(payload.expiresAt)) {
    return {
      ok: false,
      reason: "expired"
    };
  }

  return {
    ok: true
  };
}
