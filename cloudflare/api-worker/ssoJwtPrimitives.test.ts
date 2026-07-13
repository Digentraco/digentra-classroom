import { describe, expect, it } from "vitest";
import { base64UrlToBytes, bytesToBase64Url } from "./cryptoPrimitives";
import {
  verifyWorkerSsoJwt,
  workerSsoEmailFromPayload,
  workerSsoJwtBearerToken,
  workerSsoJwtClaimsFromPayload,
  workerSsoJwtProof,
  workerSsoNameFromPayload,
  type WorkerSsoJwtEnv
} from "./ssoJwtPrimitives";

const createError = (status: 401 | 503, code: string) => new Error(`${status}:${code}`);

function encodeJwtPart(value: unknown): string {
  return bytesToBase64Url(new TextEncoder().encode(JSON.stringify(value)));
}

function decodeJwtPart(value: string): Record<string, unknown> {
  return JSON.parse(new TextDecoder().decode(base64UrlToBytes(value))) as Record<string, unknown>;
}

async function signedRs256Jwt(input?: {
  header?: Record<string, unknown>;
  payload?: Record<string, unknown>;
}): Promise<{ env: WorkerSsoJwtEnv; token: string }> {
  const keyPair = await crypto.subtle.generateKey(
    {
      hash: "SHA-256",
      modulusLength: 2048,
      name: "RSASSA-PKCS1-v1_5",
      publicExponent: new Uint8Array([1, 0, 1])
    },
    true,
    ["sign", "verify"]
  );
  const publicJwk = await crypto.subtle.exportKey("jwk", keyPair.publicKey);
  const nowSeconds = Math.floor(Date.now() / 1000);
  const header = {
    alg: "RS256",
    kid: "kid-enterprise",
    typ: "JWT",
    ...input?.header
  };
  const payload = {
    admin: true,
    aud: ["digentra-classroom-api"],
    digentra_tenant_id: "tenant_enterprise",
    email: "Teacher@Example.edu",
    exp: nowSeconds + 600,
    group: ["teachers", "science"],
    iat: nowSeconds - 10,
    iss: "https://idp.example.test",
    name: "Teacher One",
    score: 7,
    sub: "teacher_001",
    ...input?.payload
  };
  const signingInput = `${encodeJwtPart(header)}.${encodeJwtPart(payload)}`;
  const signature = new Uint8Array(
    await crypto.subtle.sign("RSASSA-PKCS1-v1_5", keyPair.privateKey, new TextEncoder().encode(signingInput))
  );
  const jwk = {
    ...publicJwk,
    alg: "RS256",
    kid: "kid-enterprise",
    use: "sig"
  };

  return {
    env: {
      ENTERPRISE_SSO_JWKS_JSON: JSON.stringify({ keys: [jwk] }),
      ENTERPRISE_SSO_JWT_AUDIENCE: "digentra-classroom-api",
      ENTERPRISE_SSO_JWT_ISSUER: "https://idp.example.test",
      REQUIRE_ENTERPRISE_SSO_JWT_TENANT_CLAIM: "true"
    },
    token: `${signingInput}.${bytesToBase64Url(signature)}`
  };
}

describe("Worker SSO JWT primitives", () => {
  it("extracts bounded SSO JWT proofs from Bearer authorization", async () => {
    const { token } = await signedRs256Jwt();

    expect(workerSsoJwtProof(` ${token} `, createError)).toBe(token);
    expect(
      workerSsoJwtBearerToken(
        new Request("https://api.digentra.test/api", {
          headers: { Authorization: `Bearer ${token}` }
        }),
        createError
      )
    ).toBe(token);
    expect(() =>
      workerSsoJwtBearerToken(
        new Request("https://api.digentra.test/api", {
          headers: { Authorization: "Bearer" }
        }),
        createError
      )
    ).toThrow("401:sso_jwt_malformed");
  });

  it("verifies RS256 JWT signatures and extracts normalized claims", async () => {
    const { env, token } = await signedRs256Jwt();
    const payload = await verifyWorkerSsoJwt({
      createError,
      env,
      expectedTenantId: "tenant_enterprise",
      token
    });

    expect(workerSsoEmailFromPayload({ createError, env, payload })).toBe("teacher@example.edu");
    expect(workerSsoNameFromPayload({ createError, email: "teacher@example.edu", env, payload })).toBe(
      "Teacher One"
    );
    expect(workerSsoJwtClaimsFromPayload(payload)).toMatchObject({
      admin: true,
      digentra_tenant_id: "tenant_enterprise",
      email: "Teacher@Example.edu",
      group: ["teachers", "science"],
      score: 7,
      sub: "teacher_001"
    });
  });

  it("rejects tampered signatures and cross-tenant claims", async () => {
    const { env, token } = await signedRs256Jwt();
    const [header, payload, signature] = token.split(".");
    const tamperedToken = `${header}.${encodeJwtPart({
      ...decodeJwtPart(payload),
      sub: "teacher_tampered"
    })}.${signature}`;

    await expect(
      verifyWorkerSsoJwt({
        createError,
        env,
        expectedTenantId: "tenant_enterprise",
        token: tamperedToken
      })
    ).rejects.toThrow("401:sso_jwt_signature_invalid");
    await expect(
      verifyWorkerSsoJwt({
        createError,
        env,
        expectedTenantId: "tenant_other",
        token
      })
    ).rejects.toThrow("401:sso_jwt_tenant_claim_invalid");
  });

  it("fails closed when the JWT clock-skew configuration is not a bounded integer", async () => {
    const { env, token } = await signedRs256Jwt();

    for (const invalidClockSkew of ["", "not-a-number", "60.5", "-1", "301"]) {
      await expect(
        verifyWorkerSsoJwt({
          createError,
          env: {
            ...env,
            ENTERPRISE_SSO_JWT_CLOCK_SKEW_SECONDS: invalidClockSkew
          },
          expectedTenantId: "tenant_enterprise",
          token
        })
      ).rejects.toThrow("503:sso_jwt_clock_skew_invalid");
    }
  });

  it("fails closed on missing JWKS, issuer/audience config, and invalid email/name claims", async () => {
    const { env, token } = await signedRs256Jwt({
      payload: {
        email: "not-an-email",
        name: "bad\u0000name"
      }
    });

    await expect(
      verifyWorkerSsoJwt({
        createError,
        env: {
          ENTERPRISE_SSO_JWT_AUDIENCE: "digentra-classroom-api",
          ENTERPRISE_SSO_JWT_ISSUER: "https://idp.example.test"
        },
        expectedTenantId: "tenant_enterprise",
        token
      })
    ).rejects.toThrow("503:sso_jwks_required");
    await expect(
      verifyWorkerSsoJwt({
        createError,
        env: { ENTERPRISE_SSO_JWKS_JSON: env.ENTERPRISE_SSO_JWKS_JSON },
        expectedTenantId: "tenant_enterprise",
        token
      })
    ).rejects.toThrow("503:sso_jwt_issuer_audience_required");

    const payload = await verifyWorkerSsoJwt({
      createError,
      env,
      expectedTenantId: "tenant_enterprise",
      token
    });

    expect(() => workerSsoEmailFromPayload({ createError, env, payload })).toThrow(
      "401:sso_jwt_email_invalid"
    );
    expect(() =>
      workerSsoNameFromPayload({
        createError,
        email: "teacher@example.edu",
        env,
        payload: { ...payload, email: "teacher@example.edu" }
      })
    ).toThrow("401:sso_jwt_name_invalid");
  });
});
