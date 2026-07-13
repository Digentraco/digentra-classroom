import { createSign, generateKeyPairSync } from "crypto";
import type { Request } from "express";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  resolveEnterpriseSsoSessionInputFromJwt,
  shouldRequireEnterpriseSsoJwtProof,
  verifyEnterpriseSsoJwt
} from "./enterpriseSsoJwt";

const originalEnv: Record<string, string | undefined> = {
  APP_ENV: process.env.APP_ENV,
  CLOUDFLARE_ENV: process.env.CLOUDFLARE_ENV,
  DEPLOYMENT_TARGET: process.env.DEPLOYMENT_TARGET,
  ENTERPRISE_SSO_JWT_ALLOWED_ALGORITHMS: process.env.ENTERPRISE_SSO_JWT_ALLOWED_ALGORITHMS,
  ENTERPRISE_SSO_JWT_AUDIENCE: process.env.ENTERPRISE_SSO_JWT_AUDIENCE,
  ENTERPRISE_SSO_JWT_CLOCK_SKEW_SECONDS:
    process.env.ENTERPRISE_SSO_JWT_CLOCK_SKEW_SECONDS,
  ENTERPRISE_SSO_JWT_ISSUER: process.env.ENTERPRISE_SSO_JWT_ISSUER,
  ENTERPRISE_SSO_JWT_PUBLIC_KEY: process.env.ENTERPRISE_SSO_JWT_PUBLIC_KEY,
  ENTERPRISE_SSO_JWT_TENANT_CLAIM: process.env.ENTERPRISE_SSO_JWT_TENANT_CLAIM,
  NODE_ENV: process.env.NODE_ENV,
  REQUIRE_ENTERPRISE_SSO_JWT: process.env.REQUIRE_ENTERPRISE_SSO_JWT,
  REQUIRE_ENTERPRISE_SSO_JWT_TENANT_CLAIM:
    process.env.REQUIRE_ENTERPRISE_SSO_JWT_TENANT_CLAIM
};

function restoreEnvValue(key: string): void {
  const value = originalEnv[key];

  if (value === undefined) {
    delete process.env[key];
    return;
  }

  process.env[key] = value;
}

const keyPair = generateKeyPairSync("rsa", { modulusLength: 2048 });
const publicKeyPem = keyPair.publicKey.export({ format: "pem", type: "spki" }).toString();

function base64UrlJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

function signJwt(payloadOverrides: Record<string, unknown> = {}): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlJson({
    alg: "RS256",
    kid: "unit-key",
    typ: "JWT"
  });
  const payload = base64UrlJson({
    aud: "digentra-classroom-api",
    digentra_tenant_id: "tenant_unit",
    email: "Teacher@School.example",
    exp: now + 300,
    groups: ["teachers"],
    iat: now,
    iss: "https://idp.school.example",
    name: "SSO Teacher",
    role: "teacher",
    sub: "idp-subject-unit",
    ...payloadOverrides
  });
  const signingInput = `${header}.${payload}`;
  const signature = createSign("RSA-SHA256")
    .update(signingInput)
    .sign(keyPair.privateKey)
    .toString("base64url");

  return `${signingInput}.${signature}`;
}

function tamperJwtSignature(token: string): string {
  const [header, payload, signature] = token.split(".");
  const signatureBytes = Buffer.from(signature, "base64url");

  signatureBytes[0] = (signatureBytes[0] ?? 0) ^ 0xff;

  return `${header}.${payload}.${signatureBytes.toString("base64url")}`;
}

function request(headers: Record<string, string> = {}): Request {
  const normalizedHeaders = Object.fromEntries(
    Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value])
  );

  return {
    header(name: string) {
      return normalizedHeaders[name.toLowerCase()];
    }
  } as unknown as Request;
}

function configureJwtEnv(): void {
  process.env.REQUIRE_ENTERPRISE_SSO_JWT = "true";
  process.env.REQUIRE_ENTERPRISE_SSO_JWT_TENANT_CLAIM = "true";
  process.env.ENTERPRISE_SSO_JWT_ALLOWED_ALGORITHMS = "RS256";
  process.env.ENTERPRISE_SSO_JWT_AUDIENCE = "digentra-classroom-api";
  process.env.ENTERPRISE_SSO_JWT_ISSUER = "https://idp.school.example";
  process.env.ENTERPRISE_SSO_JWT_PUBLIC_KEY = publicKeyPem;
  process.env.ENTERPRISE_SSO_JWT_TENANT_CLAIM = "digentra_tenant_id";
}

describe("enterprise SSO JWT verification", () => {
  beforeEach(() => {
    configureJwtEnv();
  });

  afterEach(() => {
    for (const key of Object.keys(originalEnv)) {
      restoreEnvValue(key);
    }
  });

  it("requires JWT proof in production or strict SSO auth mode", () => {
    expect(shouldRequireEnterpriseSsoJwtProof()).toBe(true);
    delete process.env.REQUIRE_ENTERPRISE_SSO_JWT;
    process.env.APP_ENV = "production";

    expect(shouldRequireEnterpriseSsoJwtProof()).toBe(true);
  });

  it("derives session input from verified JWT claims instead of spoofable body claims", () => {
    const input = resolveEnterpriseSsoSessionInputFromJwt({
      expectedTenantId: "tenant_unit",
      parsedInput: {
        claims: {
          role: "owner"
        },
        deviceName: "Managed Browser",
        email: "attacker@school.example",
        idToken: signJwt(),
        name: "Attacker"
      },
      request: request()
    });

    expect(input).toMatchObject({
      deviceName: "Managed Browser",
      email: "teacher@school.example",
      name: "SSO Teacher"
    });
    expect(input.claims).toMatchObject({
      digentra_tenant_id: "tenant_unit",
      groups: ["teachers"],
      role: "teacher",
      sub: "idp-subject-unit"
    });
    expect(input.claims.role).not.toBe("owner");
  });

  it("accepts bearer SSO JWT proof and rejects missing strict proof", () => {
    const token = signJwt();

    expect(
      resolveEnterpriseSsoSessionInputFromJwt({
        expectedTenantId: "tenant_unit",
        parsedInput: {
          claims: {},
          deviceName: "Managed Browser"
        },
        request: request({
          authorization: `Bearer ${token}`
        })
      }).email
    ).toBe("teacher@school.example");

    expect(
      resolveEnterpriseSsoSessionInputFromJwt({
        expectedTenantId: "tenant_unit",
        parsedInput: {
          claims: {},
          deviceName: "Managed Browser"
        },
        request: request({
          "x-digentra-sso-jwt": token
        })
      }).email
    ).toBe("teacher@school.example");

    expect(() =>
      resolveEnterpriseSsoSessionInputFromJwt({
        expectedTenantId: "tenant_unit",
        parsedInput: {
          claims: {},
          deviceName: "Managed Browser"
        },
        request: request()
      })
    ).toThrow("Enterprise SSO JWT proof is required.");
  });

  it("rejects malformed SSO JWT proofs before header or body fallback", () => {
    const token = signJwt();

    for (const input of [
      {
        parsedInput: {
          claims: {},
          deviceName: "Managed Browser",
          idToken: token
        },
        request: request({
          authorization: `Bearer ${token}\nx-digentra-sso-jwt:raw`
        })
      },
      {
        parsedInput: {
          claims: {},
          deviceName: "Managed Browser",
          idToken: token
        },
        request: request({
          "x-digentra-sso-jwt": `${token}\nx-digentra-user-id:owner_unit`
        })
      },
      {
        parsedInput: {
          claims: {},
          deviceName: "Managed Browser",
          idToken: "x".repeat(16_385)
        },
        request: request()
      }
    ]) {
      expect(() =>
        resolveEnterpriseSsoSessionInputFromJwt({
          expectedTenantId: "tenant_unit",
          ...input
        })
      ).toThrow("Enterprise SSO JWT proof is malformed.");
    }
  });

  it("rejects expired, wrong-audience, and cross-tenant SSO JWTs", () => {
    const now = Math.floor(Date.now() / 1000);

    expect(() =>
      verifyEnterpriseSsoJwt({
        expectedTenantId: "tenant_unit",
        token: signJwt({ exp: now - 600 })
      })
    ).toThrow("Enterprise SSO JWT is expired.");

    expect(() =>
      verifyEnterpriseSsoJwt({
        expectedTenantId: "tenant_unit",
        token: signJwt({ aud: "other-api" })
      })
    ).toThrow("Enterprise SSO JWT audience is invalid.");

    expect(() =>
      verifyEnterpriseSsoJwt({
        expectedTenantId: "tenant_unit",
        token: signJwt({ digentra_tenant_id: "tenant_other" })
      })
    ).toThrow("Enterprise SSO JWT tenant claim is invalid.");
  });

  it("fails closed when the JWT clock-skew configuration is not a bounded integer", () => {
    const token = signJwt();

    for (const invalidClockSkew of ["", "not-a-number", "60.5", "-1", "301"]) {
      process.env.ENTERPRISE_SSO_JWT_CLOCK_SKEW_SECONDS = invalidClockSkew;

      expect(() =>
        verifyEnterpriseSsoJwt({
          expectedTenantId: "tenant_unit",
          token
        })
      ).toThrow("Enterprise SSO JWT clock skew configuration is invalid.");
    }
  });

  it("rejects unsigned algorithms and invalid signatures", () => {
    const token = signJwt();
    const [, payload] = token.split(".");
    const unsignedToken = `${base64UrlJson({ alg: "none", typ: "JWT" })}.${payload}.signature`;
    const tamperedToken = tamperJwtSignature(token);

    expect(() =>
      verifyEnterpriseSsoJwt({
        expectedTenantId: "tenant_unit",
        token: unsignedToken
      })
    ).toThrow("Enterprise SSO JWT algorithm is not allowed.");

    expect(() =>
      verifyEnterpriseSsoJwt({
        expectedTenantId: "tenant_unit",
        token: tamperedToken
      })
    ).toThrow("Enterprise SSO JWT signature is invalid.");
  });

  it("keeps legacy claim body input available outside strict SSO JWT mode", () => {
    process.env.REQUIRE_ENTERPRISE_SSO_JWT = "false";
    delete process.env.APP_ENV;
    delete process.env.CLOUDFLARE_ENV;
    process.env.NODE_ENV = "test";

    const input = resolveEnterpriseSsoSessionInputFromJwt({
      expectedTenantId: "tenant_unit",
      parsedInput: {
        claims: {
          role: "teacher"
        },
        deviceName: "Local Browser",
        email: "local@school.example"
      },
      request: request()
    });

    expect(input).toMatchObject({
      claims: {
        role: "teacher"
      },
      deviceName: "Local Browser",
      email: "local@school.example"
    });
  });
});
