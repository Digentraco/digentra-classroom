import type { Request, Response } from "express";
import {
  assertEnterpriseSessionCredentialDelivery,
  type EnterpriseIssuedSessionCredential
} from "../../src/features/enterprise/enterpriseSessionResponsePolicy";

export const enterpriseSessionTokenCookieName = "__Host-digentra-enterprise-session-token";

function cookieMaxAgeSeconds(auth: EnterpriseIssuedSessionCredential, now: Date): number {
  const expiresAtMs = Date.parse(auth.session.expiresAt);

  return Math.max(1, Math.floor((expiresAtMs - now.getTime()) / 1000));
}

function encodeCookieValue(value: string): string {
  return encodeURIComponent(value);
}

function decodeCookieValue(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return "";
  }
}

function appendSetCookie(response: Response, value: string): void {
  const existing = typeof response.getHeader === "function"
    ? response.getHeader("Set-Cookie")
    : undefined;
  const next = Array.isArray(existing)
    ? [...existing, value]
    : typeof existing === "string"
      ? [existing, value]
      : [value];

  response.setHeader("Set-Cookie", next);
}

export function setEnterpriseSessionTokenCookie(
  response: Response,
  auth: EnterpriseIssuedSessionCredential
): void {
  const now = new Date();
  const token = assertEnterpriseSessionCredentialDelivery(auth, now);
  const maxAge = cookieMaxAgeSeconds(auth, now);

  appendSetCookie(
    response,
    [
      `${enterpriseSessionTokenCookieName}=${encodeCookieValue(token)}`,
      "Path=/",
      "HttpOnly",
      "Secure",
      "SameSite=Strict",
      `Max-Age=${maxAge}`
    ].join("; ")
  );
}

export function clearEnterpriseSessionTokenCookie(response: Response): void {
  appendSetCookie(
    response,
    [
      `${enterpriseSessionTokenCookieName}=`,
      "Path=/",
      "HttpOnly",
      "Secure",
      "SameSite=Strict",
      "Max-Age=0"
    ].join("; ")
  );
}

export function enterpriseSessionTokenFromCookie(request: Request): string | undefined {
  const cookieHeader = request.header("cookie");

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
