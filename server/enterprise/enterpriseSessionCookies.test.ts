import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import {
  clearEnterpriseSessionTokenCookie,
  enterpriseSessionTokenCookieName,
  enterpriseSessionTokenFromCookie,
  setEnterpriseSessionTokenCookie
} from "./enterpriseSessionCookies";

function responseMock() {
  const headers = new Map<string, number | string | readonly string[]>();
  const response = {
    getHeader: vi.fn((name: string) => headers.get(name)),
    setHeader: vi.fn((name: string, value: number | string | readonly string[]) => {
      headers.set(name, value);
      return response;
    })
  } as unknown as Response;

  return {
    headers,
    response
  };
}

function requestMock(cookie?: string) {
  return {
    header(name: string) {
      return name.toLowerCase() === "cookie" ? cookie : undefined;
    }
  } as unknown as Request;
}

describe("enterprise session cookies", () => {
  it("sets HttpOnly Secure SameSite enterprise session cookies without a Domain", () => {
    const { headers, response } = responseMock();

    setEnterpriseSessionTokenCookie(response, {
      session: {
        expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        status: "active"
      },
      sessionToken: "dst1.cookie-proof-token"
    } as never);

    const setCookie = (headers.get("Set-Cookie") as string[]).join("\n");

    expect(setCookie).toContain(`${enterpriseSessionTokenCookieName}=dst1.cookie-proof-token`);
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("Secure");
    expect(setCookie).toContain("SameSite=Strict");
    expect(setCookie).toContain("Path=/");
    expect(setCookie).toMatch(/Max-Age=\d+/);
    expect(setCookie).not.toMatch(/;\s*Domain=/i);
  });

  it("fails closed instead of silently omitting invalid issued credentials", () => {
    const now = Date.now();

    for (const auth of [
      {
        session: { expiresAt: new Date(now + 60_000).toISOString(), status: "active" },
        sessionToken: ""
      },
      {
        session: { expiresAt: "not-a-date", status: "active" },
        sessionToken: "dst1.invalid-expiry-token"
      },
      {
        session: { expiresAt: new Date(now - 1).toISOString(), status: "active" },
        sessionToken: "dst1.expired-session-token"
      },
      {
        session: { expiresAt: new Date(now + 60_000).toISOString(), status: "revoked" },
        sessionToken: "dst1.revoked-session-token"
      }
    ]) {
      expect(() =>
        setEnterpriseSessionTokenCookie(responseMock().response, auth as never)
      ).toThrow("Enterprise session credential delivery invariant failed.");
    }
  });

  it("parses encoded session proofs from the cookie header", () => {
    const token = "dst1.cookie.proof/with+safe=encoding";
    const request = requestMock(
      `theme=light; ${enterpriseSessionTokenCookieName}=${encodeURIComponent(token)}; other=value`
    );

    expect(enterpriseSessionTokenFromCookie(request)).toBe(token);
  });

  it("clears the enterprise session token cookie with the same hardened attributes", () => {
    const { headers, response } = responseMock();

    clearEnterpriseSessionTokenCookie(response);

    const setCookie = (headers.get("Set-Cookie") as string[]).join("\n");

    expect(setCookie).toContain(`${enterpriseSessionTokenCookieName}=`);
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("Secure");
    expect(setCookie).toContain("SameSite=Strict");
    expect(setCookie).toContain("Path=/");
    expect(setCookie).toContain("Max-Age=0");
  });
});
