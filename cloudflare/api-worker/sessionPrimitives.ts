import {
  base64UrlJsonPayload,
  bytesToBase64Url,
  sha256Hex
} from "./cryptoPrimitives";
import { isRecord } from "./requestPrimitives";
import {
  assertEnterpriseSessionCredentialDelivery,
  enterpriseSessionCredentialCustodyForClient
} from "../../src/features/enterprise/enterpriseSessionResponsePolicy";

export type WorkerSessionTokenPayload = {
  audience: string;
  createdAt?: string;
  expiresAt: string;
  sessionId: string;
  tenantId?: string;
  tokenId: string;
  userId: string;
  version: 1;
};

type SessionProofErrorFactory = () => Error;

export const enterpriseSessionTokenCookieName = "__Host-digentra-enterprise-session-token";
export const enterpriseSessionTokenIdPattern = /^[A-Za-z0-9_-]{32,128}$/;
export const enterpriseSessionProofMaxLength = 1024;
export const enterpriseSessionProofPattern =
  /^dst1\.[A-Za-z0-9_-]{16,768}\.[A-Za-z0-9_-]{32,128}$/;

function defaultSessionProofError(): Error {
  return new Error("enterprise_session_invalid");
}

export function decodeCookieValue(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return "";
  }
}

export function enterpriseSessionTokenFromCookie(request: Request): string | undefined {
  const cookieHeader = request.headers.get("Cookie");

  if (!cookieHeader) {
    return undefined;
  }

  for (const cookie of cookieHeader.split(";")) {
    const [name, ...valueParts] = cookie.trim().split("=");

    if (name !== enterpriseSessionTokenCookieName) {
      continue;
    }

    const value = decodeCookieValue(valueParts.join("=")).trim();

    return value || undefined;
  }

  return undefined;
}

export function sanitizedEnterpriseSessionProof(
  value: string | undefined,
  createInvalidSessionError: SessionProofErrorFactory = defaultSessionProofError
): string | undefined {
  const trimmed = value?.trim();

  if (!trimmed) {
    return undefined;
  }

  if (trimmed.length > enterpriseSessionProofMaxLength || !enterpriseSessionProofPattern.test(trimmed)) {
    throw createInvalidSessionError();
  }

  return trimmed;
}

export function requestSessionProof(
  request: Request,
  createInvalidSessionError?: SessionProofErrorFactory
): string | undefined {
  const explicitProof = sanitizedEnterpriseSessionProof(
    request.headers.get("X-Digentra-Session-Token") ?? undefined,
    createInvalidSessionError
  );

  if (explicitProof) {
    return explicitProof;
  }

  if (enterpriseSessionCredentialCustodyForClient(request) === "native-bearer") {
    return undefined;
  }

  const cookieProof = sanitizedEnterpriseSessionProof(
    enterpriseSessionTokenFromCookie(request),
    createInvalidSessionError
  );

  if (cookieProof) {
    return cookieProof;
  }

  const authorization = request.headers.get("Authorization")?.trim();
  const bearerMatch = authorization?.match(/^Bearer\s+(.+)$/i);

  return sanitizedEnterpriseSessionProof(bearerMatch?.[1], createInvalidSessionError);
}

export function workerSessionTokenPayload(token: string): WorkerSessionTokenPayload | undefined {
  const [version, encodedPayload, signature, extra] = token.trim().split(".");

  if (version !== "dst1" || !encodedPayload || !signature || extra !== undefined) {
    return undefined;
  }

  try {
    const decoded = base64UrlJsonPayload(encodedPayload);

    if (!isRecord(decoded)) {
      return undefined;
    }

    if (
      decoded.version !== 1 ||
      typeof decoded.audience !== "string" ||
      typeof decoded.sessionId !== "string" ||
      typeof decoded.tokenId !== "string" ||
      !enterpriseSessionTokenIdPattern.test(decoded.tokenId) ||
      typeof decoded.userId !== "string" ||
      typeof decoded.expiresAt !== "string" ||
      (decoded.tenantId !== undefined && typeof decoded.tenantId !== "string") ||
      (decoded.createdAt !== undefined && typeof decoded.createdAt !== "string")
    ) {
      return undefined;
    }

    return decoded as WorkerSessionTokenPayload;
  } catch {
    return undefined;
  }
}

export async function workerSessionTokenHash(token: string): Promise<string> {
  return `sha256:${await sha256Hex(token.trim())}`;
}

function workerJsonBase64Url(value: unknown): string {
  return bytesToBase64Url(new TextEncoder().encode(JSON.stringify(value)));
}

function randomBase64Url(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);

  crypto.getRandomValues(bytes);

  return bytesToBase64Url(bytes);
}

export async function issueWorkerDatabaseSessionProof(input: {
  audience: string;
  createdAt: string;
  expiresAt: string;
  sessionId: string;
  tenantId: string;
  userId: string;
}): Promise<{ sessionToken: string; sessionTokenHash: string }> {
  const payload: WorkerSessionTokenPayload = {
    audience: input.audience,
    createdAt: input.createdAt,
    expiresAt: input.expiresAt,
    sessionId: input.sessionId,
    tenantId: input.tenantId,
    tokenId: randomBase64Url(32),
    userId: input.userId,
    version: 1
  };
  const sessionToken = `dst1.${workerJsonBase64Url(payload)}.${randomBase64Url(32)}`;

  return {
    sessionToken,
    sessionTokenHash: await workerSessionTokenHash(sessionToken)
  };
}

export function enterpriseSessionTokenCookieHeader(input: {
  now: Date;
  session: { expiresAt: string; status: string };
  sessionToken: string;
}): string {
  const sessionToken = assertEnterpriseSessionCredentialDelivery(input, input.now);
  const expiresAtMs = Date.parse(input.session.expiresAt);
  const maxAge = Math.max(1, Math.floor((expiresAtMs - input.now.getTime()) / 1000));

  return [
    `${enterpriseSessionTokenCookieName}=${encodeURIComponent(sessionToken)}`,
    "Path=/",
    "HttpOnly",
    "Secure",
    "SameSite=Strict",
    `Max-Age=${maxAge}`
  ].join("; ");
}

export function requestWithEnterpriseSessionProof(request: Request, sessionToken: string): Request {
  const headers = new Headers(request.headers);

  headers.set("X-Digentra-Session-Token", sessionToken);

  return new Request(request.url, {
    headers,
    method: "GET"
  });
}
