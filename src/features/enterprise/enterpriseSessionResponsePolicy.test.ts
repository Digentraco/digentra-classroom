import { describe, expect, it } from "vitest";

import {
  enterpriseSessionCredentialCustodyForClient,
  enterpriseNativeClientPlatformHeader,
  enterpriseSessionResponseForClient
} from "./enterpriseSessionResponsePolicy";

function requestHeaders(headers: Record<string, string> = {}) {
  const normalized = new Map(
    Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value])
  );

  return {
    header(name: string) {
      return normalized.get(name.toLowerCase());
    }
  };
}

describe("enterprise session response policy", () => {
  const auth = {
    session: {
      expiresAt: "2026-07-14T00:00:00.000Z",
      id: "session_policy",
      status: "active" as const
    },
    sessionToken: "dst1.sensitive-session-proof",
    snapshot: { tenant: { id: "tenant_policy" } }
  };

  it("omits bearer session material from browser and unclassified responses", () => {
    const browserCustody = enterpriseSessionCredentialCustodyForClient(
      requestHeaders({ Origin: "https://app.digentra.example" })
    );
    const unclassifiedCustody = enterpriseSessionCredentialCustodyForClient(
      requestHeaders()
    );

    expect(browserCustody).toBe("browser-cookie");
    expect(unclassifiedCustody).toBe("browser-cookie");
    expect(
      enterpriseSessionResponseForClient(
        browserCustody,
        auth,
        new Date("2026-07-13T00:00:00.000Z")
      )
    ).not.toHaveProperty("sessionToken");
    expect(
      enterpriseSessionResponseForClient(
        unclassifiedCustody,
        auth,
        new Date("2026-07-13T00:00:00.000Z")
      )
    ).not.toHaveProperty("sessionToken");
  });

  it("returns bearer session material only to an explicit non-browser native client", () => {
    const custody = enterpriseSessionCredentialCustodyForClient(
      requestHeaders({ [enterpriseNativeClientPlatformHeader]: "native" })
    );

    expect(custody).toBe("native-bearer");
    expect(
      enterpriseSessionResponseForClient(
        custody,
        auth,
        new Date("2026-07-13T00:00:00.000Z")
      )
    ).toMatchObject({ sessionToken: auth.sessionToken });
  });

  it("rejects spoofed native classification when browser fetch metadata is present", () => {
    const browserEvidenceHeaders: Record<string, string>[] = [
      { Origin: "https://app.digentra.example" },
      { "Sec-Fetch-Dest": "empty" },
      { "Sec-Fetch-Mode": "cors" },
      { "Sec-Fetch-Site": "same-site" }
    ];

    for (const browserEvidence of browserEvidenceHeaders) {
      const custody = enterpriseSessionCredentialCustodyForClient(
        requestHeaders({
          [enterpriseNativeClientPlatformHeader]: "native",
          ...browserEvidence
        })
      );

      expect(custody).toBe("browser-cookie");
      expect(
        enterpriseSessionResponseForClient(
          custody,
          auth,
          new Date("2026-07-13T00:00:00.000Z")
        )
      ).not.toHaveProperty("sessionToken");
    }
  });

  it("fails closed when issued session credentials are missing, blank, inactive, or expired", () => {
    const now = new Date("2026-07-13T00:00:00.000Z");

    for (const invalidAuth of [
      { ...auth, sessionToken: undefined },
      { ...auth, sessionToken: "   " },
      { ...auth, session: { expiresAt: auth.session.expiresAt, id: auth.session.id } },
      { ...auth, session: { ...auth.session, status: "revoked" } },
      { ...auth, session: { ...auth.session, expiresAt: "not-a-date" } },
      { ...auth, session: { ...auth.session, expiresAt: now.toISOString() } }
    ]) {
      expect(() =>
        enterpriseSessionResponseForClient("native-bearer", invalidAuth as never, now)
      ).toThrow("Enterprise session credential delivery invariant failed.");
    }
  });

  it("projects only the explicit auth response allowlist", () => {
    const authWithUnexpectedCredentials = {
      ...auth,
      accessToken: "access-token-must-not-escape",
      idToken: "id-token-must-not-escape",
      refreshToken: "refresh-token-must-not-escape"
    };
    const response = enterpriseSessionResponseForClient(
      "native-bearer",
      authWithUnexpectedCredentials,
      new Date("2026-07-13T00:00:00.000Z")
    );

    expect(response).toEqual({
      session: auth.session,
      sessionToken: auth.sessionToken,
      snapshot: auth.snapshot
    });
  });
});
