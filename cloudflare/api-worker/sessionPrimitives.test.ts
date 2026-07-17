import { describe, expect, it } from "vitest";
import {
  decodeCookieValue,
  enterpriseSessionProofPattern,
  enterpriseSessionTokenCookieHeader,
  issueWorkerDatabaseSessionProof,
  requestSessionProof,
  requestWithEnterpriseSessionProof,
  sanitizedEnterpriseSessionProof,
  workerSessionTokenHash,
  workerSessionTokenPayload
} from "./sessionPrimitives";

describe("Worker session primitives", () => {
  it("extracts session proofs from native header, web cookie, and bearer fallback", async () => {
    const issued = await issueWorkerDatabaseSessionProof({
      audience: "digentra-classroom-api",
      createdAt: "2026-07-02T10:00:00.000Z",
      expiresAt: "2026-07-02T11:00:00.000Z",
      sessionId: "sess_enterprise",
      tenantId: "tenant_enterprise",
      userId: "user_enterprise"
    });

    expect(enterpriseSessionProofPattern.test(issued.sessionToken)).toBe(true);
    expect(
      requestSessionProof(
        new Request("https://api.digentra.test/api", {
          headers: { "X-Digentra-Session-Token": ` ${issued.sessionToken} ` }
        })
      )
    ).toBe(issued.sessionToken);
    expect(
      requestSessionProof(
        new Request("https://api.digentra.test/api", {
          headers: {
            Cookie: `other=value; __Host-digentra-enterprise-session-token=${encodeURIComponent(
              issued.sessionToken
            )}`
          }
        })
      )
    ).toBe(issued.sessionToken);
    expect(
      requestSessionProof(
        new Request("https://api.digentra.test/api", {
          headers: { Authorization: `Bearer ${issued.sessionToken}` }
        })
      )
    ).toBe(issued.sessionToken);
  });

  it("does not let explicit native clients fall back to cookie or bearer credential stores", async () => {
    const issued = await issueWorkerDatabaseSessionProof({
      audience: "digentra-classroom-api",
      createdAt: "2026-07-02T10:00:00.000Z",
      expiresAt: "2026-07-02T11:00:00.000Z",
      sessionId: "sess_native_custody",
      tenantId: "tenant_enterprise",
      userId: "user_enterprise"
    });
    const nativeHeaders = {
      "X-Digentra-Client-Platform": "native",
      Cookie: `__Host-digentra-enterprise-session-token=${encodeURIComponent(
        issued.sessionToken
      )}`,
      Authorization: `Bearer ${issued.sessionToken}`
    };

    expect(
      requestSessionProof(
        new Request("https://api.digentra.test/api", { headers: nativeHeaders })
      )
    ).toBeUndefined();
    expect(
      requestSessionProof(
        new Request("https://api.digentra.test/api", {
          headers: {
            ...nativeHeaders,
            "X-Digentra-Session-Token": issued.sessionToken
          }
        })
      )
    ).toBe(issued.sessionToken);
  });

  it("fails closed for malformed session proofs using caller-owned errors", () => {
    const createInvalidSessionError = () => new Error("enterprise_session_invalid");

    expect(decodeCookieValue("%E0%A4%A")).toBe("");
    expect(() =>
      sanitizedEnterpriseSessionProof("not-a-session-token", createInvalidSessionError)
    ).toThrow("enterprise_session_invalid");
    expect(() =>
      requestSessionProof(
        new Request("https://api.digentra.test/api", {
          headers: { "X-Digentra-Session-Token": "not-a-session-token" }
        }),
        createInvalidSessionError
      )
    ).toThrow("enterprise_session_invalid");
  });

  it("issues parseable database session proofs and hashes the exact token", async () => {
    const issued = await issueWorkerDatabaseSessionProof({
      audience: "digentra-classroom-api",
      createdAt: "2026-07-02T10:00:00.000Z",
      expiresAt: "2026-07-02T11:00:00.000Z",
      sessionId: "sess_enterprise",
      tenantId: "tenant_enterprise",
      userId: "user_enterprise"
    });
    const payload = workerSessionTokenPayload(issued.sessionToken);

    expect(payload).toMatchObject({
      audience: "digentra-classroom-api",
      createdAt: "2026-07-02T10:00:00.000Z",
      expiresAt: "2026-07-02T11:00:00.000Z",
      sessionId: "sess_enterprise",
      tenantId: "tenant_enterprise",
      userId: "user_enterprise",
      version: 1
    });
    expect(payload?.tokenId).toMatch(/^[A-Za-z0-9_-]{32,128}$/);
    await expect(workerSessionTokenHash(` ${issued.sessionToken} `)).resolves.toBe(
      issued.sessionTokenHash
    );
    expect(workerSessionTokenPayload("dst1.not-json.signature")).toBeUndefined();
  });

  it("builds host-only strict web session cookies and internal proof requests", async () => {
    const issued = await issueWorkerDatabaseSessionProof({
      audience: "digentra-classroom-api",
      createdAt: "2026-07-02T10:00:00.000Z",
      expiresAt: "2026-07-02T11:00:00.000Z",
      sessionId: "sess_enterprise",
      tenantId: "tenant_enterprise",
      userId: "user_enterprise"
    });
    const cookie = enterpriseSessionTokenCookieHeader({
      now: new Date("2026-07-02T10:55:00.000Z"),
      session: { expiresAt: "2026-07-02T11:00:00.000Z", status: "active" },
      sessionToken: issued.sessionToken
    });

    expect(cookie).toContain("__Host-digentra-enterprise-session-token=");
    expect(cookie).toContain("Path=/");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Secure");
    expect(cookie).toContain("SameSite=Strict");
    expect(cookie).toContain("Max-Age=300");
    expect(cookie).not.toContain("Domain=");
    expect(() =>
      enterpriseSessionTokenCookieHeader({
        now: new Date("2026-07-02T11:00:00.000Z"),
        session: { expiresAt: "2026-07-02T11:00:00.000Z", status: "active" },
        sessionToken: issued.sessionToken
      })
    ).toThrow("Enterprise session credential delivery invariant failed.");

    const proofRequest = requestWithEnterpriseSessionProof(
      new Request("https://api.digentra.test/api", { headers: { Accept: "application/json" } }),
      issued.sessionToken
    );

    expect(proofRequest.method).toBe("GET");
    expect(proofRequest.headers.get("Accept")).toBe("application/json");
    expect(proofRequest.headers.get("X-Digentra-Session-Token")).toBe(issued.sessionToken);
  });
});
